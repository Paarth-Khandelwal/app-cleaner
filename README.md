# App Cleaner

**Uninstall Windows apps completely, including the files they leave behind.**

![Platform: Windows 11](https://img.shields.io/badge/platform-Windows%2011-0078D4)
![Built with JavaScript and PowerShell](https://img.shields.io/badge/built%20with-JavaScript%20%2B%20PowerShell-5AC8BE)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

Most uninstallers leave folders, settings and shortcuts on your disk. App Cleaner runs the app's own uninstaller, then finds and removes what is left. It shows every file first and changes nothing until you confirm.

![App Cleaner showing the files that belong to an app](docs/images/details.png)

## Features

- **Complete uninstall:** runs the official uninstaller, then removes leftover folders, settings and shortcuts
- **Leftover finder:** detects files from apps you removed in the past
- **Similar names included:** also picks files that carry the app's full name, and tells you which ones other apps still use
- **Several apps at once:** tick the apps you want to remove, see the total size and confirm once
- **Your choice of removal:** move files to the Recycle Bin, or delete them forever
- **Storage by app:** see which apps use the most space, on one drive or on all of them
- **Wide coverage:** desktop apps, Microsoft Store apps and games in `Games` or Steam folders

| Choose how to remove | See what uses your space |
|---|---|
| ![Removal options](docs/images/remove.png) | ![Storage by app](docs/images/storage.png) |

<sub>Screenshots use sample data.</sub>

## Safety

- Lists the full path and size of every item before removal
- Never offers Windows folders or folders that several apps share
- Keeps any folder that another installed app still uses
- Reads the registry but does not change it. Setup adds one entry, so Windows lists App Cleaner itself, and uninstalling removes it
- Does not follow folder links, so files outside the app's folders are not touched
- Needs an extra confirmation before deleting forever
- Marks drivers, system parts and possible game saves with a warning

## Download and install

Made for Windows 11. Once downloaded, it needs no internet, no account and no other programs.

1. **[Download AppCleanerSetup.exe](https://github.com/Paarth-Khandelwal/app-cleaner/releases/latest/download/AppCleanerSetup.exe)** and open it.
2. Click **Next**, tick the box to allow access to your files, and click **Install**.
3. Click **Finish**. App Cleaner opens, and stays on your Desktop and in your Start menu.

The file is not signed with a paid certificate, so your browser or Windows may show a warning. If you see **Windows protected your PC**, choose **More info**, then **Run anyway**. Do this only for a file you downloaded from this page. PCs with Smart App Control on, and some work or school PCs, do not allow it.

<details>
<summary>Install from the ZIP, or try it without installing</summary>

1. [Download the ZIP](https://github.com/Paarth-Khandelwal/app-cleaner/archive/refs/heads/main.zip), right-click it and choose **Extract All**.
2. In the new folder, open **Setup**. It shows the same window. If Windows blocks it, right-click `Install-AppCleaner.ps1` and choose **Run with PowerShell**.

To try App Cleaner without installing, right-click `Start-AppCleaner.ps1` and choose **Run with PowerShell**.

</details>

A small PowerShell window stays minimized while App Cleaner is open, and closes by itself afterwards.

**To remove it:** close App Cleaner, open **Settings > Apps > Installed apps**, find App Cleaner and choose **Uninstall**.

### How it works

The starter shows the page in a Microsoft Edge window, or in your default browser, and does the page's work in Windows. Nothing is sent to the internet. Only your own PC can reach the page, and only with a secret address that is new at every start.

The same `app-cleaner.html` also runs as a desktop app inside [Claude](https://claude.ai), but that is optional.

## Development

You need Python 3 to build. There are no other dependencies.

```bash
python -X utf8 src/build.py src
```

This creates `app-cleaner.html`, and `mock.html`, a test page with sample data that never touches real files.

```bash
python -X utf8 src/build_setup.py
```

This creates `AppCleanerSetup.exe` with the C# compiler that is part of Windows.

```
Setup.cmd               Opens the setup window
Install-AppCleaner.ps1  Setup window and uninstaller
Start-AppCleaner.ps1    Starts the app
app-cleaner.html        Finished app
app-cleaner.ico         Icon
src/
  top.html              Page and styles
  ps.html               PowerShell scripts that read Windows and remove files
  app.js                Interface logic
  build.py              Joins the parts into one file
  setup.cs              The one-file installer
  build_setup.py        Makes AppCleanerSetup.exe
docs/
  brand-guidelines.md   Colours, sizes and wording
  images/               Screenshots
AppCleaner.pyw          Earlier version in Python
test_app_cleaner.py     Test for the Python version
```

## Status

Early version, developed and tested on one Windows 11 laptop. Leftovers are matched by name and location, so check the list before you confirm, especially before deleting forever.

## License

[MIT](LICENSE)

## Author

[Paarth Khandelwal](https://github.com/Paarth-Khandelwal), built with the help of [Claude](https://claude.ai).
