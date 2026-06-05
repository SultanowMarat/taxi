# Taxi TM MVP

Рабочий MVP платформы такси для Туркменистана по русскому Markdown-ТЗ.

## Проекты

- `backend` - Go REST API, binary WebSocket, Redis GEO path, seed data, async JSONL logs.
- `map-service` - отдельный сервис карт, manifest, delta update, PNG tiles.
- `client-app` - React PWA клиента, mobile-first 390px.
- `driver-app` - React PWA водителя, binary location updates.
- `admin` - React desktop admin panel.
- `shared` - proto/openapi/docs.
- `infra` - Docker Compose, scripts, map data.

## Запуск

```powershell
docker compose -f infra/docker-compose.yml up --build
```

После запуска:

- Admin: http://localhost:3201, `admin@taxi.tm` / `admin123`
- Client: http://localhost:3202, `+99361000001` / `1234`
- Driver: http://localhost:3203, `+99361000002` / `1234`
- Backend health: http://localhost:8080/health
- Map-service health: http://localhost:8090/health

## Карта Туркменистана

```powershell
.\infra\scripts\download-turkmenistan-map.ps1
```

Источник: Geofabrik `https://download.geofabrik.de/asia/turkmenistan-latest.osm.pbf`.

## E2E сценарий

1. Войти в driver-app и включить online.
2. Войти в client-app и нажать `Заказать такси`.
3. В driver-app принять входящий заказ.
4. В client-app появится водитель и будет плавно двигаться marker.
5. В driver-app нажать `Arrived`, `Start`, `Complete`.
6. В admin заказ появится в таблице и статистике.
