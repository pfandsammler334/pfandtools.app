; PS334 Tools - small web installer (< 25 MB for GitHub)
; Built with Inno Setup 7 (https://jrsoftware.org/isinfo.php)
; The installer ships app files only; it downloads the official Electron
; runtime at install time and verifies its SHA256 hash.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef AppVersion4
  #define AppVersion4 "1.0.0.0"
#endif
#ifndef OutputName
  #define OutputName "installer"
#endif
#ifndef PayloadDir
  #define PayloadDir "..\dist\payload"
#endif
#ifndef ElectronVersion
  #define ElectronVersion "33.4.11"
#endif
#ifndef ElectronHash
  #define ElectronHash ""
#endif

[Setup]
AppId={{B6C2B7F4-3E1A-4B7C-9B7E-6F3C2D1A8E55}
AppName=PS334 Tools
AppVersion={#AppVersion}
AppVerName=PS334 Tools {#AppVersion}
AppPublisher=Pfandsammler 334
AppPublisherURL=https://pfandsammler334.de
AppSupportURL=https://pfandsammler334.de
AppUpdatesURL=https://pfandsammler334.de
VersionInfoVersion={#AppVersion4}
VersionInfoCompany=Pfandsammler 334
VersionInfoDescription=PS334 Tools - local browser tools for Windows
VersionInfoCopyright=Copyright (c) 2026 Pfandsammler 334
DefaultDirName={localappdata}\Programs\PS334 Tools
DefaultGroupName=PS334 Tools
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename={#OutputName}
SetupIconFile=assets\icon.ico
UninstallDisplayIcon={app}\PS334 Tools.exe
UninstallDisplayName=PS334 Tools
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
CloseApplications=yes
RestartApplications=no
UsePreviousAppDir=yes
UsePreviousTasks=yes
SetupLogging=yes
ShowLanguageDialog=auto

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "german"; MessagesFile: "compiler:Languages\German.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
; App payload (small) - Electron runtime is downloaded by bootstrap-install.ps1.
Source: "{#PayloadDir}\app\*"; DestDir: "{app}\resources\app"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#PayloadDir}\helper\rcedit-x64.exe"; DestDir: "{tmp}"; Flags: ignoreversion

[Icons]
Name: "{group}\PS334 Tools"; Filename: "{app}\PS334 Tools.exe"; WorkingDir: "{app}"
Name: "{group}\Uninstall PS334 Tools"; Filename: "{uninstallexe}"
Name: "{autodesktop}\PS334 Tools"; Filename: "{app}\PS334 Tools.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
; Download + verify Electron and assemble the runnable app. Required.
Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\resources\app\bootstrap-install.ps1"" -AppDir ""{app}"" -HelperDir ""{tmp}"" -AppVersion ""{#AppVersion}"" -ElectronVersion ""{#ElectronVersion}"" -ElectronHash ""{#ElectronHash}"" -ProductName ""PS334 Tools"""; \
  StatusMsg: "Downloading Electron runtime (about 110 MB)..."; \
  Flags: runhidden waituntilterminated

; Launch only when bootstrap succeeded and the exe exists.
Filename: "{app}\PS334 Tools.exe"; Description: "{cm:LaunchProgram,PS334 Tools}"; Flags: nowait postinstall skipifsilent skipifdoesntexist

[UninstallDelete]
; The Electron runtime is created by bootstrap-install.ps1, so Inno Setup does
; not know those files. Remove the whole install directory (user data lives in
; %APPDATA%\PS334 Tools and is intentionally kept).
Type: filesandordirs; Name: "{app}"
Type: filesandordirs; Name: "{userappdata}\PS334 Tools\Cache"
Type: filesandordirs; Name: "{userappdata}\PS334 Tools\Code Cache"
Type: filesandordirs; Name: "{userappdata}\PS334 Tools\GPUCache"
Type: filesandordirs; Name: "{userappdata}\PS334 Tools\blob_storage"

[Code]
function InitializeSetup(): Boolean;
begin
  Result := True;
  if not WizardSilent then
    MsgBox(
      'PS334 Tools needs an internet connection during installation to download the official Electron runtime (about 110 MB).' + #13#10 + #13#10 +
      'The installer itself is small so it can be shared via GitHub. Your app data stays on this PC.',
      mbInformation, MB_OK);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  LogFile: String;
  Msg: String;
begin
  if CurStep = ssPostInstall then
  begin
    if not FileExists(ExpandConstant('{app}\PS334 Tools.exe')) then
    begin
      LogFile := ExpandConstant('{%TEMP}\ps334-bootstrap.log');
      Msg := 'PS334 Tools could not download/install the required Electron runtime.' + #13#10 + #13#10 +
             'Please check your internet connection and run the installer again.' + #13#10 + #13#10 +
             'Log file: ' + LogFile;
      if FileExists(LogFile) then
        Msg := Msg + #13#10 + #13#10 + 'Open the log file now?';
      if (FileExists(LogFile) and (MsgBox(Msg, mbError, MB_YESNO) = IDYES)) then
        ShellExec('', LogFile, '', '', SW_SHOW, ewNoWait, ResultCode)
      else if not FileExists(LogFile) then
        MsgBox(Msg, mbError, MB_OK);
      Abort;
    end;
  end;
end;