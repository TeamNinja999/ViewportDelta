param(
  [Parameter(Mandatory)][string]$Wix,
  [Parameter(Mandatory)][string]$NodeLicense
)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$Wix = (Resolve-Path $Wix).Path
$NodeLicense = (Resolve-Path $NodeLicense).Path
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$node = (Get-Command node.exe).Source
if ((node -p "process.arch") -ne 'x64') {throw 'Use x64 Node.js'}
if ((Get-AuthenticodeSignature $node).Status -ne 'Valid') {throw 'Use an official signed Node executable'}
$root = Join-Path $PWD 'build'
$app = Join-Path $root 'ViewportDelta'
if (Test-Path $app) {throw 'Use a fresh build folder.'}
New-Item -ItemType Directory -Path "$app\node_modules" | Out-Null
Copy-Item -LiteralPath $node,'package.json','desktop/Start here.txt' -Destination $app
Copy-Item -LiteralPath $NodeLicense -Destination "$app\node-LICENSE.txt"
Copy-Item -LiteralPath 'src','examples' -Destination $app -Recurse
foreach($name in 'playwright','playwright-core','pixelmatch','pngjs') {
  Copy-Item -LiteralPath "node_modules/$name" -Destination "$app\node_modules" -Recurse
}
$lp="$app\node_modules\layoutproof"
New-Item -ItemType Directory -Path $lp | Out-Null
Copy-Item -LiteralPath 'node_modules/layoutproof/package.json','node_modules/layoutproof/LICENSE','node_modules/layoutproof/dist' -Destination $lp -Recurse
Add-Type -AssemblyName System.Drawing
$bitmap=[Drawing.Bitmap]::new(256,256)
$g=[Drawing.Graphics]::FromImage($bitmap)
$g.SmoothingMode='AntiAlias'
$bg=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#322B50'))
$g.FillRectangle($bg,44,4,168,248)
$g.FillRectangle($bg,4,44,248,168)
foreach($x in 4,172){foreach($y in 4,172){$g.FillEllipse($bg,$x,$y,80,80)}}
$pen=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#C0A5FF'),28)
$pen.LineJoin='Round'
$g.DrawLines($pen,[Drawing.Point[]]@([Drawing.Point]::new(41,65),[Drawing.Point]::new(96,190),[Drawing.Point]::new(151,65)))
$pen.Color=[Drawing.ColorTranslator]::FromHtml('#57E4C7')
$g.DrawLines($pen,[Drawing.Point[]]@([Drawing.Point]::new(141,188),[Drawing.Point]::new(218,188),[Drawing.Point]::new(180,102)))
$pen.Dispose()
$bg.Dispose()
$g.Dispose()
$stream=[IO.MemoryStream]::new()
$bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
$writer=[IO.BinaryWriter]::new([IO.File]::Create("$root\ViewportDelta.ico"))
$writer.Write([byte[]](0,0,1,0,1,0,0,0,0,0,1,0,32,0))
$writer.Write([int]$stream.Length)
$writer.Write([int]22)
$writer.Write($stream.ToArray())
$writer.Dispose()
$stream.Dispose()
$bitmap.Dispose()

$framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$refs = @('WindowsBase','PresentationCore','PresentationFramework') | ForEach-Object { "/r:$framework\WPF\$_.dll" }
[IO.File]::WriteAllText("$root\Version.cs",('[assembly:System.Reflection.AssemblyVersion("'+$version+'.0")]'))
& "$framework\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /r:System.Xaml.dll @refs "/out:$app\ViewportDelta.exe" "/win32icon:$root\ViewportDelta.ico" "/resource:desktop\Window.xaml,Window.xaml" desktop\App.cs build\Version.cs
if ($LASTEXITCODE) {throw 'Desktop build failed'}
node desktop/files.mjs
if ($LASTEXITCODE) {throw 'Could not enumerate files'}
Push-Location $root
try {
  & "$Wix\candle.exe" -nologo -arch x64 "-dVersion=$version" ../desktop/Setup.wxs Files.wxs
  if ($LASTEXITCODE) {throw 'WiX compilation failed'}
  & "$Wix\light.exe" -nologo -ext "$Wix\WixUIExtension.dll" -sval -out ViewportDelta-$version-Windows-x64.msi Setup.wixobj Files.wixobj
  if ($LASTEXITCODE) {throw 'MSI packaging failed'}
  Compress-Archive -LiteralPath $app -DestinationPath ViewportDelta-$version-Portable-x64.zip
  Get-FileHash ViewportDelta-$version-Windows-x64.msi,ViewportDelta-$version-Portable-x64.zip | ForEach-Object { $_.Hash.ToLower() + '  ' + (Split-Path $_.Path -Leaf) } | Set-Content SHA256SUMS.txt -Encoding ascii
} finally { Pop-Location }
