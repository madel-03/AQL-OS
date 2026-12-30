@echo off
setlocal
cd /d "%~dp0"
if not exist build mkdir build
set "FX=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319"
"%FX%\csc.exe" /nologo /target:exe /optimize+ /out:build\Locken-Window.exe /reference:System.Web.Extensions.dll /reference:System.Drawing.dll /reference:"%FX%\WPF\UIAutomationClient.dll" /reference:"%FX%\WPF\UIAutomationTypes.dll" /reference:"%FX%\WPF\WindowsBase.dll" WindowAccess.cs VisualInput.cs
exit /b %errorlevel%
