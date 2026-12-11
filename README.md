# JARVIS Reply Assistant

JARVIS Reply Assistant is a browser-based AI workspace for turning incoming messages into clear, natural replies. You can paste conversation text, dictate a message, attach photos or video frames, choose a reply tone, and review the result before using it.

## Open JARVIS

- GitHub Pages frontend: <https://jonathanolum415-lab.github.io/jarvis-reply-assistant/>
- Full-stack Manus deployment: <https://jarvisreply-dvh8yfjn.manus.space>

## Features

### Reply generation

Choose a response style such as Professional, Friendly, Funny, Short, Apologetic, Romantic, or JARVIS. JARVIS uses the current message, visible conversation turns, selected tone, and context signals to generate one reply with a short explanation.

### Organized coding answers

Technical answers use structured Markdown. Explanations stay separate from requested code, and multi-line code is rendered in labeled editor-style code blocks with readable formatting.

### File attachments and visual analysis

Attach up to four files of any type. Every attachment appears as a card with an **Open** link so it can be opened in the browser or the device's associated app. The browser sends actual image content to the backend, not just filenames. Video uploads are converted into representative frames for visual analysis. JARVIS can inspect screenshots, read visible error codes, describe images, and follow instructions about the attached media.

JARVIS analyzes images, video frames, PDF text, and both legacy DOC and modern DOCX text. PDF and Word files are extracted on the server and the extracted text is supplied to the AI as document context. Other file types can be opened from the attachment card but are not sent to the AI for analysis yet. Supported image types include JPEG, PNG, WebP, and GIF. Some phone formats such as HEIC may need to be exported as JPEG or converted to a screenshot by the browser before analysis.

### Research and in-app Search

Research stays inside JARVIS. It searches through the backend, displays source cards in the interface, and can generate a cited report from the returned excerpts.

- Brave Search is used when `BRAVE_SEARCH_API_KEY` is configured.
- Wikipedia's public API is used as a no-key fallback.
- JARVIS does not redirect users to Google or another search-engine results page.

### Voice dictation and notifications

- Browser speech recognition can dictate the incoming message when supported.
- The notification button can request browser notifications when a reply, search, or research task finishes.
- Notifications depend on browser permissions and the page remaining active. They are not a replacement for a server-side background job queue.

### Installable web app

JARVIS includes a web manifest, install icons, and a service worker. Supported browsers can install it from the browser menu or use **Add to Home Screen**.

## How the app works

1. Enter an incoming message, dictate one, or attach media.
2. Select the response tone or open the Research workspace.
3. Submit the request.
4. The Node.js backend validates attachments and calls the configured OpenAI-compatible AI endpoint using server-only credentials.
5. JARVIS displays the reply, explanation, research report, or media analysis in the interface.

## Project structure

```text
index.html              Main interface and accessible controls
app.js                  Chat state, replies, attachments, dictation, Search, notifications
plugins.js              Research workspace and report rendering
styles.css              Responsive layout, themes, composer, and mobile styles
server.mjs              Node.js server, API routes, validation, AI and search calls
manifest.webmanifest    Installable web-app metadata
sw.js                   Service worker for the app shell
icons/                  PWA icons
Dockerfile              Production container definition
desktop-app/            Windows desktop app with local Ollama AI and PC control
```

## Windows desktop app with local Ollama

The `desktop-app` folder contains a Windows 11 Tkinter app. Its AI chat connects to Ollama locally at `http://localhost:11434/v1` by default and uses `qwen2.5:7b`; prompts are not sent to a hosted AI service. PC-control commands continue to be handled locally before AI chat.

For exact install, configuration, run, and troubleshooting steps, see [desktop-app/README.md](desktop-app/README.md). In brief, install Ollama, run `ollama pull qwen2.5:7b`, install Python requirements from `desktop-app`, copy `config.env.example` to the ignored `config.env`, then launch `run_jarvis.bat`. The model download needs internet once; local chat needs Ollama running afterward.

## Backend configuration

The Node.js backend reads credentials from server environment variables. Keep these values out of `app.js`, `index.html`, GitHub Pages files, and committed source code.

Required for AI replies and visual analysis:

```env
MANUS_API_URL=https://api.openai.com
MANUS_API_KEY=your_provider_api_key
MANUS_MODEL=gpt-4o-mini
MANUS_VISION_MODEL=gpt-4o-mini
```

The server appends `/v1/chat/completions` to `MANUS_API_URL`. The configured provider must support OpenAI-compatible chat completions and image input for vision requests. Search is optional:

```env
BRAVE_SEARCH_API_KEY=your_brave_search_key
```

Without a Brave key, JARVIS uses the Wikipedia fallback for in-app Search and Research.

## Local development

Requirements: Node.js 22 or a compatible current release, npm, and an OpenAI-compatible API key for live AI requests.

```bash
npm ci
npm run dev
```

Open <http://localhost:3000>.

To test the production build locally:

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

The server listens on `PORT` when supplied, or port `3000` by default.

## Deploy on Render

Create a Render **Web Service** connected to this repository with:

```text
Build Command: npm ci && npm run build
Start Command: npm start
```

Add the environment variables from the backend configuration section in Render's **Environment** settings. Do not commit a `.env` file containing real credentials.

After deployment, verify the service with:

```text
https://your-render-service.onrender.com/api/health
```

A healthy service returns `ok: true`. The GitHub Pages frontend currently routes its API requests to the configured Manus backend; a Render-hosted full-stack copy serves the frontend and API from the same origin.

## API routes

### `GET /api/health`

Returns service readiness, AI configuration status, vision readiness, and the active Search provider.

### `POST /api/reply`

Generates a reply or analyzes attached images/video frames. The request can include the message, mode, visible turns, context signals, and up to four validated attachments.

### `POST /api/search`

Searches for a query and returns source titles, snippets, URLs, and the provider used. Results are rendered in the JARVIS sidebar.

### `POST /api/research`

Searches for a topic and asks the configured AI service to synthesize a cited report from the returned excerpts.

## Privacy and limitations

- JARVIS does not have privileged access to personal messenger accounts.
- Messages and attachments are sent to the configured AI endpoint only when the user submits a request.
- API keys are server-side credentials and must not be exposed in frontend code.
- Browser dictation and notifications depend on device permissions and browser support.
- Research quality depends on the configured Search provider and the available source excerpts.
- The app does not automatically send, post, or reply to anyone in a messenger app.

## License

This repository is private project software. Add a license here if the project is later distributed publicly.
