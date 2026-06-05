# Integration Notes

The MVP is split into independent projects:

- `backend`: REST API and binary realtime WebSocket.
- `map-service`: tile manifest, delta API and raster tile delivery.
- `client-app`: mobile-first customer PWA.
- `driver-app`: mobile-first driver PWA.
- `admin`: desktop operations panel.

## Realtime Frame

The shared schema is `shared/proto/ws.proto`. The runnable MVP uses a compact binary frame where the first byte is `MessageType` and the remaining bytes are a UTF-8 payload matching the proto message shape. This gives all apps a binary WebSocket contract and keeps generation tooling optional for the first runnable phase.

## Map Cache Contract

Frontends read:

1. `GET /api/map/version`
2. `GET /api/map/manifest?region=turkmenistan`
3. `GET /api/map/delta?from=<cached>&to=<current>`

Changed tile checksums are stored in IndexedDB/local cache by the apps.
