import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Car,
  Check,
  Clock3,
  Flag,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Settings,
  Star,
  Wallet
} from "lucide-react";
import "./styles.css";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8080";
const WS_URL = import.meta.env.VITE_WS_URL ?? "ws://localhost:8080";
const MAP_URL = import.meta.env.VITE_MAP_SERVICE_URL ?? "http://localhost:8090";
const ASHGABAT_CENTER = { lat: 37.9405, lng: 58.381 };
const MAX_VISIBLE_CARS = 8;
const SEARCH_SECONDS = 15;
const MAP_TILE_CACHE = "taxi-map-tiles-v1";
const MAP_TILE_DB = "taxi-map-cache";
const MAP_TILE_STORE = "tiles";

type Stage = "locate" | "route" | "selecting" | "options" | "active";
type PointKind = "from" | "to";
type UserModel = { id: string; name: string; phone: string; role: string; bonusBalance?: number };
type Tariff = { id: string; name: string; base: number; perKm: number; perMin: number; minimum: number; imageUrl?: string };
type Point = { lat: number; lng: number; address: string };
type Order = {
  id: string;
  status: string;
  driverId?: string;
  tariffId: string;
  from: Point;
  to: Point;
  fare: number;
  distanceKm: number;
  durationMin: number;
};
type DriverLocation = { driverId: string; lat: number; lng: number; speedKmh: number };
type NearbyCar = { id: string; lat: number; lng: number; bearing: number };
type SheetDragState = { startY: number; currentY: number; dragging: boolean };

const addressBook = [
  { name: "8 мкр", lat: 37.9407, lng: 58.3807 },
  { name: "Беркарар", lat: 37.9488, lng: 58.3822 },
  { name: "Огузхан кочеси", lat: 37.9339, lng: 58.3794 },
  { name: "Парк Ылхам", lat: 37.9428, lng: 58.3718 },
  { name: "Пушкинский сквер", lat: 37.9369, lng: 58.3896 },
  { name: "Президентский дворец", lat: 37.9307, lng: 58.3784 },
  { name: "Ашхабад монумент", lat: 37.9452, lng: 58.3923 }
];

const fallbackTariffs: Tariff[] = [
  { id: "standard", name: "Standart", base: 7, perKm: 1.8, perMin: 1, minimum: 20 },
  { id: "comfort", name: "Comfort", base: 10, perKm: 2.5, perMin: 1.2, minimum: 30 },
  { id: "vip", name: "VIP", base: 15, perKm: 4, perMin: 1.5, minimum: 40 },
  { id: "courier", name: "Kuryer", base: 8, perKm: 2, perMin: 0.8, minimum: 25 }
];

