# Map Service

Separate map microservice for Turkmenistan tiles, version manifests and delta updates.

## Endpoints

- `GET /health`
- `GET /api/map/version`
- `GET /api/map/manifest?region=turkmenistan`
- `GET /api/map/delta?from=v1&to=v1`
- `GET /tiles/{z}/{x}/{y}.png`
- `GET /api/map/download-info`

The generated MVP tiles are deterministic PNG placeholders so the apps can run immediately. The downloaded OSM PBF is stored under `../infra/osrm/data/turkmenistan-latest.osm.pbf`.
