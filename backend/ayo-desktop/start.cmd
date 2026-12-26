@echo off
setlocal
cd /d "%~dp0"
if exist "dist\product-links\Locken-Desktop\Locken-Desktop.exe" (
    start "" "dist\product-links\Locken-Desktop\Locken-Desktop.exe"
    exit /b 0
)
if exist "dist\locken-release\tray\Locken-Desktop\Locken-Desktop.exe" (
    start "" "dist\locken-release\tray\Locken-Desktop\Locken-Desktop.exe"
    exit /b 0
)
if not exist ".venv\Scripts\pythonw.exe" call setup.cmd
if errorlevel 1 exit /b 1
start "" ".venv\Scripts\pythonw.exe" web_desktop.py
