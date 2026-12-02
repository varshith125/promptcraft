"""Server-side AI client for several providers (Gemini, Groq, OpenRouter).

Every API key lives only on the server (BACKEND/.env or the host's environment),
so the browser never sees one. The frontend calls our /ai/chat/ endpoints.

A request is a ChatRequest: the new question, the earlier turns of the
conversation, the text of attached files, and any images. Each provider gets it
in its own format (Gemini "contents", OpenAI-style "messages").

Adding a provider:
  1. add an entry to PROVIDERS (its env var + which API style it uses)
  2. add its models to MODELS (set "vision": True if it can read images)
Providers whose key is not set are hidden automatically.
"""
import json
import logging
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field

logger = logging.getLogger(__name__)

REQUEST_TIMEOUT = 60  # seconds
# 429 = rate limited, 500/502/503 = provider busy. Worth one retry.
RETRYABLE = {429, 500, 502, 503}


class AIError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


@dataclass
class ChatRequest:
    """Everything a model needs to answer, in a provider-neutral shape."""

    question: str
    history: list = field(default_factory=list)   # earlier turns: [{"role": "user"|"assistant", "content": str}]
    context: str = ""                             # attached files as text (instructions + documents)
    images: list = field(default_factory=list)    # [{"mime": "image/png", "data": base64}] shown with the question

    def total_chars(self) -> int:
        return len(self.question) + len(self.context) + sum(len(t["content"]) for t in self.history)


def as_request(prompt) -> ChatRequest:
    """Accept a plain string too (simple callers and tests)."""
    return prompt if isinstance(prompt, ChatRequest) else ChatRequest(question=str(prompt))


# --------------------------------------------------------------------------- providers

PROVIDERS = {
    "gemini": {
        "label": "Google Gemini",
        "env": "GEMINI_API_KEY",
        "kind": "gemini",
        "url": "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
    },
    "groq": {
        "label": "Groq",
        "env": "GROQ_API_KEY",
        "kind": "openai",  # Groq uses the OpenAI-compatible chat API
        "url": "https://api.groq.com/openai/v1/chat/completions",
    },
    "openrouter": {
        "label": "OpenRouter",
        "env": "OPENROUTER_API_KEY",
        "kind": "openai",  # OpenRouter is OpenAI-compatible too
        "url": "https://openrouter.ai/api/v1/chat/completions",
        "headers": {"X-Title": "PromptCraft"},  # optional app name shown in OpenRouter's dashboard
    },
    # More OpenAI-compatible providers (OpenAI, Mistral, DeepSeek, ...) can be added the same way.
}

# `id` is what the app stores and sends; `api_model` is the provider's own model name.
# `vision` = can read images (checked against each provider's model list on 2026-12-02).
MODELS = [
    {"id": "gemini-2.5-flash", "api_model": "gemini-2.5-flash", "provider": "gemini", "vision": True,
     "label": "Gemini 2.5 Flash", "description": "Balanced speed and quality · reads images"},
    {"id": "gemini-3.5-flash", "api_model": "gemini-3.5-flash", "provider": "gemini", "vision": True,
     "label": "Gemini 3.5 Flash", "description": "Newer, stronger answers · reads images"},
    {"id": "gemini-3.5-flash-lite", "api_model": "gemini-3.5-flash-lite", "provider": "gemini", "vision": True,
     "label": "Gemini 3.5 Flash Lite", "description": "Fastest Gemini · reads images"},

    {"id": "groq:openai/gpt-oss-120b", "api_model": "openai/gpt-oss-120b", "provider": "groq",
     "label": "GPT-OSS 120B", "description": "OpenAI's open-weight model, very fast on Groq"},
    {"id": "groq:openai/gpt-oss-20b", "api_model": "openai/gpt-oss-20b", "provider": "groq",
     "label": "GPT-OSS 20B", "description": "Smaller and quicker"},
    {"id": "groq:qwen/qwen3.8-27b", "api_model": "qwen/qwen3.8-27b", "provider": "groq",
     "label": "Qwen 3.8 27B", "description": "Alibaba's model, good at reasoning"},

    {"id": "openrouter:nvidia/nemotron-3-ultra-550b-a55b:free", "api_model": "nvidia/nemotron-3-ultra-550b-a55b:free",
     "provider": "openrouter", "label": "Nemotron 3 Ultra", "description": "NVIDIA's largest model · free"},
    {"id": "openrouter:nvidia/nemotron-3.5-lightning:free", "api_model": "nvidia/nemotron-3.5-lightning:free",
     "provider": "openrouter", "label": "Nemotron 3.5 Lightning", "description": "NVIDIA, fast replies · free"},
    {"id": "openrouter:google/gemma-4-31b-it:free", "api_model": "google/gemma-4-31b-it:free", "provider": "openrouter",
     "vision": True, "label": "Gemma 4 31B", "description": "Google's open model · free · reads images"},
]
MODELS_BY_ID = {m["id"]: m for m in MODELS}


