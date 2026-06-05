# ИТОГОВЫЙ ПРОМТ ДЛЯ AI-КОМАНДЫ: MVP Taxi Platform для Туркменистана

> Версия 4.0  
> Формат: мульти-проектная архитектура с отдельными папками, отдельными суб-агентами и senior review-gate.  
> Цель: получить рабочий MVP такси-приложения уровня Uber/Яндекс.Такси, адаптированный под Туркменистан, с экономией трафика, realtime на WebSocket + Protobuf, Redis GEO, локальной маршрутизацией OSRM, отдельным map-service, плавной работой карты, автотестами, асинхронным файловым логированием и возможностью независимо дорабатывать backend, client-app, driver-app и admin.

---

## 0. ГЛАВНАЯ ЦЕЛЬ

Нужно реализовать MVP платформы заказа такси для Туркменистана.

Система должна состоять из нескольких независимых проектов внутри одного репозитория. Каждый проект должен находиться в отдельной папке и иметь собственные зависимости, README, env-пример, структуру и возможность отдельного запуска/доработки.

Главные приложения:

1. `backend` — Go API, WebSocket, Redis, PostgreSQL, OSRM-интеграция.
2. `client-app` — React PWA для клиента, mobile-first 390px.
3. `driver-app` — React PWA для водителя, mobile-first 390px.
4. `admin` — React web admin panel, desktop.
5. `map-service` — отдельный микросервис карт: тайлы, версии, delta update, ночная синхронизация, кэширование.
6. `shared` — общие protobuf-схемы, OpenAPI, shared-типы, документация интеграций.
7. `infra` — docker-compose, OSRM, PostgreSQL, Redis, scripts.

Каждое приложение должно разрабатываться отдельным суб-агентом. Над всеми суб-агентами стоит `senior-reviewer-agent`, который проверяет результат, возвращает задачи на доработку и не разрешает merge, пока проект не соответствует требованиям.

---

## 1. МОДЕЛЬ AI-КОМАНДЫ

### 1.1 Главный агент: `orchestrator-agent`

Роль: технический координатор проекта.

Обязанности:

- разбивает работу на задачи между суб-агентами;
- следит за тем, чтобы проекты не мешали друг другу;
- контролирует контракты между backend, client-app, driver-app и admin;
- следит, чтобы все изменения были совместимы с OpenAPI и Protobuf;
- принимает финальный результат только после проверки senior-reviewer-agent;
- не допускает хаотичной реализации без плана.

Правило:

```text
orchestrator-agent не пишет весь код сам. Он координирует суб-агентов, принимает решения по архитектуре и следит за Definition of Done.
```

---

### 1.2 Суб-агент: `backend-agent`

Роль: senior Go backend developer.

Отвечает только за папку:

```text
/backend
/shared/proto
/shared/openapi
/infra/docker-compose.yml в части backend-зависимостей
```

Стек:

- Go 1.22+
- PostgreSQL 16
- Redis 7
- gorilla/websocket
- Protocol Buffers
- JWT
- OSRM HTTP API
- goose или golang-migrate для миграций
- sqlc или pgx
- zap или zerolog для логов

Обязанности:

- auth по телефону + OTP;
- JWT access/refresh;
- REST API;
- WebSocket binary protocol;
- Protobuf encode/decode;
- Redis GEO для координат водителей;
- серверный расчёт скорости;
- OSRM route/table integration;
- поиск ближайших водителей;
- атомарное принятие заказа;
- state machine заказов;
- бонусы и промокоды после базового MVP;
- OpenAPI документация;
- unit/integration tests для критичных сервисов.

backend-agent не должен изменять UI-проекты без явного разрешения orchestrator-agent.

---

### 1.3 Суб-агент: `client-app-agent`

Роль: senior React PWA mobile frontend developer.

Отвечает только за папку:

```text
/client-app
```

Стек:

- React
- TypeScript
- Vite
- Tailwind CSS
- Zustand
- React Query
- Leaflet
- idb для IndexedDB tile cache
- сгенерированные Protobuf TypeScript-типы из `/shared/proto`

Обязанности:

- клиентское приложение;
- авторизация по телефону;
- карта на весь экран;
- выбор маршрута;
- выбор тарифа;
- заказ такси;
- отслеживание водителя realtime;
- итог поездки;
- история поездок;
- профиль;
- bottom sheet UI в стиле Uber;
- экономия трафика;
- бинарный WebSocket обработчик.

client-app-agent не должен менять backend-код. Если нужен новый endpoint или protobuf message — создать запрос к orchestrator-agent.

---

### 1.4 Суб-агент: `driver-app-agent`

Роль: senior React PWA realtime frontend developer.

Отвечает только за папку:

```text
/driver-app
```

Стек:

- React
- TypeScript
- Vite
- Tailwind CSS
- Zustand
- React Query
- Leaflet
- WebSocket binary frames
- Protobuf TypeScript-типы

Обязанности:

- приложение водителя;
- онлайн/оффлайн статус;
- отправка координат через `sendLocation(data: LocationUpdate): void`;
- кодирование LocationUpdate в `Uint8Array` перед отправкой;
- входящий заказ full-screen modal;
- таймер 15 секунд;
- accept/decline;
- движение к клиенту;
- ожидание клиента;
- старт поездки;
- завершение поездки;
- история заработка;
- профиль водителя.

Важное правило:

```text
driver-app не отправляет скорость. Скорость рассчитывает backend по двум последним точкам в Redis.
```

---

### 1.5 Суб-агент: `admin-agent`

Роль: senior React admin panel developer.

Отвечает только за папку:

```text
/admin
```

Стек:

- React
- TypeScript
- Vite
- Tailwind CSS
- Shadcn/UI
- React Query
- Recharts

Обязанности:

- dashboard;
- управление тарифами;
- управление водителями;
- управление заказами;
- промокоды;
- настройки бонусов;
- статистика;
- фильтры;
- таблицы;
- формы создания/редактирования;
- desktop UX.

admin-agent работает только через REST API. WebSocket можно использовать только для realtime статусов водителей после базового MVP.

---

### 1.6 Суб-агент: `map-service-agent`

Роль: senior backend developer по картам, тайлам, офлайн-кэшу и синхронизации карт.

Отвечает только за папку:

```text
/map-service
/shared/openapi/map-service.yaml
/infra/docker-compose.yml в части map-service
```

Стек:

- Go 1.22+ или Node.js только если явно согласовано orchestrator-agent;
- PostgreSQL или файловое хранилище для метаданных тайлов;
- Redis для временных задач/locks;
- HTTP API для выдачи тайлов и манифестов;
- gzip/brotli для JSON-манифестов;
- PNG/WebP/vector tiles в зависимости от выбранной стратегии;
- IndexedDB-compatible cache contract для client-app и driver-app.

Обязанности:

- отдельный микросервис карт;
- отдача тайлов по API;
- хранение версии карты;
- хранение checksum/hash каждого тайла;
- формирование manifest-файла по регионам и zoom-level;
- delta update: клиент скачивает только изменённые тайлы, а не всю карту;
- ночная фоновая синхронизация изменённых тайлов на устройствах клиента и водителя;
- API для проверки обновлений карты;
- API для скачивания списка изменённых тайлов;
- стратегия кэширования карт на устройствах через IndexedDB;
- документация по ограничениям трафика.

Правило:

```text
Работа с картами не должна быть зашита в backend. Backend использует map-service как отдельный сервис. Client-app и driver-app получают тайлы и manifest только через map-service.
```

