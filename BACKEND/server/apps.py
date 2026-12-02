from django.apps import AppConfig


def _watch_env_file(sender, **kwargs):
    """Make `runserver` restart when BACKEND/.env changes (e.g. after adding an API key)."""
    from django.conf import settings
    sender.extra_files.add(settings.BASE_DIR / ".env")


class ServerConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "server"

    def ready(self):
        from django.utils.autoreload import autoreload_started
        autoreload_started.connect(_watch_env_file)
        from . import signals  # noqa: F401  (hash-chained audit log)
