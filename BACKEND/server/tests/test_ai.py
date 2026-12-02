"""AI endpoint: model list, multi-provider calls, fallback. Providers are mocked."""
from rest_framework import status

from .base import API, AuthenticatedTestCase


class AIChatTests(AuthenticatedTestCase):
    """The AI endpoint keeps the Gemini key on the server. Gemini itself is mocked."""

    def setUp(self):
        super().setUp()
        import os
        from unittest.mock import patch
        from django.core.cache import cache
        cache.clear()  # reset rate-limit counters between tests
        # Pretend every provider has a key, so tests don't depend on the real .env
        env = patch.dict(os.environ, {"GEMINI_API_KEY": "test-gemini", "GROQ_API_KEY": "test-groq", "OPENROUTER_API_KEY": "test-or"})
        env.start()
        self.addCleanup(env.stop)

    def test_requires_login(self):
        self.client.credentials()
        self.assertEqual(self.client.post(f"{API}/ai/chat/", {"prompt": "hi"}, format="json").status_code,
                         status.HTTP_401_UNAUTHORIZED)

    def test_lists_models(self):
        res = self.client.get(f"{API}/ai/models/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn(res.data["default"], [m["id"] for m in res.data["models"]])

    def test_chat_returns_answer_model_and_latency(self):
        from unittest.mock import patch
        with patch("server.services.ai._call_model", return_value="Python is a language") as call:
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "What is Python?", "model": "gemini-3.5-flash"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["response"], "Python is a language")
        self.assertEqual(res.data["model"], "gemini-3.5-flash")
        self.assertIn("latency_ms", res.data)
        self.assertEqual(call.call_args.args[0], "gemini-3.5-flash")
        self.assertEqual(call.call_args.args[1].question, "What is Python?")

    def test_falls_back_to_next_model_when_busy(self):
        from unittest.mock import patch
        from server.services.ai import AIError

        def fake(model, prompt):
            if model == "gemini-2.5-flash":
                raise AIError("busy", status=404)
            return f"answer from {model}"

        with patch("server.services.ai._call_model", side_effect=fake):
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "hi", "model": "gemini-2.5-flash"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotEqual(res.data["model"], "gemini-2.5-flash")

    def test_compare_mode_does_not_fall_back(self):
        from unittest.mock import patch
        from server.services.ai import AIError
        with patch("server.services.ai._call_model", side_effect=AIError("not found", status=404)) as call:
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "hi", "model": "gemini-3.5-flash", "fallback": False}, format="json")
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual({c.args[0] for c in call.call_args_list}, {"gemini-3.5-flash"})

    def test_rejects_empty_prompt_and_unknown_model(self):
        self.assertEqual(self.client.post(f"{API}/ai/chat/", {"prompt": "  "}, format="json").status_code,
                         status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.post(f"{API}/ai/chat/", {"prompt": "hi", "model": "gpt-x"}, format="json").status_code,
                         status.HTTP_400_BAD_REQUEST)


class MultiProviderTests(AIChatTests):
    """Gemini + Groq + OpenRouter behind one endpoint (inherits the fake keys from AIChatTests)."""

    def test_only_configured_providers_are_listed(self):
        import os
        from unittest.mock import patch
        with patch.dict(os.environ, {"GROQ_API_KEY": "", "OPENROUTER_API_KEY": ""}):
            res = self.client.get(f"{API}/ai/models/")
        self.assertEqual({m["provider"] for m in res.data["models"]}, {"gemini"})
        res = self.client.get(f"{API}/ai/models/")
        self.assertEqual({m["provider"] for m in res.data["models"]}, {"gemini", "groq", "openrouter"})

    def test_groq_request_format(self):
        from unittest.mock import patch
        with patch("server.services.ai._post_json", return_value={"choices": [{"message": {"content": "hi from groq"}}]}) as post:
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "hello", "model": "groq:openai/gpt-oss-120b"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual((res.data["response"], res.data["provider"]), ("hi from groq", "groq"))
        url, body, headers = post.call_args.args
        self.assertIn("api.groq.com", url)
        self.assertEqual(body["model"], "openai/gpt-oss-120b")
        self.assertEqual(headers["Authorization"], "Bearer test-groq")

    def test_openrouter_request_format(self):
        from unittest.mock import patch
        with patch("server.services.ai._post_json", return_value={"choices": [{"message": {"content": "hi from openrouter"}}]}) as post:
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "hello", "model": "openrouter:google/gemma-4-31b-it:free"}, format="json")
        self.assertEqual(res.data["provider"], "openrouter")
        url, body, headers = post.call_args.args
        self.assertIn("openrouter.ai", url)
        self.assertEqual(body["model"], "google/gemma-4-31b-it:free")
        self.assertEqual(headers["Authorization"], "Bearer test-or")
        self.assertEqual(headers["X-Title"], "PromptCraft")

    def test_falls_back_to_another_provider(self):
        from unittest.mock import patch
        from server.services.ai import AIError

        def fake(model, prompt):
            if model.startswith("gemini"):
                raise AIError("gemini down", status=404)
            return f"answer from {model}"

        with patch("server.services.ai._call_model", side_effect=fake):
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "hi", "model": "gemini-2.5-flash"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["provider"], "groq")

    def test_missing_key_gives_clear_error(self):
        import os
        from unittest.mock import patch
        with patch.dict(os.environ, {"GROQ_API_KEY": ""}):
            res = self.client.post(f"{API}/ai/chat/", {"prompt": "hi", "model": "groq:openai/gpt-oss-120b", "fallback": False}, format="json")
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertIn("GROQ_API_KEY", res.data["error"])


