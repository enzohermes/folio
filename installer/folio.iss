; Folio installer (Inno Setup 6). Per-user install, no administrator rights.
; Build: iscc /DAppVersion=1.0.0 installer\folio.iss   (after cargo build --release)
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{6F1C7B4E-2A55-4D0B-9C1F-0F4C6E8A7D21}
AppName=Folio
AppVersion={#AppVersion}
AppPublisher=Folio
AppPublisherURL=https://github.com/enzohermes/folio
DefaultDirName={localappdata}\Programs\Folio
DefaultGroupName=Folio
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SetupIconFile=..\assets\folio.ico
UninstallDisplayIcon={app}\folio.exe
OutputDir=..\target\installer
OutputBaseFilename=Folio-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=force

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\target\release\folio.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\Folio"; Filename: "{app}\folio.exe"
Name: "{userdesktop}\Folio"; Filename: "{app}\folio.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\folio.exe"; Description: "{cm:LaunchProgram,Folio}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; browser cache only; notes in Documents\Folio and settings are kept
Type: filesandordirs; Name: "{app}\folio.exe.WebView2"
