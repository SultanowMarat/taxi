# Backend

Go REST API and realtime WebSocket server for the taxi MVP.

## Local via Docker

```bash
docker compose -f ../infra/docker-compose.yml up --build backend
```

## Test accounts

- Client: `+99361000001`, OTP `1234`
- Driver 1: `+99361000002`, OTP `1234`
- Driver 2: `+99361000003`, OTP `1234`
- Admin: `admin@taxi.tm` / `admin123`

## WebSocket binary frame

The MVP uses compact binary frames sourced from `../shared/proto/ws.proto`:

```text
byte 0: message type
byte 1..n: UTF-8 JSON payload matching the shared schema
```

This keeps the browser demo small while preserving a binary realtime contract.
