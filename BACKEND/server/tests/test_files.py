"""Uploading files / folders / images, and chatting about them in a conversation."""
import io
import os
import zipfile
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status

from server.models import Attachment, ChatHistory, Conversation
from server.services import files

from .base import API, AuthenticatedTestCase

ALL_KEYS = {"GEMINI_API_KEY": "g", "GROQ_API_KEY": "q", "OPENROUTER_API_KEY": "o"}
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64   # enough for the signature check


def make_docx(paragraphs):
    xml = ('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
           + "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in paragraphs) + "</w:body></w:document>")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    return buf.getvalue()


def make_pdf(text):
    """A tiny but real one-page PDF with a line of text."""
    stream = f"BT /F1 24 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = io.BytesIO(), []
    out.write(b"%PDF-1.4\n")
    for i, obj in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n" % i + obj + b"\nendobj\n")
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
    for off in offsets:
        out.write(b"%010d 00000 n \n" % off)
    out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objects) + 1, xref))
    return out.getvalue()


class FilesTestCase(AuthenticatedTestCase):

    def setUp(self):
        super().setUp()
        from django.core.cache import cache
        cache.clear()
        env = patch.dict(os.environ, ALL_KEYS)
        env.start()
        self.addCleanup(env.stop)

    def upload(self, *items, paths=None):
        data = {"files": [SimpleUploadedFile(name, content) for name, content in items]}
        if paths:
            data["paths"] = paths
        return self.client.post(f"{API}/files/extract/", data, format="multipart")


class ExtractTests(FilesTestCase):

    def test_reads_code_text_word_pdf_and_images(self):
        res = self.upload(("app.py", b"def add(a, b):\n    return a + b\n"),
                          ("report.docx", make_docx(["Quarterly report", "Revenue grew 20%"])),
                          ("paper.pdf", make_pdf("Hello from a PDF")),
                          ("screenshot.png", PNG))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        by_name = {f["name"]: f for f in res.data["files"]}
        self.assertTrue(all("text" not in f for f in res.data["files"]))  # contents are never sent back
        saved = {a.name: a for a in Attachment.objects.filter(user=self.user)}
        self.assertEqual(saved["app.py"].language, "python")
        self.assertIn("return a + b", saved["app.py"].text)
        self.assertEqual(saved["report.docx"].text, "Quarterly report\nRevenue grew 20%")
        self.assertIn("Hello from a PDF", saved["paper.pdf"].text)
        self.assertEqual((by_name["screenshot.png"]["kind"], saved["screenshot.png"].mime), ("image", "image/png"))
        self.assertEqual(bytes(saved["screenshot.png"].data), PNG)

    def test_folder_paths_ignored_dirs_and_bad_files(self):
        res = self.upload(("main.js", b"console.log(1)"), ("lodash.js", b"x"), ("photo.heic", b"\x00\x00"),
                          ("data.bin", b"\x00\x01\x02"),
                          paths=["src/main.js", "node_modules/lodash/lodash.js", "public/photo.heic", "data.bin"])
        results = {f["name"]: f for f in res.data["files"]}
        self.assertIn("id", results["src/main.js"])
        self.assertIn("Skipped", results["node_modules/lodash/lodash.js"]["error"])
        self.assertIn("image format", results["public/photo.heic"]["error"])
        self.assertIn("binary", results["data.bin"]["error"])

    def test_long_files_are_cut_and_big_files_rejected(self):
        with patch.object(files, "MAX_FILE_CHARS", 10):
            res = self.upload(("long.txt", b"0123456789ABCDEF"))
        self.assertTrue(res.data["files"][0]["truncated"])
        self.assertEqual(Attachment.objects.get(id=res.data["files"][0]["id"]).text, "0123456789")
        with patch.object(files, "MAX_FILE_BYTES", 5):
            res = self.upload(("big.txt", b"123456789"))
        self.assertIn("larger than", res.data["files"][0]["error"])

    def test_file_content_is_owner_only(self):
        file_id = self.upload(("screenshot.png", PNG)).data["files"][0]["id"]
        res = self.client.get(f"{API}/files/{file_id}/content/")
        self.assertEqual((res.status_code, res["Content-Type"]), (200, "image/png"))
        self.login(self.other)
        self.assertEqual(self.client.get(f"{API}/files/{file_id}/content/").status_code, status.HTTP_404_NOT_FOUND)

    def test_requires_login_and_files(self):
        self.assertEqual(self.client.post(f"{API}/files/extract/", {}, format="multipart").status_code, status.HTTP_400_BAD_REQUEST)
        self.client.credentials()
        self.assertEqual(self.upload(("a.txt", b"hi")).status_code, status.HTTP_401_UNAUTHORIZED)


