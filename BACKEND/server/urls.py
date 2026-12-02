"""API routes, mounted under /api/v7/ (see backend/urls.py)."""
from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from . import views

urlpatterns = [
    # ---- authentication (JWT)
    path("register/", views.RegisterView.as_view(), name="register"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("auth/google/", views.GoogleLoginView.as_view(), name="google-login"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("logout/", views.LogoutView.as_view(), name="logout"),

    # ---- profile
    path("profile/", views.ProfileView.as_view(), name="user_profile"),
    path("profile/update/", views.UpdateProfileView.as_view(), name="update_profile"),

    # ---- AI
    path("ai/models/", views.AIModelsView.as_view(), name="ai-models"),
    path("ai/chat/", views.AIChatView.as_view(), name="ai-chat"),
    path("ai/chat/stream/", views.AIChatStreamView.as_view(), name="ai-chat-stream"),
    path("files/extract/", views.FileExtractView.as_view(), name="files-extract"),
    path("files/<int:pk>/content/", views.FileContentView.as_view(), name="file-content"),

    # ---- chat history
    path("chat-history/", views.ChatHistoryCreateView.as_view(), name="chat-history"),
    path("chat-history/user/", views.ChatHistoryListView.as_view(), name="user-chat-history"),
    path("chat-history/<int:pk>/", views.ChatHistoryDetailView.as_view(), name="chat-history-detail"),

    # ---- conversations (several questions + answers, and their files)
    path("conversations/", views.ConversationCreateView.as_view(), name="conversation-create"),
    path("conversations/<int:pk>/", views.ConversationDetailView.as_view(), name="conversation-detail"),

    # ---- hash-chained audit log
    path("audit/verify/", views.AuditVerifyView.as_view(), name="audit-verify"),
    path("audit/log/", views.AuditLogView.as_view(), name="audit-log"),

    # ---- categories (paths kept as-is so the frontend keeps working)
    path("Add-category/", views.CategoryListCreateView.as_view(), name="Add-category"),
    path("get_categories/", views.CategoryListCreateView.as_view(), name="all_categories"),
    path("category/", views.CategoryItemCreateView.as_view(), name="category-create"),
    path("category/<int:pk>/", views.CategoryItemDetailView.as_view(), name="category-item-detail"),
    path("category/user/<str:category_name>/", views.CategoryItemsByNameView.as_view(), name="user-category-filter"),
]
