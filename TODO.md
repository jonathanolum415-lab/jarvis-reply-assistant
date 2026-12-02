# TODO

## [x] Render coding answers like ChatGPT
- Preserve Markdown in API replies instead of flattening line breaks or removing fenced code blocks.
- Render assistant answers with headings, lists, emphasis, blockquotes, inline code, and safe links.
- Render fenced code with language labels, lightweight syntax highlighting, and a copy button.
- Add a persistent dark/light theme toggle that matches the existing WhatsApp-inspired visual system.

## [x] Deliver the ChatGPT-style conversation layout
- Use a left sidebar for new chats, recent threads, workspace navigation, and the manual-paste disclosure.
- Give the central conversation a focused ChatGPT-like message stream, model/status header, and rounded message composer.
- Keep JARVIS response modes, voice controls, and context available in a compact intelligence rail.
- Collapse the rail and sidebar cleanly on smaller screens.

## [x] Deliver a visible JARVIS command-center workspace
- Show a split interface with a conversation workspace and JARVIS response/context panel.
- Use the confirmed cinematic dark command-center system with restrained cyan accents and subtle motion.
- Keep the layout responsive for desktop and narrow screens.

## [x] Deliver a direct reply workflow
- Let the user choose Professional, Friendly, Funny, Short, Apologetic, Romantic, or JARVIS modes.
- Show the generated assistant reply for the active incoming message.
- Show the generated reply directly in the conversation.
- Do not connect to or send messages through WhatsApp or other messenger services.

## [x] Analyze user-provided image attachments
- Let the user select one or more supported photos from the composer and see a thumbnail, filename, and remove control before sending.
- Preserve the selected media in the outgoing conversation turn and allow a request with an attachment even when the text prompt is empty.
- Resize oversized phone images in the browser and send the resulting image data to the server without exposing server credentials.
- Validate image attachments on the server and forward them to the managed AI as multimodal `image_url` content parts alongside the user's instruction.
- Keep ordinary text-only replies working exactly as before and show a useful error without losing the pending attachment when media analysis fails.

## [x] Deliver simulated voice input
- Provide a voice control with listening, processing, and transcribed-message states.
- Show the simulated transcript in the composer and make it available for reply generation.

## [x] Deliver live voice conversation mode
- Use browser microphone speech recognition for natural spoken turns where supported.
- Send each captured turn through the real reply API, read the reply aloud, and resume listening for the next turn.
- Provide pause and stop-audio controls and compatibility messaging.

## [x] Demonstrate multi-turn context management
- Seed a multi-turn conversation with visible prior messages.
- Show tracked context chips and a context summary in the intelligence rail.
- Generate replies using the visible conversation history and selected tone.

## [x] Deliver explainability
- Provide an explain-reply action that describes why the reply fits the selected tone and context.

## [x] Connect a real AI reply API
- Enable the managed server capability.
- Expose `POST /api/reply` using the managed LLM service with server-only credentials.
- Send the selected tone, incoming message, visible multi-turn transcript, and context signals to the model.
- Return one usable reply and an explanation to the browser.
- Keep a local fallback for service outages.

## [x] Make the API deployment-ready
- Build a production container from the committed lockfile and Dockerfile.
- Serve compiled frontend assets in production mode.
- Expose `/api/health` as the deployment health path.
- Verify production-mode health and a real managed AI reply before deployment.

## [x] Repair GitHub Pages compatibility
- Use project-relative frontend assets under `/jarvis-reply-assistant/`.
- Route GitHub Pages API calls to the deployed Manus backend.
- Restrict backend CORS to the GitHub Pages and Manus app origins.

## [x] Deliver an installable home-screen web app
- Provide an application-owned manifest with standalone display, installable icons, and mobile browser metadata.
- Register a service worker that caches the interface shell while leaving live AI API requests online-only.
- Expose an install action where supported and provide browser-menu fallback guidance for iOS and unsupported browsers.
