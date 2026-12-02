from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Conversation
from ..serializers import ChatHistorySerializer


class ConversationCreateView(APIView):
    """POST /conversations/ {title} - start a conversation (the browser does this on the first message)."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        title = str(request.data.get("title") or "").strip()[:200] or "New chat"
        conversation = Conversation.objects.create(user=request.user, title=title)
        return Response({"id": conversation.id, "title": conversation.title}, status=status.HTTP_201_CREATED)


class ConversationDetailView(APIView):
    """GET    /conversations/<id>/ - every message and file of a conversation (to reopen it)
    DELETE /conversations/<id>/ - delete the conversation, its messages and its files"""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        conversation = get_object_or_404(Conversation, pk=pk, user=request.user)
        return Response({
            "id": conversation.id,
            "title": conversation.title,
            "turns": ChatHistorySerializer(conversation.turns.order_by("timestamp", "id"), many=True).data,
            "files": [f.summary() for f in conversation.files.order_by("id")],
        })

    def delete(self, request, pk):
        get_object_or_404(Conversation, pk=pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