const defaultServiceImages: Record<string, string> = {
  standard: "https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=240&q=70",
  comfort: "https://images.unsplash.com/photo-1549927681-0b673b8243ab?auto=format&fit=crop&w=240&q=70",
  vip: "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=240&q=70",
  courier: "https://images.unsplash.com/photo-1526367790999-0150786686a2?auto=format&fit=crop&w=240&q=70"
};

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("client_token") ?? "");
  const [user, setUser] = useState<UserModel | null>(() => read<UserModel>("client_user"));
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [selectedTariff, setSelectedTariff] = useState("standard");
  const [order, setOrder] = useState<Order | null>(null);
  const [driverLocation, setDriverLocation] = useState<DriverLocation | null>(null);
  const [stage, setStage] = useState<Stage>("locate");
  const [editingPoint, setEditingPoint] = useState<PointKind | null>(null);
  const [from, setFrom] = useState<Point | null>(null);
  const [to, setTo] = useState<Point | null>(null);
  const [comment, setComment] = useState("");
  const [searchSeconds, setSearchSeconds] = useState(SEARCH_SECONDS);
  const [nearbyCars, setNearbyCars] = useState<NearbyCar[]>([]);
  const [sheetCollapsed, setSheetCollapsed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const mapEl = useRef<HTMLDivElement | null>(null);
  const leaflet = useRef<L.Map | null>(null);
  const driverMarker = useRef<L.CircleMarker | null>(null);
  const fromMarker = useRef<L.Marker | null>(null);
  const toMarker = useRef<L.Marker | null>(null);
  const editMarker = useRef<L.Marker | null>(null);
  const routeLayer = useRef<L.Polyline | null>(null);
  const carMarkers = useRef<L.Marker[]>([]);

  const availableTariffs = tariffs.length > 0 ? tariffs : fallbackTariffs;
  const tariff = availableTariffs.find((item) => item.id === selectedTariff) ?? availableTariffs[0];
  const shownOrder = from && to ? order ?? demoOrder(from, to, tariff) : null;

  useEffect(() => {
    fetch(`${API_URL}/api/tariffs`).then((r) => r.json()).then(setTariffs).catch(reportError);
    syncMapManifest();
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    if (!mapEl.current || leaflet.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: false }).setView([ASHGABAT_CENTER.lat, ASHGABAT_CENTER.lng], 15);
    leaflet.current = map;
    addRealTileLayer(map);
    setTimeout(() => {
      map.invalidateSize();
      setMapReady(true);
    }, 180);
  }, [token, user]);

  useEffect(() => {
    if (!leaflet.current || !mapReady) return;
    drawRoutePins();
  }, [from, to, editingPoint, mapReady, stage]);

  useEffect(() => {
    if (!leaflet.current || !editingPoint) return;
    const map = leaflet.current;
    const handleMapClick = (event: L.LeafletMouseEvent) => updatePoint(editingPoint, event.latlng);
    map.on("click", handleMapClick);
    return () => {
      map.off("click", handleMapClick);
    };
  }, [editingPoint]);

  useEffect(() => {
    if (!token) return;
    const ws = new WebSocket(`${WS_URL}/ws?token=${encodeURIComponent(token)}`);
    ws.binaryType = "arraybuffer";
    ws.onmessage = (event) => {
      const { type, payload } = decodeFrame(event.data);
      if (type === 2) setDriverLocation(payload as DriverLocation);
      if (type === 4 || type === 5 || type === 6) {
        setOrder(payload as Order);
        setSearchSeconds(0);
        setStage("active");
      }
    };
    return () => ws.close();
  }, [token]);

  useEffect(() => {
    if (stage !== "active" || searchSeconds <= 0 || order?.status !== "searching") return;
    const timer = window.setInterval(() => setSearchSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [stage, searchSeconds, order?.status]);

  useEffect(() => {
    setSheetCollapsed(false);
  }, [stage]);

  useEffect(() => {
    drawNearbyCars();
  }, [nearbyCars, mapReady]);

  useEffect(() => {
    if (!leaflet.current || !driverLocation) return;
    const latLng: L.LatLngExpression = [driverLocation.lat, driverLocation.lng];
    if (!driverMarker.current) {
      driverMarker.current = L.circleMarker(latLng, { radius: 9, color: "#0f766e", fillColor: "#14b8a6", fillOpacity: 1, weight: 3 }).addTo(leaflet.current);
      return;
    }
    animateMarker(driverMarker.current, latLng);
  }, [driverLocation]);

  async function syncMapManifest() {
    try {
      const version = await fetch(`${MAP_URL}/api/map/version`).then((r) => r.json());
      const oldVersion = localStorage.getItem("map_version") ?? "";
      await fetch(`${MAP_URL}/api/map/manifest?region=turkmenistan`).then((r) => r.json());
      await fetch(`${MAP_URL}/api/map/delta?from=${encodeURIComponent(oldVersion)}&to=${encodeURIComponent(version.version)}`).then((r) => r.json());
      localStorage.setItem("map_version", version.version);
    } catch (error) {
      reportError(error);
    }
  }

  function drawRoutePins() {
    if (!leaflet.current) return;
    fromMarker.current?.remove();
    toMarker.current?.remove();
    editMarker.current?.remove();
    routeLayer.current?.remove();
    fromMarker.current = null;
    toMarker.current = null;
    editMarker.current = null;
    routeLayer.current = null;

    if (from && editingPoint !== "from") {
      fromMarker.current = L.marker([from.lat, from.lng], { icon: to ? pinIcon("A") : currentLocationIcon() }).addTo(leaflet.current);
    }
    if (to && editingPoint !== "to") {
      toMarker.current = L.marker([to.lat, to.lng], { icon: pinIcon("B") }).addTo(leaflet.current);
    }
    if (from && to) {
      routeLayer.current = L.polyline([[from.lat, from.lng], [to.lat, to.lng]], { color: "#0f766e", weight: 5, opacity: 0.86 }).addTo(leaflet.current);
      if (stage !== "selecting") {
        leaflet.current.fitBounds([[from.lat, from.lng], [to.lat, to.lng]], { paddingTopLeft: [44, 96], paddingBottomRight: [44, 330], maxZoom: 16 });
      }
    }
    if (editingPoint) {
      const point = editingPoint === "from" ? from : to;
      if (!point) return;
      editMarker.current = L.marker([point.lat, point.lng], { draggable: true, icon: pinIcon(editingPoint === "from" ? "A" : "B", true) }).addTo(leaflet.current);
      editMarker.current.on("dragend", () => {
        const next = editMarker.current?.getLatLng();
        if (next) updatePoint(editingPoint, next);
      });
      leaflet.current.setView([point.lat, point.lng], 16);
    }
  }

  function drawNearbyCars() {
    if (!leaflet.current || !mapReady) return;
    carMarkers.current.forEach((marker) => marker.remove());
    carMarkers.current = nearbyCars.slice(0, MAX_VISIBLE_CARS).map((car) => (
      L.marker([car.lat, car.lng], { icon: carIcon(car.bearing), keyboard: false }).addTo(leaflet.current!)
    ));
  }

  function updatePoint(kind: PointKind, latLng: L.LatLng) {
    const setter = kind === "from" ? setFrom : setTo;
    setter({
      lat: Number(latLng.lat.toFixed(6)),
      lng: Number(latLng.lng.toFixed(6)),
      address: addressFromPoint(latLng)
    });
  }

  async function locateUser() {
    const point = await currentPosition();
    setFrom(point);
    setStage("route");
    setEditingPoint(null);
    moveToPoint(point);
  }

  async function focusCurrentLocation() {
    const point = await currentPosition();
    setFrom(point);
    setEditingPoint(null);
    moveToPoint(point);
  }

  function moveToPoint(point: Point) {
    if (!leaflet.current) return;
    const map = leaflet.current;
    const target = L.latLng(point.lat, point.lng);
    const distanceMeters = map.distance(map.getCenter(), target);
    const duration = Math.min(2.1, Math.max(1.05, distanceMeters / 2600));
    map.panTo(target, { animate: true, duration, easeLinearity: 0.16 });
  }

  function startSelecting(kind: PointKind) {
    const center = leaflet.current?.getCenter();
    const fallbackPoint = kind === "from"
      ? from ?? (center ? pointFromLatLng(center) : { lat: ASHGABAT_CENTER.lat, lng: ASHGABAT_CENTER.lng, address: nearestAddress(ASHGABAT_CENTER.lat, ASHGABAT_CENTER.lng) })
      : to ?? (center ? pointFromLatLng(center) : { lat: ASHGABAT_CENTER.lat + 0.012, lng: ASHGABAT_CENTER.lng + 0.01, address: nearestAddress(ASHGABAT_CENTER.lat + 0.012, ASHGABAT_CENTER.lng + 0.01) });
    if (kind === "from" && !from) setFrom(fallbackPoint);
    if (kind === "to" && !to) setTo(fallbackPoint);
    setEditingPoint(kind);
    setStage("selecting");
  }

  function confirmPoint() {
    const nextStage = editingPoint === "to" && to ? "options" : "route";
    setEditingPoint(null);
    setStage(nextStage);
  }

  async function login(phone: string, otp: string) {
    await fetch(`${API_URL}/api/auth/otp/send`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ phone }) });
    const res = await fetch(`${API_URL}/api/auth/otp/verify`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ phone, otp }) });
    if (!res.ok) throw new Error("Неверный OTP");
    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    localStorage.setItem("client_token", data.token);
    localStorage.setItem("client_user", JSON.stringify(data.user));
  }

  async function createOrder() {
    if (!from || !to) return;
    const provisionalOrder = demoOrder(from, to, tariff);
    setOrder(provisionalOrder);
    setSearchSeconds(SEARCH_SECONDS);
    setNearbyCars(generateNearbyCars(from, to));
    setStage("active");
    try {
      const res = await fetch(`${API_URL}/api/orders`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ tariffId: selectedTariff, from, to, comment })
      });
      if (res.ok) setOrder(await res.json());
    } catch (error) {
      reportError(error);
    }
  }

  if (!token || !user) return <Login onLogin={login} />;

  return (
    <main className="app-shell">
      <div ref={mapEl} className="map" />
      <header className="app-bar">
        <h1>Такси</h1>
        <button className="plain-icon" title="Настройки"><Settings size={25} /></button>
      </header>

      {stage === "locate" && <StartLocateButton onLocate={focusCurrentLocation} />}
      {stage === "route" && from && <RouteSheet from={from} to={to} collapsed={sheetCollapsed} onCollapsedChange={setSheetCollapsed} onEditPoint={startSelecting} />}
      {stage === "selecting" && editingPoint && <PointPickerSheet point={editingPoint === "from" ? from : to} kind={editingPoint} collapsed={sheetCollapsed} onCollapsedChange={setSheetCollapsed} onConfirm={confirmPoint} />}
      {stage === "options" && from && to && (
        <OptionsSheet
          from={from}
          to={to}
          tariffs={availableTariffs}
          selectedTariff={selectedTariff}
          setSelectedTariff={setSelectedTariff}
          comment={comment}
          setComment={setComment}
          createOrder={createOrder}
          collapsed={sheetCollapsed}
          onCollapsedChange={setSheetCollapsed}
          onEditPoint={startSelecting}
        />
      )}
      {stage === "active" && shownOrder && <ActiveOrderSheet order={shownOrder} tariff={tariff} driverLocation={driverLocation} secondsLeft={searchSeconds} carsShown={nearbyCars.length} collapsed={sheetCollapsed} onCollapsedChange={setSheetCollapsed} />}
    </main>
  );
}

