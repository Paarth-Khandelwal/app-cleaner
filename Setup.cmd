@echo off
rem Opens the App Cleaner setup window.
if not exist "%~dp0Install-AppCleaner.ps1" (
  echo Right-click the ZIP file, choose Extract All, then open Setup from the new folder.
  pause
  exit /b 1
)
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File "%~dp0Install-AppCleaner.ps1"
