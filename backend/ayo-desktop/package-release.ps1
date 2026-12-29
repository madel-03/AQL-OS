# Run after build.cmd and build-local.cmd. Pass -Release to use a staged build.
param([string] $Release = '', [string] $OutputDirectory = 'dist\installer')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$installer = New-Item -Force -ItemType Directory -Path $OutputDirectory
$package = Join-Path $installer.FullName 'Locken.zip'
$output = Join-Path $installer.FullName 'Locken-Setup.exe'
$parts = @{
    'tray/Locken-Desktop' = if ($Release) { Join-Path $Release 'tray\Locken-Desktop' } else { 'dist\product-links\Locken-Desktop' }
    'local/Locken' = if ($Release) { Join-Path $Release 'local\Locken' } else { 'dist\Locken' }
}
$stream = [IO.File]::Create($package)
try {
    $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
    foreach ($name in $parts.Keys) {
        $src = (Resolve-Path $parts[$name]).Path
        foreach ($file in (Get-ChildItem $src -File -Recurse -Force)) {
            if ($file.Name -match '^\.env|\.sqlite$|\.key$|\.db$') { throw "Unexpected private file $file" }
            $target = $name + $file.FullName.Substring($src.Length).Replace('\','/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $target, [IO.Compression.CompressionLevel]::Fastest)
        }
    }
} finally {
    if ($zip) { $zip.Dispose() }
    $stream.Dispose()
}
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize+ /target:winexe /win32icon:assets/locken.ico "/out:$output" "/resource:$package,Locken.zip" /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /reference:Microsoft.CSharp.dll Setup.cs
if ($LASTEXITCODE) { throw 'Packaging failed' }
Get-Item $output | Select-Object FullName,Length
