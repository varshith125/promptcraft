# Shows the users saved in the local PostgreSQL database, exactly as stored.
# Run:  powershell -ExecutionPolicy Bypass -File C:\Users\varsh\-ai-prompt-manager\show-users.ps1
# The "password_as_stored" column shows that passwords are saved as a one-way hash, never as plain text.

docker exec promptcraft-db psql -U promptcraft -d promptcraft -c @"
SELECT id,
       username,
       email,
       password AS password_as_stored,
       to_char(date_joined, 'YYYY-MM-DD HH24:MI') AS joined
FROM auth_user
ORDER BY id;
"@
