# Infra

## Start the platform

```bash
docker compose -f infra/docker-compose.yml up --build
```

Ports:

- Backend: http://localhost:8080
- Map-service: http://localhost:8090
- Admin: http://localhost:3201
- Client app: http://localhost:3202
- Driver app: http://localhost:3203
- OSRM-compatible route service: http://localhost:5000

## Download Turkmenistan map

```powershell
.\infra\scripts\download-turkmenistan-map.ps1
```

The script downloads `turkmenistan-latest.osm.pbf` from Geofabrik into `infra/osrm/data`.

## Prepare real OSRM data

```powershell
.\infra\scripts\prepare-osrm-data.ps1
```

The runnable MVP uses a lightweight OSRM-compatible service so the apps start immediately. Use this script when you want real OSRM preprocessing.
