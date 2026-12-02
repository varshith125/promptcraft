from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Attachment
from ..services import files

MAX_FILES_PER_REQUEST = 50   # the browser sends big folders in batches


class FileExtractView(APIView):
    """POST /files/extract/  (multipart: files=<file>..., paths=<relative path>...)

    Reads each file (text, PDF, Word, code, images), saves it as an Attachment owned
    by the user, and returns a summary per file (never the content):
        {"files": [{"id", "name", "kind", "chars", ...} | {"name", "error"}]}
    The ids are then sent with chat requests (attachment_ids). `paths` (optional,
    same order as `files`) keeps folder structure, e.g. "src/app.py".
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]
    throttle_scope = "files"

    def post(self, request):
        uploads = request.FILES.getlist("files")
        paths = request.data.getlist("paths") if hasattr(request.data, "getlist") else []
        if not uploads:
            return Response({"error": "No files were uploaded."}, status=status.HTTP_400_BAD_REQUEST)
        if len(uploads) > MAX_FILES_PER_REQUEST:
            return Response({"error": f"Send at most {MAX_FILES_PER_REQUEST} files per request."}, status=status.HTTP_400_BAD_REQUEST)

        results = []
        for i, upload in enumerate(uploads):
            name = (paths[i] if i < len(paths) and paths[i] else upload.name)[:300]
            if files.is_ignored(name):
                results.append({"name": name, "error": "Skipped (dependency / build folder)."})
                continue
            if upload.size > files.MAX_FILE_BYTES:
                results.append({"name": name, "error": "File is larger than 10 MB."})
                continue
            try:
                info = files.extract(name, upload.read())
            except files.FileError as e:
                results.append({"name": name, "error": str(e)})
                continue
            attachment = Attachment.objects.create(user=request.user, **info)
            results.append(attachment.summary())
        return Response({"files": results})


class FileContentView(APIView):
    """GET /files/<id>/content/ - the file itself: image bytes, or the extracted text.
    Used to show thumbnails / previews when a conversation is reopened. Owner only."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        attachment = get_object_or_404(Attachment, pk=pk, user=request.user)
        if attachment.kind == "image":
            response = HttpResponse(bytes(attachment.data), content_type=attachment.mime or "application/octet-stream")
        else:
            response = HttpResponse(attachment.text, content_type="text/plain; charset=utf-8")
        response["Cache-Control"] = "private, max-age=3600"
        return response
