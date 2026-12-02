"""HTTP layer: thin views that validate input, call a service and return JSON.

auth.py        register, login, Google sign-in, logout, profile
chat.py        save / list / update / delete chat history
conversations.py  open / delete a whole conversation (messages + files)
categories.py  categories and the prompts saved in them
ai.py          list models, ask a model (normal or streaming)
files.py       read uploaded files so they can be attached to a message
audit.py       hash-chain verification and log
"""
from .ai import AIChatStreamView, AIChatView, AIModelsView
from .audit import AuditLogView, AuditVerifyView
from .auth import GoogleLoginView, LoginView, LogoutView, ProfileView, RegisterView, UpdateProfileView
from .categories import CategoryItemCreateView, CategoryItemDetailView, CategoryItemsByNameView, CategoryListCreateView
from .chat import ChatHistoryCreateView, ChatHistoryDetailView, ChatHistoryListView
from .conversations import ConversationCreateView, ConversationDetailView
from .files import FileContentView, FileExtractView
