# PromptCraft backend (Django + Gunicorn) - used by docker-compose.prod.yml
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Install dependencies first so this layer is cached between deploys
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

# Run as a normal user, not root
RUN useradd --create-home --uid 1000 app && chown -R app:app /app
USER app

EXPOSE 8000
ENTRYPOINT ["sh", "./docker-entrypoint.sh"]
