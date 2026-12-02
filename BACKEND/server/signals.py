"""Write a hash-chained audit entry whenever a chat is created, changed or deleted through Django.

Changes made directly in the database (pgAdmin, raw SQL) don't go through here,
which is exactly what audit.verify() detects.
"""
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models.signals import post_delete, post_save, pre_delete
from django.dispatch import receiver

from .services import audit
from .models import ChatHistory

User = get_user_model()


@receiver(post_save, sender=ChatHistory)
def log_chat_saved(sender, instance, created, raw=False, **kwargs):
    if raw or instance.user_id is None:  # raw = loading fixtures
        return
    audit.append(instance.user_id, "create" if created else "update", instance.id, audit.chat_content_hash(instance))


@receiver(post_delete, sender=ChatHistory)
def log_chat_deleted(sender, instance, **kwargs):
    user_id = instance.user_id
    if user_id is None or user_id in audit.deleting_users() or not User.objects.filter(pk=user_id).exists():
        return  # the whole account is being deleted; its log is deleted with it
    audit.append(user_id, "delete", instance.id, audit.chat_content_hash(instance))


# Deleting a user also deletes their chats (CASCADE), in either order. Remember which
# user is going away until the transaction finishes, so those chat deletes aren't logged.
@receiver(pre_delete, sender=User)
def mark_user_deleting(sender, instance, **kwargs):
    deleting = audit.deleting_users()
    deleting.add(instance.pk)
    transaction.on_commit(lambda pk=instance.pk: deleting.discard(pk))
