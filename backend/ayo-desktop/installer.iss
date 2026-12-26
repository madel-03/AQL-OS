[Setup]
AppId=Locken.Desktop
AppName=Locken.
SetupIconFile=assets\locken.ico
AppVersion=0.1.0
DefaultDirName={localappdata}\Programs\Locken
PrivilegesRequired=lowest
OutputDir=dist\installer
OutputBaseFilename=Locken-Setup
Compression=lzma2
SolidCompression=yes
UninstallDisplayIcon={app}\Locken-Desktop.exe

[Files]
Source: "dist\product-links\Locken-Desktop\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{userprograms}\Locken"; Filename: "{app}\Locken-Desktop.exe"

[Run]
Filename: "{app}\Locken-Desktop.exe"; Description: "Open Locken"; Flags: postinstall nowait skipifsilent
