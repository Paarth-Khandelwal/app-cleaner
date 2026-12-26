# App Cleaner

**Uninstall Windows apps completely, including the files they leave behind.**

![Platform: Windows 11](https://img.shields.io/badge/platform-Windows%2011-0078D4)
![Built with JavaScript and PowerShell](https://img.shields.io/badge/built%20with-JavaScript%20%2B%20PowerShell-5AC8BE)

Most uninstallers leave folders, settings and shortcuts on your disk. App Cleaner runs the app's own uninstaller, then finds and removes what is left. It shows every file first and changes nothing until you confirm.

![App Cleaner showing the files that belong to an app](docs/images/details.png)

## Features

- **Complete uninstall:** runs the official uninstaller, then removes leftover folders, settings and shortcuts
- **Leftover finder:** detects files from apps you removed in the past
- **Similar names included:** also picks files that carry the app's full name, and tells you which ones other apps still use
- **Several apps at once:** tick the apps you want to remove, see the total size and confirm once
- **Your choice of removal:** move files to the Recycle Bin, or delete them forever
- **Storage by app:** see which apps use the most space
- **Wide coverage:** desktop apps, Microsoft Store apps and games in `Games` or Steam folders

| Choose how to remove | See what uses your space |
|---|---|
| ![Removal options](docs/images/remove.png) | ![Storage by app](docs/images/storage.png) |

<sub>Screenshots use sample data.</sub>

## Safety

- Lists the full path and size of every item before removal
- Never offers Windows folders or folders that several apps share
- Keeps any folder that another installed app still uses
- Reads the registry but never changes it itself
- Does not follow folder links, so files outside the app's folders are not touched
- Needs an extra confirmation before deleting forever
- Marks drivers, system parts and possible game saves with a warning

## Download

**[Download App Cleaner (ZIP)](https://github.com/Paarth-Khandelwal/app-cleaner/archive/refs/heads/main.zip)**, then right-click the file and choose **Extract All**. You do not need a GitHub account.

| | Full app | Simple version |
|---|---|---|
| File | `app-cleaner.html` | `AppCleaner.pyw` |
| You need | The [Claude](https://claude.ai) desktop app | [Python 3](https://www.python.org/downloads/) |
| Start it | Follow the steps below | Double-click the file |
| Features | Everything listed above | Starts an app's uninstaller, finds leftovers by name and moves them to the Recycle Bin |

The simple version does not check whether another app still uses a folder, so read its list carefully before you confirm.

## Getting started

The full app runs as a desktop app inside [Claude](https://claude.ai), which gives it access to Windows.

1. Create a Claude artifact from `app-cleaner.html`, with desktop access turned on.
2. Install the artifact as an app from the Claude desktop app.
3. Open it and choose **Allow access**.

Opened in a normal browser, the page cannot read or change your files.

## Development

You need Python 3 to build. There are no other dependencies.

```bash
python -X utf8 src/build.py src
```

This creates `app-cleaner.html`, and `mock.html`, a test page with sample data that never touches real files.

```
app-cleaner.html        Finished app
src/
  top.html              Page and styles
  ps.html               PowerShell scripts that read Windows and remove files
  app.js                Interface logic
  build.py              Joins the parts into one file
docs/
  brand-guidelines.md   Colours, sizes and wording
  images/               Screenshots
AppCleaner.pyw          Earlier version in Python
test_app_cleaner.py     Test for the Python version
```

## Status

Early version, developed and tested on one Windows 11 laptop. Leftovers are matched by name and location, so check the list before you confirm, especially before deleting forever.

## Author

[Paarth Khandelwal](https://github.com/Paarth-Khandelwal), built with the help of [Claude](https://claude.ai).
