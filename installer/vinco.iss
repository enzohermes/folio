; Vinco installer (Inno Setup 6). Per-user install, no administrator rights.
; Build: iscc /DAppVersion=1.0.0 installer\vinco.iss   (after cargo build --release)
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{6F1C7B4E-2A55-4D0B-9C1F-0F4C6E8A7D21}
AppName=Vinco
AppVersion={#AppVersion}
AppPublisher=Vinco
AppPublisherURL=https://github.com/enzohermes/vinco
DefaultDirName={localappdata}\Programs\Vinco
DefaultGroupName=Vinco
DisableProgramGroupPage=yes
; installs over the app's previous name go to the new folder and group
UsePreviousAppDir=no
UsePreviousGroup=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SetupIconFile=..\assets\vinco.ico
UninstallDisplayIcon={app}\vinco.exe
OutputDir=..\target\installer
OutputBaseFilename=Vinco-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=force

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[InstallDelete]
; left behind by the previous name; notes and settings are not touched
Type: files; Name: "{localappdata}\Programs\Folio\folio.exe"
Type: filesandordirs; Name: "{userprograms}\Folio"

[Files]
Source: "..\target\release\vinco.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\Vinco"; Filename: "{app}\vinco.exe"
Name: "{userdesktop}\Vinco"; Filename: "{app}\vinco.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\vinco.exe"; Description: "{cm:LaunchProgram,Vinco}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; browser cache only; notes and settings are kept
Type: filesandordirs; Name: "{app}\vinco.exe.WebView2"
