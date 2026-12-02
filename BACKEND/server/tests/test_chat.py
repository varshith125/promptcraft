"""Chat history and categories."""
from rest_framework import status

from server.models import AddCategories, Category, ChatHistory

from .base import API, AuthenticatedTestCase


class ChatHistoryTests(AuthenticatedTestCase):

    def test_save_and_list_history(self):
        res = self.client.post(f"{API}/chat-history/", {"prompt": "What is Django?", "response": "A web framework"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["user"], self.user.id)
        listing = self.client.get(f"{API}/chat-history/user/")
        self.assertEqual(len(listing.data), 1)
        self.assertEqual(listing.data[0]["prompt"], "What is Django?")

    def test_history_newest_first(self):
        self.client.post(f"{API}/chat-history/", {"prompt": "first", "response": "r"}, format="json")
        self.client.post(f"{API}/chat-history/", {"prompt": "second", "response": "r"}, format="json")
        listing = self.client.get(f"{API}/chat-history/user/")
        self.assertEqual([i["prompt"] for i in listing.data], ["second", "first"])

    def test_client_cannot_set_user_field(self):
        res = self.client.post(f"{API}/chat-history/", {"prompt": "p", "response": "r", "user": self.other.id}, format="json")
        self.assertEqual(res.data["user"], self.user.id)

    def test_users_only_see_their_own_history(self):
        ChatHistory.objects.create(user=self.other, prompt="bob secret", response="r")
        listing = self.client.get(f"{API}/chat-history/user/")
        self.assertEqual(listing.data, [])

    def test_delete_own_history(self):
        item = ChatHistory.objects.create(user=self.user, prompt="p", response="r")
        res = self.client.delete(f"{API}/chat-history/{item.id}/")
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ChatHistory.objects.filter(id=item.id).exists())

    def test_cannot_delete_other_users_history(self):
        item = ChatHistory.objects.create(user=self.other, prompt="p", response="r")
        res = self.client.delete(f"{API}/chat-history/{item.id}/")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(ChatHistory.objects.filter(id=item.id).exists())


class ChatHistoryModelTests(AuthenticatedTestCase):

    def test_saves_model_name(self):
        res = self.client.post(f"{API}/chat-history/", {"prompt": "p", "response": "r", "model": "gemini-2.5-flash"}, format="json")
        self.assertEqual(res.data["model"], "gemini-2.5-flash")

    def test_patch_switches_answer_owner_only(self):
        mine = ChatHistory.objects.create(user=self.user, prompt="p", response="old", model="gemini-2.5-flash")
        theirs = ChatHistory.objects.create(user=self.other, prompt="p", response="old")
        res = self.client.patch(f"{API}/chat-history/{mine.id}/", {"response": "new", "model": "gemini-3.5-flash"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        mine.refresh_from_db()
        self.assertEqual((mine.response, mine.model), ("new", "gemini-3.5-flash"))
        self.assertEqual(self.client.patch(f"{API}/chat-history/{theirs.id}/", {"response": "x"}, format="json").status_code,
                         status.HTTP_404_NOT_FOUND)


class CategoryTests(AuthenticatedTestCase):

    def test_create_and_list_categories(self):
        res = self.client.post(f"{API}/Add-category/", {"category_name": "Education"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        listing = self.client.get(f"{API}/get_categories/")
        self.assertEqual([c["category_name"] for c in listing.data], ["Education"])

    def test_categories_are_private(self):
        AddCategories.objects.create(user=self.other, category_name="BobOnly")
        listing = self.client.get(f"{API}/get_categories/")
        self.assertEqual(listing.data, [])

    def test_save_item_and_filter_case_insensitive(self):
        self.client.post(f"{API}/category/", {"category": "Education", "prompt": "p1", "response": "r1"}, format="json")
        self.client.post(f"{API}/category/", {"category": "Cooking", "prompt": "p2", "response": "r2"}, format="json")
        res = self.client.get(f"{API}/category/user/education/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([i["prompt"] for i in res.data], ["p1"])

    def test_delete_category_item_owner_only(self):
        mine = Category.objects.create(user=self.user, category="Education", prompt="p", response="r")
        theirs = Category.objects.create(user=self.other, category="Education", prompt="p", response="r")
        self.assertEqual(self.client.delete(f"{API}/category/{mine.id}/").status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.delete(f"{API}/category/{theirs.id}/").status_code, status.HTTP_404_NOT_FOUND)
