# PromptCraft

A personal AI prompt library. Chat with several AI models, compare their answers side by side,
organise the prompts that work into categories, and reuse them later. Every change to your
history is recorded in a tamper-evident hash chain.

**Stack:** React 19 · Vite · Tailwind CSS · Framer Motion · Django 5 · Django REST Framework ·
PostgreSQL 17 · JWT · Google Sign-In · Gemini / Groq / OpenRouter · Docker

---

## Features

| Feature | How it works |
|---|---|
| Auto model routing | Leave the picker on **Auto** and each prompt goes to the model best suited for it (coding / reasoning → GPT-OSS 120B, writing / long text → Gemini 2.5 Flash, quick answers → Qwen 3.8). Rule-based, instant, and every answer shows why. |
| Streaming answers | Answers appear word by word (Server-Sent Events), with a Stop button that keeps what was written so far - like ChatGPT. |
| Multi-provider AI | Gemini, Groq and OpenRouter behind one endpoint. Pick a model per chat; if a provider is busy the backend falls back to another one automatically. |
| Files, folders & images | The **+** button, drag & drop or paste attaches files, a whole folder, or screenshots: PDF, Word, code, text, CSV, JSON, PNG/JPG/WebP. Text is extracted on the server; images go to vision models (Gemini, Gemma). `node_modules`, `.git` and build folders are skipped. |
| Conversations with memory | Follow-up questions remember the earlier messages and every file shared in the chat - no re-uploading. History shows one entry per conversation; reopening it brings back all messages and files. |
| Compare answers | Ask a second model the same question and see both answers side by side with response times. Keep the better one. |
| Categories & history | Every chat is saved. Search it, group it into categories, reopen any prompt in one click. |
| Tamper-evident history | Each save / change / delete is appended to a SHA-256 hash chain. The History screen shows whether anything was edited directly in the database. |
| Secure auth | JWT (30 min access, 7 day refresh, rotation + blacklist on sign-out), Google Sign-In, hashed passwords, per-user data isolation, rate limiting. |
| Keys stay on the server | The browser never sees an AI key. It calls our API; the API calls the provider. |

---

## Architecture

```
 Browser (React SPA)                     Django REST API                          External
┌──────────────────────┐   JSON + JWT   ┌──────────────────────────────┐
│ pages/  components/  │ ─────────────▶ │ views/      thin HTTP layer   │
│ api/client.js        │ ◀───────────── │ services/   business logic    │──▶ Gemini / Groq / OpenRouter
│ (auto token refresh) │                │   ai.py  audit.py  ...        │──▶ Google (ID token check)
└──────────────────────┘                │ signals.py  writes audit log  │
                                        │ models.py                     │
                                        └──────────────┬───────────────┘
                                                       │
                                                PostgreSQL (Docker)
                                        chat_history · category · audit_log ...
```

**Rule of thumb:** views only handle HTTP (validate input, return JSON); all real logic lives in
`services/`, which makes it easy to read and to test.

### Backend (`BACKEND/`)

```
backend/              Django project: settings.py, urls.py, wsgi.py
server/
├── models.py         Conversation, ChatHistory (one question + answer), Attachment (uploaded file), Category, AddCategories, AuditLog
├── serializers.py    model <-> JSON
├── urls.py           all routes, grouped by feature (mounted at /api/v7/)
├── signals.py        appends an AuditLog entry on every chat create / update / delete
├── admin.py          Django admin (audit log is read-only)
├── services/
│   ├── ai.py           providers, model list, retry + fallback, streaming
│   ├── router.py       Auto mode: detect the task, pick the model
│   ├── files.py        read uploads (PDF, Word, code, text, images) and build the files context
│   ├── audit.py        hash chain: append() and verify()
│   ├── google_auth.py  verify Google ID token, find or create user
│   └── tokens.py       issue JWT pair
├── views/            auth.py · chat.py · conversations.py · categories.py · ai.py · files.py · audit.py
├── migrations/
└── tests/            test_auth.py · test_chat.py · test_ai.py · test_audit.py
```

### Frontend (`CLIENT/src/`)

