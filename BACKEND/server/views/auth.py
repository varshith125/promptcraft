import logging

from django.conf import settings
from django.contrib.auth.models import update_last_login
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from ..serializers import LoginSerializer, RegisterSerializer, UserSerializer
from ..services import google_auth
from ..services.tokens import issue_tokens

logger = logging.getLogger(__name__)


class RegisterView(APIView):
    """POST /register/ {username, email, first_name, last_name, password} -> {user, tokens}"""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response({"user": UserSerializer(user).data, "tokens": issue_tokens(user)}, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    """POST /login/ {username, password} -> {access, refresh, user}"""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data, status=status.HTTP_200_OK)


class GoogleLoginView(APIView):
    """POST /auth/google/ {credential} -> {access, refresh, user, created}

    `credential` is the ID token from the "Continue with Google" button.
    Works for sign in and sign up: a new email gets a new account.
    """

    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        if not settings.GOOGLE_CLIENT_ID:
            return Response({"error": "Google sign-in is not configured on the server."},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)
        credential = request.data.get("credential")
        if not credential:
            return Response({"error": "Missing Google credential."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            info = google_auth.verify_google_token(credential, settings.GOOGLE_CLIENT_ID)
        except ValueError as e:
            logger.warning("Rejected Google token: %s", e)
            return Response({"error": "Google sign-in failed. Please try again."}, status=status.HTTP_401_UNAUTHORIZED)

        if not info.get("email") or not info.get("email_verified"):
            return Response({"error": "Your Google email address is not verified."}, status=status.HTTP_401_UNAUTHORIZED)

        user, created = google_auth.get_or_create_google_user(info)
        if not user.is_active:
            return Response({"error": "This account is disabled."}, status=status.HTTP_403_FORBIDDEN)

        update_last_login(None, user)
        return Response(
            {**issue_tokens(user), "user": UserSerializer(user).data, "created": created},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """POST /logout/ {refresh} - blacklists the refresh token so it can never be used again.

    AllowAny on purpose: the access token may already have expired when the user
    signs out, but the refresh token itself proves who they are.
    """

    permission_classes = [AllowAny]

    def post(self, request):
        token = request.data.get("refresh")
        if not token:
            return Response({"error": "Refresh token is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            RefreshToken(token).blacklist()
        except TokenError:
            return Response({"detail": "Already signed out."}, status=status.HTTP_200_OK)
        return Response({"detail": "Signed out."}, status=status.HTTP_200_OK)


class ProfileView(APIView):
    """GET /profile/ - the signed-in user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)


class UpdateProfileView(APIView):
    """PUT /profile/update/ - change name or email (partial update)."""

    permission_classes = [IsAuthenticated]

    def put(self, request):
        serializer = UserSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"message": "Profile updated", "user": serializer.data})
