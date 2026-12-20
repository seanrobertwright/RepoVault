<#
.SYNOPSIS
Installs, updates and uninstalls RepoVault on this computer, and checks what each step
keeps and deletes.

.DESCRIPTION
It uses the real per-user folders, registry keys and Windows Credential Manager, because
the installer has no others. So it refuses to start when RepoVault, its data, its master key
or its registry key is already here, and at the end it removes all of those.

It opens the windows of the installer, the uninstaller and the app, and presses their
buttons, so it needs a desktop session. It also needs 7-Zip, Node with this repo's packages
installed (`npm ci`), and, if WebView2 is missing, the internet.

With the older installer, it makes data that scripts/release/release-data.mjs checks after
the update and after a new install: that it is unchanged, and that the database has every
migration of this checkout applied.

.PARAMETER Installer
The installer to check.

.PARAMETER OlderInstaller
An installer with a lower version, such as the previous release.
#>
[CmdletBinding(DefaultParameterSetName = 'Check')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Check')][string]$Installer,
    [Parameter(Mandatory, ParameterSetName = 'Check')][string]$OlderInstaller,
    # Only removes what a check that was stopped part way left behind, then ends. For a
    # computer account that only CI uses: it deletes RepoVault and its data, whosever.
    [Parameter(Mandatory, ParameterSetName = 'Clean')][switch]$RemoveLeftovers
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# Windows PowerShell can't load the modules of PowerShell 7, which it finds first when it was
# started from there.
$env:PSModulePath = Join-Path $PSHOME 'Modules'

if (-not $RemoveLeftovers) {
    $Installer = (Resolve-Path -LiteralPath $Installer).Path
    $OlderInstaller = (Resolve-Path -LiteralPath $OlderInstaller).Path
}

$Program = Join-Path $env:LOCALAPPDATA 'RepoVault'
$App = Join-Path $Program 'repovault-desktop.exe'
$Uninstaller = Join-Path $Program 'uninstall.exe'
$Data = Join-Path $env:LOCALAPPDATA 'com.repovault.desktop'
$Database = Join-Path $Data 'dev.db'
$Backup = Join-Path $Data 'backups\made-by-the-check.db'
$Credential = 'master-key.com.repovault.desktop'
$UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\RepoVault'
# Where the installer writes its folder, for the next one. An uninstall that keeps the data
# keeps this too.
$PublisherKey = 'HKCU:\Software\RepoVault'
$FolderKey = "$PublisherKey\RepoVault"
$SevenZip = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
$ReleaseData = Join-Path $PSScriptRoot '..\release\release-data.mjs'
$Shortcuts = @('Programs', 'Desktop') | ForEach-Object {
    Join-Path ([Environment]::GetFolderPath($_)) 'RepoVault.lnk'
}

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Native
{
    delegate bool Found(IntPtr window, IntPtr unused);

    [DllImport("user32")] static extern bool EnumWindows(Found found, IntPtr unused);
    [DllImport("user32")] static extern bool EnumChildWindows(IntPtr parent, Found found, IntPtr unused);
    [DllImport("user32")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32")] static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32")] static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32", CharSet = CharSet.Unicode)]
    static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr w, StringBuilder text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);

    [DllImport("advapi32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool CredRead(string target, int type, int flags, out IntPtr credential);
    [DllImport("advapi32", CharSet = CharSet.Unicode)]
    static extern bool CredDelete(string target, int type, int flags);
    [DllImport("advapi32")] static extern void CredFree(IntPtr credential);

    [StructLayout(LayoutKind.Sequential)]
    struct Stored
    {
        public int Flags, Type;
        public IntPtr Target, Comment;
        public long LastWritten;
        public int Size;
        public IntPtr Blob;
    }

    public class Control
    {
        public IntPtr Handle;
        public int Id;
        public string Class, Text;
        public bool Enabled, Ticked;
    }

    // Every visible window of a process that has no parent window.
    public static Control[] Windows(int process)
    {
        var windows = new List<Control>();
        EnumWindows((window, unused) =>
        {
            int owner;
            GetWindowThreadProcessId(window, out owner);
            if (owner == process && IsWindowVisible(window)) windows.Add(Describe(window));
            return true;
        }, IntPtr.Zero);
        return windows.ToArray();
    }

    // The visible controls in a window.
    public static Control[] Controls(IntPtr parent)
    {
        var controls = new List<Control>();
        EnumChildWindows(parent, (window, unused) =>
        {
            if (IsWindowVisible(window)) controls.Add(Describe(window));
            return true;
        }, IntPtr.Zero);
        return controls.ToArray();
    }

    static Control Describe(IntPtr window)
    {
        const uint GetText = 0x000D, GetCheck = 0x00F0, AbortIfHung = 2;
        var name = new StringBuilder(256);
        GetClassName(window, name, name.Capacity);
        var text = new StringBuilder(4096);
        IntPtr result;
        SendMessageTimeout(window, GetText, (IntPtr)text.Capacity, text, AbortIfHung, 2000, out result);
        var control = new Control
        {
            Handle = window,
            Id = GetDlgCtrlID(window),
            Class = name.ToString(),
            Text = text.ToString(),
            Enabled = IsWindowEnabled(window),
        };
        if (control.Class == "Button")
        {
            SendMessageTimeout(window, GetCheck, IntPtr.Zero, IntPtr.Zero, AbortIfHung, 2000, out result);
            control.Ticked = result == (IntPtr)1;
        }
        return control;
    }

    // What a dialog gets when the user presses one of its buttons. Unlike a click, this works
    // when the dialog isn't in front.
    public static void Press(IntPtr dialog, Control button) { PostMessage(dialog, 0x0111, (IntPtr)button.Id, button.Handle); }

    public static void Tick(IntPtr box, bool ticked)
    {
        IntPtr result;
        SendMessageTimeout(box, 0x00F1, ticked ? (IntPtr)1 : IntPtr.Zero, IntPtr.Zero, 2, 2000, out result);
    }

    public static void Close(IntPtr window) { PostMessage(window, 0x0010, IntPtr.Zero, IntPtr.Zero); }

    // The secret of a generic credential, or null if there is none.
    public static string Secret(string target)
    {
        IntPtr found;
        if (!CredRead(target, 1, 0, out found))
        {
            int error = Marshal.GetLastWin32Error();
            if (error == 1168) return null;
            throw new System.ComponentModel.Win32Exception(error);
        }
        try
        {
            var stored = (Stored)Marshal.PtrToStructure(found, typeof(Stored));
            var bytes = new byte[stored.Size];
            Marshal.Copy(stored.Blob, bytes, 0, stored.Size);
            return Convert.ToBase64String(bytes);
        }
        finally { CredFree(found); }
    }

    public static void Forget(string target) { CredDelete(target, 1, 0); }
}
'@

# ---- What is on the computer ----

function Assert([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}

function Wait-For([string]$What, [scriptblock]$Condition, [int]$Seconds = 60) {
    $until = [DateTime]::UtcNow.AddSeconds($Seconds)
    while ([DateTime]::UtcNow -lt $until) {
        $found = & $Condition
        if ($found) { return $found }
        Start-Sleep -Milliseconds 200
    }
    throw "Timed out waiting for $What."
}

function Get-InstalledVersion {
    $key = Get-ItemProperty -LiteralPath "HKCU:\$UninstallKey" -ErrorAction SilentlyContinue
    if ($key) { $key.DisplayVersion }
}

function Get-Version([string]$File) {
    (Get-Item -LiteralPath $File).VersionInfo.ProductVersion
}

# Only for comparing. The secret itself is never shown.
function Get-Kept {
    $key = [Native]::Secret($Credential)
    Assert ($null -ne $key) 'The master key is gone.'
    Assert (Test-Path -LiteralPath $Database) 'The database is gone.'
    Assert (Test-Path -LiteralPath $Backup) 'The backup is gone.'
    [pscustomobject]@{
        Key = $key
        Made = (Get-Item -LiteralPath $Database).CreationTimeUtc
        Database = (Get-FileHash -LiteralPath $Database).Hash
    }
}

function Assert-Kept($Before) {
    $now = Get-Kept
    Assert ($now.Key -ceq $Before.Key) 'The master key has changed.'
    Assert ($now.Made -eq $Before.Made) 'The database was replaced.'
    Assert ($now.Database -eq $Before.Database) 'The database has changed.'
}

function Assert-Unsigned([string]$File) {
    $status = (Get-AuthenticodeSignature -LiteralPath $File).Status
    Assert ($status -eq 'NotSigned') "The signature of $File is $status."
}

# The number after the "PE" mark names the processor. This one is x64.
function Test-Is64Bit([string]$File) {
    $bytes = [IO.File]::ReadAllBytes($File)
    $mark = [BitConverter]::ToInt32($bytes, 0x3C)
    [BitConverter]::ToUInt16($bytes, $mark + 4) -eq 0x8664
}

function Assert-NotInstalled {
    # As in Assert-Deleted, Windows can finish removing these a moment after the
    # uninstaller exits, above all when it first has to close a running app.
    try { $null = Wait-For 'RepoVault to leave the installed apps' { -not (Get-InstalledVersion) } 15 }
    catch { throw 'RepoVault is still in the list of installed apps.' }
    try { $null = Wait-For "$Program to go" { -not (Test-Path -LiteralPath $Program) } 15 }
    catch { throw "$Program is still there." }
    foreach ($shortcut in $Shortcuts) {
        Assert (-not (Test-Path -LiteralPath $shortcut)) "$shortcut is still there."
    }
}

function Assert-Deleted {
    # Windows can finish deleting a folder a moment after the uninstaller exits, for
    # example while a virus scanner still has one of its files open.
    try { $null = Wait-For "$Data to go" { -not (Test-Path -LiteralPath $Data) } 15 }
    catch { throw "$Data is still there." }
    Assert ($null -eq [Native]::Secret($Credential)) 'The master key is still there.'
}

# ---- What the user does ----

# Starts a program. Its family is that process, and later everything that it starts.
function Start-Family([string]$File, [string[]]$Arguments = @()) {
    # Start-Process doesn't take an empty list.
    $given = @{}
    if ($Arguments) { $given.ArgumentList = $Arguments }
    $process = Start-Process -FilePath $File -PassThru @given
    $null = $process.Handle # Without this, there is no exit code.
    $ids = New-Object 'Collections.Generic.HashSet[int]'
    $null = $ids.Add($process.Id)
    @{ Name = "$File $Arguments"; Process = $process; Ids = $ids; Since = [DateTime]::Now.AddSeconds(-10) }
}

# The processes of a family that still run.
function Get-Running($Family) {
    # An older process can name one of these ids as its parent, because Windows reuses them.
    $running = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate |
            Where-Object CreationDate -ge $Family.Since)
    do {
        $size = $Family.Ids.Count
        foreach ($process in $running) {
            if ($Family.Ids.Contains($process.ParentProcessId)) {
                $null = $Family.Ids.Add($process.ProcessId)
            }
        }
    } while ($Family.Ids.Count -gt $size)
    $running | Where-Object { $Family.Ids.Contains($_.ProcessId) } | ForEach-Object { $_.ProcessId }
}

# Waits for the whole family, and returns the exit code of the program. The uninstaller goes
# on in a copy of itself, and `Start-Process -Wait` can miss that.
function Wait-Family($Family) {
    $null = Wait-For $Family.Name { -not (Get-Running $Family) } 180
    $Family.Process.ExitCode
}

function Start-Silently([string]$File, [string[]]$Arguments) {
    Wait-Family (Start-Family $File $Arguments)
}

function Install-Silently([string]$File, [string[]]$Arguments = @()) {
    $code = Start-Silently $File (@('/S') + $Arguments)
    Assert ($code -eq 0) "$File ended with code $code."
    Assert ((Get-InstalledVersion) -eq (Get-Version $File)) "$File didn't install its version."
}

# Lets the installed app make its data and its master key, and adds a backup. Installs the
# app first if it isn't there.
function Initialize-Data {
    if (-not (Get-InstalledVersion)) { Install-Silently $Installer }
    Close-App (Open-App)
    $null = New-Item -ItemType File -Force -Path $Backup -Value 'a backup'
    $null = Get-Kept
}

# Runs scripts/release/release-data.mjs on the database, while the app is closed.
function Invoke-ReleaseData([string]$Command) {
    & node $ReleaseData $Command $Database
    Assert ($LASTEXITCODE -eq 0) "release-data.mjs $Command failed with code $LASTEXITCODE."
}

# Goes through the windows of an installer or uninstaller, and of what it starts. For each
# page or message, calls $OnPage with the visible controls, and then presses Next or OK.
# Returns the text of each one.
function Use-Wizard([string]$File, [scriptblock]$OnPage = {}) {
    $family = Start-Family $File
    $pages = @()
    $last = ''
    $until = [DateTime]::UtcNow.AddMinutes(2)
    while ($true) {
        if ([DateTime]::UtcNow -gt $until) {
            $names = (Get-Process -Id (Get-Running $family)).ProcessName -join ', '
            throw "$File didn't finish. $names still runs. The last page was: $last"
        }
        Start-Sleep -Milliseconds 300
        $alive = @(Get-Running $family)
        if (-not $alive) { return $pages }

        $window = $alive | ForEach-Object { [Native]::Windows($_) } |
            Where-Object Class -eq '#32770' | Select-Object -First 1
        if (-not $window) { continue }
        $controls = @([Native]::Controls($window.Handle))
        # Next has the number 1. An OK that is the only button of a message has another one.
        $next = $controls | Where-Object {
            $_.Class -eq 'Button' -and $_.Enabled -and ($_.Id -eq 1 -or $_.Text -eq 'OK')
        }
        $text = ($controls | ForEach-Object { $_.Text }) -join "`n"
        if (-not $next -or $text -eq $last) { continue }

        $last = $text
        $pages += $text
        $null = & $OnPage $controls
        [Native]::Press($window.Handle, $next)
    }
}

# Uninstalls as the user does, after setting the box that deletes the data. Returns the text
# next to the box.
function Uninstall-WithWindow([bool]$Delete) {
    $script:box = $null
    $null = Use-Wizard $Uninstaller {
        param($Controls)
        $found = $Controls | Where-Object { $_.Class -eq 'Button' -and $_.Text -match 'delete' }
        if (-not $found) { return }
        $script:box = $found
        [Native]::Tick($found.Handle, $Delete)
    }
    Assert ($null -ne $box) 'The uninstaller has no box for deleting the data.'
    Assert (-not $box.Ticked) 'The box for deleting the data starts ticked.'
    Assert-NotInstalled
    $box.Text
}

# The last page of the installer offers to start the app.
function Skip-Start($Controls) {
    $Controls | Where-Object Text -eq '&Run RepoVault' | ForEach-Object { [Native]::Tick($_.Handle, $false) }
}

# Starts the installed app and waits for its window. An error shows a dialog instead.
function Open-App {
    $process = Start-Process -FilePath $App -PassThru
    $null = Wait-For 'the window of the app' {
        Assert (-not $process.HasExited) 'The app ended.'
        $windows = @([Native]::Windows($process.Id))
        foreach ($dialog in $windows | Where-Object Class -eq '#32770') {
            throw "The app says: $(([Native]::Controls($dialog.Handle) | ForEach-Object { $_.Text }) -join ' ')"
        }
        $windows | Where-Object Text -eq 'RepoVault'
    }
    $process
}

function Close-App($Process) {
    $window = [Native]::Windows($Process.Id) | Where-Object Text -eq 'RepoVault'
    [Native]::Close($window.Handle)
    Assert ($Process.WaitForExit(30000)) "The app didn't close."
}

# ---- The check ----

function Step([string]$What, [scriptblock]$Check) {
    Write-Host "- $What"
    & $Check
}

# The check only starts when there was none of this, so all of it is ours.
function Remove-Everything {
    Get-Process | Where-Object { $_.Path -and $_.Path -in $App, $Installer, $OlderInstaller } |
        Stop-Process -Force
    if (Test-Path -LiteralPath $Uninstaller) {
        Start-Process -FilePath $Uninstaller -ArgumentList '/S'
        $null = Wait-For 'the last uninstall' { -not (Test-Path -LiteralPath $Uninstaller) }
    }
    [Native]::Forget($Credential)
    # A check that was stopped part way can leave the program folder without its uninstaller.
    if (Test-Path -LiteralPath $Program) {
        $null = Wait-For "$Program to be deleted" {
            Remove-Item -LiteralPath $Program -Recurse -Force -ErrorAction SilentlyContinue
            -not (Test-Path -LiteralPath $Program)
        }
    }
    foreach ($shortcut in $Shortcuts) {
        Remove-Item -LiteralPath $shortcut -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path -LiteralPath $Data) {
        # What WebView2 started can hold files for a moment.
        $null = Wait-For "$Data to be deleted" {
            Remove-Item -LiteralPath $Data -Recurse -Force -ErrorAction SilentlyContinue
            -not (Test-Path -LiteralPath $Data)
        }
    }
    # The second one only if nothing else is in it.
    foreach ($key in $FolderKey, $PublisherKey) {
        if ((Test-Path -LiteralPath $key) -and -not (Get-ChildItem -LiteralPath $key)) {
            Remove-Item -LiteralPath $key
        }
    }
}

if ($RemoveLeftovers) {
    Remove-Everything
    return
}

Assert (Test-Path -LiteralPath $SevenZip) "This check needs 7-Zip, in $SevenZip."
Assert ([bool](Get-Command node -ErrorAction SilentlyContinue)) 'This check needs Node.'
$found = @(
    if (Get-InstalledVersion) { 'RepoVault is installed' }
    if (Test-Path -LiteralPath $Program) { "$Program exists" }
    # Starting the app's tests can leave an empty folder.
    if (Get-ChildItem -LiteralPath $Data -Force -ErrorAction SilentlyContinue) { "$Data has files" }
    if ($null -ne [Native]::Secret($Credential)) { "Windows Credential Manager has $Credential" }
    if (Test-Path -LiteralPath $FolderKey) { "$FolderKey exists" }
)
if ($found) {
    throw "This check deletes RepoVault and its data, so it only runs where there is none: $($found -join ', ')."
}

try {
    Step 'The installers need no admin rights, have no Windows signature and bring WebView2' {
        foreach ($file in @($Installer, $OlderInstaller)) {
            Assert-Unsigned $file
            # In its manifest. With another level, Windows shows an admin prompt.
            $manifest = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($file))
            Assert ($manifest -match 'requestedExecutionLevel level="asInvoker"') "$file asks for admin rights."
            $contents = & $SevenZip l -ba $file
            Assert ($LASTEXITCODE -eq 0) "7-Zip can't read $file."
            Assert ([bool]($contents -match 'MicrosoftEdgeWebview2Setup\.exe')) "$file doesn't have WebView2's installer."
        }
    }

    Step 'A first install is for this user, and the app opens' {
        Install-Silently $OlderInstaller
        foreach ($file in @('LICENSE', 'ui\index.html', 'ui\third-party-notices.txt')) {
            Assert (Test-Path -LiteralPath (Join-Path $Program $file)) "The installer doesn't have $file."
        }
        $licence = Get-Content -LiteralPath (Join-Path $Program 'LICENSE') -Raw
        Assert ($licence -match '^MIT License') "LICENSE isn't RepoVault's licence."
        Assert (Test-Is64Bit $App) 'The app is not a 64-bit program.'

        Assert-Unsigned $App
        Assert-Unsigned $Uninstaller

        Initialize-Data
        Invoke-ReleaseData 'seed'
    }

    Step 'An update keeps the data and the master key, and migrates the database' {
        $before = Get-Kept
        Install-Silently $Installer @('/UPDATE')
        Assert-Kept $before
        Close-App (Open-App)
        Assert ((Get-Kept).Key -ceq $before.Key) 'The app replaced the master key.'
        Invoke-ReleaseData 'check'
    }

    Step 'An older version is refused' {
        $before = Get-Kept
        foreach ($arguments in @('/S'), @('/S', '/UPDATE')) {
            $code = Start-Silently $OlderInstaller $arguments
            Assert ($code -ne 0) "The older installer ended well with $arguments."
            Assert ((Get-InstalledVersion) -eq (Get-Version $Installer)) 'The older version was installed.'
        }
        # In its window, it only says so. It doesn't offer to uninstall the newer version first.
        $pages = @(Use-Wizard $OlderInstaller ${function:Skip-Start})
        Assert ((Get-InstalledVersion) -eq (Get-Version $Installer)) 'The older version was installed.'
        Assert ($pages.Count -eq 1 -and $pages[0] -match 'newer version') "The older installer shows: $pages"
        Assert-Kept $before
        Close-App (Open-App)
    }

    Step 'An uninstall keeps both, and a new install goes on with them' {
        $before = Get-Kept
        $null = Uninstall-WithWindow $false
        Assert-Kept $before
        Install-Silently $Installer
        Assert-Kept $before
        Close-App (Open-App)
        $now = Get-Kept
        Assert ($now.Key -ceq $before.Key) 'The app replaced the master key.'
        Assert ($now.Made -eq $before.Made) 'The app replaced the database.'
        Invoke-ReleaseData 'check'
    }

    Step 'With the box ticked, an uninstall deletes both' {
        $text = Uninstall-WithWindow $true
        Assert-Deleted
        foreach ($word in 'data', 'backups', 'saved sign-ins', "can't be undone") {
            Assert ($text -match $word) "The box doesn't mention '$word'. It says: $text"
        }
    }

    Step 'An update never deletes them, even when it is told to' {
        Initialize-Data
        $before = Get-Kept
        $null = Start-Silently $Uninstaller @('/S', '/UPDATE', '/DELETEAPPDATA')
        Assert (-not (Get-InstalledVersion)) 'The uninstaller did nothing.'
        Assert-Kept $before
    }

    Step 'An update through the windows keeps both, and never offers to delete them' {
        Install-Silently $OlderInstaller
        $before = Get-Kept
        $pages = Use-Wizard $Installer {
            param($Controls)
            Skip-Start $Controls
            # The worst a user could do. The box is in the older version's uninstaller.
            $Controls | Where-Object Text -match 'delete' | ForEach-Object { [Native]::Tick($_.Handle, $true) }
        }
        Assert (-not ($pages -match 'delete')) 'The update offers to delete the data.'
        Assert ((Get-InstalledVersion) -eq (Get-Version $Installer)) 'The update was not installed.'
        Assert-Kept $before
    }

    Step 'An update and an uninstall work while the app is open' {
        $null = Uninstall-WithWindow $false
        Install-Silently $OlderInstaller
        Initialize-Data
        $key = (Get-Kept).Key
        $null = Open-App
        Install-Silently $Installer @('/UPDATE')
        Assert ((Get-Kept).Key -ceq $key) 'The master key has changed.'

        $null = Open-App
        $null = Start-Silently $Uninstaller @('/S', '/DELETEAPPDATA')
        Assert-NotInstalled
        Assert-Deleted
    }

    Step 'Data that another program holds for a moment is deleted too' {
        Initialize-Data
        $file = [IO.File]::Open($Backup, 'Open', 'Read', 'None')
        try {
            $family = Start-Family $Uninstaller @('/S', '/DELETEAPPDATA')
            $null = Wait-For 'the database to be deleted' { -not (Test-Path -LiteralPath $Database) }
            Start-Sleep -Seconds 2
        }
        finally { $file.Close() }
        $null = Wait-Family $family
        Assert-NotInstalled
        Assert-Deleted
    }

    Step 'A folder set by REPOVAULT_DATA_DIR is never deleted' {
        # The folder that the uninstaller deletes holds a link to the first, and the second
        # itself. The third is that folder, written in another way.
        $elsewhere = Join-Path ([IO.Path]::GetTempPath()) "repovault-check-$PID"
        $folders = @($elsewhere, (Join-Path $Data 'mine'), "$($Data.ToUpperInvariant())\.\")
        try {
            foreach ($folder in $folders) {
                Initialize-Data
                if ($folder -eq $elsewhere) {
                    $null = New-Item -ItemType Directory -Path $elsewhere
                    $null = New-Item -ItemType Junction -Path (Join-Path $Data 'link') -Value $elsewhere
                }
                $env:REPOVAULT_DATA_DIR = $folder
                Close-App (Open-App)
                Assert (Test-Path -LiteralPath (Join-Path $folder 'dev.db')) "The app didn't use $folder."
                $null = Uninstall-WithWindow $true
                Assert (Test-Path -LiteralPath (Join-Path $folder 'dev.db')) "$folder was deleted."
                Assert ($null -eq [Native]::Secret($Credential)) 'The master key is still there.'
                if ($folder -eq $elsewhere) { Assert-Deleted }
                Remove-Item Env:REPOVAULT_DATA_DIR
            }
        }
        finally {
            Remove-Item Env:REPOVAULT_DATA_DIR -ErrorAction SilentlyContinue
            if (Test-Path -LiteralPath $elsewhere) {
                Start-Sleep -Seconds 2
                Remove-Item -LiteralPath $elsewhere -Recurse -Force
            }
        }
    }

    Write-Host 'Everything passed.'
}
finally {
    Remove-Everything
}
