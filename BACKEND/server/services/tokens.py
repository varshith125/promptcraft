"""JWT helpers (djangorestframework-simplejwt). Settings live in SIMPLE_JWT in backend/settings.py."""
from rest_framework_simplejwt.tokens import RefreshToken


def issue_tokens(user) -> dict:
    """New access + refresh token pair for this user."""
    refresh = RefreshToken.for_user(user)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}
