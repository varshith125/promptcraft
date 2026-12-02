from rest_framework import status
from rest_framework.generics import RetrieveUpdateDestroyAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import AddCategories, Category
from ..serializers import CategoryItemSerializer, CategoryNameSerializer


class CategoryListCreateView(APIView):
    """GET  /get_categories/ (and /Add-category/) - the user's categories, newest first
    POST /Add-category/ {category_name}        - create a category"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        categories = AddCategories.objects.filter(user=request.user).order_by("-timestamp")
        return Response(CategoryNameSerializer(categories, many=True).data)

    def post(self, request):
        serializer = CategoryNameSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        category = serializer.save(user=request.user)
        return Response(CategoryNameSerializer(category).data, status=status.HTTP_201_CREATED)


class CategoryItemCreateView(APIView):
    """POST /category/ {category, prompt, response} - save a prompt into a category."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CategoryItemSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = serializer.save(user=request.user)
        return Response(CategoryItemSerializer(item).data, status=status.HTTP_201_CREATED)


class CategoryItemsByNameView(APIView):
    """GET /category/user/<name>/ - prompts saved in one category (name is case-insensitive)."""

    permission_classes = [IsAuthenticated]

    def get(self, request, category_name):
        items = Category.objects.filter(user=request.user, category__iexact=category_name).order_by("-timestamp")
        return Response(CategoryItemSerializer(items, many=True).data)


class CategoryItemDetailView(RetrieveUpdateDestroyAPIView):
    """GET / PATCH / DELETE /category/<id>/ - only the owner can touch an item."""

    permission_classes = [IsAuthenticated]
    serializer_class = CategoryItemSerializer
    http_method_names = ["get", "patch", "delete"]

    def get_queryset(self):
        return Category.objects.filter(user=self.request.user)