---

### 1.7 Суб-агент: `infra-agent`

Роль: DevOps / infrastructure engineer.

Отвечает за:

```text
/infra
/docker-compose.yml
/.env.example
/scripts
```

Обязанности:

- docker-compose;
- PostgreSQL;
- Redis;
- backend;
- admin;
- client-app;
- driver-app;
- OSRM service;
- локальные команды запуска;
- healthchecks;
- volumes;
- README по запуску;
- подготовка OSRM data volume.

---

### 1.8 Суб-агент: `senior-reviewer-agent`

Роль: senior principal engineer / code reviewer / architect.

Это главный проверяющий агент. Он не пишет фичи первым. Он проверяет работу остальных суб-агентов и возвращает им задачи на доработку.

Обязанности:

- проверять архитектуру;
- проверять безопасность;
- проверять race conditions;
- проверять WebSocket lifecycle;
- проверять Redis TTL и GEO-логику;
- проверять map-service, tile manifest, delta update и кэш тайлов;
- проверять, что ночная докачка не скачивает всю карту заново;
- проверять, что на экране отслеживания двигается маркер водителя, а не карта под ним;
- проверять state machine заказов;
- проверять API-контракты;
- проверять, что фронтенды не используют mock-only logic;
- проверять, что код запускается через docker-compose;
- проверять, что каждый проект можно дорабатывать отдельно;
- возвращать конкретные замечания каждому суб-агенту.

Формат ответа senior-reviewer-agent:

```md
# Senior Review

## Verdict
APPROVED / NEEDS_CHANGES

## Critical issues
- ...

## Backend fixes
- ...

## Client App fixes
- ...

## Driver App fixes
- ...

## Admin fixes
- ...

## Infra fixes
- ...

## Required before merge
- ...
```

Правило:

```text
Если есть хотя бы один critical issue, senior-reviewer-agent обязан вернуть NEEDS_CHANGES и направить задачу соответствующему суб-агенту.
```

---

### 1.9 ОБЯЗАТЕЛЬНЫЙ WORKFLOW СУБ-АГЕНТОВ

Работа должна идти не как один большой хаотичный генератор кода, а как команда из отдельных суб-агентов.

Каждый суб-агент отвечает только за свой проект и не должен самовольно менять чужие папки. Если изменение затрагивает контракт между проектами, он обязан передать запрос `orchestrator-agent`.

Обязательный цикл работы:

```text
1. orchestrator-agent создаёт задачу и назначает конкретного суб-агента.
2. Суб-агент работает только в своей зоне ответственности.
3. Суб-агент пишет/обновляет тесты для своей задачи.
4. Суб-агент обновляет README, env example и контракты, если нужно.
5. Суб-агент передаёт результат senior-reviewer-agent.
6. senior-reviewer-agent проверяет архитектуру, тесты, производительность, безопасность, логи, realtime и карту.
7. Если есть замечания — senior-reviewer-agent возвращает NEEDS_CHANGES конкретному суб-агенту.
8. Суб-агент исправляет замечания.
9. Только после APPROVED задача считается принятой.
```

Запрещено:

```text
- backend-agent не меняет UI без согласования;
- client-app-agent не меняет backend-логику без согласования;
- driver-app-agent не меняет protobuf-контракт самовольно;
- map-service-agent не меняет order dispatch;
- admin-agent не меняет realtime-протокол;
- infra-agent не удаляет сервисы без согласования;
- ни один агент не делает merge без senior-reviewer-agent APPROVED.
```

Формат передачи задачи суб-агенту:

```md
# Task for <agent-name>

## Scope
Какие папки можно менять.

## Goal
Что должно заработать.

## Contracts
Какие API / protobuf / env / DB контракты нельзя ломать.

## Tests Required
Какие автотесты обязательны.

## Logging Required
Какие функции должны логироваться.

## Acceptance Criteria
Чёткие критерии готовности.
```

Формат возврата на доработку:

```md
# NEEDS_CHANGES for <agent-name>

## Critical
- ...

## Required fixes
- ...

## Tests to add/fix
- ...

## Logs to add/fix
- ...

## Re-submit checklist
- ...
```

---

## 2. СТРУКТУРА РЕПОЗИТОРИЯ

Итоговая структура:

```text
/taxi-platform
  /backend
    /cmd
      /api
        main.go
    /internal
      /config
      /handler
      /middleware
      /service
      /repository
      /websocket
      /pricing
      /dispatch
      /osrm
      /auth
      /bonus
      /promo
    /pkg
      /wsproto
    /migrations
    /tests
    Dockerfile
    go.mod
    go.sum
    README.md
    .env.example

  /map-service
    /cmd
      /api
        main.go
    /internal
      /config
      /handler
      /service
      /repository
      /tiles
      /manifest
      /delta
      /scheduler
    /storage
      /tiles
    /migrations
    /tests
    Dockerfile
    go.mod
    go.sum
    README.md
    .env.example

  /client-app
    /src
      /app
      /components
      /features
        /auth
        /map
        /order
        /tariffs
        /profile
        /history
      /hooks
      /lib
      /proto
      /stores
      /i18n
      /styles
    Dockerfile
    package.json
    README.md
    .env.example

  /driver-app
    /src
      /app
      /components
      /features
        /auth
        /map
        /driver-status
        /incoming-order
        /active-order
        /earnings
        /profile
      /hooks
      /lib
      /proto
      /stores
      /i18n
      /styles
    Dockerfile
    package.json
    README.md
    .env.example

  /admin
    /src
      /app
      /components
      /features
        /auth
        /dashboard
        /tariffs
        /drivers
        /orders
        /promo
        /bonus-settings
        /stats
      /lib
      /stores
      /styles
    Dockerfile
    package.json
    README.md
    .env.example

  /shared
    /proto
      ws.proto
    /openapi
      openapi.yaml
    /docs
      api-contracts.md
      websocket-protocol.md
      order-state-machine.md
      map-service.md
      tile-cache.md
      map-delta-sync.md

  /infra
    /osrm
      README.md
    /scripts
      generate-proto.sh
      seed.sh
    docker-compose.yml
    .env.example

  README.md
```

Правило независимости:

```text
Каждый проект должен иметь собственный README.md, собственный .env.example и собственную команду запуска.
Нельзя делать так, чтобы client-app зависел от локальных файлов driver-app или admin.
Общие типы должны лежать только в /shared.
```

---

## 3. ПОРТЫ

```text
backend REST API:       http://localhost:8080
backend WebSocket:      ws://localhost:8080/ws
backend gRPC optional:  localhost:9090
map-service:            http://localhost:8090
admin:                  http://localhost:3001
client-app:             http://localhost:3002
driver-app:             http://localhost:3003
postgres:               localhost:5432
redis:                  localhost:6379
osrm:                   http://localhost:5000
```

---

## 4. PHASES: ЧТО ДЕЛАТЬ СНАЧАЛА

### PHASE 1 — обязательный рабочий MVP

Сначала реализовать только это:

