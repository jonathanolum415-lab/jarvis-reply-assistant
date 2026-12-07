# JARVIS Reply Assistant

JARVIS Reply Assistant is an AI co-pilot for messenger conversations. It helps a person understand an incoming message, generate one natural tone-aware reply, and review the context used.

> **Important:** JARVIS does not connect to or read personal WhatsApp chats. The WhatsApp-style conversation shown in the interface is a manual context workflow: paste the incoming message or relevant conversation text into the app, then review the generated reply yourself.

## Live versions

- GitHub Pages frontend: <https://jonathanolum415-lab.github.io/jarvis-reply-assistant/>
- Manus full-stack deployment: <https://jarvisreply-dvh8yfjn.manus.space>

## How it works

1. Paste an incoming message into the composer, use browser voice input, or attach one or more photos.
2. Add an instruction such as “What error is visible in this screenshot?”; an attachment-only request is also supported.
3. JARVIS combines the instruction with the visible multi-turn conversation, tracked context signals, selected response mode, and attached images.
4. The backend validates the images and sends them to the managed LLM service as multimodal content through server-side credentials.
5. JARVIS displays one natural assistant reply and an explanation of why it fits, with the uploaded photos visible in the conversation.

The app never sends a WhatsApp, Messenger, SMS, or other chat message automatically.

## Main features

### Direct reply assistance

The available response modes are Professional, Friendly, Funny, Short, Apologetic, Romantic, Research, and JARVIS. Each mode shapes one direct reply, while the context panel shows the conversation summary and tracked signals used to shape it.

Research mode keeps the question-and-answer process inside JARVIS. It asks the configured managed AI for a structured, self-contained research synthesis and explicitly prevents the assistant from redirecting the user to Google or another search engine. If a question depends on live facts beyond the model's knowledge, the response is expected to state that uncertainty rather than invent browsing or citations.

### Photo analysis

Use the paperclip control to attach up to four photos. The browser previews the selected files and resizes oversized phone images before sending them. JARVIS receives the actual image content—not just the filename—so it can describe screenshots, identify visible errors, answer questions about a photo, or follow another instruction about the attached image. Supported browser-readable raster images are JPEG, PNG, WebP, GIF, and formats that the browser can transcode to JPEG. If Safari cannot decode an HEIC/HEIF photo, JARVIS shows a clear message asking you to export it as JPEG or choose a screenshot.

### Voice input and live voice

- **Simulate voice** demonstrates the transcript-to-reply flow.
- **Live voice** uses the browser's Web Speech API where supported, commonly Chrome or Edge.
- Captured speech is converted into a reply request and the generated reply can be read aloud with browser speech synthesis.
- Voice conversations can be paused or stopped. Nothing is sent automatically.

Microphone permission and browser support are controlled by the browser; the app does not upload or store a recording as a chat message.

### Background tasks and notifications

JARVIS can continue handling a submitted request while its app tab is in the background, as long as the browser keeps the page running and the device remains connected. Tap the bell control in the app header and allow browser notifications; JARVIS will notify you when a reply, search, or research report completes (or fails). Selecting a notification brings JARVIS back into focus. Browser pages cannot guarantee that work keeps running after the browser is fully closed, the device is shut down, or the operating system suspends the page. Reliable closed-browser jobs would require server-side task queueing plus push-notification infrastructure.

### Installable PWA

The app includes a web manifest, standalone display mode, install icons, and a service worker for the interface shell. Live AI requests still require an internet connection. Supported browsers may show an install button; other browsers can use their normal **Add to Home Screen** or **Install** menu.

## Architecture

```text
Browser frontend
  ├─ index.html       Interface shell and accessible controls
  ├─ app.js           UI state, reply and Research workflows, image attachments, voice, PWA install
  ├─ styles.css       Responsive dark command-center layout
  ├─ manifest.webmanifest / sw.js
  └─ icons/

Node.js server
  ├─ server.mjs       Static serving, CORS, API routes, and LLM calls
  └─ dist/             Vite production output

Managed AI service
  └─ Server-only MANUS_API_URL and MANUS_API_KEY credentials
```

