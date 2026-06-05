import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ArrowLeft, CalendarDays, Car, Clock3, Flag, Gauge, LocateFixed, MapPin, MessageSquare, Navigation, Phone, Plus, Settings, Star, Wallet, X } from "lucide-react";
import "./styles.css";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8080";
const WS_URL = import.meta.env.VITE_WS_URL ?? "ws://localhost:8080";
const MAP_URL = import.meta.env.VITE_MAP_SERVICE_URL ?? "http://localhost:8090";

type Stage = "route" | "options" | "active";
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
  const [stage, setStage] = useState<Stage>("route");
  const [routeMode, setRouteMode] = useState<"single" | "multi">("single");
  const [comment, setComment] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const mapEl = useRef<HTMLDivElement | null>(null);
  const leaflet = useRef<L.Map | null>(null);
  const driverMarker = useRef<L.CircleMarker | null>(null);
  const fromMarker = useRef<L.Marker | null>(null);
  const toMarker = useRef<L.Marker | null>(null);
  const routeLayer = useRef<L.Polyline | null>(null);

  const from = useMemo<Point>(() => ({ lat: 37.9339, lng: 58.3794, address: "98/2, Oguzhan (1957) köçesi" }), []);
  const to = useMemo<Point>(() => ({ lat: 37.9488, lng: 58.3822, address: "Berkarar söwda merkezi" }), []);

  useEffect(() => {
    fetch(`${API_URL}/api/tariffs`).then((r) => r.json()).then(setTariffs).catch(reportError);
    syncMapManifest();
  }, []);

  useEffect(() => {
    if (!mapEl.current || leaflet.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: false }).setView([37.9405, 58.381], 15);
    leaflet.current = map;
    addRealTileLayer(map);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    setTimeout(() => {
      map.invalidateSize();
      setMapReady(true);
    }, 180);
  }, []);

  useEffect(() => {
    if (!leaflet.current || !mapReady) return;
    drawRoutePins();
  }, [mapReady, stage, routeMode]);

  useEffect(() => {
    if (!token) return;
    const ws = new WebSocket(`${WS_URL}/ws?token=${encodeURIComponent(token)}`);
    ws.binaryType = "arraybuffer";
    ws.onmessage = (event) => {
      const { type, payload } = decodeFrame(event.data);
      if (type === 2) setDriverLocation(payload as DriverLocation);
      if (type === 4 || type === 5 || type === 6) {
        setOrder(payload as Order);
        setStage("active");
      }
    };
    return () => ws.close();
  }, [token]);

  useEffect(() => {
    if (!leaflet.current || !driverLocation) return;
    const latLng: L.LatLngExpression = [driverLocation.lat, driverLocation.lng];
    if (!driverMarker.current) {
      driverMarker.current = L.circleMarker(latLng, { radius: 9, color: "#2563eb", fillColor: "#4f5df6", fillOpacity: 1, weight: 3 }).addTo(leaflet.current);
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
    routeLayer.current?.remove();
    fromMarker.current = L.marker([from.lat, from.lng], { icon: pinIcon("1") }).addTo(leaflet.current);
    if (stage !== "route" || routeMode === "multi") {
      toMarker.current = L.marker([to.lat, to.lng], { icon: pinIcon("2") }).addTo(leaflet.current);
      routeLayer.current = L.polyline([[from.lat, from.lng], [to.lat, to.lng]], { color: "#4f5df6", weight: 5, opacity: 0.85 }).addTo(leaflet.current);
      leaflet.current.fitBounds([[from.lat, from.lng], [to.lat, to.lng]], { paddingTopLeft: [40, 90], paddingBottomRight: [40, 320], maxZoom: 16 });
    } else {
      leaflet.current.setView([from.lat, from.lng], 16);
    }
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
    const res = await fetch(`${API_URL}/api/orders`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ tariffId: selectedTariff, from, to, comment })
    });
    const nextOrder = await res.json();
    setOrder(nextOrder);
    setStage("active");
  }

  if (!token || !user) return <Login onLogin={login} />;

  const tariff = tariffs.find((item) => item.id === selectedTariff) ?? tariffs[0];
  const shownOrder = order ?? demoOrder(from, to, tariff);

  return (
    <main className="app-shell">
      <div ref={mapEl} className="map" />
      <header className="app-bar">
        <button className="square" title="Назад" onClick={() => stage === "active" ? setStage("options") : setRouteMode("single")}><ArrowLeft size={24} /></button>
        <h1>Такси</h1>
        <div className="bar-actions">
          <button className="plain-icon" title="Руль"><Gauge size={25} /></button>
          <button className="plain-icon" title="Настройки"><Settings size={25} /></button>
        </div>
      </header>
      <div className="map-actions left">
        <button title="Позвонить"><Phone size={22} /></button>
        <button title={routeMode === "single" ? "Добавить точку" : "Отменить точку"} onClick={() => setRouteMode(routeMode === "single" ? "multi" : "single")}>{routeMode === "single" ? <Navigation size={22} /> : <X size={22} />}</button>
      </div>
      <div className="map-actions right">
        <button title="Мое местоположение" onClick={() => leaflet.current?.setView([from.lat, from.lng], 16)}><LocateFixed size={24} /></button>
      </div>
      {stage === "route" && <RouteSheet from={from} routeMode={routeMode} onModeChange={setRouteMode} onContinue={() => setStage("options")} />}
      {stage === "options" && <OptionsSheet from={from} to={to} routeMode={routeMode} tariffs={tariffs} selectedTariff={selectedTariff} setSelectedTariff={setSelectedTariff} comment={comment} setComment={setComment} createOrder={createOrder} />}
      {stage === "active" && <ActiveOrderSheet order={shownOrder} tariff={tariff} driverLocation={driverLocation} />}
    </main>
  );
}

