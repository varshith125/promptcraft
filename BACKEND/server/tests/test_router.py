"""Auto mode: the router picks a model from the prompt."""
import os
from unittest.mock import patch

from django.test import SimpleTestCase
from rest_framework import status

from server.services import router

from .base import API, AuthenticatedTestCase

ALL_KEYS = {"GEMINI_API_KEY": "g", "GROQ_API_KEY": "q", "OPENROUTER_API_KEY": "o"}


class RouterRuleTests(SimpleTestCase):

    def pick(self, prompt, keys=ALL_KEYS):
        with patch.dict(os.environ, keys):
            return router.choose(prompt)

    def test_coding_goes_to_gpt_oss(self):
        r = self.pick("Why does my Python function throw a KeyError? ```def f(d): return d['x']```")
        self.assertEqual((r["task"], r["model"]), ("code", "groq:openai/gpt-oss-120b"))
        self.assertEqual(r["reason"], "Coding task → GPT-OSS 120B")

    def test_writing_goes_to_gemini(self):
        r = self.pick("Write a short story about a lighthouse keeper and a storm")
        self.assertEqual((r["task"], r["model"]), ("writing", "gemini-2.5-flash"))

    def test_math_goes_to_reasoning_model(self):
        self.assertEqual(self.pick("Solve 3x + 7 = 22 step by step")["task"], "math")
        self.assertEqual(self.pick("what is 245 * 19")["task"], "math")

    def test_short_question_goes_to_fastest(self):
        r = self.pick("hi, who are you?")
        self.assertEqual((r["task"], r["model"]), ("quick", "groq:qwen/qwen3.8-27b"))

    def test_long_text_goes_to_long_context_model(self):
        r = self.pick("Summarize this: " + "The meeting covered many topics. " * 80)
        self.assertEqual((r["task"], r["model"]), ("long", "gemini-2.5-flash"))

    def test_skips_providers_without_a_key(self):
        r = self.pick("Fix this JavaScript bug", keys={"GEMINI_API_KEY": "g", "GROQ_API_KEY": "", "OPENROUTER_API_KEY": ""})
        self.assertEqual((r["task"], r["model"]), ("code", "gemini-2.5-flash"))


class AutoModeApiTests(AuthenticatedTestCase):

    def setUp(self):
        super().setUp()
        from django.core.cache import cache
        cache.clear()
        env = patch.dict(os.environ, ALL_KEYS)
        env.start()
        self.addCleanup(env.stop)

    def test_auto_in_normal_chat_returns_route(self):
        with patch("server.services.ai._call_model", return_value="ok") as call:
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "Debug this SQL query", "model": "auto"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["route"]["task"], "code")
        self.assertEqual(call.call_args.args[0], "groq:openai/gpt-oss-120b")

    def test_auto_in_stream_puts_route_in_meta_event(self):
        import json
        with patch("server.services.ai._stream_model", return_value=iter(["Once ", "upon"])):
            res = self.client.post(f"{API}/ai/chat/stream/", {"prompt": "Write a poem about rain", "model": "auto"}, format="json")
            body = b"".join(res.streaming_content).decode()
        events = [json.loads(c[6:]) for c in body.split("\n\n") if c.startswith("data: ")]
        self.assertEqual(events[0]["type"], "meta")
        self.assertEqual(events[0]["route"]["label"], "Writing")
        self.assertEqual(events[0]["model"], "gemini-2.5-flash")