function StartLocateButton({ onLocate }: { onLocate: () => void }) {
  return (
    <button className="start-locate" title="Определить текущую локацию" onClick={onLocate}>
      <PlatformLocationIcon />
    </button>
  );
}

function PlatformLocationIcon() {
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? navigator.userAgent;
  const isApple = /iPhone|iPad|iPod|Mac/i.test(platform);
  if (isApple) {
    return (
      <svg className="platform-location-icon apple" viewBox="0 0 44 44" aria-hidden="true">
        <path d="M35.4 8.6 17.8 37.2l-3.2-13.8L4.2 17.1 35.4 8.6Z" />
      </svg>
    );
  }
  return (
    <svg className="platform-location-icon android" viewBox="0 0 44 44" aria-hidden="true">
      <path d="M22 5.8v5.4M22 32.8v5.4M5.8 22h5.4M32.8 22h5.4" />
      <circle cx="22" cy="22" r="10.2" />
      <circle cx="22" cy="22" r="3.8" />
    </svg>
  );
}

function RouteSheet({ from, to, collapsed, onCollapsedChange, onEditPoint }: { from: Point; to: Point | null; collapsed: boolean; onCollapsedChange: (value: boolean) => void; onEditPoint: (kind: PointKind) => void }) {
  return (
    <BottomSheet className="route-sheet" collapsed={collapsed} onCollapsedChange={onCollapsedChange}>
      <div className="field-row">
        <MapPin size={22} />
        <span>{from.address}</span>
        <button title="Изменить на карте" onClick={() => onEditPoint("from")}>Карта</button>
      </div>
      <div className="field-row muted">
        <Flag size={22} />
        <span>{to?.address ?? "Куда поедете?"}</span>
        <button title="Выбрать на карте" onClick={() => onEditPoint("to")}>Карта</button>
      </div>
    </BottomSheet>
  );
}

