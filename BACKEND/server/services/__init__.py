"""Business logic, kept separate from HTTP views so it is easy to read and test.

ai.py           - talk to AI providers (Gemini, Groq, OpenRouter) with fallback
audit.py        - hash-chained audit log: append entries, verify the chain
google_auth.py  - verify Google ID tokens, find or create the user
tokens.py       - issue our JWT access/refresh tokens
"""
