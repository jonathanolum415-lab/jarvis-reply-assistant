# JARVIS PHP + MySQL API (starter)

This is a PHP backend port scaffold for the existing static JARVIS frontend. It provides:
- `GET /api/health`
- `POST /api/reply` (Manus/OpenAI-compatible chat-completions endpoint)
- `POST /api/search` (Wikipedia fallback)
- `POST /api/research` (Wikipedia excerpts synthesized by the configured AI provider)
- MySQL persistence of user/assistant messages when a stable `clientId` is supplied.

## Hosting requirements
Use a PHP 8.1+ host with PDO MySQL and cURL enabled, plus an Apache host supporting `.htaccess` rewrite rules (or configure equivalent routing). The PHP API should be served over HTTPS.

## Environment variables
Set these in your hosting control panel (do not put secrets in GitHub):
- `JARVIS_DB_HOST`
- `JARVIS_DB_NAME`
- `JARVIS_DB_USER`
- `JARVIS_DB_PASSWORD`
- `MANUS_API_URL` — base URL for an OpenAI-compatible chat-completions API (the code appends `/v1/chat/completions`)
- `MANUS_API_KEY`
- `MANUS_MODEL` (optional)

Import `schema.sql` into the MySQL database. If host environment variables are not supported, ask the host how to store secrets outside the public web root; do not commit a live config file or key.

## Frontend hookup
After hosting the PHP API, set the frontend's API base URL to the API's HTTPS origin. The frontend currently points GitHub Pages to the Manus-hosted backend; the frontend base URL needs to be switched to this PHP service in a follow-up change after the PHP host URL is known.

## Important current limitations
- This initial PHP port supports plain-text chat, search, and research. Image/file analysis and persistent sign-in/account isolation are not yet ported.
- Message rows are keyed by a browser-supplied client identifier, not authenticated user accounts. Treat it as personal-use prototype storage; do not expose it as a public multi-user service until authentication, authorization, rate limiting, and retention controls are added.
- The code uses an OpenAI-compatible API format, matching the current Node backend's provider interface. Confirm that your Manus endpoint supports that format.
- The PHP service and MySQL database must be hosted separately from GitHub Pages; GitHub Pages itself cannot execute PHP.
