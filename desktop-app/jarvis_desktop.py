import subprocess, webbrowser, tkinter as tk
from tkinter import ttk

APPS = {"notepad": ["notepad.exe"], "calculator": ["calc.exe"], "paint": ["mspaint.exe"], "file explorer": ["explorer.exe"], "chrome": ["cmd.exe", "/c", "start", "chrome"], "edge": ["cmd.exe", "/c", "start", "msedge"], "vscode": ["cmd.exe", "/c", "start", "code"]}

def action(text):
    s = text.strip().lower()
    for name, command in APPS.items():
        if s in ("open " + name, "launch " + name):
            try:
                subprocess.Popen(command, shell=False)
                return "Opening " + name + ". Try to keep up."
            except Exception as e:
                return "Couldn't open it: " + str(e)
    if s.startswith("google "):
        webbrowser.open("https://www.google.com/search?q=" + s[7:].replace(" ", "+"))
        return "Searching the web. Try to keep up."
    if s.startswith("open website "):
        url = text[12:].strip()
        if not url.startswith(("http://", "https://")):
            url = "https://" + url
        webbrowser.open(url)
        return "Opening " + url
    return None

class Jarvis:
    def __init__(self, root):
        self.root = root
        root.title("JARVIS Desktop AI — Windows 11")
        root.geometry("720x540")
        root.configure(bg="#10131b")
        tk.Label(root, text="J.A.R.V.I.S.  •  DESKTOP AI", bg="#10131b", fg="#ff5364", font=("Segoe UI", 20, "bold")).pack(pady=12)
        self.chat = tk.Text(root, bg="#171c28", fg="#e7ecf5", wrap="word", font=("Segoe UI", 11))
        self.chat.pack(fill="both", expand=True, padx=12, pady=8)
        self.chat.insert("end", "JARVIS: Online. Try open calculator, open Chrome, google Python, or open website example.com. Sarcasm enabled.\n\n")
        row = tk.Frame(root, bg="#10131b")
        row.pack(fill="x", padx=12, pady=12)
        self.entry = tk.Entry(row, bg="#202737", fg="white", insertbackground="white", font=("Segoe UI", 11))
        self.entry.pack(side="left", fill="x", expand=True, ipady=8)
        self.entry.bind("<Return>", lambda event: self.send())
        ttk.Button(row, text="Send", command=self.send).pack(side="right", padx=8)
    def send(self):
        text = self.entry.get().strip()
        if not text:
            return
        self.entry.delete(0, "end")
        self.chat.insert("end", "You: " + text + "\n")
        reply = action(text)
        if reply is None:
            reply = "I'm not connected to my AI brain yet. PC command support is active; AI API hookup is the next step. And yes, that was your fault. 😏"
        self.chat.insert("end", "JARVIS: " + reply + "\n\n")
        self.chat.see("end")

if __name__ == "__main__":
    root = tk.Tk()
    Jarvis(root)
    root.mainloop()