class ChatWithFilesTests(FilesTestCase):

    def ask(self, **body):
        with patch("server.services.ai._call_model", return_value="ok") as call:
            res = self.client.post(f"{API}/ai/chat/", body, format="json")
        return res, (call.call_args.args if call.called else None)

    def test_file_text_is_sent_as_context(self):
        file_id = self.upload(("app.py", b"def add(a, b): return a + b")).data["files"][0]["id"]
        res, (model, req) = self.ask(prompt="What does this do?", model="auto", attachment_ids=[file_id])
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("===== FILE: app.py =====", req.context)
        self.assertIn("def add(a, b)", req.context)
        self.assertEqual(req.question, "What does this do?")
        self.assertEqual(res.data["route"]["task"], "code")  # .py file -> coding

    def test_follow_up_question_keeps_history_and_files(self):
        file_id = self.upload(("plan.txt", b"Launch is on March 14")).data["files"][0]["id"]
        history = [{"role": "user", "content": "When is the launch?"}, {"role": "assistant", "content": "March 14."}]
        res, (model, req) = self.ask(prompt="And who owns it?", model="gemini-2.5-flash", history=history, attachment_ids=[file_id])
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(req.history, history)
        self.assertIn("Launch is on March 14", req.context)

    def test_images_go_to_a_vision_model(self):
        img = self.upload(("error.png", PNG)).data["files"][0]["id"]
        res, (model, req) = self.ask(prompt="What does this error mean?", model="auto", attachment_ids=[img])
        self.assertEqual((res.data["route"]["task"], model), ("image", "gemini-2.5-flash"))
        self.assertEqual(req.images[0]["mime"], "image/png")
        # a text-only model is swapped for one that can see images...
        res, (model, _) = self.ask(prompt="Explain", model="groq:openai/gpt-oss-120b", attachment_ids=[img])
        self.assertTrue(model == "gemini-2.5-flash" and "can't read images" in res.data["route"]["reason"])
        # ...but Compare (no fallback) says so instead
        res, _ = self.ask(prompt="Explain", model="groq:openai/gpt-oss-120b", attachment_ids=[img], fallback=False)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_files_without_question_and_large_input_routing(self):
        file_id = self.upload(("book.txt", ("word " * 5000).encode())).data["files"][0]["id"]
        res, (model, req) = self.ask(prompt="", model="auto", attachment_ids=[file_id])
        self.assertIn("Please study the attached file(s)", req.question)
        self.assertEqual(model, "gemini-2.5-flash")  # large input -> long-context model

    def test_cannot_use_someone_elses_file(self):
        theirs = Attachment.objects.create(user=self.other, name="secret.txt", text="TOP SECRET")
        res, call = self.ask(prompt="read it", attachment_ids=[theirs.id])
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIsNone(call)

    def test_bad_input(self):
        self.assertEqual(self.ask(prompt="hi", attachment_ids="nope")[0].status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.ask(prompt="hi", history="nope")[0].status_code, status.HTTP_400_BAD_REQUEST)


class ConversationTests(FilesTestCase):

    def test_save_turns_reopen_and_delete(self):
        conv = self.client.post(f"{API}/conversations/", {"title": "Launch plan"}, format="json").data
        file_id = self.upload(("plan.txt", b"Launch is on March 14")).data["files"][0]["id"]
        for prompt, answer, attach in [("When is the launch?", "March 14.", [{"id": file_id, "name": "plan.txt", "chars": 21}]),
                                       ("Thanks!", "You're welcome.", [])]:
            res = self.client.post(f"{API}/chat-history/", {"prompt": prompt, "response": answer, "model": "gemini-2.5-flash",
                                                            "conversation": conv["id"], "attachments": attach}, format="json")
            self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Attachment.objects.get(id=file_id).conversation_id, conv["id"])  # kept for reopening

        opened = self.client.get(f"{API}/conversations/{conv['id']}/").data
        self.assertEqual([t["prompt"] for t in opened["turns"]], ["When is the launch?", "Thanks!"])
        self.assertEqual([f["name"] for f in opened["files"]], ["plan.txt"])

        self.assertEqual(self.client.delete(f"{API}/conversations/{conv['id']}/").status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ChatHistory.objects.filter(conversation_id=conv["id"]).exists())
        self.assertFalse(Attachment.objects.filter(id=file_id).exists())
        verify = self.client.get(f"{API}/audit/verify/").data
        self.assertTrue(verify["valid"], verify["problems"])  # deletes are recorded in the hash chain

    def test_conversations_are_private(self):
        conv = Conversation.objects.create(user=self.other, title="Bob's")
        self.assertEqual(self.client.get(f"{API}/conversations/{conv.id}/").status_code, status.HTTP_404_NOT_FOUND)
        res = self.client.post(f"{API}/chat-history/", {"prompt": "p", "response": "r", "conversation": conv.id}, format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_cleanup_removes_unused_uploads(self):
        from datetime import timedelta
        from django.core.management import call_command
        from django.utils import timezone
        old = Attachment.objects.create(user=self.user, name="old.txt", text="x")
        Attachment.objects.filter(id=old.id).update(created_at=timezone.now() - timedelta(days=2))
        fresh = Attachment.objects.create(user=self.user, name="new.txt", text="x")
        call_command("cleanup_attachments", stdout=io.StringIO())
        self.assertEqual(list(Attachment.objects.values_list("id", flat=True)), [fresh.id])


class ProviderFormatTests(FilesTestCase):
    """History, files and images are sent in each provider's own format."""

    def test_gemini_and_openai_bodies(self):
        from server.services import ai
        req = ai.ChatRequest(question="What's in the image?", context="FILES...",
                             history=[{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}],
                             images=[{"mime": "image/png", "data": "QUJD"}])
        g = ai._gemini_body(req)
        self.assertEqual([c["role"] for c in g["contents"]], ["user", "model", "user"])
        self.assertEqual(g["contents"][-1]["parts"][1], {"inline_data": {"mime_type": "image/png", "data": "QUJD"}})
        self.assertEqual(g["systemInstruction"]["parts"][0]["text"], "FILES...")
        m = ai._openai_messages(req)
        self.assertEqual([x["role"] for x in m], ["system", "user", "assistant", "user"])
        self.assertEqual(m[-1]["content"][1]["image_url"]["url"], "data:image/png;base64,QUJD")
