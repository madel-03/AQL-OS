@echo off
setlocal
cd /d "%~dp0"
set "PYINSTALLER_CONFIG_DIR=%CD%\build\cache"
call build-window.cmd
if errorlevel 1 exit /b 1
set "TARGET=product-links"
set "APP=AQL-Desktop"
if /i "%~1"=="orb" (
    set "TARGET=orb"
    set "APP=AQL-Orb"
)
if /i "%~1"=="live" (
    set "TARGET=live"
    set "APP=AQL-Live"
)
.venv\Scripts\python.exe -m PyInstaller --noconfirm --onedir --distpath "dist\%TARGET%" --windowed --name "%APP%" --icon assets/aql.ico --add-data "assets/aql.ico;assets" --add-data "../jarvis-listen.py;." --add-binary "build/AQL-Window.exe;." web_desktop.py
if errorlevel 1 exit /b 1
set "BUNDLE=dist\%TARGET%\%APP%\_internal"
copy /Y "%BUNDLE%\PySide6\*140*.dll" "%BUNDLE%\"
if exist "%BUNDLE%\icuuc.dll" ren "%BUNDLE%\icuuc.dll" icuuc.dll.unused
