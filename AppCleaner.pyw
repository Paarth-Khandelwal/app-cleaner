# App Cleaner: uninstall a Windows app, then find and remove its leftover folders.
# Everything removed goes to the Recycle Bin. The registry is only read, never changed.
import ctypes
import os
import subprocess
import sys
import threading
import tkinter as tk
import winreg
from ctypes import wintypes
from tkinter import messagebox, ttk

# Shared or system folders that must never be offered for deletion.
PROTECTED = set("""
    microsoft windows packages commonfiles programs temp google intel amd nvidia nvidiacorporation dell
    realtek packagecache windowsapps windowsnt windowsdefender windowssecurity internetexplorer
    microsoftshared microsoftnet modifiablewindowsapps startmenu desktop documents templates
    applicationdata history connecteddevicesplatform programdata programfiles windowspowershell
    referenceassemblies publishers virtualstore startup accessories administrativetools systemtools
    regid199112commicrosoft""".split())

# Everyday words that many different apps use as folder names.
GENERIC = set("""
    file files data user users cache logs apps player studio tools code game games desktop server client
    manager launcher setup update updater browser editor software system version local roaming storage
    service""".split())


# ---- finding leftovers ----
def normal(text):
    return "".join(c for c in text.lower() if c.isalnum())


def match(folder, app):
    """0 = no match, 1 = similar name, 2 = same name (ignoring spaces, capitals and a final "s")."""
    f, a = normal(folder), normal(app)
    if len(a) < 3 or len(f) < 3 or f in PROTECTED:
        return 0
    if f.rstrip("s") == a.rstrip("s"):
        return 1 if f in GENERIC else 2  # "Cache" could belong to any app, so never tick it for the user
    if a in f or (len(f) >= 4 and f not in GENERIC and f in a):
        return 1
    return 0


def known_folder(number):
    buf = ctypes.create_unicode_buffer(260)
    ctypes.windll.shell32.SHGetFolderPathW(None, number, None, 0, buf)
    return buf.value


def search_places():
    """Folders to search, and how many folder levels down to look in each."""
    local = known_folder(0x1C)
    deep = [known_folder(0x1A), local, os.path.join(os.path.dirname(local), "LocalLow"),
            os.path.join(local, "Programs"), known_folder(0x23),       # ProgramData
            known_folder(0x26), known_folder(0x2A),                    # Program Files, both
            known_folder(0x02), known_folder(0x17)]                    # Start menu, both
    # On the Desktop look only at shortcuts: folders there are the user's own.
    desktops = [known_folder(0x10), known_folder(0x19)]
    places = {p: 3 for p in deep} | {p: 0 for p in desktops}
    return {p: levels for p, levels in places.items() if os.path.isdir(p)}


def is_link(entry):
    return entry.stat(follow_symlinks=False).st_file_attributes & 0x400  # reparse point


def scan(app, places):
    """Return [(path, match, size)], same names first."""
    # os.scandir gets names, types and sizes in one trip to the disk; that is what makes this fast.
    found = {}
    roots = {os.path.normcase(p) for p in places}
    todo = list(places.items())
    while todo:
        folder, levels = todo.pop()
        try:
            with os.scandir(folder) as entries:
                for e in entries:
                    try:
                        if not e.is_dir(follow_symlinks=False):
                            if e.name.lower().endswith(".lnk") and (m := match(e.name[:-4], app)):
                                found[e.path] = (m, e.stat(follow_symlinks=False).st_size)
                        elif levels and not is_link(e) and os.path.normcase(e.path) not in roots:
                            if m := match(e.name, app):
                                found[e.path] = (m, folder_size(e.path))
                            elif normal(e.name) not in PROTECTED:
                                todo.append((e.path, levels - 1))
                    except OSError:
                        pass  # one unreadable item must not stop the search
        except OSError:
            pass
    return sorted(((p, m, size) for p, (m, size) in found.items()), key=lambda r: (-r[1], r[0].lower()))


def folder_size(path):
    total, todo = 0, [path]
    while todo:
        try:
            with os.scandir(todo.pop()) as entries:
                for e in entries:
                    if e.is_dir(follow_symlinks=False):
                        if not is_link(e):
                            todo.append(e.path)
                    else:
                        total += e.stat(follow_symlinks=False).st_size
        except OSError:
            pass
    return total


def nice(size):
    for unit in ("B", "KB", "MB"):
        if size < 1024:
            return f"{size:.4g} {unit}"
        size /= 1024
    return f"{size:.2f} GB"


