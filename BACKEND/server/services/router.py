"""Auto mode: pick the best model for a prompt.

Rule-based on purpose: it adds no delay, costs nothing, and can always explain
its choice ("Coding task -> GPT-OSS 120B"). Each task has a list of preferred
models; the first one whose provider has an API key is used.

    choose("Fix this Python error ...")  -> {"model": "groq:openai/gpt-oss-120b", "task": "code", ...}
"""
import re

from . import ai

# task -> (label shown to the user, preferred models best-first)
TASKS = {
    "code":    ("Coding", ["groq:openai/gpt-oss-120b", "gemini-2.5-flash", "gemini-3.5-flash",
                           "openrouter:nvidia/nemotron-3-ultra-550b-a55b:free"]),
    "math":    ("Reasoning", ["groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b", "gemini-2.5-flash"]),
    "writing": ("Writing", ["gemini-2.5-flash", "gemini-3.5-flash", "openrouter:nvidia/nemotron-3-ultra-550b-a55b:free",
                            "groq:openai/gpt-oss-120b"]),
    "long":    ("Long text", ["gemini-2.5-flash", "gemini-3.5-flash", "groq:openai/gpt-oss-120b"]),
    "quick":   ("Quick answer", ["groq:qwen/qwen3.8-27b", "groq:openai/gpt-oss-20b", "gemini-3.5-flash-lite",
                                 "gemini-2.5-flash"]),
    "general": ("General", ["gemini-2.5-flash", "groq:openai/gpt-oss-120b", "openrouter:nvidia/nemotron-3.5-lightning:free"]),
    # Only models that can read images (services/ai.py "vision")
    "image":   ("Image", ["gemini-2.5-flash", "gemini-3.5-flash", "openrouter:google/gemma-4-31b-it:free", "gemini-3.5-flash-lite"]),
}

_PATTERNS = {
    "code": re.compile(
        r"\b(code|coding|function|method|bug|error|exception|traceback|stack ?trace|compile|debug|refactor|"
        r"python|javascript|typescript|java|kotlin|golang|rust|c\+\+|c#|sql|regex|api|json|react|django|"
        r"flask|node|html|css|tailwind|git|docker|algorithm|big-?o|class|variable|loop|array|script)\b", re.I),
    "math": re.compile(
        r"\b(calculate|compute|solve|equation|math|maths|algebra|probability|statistics|integral|derivative|"
        r"proof|prove|percentage|percent|how many|logic|puzzle|riddle|step by step|reasoning)\b", re.I),
    "writing": re.compile(
        r"\b(write|draft|story|poem|essay|email|e-mail|letter|blog|article|caption|tweet|post|speech|lyrics|"
        r"creative|rewrite|paraphrase|cover letter|resume|bio|slogan|description)\b", re.I),
    "long": re.compile(r"\b(summari[sz]e|summary|tl;?dr|translate|translation|extract|key points|outline)\b", re.I),
}
_MATH_EXPR = re.compile(r"\d+(\.\d+)?\s*[-+*/^%x×]\s*\d+")
_CODE_HINTS = ("```", "def ", "=>", "();", "</", "import ", "console.log", "SELECT ")
_CODE_FILE = re.compile(r"\.(py|js|jsx|ts|tsx|java|kt|go|rs|rb|php|cs|cpp|c|h|sql|html|css|vue|swift)\b", re.I)

LONG_PROMPT = 2000     # characters: big inputs go to a long-context model
SHORT_PROMPT = 80      # characters: short questions go to the fastest model
LARGE_INPUT = 15_000   # characters incl. attached files: only long-context models can take it


def _detect_task(prompt: str) -> str:
    scores = {task: len(pattern.findall(prompt)) for task, pattern in _PATTERNS.items()}
    if any(hint in prompt for hint in _CODE_HINTS):
        scores["code"] += 3
    if _CODE_FILE.search(prompt):  # attached code files, e.g. "app.py"
        scores["code"] += 2
    if _MATH_EXPR.search(prompt):
        scores["math"] += 2
    if len(prompt) > LONG_PROMPT:
        scores["long"] += 2

    best = max(scores, key=lambda t: scores[t])  # dict order breaks ties: code > math > writing > long
    if scores[best] > 0:
        return best
    return "quick" if len(prompt) <= SHORT_PROMPT else "general"


def choose(prompt: str, total_chars: int = 0, has_images: bool = False) -> dict:
    """Return {"model", "task", "label", "reason"} for this prompt.

    total_chars = size of the whole request including attached files and earlier turns.
    Very large inputs keep their task label but go to a long-context model.
    has_images  = the conversation has images: only vision models can answer.
    """
    task = "image" if has_images else _detect_task(prompt)
    label, preferred = TASKS[task]
    if total_chars > LARGE_INPUT and task not in ("long", "image"):
        label, preferred = f"{label} · large input", TASKS["long"][1]
    enabled = {m["id"] for m in ai.available_models()}
    model = next((m for m in preferred if m in enabled), None) or ai.default_model()
    return {
        "model": model,
        "task": task,
        "label": label,
        "reason": f"{label} task → {ai.MODELS_BY_ID[model]['label']}",
    }
