@echo off
setlocal
cd /d "%~dp0"
set "PYINSTALLER_CONFIG_DIR=%CD%\build\cache"
call npm --prefix "..\..\frontend" run build:desktop
if errorlevel 1 exit /b 1
call build-window.cmd
if errorlevel 1 exit /b 1
set "TARGET=product-links"
set "APP=Locken-Desktop"
if /i "%~1"=="orb" (
    set "TARGET=orb"
    set "APP=Locken-Orb"
)
if /i "%~1"=="live" (
    set "TARGET=live"
    set "APP=Locken-Live"
)
.venv\Scripts\python.exe -m PyInstaller --noconfirm --onedir --distpath "dist\%TARGET%" --windowed --name "%APP%" --icon assets/locken.ico --add-data "assets/locken*;assets" --add-data "assets/fonts;assets/fonts" --add-data "../locken-listen.py;." --add-data "build/web;web" --add-binary "build/Locken-Window.exe;." web_desktop.py
if errorlevel 1 exit /b 1
set "BUNDLE=dist\%TARGET%\%APP%\_internal"
copy /Y "%BUNDLE%\PySide6\*140*.dll" "%BUNDLE%\"
if exist "%BUNDLE%\icuuc.dll" ren "%BUNDLE%\icuuc.dll" icuuc.dll.unused