# ---- installed apps (read only) ----
def installed_apps():
    """Return {app name: uninstall command}."""
    apps = {}
    for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        for view in (winreg.KEY_WOW64_64KEY, winreg.KEY_WOW64_32KEY):
            try:
                key = winreg.OpenKey(hive, r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
                                     access=winreg.KEY_READ | view)
            except OSError:
                continue
            with key:
                for n in range(winreg.QueryInfoKey(key)[0]):
                    try:
                        with winreg.OpenKey(key, winreg.EnumKey(key, n)) as sub:
                            info = {}
                            for v in range(winreg.QueryInfoKey(sub)[1]):
                                name, value, _ = winreg.EnumValue(sub, v)
                                info[name.lower()] = value
                    except OSError:
                        continue
                    name = str(info.get("displayname") or "").strip()
                    command = str(info.get("uninstallstring") or "").strip()
                    if name and command and str(info.get("systemcomponent")) != "1" and "parentkeyname" not in info:
                        apps[name] = command
    return dict(sorted(apps.items(), key=lambda a: a[0].lower()))


def split_command(command):
    """Split an uninstall command into (program, arguments)."""
    command = os.path.expandvars(command.strip())
    exe_at = command.lower().find(".exe")
    if command.startswith('"') and '"' in command[1:]:
        exe, _, args = command[1:].partition('"')
    elif exe_at > 0:
        exe, args = command[:exe_at + 4], command[exe_at + 4:]
    else:
        exe, _, args = command.partition(" ")
    args = args.strip()
    # Windows Installer entries often say /I (change); /X means uninstall.
    if os.path.basename(exe).lower() in ("msiexec", "msiexec.exe") and args[:2].upper() == "/I":
        args = "/X" + args[2:]
    return exe, args


# ---- Recycle Bin ----
class SHFILEOPSTRUCT(ctypes.Structure):
    _fields_ = [("hwnd", wintypes.HWND), ("wFunc", wintypes.UINT), ("pFrom", wintypes.LPCWSTR),
                ("pTo", wintypes.LPCWSTR), ("fFlags", ctypes.c_ushort), ("aborted", wintypes.BOOL),
                ("mappings", ctypes.c_void_p), ("title", wintypes.LPCWSTR)]


def recycle(window, path):
    # Allow undo (Recycle Bin) + no per-item question + still warn if it would be permanent.
    op = SHFILEOPSTRUCT(hwnd=window, wFunc=3, pFrom=path + "\0", fFlags=0x0040 | 0x0010 | 0x4000)
    ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    return not os.path.lexists(path)