function PointPickerSheet({ point, kind, collapsed, onCollapsedChange, onConfirm }: { point: Point | null; kind: PointKind; collapsed: boolean; onCollapsedChange: (value: boolean) => void; onConfirm: () => void }) {
  return (
    <BottomSheet className="picker-sheet" collapsed={collapsed} onCollapsedChange={onCollapsedChange}>
      <div className="picker-title">
        {kind === "from" ? <MapPin size={24} /> : <Flag size={24} />}
        <strong>{kind === "from" ? "Текущий адрес" : "Адрес поездки"}</strong>
      </div>
      <p>{point?.address ?? "Точка на карте"}</p>
      <button className="primary blue" onClick={onConfirm}><Check size={22} /> Готово</button>
    </BottomSheet>
  );
}

function OptionsSheet(props: {
  from: Point;
  to: Point;
  tariffs: Tariff[];
  selectedTariff: string;
  setSelectedTariff: (id: string) => void;
  comment: string;
  setComment: (comment: string) => void;
  createOrder: () => void;
  collapsed: boolean;
  onCollapsedChange: (value: boolean) => void;
  onEditPoint: (kind: PointKind) => void;
}) {
  return (
    <BottomSheet className="options-sheet" collapsed={props.collapsed} onCollapsedChange={props.onCollapsedChange}>
      <div className="address-list">
        <div className="address-item"><b>A</b><span>{props.from.address}</span><button onClick={() => props.onEditPoint("from")}>Карта</button></div>
        <div className="address-item"><b>B</b><span>{props.to.address}</span><button onClick={() => props.onEditPoint("to")}>Карта</button></div>
      </div>
      <div className="tariff-strip">
        {props.tariffs.map((item) => (
          <button key={item.id} className={item.id === props.selectedTariff ? "tariff active" : "tariff"} onClick={() => props.setSelectedTariff(item.id)}>
            <ServiceImage tariff={item} />
            <span>{item.name}</span>
            <strong>{item.minimum.toFixed(1)} TMT</strong>
          </button>
        ))}
      </div>
      <label className="option-line">
        <MessageSquare size={24} />
        <input value={props.comment} onChange={(e) => props.setComment(e.target.value)} placeholder="Комментарий" />
      </label>
      <button className="primary blue" onClick={props.createOrder}>Заказать</button>
    </BottomSheet>
  );
}

