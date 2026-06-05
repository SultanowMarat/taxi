import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Car, Check, Clock, MapPin, Navigation, Phone, Power, X } from "lucide-react";
import "./styles.css";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8080";
const WS_URL = import.meta.env.VITE_WS_URL ?? "ws://localhost:8080";
const MAP_URL = import.meta.env.VITE_MAP_SERVICE_URL ?? "http://localhost:8090";

type UserModel = { id: string; name: string; phone: string; car: string; plate: string; rating: number };
type Point = { lat: number; lng: number; address: string };
type Order = { id: string; status: string; fare: number; from: Point; to: Point; distanceKm: number; durationMin: number };
type Loc = { lat: number; lng: number };

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("driver_token") ?? "");
  const [user, setUser] = useState<UserModel | null>(() => read<UserModel>("driver_user"));
  const [online, setOnline] = useState(false);
  const [incoming, setIncoming] = useState<Order | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [countdown, setCountdown] = useState(15);
  const wsRef = useRef<WebSocket | null>(null);
  const location = useRef<Loc>({ lat: 37.956, lng: 58.34 });
  const mapEl = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const carMarker = useRef<L.CircleMarker | null>(null);
  const route = useRef<L.Polyline | null>(null);

  useEffect(() => {
    if (!mapEl.current || map.current) return;
    map.current = L.map(mapEl.current, { zoomControl: false }).setView([37.956, 58.34], 13);
    addRealTileLayer(map.current);
    L.control.zoom({ position: "bottomright" }).addTo(map.current);
    setTimeout(() => map.current?.invalidateSize(), 120);
    carMarker.current = L.circleMarker([location.current.lat, location.current.lng], { radius: 11, color: "#155e75", fillColor: "#06b6d4", fillOpacity: 1 }).addTo(map.current);
  }, []);

  useEffect(() => {
    if (!token || !online) {
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }
    const ws = new WebSocket(`${WS_URL}/ws?token=${encodeURIComponent(token)}`);
    ws.binaryType = "arraybuffer";
    ws.onmessage = (event) => {
      const { type, payload } = decodeFrame(event.data);
      if (type === 3) {
        setIncoming(payload as Order);
        setCountdown(15);
      }
      if (type === 4 || type === 5 || type === 6) {
        setOrder(payload as Order);
        setIncoming(null);
      }
    };
    wsRef.current = ws;
    const timer = setInterval(() => sendLocation(), 1600);
    return () => {
      clearInterval(timer);
      ws.close();
    };
  }, [token, online]);

  useEffect(() => {
    if (!incoming) return;
    const timer = setInterval(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [incoming]);

  useEffect(() => {
    if (!incoming || countdown > 0) return;
    decline(incoming.id);
  }, [countdown, incoming]);

  async function login(phone: string, otp: string) {
    await fetch(`${API_URL}/api/auth/otp/send`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ phone }) });
    const res = await fetch(`${API_URL}/api/auth/otp/verify`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ phone, otp }) });
    if (!res.ok) throw new Error("Неверный OTP");
    const data = await res.json();
    setToken(data.token);
    setUser(data.user);
    localStorage.setItem("driver_token", data.token);
    localStorage.setItem("driver_user", JSON.stringify(data.user));
  }

  async function toggleOnline() {
    const next = !online;
    setOnline(next);
    await fetch(`${API_URL}/api/drivers/online`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ online: next, ...location.current })
    });
  }

  function sendLocation() {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    location.current = {
      lat: location.current.lat + 0.00024,
      lng: location.current.lng + 0.00018
    };
    carMarker.current?.setLatLng([location.current.lat, location.current.lng]);
    wsRef.current.send(encodeFrame(1, { lat: location.current.lat, lng: location.current.lng, timestampMs: Date.now() }));
  }

  async function accept(id: string) {
    const res = await fetch(`${API_URL}/api/orders/${id}/accept`, { method: "POST", headers: authHeaders(token) });
    setOrder(await res.json());
    setIncoming(null);
    drawRoute();
  }

  async function decline(id: string) {
    await fetch(`${API_URL}/api/orders/${id}/decline`, { method: "POST", headers: authHeaders(token) });
    setIncoming(null);
  }

  async function setStatus(status: string) {
    if (!order) return;
    const res = await fetch(`${API_URL}/api/orders/${order.id}/status`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ status })
    });
    setOrder(await res.json());
  }

  function drawRoute() {
    if (!map.current || !incoming) return;
    route.current?.remove();
    route.current = L.polyline([[location.current.lat, location.current.lng], [incoming.from.lat, incoming.from.lng], [incoming.to.lat, incoming.to.lng]], { color: "#111827", weight: 4, dashArray: "10 8" }).addTo(map.current);
  }

  if (!token || !user) return <Login onLogin={login} />;

  return (
    <main className="app-shell">
      <div className="map" ref={mapEl} />
      <header className="top-card">
        <div>
          <strong>{user.name}</strong>
          <span>{user.car} · {user.plate}</span>
        </div>
        <button className={online ? "power online" : "power"} onClick={toggleOnline} title="Онлайн"><Power size={21} /></button>
      </header>
      <section className="work-panel">
        <div className="metric">
          <span>Статус</span>
          <strong>{online ? "На линии" : "Оффлайн"}</strong>
        </div>
        <div className="metric">
          <span>Заказ</span>
          <strong>{order ? statusLabel(order.status) : "Свободен"}</strong>
        </div>
        {order && (
          <div className="order-card">
            <div><MapPin size={17} /> {order.from.address}</div>
            <div><Navigation size={17} /> {order.to.address}</div>
            <strong>{order.fare} TMT</strong>
            <div className="actions">
              <button onClick={() => setStatus("arrived")}>Arrived</button>
              <button onClick={() => setStatus("started")}>Start</button>
              <button onClick={() => setStatus("completed")}>Complete</button>
            </div>
          </div>
        )}
      </section>
      {incoming && (
        <section className="incoming">
          <div className="incoming-card">
            <div className="timer"><Clock size={18} /> {countdown}s</div>
            <h1>Новый заказ</h1>
            <p>{incoming.from.address}</p>
            <p>{incoming.to.address}</p>
            <strong>{incoming.fare} TMT · {incoming.distanceKm} км</strong>
            <div className="modal-actions">
              <button className="decline" onClick={() => decline(incoming.id)}><X size={20} /> Decline</button>
              <button className="accept" onClick={() => accept(incoming.id)}><Check size={20} /> Accept</button>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

function Login({ onLogin }: { onLogin: (phone: string, otp: string) => Promise<void> }) {
  const [phone, setPhone] = useState("+99361000002");
  const [otp, setOtp] = useState("1234");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="login">
      <section className="login-panel">
        <div className="brand"><Car size={24} /> Taxi TM Driver</div>
        <label>Телефон<input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label>OTP<input value={otp} onChange={(e) => setOtp(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy} onClick={async () => {
          setBusy(true);
          setError("");
          try { await onLogin(phone, otp); } catch (e) { setError(e instanceof Error ? e.message : "Ошибка входа"); } finally { setBusy(false); }
        }}><Phone size={18} /> {busy ? "Входим..." : "Войти"}</button>
      </section>
    </main>
  );
}

function encodeFrame(type: number, payload: unknown) {
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const out = new Uint8Array(body.length + 1);
  out[0] = type;
  out.set(body, 1);
  return out;
}

function decodeFrame(data: ArrayBuffer) {
  const bytes = new Uint8Array(data);
  return { type: bytes[0], payload: JSON.parse(new TextDecoder().decode(bytes.slice(1))) };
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

function statusLabel(status: string) {
  return ({ accepted: "Еду к клиенту", arrived: "Ожидание клиента", started: "В поездке", completed: "Завершено" } as Record<string, string>)[status] ?? status;
}

createRoot(document.getElementById("root")!).render(<App />);
