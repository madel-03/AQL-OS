@echo off
cd /d "%~dp0"
.venv\Scripts\python.exe -m PyInstaller --noconfirm --clean --onedir --windowed --name Locken --exclude-module numpy --exclude-module onnxruntime --exclude-module PySide6.QtWebEngineCore --add-data "../locken-listen.py;." --icon assets/locken.ico --add-data "assets/locken*;assets" --add-data "assets/fonts;assets/fonts" --add-data "Main.qml;." app.py

if errorlevel 1 exit /b 1
copy /Y "dist\Locken\_internal\PySide6\*140*.dll" "dist\Locken\_internal\"
if exist "dist\Locken\_internal\icuuc.dll" ren "dist\Locken\_internal\icuuc.dll" icuuc.dll.unused