function ActiveOrderSheet({ order, tariff, driverLocation, secondsLeft, carsShown, collapsed, onCollapsedChange }: { order: Order; tariff?: Tariff; driverLocation: DriverLocation | null; secondsLeft: number; carsShown: number; collapsed: boolean; onCollapsedChange: (value: boolean) => void }) {
  const searching = order.status === "searching";
  return (
    <BottomSheet className="active-sheet" collapsed={collapsed} onCollapsedChange={onCollapsedChange}>
      <div className="search-status">
        <Clock3 size={24} />
        <span>{searching ? "Поиск водителя" : "Водитель найден"}</span>
        <strong>{searching ? `${secondsLeft} сек` : order.status}</strong>
      </div>
      <strong className="price">{order.fare.toFixed(2)} TMT</strong>
      <div className="car-summary">
        <Car size={28} />
        <span>{searching ? `Машин рядом: ${Math.min(carsShown, MAX_VISIBLE_CARS)}` : "Nissan Maxima (2018)"}</span>
        <b><Star size={20} /> 4.9</b>
      </div>
      <div className="trip-stats">
        <Stat icon={<Navigation size={18} />} label="Маршрут" value={`${order.distanceKm.toFixed(2)} km`} />
        <Stat icon={<Clock3 size={18} />} label="Время" value={`${Math.ceil(order.durationMin)} min`} />
        <Stat icon={<Wallet size={18} />} label="Тариф" value={`${tariff?.perMin ?? 1}/min | ${tariff?.perKm ?? 1.8}/km`} />
        <Stat icon={<Car size={18} />} label="Скорость" value={`${Math.max(driverLocation?.speedKmh ?? 0, 0).toFixed(1)} km/h`} />
      </div>
      {!searching && (
        <div className="driver-summary">
          <strong>MUHAMMET<br />DB3167AH</strong>
          <a href="tel:+99365504164">+993 (65) 50-41-64</a>
        </div>
      )}
    </BottomSheet>
  );
}