```
main.jsx, App.jsx     entry + routes (each page is lazy-loaded)
api/client.js         axios + JWT: attaches token, one shared refresh, logout()
lib/                  plain helpers: models.js, format.js, categories.js, text.js
components/           reusable UI: Modal, Popover, ModelPicker, Message (answer + compare), ...
pages/
├── LandingPage.jsx · AuthPage.jsx
└── dashboard/
    ├── Dashboard.jsx      layout only - wires hooks to screens
    ├── useLibrary.js      data: profile, history, categories
    ├── useChat.js         conversation: send, retry, compare, save
    ├── Sidebar · ChatView · HistoryView · CategoriesView · CategoryChip · SavedRow
    └── IntegrityBadge.jsx hash-chain status + chain viewer
styles/global.css     design tokens (Geist font, zinc palette, one blue accent)
```

---

## How the hash chain works

```
entry #1                    entry #2                    entry #3
action: create chat 12      action: update chat 12      action: delete chat 12
content: sha256(chat)       content: sha256(chat)       content: sha256(chat)
prev:  000000…0000   ┌────▶ prev:  a1b2…   ┌──────────▶ prev:  c3d4…
hash:  a1b2…  ───────┘      hash:  c3d4… ──┘            hash:  e5f6…
```

`hash = SHA-256(user, seq, action, chat, content_hash, prev_hash, timestamp)`

`GET /api/v7/audit/verify/` recomputes the whole chain and reports:

- an entry that was **edited** (its hash no longer matches),
- an entry that was **deleted** (gap in the sequence / broken link),
- a chat **changed** in the database (its fingerprint differs from the last entry),
- a chat **added or deleted** in the database (rows and log disagree).

It *detects* tampering; it doesn't prevent someone with full database access from deleting
everything. That trade-off is fine for this app and avoids running blockchain infrastructure.

---

## Run it locally

Requirements: Python 3.12+, Node 20+, Docker Desktop.

```powershell
# 1. database (PostgreSQL + pgAdmin)
docker compose up -d

# 2. backend
cd BACKEND
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver          # http://127.0.0.1:8000

# 3. frontend (new terminal)
cd CLIENT
npm install
npm run dev                         # http://localhost:5173
```

Or run `start-app.ps1`, which does all three.

| URL | What |
|---|---|
| http://localhost:5173 | the app |
| http://localhost:5050 | pgAdmin (database viewer, already connected) |
| http://127.0.0.1:8000/admin | Django admin |

### Environment variables

Copy the `.env.example` files and fill them in. `.env` files are git-ignored.

| File | Variable | Purpose |
|---|---|---|
| `.env` (root) | `POSTGRES_PASSWORD` | local database password (used by docker-compose) |
| `BACKEND/.env` | `DATABASE_URL` | `postgres://promptcraft:<password>@127.0.0.1:5432/promptcraft` |
| | `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | AI providers. Empty = that provider is hidden. |
| | `GOOGLE_CLIENT_ID` | Google Sign-In (optional) |
| | `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS` | Django; set a real `SECRET_KEY` in production |
| `CLIENT/.env` | `VITE_GOOGLE_CLIENT_ID` | same Client ID as above (public) |
| | `VITE_API_BASE` | backend URL in production |

---

## Tests

```powershell
cd BACKEND
python manage.py test server        # 94 tests, AI providers and Google are mocked
cd ../CLIENT
npm run lint && npm run build
```

The audit tests tamper with the database using raw SQL (edit a chat, delete a chat, edit or
delete a log entry) and check that each case is detected.

---

## API overview (`/api/v7/`)

| Area | Endpoints |
|---|---|
| Auth | `POST register/` · `POST login/` · `POST auth/google/` · `POST token/refresh/` · `POST logout/` |
| Profile | `GET profile/` · `PUT profile/update/` |
| AI | `GET ai/models/` · `POST ai/chat/` · `POST ai/chat/stream/` (Server-Sent Events). Body: `prompt`, `model` (id or `"auto"`), `history` (earlier turns), `attachment_ids`. |
| History | `POST chat-history/` · `GET chat-history/user/` · `GET/PATCH/DELETE chat-history/<id>/` |
| Files | `POST files/extract/` (multipart: `files`, optional `paths`) → saved files with ids · `GET files/<id>/content/` |
| Conversations | `POST conversations/` · `GET conversations/<id>/` (messages + files) · `DELETE conversations/<id>/` |
| Audit | `GET audit/verify/` · `GET audit/log/` |
| Categories | `GET get_categories/` · `POST Add-category/` · `POST category/` · `GET category/user/<name>/` · `GET/PATCH/DELETE category/<id>/` |
