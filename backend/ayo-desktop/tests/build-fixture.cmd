@echo off
setlocal
cd /d "%~dp0.."
if not exist build mkdir build
set "FX=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319"
"%FX%\csc.exe" /nologo /target:exe /define:LOCKEN_FIXTURE /out:build\Locken-TestWindow.exe /reference:System.Web.Extensions.dll /reference:System.Drawing.dll /reference:"%FX%\WPF\UIAutomationClient.dll" /reference:"%FX%\WPF\UIAutomationTypes.dll" /reference:"%FX%\WPF\WindowsBase.dll" WindowAccess.cs VisualInput.cs
if errorlevel 1 exit /b 1
"%FX%\csc.exe" /nologo /target:exe /out:build\LockenTestForm.exe /reference:System.Drawing.dll /reference:System.Windows.Forms.dll tests\ControlFixture.cs
exit /b %errorlevel%