function BottomSheet({ className, collapsed, onCollapsedChange, children }: { className: string; collapsed: boolean; onCollapsedChange: (value: boolean) => void; children: React.ReactNode }) {
  const [drag, setDrag] = useState<SheetDragState>({ startY: 0, currentY: 0, dragging: false });
  const dragRef = useRef<SheetDragState>({ startY: 0, currentY: 0, dragging: false });
  const moved = useRef(false);
  const deltaY = Math.max(-90, Math.min(190, drag.currentY - drag.startY));
  const dragOffset = collapsed ? Math.min(0, deltaY) : Math.max(0, deltaY);
  const style = drag.dragging ? { "--sheet-drag": `${dragOffset}px` } as React.CSSProperties : undefined;

  function finishDrag() {
    const finalDrag = dragRef.current;
    if (!finalDrag.dragging) return;
    const finalDelta = finalDrag.currentY - finalDrag.startY;
    if (finalDelta > 46) onCollapsedChange(true);
    if (finalDelta < -32) onCollapsedChange(false);
    const nextDrag = { startY: 0, currentY: 0, dragging: false };
    dragRef.current = nextDrag;
    setDrag(nextDrag);
  }

  return (
    <section
      className={`bottom-sheet ${className}${collapsed ? " collapsed" : ""}${drag.dragging ? " dragging" : ""}`}
      style={style}
      onPointerDown={(event) => {
        const target = event.target as HTMLElement;
        if (!target.closest(".grabber")) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        moved.current = false;
        const nextDrag = { startY: event.clientY, currentY: event.clientY, dragging: true };
        dragRef.current = nextDrag;
        setDrag(nextDrag);
      }}
      onPointerMove={(event) => {
        if (!dragRef.current.dragging) return;
        if (Math.abs(event.clientY - dragRef.current.startY) > 6) moved.current = true;
        const nextDrag = { ...dragRef.current, currentY: event.clientY };
        dragRef.current = nextDrag;
        setDrag(nextDrag);
      }}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <button
        className="grabber"
        aria-label={collapsed ? "Раскрыть" : "Скрыть"}
        onClick={() => {
          if (moved.current) {
            moved.current = false;
            return;
          }
          onCollapsedChange(!collapsed);
        }}
      />
      <div className="sheet-content">{children}</div>
    </section>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="stat">{icon}<span>{label}</span><i /><strong>{value}</strong></div>;
}

function ServiceImage({ tariff }: { tariff: Tariff }) {
  const imageUrl = tariff.imageUrl || defaultServiceImages[tariff.id];
  if (!imageUrl) return <Car size={25} />;
  return <img src={imageUrl} alt={tariff.name} onError={(e) => { e.currentTarget.style.display = "none"; }} />;
}

function Login({ onLogin }: { onLogin: (phone: string, otp: string) => Promise<void> }) {
  const [phone, setPhone] = useState("+99361000001");
  const [otp, setOtp] = useState("1234");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="login">
      <section className="login-panel">
        <div className="brand"><Phone size={22} /> Taxi TM</div>
        <label>Телефон<input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label>OTP<input value={otp} onChange={(e) => setOtp(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button className="primary blue" disabled={busy} onClick={async () => {
          setBusy(true);
          setError("");
          try { await onLogin(phone, otp); } catch (e) { setError(e instanceof Error ? e.message : "Ошибка входа"); } finally { setBusy(false); }
        }}>{busy ? "Входим..." : "Войти"}</button>
      </section>
    </main>
  );
}

function addRealTileLayer(map: L.Map) {
  const localTiles = cachedTileLayer(`${MAP_URL}/tiles/{z}/{x}/{y}.png`, {
    minZoom: 5,
    maxZoom: 19,
    attribution: "Taxi map"
  }).addTo(map);
  let fallbackAdded = false;
  localTiles.on("tileerror", () => {
    if (fallbackAdded) return;
    fallbackAdded = true;
    cachedTileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      minZoom: 5,
      maxZoom: 19,
      subdomains: ["a", "b", "c", "d"],
      attribution: "CARTO"
    }).addTo(map);
  });
}

