import tkinter as tk
from tkinter import ttk, messagebox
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
        "PC actions are allowlisted; close-app commands ask before ending a process.")

class Jarvis:
    def __init__(self, root):
        self.root = root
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
        self.chat.insert("end", "JARVIS: Advanced PC control module online.\\nTry: open Chrome, close Chrome, open folder C:\\Users, list files in C:\\Users, find file report.docx, google Python, or open website example.com.\\n\\n")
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
    def send(self):
        text = self.entry.get().strip()
        if not text: return
        self.entry.delete(0, "end")
        self.log("You", text)
        reply = run_action(text, self.confirm)
        if reply is None:
            reply = ("I haven't connected the conversational AI brain to this desktop client yet. "
                     "The PC action module is active. Sarcasm included; arbitrary shell commands excluded. 😏")
        self.log("JARVIS", reply)

if __name__ == "__main__":
    root = tk.Tk()
    Jarvis(root)
    root.mainloop()
