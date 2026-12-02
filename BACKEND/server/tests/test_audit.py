"""Hash-chained audit log, including tampering directly in the database."""
from rest_framework import status

from server.models import ChatHistory

from .base import API, AuthenticatedTestCase


class HashChainAuditTests(AuthenticatedTestCase):
    """Every chat change is logged in a hash chain, and tampering in the database is detected."""

    def save_chat(self, prompt="What is Django?", response="A web framework"):
        return self.client.post(f"{API}/chat-history/", {"prompt": prompt, "response": response, "model": "gemini-2.5-flash"}, format="json").data

    def verify(self):
        return self.client.get(f"{API}/audit/verify/").data

    def raw_sql(self, sql, params):
        from django.db import connection
        with connection.cursor() as c:
            c.execute(sql, params)

    def test_entries_are_linked_like_a_chain(self):
        from server.services.audit import GENESIS_HASH
        from server.models import AuditLog
        self.save_chat("one"); self.save_chat("two")
        first, second = AuditLog.objects.filter(user=self.user).order_by("seq")
        self.assertEqual((first.seq, first.prev_hash, first.action), (1, GENESIS_HASH, "create"))
        self.assertEqual((second.seq, second.prev_hash), (2, first.hash))

    def test_normal_use_keeps_chain_valid(self):
        chat = self.save_chat()
        self.client.patch(f"{API}/chat-history/{chat['id']}/", {"response": "Better answer"}, format="json")
        self.save_chat("another")
        self.client.delete(f"{API}/chat-history/{chat['id']}/")
        result = self.verify()
        self.assertTrue(result["valid"], result["problems"])
        self.assertEqual((result["entries"], result["chats"]), (4, 1))
        actions = [e["action"] for e in self.client.get(f"{API}/audit/log/").data]
        self.assertEqual(actions, ["delete", "create", "update", "create"])  # newest first

    def test_chat_edited_in_database_is_detected(self):
        chat = self.save_chat()
        self.raw_sql("UPDATE chat_history SET response = %s WHERE id = %s", ["hacked", chat["id"]])
        result = self.verify()
        self.assertFalse(result["valid"])
        self.assertIn(f"Chat #{chat['id']} was changed outside the app.", result["problems"])

    def test_chat_deleted_in_database_is_detected(self):
        chat = self.save_chat()
        self.raw_sql("DELETE FROM chat_history WHERE id = %s", [chat["id"]])
        self.assertIn(f"Chat #{chat['id']} was deleted outside the app.", self.verify()["problems"])

    def test_log_entry_edited_is_detected(self):
        self.save_chat()
        self.raw_sql("UPDATE audit_log SET action = %s WHERE user_id = %s AND seq = 1", ["update", self.user.id])
        self.assertIn("Log entry #1 was edited.", self.verify()["problems"])

    def test_log_entry_deleted_is_detected(self):
        self.save_chat("one"); self.save_chat("two"); self.save_chat("three")
        self.raw_sql("DELETE FROM audit_log WHERE user_id = %s AND seq = 2", [self.user.id])
        problems = self.verify()["problems"]
        self.assertIn("Log entry #2 is missing (deleted from the database).", problems)

    def test_chains_are_per_user(self):
        from server.models import ChatHistory
        ChatHistory.objects.create(user=self.other, prompt="bob", response="r")
        self.save_chat()
        result = self.verify()
        self.assertTrue(result["valid"])
        self.assertEqual(result["entries"], 1)

    def test_deleting_a_user_with_chats_works(self):
        self.save_chat()
        self.user.delete()
        from server.models import AuditLog
        self.assertFalse(AuditLog.objects.filter(user_id=self.user.id).exists())

    def test_audit_endpoints_require_login(self):
        self.client.credentials()
        self.assertEqual(self.client.get(f"{API}/audit/verify/").status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get(f"{API}/audit/log/").status_code, status.HTTP_401_UNAUTHORIZED)