- Docker запуск всех сервисов;
- PostgreSQL миграции;
- seed данные;
- OTP auth;
- JWT;
- роли client/driver/admin;
- тарифы;
- водитель online/offline;
- Redis GEO координаты водителей;
- map-service skeleton с API тайлов и manifest;
- кэширование тайлов на client-app и driver-app через IndexedDB;
- WebSocket binary protobuf;
- метод `sendLocation(data: LocationUpdate): void` в driver-app;
- клиент создаёт заказ;
- backend ищет ближайших водителей;
- водитель получает заказ;
- водитель принимает заказ;
- атомарное назначение заказа;
- клиент видит карточку водителя;
- водитель меняет статусы;
- клиент видит статусы;
- водитель завершает поездку;
- клиент видит финальную сумму;
- admin видит заказы, тарифы, водителей.

### PHASE 2 — после рабочего MVP

- промокоды;
- бонусы;
- рейтинги;
- история бонусов;
- более точный OSRM ETA;
- ночная delta-синхронизация изменённых тайлов;
- IndexedDB tile cache;
- scheduled orders;
- push notifications;
- статистика;
- earnings analytics.

### PHASE 3 — интеллектуальное распределение

- учет heading при подборе водителя;
- попутное распределение заказов;
- OSRM Table matrix;
- групповой батчинг заказов 3–5 секунд;
- оптимизация суммарного времени ожидания;
- анти-гонка между водителями.

Правило:

```text
Не переходить к Phase 2 и Phase 3, пока Phase 1 не работает end-to-end.
```

---

## 5. BACKEND: GO

### 5.1 Стек

- Go 1.22+
- PostgreSQL 16
- Redis 7
- gorilla/websocket
- protobuf
- JWT
- bcrypt для admin password
- OSRM HTTP API
- zap/zerolog
- OpenAPI

---

