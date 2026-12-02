"""Delete uploads that were never sent in a conversation (e.g. the user removed them).

Run it daily, for example from a scheduled job:  python manage.py cleanup_attachments
"""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from server.models import Attachment


class Command(BaseCommand):
    help = "Delete attachments older than --hours (default 24) that don't belong to a conversation."

    def add_arguments(self, parser):
        parser.add_argument("--hours", type=int, default=24)

    def handle(self, *args, **options):
        cutoff = timezone.now() - timedelta(hours=options["hours"])
        deleted, _ = Attachment.objects.filter(conversation__isnull=True, created_at__lt=cutoff).delete()
        self.stdout.write(self.style.SUCCESS(f"Deleted {deleted} unused attachment(s)."))
