"""Bounded Windows desktop actions for JARVIS. Destructive file actions and arbitrary shell execution are intentionally excluded."""
import os
import subprocess
import webbrowser
from pathlib import Path
from urllib.parse import quote

APP_OPEN = {
    "notepad": ["notepad.exe"], "calculator": ["calc.exe"], "paint": ["mspaint.exe"],
    "file explorer": ["explorer.exe"], "command prompt": ["cmd.exe"], "powershell": ["powershell.exe"],
    "chrome": ["cmd.exe", "/c", "start", "chrome"], "edge": ["cmd.exe", "/c", "start", "msedge"],
    "vscode": ["cmd.exe", "/c", "start", "code"], "visual studio code": ["cmd.exe", "/c", "start", "code"],
}
# Process names are exact allowlisted image names. JARVIS never accepts arbitrary taskkill targets.
APP_CLOSE = {
    "notepad": "notepad.exe", "calculator": "CalculatorApp.exe", "paint": "mspaint.exe",
    "chrome": "chrome.exe", "edge": "msedge.exe", "vscode": "Code.exe",
    "visual studio code": "Code.exe", "command prompt": "cmd.exe", "powershell": "powershell.exe",
}
def run_action(text, confirm):
    original = text.strip()
    s = original.lower()
    for name, command in APP_OPEN.items():
        if s in ("open " + name, "launch " + name, "start " + name):
            try:
                subprocess.Popen(command, shell=False)
                return "Opening " + name + ". Try to keep up."
            except Exception as exc:
                return "Launch failed: " + str(exc)
    for phrase in ("close ", "quit ", "exit "):
        if s.startswith(phrase):
            name = s[len(phrase):].strip()
            image = APP_CLOSE.get(name)
            if not image:
                return "I can only close apps on my allowlist. Try Chrome, Edge, Notepad, Paint, Calculator, VS Code, Command Prompt, or PowerShell."
            if not confirm("Close " + name + "?", "JARVIS will end the " + image + " process. Unsaved work in that app could be lost. Continue?"):
                return "Cancelled. Your unsaved work lives to procrastinate another day."
            try:
                result = subprocess.run(["taskkill", "/IM", image, "/T"], capture_output=True, text=True, shell=False)
                if result.returncode == 0:
                    return "Closed " + name + ". One less distraction."
                return "Windows couldn't close " + name + ". It may not be running."
            except Exception as exc:
                return "Close operation failed: " + str(exc)
    if s.startswith("open website ") or s.startswith("open url "):
        url = original.split(" ", 2)[2].strip()
        if not url: return "Give me a URL, genius."
        if not url.startswith(("http://", "https://")): url = "https://" + url
        webbrowser.open(url); return "Opening " + url
    if s.startswith("google ") or s.startswith("search web for "):
        query = original[7:].strip() if s.startswith("google ") else original[len("search web for "):].strip()
        if not query: return "What exactly should I search for?"
        webbrowser.open("https://www.google.com/search?q=" + quote(query)); return "Searching Google for " + query
    if s.startswith("open file ") or s.startswith("open folder "):
        raw = original.split(" ", 2)[2].strip().strip('"')
        path = Path(os.path.expandvars(os.path.expanduser(raw)))
        try:
            if not path.exists(): return "Path not found: " + str(path)
            os.startfile(str(path)); return "Opening " + str(path)
        except Exception as exc: return "Couldn't open path: " + str(exc)
    if s.startswith("list files in ") or s.startswith("show files in "):
        raw = original.split(" ", 3)[3].strip().strip('"')
        path = Path(os.path.expandvars(os.path.expanduser(raw)))
        if not path.is_dir(): return "That folder isn't accessible: " + str(path)
        try:
            entries = sorted(path.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower()))[:40]
            if not entries: return "That folder is empty."
            return "Items in " + str(path) + ":\n" + "\n".join(("[DIR] " if p.is_dir() else "[FILE] ") + p.name for p in entries)
        except Exception as exc: return "Couldn't list folder: " + str(exc)
    if s.startswith("find file "):
        needle = original[len("find file "):].strip().lower()
        if not needle: return "Tell me the filename to look for."
        roots = [Path.home() / "Desktop", Path.home() / "Documents", Path.home() / "Downloads"]
        found = []
        # Search bounded to common user folders; cap traversal to keep the PC responsive.
        visited = 0
        try:
            for root in roots:
                if not root.exists(): continue
                for current, dirs, files in os.walk(root):
                    dirs[:] = [d for d in dirs if d not in ("AppData", "node_modules", ".git")]
                    visited += 1
                    if visited > 3000: break
                    for name in files:
                        if needle in name.lower():
                            found.append(str(Path(current) / name))
                            if len(found) >= 20: break
                    if len(found) >= 20 or visited > 3000: break
                if len(found) >= 20 or visited > 3000: break
            if found: return "Found these matches (up to 20):\n" + "\n".join(found)
            return "No matching file found in Desktop, Documents, or Downloads (search is bounded)."
        except Exception as exc: return "File search failed: " + str(exc)
    return None
