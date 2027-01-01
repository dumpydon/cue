# Run on a disposable GitHub-hosted Windows machine, never on a user's installation.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows') { throw 'Use a Windows Actions runner.' }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$prefix = "cue-$version-windows-x64"
$setup = (Resolve-Path "dist/$prefix-setup.exe").Path
$zip = (Resolve-Path "dist/$prefix.zip").Path
$root = Join-Path $env:RUNNER_TEMP ("CueCheck-" + [guid]::NewGuid().ToString('N'))
$installed = Join-Path $root 'Installed'
$extracted = Join-Path $root 'ZIP'
New-Item -ItemType Directory -Path $root | Out-Null

function Test-CuePackage([string] $Folder) {
    $exe = Join-Path $Folder 'cue.exe'
    $info = (Get-Item $exe).VersionInfo
    if ($info.ProductName -ne 'cue' -or $info.ProductVersion -notlike "$version*") {
        throw "Unexpected product metadata: $($info.ProductName) $($info.ProductVersion)"
    }
    if ((Get-ChildItem "$Folder/resources/app" -Recurse -File -Include 'cue-data.json','meetings.json','.env','*.pfx','*.p12','local-signing.json')) {
        throw 'Unexpected private data in package'
    }
    node scripts/smoke-windows-package.cjs $exe
    if ($LASTEXITCODE -ne 0) { throw 'The packaged Windows app failed validation.' }
}

& 7z x -y "-o$extracted" $zip | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'ZIP extraction failed.' }
Test-CuePackage $extracted
# NSIS requires /D as its last argument, without quotation marks.
$process = Start-Process -FilePath $setup -ArgumentList "/S /currentuser /D=$installed" -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Installer failed: $($process.ExitCode)" }
Test-CuePackage $installed
if ((Get-FileHash "$installed/cue.exe").Hash -ne (Get-FileHash "$extracted/cue.exe").Hash) {
    throw 'Installer and ZIP contain different executables.'
}
$uninstall = Get-ChildItem $installed -Filter 'Uninstall*.exe' -File
if ($uninstall.Count -ne 1) { throw 'Missing uninstaller.' }
$process = Start-Process -FilePath $uninstall.FullName -ArgumentList '/S /currentuser' -PassThru -Wait
if ($process.ExitCode -ne 0 -or (Test-Path "$installed/cue.exe")) { throw 'Uninstall failed.' }
Write-Host 'PASS: x64 ZIP, per-user installer, matching executables and uninstaller.'
Get-AuthenticodeSignature -FilePath $setup | Select-Object Status, StatusMessage
$checksums = $setup, $zip | ForEach-Object {
    $hash = (Get-FileHash -Algorithm SHA256 -Path $_).Hash.ToLowerInvariant()
    "$hash  $(Split-Path -Leaf $_)"
}
[IO.File]::WriteAllText((Join-Path $PWD 'dist/SHA256SUMS.txt'), ($checksums -join "`n") + "`n")
