JARVIS Desktop AI — Windows 11 starter

This starter provides a small Windows desktop chat window and allowlisted app launch commands.

Install Python 3.11+ from https://www.python.org/downloads/windows/ (check Add Python to PATH), then download this branch ZIP:
https://github.com/jonathanolum415-lab/jarvis-reply-assistant/archive/refs/heads/jarvis-desktop-win11.zip
Extract it. Open Command Prompt in the desktop-app folder and run: python -m pip install -r requirements.txt
Then run run_jarvis.bat or python jarvis_desktop.py.

Supported commands currently: open Notepad, open Calculator, open Paint, open File Explorer, open Chrome, open Edge, open VSCode, google <search>, open website <url>.

This is an initial starter; AI backend connection, voice, full file actions, window closing, and stronger safety confirmations are planned next. Local PC actions only occur while the program is running.