function cachedTileLayer(urlTemplate: string, options: L.TileLayerOptions) {
  class CachedTileLayer extends L.TileLayer {
    createTile(coords: L.Coords, done: L.DoneCallback) {
      const tile = document.createElement("img");
      tile.alt = "";
      tile.decoding = "async";
      tile.crossOrigin = "anonymous";
      const url = this.getTileUrl(coords);

      loadCachedTile(url)
        .then((src) => {
          tile.onload = () => done();
          tile.onerror = () => done();
          tile.src = src;
        })
        .catch(() => {
          tile.onload = () => done();
          tile.onerror = () => done();
          tile.src = url;
        });

      return tile;
    }
  }

  return new CachedTileLayer(urlTemplate, options);
}

async function loadCachedTile(url: string) {
  const cachedBlob = await readTileBlob(url);
  if (cachedBlob) return URL.createObjectURL(cachedBlob);

  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Tile request failed: ${response.status}`);
  const blob = await response.blob();
  await writeTileBlob(url, blob, response.clone()).catch(reportError);
  return URL.createObjectURL(blob);
}

async function readTileBlob(url: string): Promise<Blob | null> {
  if ("caches" in window) {
    const cache = await caches.open(MAP_TILE_CACHE);
    const cached = await cache.match(url);
    if (cached) return cached.blob();
  }
  return readTileFromIndexedDb(url);
}

async function writeTileBlob(url: string, blob: Blob, response: Response) {
  if ("caches" in window) {
    const cache = await caches.open(MAP_TILE_CACHE);
    await cache.put(url, response);
    return;
  }
  await writeTileToIndexedDb(url, blob);
}

function openTileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MAP_TILE_DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(MAP_TILE_STORE);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function readTileFromIndexedDb(url: string): Promise<Blob | null> {
  if (!("indexedDB" in window)) return null;
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MAP_TILE_STORE, "readonly");
    const request = tx.objectStore(MAP_TILE_STORE).get(url);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
    tx.oncomplete = () => db.close();
  });
}

async function writeTileToIndexedDb(url: string, blob: Blob) {
  if (!("indexedDB" in window)) return;
  const db = await openTileDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MAP_TILE_STORE, "readwrite");
    tx.objectStore(MAP_TILE_STORE).put(blob, url);
    tx.onerror = () => reject(tx.error);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
  });
}

function pinIcon(label: string, active = false) {
  return L.divIcon({
    className: active ? "route-pin active-pin" : "route-pin",
    html: `<span>${label}</span>`,
    iconSize: [34, 42],
    iconAnchor: [17, 39]
  });
}

function currentLocationIcon() {
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? navigator.userAgent;
  const isApple = /iPhone|iPad|iPod|Mac/i.test(platform);
  return L.divIcon({
    className: isApple ? "current-location-marker apple" : "current-location-marker android",
    html: "<span><i></i></span>",
    iconSize: [42, 42],
    iconAnchor: [21, 21]
  });
}

function carIcon(bearing: number) {
  return L.divIcon({
    className: "car-marker",
    html: `<span style="transform: rotate(${bearing}deg)"><i></i></span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17]
  });
}