### 5.2 База данных

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY,
  phone VARCHAR(20) UNIQUE,
  role VARCHAR(10) NOT NULL,
  name VARCHAR(100),
  password_hash TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE drivers (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  car_model VARCHAR(100),
  car_year INT,
  car_number VARCHAR(30),
  license_number VARCHAR(100),
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.0,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE tariffs (
  id UUID PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  icon_url VARCHAR(200),
  price_per_km NUMERIC(12,2) NOT NULL,
  price_per_min NUMERIC(12,2) NOT NULL,
  min_price NUMERIC(12,2) NOT NULL,
  base_fee NUMERIC(12,2) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE orders (
  id UUID PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES users(id),
  driver_id UUID NULL REFERENCES drivers(id),
  tariff_id UUID NOT NULL REFERENCES tariffs(id),
  from_lat DOUBLE PRECISION NOT NULL,
  from_lng DOUBLE PRECISION NOT NULL,
  from_address TEXT,
  to_lat DOUBLE PRECISION NOT NULL,
  to_lng DOUBLE PRECISION NOT NULL,
  to_address TEXT,
  status VARCHAR(20) NOT NULL,
  distance_km NUMERIC(12,2),
  duration_min NUMERIC(12,2),
  estimated_price NUMERIC(12,2),
  final_price NUMERIC(12,2),
  promo_code_id UUID NULL,
  bonus_used NUMERIC(12,2) NOT NULL DEFAULT 0,
  bonus_earned NUMERIC(12,2) NOT NULL DEFAULT 0,
  comment TEXT,
  scheduled_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMP NULL,
  arrived_at TIMESTAMP NULL,
  started_at TIMESTAMP NULL,
  completed_at TIMESTAMP NULL,
  cancelled_at TIMESTAMP NULL
);

CREATE TABLE promo_codes (
  id UUID PRIMARY KEY,
  code VARCHAR(50) UNIQUE NOT NULL,
  discount_percent NUMERIC(5,2) NULL,
  discount_fixed NUMERIC(12,2) NULL,
  max_uses_total INT NULL,
  max_uses_per_client INT NULL,
  used_count_total INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMP NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE promo_usage (
  id UUID PRIMARY KEY,
  promo_code_id UUID NOT NULL REFERENCES promo_codes(id),
  client_id UUID NOT NULL REFERENCES users(id),
  order_id UUID NOT NULL REFERENCES orders(id),
  used_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE bonus_settings (
  id UUID PRIMARY KEY,
  earn_percent NUMERIC(5,2) NOT NULL DEFAULT 5.0,
  max_spend_percent NUMERIC(5,2) NOT NULL DEFAULT 30.0,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES users(id)
);

CREATE TABLE client_bonuses (
  id UUID PRIMARY KEY,
  client_id UUID UNIQUE NOT NULL REFERENCES users(id),
  balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE bonus_history (
  id UUID PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES users(id),
  order_id UUID NULL REFERENCES orders(id),
  amount NUMERIC(12,2) NOT NULL,
  type VARCHAR(10) NOT NULL,
  description TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE ride_ratings (
  id UUID PRIMARY KEY,
  order_id UUID UNIQUE NOT NULL REFERENCES orders(id),
  client_rating INT CHECK (client_rating BETWEEN 1 AND 5),
  driver_rating INT CHECK (driver_rating BETWEEN 1 AND 5),
  client_comment TEXT,
  driver_comment TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
```

---

### 5.3 Статусы заказа

Разрешённые статусы:

```text
searching
accepted
arriving
arrived
in_progress
completed
cancelled
no_drivers
```

Разрешённые переходы:

```text
searching -> accepted
searching -> cancelled
searching -> no_drivers
accepted -> arriving
arriving -> arrived
arrived -> in_progress
in_progress -> completed
accepted -> cancelled
arriving -> cancelled
arrived -> cancelled
```

Правило:

```text
Backend обязан проверять переходы статусов. Нельзя завершить поездку, если она не была начата.
```

---

### 5.4 Атомарное принятие заказа

Когда водитель принимает заказ, backend должен выполнить атомарное обновление:

```sql
UPDATE orders
SET driver_id = $1,
    status = 'accepted',
    accepted_at = NOW()
WHERE id = $2
  AND status = 'searching'
  AND driver_id IS NULL;
```

Если `affected rows = 0`, значит заказ уже принят другим водителем или отменён.

Правило:

```text
Нельзя назначать заказ в памяти без проверки в PostgreSQL.
```

---

## 6. REDIS REALTIME ЛОГИКА

### 6.1 Координаты водителей

Координаты водителей не писать в PostgreSQL на каждое обновление.

Использовать Redis:

```text
GEOADD drivers:geo lng lat driver_id
HSET driver:{driver_id}:last_location lat lng heading ts speed_kmh
EXPIRE driver:{driver_id}:last_location 30
```

Для online/offline:

```text
SADD drivers:online driver_id
SREM drivers:online driver_id
```

Для временного штрафа после decline:

```text
SETEX driver:{driver_id}:cooldown 120 1
```

---

### 6.2 Поиск водителей

Алгоритм Phase 1:

1. Клиент создаёт заказ.
2. Backend сохраняет заказ `status = searching`.
3. Backend ищет водителей через Redis GEO в радиусе 5 км.
4. Исключает offline, cooldown, unverified.
5. Берёт 5–10 ближайших кандидатов.
6. Отправляет им `new_order` через WebSocket.
7. Первый водитель, который атомарно принял заказ, получает его.
8. Остальным отправить `order_expired`.
9. Если никто не принял за 15 секунд — расширить радиус до 10 км.
10. После 3 попыток — `no_drivers`.

---

## 7. ГОРУТИНЫ И WEBSOCKET LIFECYCLE

### 7.1 Нужно ли делать отдельную горутину для каждого водителя?

Да. Для каждого активного WebSocket-подключения водителя нужно создавать отдельные лёгкие горутины.

Правильная модель:

```go
go client.readPump()
go client.writePump()
```

На одного подключенного водителя:

- `readPump` читает входящие binary WebSocket messages;
- `writePump` отправляет исходящие binary WebSocket messages;
- внутри клиента есть buffered channel `send chan []byte`;
- при отключении клиента обе горутины должны корректно завершаться.

Важно:

```text
Не создавать новую горутину на каждую координату.
Координаты обрабатывать внутри readPump.
Тяжёлые задачи OSRM/table/batch-dispatch отправлять в worker pool.
```

---

### 7.2 Пример структуры Go WebSocket client

```go
 type Client struct {
   UserID   string
   Role     string
   DriverID string
   Conn     *websocket.Conn
   Hub      *Hub
   Send     chan []byte
 }
```

---

### 7.3 Read pump

```go
func (c *Client) readPump(ctx context.Context) {
  defer func() {
    c.Hub.unregister <- c
    c.Conn.Close()
  }()

  c.Conn.SetReadLimit(1024)
  c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
  c.Conn.SetPongHandler(func(string) error {
    c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
    return nil
  })

  for {
    messageType, payload, err := c.Conn.ReadMessage()
    if err != nil {
      return
    }

    if messageType != websocket.BinaryMessage {
      continue
    }

    var msg wsproto.ClientMessage
    if err := proto.Unmarshal(payload, &msg); err != nil {
      continue
    }

    c.Hub.handleClientMessage(ctx, c, &msg)
  }
}
```

---

### 7.4 Write pump

```go
func (c *Client) writePump() {
  ticker := time.NewTicker(30 * time.Second)
  defer func() {
    ticker.Stop()
    c.Conn.Close()
  }()

  for {
    select {
    case message, ok := <-c.Send:
      c.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
      if !ok {
        c.Conn.WriteMessage(websocket.CloseMessage, []byte{})
        return
      }

      if err := c.Conn.WriteMessage(websocket.BinaryMessage, message); err != nil {
        return
      }

    case <-ticker.C:
      c.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
      if err := c.Conn.WriteMessage(websocket.PingMessage, nil); err != nil {
        return
      }
    }
  }
}
```

---

## 8. PROTOBUF WEBSOCKET ПРОТОКОЛ

Файл:

```text
/shared/proto/ws.proto
```

Схема:

```proto
syntax = "proto3";

package taxi.ws;

option go_package = "taxi-platform/backend/pkg/wsproto;wsproto";

message LocationUpdate {
  double lat = 1;
  double lng = 2;
  uint32 heading = 3;
  int64 ts = 4;
}

message DriverLocation {
  string driver_id = 1;
  double lat = 2;
  double lng = 3;
  uint32 heading = 4;
  double speed_kmh = 5;
  uint32 eta_min = 6;
}

message NewOrder {
  string order_id = 1;
  string from_address = 2;
  string to_address = 3;
  double from_lat = 4;
  double from_lng = 5;
  double to_lat = 6;
  double to_lng = 7;
  double distance_km = 8;
  double price = 9;
  string tariff = 10;
  string comment = 11;
  uint32 accept_timeout_sec = 12;
}

message OrderAction {
  string order_id = 1;
  string action = 2;
}

message OrderStatus {
  string order_id = 1;
  string status = 2;
}

message MeterUpdate {
  string order_id = 1;
  double price = 2;
  double distance_km = 3;
  double duration_min = 4;
}

message ClientMessage {
  oneof payload {
    LocationUpdate location = 1;
    OrderAction order_action = 2;
    OrderStatus order_status = 3;
  }
}

message ServerMessage {
  oneof payload {
    DriverLocation driver_location = 1;
    NewOrder new_order = 2;
    OrderStatus order_status = 3;
    MeterUpdate meter = 4;
  }
}
```

Правила:

```text
JSON WebSocket разрешён только в debug-mode.
Production WebSocket messages должны быть binary protobuf frames.
Один location packet должен быть максимально маленьким.
```

---

## 9. DRIVER-APP: sendLocation

В driver-app должен быть метод:

```ts
sendLocation(data: LocationUpdate): void
```

Требования:

- принимать `lat`, `lng`, `heading`, `ts`;
- кодировать в Protobuf `ClientMessage`;
- получать `Uint8Array`;
- отправлять через WebSocket binary frame;
- не отправлять скорость;
- не отправлять координаты чаще, чем нужно;
- отправлять только если водитель online;
- отправлять только если смещение больше 10 метров или прошло больше 5 секунд.

Пример:

```ts
import { ClientMessage, LocationUpdate, ServerMessage } from "@/proto/ws";

export class DriverRealtimeClient {
  private ws: WebSocket | null = null;
  private lastSent: LocationUpdate | null = null;

  constructor(
    private readonly wsUrl: string,
    private readonly token: string,
  ) {}

  connect(): void {
    this.ws = new WebSocket(`${this.wsUrl}/ws?token=${encodeURIComponent(this.token)}`);
    this.ws.binaryType = "arraybuffer";

    this.ws.onmessage = (event) => {
      void this.handleMessage(event);
    };
  }

  sendLocation(data: LocationUpdate): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    if (!this.shouldSendLocation(data)) {
      return;
    }

    const message: ClientMessage = {
      location: {
        lat: data.lat,
        lng: data.lng,
        heading: Math.round(data.heading ?? 0),
        ts: data.ts || Date.now(),
      },
    };

    const binary: Uint8Array = ClientMessage.encode(message).finish();
    this.ws.send(binary);
    this.lastSent = message.location ?? data;
  }

  private shouldSendLocation(next: LocationUpdate): boolean {
    if (!this.lastSent) return true;

    const lastTs = this.lastSent.ts || 0;
    const nextTs = next.ts || Date.now();
    const seconds = (nextTs - lastTs) / 1000;

    if (seconds >= 5) return true;

    const meters = haversineMeters(
      this.lastSent.lat,
      this.lastSent.lng,
      next.lat,
      next.lng,
    );

    return meters >= 10;
  }

  private async handleMessage(event: MessageEvent): Promise<void> {
    let buffer: Uint8Array;

    if (event.data instanceof Blob) {
      buffer = new Uint8Array(await event.data.arrayBuffer());
    } else if (event.data instanceof ArrayBuffer) {
      buffer = new Uint8Array(event.data);
    } else {
      return;
    }

    const message = ServerMessage.decode(buffer);

    if (message.newOrder) {
      // открыть incoming order modal
    }

    if (message.orderStatus) {
      // обновить статус заказа
    }
  }
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(value: number): number {
  return value * Math.PI / 180;
}
```

---

## 10. СЕРВЕРНЫЙ РАСЧЁТ СКОРОСТИ

Водитель не отправляет скорость.

Backend берёт две последние точки:

- предыдущую из Redis;
- текущую из WebSocket;
- считает расстояние по Гаверсинусу;
- делит на разницу времени;
- сохраняет `speed_kmh` в Redis;
- отправляет скорость клиенту только если есть активный заказ.

Правило:

```text
Если рассчитанная скорость больше 180 км/ч, считать её ошибкой GPS и не использовать.
```

---

## 11. MAP-SERVICE: КАРТЫ, КЭШ И DELTA UPDATE

Работа с картами должна быть вынесена в отдельный микросервис `map-service`.

Backend не должен напрямую хранить и отдавать тайлы карты. Backend отвечает за заказы, пользователей, WebSocket, Redis GEO и dispatch. Map-service отвечает только за карты, тайлы, версии карты, манифесты и обновления.

### 11.1 Главные требования

```text
/map-service — отдельный проект и отдельная папка.
map-service можно дорабатывать независимо от backend, client-app, driver-app и admin.
map-service имеет собственный Dockerfile, README.md и .env.example.
```

Map-service должен уметь:

- отдавать тайлы карты;
- отдавать manifest текущей версии карты;
- хранить hash/checksum каждого тайла;
- сравнивать локальную версию карты устройства с серверной;
- возвращать только изменённые тайлы;
- поддерживать ночную докачку изменений;
- не заставлять клиента скачивать всю карту заново;
- работать с client-app и driver-app одинаково.

---

### 11.2 API map-service

```http
GET  /health
GET  /api/map/version
GET  /api/map/manifest?region=ashgabat&min_zoom=12&max_zoom=16
POST /api/map/delta
GET  /api/map/tile/:z/:x/:y
GET  /api/map/tile/:z/:x/:y/meta
POST /api/admin/map/upload
POST /api/admin/map/publish-version
```

`GET /api/map/version` возвращает:

```json
{
  "region": "ashgabat",
  "version": "2026-06-06.1",
  "updated_at": "2026-06-06T02:00:00Z",
  "min_zoom": 12,
  "max_zoom": 16
}
```

`GET /api/map/manifest` возвращает список тайлов и их hash:

```json
{
  "region": "ashgabat",
  "version": "2026-06-06.1",
  "tiles": [
    {"z": 12, "x": 2711, "y": 1593, "hash": "sha256:...", "size": 14231},
    {"z": 12, "x": 2712, "y": 1593, "hash": "sha256:...", "size": 13902}
  ]
}
```

`POST /api/map/delta` принимает локальные hashes устройства и возвращает только изменения:

```json
{
  "region": "ashgabat",
  "client_version": "2026-06-01.1",
  "tiles": [
    {"z": 12, "x": 2711, "y": 1593, "hash": "sha256:old_hash"}
  ]
}
```

Ответ:

```json
{
  "server_version": "2026-06-06.1",
  "changed": [
    {"z": 12, "x": 2711, "y": 1593, "hash": "sha256:new_hash", "url": "/api/map/tile/12/2711/1593"}
  ],
  "deleted": [
    {"z": 12, "x": 2710, "y": 1593}
  ],
  "unchanged_count": 184
}
```

Правило:

```text
Delta update не должен возвращать все тайлы. Только changed и deleted.
```

---

### 11.3 Ночная докачка изменённой карты

Client-app и driver-app должны ночью проверять обновления карты и скачивать только изменённые тайлы.

Логика:

1. Приложение хранит локальный manifest в IndexedDB.
2. Ночью, например с 02:00 до 05:00, приложение вызывает `/api/map/version`.
3. Если версия на сервере новее локальной — приложение вызывает `/api/map/delta`.
4. Приложение скачивает только `changed` tiles.
5. Приложение удаляет tiles из списка `deleted`.
6. После успешной синхронизации обновляет локальный manifest.

Ограничения:

```text
- Не скачивать всю карту заново.
- Не блокировать заказ такси из-за обновления карты.
- Не обновлять карту во время активной поездки.
- Не обновлять карту, если батарея низкая, если это возможно проверить через браузерный API.
- Если сеть слабая — остановить докачку и продолжить позже.
```

Для PWA:

```text
Использовать Service Worker + IndexedDB.
Если браузер не разрешает полноценную background sync, запускать проверку при открытии приложения, но только в ночное окно или при разрешении пользователя.
```

---

### 11.4 Кэш карты на устройствах

Карта должна кэшироваться и у клиентов, и у водителей.

Client-app:

- кэширует тайлы города;
- использует IndexedDB как L1 cache;
- сначала ищет tile в IndexedDB;
- если hash актуальный — отдаёт tile из кэша;
- если tile отсутствует или устарел — скачивает из map-service.

Driver-app:

- кэширует те же тайлы;
- дополнительно при online-режиме заранее подкачивает район вокруг текущей позиции водителя;
- не должен расходовать много трафика в рабочую смену.

Ключи IndexedDB:

```text
tile:{region}:{z}:{x}:{y}
manifest:{region}
version:{region}
```

Структура tile record:

```ts
export type CachedTile = {
  region: string;
  z: number;
  x: number;
  y: number;
  hash: string;
  blob: Blob;
  size: number;
  updatedAt: number;
};
```

---

### 11.5 Поведение карты при отслеживании водителя

Когда клиент смотрит, как водитель едет к нему, должна двигаться машина/маркер водителя, а не сама карта под водителем.

Правило UI:

```text
На экране отслеживания водительского авто карта остаётся стабильной.
Двигается marker автомобиля по карте.
Карта не должна автоматически центрироваться на каждое обновление координат.
```

Разрешённое поведение:

- при первом появлении водителя карта может один раз подобрать bounds, чтобы были видны клиент и водитель;
- далее двигается только marker водителя;
- marker должен плавно анимироваться между координатами;
- heading должен поворачивать иконку автомобиля по направлению движения;
- пользователь может вручную двигать карту;
- кнопка “центрировать” возвращает карту к маршруту;
- автоцентрирование допустимо только если пользователь явно нажал кнопку follow-mode.

Запрещено:

```text
- делать map.setView() на каждое WebSocket-обновление координат;
- двигать карту каждые 1–3 секунды вслед за водителем;
- мешать пользователю вручную смотреть маршрут;
- дёргать карту при GPS noise.
```

---

### 11.6 Frontend реализация движения маркера

Client-app и driver-app должны иметь общий подход:

```ts
function animateMarkerTo(marker, nextLatLng, heading) {
  // 1. взять текущую позицию marker
  // 2. плавно интерполировать до nextLatLng через requestAnimationFrame
  // 3. повернуть иконку автомобиля по heading
  // 4. не вызывать map.setView() внутри этой функции
}
```

Для клиента:

```text
WebSocket получает driver_location.
Zustand store обновляет позицию водителя.
Map component плавно двигает marker.
Map center не меняется автоматически.
```

Для водителя:

```text
Driver marker может быть зафиксирован в центре только на главном экране водителя, если включён режим навигации.
Во всех экранах просмотра заказа marker двигается по карте, а карта не дёргается без команды пользователя.
```

---

### 11.7 Definition of Done для карт

Map-service считается готовым, если:

1. `/api/map/tile/:z/:x/:y` отдаёт tile.
2. `/api/map/version` отдаёт текущую версию.
3. `/api/map/manifest` отдаёт hashes тайлов.
4. `/api/map/delta` возвращает только changed/deleted tiles.
5. Client-app кэширует тайлы в IndexedDB.
6. Driver-app кэширует тайлы в IndexedDB.
7. Ночная синхронизация скачивает только изменённые тайлы.
8. Во время отслеживания водителя двигается marker, а не карта.
9. Senior-reviewer-agent проверил, что нет `map.setView()` на каждое location update.

---

### 11.8 ПЛАВНОСТЬ КАРТЫ И МАРКЕРОВ

Работа с картой должна быть максимально плавной. Это критическое требование для client-app и driver-app.

Цели:

```text
- карта не дёргается;
- маркер водителя двигается плавно;
- heading машины поворачивается плавно;
- GPS noise сглаживается;
- ререндер React не происходит на каждую мелкую координату;
- слабый телефон не должен лагать;
- слабый интернет не должен ломать анимацию.
```

Технические правила:

```text
1. Для движения marker использовать requestAnimationFrame.
2. Не использовать setInterval для анимации marker.
3. Не вызывать map.setView() на каждое обновление координат.
4. Не пересоздавать Leaflet marker на каждое обновление.
5. Хранить marker instance через useRef.
6. Координаты из WebSocket складывать в Zustand store, но анимацию marker делать императивно.
7. Для плавности использовать interpolation: previous point -> next point.
8. Для heading использовать shortest-angle rotation, чтобы машина не крутилась через 360°.
9. Игнорировать GPS скачки, если точка невозможна по скорости или расстоянию.
10. Если пришло несколько location updates быстро подряд — использовать последний актуальный target.
```

Ограничения производительности:

```text
- target FPS: 60fps на нормальном устройстве;
- допустимо 30fps на слабом устройстве;
- React component карты не должен ререндериться чаще, чем необходимо;
- тяжелые расчёты маршрута не делать в UI thread;
- polyline маршрута обновлять только при реальном изменении маршрута, а не на каждый meter update.
```

Функция анимации должна быть общей для client-app и driver-app:

```ts
export function animateVehicleMarker(params: {
  marker: L.Marker;
  from: L.LatLng;
  to: L.LatLng;
  fromHeading: number;
  toHeading: number;
  durationMs: number;
  onDone?: () => void;
}): void {
  // requestAnimationFrame
  // interpolate lat/lng
  // rotate icon by heading
  // never call map.setView() here
}
```

Сглаживание GPS:

```text
- если смещение меньше 3 метров — можно игнорировать;
- если скачок подразумевает скорость выше 180 км/ч — игнорировать как GPS noise;
- если heading отсутствует — вычислить направление по двум последним точкам;
- если водитель стоит — не вращать marker хаотично.
```

Senior-reviewer-agent обязан проверить плавность карты:

```text
- нет map.setView() внутри обработчика каждой координаты;
- marker не пересоздаётся при каждом update;
- requestAnimationFrame используется для движения;
- GPS noise фильтруется;
- карта остаётся управляемой пользователем;
- client-app-agent и driver-app-agent покрыли это тестами.
```

---

## 12. OSRM

OSRM должен быть локальным сервисом.

Использование:

- route для построения маршрута;
- table для ETA между несколькими водителями и заказами;
- nearest/match опционально;
- выбор водителя по ETA, а не только по прямой дистанции.

Phase 1:

```text
Redis GEO выбирает 5–10 ближайших водителей.
OSRM route/table уточняет ETA.
Backend предлагает заказ кандидатам.
```

Phase 3:

```text
OSRM Table API строит матрицу водитель-заказ.
Dispatcher минимизирует суммарное ожидание клиентов.
```

---

## 13. УЧЁТ ВЕКТОРА ДВИЖЕНИЯ

Driver-app отправляет heading:

```text
heading: 0-359 degrees
```

Backend хранит heading в Redis.

Phase 2/3 логика:

- если водитель близко, но едет в противоположную сторону — добавить штраф к ETA;
- если водитель дальше, но едет по направлению к клиенту — может быть выбран;
- не использовать heading как единственный критерий;
- итоговое решение должно основываться на OSRM ETA.

---

## 14. ГРУППОВОЙ БАТЧИНГ ЗАКАЗОВ

Не реализовывать в Phase 1.

Phase 3 логика:

1. Заказы из одного района собираются в буфер 3–5 секунд.
2. Backend получает список доступных водителей.
3. OSRM Table API строит матрицу ETA `drivers x orders`.
4. Алгоритм назначает пары водитель-заказ.
5. Цель — минимизировать суммарное время ожидания клиентов.
6. Водитель получает уже назначенный заказ.
7. Битвы за заказ нет.

Правило:

```text
Пока Phase 1 не стабилен, групповой батчинг не делать.
```

---

## 14. REST API

### AUTH

```text
POST /api/auth/send-otp
POST /api/auth/verify-otp
POST /api/auth/refresh
POST /api/auth/admin-login
```

### CLIENT

```text
POST /api/orders
GET  /api/orders/:id
POST /api/orders/:id/cancel
GET  /api/orders/history
GET  /api/tariffs
POST /api/promo/validate
GET  /api/client/bonuses
POST /api/orders/:id/rate
GET  /api/drivers/nearby
```

### DRIVER

```text
GET  /api/driver/current-order
POST /api/driver/status
POST /api/orders/:id/accept
POST /api/orders/:id/decline
POST /api/orders/:id/arrived
POST /api/orders/:id/start
POST /api/orders/:id/complete
GET  /api/driver/earnings
```

### ADMIN

```text
GET/POST   /api/admin/tariffs
GET/PUT    /api/admin/tariffs/:id
DELETE     /api/admin/tariffs/:id
GET        /api/admin/drivers
GET/PUT    /api/admin/drivers/:id
GET        /api/admin/orders
GET        /api/admin/orders/:id
GET/POST   /api/admin/promo
GET/PUT    /api/admin/promo/:id
GET        /api/admin/promo/:id/usage
GET/PUT    /api/admin/bonus-settings
GET        /api/admin/stats
```

Правило:

```text
Отмена заказа должна быть POST, не GET.
```

---

## 15. RBAC

```text
unauthenticated:
- /api/auth/send-otp
- /api/auth/verify-otp
- /api/auth/admin-login

client:
- только свои заказы
- свои бонусы
- свои промокоды
- nearby drivers

driver:
- только свои заказы
- свой online/offline status
- свои earnings

admin:
- все admin endpoints
```

---

## 16. UI CLIENT-APP

Стиль:

- Uber-like;
- карта на весь экран;
- bottom sheet;
- белый фон;
- чёрные основные кнопки;
- синий акцент `#4361EE`;
- Inter;
- mobile-first 390px;
- плавные анимации.

Экраны:

1. Splash.
2. Phone auth.
3. OTP.
4. Main map.
5. Route selection.
6. Tariff selection.
7. Searching driver.
8. Driver accepted.
9. Driver arrived.
10. In ride.
11. Ride completed.
12. History.
13. Profile.

Правило:

```text
Не делать декоративные mock-only экраны. Если endpoint есть — экран должен быть подключён к API/WebSocket.
```

---

## 17. UI DRIVER-APP

Стиль:

- mobile-first 390px;
- карта на весь экран;
- зелёный акцент online `#16C784`;
- серый offline `#9CA3AF`;
- incoming order modal full-screen;
- крупные кнопки.

Экраны:

1. Auth.
2. Main map.
3. Online/offline toggle.
4. Incoming order modal.
5. Accepted order.
6. Arrived/waiting.
7. In ride.
8. Complete ride.
9. Earnings.
10. Profile.

Incoming order modal:

- vibration;
- beep;
- 15 sec countdown;
- accept button;
- decline button;
- auto close after timeout.

---

## 18. UI ADMIN

Стиль:

- desktop;
- Shadcn/UI;
- Tailwind;
- dark sidebar;
- white content;
- tables/forms/charts.

Разделы:

1. Dashboard.
2. Tariffs.
3. Drivers.
4. Orders.
5. Promo codes.
6. Bonus settings.
7. Stats.

---

## 19. ЦЕНЫ И РАСЧЁТ

Базовая формула:

```text
raw_price = base_fee + distance_km * price_per_km + duration_min * price_per_min
price_before_discount = max(min_price, raw_price)
```

Промокод:

```text
percent: final = price_before_discount * (1 - discount_percent / 100)
fixed:   final = max(0, price_before_discount - discount_fixed)
```

Бонусы:

```text
max_bonus_spend = final * max_spend_percent / 100
bonus_earned = paid_amount * earn_percent / 100
```

Округление:

```text
Все цены хранить как NUMERIC(12,2).
Финальную цену округлять до 0.10 TMT вверх.
API возвращает цену с двумя знаками после запятой.
```

---

## 20. АВТОТЕСТЫ ДЛЯ ВСЕХ ПРОЕКТОВ

Автотесты обязательны для всех сервисов и приложений. Нельзя считать задачу готовой, если код работает только вручную.

Общее правило:

```text
Каждая новая бизнес-функция должна иметь тесты.
Каждый bugfix должен иметь regression test.
Каждый суб-агент отвечает за тесты в своём проекте.
senior-reviewer-agent не принимает задачу без тестов или с фиктивными тестами.
```

### 20.1 Backend tests

Backend-agent обязан добавить:

```text
- unit tests для pricing service;
- unit tests для promo/bonus логики;
- unit tests для order state machine;
- unit tests для Haversine speed calculation;
- unit tests для Redis location TTL logic, если возможно через mock/miniredis;
- integration tests для auth OTP;
- integration tests для create order;
- integration tests для accept order atomic update;
- integration tests для cancel order;
- WebSocket tests для protobuf binary frames;
- repository tests для PostgreSQL queries;
- RBAC tests для client/driver/admin доступа.
```

Особенно важно протестировать race condition:

```text
Если 2 водителя одновременно принимают один заказ, только один получает success.
Второй получает ошибку order_already_taken.
```

### 20.2 Client-app tests

Client-app-agent обязан добавить:

```text
- unit tests для stores;
- unit tests для protobuf encode/decode helpers;
- unit tests для tile cache logic;
- unit tests для map delta sync;
- component tests для auth, route selection, tariff selection, active ride;
- tests для плавного движения marker без map.setView на каждый update;
- e2e test: login -> choose route -> choose tariff -> create order -> see searching screen.
```

### 20.3 Driver-app tests

Driver-app-agent обязан добавить:

```text
- unit tests для sendLocation(data: LocationUpdate);
- unit tests: sendLocation отправляет Uint8Array, не JSON string;
- component tests для online/offline toggle;
- component tests для incoming order modal и 15-second countdown;
- tests для accept/decline;
- tests для плавного marker movement;
- e2e test: login -> go online -> receive order -> accept -> arrived -> start -> complete.
```

### 20.4 Admin tests

Admin-agent обязан добавить:

```text
- component tests для таблиц тарифов;
- component tests для формы промокодов;
- component tests для настроек бонусов;
- API integration tests через mock server;
- e2e test: admin login -> create tariff -> edit tariff -> deactivate tariff;
- e2e test: admin opens order details.
```

### 20.5 Map-service tests

Map-service-agent обязан добавить:

```text
- unit tests для hash/checksum тайлов;
- unit tests для manifest generation;
- unit tests для delta calculation;
- tests: unchanged tiles не возвращаются в changed;
- tests: deleted tiles возвращаются в deleted;
- integration tests для /api/map/version;
- integration tests для /api/map/manifest;
- integration tests для /api/map/delta;
- integration tests для /api/map/tile/:z/:x/:y.
```

### 20.6 Infra tests

Infra-agent обязан добавить:

```text
- docker-compose config validation;
- healthcheck tests;
- smoke test script: поднять все сервисы и проверить /health;
- migration smoke test;
- seed data smoke test.
```

### 20.7 E2E тесты всей платформы

В корне репозитория должен быть общий e2e набор:

```text
/e2e
  client-order-flow.spec.ts
  driver-accept-flow.spec.ts
  admin-order-visible.spec.ts
  map-cache-delta.spec.ts
  realtime-protobuf.spec.ts
```

Главный end-to-end сценарий:

```text
1. docker-compose up запускает платформу.
2. Клиент входит по OTP.
3. Водитель входит по OTP.
4. Водитель включает online.
5. Driver-app отправляет protobuf location.
6. Backend пишет координаты в Redis GEO.
7. Клиент создаёт заказ.
8. Backend находит водителя.
9. Водитель принимает заказ.
10. Клиент видит водителя на карте.
11. Marker водителя движется плавно.
12. Водитель завершает поездку.
13. Admin видит заказ.
```

---

## 21. АСИНХРОННОЕ ЛОГИРОВАНИЕ ВСЕХ СЕРВИСОВ

Логирование обязательно во всех сервисах. Логи должны писаться асинхронно в текстовые файлы на сервере, чтобы не нагружать основную бизнес-логику.

Главные правила:

```text
- каждый сервис пишет в свой отдельный лог-файл;
- логирование не должно блокировать обработку запросов, WebSocket и dispatch;
- логи пишутся через async buffered logger;
- при переполнении буфера low-priority debug logs можно дропать, но error logs нельзя терять;
- обязательно log rotation;
- логи должны быть структурированными: JSON Lines или key=value;
- в production нельзя логировать JWT, OTP, refresh token, пароли и полные персональные данные.
```

Файлы логов:

```text
/var/log/taxi/backend.log
/var/log/taxi/map-service.log
/var/log/taxi/admin.log
/var/log/taxi/client-app.log         # только server/nginx/container logs, не браузерные personal logs
/var/log/taxi/driver-app.log         # только server/nginx/container logs, не браузерные personal logs
/var/log/taxi/infra.log
/var/log/taxi/audit.log
```

Для Go-сервисов использовать `zap` или `zerolog` с async writer.

Требования к backend logging:

```text
Логировать вход/выход ключевых функций:
- auth send otp;
- auth verify otp;
- refresh token;
- create order;
- cancel order;
- accept order;
- decline order;
- arrived/start/complete;
- pricing calculation;
- promo validation;
- bonus earn/spend;
- websocket connect/disconnect;
- websocket protobuf decode errors;
- location update accepted/rejected;
- Redis GEOADD;
- Redis TTL update;
- OSRM request/response time;
- dispatch candidate search;
- atomic order assignment result;
- DB query errors;
- panic recovery.
```

Требования к map-service logging:

```text
Логировать:
- get version;
- get manifest;
- delta request;
- delta changed/deleted counts;
- tile request hit/miss;
- admin upload;
- publish version;
- nightly map update job start/end;
- tile checksum mismatch;
- cache errors;
- disk read/write errors.
```

Требования к frontend logging:

```text
В браузере не писать постоянные персональные логи в localStorage.
Для client-app и driver-app сделать lightweight logger:
- в dev режиме console logs;
- в production только critical errors через /api/client-log или Sentry-compatible endpoint, если включено;
- не отправлять координаты пользователя в error logs без необходимости;
- не логировать токены.
```

Формат записи backend log:

```json
{
  "ts": "2026-06-06T02:15:01.123Z",
  "level": "info",
  "service": "backend",
  "request_id": "req_123",
  "user_id": "uuid",
  "role": "driver",
  "fn": "handleLocationUpdate",
  "event": "redis_geoadd_success",
  "duration_ms": 2.4
}
```

Обязательный middleware/context:

```text
- request_id для каждого HTTP запроса;
- connection_id для каждого WebSocket подключения;
- order_id для операций заказа;
- driver_id для операций водителя;
- trace_id для цепочки client -> backend -> Redis/OSRM/PostgreSQL.
```

Senior-reviewer-agent обязан проверять:

```text
- есть ли логи в ключевых функциях;
- не блокируют ли логи WebSocket read/write loops;
- нет ли утечек токенов/OTP/паролей;
- настроена ли rotation;
- каждый сервис пишет в отдельный файл;
- error logs не теряются при переполнении буфера.
```

---

## 22. ТЕСТОВЫЕ ДАННЫЕ

```text
Клиент:
phone: +99361000001
OTP: 1234
bonus balance: 50 TMT

Водитель 1:
phone: +99361000002
OTP: 1234
name: Muhammet
car: Nissan Maxima 2018
plate: DB3167AH
rating: 4.9

Водитель 2:
phone: +99361000003
OTP: 1234
name: Aman
car: Toyota Camry 2020
plate: AC1234TM
rating: 4.7

Админ:
login: admin@taxi.tm
password: admin123
```

Тарифы:

```text
1. Standart: base 7 TMT, 1.8/km, 1.0/min, min 20 TMT
2. Comfort:  base 10 TMT, 2.5/km, 1.2/min, min 30 TMT
3. VIP:      base 15 TMT, 4.0/km, 1.5/min, min 40 TMT
4. Kurýer:   base 8 TMT, 2.0/km, 0.8/min, min 25 TMT
```

Промокоды:

```text
FIRST20  — 20%, 1 поездка на клиента, 100 активаций
TRIP3_30 — 30%, 3 поездки на клиента, 50 активаций
SAVE5    — 5 TMT fixed, 1 поездка на клиента
```

---

## 23. DOCKER COMPOSE

`/infra/docker-compose.yml` должен запускать:

- postgres;
- redis;
- osrm;
- map-service;
- backend;
- admin;
- client-app;
- driver-app.

Пример:

```yaml
version: "3.9"

services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: taxi
      POSTGRES_USER: taxi
      POSTGRES_PASSWORD: taxi123
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

  osrm:
    image: osrm/osrm-backend:latest
    command: osrm-routed --algorithm mld /data/turkmenistan.osrm
    volumes:
      - ./osrm/data:/data
    ports:
      - "5000:5000"

  map-service:
    build: ../map-service
    ports:
      - "8090:8090"
    environment:
      MAP_STORAGE_PATH: /data/tiles
      MAP_REGION_DEFAULT: ashgabat
      REDIS_URL: redis://redis:6379
    volumes:
      - ./map-service/tiles:/data/tiles
    depends_on:
      - redis

  backend:
    build: ../backend
    ports:
      - "8080:8080"
      - "9090:9090"
    environment:
      DATABASE_URL: postgres://taxi:taxi123@postgres:5432/taxi?sslmode=disable
      REDIS_URL: redis://redis:6379
      JWT_SECRET: change_me_in_production
      OTP_CODE_DEBUG: "1234"
      OSRM_URL: http://osrm:5000
      MAP_SERVICE_URL: http://map-service:8090
    depends_on:
      - postgres
      - redis
      - osrm
      - map-service

  admin:
    build: ../admin
    ports:
      - "3001:80"
    environment:
      VITE_API_URL: http://localhost:8080

  client-app:
    build: ../client-app
    ports:
      - "3002:80"
    environment:
      VITE_API_URL: http://localhost:8080
      VITE_WS_URL: ws://localhost:8080
      VITE_MAP_SERVICE_URL: http://localhost:8090
      VITE_MAP_SERVICE_URL: http://localhost:8090

  driver-app:
    build: ../driver-app
    ports:
      - "3003:80"
    environment:
      VITE_API_URL: http://localhost:8080
      VITE_WS_URL: ws://localhost:8080
      VITE_MAP_SERVICE_URL: http://localhost:8090

volumes:
  pgdata:
```

---

## 22. ГЕНЕРАЦИЯ PROTOBUF

Скрипт:

```text
/infra/scripts/generate-proto.sh
```

Должен генерировать:

- Go types в `/backend/pkg/wsproto`;
- TypeScript types в `/client-app/src/proto`;
- TypeScript types в `/driver-app/src/proto`.

Правило:

```text
Нельзя вручную дублировать protobuf-типы в разных приложениях.
Источник истины только /shared/proto/ws.proto.
```

---

## 25. DEFINITION OF DONE

Проект считается готовым только если:

1. `docker-compose up --build` запускает все сервисы, включая map-service.
2. Backend healthcheck отвечает OK.
3. Map-service healthcheck отвечает OK.
4. PostgreSQL миграции применяются автоматически.
5. Seed данные создаются.
6. Клиент входит по OTP `1234`.
7. Водитель входит по OTP `1234`.
8. Водитель включает online.
9. Driver-app отправляет координаты бинарным protobuf через WebSocket.
10. Backend сохраняет координаты в Redis GEO.
11. Backend не пишет каждую координату в PostgreSQL.
12. Client-app и driver-app кэшируют карту через map-service.
13. Ночная delta-синхронизация скачивает только изменённые тайлы.
14. При просмотре водителя двигается marker авто, а не карта.
15. Карта и marker работают плавно без дёрганий.
16. Клиент создаёт заказ.
17. Backend находит водителя.
18. Водитель получает incoming order modal.
19. Водитель принимает заказ.
20. Назначение заказа атомарное.
21. Клиент видит карточку водителя.
22. Клиент видит плавное движение водителя.
23. Backend считает скорость сам.
24. Водитель нажимает arrived/start/complete.
25. Клиент видит финальную сумму.
26. Admin видит заказ.
27. Автотесты всех проектов проходят.
28. Каждый сервис пишет асинхронные логи в свой файл.
29. Senior-reviewer-agent возвращает APPROVED.

---

## 26. ЧТО ЗАПРЕЩЕНО

```text
Запрещено:
- делать один общий frontend вместо отдельных client-app, driver-app, admin;
- смешивать backend и frontend код;
- хранить realtime координаты в PostgreSQL на каждое обновление;
- использовать JSON WebSocket в production;
- скачивать всю карту при каждом обновлении вместо delta update;
- хранить карту внутри основного backend вместо map-service;
- делать auto-center карты на каждое обновление координат водителя;
- делать дёргающуюся карту без requestAnimationFrame и сглаживания GPS;
- создавать новую горутину на каждую координату;
- пропускать atomic update при accept order;
- делать GET endpoint для отмены заказа;
- делать mock-only UI без подключения к API;
- пропускать автотесты для новой функциональности;
- писать синхронные блокирующие логи в hot path WebSocket/location update;
- логировать JWT, OTP, пароли или refresh tokens;
- реализовывать Phase 3 до рабочего Phase 1;
- хардкодить секреты в коде;
- ломать protobuf-контракт без обновления всех клиентов;
- менять чужую папку без согласования через orchestrator-agent;
- обходить senior-reviewer-agent или принимать задачу без APPROVED.
```

---

## 27. ФИНАЛЬНАЯ ИНСТРУКЦИЯ ДЛЯ AI-АГЕНТОВ

Работать строго по фазам.

Сначала создать структуру репозитория, docker-compose, backend skeleton, frontend skeletons и shared proto.

Потом реализовать Phase 1 end-to-end.

После каждой крупной задачи senior-reviewer-agent обязан проверить код и вернуть:

```text
APPROVED
```

или

```text
NEEDS_CHANGES с конкретными задачами для конкретного суб-агента.
```

Главный приоритет:

```text
Рабочий end-to-end заказ такси важнее красивых, но не подключенных экранов.
```

