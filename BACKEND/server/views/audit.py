from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import AuditLog
from ..services import audit


class AuditVerifyView(APIView):
    """GET /audit/verify/ - recompute the user's hash chain and compare it with their chats."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(audit.verify(request.user))


class AuditLogView(APIView):
    """GET /audit/log/?limit=50 - the user's latest hash-chain entries, newest first."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            limit = max(1, min(int(request.query_params.get("limit", 50)), 200))
        except ValueError:
            limit = 50
        entries = AuditLog.objects.filter(user=request.user).order_by("-seq")[:limit]
        return Response([
            {"seq": e.seq, "action": e.action, "chat_id": e.chat_id, "content_hash": e.content_hash,
             "prev_hash": e.prev_hash, "hash": e.hash, "timestamp": e.timestamp.isoformat()}
            for e in entries
        ])