# ---- the window ----
class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("App Cleaner")
        self.geometry("1100x640")
        self.minsize(820, 480)
        self.columnconfigure(1, weight=1)
        self.rowconfigure(3, weight=1)
        self.filter, self.query, self.status = tk.StringVar(), tk.StringVar(), tk.StringVar()
        self.ticked = set()
        self.result = None
        bold = ("Segoe UI", 10, "bold")
        pad = {"padx": 10, "pady": 4}

        ttk.Label(self, text="1. Uninstall the app", font=bold).grid(row=0, column=0, sticky="w", **pad)
        ttk.Label(self, text="Search installed apps:").grid(row=1, column=0, sticky="w", **pad)
        ttk.Entry(self, textvariable=self.filter).grid(row=2, column=0, sticky="ew", **pad)
        left = ttk.Frame(self)
        left.grid(row=3, column=0, sticky="ns", **pad)
        self.app_list = tk.Listbox(left, width=38, exportselection=False)
        self.add_scrollbar(left, self.app_list)
        ttk.Button(self, text="Uninstall selected app", command=self.uninstall).grid(row=4, column=0, sticky="ew", **pad)

        ttk.Label(self, text="2. Find and remove leftovers", font=bold).grid(row=0, column=1, sticky="w", **pad)
        ttk.Label(self, text="App name (works even if it is already uninstalled):").grid(row=1, column=1, sticky="w", **pad)
        box = ttk.Entry(self, textvariable=self.query)
        box.grid(row=2, column=1, sticky="ew", **pad)
        self.find_button = ttk.Button(self, text="Find leftovers", command=self.find)
        self.find_button.grid(row=2, column=2, sticky="ew", **pad)
        right = ttk.Frame(self)
        right.grid(row=3, column=1, columnspan=2, sticky="nsew", **pad)
        self.rows = ttk.Treeview(right, columns=("size", "match"))
        self.rows.heading("#0", text="Location (click the box, or press Space, to tick)", anchor="w")
        self.rows.heading("size", text="Size", anchor="w")
        self.rows.heading("match", text="Match", anchor="w")
        self.rows.column("#0", width=520)
        self.rows.column("size", width=90, stretch=False)
        self.rows.column("match", width=110, stretch=False)
        self.add_scrollbar(right, self.rows)
        ttk.Button(self, text="Open location", command=self.open_location).grid(row=4, column=1, sticky="w", **pad)
        ttk.Button(self, text="Move ticked items to Recycle Bin", command=self.delete).grid(row=4, column=2, sticky="e", **pad)
        ttk.Label(self, textvariable=self.status).grid(row=5, column=0, columnspan=3, sticky="w", **pad)

        self.filter.trace_add("write", lambda *_: self.show_apps())
        self.app_list.bind("<<ListboxSelect>>", lambda _: self.query.set(self.selected_app() or self.query.get()))
        box.bind("<Return>", lambda _: self.find())
        self.rows.bind("<Button-1>", self.on_click)
        self.rows.bind("<space>", lambda _: self.toggle(self.rows.focus()))
        self.status.set("Pick an app on the left, or type a name on the right and click Find leftovers.")
        self.reload()

    def add_scrollbar(self, frame, widget):
        bar = ttk.Scrollbar(frame, command=widget.yview)
        widget.configure(yscrollcommand=bar.set)
        bar.pack(side="right", fill="y")
        widget.pack(side="left", fill="both", expand=True)

    def reload(self):
        self.apps = installed_apps()
        self.show_apps()

    def show_apps(self):
        text = self.filter.get().strip().lower()
        self.app_list.delete(0, "end")
        self.app_list.insert("end", *[name for name in self.apps if text in name.lower()])

    def selected_app(self):
        chosen = self.app_list.curselection()
        return self.app_list.get(chosen[0]) if chosen else None

    def uninstall(self):
        name = self.selected_app()
        if not name:
            self.status.set("Select an app in the left list first.")
            return
        if not messagebox.askyesno("Uninstall", f'Start the uninstaller for "{name}"?', parent=self):
            return
        try:
            exe, args = split_command(self.apps[name])
            os.startfile(exe, "open", args)
        except OSError as error:
            self.status.set(f"Could not start the uninstaller: {error}")
            return
        messagebox.showinfo("Uninstalling " + name, "Finish the uninstaller's own steps first.\n\n"
                            'Then click OK here and use "Find leftovers".', parent=self)
        self.query.set(name)
        self.reload()
        self.status.set("Now click Find leftovers.")

    def find(self):
        if self.find_button.instate(["disabled"]):
            return  # a search is already running
        self.rows.delete(*self.rows.get_children())
        self.ticked.clear()
        app = self.query.get()
        if len(normal(app)) < 3:
            self.status.set("Type at least 3 letters of the app's name.")
            return
        self.find_button.state(["disabled"])
        self.status.set("Searching...")
        self.result = None

        def work():  # in the background, so the window does not freeze
            try:
                self.result = scan(app, search_places())
            except Exception as error:
                self.result = error
        threading.Thread(target=work, daemon=True).start()
        self.after(30, self.show_result)

    def show_result(self):
        if self.result is None:
            self.after(30, self.show_result)
            return
        self.find_button.state(["!disabled"])
        if isinstance(self.result, Exception):
            self.status.set(f"The search failed: {self.result}")
            return
        for path, m, size in self.result:
            self.rows.insert("", "end", iid=path, text="☐  " + path,
                             values=(nice(size), "Same name" if m == 2 else "Similar"))
            if m == 2:
                self.toggle(path)
        self.status.set(f'{len(self.result)} found. Check every ticked item before deleting. '
                        '"Similar" ones may belong to another app.' if self.result
                        else "No leftovers found with that name. Try a shorter name.")

    def on_click(self, event):
        # The box is the first 40 pixels or so of the row; a click further right only selects it.
        row = self.rows.identify_row(event.y)
        if row and self.rows.identify_column(event.x) == "#0" and event.x < self.rows.bbox(row, "#0")[0] + 40:
            self.toggle(row)

    def toggle(self, row):
        if row:
            self.ticked ^= {row}
            self.rows.item(row, text=("☑  " if row in self.ticked else "☐  ") + row)

    def open_location(self):
        chosen = self.rows.selection()
        if not chosen:
            self.status.set("Click a row first.")
            return
        subprocess.Popen(f'explorer.exe /select,"{chosen[0]}"')

    def delete(self):
        paths = [p for p in self.rows.get_children() if p in self.ticked]
        if not paths:
            self.status.set("Tick at least one item first.")
            return
        names = "\n".join(paths[:12]) + (f"\n...and {len(paths) - 12} more" if len(paths) > 12 else "")
        if not messagebox.askyesno("Confirm", "Move these to the Recycle Bin?\n\n" + names,
                                   icon="warning", default="no", parent=self):
            return
        moved = 0
        for path in paths:
            if recycle(self.winfo_id(), path):
                moved += 1
                self.ticked.discard(path)
                self.rows.delete(path)
        self.status.set(f"{moved} moved to the Recycle Bin." if moved == len(paths) else
                        f"{moved} moved, {len(paths) - moved} could not be removed. "
                        "Close the app or restart, then try again.")


if __name__ == "__main__":
    ctypes.windll.shcore.SetProcessDpiAwareness(1)  # sharp text on high-resolution screens
    window = App()
    if len(sys.argv) > 1:
        window.query.set(sys.argv[1])
        window.find()
    window.mainloop()
