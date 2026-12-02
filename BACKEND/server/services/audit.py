"""Hash-chained audit log (replaces the old blockchain mirror).

How it works
------------
Every chat change (create / update / delete) appends one AuditLog entry:

    content_hash = SHA-256(prompt, response, model)          # fingerprint of the chat
    hash         = SHA-256(user, seq, action, chat, content_hash, prev_hash, timestamp)

prev_hash is the hash of the user's previous entry (the first entry uses 64 zeros),
so the entries form a chain, the same idea as Git commits or a blockchain, but
stored in our own PostgreSQL database with no extra infrastructure.

verify(user) recomputes everything and reports:
  * an entry that was edited          -> its hash no longer matches
  * an entry that was deleted         -> gap in seq / broken prev_hash link
  * a chat edited in the database     -> content_hash differs from the chat row
  * a chat added/deleted in the DB    -> chat rows and log disagree
"""
import hashlib
import json
import threading

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

GENESIS_HASH = "0" * 64

_state = threading.local()  # user ids currently being deleted (see signals.py)


def _sha256(payload: dict) -> str:
    data = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def content_hash(prompt, response, model) -> str:
    return _sha256({"prompt": prompt or "", "response": response or "", "model": model or ""})


def chat_content_hash(chat) -> str:
    return content_hash(chat.prompt, chat.response, chat.model)


def entry_hash(user_id, seq, action, chat_id, c_hash, prev_hash, timestamp) -> str:
    return _sha256({
        "user": user_id, "seq": seq, "action": action, "chat": chat_id,
        "content": c_hash, "prev": prev_hash, "time": timestamp.isoformat(),
    })


def deleting_users() -> set:
    if not hasattr(_state, "deleting"):
        _state.deleting = set()
    return _state.deleting


def append(user_id: int, action: str, chat_id, c_hash: str):
    """Add one entry to the end of this user's chain."""
    from ..models import AuditLog

    with transaction.atomic():
        # Lock the user's row so two requests at the same moment can't both take the same seq.
        get_user_model().objects.select_for_update().filter(pk=user_id).first()
        last = AuditLog.objects.filter(user_id=user_id).order_by("-seq").first()
        seq = last.seq + 1 if last else 1
        prev = last.hash if last else GENESIS_HASH
        ts = timezone.now()
        return AuditLog.objects.create(
            user_id=user_id, seq=seq, action=action, chat_id=chat_id, content_hash=c_hash,
            prev_hash=prev, hash=entry_hash(user_id, seq, action, chat_id, c_hash, prev, ts), timestamp=ts,
        )


def verify(user) -> dict:
    """Recompute this user's whole chain and compare it with their chats."""
    from ..models import AuditLog, ChatHistory

    entries = list(AuditLog.objects.filter(user=user).order_by("seq"))
    problems = []
    prev = GENESIS_HASH
    latest = {}  # chat_id -> the newest entry about that chat

    for expected_seq, e in enumerate(entries, start=1):
        if e.seq != expected_seq:
            problems.append(f"Log entry #{expected_seq} is missing (deleted from the database).")
        if e.prev_hash != prev:
            problems.append(f"Log entry #{e.seq} is not linked to the entry before it.")
        if entry_hash(e.user_id, e.seq, e.action, e.chat_id, e.content_hash, e.prev_hash, e.timestamp) != e.hash:
            problems.append(f"Log entry #{e.seq} was edited.")
        prev = e.hash
        if e.chat_id is not None:
            latest[e.chat_id] = e

    chats = list(ChatHistory.objects.filter(user=user))
    chat_ids = {c.id for c in chats}
    for chat in chats:
        e = latest.get(chat.id)
        if e is None or e.action == "delete":
            problems.append(f"Chat #{chat.id} is not in the log (added outside the app).")
        elif e.content_hash != chat_content_hash(chat):
            problems.append(f"Chat #{chat.id} was changed outside the app.")
    for cid, e in latest.items():
        if e.action != "delete" and cid not in chat_ids:
            problems.append(f"Chat #{cid} was deleted outside the app.")

    return {
        "valid": not problems,
        "entries": len(entries),
        "chats": len(chat_ids),
        "latest_hash": entries[-1].hash if entries else None,
        "problems": problems[:20],
        "checked_at": timezone.now().isoformat(),
    }
