@echo off
powershell.exe -NoProfile -STA -ExecutionPolicy RemoteSigned -File "%~dp0locken-desktop.ps1"
if errorlevel 1 pause
