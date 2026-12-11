import os
import tkinter as tk
from tkinter import ttk, messagebox
from pathlib import Path

import requests
from pc_control import run_action

HELP = ("Commands I understand:\\n"
        "• open / launch [Notepad, Calculator, Paint, File Explorer, Chrome, Edge, VS Code]\\n"
        "• close [Chrome, Edge, Notepad, Paint, Calculator, VS Code, Command Prompt, PowerShell] (confirmation required)\\n"
        "• open file C:\\path\\to\\file\\n"
        "• open folder C:\\path\\to\\folder\\n"
        "• list files in C:\\path\\to\\folder\\n"
        "• find file <filename> (searches Desktop, Documents, Downloads)\\n"
        "• google <search> / search web for <search>\\n"
        "• open website <domain or URL>\\n"
        "• ask me anything for AI conversation\\n"
        "PC actions are allowlisted; close-app commands ask before ending a process.")

def load_config():
    """Load key/value settings from desktop-app/config.env without extra dependencies."""
    config_path = Path(__file__).resolve().parent / "config.env"
    if config_path.exists():
        for line in config_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))

class Jarvis:
    def __init__(self, root):
        load_config()
        self.root = root
        self.history = []
        root.title("JARVIS Desktop AI — Windows 11")
        root.geometry("760x600")
        root.minsize(560, 420)
        root.configure(bg="#10131b")
        header = tk.Frame(root, bg="#10131b")
        header.pack(fill="x", padx=12, pady=(12, 4))
        tk.Label(header, text="J.A.R.V.I.S.", bg="#10131b", fg="#ff5364",
                 font=("Segoe UI", 21, "bold")).pack(side="left")
        tk.Label(header, text="DESKTOP AI • PC CONTROL", bg="#10131b", fg="#aab4c8",
                 font=("Segoe UI", 9)).pack(side="left", padx=12)
        ttk.Button(header, text="Help", command=lambda: messagebox.showinfo("JARVIS commands", HELP)).pack(side="right")
        self.chat = tk.Text(root, bg="#171c28", fg="#e7ecf5", wrap="word",
                            font=("Segoe UI", 11), relief="flat", padx=10, pady=10)
        self.chat.pack(fill="both", expand=True, padx=12, pady=8)
        self.chat.insert("end", "JARVIS: PC control is online. AI chat activates when config.env has a valid provider setup.\\nTry: open Chrome, or ask me a question.\\n\\n")
        self.chat.configure(state="disabled")
        row = tk.Frame(root, bg="#10131b")
        row.pack(fill="x", padx=12, pady=12)
        self.entry = tk.Entry(row, bg="#202737", fg="white", insertbackground="white",
                              font=("Segoe UI", 11), relief="flat")
        self.entry.pack(side="left", fill="x", expand=True, ipady=9, padx=(0, 8))
        self.entry.bind("<Return>", lambda event: self.send())
        ttk.Button(row, text="Send", command=self.send).pack(side="right")

    def log(self, speaker, text):
        self.chat.configure(state="normal")
        self.chat.insert("end", speaker + ": " + text + "\\n\\n")
        self.chat.see("end")
        self.chat.configure(state="disabled")

    def confirm(self, title, details):
        return messagebox.askyesno(title, details, parent=self.root)

    def ask_ai(self, prompt):
        base_url = os.getenv("AI_BASE_URL", "").strip().rstrip("/")
        api_key = os.getenv("AI_API_KEY", "").strip()
        model = os.getenv("AI_MODEL", "").strip()
        if not base_url or not api_key or not model or "YOUR_PROVIDER" in base_url or "replace_with" in api_key:
            return ("AI chat isn't configured yet. Copy config.env.example to config.env in the desktop-app folder, "
                    "then add your provider's base URL, API key, and model name. Keep that file private.")
        if not base_url.endswith("/v1"):
            base_url += "/v1"
        endpoint = base_url + "/chat/completions"
        system_prompt = ("You are JARVIS, a witty, sharp, slightly sarcastic Windows desktop assistant. "
                         "Be helpful and conversational; use light teasing, never cruel or discriminatory. "
                         "You cannot claim to perform PC actions unless the local PC control module did them. "
                         "Keep answers concise unless the user asks for detail.")
        messages = [{"role": "system", "content": system_prompt}]
        messages.extend(self.history[-12:])
        messages.append({"role": "user", "content": prompt})
        try:
            response = requests.post(
                endpoint,
                headers={"Authorization": "Bearer " + api_key, "Content-Type": "application/json"},
                json={"model": model, "messages": messages, "temperature": 0.7},
                timeout=45,
            )
            response.raise_for_status()
            data = response.json()
            answer = data["choices"][0]["message"]["content"]
            if isinstance(answer, list):
                answer = " ".join(part.get("text", "") for part in answer if isinstance(part, dict))
            answer = str(answer).strip()
            if not answer:
                return "The AI provider returned an empty reply. Even my brain has blank moments."
            self.history.extend([{"role": "user", "content": prompt}, {"role": "assistant", "content": answer}])
            self.history = self.history[-12:]
            return answer
        except requests.Timeout:
            return "The AI request timed out. Check your connection or try again."
        except requests.HTTPError as exc:
            status = exc.response.status_code if exc.response is not None else "unknown"
            return "The AI provider returned HTTP " + str(status) + ". Check the API key, model name, and provider settings."
        except (requests.RequestException, ValueError, KeyError, IndexError, TypeError) as exc:
            return "I couldn't get an AI reply. Check config.env and the provider connection. Details: " + str(exc)

    def send(self):
        prompt = self.entry.get().strip()
        if not prompt:
            return
        self.entry.delete(0, "end")
        self.log("You", prompt)
        # Local PC commands take priority; otherwise route the message to the AI chat brain.
        reply = run_action(prompt, self.confirm)
        if reply is None:
            reply = self.ask_ai(prompt)
        self.log("JARVIS", reply)

if __name__ == "__main__":
    root = tk.Tk()
    Jarvis(root)
    root.mainloop()
