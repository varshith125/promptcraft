"""Convert between models and JSON for the API."""
from django.contrib.auth import get_user_model, password_validation
from django.core import exceptions
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import AddCategories, Category, ChatHistory, Conversation

User = get_user_model()


# --------------------------------------------------------------------------- users & auth

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "date_joined"]
        read_only_fields = ["id", "date_joined"]


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, trim_whitespace=False)  # never sent back

    class Meta:
        model = User
        fields = ["username", "email", "first_name", "last_name", "password"]

    def validate(self, attrs):
        # Run Django's password rules (length, common passwords, similarity to username...)
        candidate = User(**{k: v for k, v in attrs.items() if k != "password"})
        try:
            password_validation.validate_password(attrs.get("password"), candidate)
        except exceptions.ValidationError as e:
            raise serializers.ValidationError({"password": list(e.messages)})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        return User.objects.create_user(password=password, **validated_data)  # hashes the password


class LoginSerializer(TokenObtainPairSerializer):
    """POST {username, password} -> {access, refresh, user}"""

    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = UserSerializer(self.user).data
        return data


# --------------------------------------------------------------------------- chats & categories

class ChatHistorySerializer(serializers.ModelSerializer):
    conversation = serializers.PrimaryKeyRelatedField(queryset=Conversation.objects.all(), required=False, allow_null=True)

    class Meta:
        model = ChatHistory
        fields = ["id", "user", "conversation", "prompt", "response", "model", "attachments", "timestamp"]
        read_only_fields = ["id", "user", "timestamp"]

    def validate_conversation(self, value):
        request = self.context.get("request")
        if value and request and value.user_id != request.user.id:
            raise serializers.ValidationError("Conversation not found.")
        return value

    def validate_attachments(self, value):
        """Short summary of the files sent with this question (the files themselves are Attachment rows)."""
        if not isinstance(value, list):
            raise serializers.ValidationError("Must be a list.")
        clean = []
        for a in value[:200]:
            if not isinstance(a, dict):
                continue
            item = {"name": str(a.get("name", ""))[:300], "kind": "image" if a.get("kind") == "image" else "text",
                    "chars": int(a.get("chars") or 0)}
            if str(a.get("id", "")).isdigit():
                item["id"] = int(a["id"])
            clean.append(item)
        return clean


class CategoryNameSerializer(serializers.ModelSerializer):
    """A category the user created (AddCategories table)."""

    class Meta:
        model = AddCategories
        fields = ["id", "category_name", "timestamp"]
        read_only_fields = ["id", "timestamp"]


class CategoryItemSerializer(serializers.ModelSerializer):
    """A prompt + answer saved into a category (Category table)."""

    class Meta:
        model = Category
        fields = ["id", "user", "category", "prompt", "response", "timestamp"]
        read_only_fields = ["id", "user", "timestamp"]
