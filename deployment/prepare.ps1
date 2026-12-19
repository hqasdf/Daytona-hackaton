# Build a fresh Vercel upload directory from the repository without local credentials or databases.
param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
if (Test-Path -LiteralPath $Destination) { throw 'Choose a new, empty output path.' }
$stage = (New-Item -ItemType Directory -Path $Destination).FullName
foreach ($file in 'src','public','package.json','package-lock.json','tsconfig.json','next.config.ts','postcss.config.mjs','eslint.config.mjs') {
    Copy-Item -LiteralPath (Join-Path $root "frontend/$file") -Destination $stage -Recurse
}
foreach ($file in 'deployment/api/build.py','deployment/vercel.json','backend/pyproject.toml','backend/uv.lock') {
    $out = $stage
    if ($file -eq 'deployment/api/build.py') { $out = (New-Item -ItemType Directory -Path "$stage/api").FullName }
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination $out
}
'3.13' | Set-Content "$stage/.python-version"
Get-ChildItem (Join-Path $root 'backend/app') -Recurse -File -Filter '*.py' | ForEach-Object {
    $path = Join-Path $stage ([IO.Path]::GetRelativePath($root,$_.FullName))
    New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
    Copy-Item -LiteralPath $_.FullName -Destination $path
}
if (Get-ChildItem $stage -Recurse -Force -File -Include '.env*','*.sqlite*','*.pem') {throw 'Unexpected private file'}
Write-Output $stage
