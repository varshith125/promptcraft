import json

from django.http import StreamingHttpResponse
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Attachment
from ..services import ai, files, router

MAX_PROMPT_CHARS = 20_000
MAX_ATTACHMENTS = 200
MAX_HISTORY_TURNS = 40          # earlier messages sent back to the model
MAX_HISTORY_CHARS = 120_000     # oldest turns are dropped beyond this
AUTO = "auto"                   # let services/router.py pick the model for this prompt


class BadRequest(Exception):
    pass


def _read_history(raw) -> list:
    """Earlier turns of the conversation, newest kept when it gets long."""
    if raw in (None, ""):
        return []
    if not isinstance(raw, list):
        raise BadRequest("history must be a list of messages.")
    turns = [{"role": "assistant" if t.get("role") == "assistant" else "user", "content": str(t.get("content") or "")}
             for t in raw if isinstance(t, dict)][-MAX_HISTORY_TURNS:]
    while turns and sum(len(t["content"]) for t in turns) > MAX_HISTORY_CHARS:
        turns.pop(0)
    return turns


def _read_attachments(request) -> list:
    """The conversation's files, by id. Only the signed-in user's own files can be used."""
    ids = request.data.get("attachment_ids") or []
    if not isinstance(ids, list) or len(ids) > MAX_ATTACHMENTS:
        raise BadRequest(f"attachment_ids must be a list of at most {MAX_ATTACHMENTS} ids.")
    try:
        ids = [int(i) for i in ids]
    except (TypeError, ValueError):
        raise BadRequest("attachment_ids must be numbers.")
    found = list(Attachment.objects.filter(user=request.user, id__in=ids).order_by("id"))
    if len(found) != len(set(ids)):
        raise BadRequest("One of the attached files was not found. Please attach it again.")
    return found


def read_chat_request(request):
    """Validate a chat request and turn it into a ChatRequest.

    Body: {prompt, model ("auto" or a model id), fallback?, history?, attachment_ids?}
      history         earlier turns [{role, content}] so follow-up questions have context
      attachment_ids  every file of the conversation (from /files/extract/)

    Returns (chat_request, model, fallback, route, error_response). `route` explains
    the model choice when Auto picked it, or when a text-only model was swapped for
    one that can read images.
    """
    question = (request.data.get("prompt") or "").strip()
    model = request.data.get("model") or ai.default_model()
    fallback = request.data.get("fallback", True) not in (False, "false", "False", 0, "0")
    try:
        history = _read_history(request.data.get("history"))
        attachments = _read_attachments(request)
        if not question and not attachments:
            raise BadRequest("Prompt is required.")
        if len(question) > MAX_PROMPT_CHARS:
            raise BadRequest("Prompt is too long (max 20,000 characters).")
        if model != AUTO and model not in ai.MODELS_BY_ID:
            raise BadRequest(f"Unknown model '{model}'.")
    except BadRequest as e:
        return None, model, fallback, None, Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)

    context, images = files.build_context(attachments)
    if not question:
        question = "Please study the attached file(s): explain what they contain and point out anything important."
    req = ai.ChatRequest(question=question, history=history, context=context, images=images)

    route = None
    if model == AUTO:
        names = " ".join(a.name for a in attachments)
        route = router.choose(f"{question} {names}".strip(), total_chars=req.total_chars(), has_images=bool(images))
        model = route["model"]
    elif images and not ai.supports_images(model):
        label = ai.MODELS_BY_ID[model]["label"]
        vision = ai.first_vision_model()
        if not fallback or not vision:
            message = f"{label} can't read images. Pick a model marked 'reads images'."
            return None, model, fallback, None, Response({"error": message}, status=status.HTTP_400_BAD_REQUEST)
        route = {"model": vision, "task": "image", "label": "Image",
                 "reason": f"{label} can't read images → {ai.MODELS_BY_ID[vision]['label']}"}
        model = vision
    return req, model, fallback, route, None


class AIModelsView(APIView):
    """GET /ai/models/ - models the user can pick (only providers with an API key on the server)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"models": ai.available_models(), "default": ai.default_model()})


class AIChatView(APIView):
    """POST /ai/chat/ -> {response, model, provider, latency_ms, route?}

    API keys never leave the server. Compare sends fallback=false so the answer
    really comes from the model the user asked for. Rate limited (throttle "ai").
    """

    permission_classes = [IsAuthenticated]
    throttle_scope = "ai"

    def post(self, request):
        req, model, fallback, route, error = read_chat_request(request)
        if error:
            return error
        try:
            result = ai.generate(req, model=model, fallback=fallback)
        except ai.AIError as e:
            code = e.status if e.status in (400, 429, 503, 504) else 502
            return Response({"error": str(e)}, status=code)
        if route:
            result["route"] = route
        return Response(result)


class AIChatStreamView(APIView):
    """POST /ai/chat/stream/ -> text/event-stream

    Sends the answer piece by piece (Server-Sent Events), like ChatGPT. Each event is
    `data: {json}` with type meta / delta / done / error (see services.ai.stream).
    The meta event also carries `route` when the model was chosen for the user.
    When the browser disconnects (Stop button), Django closes the generator and the
    request to the AI provider is closed too.
    """

    permission_classes = [IsAuthenticated]
    throttle_scope = "ai"

    def post(self, request):
        req, model, fallback, route, error = read_chat_request(request)
        if error:
            return error

        def events():
            try:
                for event in ai.stream(req, model=model, fallback=fallback):
                    if route and event["type"] == "meta":
                        event = {**event, "route": route}
                    yield f"data: {json.dumps(event)}\n\n"
            except ai.AIError as e:
                yield f"data: {json.dumps({'type': 'error', 'error': str(e)})}\n\n"

        response = StreamingHttpResponse(events(), content_type="text/event-stream")
        response["Cache-Control"] = "no-cache"
        response["X-Accel-Buffering"] = "no"  # stop proxies (nginx / Render) from buffering the stream
        return response
