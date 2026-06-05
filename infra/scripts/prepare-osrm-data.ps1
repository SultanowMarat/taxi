$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root "osrm\data"
$pbf = Join-Path $data "turkmenistan-latest.osm.pbf"
if (!(Test-Path $pbf)) {
  & (Join-Path $PSScriptRoot "download-turkmenistan-map.ps1")
}
docker run --rm -v "${data}:/data" osrm/osrm-backend osrm-extract -p /opt/car.lua /data/turkmenistan-latest.osm.pbf
docker run --rm -v "${data}:/data" osrm/osrm-backend osrm-partition /data/turkmenistan-latest.osrm
docker run --rm -v "${data}:/data" osrm/osrm-backend osrm-customize /data/turkmenistan-latest.osrm
Write-Host "Prepared OSRM data in $data"