def _api_key(provider: str) -> str:
    return os.getenv(PROVIDERS[provider]["env"], "").strip()


def provider_enabled(provider: str) -> bool:
    return bool(_api_key(provider))


def supports_images(model_id: str) -> bool:
    return bool(MODELS_BY_ID.get(model_id, {}).get("vision"))


def available_models() -> list:
    """Models the user can pick: only providers that have an API key configured."""
    return [
        {k: m[k] for k in ("id", "label", "description", "provider")}
        | {"provider_label": PROVIDERS[m["provider"]]["label"], "vision": bool(m.get("vision"))}
        for m in MODELS if provider_enabled(m["provider"])
    ]


def default_model() -> str:
    models = available_models()
    return models[0]["id"] if models else MODELS[0]["id"]


def first_vision_model() -> str | None:
    return next((m["id"] for m in available_models() if m["vision"]), None)


# --------------------------------------------------------------------------- HTTP

def _request(url: str, body: dict, headers: dict):
    """POST JSON and return the open HTTP response. Raises AIError with a clean message on failure."""
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "User-Agent": "PromptCraft/1.0", **headers},
        method="POST",
    )
    try:
        return urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT)
    except urllib.error.HTTPError as e:
        try:
            err = json.loads(e.read().decode()).get("error", {})
            message = err.get("message", "") if isinstance(err, dict) else str(err)
        except Exception:
            message = ""
        raise AIError(message or f"Provider error {e.code}", status=e.code)
    except urllib.error.URLError as e:
        raise AIError(f"Could not reach the AI provider: {e.reason}", status=503)
    except TimeoutError:
        raise AIError("The AI provider took too long to respond.", status=504)


def _post_json(url: str, body: dict, headers: dict) -> dict:
    with _request(url, body, headers) as res:
        return json.loads(res.read().decode())


def _iter_sse(res):
    """Yield the JSON payload of each `data:` line of a Server-Sent Events response."""
    for raw in res:
        line = raw.decode("utf-8", errors="replace").strip()
        if not line.startswith("data:"):
            continue  # blank lines, comments (": keep-alive"), event names
        data = line[5:].strip()
        if data == "[DONE]":
            return
        try:
            yield json.loads(data)
        except ValueError:
            continue


def _clean_history(history: list) -> list:
    """Drop empty turns and merge consecutive turns from the same side (providers expect alternation)."""
    turns = []
    for t in history:
        content = (t.get("content") or "").strip()
        role = "assistant" if t.get("role") == "assistant" else "user"
        if not content:
            continue
        if turns and turns[-1]["role"] == role:
            turns[-1]["content"] += "\n\n" + content
        else:
            turns.append({"role": role, "content": content})
    while turns and turns[0]["role"] != "user":   # a conversation must start with the user
        turns.pop(0)
    if turns and turns[-1]["role"] == "user":     # the new question follows; keep alternation
        turns.append({"role": "assistant", "content": "(no answer)"})
    return turns


# ---- request bodies for each API style

