$ErrorActionPreference = "Stop"
$targetDir = Join-Path (Split-Path -Parent $PSScriptRoot) "osrm\data"
New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
$target = Join-Path $targetDir "turkmenistan-latest.osm.pbf"
$url = "https://download.geofabrik.de/asia/turkmenistan-latest.osm.pbf"
Write-Host "Downloading $url"
Invoke-WebRequest -Uri $url -OutFile $target
Write-Host "Saved to $target"
