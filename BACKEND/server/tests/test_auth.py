"""Sign up, login, JWT rotation/logout, Google sign-in, profile."""
from django.contrib.auth.models import User
from rest_framework import status
from rest_framework.test import APITestCase

from .base import API, PASSWORD, AuthenticatedTestCase


class AuthTests(APITestCase):

    def test_register_returns_user_and_tokens(self):
        res = self.client.post(f"{API}/register/", {
            "username": "ravi", "email": "ravi@example.com",
            "first_name": "Ravi", "last_name": "K", "password": PASSWORD,
        }, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", res.data["tokens"])
        self.assertIn("refresh", res.data["tokens"])
        self.assertNotIn("password", res.data["user"])

    def test_password_is_hashed(self):
        self.client.post(f"{API}/register/", {"username": "ravi", "password": PASSWORD}, format="json")
        user = User.objects.get(username="ravi")
        self.assertNotEqual(user.password, PASSWORD)
        self.assertTrue(user.check_password(PASSWORD))

    def test_weak_password_rejected(self):
        res = self.client.post(f"{API}/register/", {"username": "ravi", "password": "12345678"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", res.data)

    def test_duplicate_username_rejected(self):
        User.objects.create_user("ravi", password=PASSWORD)
        res = self.client.post(f"{API}/register/", {"username": "ravi", "password": PASSWORD}, format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_success_and_failure(self):
        User.objects.create_user("ravi", password=PASSWORD)
        ok = self.client.post(f"{API}/login/", {"username": "ravi", "password": PASSWORD}, format="json")
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertEqual(ok.data["user"]["username"], "ravi")
        bad = self.client.post(f"{API}/login/", {"username": "ravi", "password": "wrong"}, format="json")
        self.assertEqual(bad.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_token_refresh(self):
        User.objects.create_user("ravi", password=PASSWORD)
        login = self.client.post(f"{API}/login/", {"username": "ravi", "password": PASSWORD}, format="json")
        res = self.client.post(f"{API}/token/refresh/", {"refresh": login.data["refresh"]}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("access", res.data)


class ProtectedEndpointTests(APITestCase):

    def test_endpoints_require_token(self):
        for method, url in [
            ("get", "/chat-history/user/"), ("post", "/chat-history/"), ("post", "/category/"),
            ("get", "/get_categories/"), ("post", "/Add-category/"), ("get", "/profile/"),
            ("put", "/profile/update/"), ("delete", "/chat-history/1/"), ("delete", "/category/1/"),
        ]:
            res = getattr(self.client, method)(f"{API}{url}")
            self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED, f"{method.upper()} {url}")

    def test_invalid_token_rejected(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-real-token")
        res = self.client.get(f"{API}/profile/")
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)


class JWTSecurityTests(APITestCase):
    """Refresh-token rotation and real sign-out (token blacklist)."""

    def setUp(self):
        User.objects.create_user("carol", password=PASSWORD)
        res = self.client.post(f"{API}/login/", {"username": "carol", "password": PASSWORD}, format="json")
        self.access, self.refresh = res.data["access"], res.data["refresh"]

    def test_refresh_rotates_and_blocks_old_token(self):
        res = self.client.post(f"{API}/token/refresh/", {"refresh": self.refresh}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("access", res.data)
        self.assertIn("refresh", res.data)
        self.assertNotEqual(res.data["refresh"], self.refresh)
        # the old refresh token can't be used a second time
        again = self.client.post(f"{API}/token/refresh/", {"refresh": self.refresh}, format="json")
        self.assertEqual(again.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_blacklists_refresh_token(self):
        res = self.client.post(f"{API}/logout/", {"refresh": self.refresh}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        after = self.client.post(f"{API}/token/refresh/", {"refresh": self.refresh}, format="json")
        self.assertEqual(after.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_twice_is_harmless_and_requires_token(self):
        self.client.post(f"{API}/logout/", {"refresh": self.refresh}, format="json")
        self.assertEqual(self.client.post(f"{API}/logout/", {"refresh": self.refresh}, format="json").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.post(f"{API}/logout/", {}, format="json").status_code, status.HTTP_400_BAD_REQUEST)

    def test_access_token_lifetime_is_30_minutes(self):
        from rest_framework_simplejwt.tokens import AccessToken
        token = AccessToken(self.access)
        self.assertEqual(token["exp"] - token["iat"], 30 * 60)


class GoogleLoginTests(APITestCase):
    """Sign in / sign up with Google. Google's token check is mocked."""

    URL = f"{API}/auth/google/"
    CLAIMS = {"iss": "https://accounts.google.com", "email": "Priya@Gmail.com", "email_verified": True,
              "given_name": "Priya", "family_name": "S"}

    def setUp(self):
        from django.core.cache import cache
        cache.clear()

    def post(self, claims=None, client_id="test-client.apps.googleusercontent.com", side_effect=None):
        from unittest.mock import patch
        from django.test import override_settings
        with override_settings(GOOGLE_CLIENT_ID=client_id), \
             patch("server.services.google_auth.verify_google_token", return_value=claims or self.CLAIMS, side_effect=side_effect) as v:
            res = self.client.post(self.URL, {"credential": "fake-id-token"}, format="json")
        return res, v

    def test_new_google_user_is_created_and_gets_jwt(self):
        res, verify = self.post()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res.data["created"])
        self.assertIn("access", res.data)
        self.assertIn("refresh", res.data)
        user = User.objects.get(email="priya@gmail.com")
        self.assertEqual((user.username, user.first_name), ("priya", "Priya"))
        self.assertFalse(user.has_usable_password())
        verify.assert_called_once_with("fake-id-token", "test-client.apps.googleusercontent.com")
        # the returned token works on protected endpoints
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        self.assertEqual(self.client.get(f"{API}/profile/").data["email"], "priya@gmail.com")

    def test_existing_email_logs_into_same_account(self):
        existing = User.objects.create_user("priya_s", email="priya@gmail.com", password=PASSWORD)
        res, _ = self.post()
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data["created"])
        self.assertEqual(res.data["user"]["id"], existing.id)
        self.assertEqual(User.objects.filter(email__iexact="priya@gmail.com").count(), 1)

    def test_username_clash_gets_unique_name(self):
        User.objects.create_user("Priya", email="other@example.com", password=PASSWORD)
        res, _ = self.post()
        self.assertEqual(res.data["user"]["username"], "priya2")

    def test_invalid_token_rejected(self):
        res, _ = self.post(side_effect=ValueError("bad signature"))
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(User.objects.filter(email__iexact="priya@gmail.com").exists())

    def test_unverified_email_rejected(self):
        res, _ = self.post(claims={**self.CLAIMS, "email_verified": False})
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_not_configured_and_missing_credential(self):
        res, _ = self.post(client_id="")
        self.assertEqual(res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        from django.test import override_settings
        with override_settings(GOOGLE_CLIENT_ID="x"):
            self.assertEqual(self.client.post(self.URL, {}, format="json").status_code, status.HTTP_400_BAD_REQUEST)

    def test_real_verifier_rejects_garbage_token(self):
        from server.services.google_auth import verify_google_token
        with self.assertRaises(ValueError):
            verify_google_token("not-a-real-token", "test-client.apps.googleusercontent.com")


class ProfileTests(AuthenticatedTestCase):

    def test_get_profile(self):
        res = self.client.get(f"{API}/profile/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["username"], "alice")
        self.assertEqual(res.data["email"], "alice@example.com")

    def test_partial_update_profile(self):
        res = self.client.put(f"{API}/profile/update/", {"first_name": "Alice"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, "Alice")
        self.assertEqual(self.user.email, "alice@example.com")
