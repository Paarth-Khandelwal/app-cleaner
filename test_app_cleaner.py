# Tests AppCleaner.pyw using only dummy "ZzTestApp" folders. Run: python test_app_cleaner.py
# The dummy folder ends up in the Recycle Bin. Rusty Files is only searched for, never deleted.
import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import time
from importlib.machinery import SourceFileLoader

sys.dont_write_bytecode = True
here = os.path.dirname(os.path.abspath(__file__))
loader = SourceFileLoader("cleaner", os.path.join(here, "AppCleaner.pyw"))
c = importlib.util.module_from_spec(importlib.util.spec_from_loader("cleaner", loader))
loader.exec_module(c)


def check(name, ok):
    print("PASS " if ok else "FAIL ", name, flush=True)
    if not ok:
        raise SystemExit("stopped at the first failure")


def powershell(script):
    return subprocess.run(["powershell", "-NoProfile", "-Command", script], capture_output=True, text=True, errors="replace").stdout.strip()


def wait(window, done, seconds=60):
    end = time.time() + seconds
    while not done() and time.time() < end:
        window.update()
        time.sleep(0.01)
    return done()


# --- names and commands ---
check("same name", c.match("rustyfiles", "Rusty File") == 2)
check("similar name", c.match("RustyFiles Helper", "Rusty File") == 1)
check("protected folder never matches", c.match("Microsoft", "microsoft") == 0)
check("everyday word is never ticked", c.match("Cache", "cache") == 1)
check("quoted command", c.split_command(r'"C:\A b\un.exe" /S') == (r"C:\A b\un.exe", "/S"))
check("unquoted command", c.split_command(r"C:\A b\un.exe /S") == (r"C:\A b\un.exe", "/S"))
check("msiexec uninstalls", c.split_command("MsiExec.exe /I{1}") == ("MsiExec.exe", "/X{1}"))

apps = c.installed_apps()
print(f"      {len(apps)} installed apps found")
check("installed apps are listed", len(apps) > 0)
for name, command in apps.items():
    if not shutil.which(c.split_command(command)[0]):
        print("NOTE  uninstaller file not found for", name, "->", command)

# --- the real window, on dummy folders ---
exact = os.path.join(os.environ["APPDATA"], "ZzTestApp")
similar = os.path.join(os.environ["LOCALAPPDATA"], "ZzTestApp Helper")
link = os.path.join(os.environ["LOCALAPPDATA"], "ZzTestApps")
for p in (exact, similar, link):
    if os.path.lexists(p):
        raise SystemExit(p + " already exists, stopping")
target = tempfile.mkdtemp(prefix="link target ")
window = None
try:
    for p in (exact, similar, target):
        os.makedirs(p, exist_ok=True)
        with open(os.path.join(p, "dummy.txt"), "w") as f:
            f.write("dummy")
    subprocess.run(["cmd", "/c", "mklink", "/J", link, target], check=True, capture_output=True)

    window = c.App()
    window.query.set("ZzTestApp")
    window.find()
    check("search finishes", wait(window, lambda: window.find_button.instate(["!disabled"])))
    rows = window.rows.get_children()
    check("only the two dummy folders are listed, not the link", set(rows) == {exact, similar})
    check("only the same name is ticked", window.ticked == {exact})

    window.rows.selection_set(exact)
    window.open_location()
    folder = os.environ["APPDATA"].replace("\\", "/")
    time.sleep(3)
    opened = powershell("(New-Object -ComObject Shell.Application).Windows() | ForEach-Object LocationURL")
    check("Open location opens the right folder", folder.lower() in opened.lower())

    questions = []
    def answer(yes):
        def ask(title, text, **_):
            questions.append(text)
            return yes
        c.messagebox.askyesno = ask
    answer(False)
    window.delete()
    check("answering No keeps the folder", os.path.isdir(exact))
    answer(True)
    window.delete()
    check("it asked both times, naming only the ticked folder",
          len(questions) == 2 and all(exact in q and similar not in q for q in questions))
    check("answering Yes removes the folder", not os.path.exists(exact))
    check("similar folder and link target are untouched",
          all(os.path.isfile(os.path.join(p, "dummy.txt")) for p in (similar, target)))
    check("the folder is in the Recycle Bin", "ZzTestApp" in powershell(
        "(New-Object -ComObject Shell.Application).Namespace(10).Items() | ForEach-Object Name").split("\n"))

    script = os.path.join(target, "my uninst.cmd")
    ran = os.path.join(target, "ran.txt")
    with open(script, "w") as f:
        f.write('@echo %1> "%~dp0ran.txt"\n')
    window.apps = {"ZzTestApp": f'"{script}" /remove'}
    window.show_apps()
    window.app_list.selection_set(0)
    c.messagebox.showinfo = lambda *a, **k: None
    window.uninstall()
    check("starts a dummy uninstaller", wait(window, lambda: os.path.exists(ran) and open(ran).read().strip() == "/remove", 10))
finally:
    if window:
        window.destroy()
    if os.path.lexists(link):
        os.rmdir(link)  # removes the link only
    for p in (exact, similar, target):
        shutil.rmtree(p, ignore_errors=True)

# --- speed, and Rusty Files (search only) ---
for _ in range(3):
    start = time.perf_counter()
    found = c.scan("Rusty File", c.search_places())
    print(f"      search took {time.perf_counter() - start:.2f} s")
for path, m, size in found:
    print("     ", path, c.nice(size), "same name" if m == 2 else "similar")
print("ALL DONE")
