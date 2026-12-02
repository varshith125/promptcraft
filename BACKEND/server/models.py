# models.py
from django.db import models
from django.contrib.auth.models import User


class Conversation(models.Model):
    """One chat thread: several questions and answers (ChatHistory rows) plus its files."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="conversations")
    title = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "conversation"
        ordering = ["-updated_at"]

    def __str__(self):
        return self.title or f"Conversation {self.pk}"


class ChatHistory(models.Model):
    """One question + answer. Turns of the same chat share a conversation (older rows have none)."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, blank=True, null=True)
    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, null=True, blank=True, related_name="turns")
    prompt = models.TextField(null=True, blank=True)
    response = models.TextField(null=True, blank=True)
    model = models.CharField(max_length=64, blank=True, default="")  # which AI model answered
    attachments = models.JSONField(blank=True, default=list)  # [{"id", "name", "kind", "chars"}] files sent with this question
    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        # user is nullable → guard it
        return self.user.username if self.user else "Anonymous"

    class Meta:
        db_table = "chat_history"


class Category(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, blank=True, null=True)
    category = models.TextField(null=True, blank=True)
    prompt = models.TextField(null=True, blank=True)
    response = models.TextField(null=True, blank=True)
    timestamp = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        # there is no 'name' field → use 'category'
        return self.category or "Unnamed Category"

    class Meta:
        db_table = "category"

class AddCategories(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, blank=True, null=True)
    category_name = models.CharField(max_length=50, null=True)
    timestamp = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'add_categories'


class AuditLog(models.Model):
    """Append-only, hash-chained log of every chat change (one chain per user).

    hash = SHA-256(user, seq, action, chat, content_hash, prev_hash, timestamp)
    Each entry stores the previous entry's hash, so editing or deleting any
    entry breaks the chain. content_hash is a fingerprint of the chat at that
    moment, so a chat edited directly in the database no longer matches.
    See server/audit.py.
    """

    ACTIONS = [("create", "Chat created"), ("update", "Answer changed"), ("delete", "Chat deleted")]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="audit_logs")
    seq = models.PositiveIntegerField()                    # 1, 2, 3 ... per user
    action = models.CharField(max_length=10, choices=ACTIONS)
    chat_id = models.BigIntegerField(null=True, blank=True)  # not a FK: deleted chats keep their history
    content_hash = models.CharField(max_length=64)
    prev_hash = models.CharField(max_length=64)
    hash = models.CharField(max_length=64, unique=True)
    timestamp = models.DateTimeField()

    class Meta:
        db_table = "audit_log"
        ordering = ["user_id", "seq"]
        constraints = [models.UniqueConstraint(fields=["user", "seq"], name="audit_log_unique_user_seq")]

    def __str__(self):
        return f"#{self.seq} {self.action} chat {self.chat_id} ({self.hash[:10]})"


class Attachment(models.Model):
    """A file the user uploaded: the extracted text (documents, code) or the image itself.

    Kept so a reopened conversation still has its files. Only the owner can use it.
    Uploads that never end up in a conversation are removed by `manage.py cleanup_attachments`.
    """

    KINDS = [("text", "Text / document"), ("image", "Image")]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="attachments")
    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, null=True, blank=True, related_name="files")
    name = models.CharField(max_length=300)
    kind = models.CharField(max_length=10, choices=KINDS, default="text")
    language = models.CharField(max_length=30, blank=True, default="")
    mime = models.CharField(max_length=100, blank=True, default="")
    size = models.PositiveIntegerField(default=0)          # bytes uploaded
    chars = models.PositiveIntegerField(default=0)         # characters of extracted text
    truncated = models.BooleanField(default=False)
    text = models.TextField(blank=True, default="")        # documents / code
    data = models.BinaryField(null=True, blank=True)       # images
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "attachment"

    def __str__(self):
        return self.name

    def summary(self) -> dict:
        """What the browser needs to show the file (never the content)."""
        return {"id": self.id, "name": self.name, "kind": self.kind, "language": self.language,
                "mime": self.mime, "size": self.size, "chars": self.chars, "truncated": self.truncated}
