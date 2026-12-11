JARVIS Desktop AI — Windows 11 (AI Brain Integration phase)

DOWNLOAD
Branch ZIP: https://github.com/jonathanolum415-lab/jarvis-reply-assistant/archive/refs/heads/jarvis-desktop-win11.zip

INSTALL
1. Install Python 3.11+ from https://www.python.org/downloads/windows/ and enable "Add Python to PATH".
2. Extract the ZIP archive.
3. Open Command Prompt inside the desktop-app folder.
4. Run: python -m pip install -r requirements.txt
5. Copy config.env.example to a new file named config.env in this same folder.
6. Edit config.env and set your AI provider's base URL, API key, and model name. The base URL should be the provider's API root (commonly ending in /v1). Do not share config.env or commit it to GitHub.
7. Launch run_jarvis.bat or run: python jarvis_desktop.py

CONFIG EXAMPLE
AI_BASE_URL=https://api.example.com/v1
AI_API_KEY=your_private_key_here
AI_MODEL=your_provider_model_name

AI chat uses an OpenAI-compatible Chat Completions endpoint. This build adds conversational AI with a short rolling chat history and a sarcastic-but-helpful JARVIS persona. Your provider's API usage may incur charges. Never put API keys in screenshots or public repositories.

LOCAL PC COMMANDS
- open/launch Notepad, Calculator, Paint, File Explorer, Command Prompt, PowerShell, Chrome, Edge, VS Code
- close/quit/exit allowlisted apps (asks before ending a process; unsaved changes can be lost)
- open file <path> / open folder <path>
- list files in <path> (up to 40 directory entries)
- find file <name> (bounded search of Desktop, Documents, Downloads; maximum 3000 directory visits and 20 matches)
- google <query> / search web for <query>
- open website <domain or URL>

Local PC actions are handled first. Other prompts go to the configured AI provider. PC operations run locally while this app is open. The assistant does not execute arbitrary shell commands or delete/move files. Microphone/voice, hotkey activation, window-level controls, and further Dexter-style capabilities are future phases.
