from rest_framework import status
from rest_framework.generics import RetrieveUpdateDestroyAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Attachment, ChatHistory
from ..serializers import ChatHistorySerializer

# Every create / update / delete below is written to the hash-chained audit log
# automatically by server/signals.py.


class ChatHistoryCreateView(APIView):
    """POST /chat-history/ {prompt, response, model, conversation?, attachments?} - save one question + answer."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChatHistorySerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        chat = serializer.save(user=request.user)
        if chat.conversation_id:
            # The files sent with this question now belong to the conversation (kept for reopening)
            ids = [a["id"] for a in chat.attachments if "id" in a]
            Attachment.objects.filter(user=request.user, id__in=ids, conversation__isnull=True).update(conversation=chat.conversation)
            chat.conversation.save(update_fields=["updated_at"])
        return Response(ChatHistorySerializer(chat).data, status=status.HTTP_201_CREATED)


class ChatHistoryListView(APIView):
    """GET /chat-history/user/ - the signed-in user's chats, newest first."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        chats = ChatHistory.objects.filter(user=request.user).order_by("-timestamp")
        return Response(ChatHistorySerializer(chats, many=True).data)


class ChatHistoryDetailView(RetrieveUpdateDestroyAPIView):
    """GET / PATCH / DELETE /chat-history/<id>/ - only the owner can touch a chat.
    PATCH is used when the user picks another model's answer in Compare."""

    permission_classes = [IsAuthenticated]
    serializer_class = ChatHistorySerializer
    http_method_names = ["get", "patch", "delete"]

    def get_queryset(self):
        return ChatHistory.objects.filter(user=self.request.user)
