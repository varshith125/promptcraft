"""Shared test helpers. Run all tests with:  python manage.py test server"""
from django.contrib.auth.models import User
from rest_framework.test import APITestCase

API = "/api/v7"
PASSWORD = "Xk9!plmQ22zz"


class AuthenticatedTestCase(APITestCase):
    """Creates two users and logs in as the first one."""

    def setUp(self):
        self.user = User.objects.create_user("alice", email="alice@example.com", password=PASSWORD)
        self.other = User.objects.create_user("bob", password=PASSWORD)
        self.login(self.user)

    def login(self, user):
        res = self.client.post(f"{API}/login/", {"username": user.username, "password": PASSWORD}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
