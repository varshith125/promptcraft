from django.contrib import admin

from .models import AddCategories, AuditLog, Category, ChatHistory


@admin.register(ChatHistory)
class ChatHistoryAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "model", "short_prompt", "timestamp")
    list_filter = ("model",)
    search_fields = ("prompt", "response", "user__username")

    @admin.display(description="Prompt")
    def short_prompt(self, obj):
        return (obj.prompt or "")[:60]


@admin.register(AddCategories)
class CategoryNameAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "category_name", "timestamp")


@admin.register(Category)
class CategoryItemAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "category", "timestamp")


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    """Read-only: the audit log must never be edited by hand."""

    list_display = ("user", "seq", "action", "chat_id", "short_hash", "timestamp")
    list_filter = ("action",)

    @admin.display(description="Hash")
    def short_hash(self, obj):
        return obj.hash[:16] + "…"

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