The GitHub Pages frontend routes its AI requests to the public Manus backend. When the app is served from the Manus deployment, the frontend uses same-origin API paths.

## API endpoints

### `GET /api/health`

Returns deployment health and whether managed AI credentials are configured.

```json
{
  "ok": true,
  "aiConfigured": true
}
```

### `POST /api/reply`

Generates one reply from the selected mode, incoming message, visible turns, context signals, and optional image attachments. Research mode is handled by the same endpoint and stays in the JARVIS conversation rather than navigating to Google. The response includes an explanation and provider status. Attachments are sent in the request as `image_url` content parts containing browser-prepared data URLs; the API key remains server-side.

## Local development

Requirements:

- Node.js 22 or a compatible current Node.js release
- npm
- Managed AI runtime credentials for live AI responses

Install dependencies and start the development server:

```bash
npm ci
MANUS_API_URL="https://your-managed-ai-endpoint" \
MANUS_API_KEY="your-server-only-key" \
npm run dev
```

Open <http://localhost:3000>.

Build and run the production container locally:

```bash
npm ci
npm run build
NODE_ENV=production \
MANUS_API_URL="https://your-managed-ai-endpoint" \
MANUS_API_KEY="your-server-only-key" \
npm start
```

The Dockerfile performs the equivalent production build with Node 22, serves the compiled `dist/` output, and listens on port `3000` unless `PORT` is supplied.

## Deployment notes

For the Manus deployment, keep `MANUS_API_URL` and `MANUS_API_KEY` configured as server-side runtime secrets. Never place the API key in `app.js`, HTML, or any other browser-delivered asset.

For GitHub Pages, the root-level frontend files are intentionally kept alongside the `public/` copies because GitHub Pages serves the repository root directly. The Pages frontend uses the Manus deployment as its API origin; GitHub Pages itself does not run the Node backend.

After changing the frontend or backend:

```bash
npm run build
git diff --check
git add .
git commit -m "Describe the change"
git push origin main
```

The public GitHub mirror should also be updated when the Pages frontend is intended to change.


## JARVIS Search

JARVIS has a standalone in-app web search. Enter a query in the chat composer and select **Search**; results are requested directly from the backend and displayed in the JARVIS sidebar. Searching is separate from generating an AI reply, so ordinary chat messages do not trigger web searches. The Research workspace can also create an AI-written report grounded in the returned sources.

JARVIS uses the **Brave Search API** when `BRAVE_SEARCH_API_KEY` is configured. When that key is unavailable, it uses Wikipedia's public API as a no-key fallback so Research still works inside JARVIS. It does not send users to Google Search or any other search-engine results page. Brave's current Search API pricing includes $5 in monthly free credits, with standard search priced at $5 per 1,000 requests. Usage beyond the free credit requires prepaid credits.

Configure `BRAVE_SEARCH_API_KEY` as a **server-side environment variable** on the Node.js/Manus backend when Brave results are desired. Create the key from the [Brave Search API dashboard](https://brave.com/search/api/). Never put the key in `app.js`, HTML, or any browser-delivered file. The existing `MANUS_API_URL`, `MANUS_API_KEY`, and `MANUS_MODEL` settings continue to power AI replies and research-report synthesis.

Search results show titles, snippets, and source links inside JARVIS. A source link may open the publisher's website if the user chooses to follow it; arbitrary third-party sites cannot be forced to render inside an iframe. Search can operate without the MANUS AI key, while AI-generated research reports require the managed AI service as well.

## Privacy and safety boundaries

- Conversation text is only sent to the configured AI endpoint when the user requests a reply.
- Attached images are only sent to the configured AI endpoint when the user requests analysis.
- The application does not send messages to WhatsApp or other messenger services.
- No official WhatsApp personal-chat integration is claimed or required.
- API credentials belong on the server and must not be committed to the repository.

## Project status

This is an early version focused on a polished, installable reply workspace. It demonstrates context-aware replies and browser voice interaction without pretending to be a privileged messenger client.
