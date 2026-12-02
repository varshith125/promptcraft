"""Sign in / sign up with Google.

The browser gets an ID token from Google Identity Services and sends it to
POST /auth/google/. We verify it here with Google's public keys (signature,
expiry, audience = our Client ID, issuer), then find or create the user and
hand back our own JWT tokens, exactly like a normal login.
"""
import re

from django.contrib.auth import get_user_model
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

User = get_user_model()

GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def verify_google_token(credential: str, client_id: str) -> dict:
    """Return the token's claims, or raise ValueError if it is not a valid Google ID token for us."""
    info = id_token.verify_oauth2_token(
        credential, google_requests.Request(), client_id, clock_skew_in_seconds=10
    )
    if info.get("iss") not in GOOGLE_ISSUERS:
        raise ValueError("Wrong issuer")
    return info


def _unique_username(email: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9_.]", "", email.split("@")[0])[:30] or "user"
    username, n = base, 1
    while User.objects.filter(username__iexact=username).exists():
        n += 1
        username = f"{base}{n}"
    return username


def get_or_create_google_user(info: dict):
    """Existing account with this (Google-verified) email -> log into it. Otherwise create one.

    Returns (user, created).
    """
    email = info["email"].strip().lower()
    user = User.objects.filter(email__iexact=email).order_by("id").first()
    if user:
        changed = False
        if not user.first_name and info.get("given_name"):
            user.first_name = info["given_name"][:150]
            changed = True
        if not user.last_name and info.get("family_name"):
            user.last_name = info["family_name"][:150]
            changed = True
        if changed:
            user.save(update_fields=["first_name", "last_name"])
        return user, False

    user = User(
        username=_unique_username(email),
        email=email,
        first_name=(info.get("given_name") or "")[:150],
        last_name=(info.get("family_name") or "")[:150],
    )
    user.set_unusable_password()  # Google accounts sign in with Google, not a password
    user.save()
    return user, True
