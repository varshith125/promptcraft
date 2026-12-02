#!/bin/sh
# Runs every time the backend container starts.
set -e

echo "Applying database migrations..."
python manage.py migrate --noinput

echo "Collecting static files (Django admin CSS/JS)..."
python manage.py collectstatic --noinput

# gthread workers: each worker serves several requests at once, so a streamed AI
# answer (which can take a while) doesn't block other users.
echo "Starting Gunicorn..."
exec gunicorn backend.wsgi:application \
    --bind 0.0.0.0:8000 \
    --worker-class gthread \
    --workers "${GUNICORN_WORKERS:-2}" \
    --threads "${GUNICORN_THREADS:-8}" \
    --timeout 180 \
    --access-logfile - \
    --error-logfile -
