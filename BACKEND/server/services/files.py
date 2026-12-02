"""Read uploaded files so the AI can study them.

Supported
  * text & code: .txt .md .py .js .ts .java .c .sql .json .csv .html ... (and any
    other file that decodes as UTF-8 text)
  * PDF   (.pdf)  via pypdf
  * Word  (.docx) via the standard library (a .docx is a zip of XML files)
  * images (.png .jpg .gif .webp) - kept as-is and shown to vision models

The extracted text / image is saved as an Attachment (models.py) so a conversation
keeps its files. build_context() turns a conversation's files into model input.
"""
import base64
import io
import re
import zipfile
from pathlib import PurePosixPath
from xml.etree import ElementTree

MAX_FILE_BYTES = 10 * 1024 * 1024       # 10 MB per file
MAX_FILE_CHARS = 120_000                # text kept per file (longer files are cut)
MAX_TOTAL_CHARS = 400_000               # all files of one conversation together
MAX_IMAGE_BYTES = 5 * 1024 * 1024       # images are resized in the browser first
MAX_IMAGES = 8                          # images sent to the model per request (newest kept)

# Folders that are never useful to an AI (dependencies, build output, VCS data)
IGNORED_DIRS = {"node_modules", ".git", "__pycache__", "dist", "build", ".venv", "venv", ".next", ".idea", ".vscode"}

# Shown to the AI as a hint about the file type
LANGUAGES = {
    ".py": "python", ".js": "javascript", ".jsx": "jsx", ".ts": "typescript", ".tsx": "tsx", ".java": "java",
    ".c": "c", ".cpp": "cpp", ".cs": "csharp", ".go": "go", ".rs": "rust", ".rb": "ruby", ".php": "php",
    ".sql": "sql", ".html": "html", ".css": "css", ".json": "json", ".yaml": "yaml", ".yml": "yaml",
    ".md": "markdown", ".sh": "bash", ".ps1": "powershell", ".kt": "kotlin", ".swift": "swift", ".csv": "csv",
}

# Recognise images by their first bytes, not by the (easily faked) file name
IMAGE_SIGNATURES = [
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
]
UNSUPPORTED_IMAGES = {".bmp", ".heic", ".heif", ".svg", ".tif", ".tiff"}
UNSUPPORTED_OTHER = {".zip", ".rar", ".7z", ".exe", ".dll", ".mp3", ".mp4", ".mov", ".doc", ".xls", ".xlsx", ".ppt", ".pptx"}

W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


class FileError(Exception):
    """A file we can't read (too big, binary, broken...). The message is shown to the user."""


def is_ignored(path: str) -> bool:
    return any(part in IGNORED_DIRS for part in PurePosixPath(path.replace("\\", "/")).parts[:-1])


def image_mime(data: bytes) -> str:
    """MIME type if the bytes are a supported image, else ""."""
    for signature, mime in IMAGE_SIGNATURES:
        if data.startswith(signature):
            return mime
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return ""


def _decode_text(data: bytes) -> str:
    if b"\x00" in data[:8000]:
        raise FileError("This looks like a binary file, not text.")
    for encoding in ("utf-8-sig", "utf-16"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1")


def _read_pdf(data: bytes) -> str:
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise FileError("This PDF is password-protected.")
        pages = [f"[Page {i}]\n{(page.extract_text() or '').strip()}" for i, page in enumerate(reader.pages, start=1)]
    except PdfReadError as e:
        raise FileError(f"Could not read this PDF ({e}).")
    text = "\n\n".join(pages).strip()
    if not re.search(r"\w", text.replace("[Page", "")):
        raise FileError("This PDF has no selectable text (it may be a scanned image).")
    return text


def _read_docx(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            root = ElementTree.fromstring(z.read("word/document.xml"))
    except (zipfile.BadZipFile, KeyError, ElementTree.ParseError):
        raise FileError("Could not read this Word document.")
    paragraphs = []
    for p in root.iter(f"{W_NS}p"):
        text = "".join(t.text or "" for t in p.iter(f"{W_NS}t"))
        if text.strip():
            paragraphs.append(text)
    return "\n".join(paragraphs)


def extract(name: str, data: bytes) -> dict:
    """Read one file. Returns the fields of an Attachment, or raises FileError.

    documents / code -> {"kind": "text",  "text", "language", "chars", "truncated"}
    images           -> {"kind": "image", "data", "mime"}
    """
    if len(data) > MAX_FILE_BYTES:
        raise FileError("File is larger than 10 MB.")
    suffix = PurePosixPath(name.lower()).suffix
    if name.lower().endswith(".env.example"):
        suffix = ".env.example"

    mime = image_mime(data)
    if mime:
        if len(data) > MAX_IMAGE_BYTES:
            raise FileError("Image is larger than 5 MB.")
        return {"name": name, "kind": "image", "mime": mime, "size": len(data), "data": data}

    if suffix == ".pdf":
        text = _read_pdf(data)
    elif suffix == ".docx":
        text = _read_docx(data)
    elif suffix in UNSUPPORTED_IMAGES:
        raise FileError("This image format isn't supported. Use PNG, JPG, GIF or WebP.")
    elif suffix in UNSUPPORTED_OTHER:
        raise FileError(f"{suffix} files aren't supported yet.")
    else:
        text = _decode_text(data)  # code / text, or any other file that is really text

    text = text.replace("\r\n", "\n").strip()
    if not text:
        raise FileError("The file is empty.")
    return {
        "name": name,
        "kind": "text",
        "size": len(data),
        "language": LANGUAGES.get(suffix, ""),
        "chars": min(len(text), MAX_FILE_CHARS),
        "truncated": len(text) > MAX_FILE_CHARS,
        "text": text[:MAX_FILE_CHARS],
    }


def build_context(attachments) -> tuple:
    """Turn a conversation's files (Attachment objects) into model input.

    Returns (context_text, images):
      context_text  instructions + every document, given to the model as background
      images        [{"mime", "data" (base64)}] for vision models (newest MAX_IMAGES)
    """
    budget = MAX_TOTAL_CHARS
    blocks, images = [], []
    for a in attachments:
        if a.kind == "image":
            images.append({"mime": a.mime, "data": base64.b64encode(bytes(a.data)).decode(), "name": a.name})
            continue
        if not a.text or budget <= 0:
            continue
        cut = a.text[:budget]
        budget -= len(cut)
        note = "\n[... file cut here because it is very long ...]" if len(cut) < len(a.text) or a.truncated else ""
        blocks.append(f"===== FILE: {a.name} =====\n```{a.language}\n{cut}\n```{note}\n===== END OF {a.name} =====")

    images = images[-MAX_IMAGES:]
    if not blocks and not images:
        return "", []
    parts = ["The user shared files in this conversation. Read them carefully and use them to answer "
             "this and any follow-up questions. Refer to files by name."]
    if images:
        parts.append(f"Images attached: {', '.join(i['name'] for i in images)} (you can see them).")
    parts.extend(blocks)
    return "\n\n".join(parts), [{"mime": i["mime"], "data": i["data"]} for i in images]