def _gemini_body(req: ChatRequest) -> dict:
    contents = [{"role": "model" if t["role"] == "assistant" else "user", "parts": [{"text": t["content"]}]}
                for t in _clean_history(req.history)]
    parts = [{"text": req.question}] + [{"inline_data": {"mime_type": i["mime"], "data": i["data"]}} for i in req.images]
    contents.append({"role": "user", "parts": parts})
    body = {"contents": contents}
    if req.context:
        body["systemInstruction"] = {"parts": [{"text": req.context}]}
    return body


def _openai_messages(req: ChatRequest) -> list:
    messages = [{"role": "system", "content": req.context}] if req.context else []
    messages += _clean_history(req.history)
    if req.images:
        content = [{"type": "text", "text": req.question}] + [
            {"type": "image_url", "image_url": {"url": f"data:{i['mime']};base64,{i['data']}"}} for i in req.images
        ]
    else:
        content = req.question
    messages.append({"role": "user", "content": content})
    return messages


def _call_gemini(cfg: dict, api_model: str, req: ChatRequest, key: str) -> str:
    data = _post_json(cfg["url"].format(model=api_model), _gemini_body(req), {"x-goog-api-key": key})
    try:
        return "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"]) or "No response"
    except (KeyError, IndexError, TypeError):
        return "No response"


def _call_openai_compatible(cfg: dict, api_model: str, req: ChatRequest, key: str) -> str:
    data = _post_json(
        cfg["url"],
        {"model": api_model, "messages": _openai_messages(req)},
        {"Authorization": f"Bearer {key}", **cfg.get("headers", {})},
    )
    try:
        return data["choices"][0]["message"]["content"] or "No response"
    except (KeyError, IndexError, TypeError):
        return "No response"


CALLERS = {"gemini": _call_gemini, "openai": _call_openai_compatible}


# ---- streaming: yield the answer piece by piece as the provider writes it