function currentPosition(): Promise<Point> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (point: Point) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      resolve(point);
    };
    const fallbackTimer = window.setTimeout(() => {
      finish({ lat: ASHGABAT_CENTER.lat, lng: ASHGABAT_CENTER.lng, address: nearestAddress(ASHGABAT_CENTER.lat, ASHGABAT_CENTER.lng) });
    }, 2800);
    if (!navigator.geolocation) {
      finish({ lat: ASHGABAT_CENTER.lat, lng: ASHGABAT_CENTER.lng, address: nearestAddress(ASHGABAT_CENTER.lat, ASHGABAT_CENTER.lng) });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        finish({ lat, lng, address: nearestAddress(lat, lng) });
      },
      () => finish({ lat: ASHGABAT_CENTER.lat, lng: ASHGABAT_CENTER.lng, address: nearestAddress(ASHGABAT_CENTER.lat, ASHGABAT_CENTER.lng) }),
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 }
    );
  });
}

function addressFromPoint(latLng: L.LatLng) {
  return nearestAddress(latLng.lat, latLng.lng);
}

function pointFromLatLng(latLng: L.LatLng): Point {
  return { lat: Number(latLng.lat.toFixed(6)), lng: Number(latLng.lng.toFixed(6)), address: addressFromPoint(latLng) };
}

function nearestAddress(lat: number, lng: number) {
  const nearest = addressBook.reduce((best, item) => {
    const distance = haversine(lat, lng, item.lat, item.lng);
    return distance < best.distance ? { name: item.name, distance } : best;
  }, { name: addressBook[0].name, distance: Number.POSITIVE_INFINITY });
  return nearest.name;
}

function generateNearbyCars(from: Point, to: Point): NearbyCar[] {
  const baseLat = (from.lat + to.lat) / 2;
  const baseLng = (from.lng + to.lng) / 2;
  return Array.from({ length: MAX_VISIBLE_CARS }, (_, index) => {
    const angle = (Math.PI * 2 * index) / MAX_VISIBLE_CARS;
    const radius = 0.003 + (index % 3) * 0.0017;
    return {
      id: `car_${index + 1}`,
      lat: Number((baseLat + Math.sin(angle) * radius).toFixed(6)),
      lng: Number((baseLng + Math.cos(angle) * radius).toFixed(6)),
      bearing: Math.round((angle * 180) / Math.PI + 35)
    };
  });
}

function demoOrder(from: Point, to: Point, tariff?: Tariff): Order {
  const distanceKm = haversine(from.lat, from.lng, to.lat, to.lng);
  const durationMin = Math.max(6, distanceKm / 32 * 60);
  return {
    id: "demo",
    status: "searching",
    tariffId: tariff?.id ?? "standard",
    from,
    to,
    fare: price(tariff, distanceKm, durationMin),
    distanceKm: round(distanceKm),
    durationMin: round(durationMin)
  };
}

function decodeFrame(data: ArrayBuffer) {
  const bytes = new Uint8Array(data);
  const text = new TextDecoder().decode(bytes.slice(1));
  return { type: bytes[0], payload: JSON.parse(text) };
}

function animateMarker(marker: L.CircleMarker, target: L.LatLngExpression) {
  const start = marker.getLatLng();
  const end = L.latLng(target);
  const started = performance.now();
  const duration = 700;
  function tick(now: number) {
    const p = Math.min(1, (now - started) / duration);
    marker.setLatLng([start.lat + (end.lat - start.lat) * p, start.lng + (end.lng - start.lng) * p]);
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function authHeaders(token: string) {
  return { ...jsonHeaders(), Authorization: `Bearer ${token}` };
}

function jsonHeaders() {
  return { "Content-Type": "application/json" };
}

function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}

function reportError(error: unknown) {
  console.error(error);
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function price(tariff: Tariff | undefined, km: number, min: number) {
  const selected = tariff ?? fallbackTariffs[0];
  return round(Math.max(selected.minimum, selected.base + km * selected.perKm + min * selected.perMin));
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

createRoot(document.getElementById("root")!).render(<App />);
