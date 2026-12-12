# JARVIS Desktop AI for Windows 11

The desktop app sends AI chat requests to Ollama running on this PC. With Ollama and the model installed, chat works without sending prompts to a cloud AI provider. PC-control commands continue to run locally through the existing allowlisted command handler.

The updated window is titled **JARVIS Desktop AI — Ollama Chat** and shows **OLLAMA CHAT • PC CONTROL • BUILD 2** in its header. To replace an older copy, close JARVIS, extract a fresh branch ZIP to a new folder, then launch `desktop-app/run_jarvis.bat` from that new folder. No Ollama or Python reinstall is needed.

## Requirements

- Windows 10 or 11
- Python 3.11 or later
- Ollama for Windows

## Install Ollama and the model

1. Install Ollama from <https://ollama.com/download/windows> and leave it running in the system tray.
2. Open Command Prompt or PowerShell and download the default model:

   ```powershell
   ollama pull qwen2.5:7b
   ```

   This model download requires internet once. After it is downloaded, JARVIS can use it offline while Ollama is running. Ensure the computer has enough memory for the model.

## Install and run JARVIS

1. Download and extract the branch ZIP linked from the repository, or clone the `jarvis-desktop-win11` branch.
2. Install Python 3.11+ from <https://www.python.org/downloads/windows/> and enable **Add Python to PATH**.
3. Open Command Prompt in the extracted `desktop-app` folder.
4. Install the Python dependency:

   ```powershell
   python -m pip install -r requirements.txt
   ```

5. Create the private settings file from the example:

   ```powershell
   Copy-Item config.env.example config.env
   ```

   The example sets `AI_BASE_URL=http://localhost:11434/v1`, `AI_API_KEY=ollama`, and `AI_MODEL=qwen2.5:7b`. These are local Ollama defaults; the placeholder key is not a real secret. `config.env` is excluded by `.gitignore`. Never put real credentials in the example file or commit `config.env`.

6. Start JARVIS:

   ```powershell
   .\run_jarvis.bat
   ```

   Or run `python jarvis_desktop.py` from the same folder.

## Configuration

Ollama exposes an OpenAI-compatible Chat Completions API at `http://localhost:11434/v1`. The app posts to `/chat/completions`, includes a rolling 12-message conversation history, and uses the model name in `AI_MODEL`. If using another Ollama model, download it with `ollama pull <model-name>` and set that exact name in `config.env`. You can override the endpoint and model with process environment variables as well; process variables take precedence over `config.env`.

Check Ollama is running and the model is available with:

```powershell
ollama list
```

If Ollama is stopped, the model is missing, or the endpoint is unavailable, JARVIS displays a local connection/configuration error. It does not silently fall back to a cloud AI service.

## PC commands and offline behavior

Recognized local PC commands are handled before AI chat, preserving the current behavior:

- Open or launch Notepad, Calculator, Paint, File Explorer, Chrome, Edge, or VS Code
- Close allowlisted apps after confirmation
- Open a file or folder, list folder contents, or find files in Desktop, Documents, and Downloads
- Search Google or open a website
- Send other text to local Ollama chat

PC-control remains allowlisted and does not execute arbitrary shell commands or delete/move files. Opening websites and Google searches need internet; normal PC control and AI chat with a downloaded model do not. Closing an app can discard unsaved work, so JARVIS asks for confirmation.

## Troubleshooting

- **Connection refused:** Start Ollama and verify `http://localhost:11434` is reachable on this PC.
- **Model not found:** Run `ollama pull qwen2.5:7b`, or change `AI_MODEL` to a name shown by `ollama list`.
- **Slow replies or timeout:** The first request may load the model into memory. Close other memory-heavy applications or use a smaller Ollama model.
- **Python import error:** From this folder, run `python -m pip install -r requirements.txt`.