def _stream_gemini(cfg: dict, api_model: str, req: ChatRequest, key: str):
    url = cfg["url"].format(model=api_model).replace(":generateContent", ":streamGenerateContent") + "?alt=sse"
    with _request(url, _gemini_body(req), {"x-goog-api-key": key}) as res:
        for event in _iter_sse(res):
            parts = ((event.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
            text = "".join(p.get("text", "") for p in parts)
            if text:
                yield text


def _stream_openai_compatible(cfg: dict, api_model: str, req: ChatRequest, key: str):
    body = {"model": api_model, "messages": _openai_messages(req), "stream": True}
    with _request(cfg["url"], body, {"Authorization": f"Bearer {key}", **cfg.get("headers", {})}) as res:
        for event in _iter_sse(res):
            if event.get("error"):
                err = event["error"]
                raise AIError(err.get("message", "Provider error") if isinstance(err, dict) else str(err), status=502)
            choices = event.get("choices") or []
            text = (choices[0].get("delta") or {}).get("content") if choices else None
            if text:
                yield text


STREAMERS = {"gemini": _stream_gemini, "openai": _stream_openai_compatible}


def _provider_setup(model_id: str):
    """(provider config, provider's model name, api key) - raises AIError if the key is missing."""
    model = MODELS_BY_ID[model_id]
    cfg = PROVIDERS[model["provider"]]
    key = _api_key(model["provider"])
    if not key:
        raise AIError(f"{cfg['label']} is not configured ({cfg['env']} missing on the server).", status=500)
    return cfg, model["api_model"], key


def _call_model(model_id: str, prompt) -> str:
    """Send one request to one model and wait for the whole answer."""
    cfg, api_model, key = _provider_setup(model_id)
    return CALLERS[cfg["kind"]](cfg, api_model, as_request(prompt), key)


def _stream_model(model_id: str, prompt):
    """Send one request to one model and yield the answer in pieces."""
    cfg, api_model, key = _provider_setup(model_id)
    return STREAMERS[cfg["kind"]](cfg, api_model, as_request(prompt), key)


# --------------------------------------------------------------------------- public API

def _fallback_order(model_id: str, needs_vision: bool = False) -> list:
    """Requested model first, then the same provider's other models, then other providers.
    With images, only models that can read images are tried."""
    provider = MODELS_BY_ID[model_id]["provider"]
    others = [m["id"] for m in MODELS
              if m["id"] != model_id and provider_enabled(m["provider"]) and (m.get("vision") or not needs_vision)]
    same = [m for m in others if MODELS_BY_ID[m]["provider"] == provider]
    rest = [m for m in others if MODELS_BY_ID[m]["provider"] != provider]
    return [model_id] + same + rest


def _final_error(last_error) -> AIError:
    """The error to show the user once every model has failed."""
    if last_error and last_error.status == 429:
        return AIError("AI quota exceeded. Please wait a few minutes and try again.", status=429)
    if last_error and last_error.status in (500, 502, 503) and "not configured" not in str(last_error):
        return AIError("The AI servers are busy right now. Please try again in a minute.", status=503)
    return last_error or AIError("Could not generate a response. Please try again.", status=502)


def generate(prompt, model: str = None, fallback: bool = True) -> dict:
    """Ask a model (prompt = str or ChatRequest). Retries busy errors once, then (if fallback)
    tries other models/providers. Returns {"response", "model", "provider", "latency_ms"}."""
    req = as_request(prompt)
    model = model or default_model()
    if model not in MODELS_BY_ID:
        raise AIError(f"Unknown model '{model}'.", status=400)

    order = _fallback_order(model, needs_vision=bool(req.images)) if fallback else [model]
    last_error = None
    for candidate in order:
        for attempt in range(2):
            start = time.perf_counter()
            try:
                text = _call_model(candidate, req)
                return {
                    "response": text,
                    "model": candidate,
                    "provider": MODELS_BY_ID[candidate]["provider"],
                    "latency_ms": int((time.perf_counter() - start) * 1000),
                }
            except AIError as e:
                last_error = e
                logger.warning("AI %s attempt %s failed: %s %s", candidate, attempt + 1, e.status, e)
                if e.status not in RETRYABLE:
                    break  # e.g. bad key / model unavailable: move to the next model
                if attempt == 0:
                    time.sleep(1.5)

    raise _final_error(last_error)


def _close(pieces):
    """Close a provider stream (and its HTTP connection) if it supports it."""
    close = getattr(pieces, "close", None)
    if close:
        close()


def stream(prompt, model: str = None, fallback: bool = True):
    """Like generate(), but yields events while the answer is being written:

        {"type": "meta",  "model", "provider"}                 which model is answering
        {"type": "delta", "text"}                               the next piece of the answer
        {"type": "done",  "model", "provider", "latency_ms"}
        {"type": "error", "error"}                              the provider failed mid-answer

    Fallback only happens before the first piece arrives; after that the answer
    can't switch models. If every model fails, AIError is raised.
    """
    req = as_request(prompt)
    model = model or default_model()
    if model not in MODELS_BY_ID:
        raise AIError(f"Unknown model '{model}'.", status=400)

    last_error = None
    for candidate in (_fallback_order(model, needs_vision=bool(req.images)) if fallback else [model]):
        start = time.perf_counter()
        pieces = None
        try:
            pieces = _stream_model(candidate, req)
            first = next(pieces, "")
        except AIError as e:
            last_error = e
            logger.warning("AI stream %s failed before answering: %s %s", candidate, e.status, e)
            _close(pieces)
            continue

        provider = MODELS_BY_ID[candidate]["provider"]
        try:
            yield {"type": "meta", "model": candidate, "provider": provider}
            if first:
                yield {"type": "delta", "text": first}
            for text in pieces:
                yield {"type": "delta", "text": text}
        except AIError as e:
            logger.warning("AI stream %s failed mid-answer: %s", candidate, e)
            yield {"type": "error", "error": "The answer was cut off by the AI provider."}
            return
        finally:
            _close(pieces)  # also runs when the user presses Stop (the browser disconnects)
        yield {"type": "done", "model": candidate, "provider": provider,
               "latency_ms": int((time.perf_counter() - start) * 1000)}
        return

    raise _final_error(last_error)
