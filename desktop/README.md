# Windows x64 build

The WPF launcher runs the packaged CLI in a background process. Each comparison saves a local HTML report, including when it finds a regression. The Windows packages contain the same launcher, examples, Node runtime and npm dependencies. Chrome or Edge must be available for the default profile. Additional browsers live in the user's Playwright cache.

## Build

Use PowerShell 7 on Windows x64 with .NET Framework 4.8, official signed x64 Node.js, npm and WiX Toolset 3.14.1 binaries. Provide the complete Node.js license matching the packaged runtime. The 0.4.0 preview used Node.js 24.18.0. Run in a clean checkout with no existing build folder.

```powershell
npm ci
./desktop/build.ps1 -Wix C:\tools\wix314 -NodeLicense C:\tools\node-LICENSE.txt
Get-FileHash build/*.msi,build/*.zip
```

The MSI installs per user under the local Programs folder and adds a Start menu shortcut. The ZIP runs from its extracted folder. Both use the same data directory. Keep the installation folder separate from saved reports. Both builds are unsigned and Windows may show a publisher warning.

## Check the packages

Extract the ZIP into a fresh directory. Windows Installer administrative extraction allows you to inspect the MSI payload without installing the app. From the repository root, run this once per clean build.

```powershell
$root = (Resolve-Path build).Path
$msi = (Get-Item build/*.msi).FullName
$process = Start-Process msiexec.exe -WindowStyle Hidden -ArgumentList "/a `"$msi`" /qn TARGETDIR=`"$root\admin`"" -Wait -PassThru
if ($process.ExitCode) { throw 'MSI extraction failed' }
Expand-Archive -LiteralPath (Get-Item build/*Portable*.zip).FullName -DestinationPath 'build/portable test'
$ErrorActionPreference='Stop'
$framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$refs = @('WindowsBase','PresentationCore','PresentationFramework') | ForEach-Object { "/r:$framework\WPF\$_.dll" }
$original=(Resolve-Path build/ViewportDelta).Path
$files=Get-ChildItem -LiteralPath $original -Recurse -File -Force
foreach($dir in 'build/admin/Programs/ViewportDelta','build/portable test/ViewportDelta'){
 $app=(Resolve-Path $dir).Path
 foreach($file in $files){
   $actual=$file.FullName.Replace($original,$app)
   if((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath $actual).Hash){throw "Mismatch $actual"}
 }
 Write-Output "$dir verified $($files.Count) files"
 & "$framework\csc.exe" /nologo /platform:x64 /codepage:65001 /r:System.Xaml.dll @refs "/r:$app\ViewportDelta.exe" "/out:$app\Smoke.exe" desktop\Smoke.cs
 if($LASTEXITCODE){throw 'Compile failed'}
}
& 'build/admin/Programs/ViewportDelta/Smoke.exe' 'reports/setup-test'
& 'build/portable test/ViewportDelta/Smoke.exe' 'reports/portable-test'
```

The test harness uses the extracted executable's WPF controls offscreen, renders a screenshot, checks the bundled demo and saves and replays a baseline. Each smoke test requires a fresh output folder. A public comparison can also be run with two URLs and a browser choice of `Chrome`, `Fox`, `Web` or `All`.

```powershell
& 'build/portable test/ViewportDelta/Smoke.exe' 'reports/public' 'https://docs.python.org/3.13/library/asyncio.html' 'https://docs.python.org/3.14/library/asyncio.html' All
```

Administrative extraction checks the files. A full install, upgrade and uninstall cycle should also be tested in a disposable Windows account before public release.