class StreamingTests(AIChatTests):
    """POST /ai/chat/stream/ sends the answer piece by piece (Server-Sent Events)."""

    URL = f"{API}/ai/chat/stream/"

    def read_events(self, response):
        import json
        body = b"".join(response.streaming_content).decode()
        return [json.loads(chunk[len("data: "):]) for chunk in body.split("\n\n") if chunk.startswith("data: ")]

    def test_streams_meta_deltas_and_done(self):
        from unittest.mock import patch
        # The stream is produced lazily, so read it while the provider is still mocked
        with patch("server.services.ai._stream_model", return_value=iter(["Hel", "lo", "!"])):
            res = self.client.post(self.URL, {"prompt": "hi", "model": "gemini-2.5-flash"}, format="json")
            events = self.read_events(res)
        self.assertEqual(res["Content-Type"], "text/event-stream")
        self.assertEqual([e["type"] for e in events], ["meta", "delta", "delta", "delta", "done"])
        self.assertEqual("".join(e["text"] for e in events if e["type"] == "delta"), "Hello!")
        self.assertEqual(events[0]["model"], "gemini-2.5-flash")

    def test_falls_back_before_first_piece(self):
        from unittest.mock import patch
        from server.services.ai import AIError

        def fake(model, prompt):
            if model.startswith("gemini"):
                raise AIError("down", status=503)
            return iter(["from groq"])

        with patch("server.services.ai._stream_model", side_effect=fake):
            events = self.read_events(self.client.post(self.URL, {"prompt": "hi", "model": "gemini-2.5-flash"}, format="json"))
        self.assertEqual(events[0]["provider"], "groq")
        self.assertEqual(events[-1]["type"], "done")

    def test_all_providers_failing_sends_error_event(self):
        from unittest.mock import patch
        from server.services.ai import AIError
        with patch("server.services.ai._stream_model", side_effect=AIError("quota", status=429)):
            events = self.read_events(self.client.post(self.URL, {"prompt": "hi"}, format="json"))
        self.assertEqual(events, [{"type": "error", "error": "AI quota exceeded. Please wait a few minutes and try again."}])

    def test_failure_mid_answer_keeps_partial_text(self):
        from unittest.mock import patch
        from server.services.ai import AIError

        def pieces():
            yield "Partial "
            raise AIError("connection reset", status=502)

        with patch("server.services.ai._stream_model", return_value=pieces()):
            events = self.read_events(self.client.post(self.URL, {"prompt": "hi", "model": "gemini-2.5-flash"}, format="json"))
        self.assertEqual([e["type"] for e in events], ["meta", "delta", "error"])

    def test_validation_and_login(self):
        self.assertEqual(self.client.post(self.URL, {"prompt": ""}, format="json").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.post(self.URL, {"prompt": "hi", "model": "nope"}, format="json").status_code, status.HTTP_400_BAD_REQUEST)
        self.client.credentials()
        self.assertEqual(self.client.post(self.URL, {"prompt": "hi"}, format="json").status_code, status.HTTP_401_UNAUTHORIZED)

    def test_parses_real_provider_stream_formats(self):
        import io
        from unittest.mock import patch
        from server.services import ai
        gemini_sse = (b'data: {"candidates":[{"content":{"parts":[{"text":"Hi "}]}}]}\n\n'
                      b'data: {"candidates":[{"content":{"parts":[{"text":"there"}]}}]}\n\n')
        openai_sse = (b": OPENROUTER PROCESSING\n\n"
                      b'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n'
                      b'data: {"choices":[{"delta":{"content":"Hi "}}]}\n\n'
                      b'data: {"choices":[{"delta":{"content":"there"}}]}\n\n'
                      b"data: [DONE]\n\n")
        with patch("server.services.ai._request", return_value=io.BytesIO(gemini_sse)) as req:
            self.assertEqual("".join(ai._stream_model("gemini-2.5-flash", "hi")), "Hi there")
        self.assertIn(":streamGenerateContent?alt=sse", req.call_args.args[0])
        with patch("server.services.ai._request", return_value=io.BytesIO(openai_sse)) as req:
            self.assertEqual("".join(ai._stream_model("groq:openai/gpt-oss-120b", "hi")), "Hi there")
        self.assertTrue(req.call_args.args[1]["stream"])