function RouteSheet({ from, routeMode, onModeChange, onContinue }: { from: Point; routeMode: "single" | "multi"; onModeChange: (mode: "single" | "multi") => void; onContinue: () => void }) {
  return (
    <section className="bottom-sheet route-sheet">
      <div className="grabber" />
      <h2>Заказ</h2>
      <div className="field-row">
        <MapPin size={22} />
        <span>{from.address}, Köpetdag etraby</span>
        <button>Карта</button>
      </div>
      <div className="field-row muted">
        <Flag size={22} />
        <span>{routeMode === "multi" ? "Berkarar söwda merkezi" : "Куда пойти?"}</span>
        <button>Карта</button>
      </div>
      <button className="primary blue" onClick={onContinue}>Продолжить</button>
      {routeMode === "single" && <button className="add-stop" onClick={() => onModeChange("multi")}><Plus size={18} /> Добавить точку</button>}
    </section>
  );
}

function OptionsSheet(props: {
  from: Point;
  to: Point;
  routeMode: "single" | "multi";
  tariffs: Tariff[];
  selectedTariff: string;
  setSelectedTariff: (id: string) => void;
  comment: string;
  setComment: (comment: string) => void;
  createOrder: () => void;
}) {
  return (
    <section className="bottom-sheet options-sheet">
      <div className="grabber" />
      <div className="address-list">
        <div className="address-item"><span className="minus">−</span><b>1</b><span>{props.from.address}, Köpetdag etraby</span><button>Карта</button></div>
        <div className="address-item"><span className="minus">−</span><b>2</b><span>{props.routeMode === "multi" ? props.to.address : "Не выбрано"}</span><button>Карта</button><button className="plus"><Plus size={18} /></button></div>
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
      <label className="option-line"><MessageSquare size={24} /><input value={props.comment} onChange={(e) => props.setComment(e.target.value)} placeholder="Комментарий" /><Navigation size={19} /></label>
      <button className="option-line"><CalendarDays size={24} /><span>Время заказа</span><strong>Сейчас</strong><Navigation size={19} /></button>
      <button className="primary blue" onClick={props.createOrder}>Сделать заказ</button>
    </section>
  );
}

function ActiveOrderSheet({ order, tariff, driverLocation }: { order: Order; tariff?: Tariff; driverLocation: DriverLocation | null }) {
  return (
    <section className="bottom-sheet active-sheet">
      <div className="grabber" />
      <h2>Заказ</h2>
      <strong className="price">{order.fare.toFixed(2)} TMT</strong>
      <div className="car-summary">
        <Car size={28} />
        <span>Nissan Maxima (2018)</span>
        <b><Star size={20} /> 4.9</b>
      </div>
      <div className="trip-stats">
        <Stat icon={<Clock3 size={18} />} label="Прошло время" value={`0:11 | ${Math.ceil(order.durationMin)}:${String(Math.round((order.durationMin % 1) * 60)).padStart(2, "0")}`} />
        <Stat icon={<Navigation size={18} />} label="Пройденный путь" value={`${order.distanceKm.toFixed(2)} km`} />
        <Stat icon={<Gauge size={18} />} label="Скорость" value={`${Math.max(driverLocation?.speedKmh ?? 68.94, 0).toFixed(2)} km/h`} />
        <Stat icon={<Wallet size={18} />} label="Манат" value={`${tariff?.perMin ?? 1.0}/min | ${tariff?.perKm ?? 1.8}/km`} />
      </div>
      <div className="driver-summary">
        <strong>MUHAMMET<br />DB3167AH</strong>
        <a href="tel:+99365504164">+993 (65) 50-41-64</a>
      </div>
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
  const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    minZoom: 5,
    maxZoom: 19,
    subdomains: ["a", "b", "c"],
    attribution: "OpenStreetMap"
  }).addTo(map);
  let fallbackAdded = false;
  osm.on("tileerror", () => {
    if (fallbackAdded) return;
    fallbackAdded = true;
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      minZoom: 5,
      maxZoom: 19,
      subdomains: ["a", "b", "c", "d"],
      attribution: "CARTO"
    }).addTo(map);
  });
}

function pinIcon(label: string) {
  return L.divIcon({
    className: "route-pin",
    html: `<span>${label}</span>`,
    iconSize: [34, 42],
    iconAnchor: [17, 39]
  });
}

function demoOrder(from: Point, to: Point, tariff?: Tariff): Order {
  return {
    id: "demo",
    status: "searching",
    tariffId: tariff?.id ?? "standard",
    from,
    to,
    fare: tariff?.minimum ?? 23.62,
    distanceKm: 4.97,
    durationMin: 5.4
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

createRoot(document.getElementById("root")!).render(<App />);
