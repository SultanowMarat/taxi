import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BarChart3, Calendar, Car, Gauge, ImagePlus, MessageSquare, Plus, Power, Receipt, Save, Search, Settings, Users, X } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import "./styles.css";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8080";

type Tab = "dashboard" | "services" | "drivers" | "clients" | "reviews" | "orders";
type FormKind = "service" | "driver" | "client" | "review";
type Driver = { id: string; name: string; phone: string; car?: string; plate?: string; rating?: number; online?: boolean; active: boolean };
type Client = { id: string; name: string; phone: string; birthDate?: string; notes?: string; bonusBalance?: number; active: boolean; orderCount: number; lastOrderId?: string; lastOrderAt?: string };
type Order = { id: string; status: string; clientId: string; driverId?: string; tariffId: string; fare: number; distanceKm: number; durationMin: number; createdAt: string };
type Service = { id: string; name: string; base: number; perKm: number; perMin: number; minimum: number; imageUrl?: string };
type Promo = { code: string; discount: string; activations: number };
type Review = { id: string; orderId: string; clientId: string; clientName?: string; clientPhone?: string; driverId: string; driverName?: string; driverPhone?: string; rating: number; text: string; status: string; createdAt: string };
type Stats = { activeOrders: number; completedOrders: number; revenue: number; drivers: number };

const emptyService: Service = { id: "", name: "", base: 0, perKm: 0, perMin: 0, minimum: 0, imageUrl: "" };
const emptyDriver: Driver = { id: "", name: "", phone: "", car: "", plate: "", rating: 5, online: false, active: true };
const emptyClient: Client = { id: "", name: "", phone: "", birthDate: "", notes: "", bonusBalance: 0, active: true, orderCount: 0 };
const emptyReview: Review = { id: "", orderId: "", clientId: "client_1", driverId: "driver_1", rating: 5, text: "", status: "pending", createdAt: "" };

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("admin_token") ?? "");
  const [tab, setTab] = useState<Tab>("dashboard");
  const [form, setForm] = useState<FormKind | null>(null);
  const [stats, setStats] = useState<Stats>({ activeOrders: 0, completedOrders: 0, revenue: 0, drivers: 0 });
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [query, setQuery] = useState("");
  const [serviceDraft, setServiceDraft] = useState<Service>(emptyService);
  const [driverDraft, setDriverDraft] = useState<Driver>(emptyDriver);
  const [clientDraft, setClientDraft] = useState<Client>(emptyClient);
  const [reviewDraft, setReviewDraft] = useState<Review>(emptyReview);

  useEffect(() => {
    if (!token) return;
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [token]);

  async function load() {
    const headers = authHeaders(token);
    const [statsData, driverData, clientData, orderData, serviceData, promoData, reviewData] = await Promise.all([
      fetch(`${API_URL}/api/admin/stats`, { headers }).then((r) => r.json()),
      fetch(`${API_URL}/api/drivers`, { headers }).then((r) => r.json()),
      fetch(`${API_URL}/api/admin/clients`, { headers }).then((r) => r.json()),
      fetch(`${API_URL}/api/orders`, { headers }).then((r) => r.json()),
      fetch(`${API_URL}/api/admin/services`, { headers }).then((r) => r.json()),
      fetch(`${API_URL}/api/promos`, { headers }).then((r) => r.json()),
      fetch(`${API_URL}/api/admin/reviews`, { headers }).then((r) => r.json())
    ]);
    setStats(statsData);
    setDrivers(driverData);
    setClients(clientData);
    setOrders(orderData);
    setServices(serviceData);
    setPromos(promoData);
    setReviews(reviewData);
  }

  async function login(login: string, password: string) {
    const res = await fetch(`${API_URL}/api/admin/login`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ login, password }) });
    if (!res.ok) throw new Error("Неверный логин или пароль");
    const data = await res.json();
    localStorage.setItem("admin_token", data.token);
    setToken(data.token);
  }

  async function saveService() {
    const isEdit = services.some((item) => item.id === serviceDraft.id);
    const url = isEdit ? `${API_URL}/api/admin/services/${serviceDraft.id}` : `${API_URL}/api/admin/services`;
    await fetch(url, { method: isEdit ? "PUT" : "POST", headers: authHeaders(token), body: JSON.stringify(serviceDraft) });
    closeForm();
    await load();
  }

  async function saveDriver() {
    const isEdit = drivers.some((item) => item.id === driverDraft.id);
    const url = isEdit ? `${API_URL}/api/admin/drivers/${driverDraft.id}` : `${API_URL}/api/admin/drivers`;
    await fetch(url, { method: isEdit ? "PUT" : "POST", headers: authHeaders(token), body: JSON.stringify(driverDraft) });
    closeForm();
    await load();
  }

  async function saveClient() {
    const isEdit = clients.some((item) => item.id === clientDraft.id);
    const url = isEdit ? `${API_URL}/api/admin/clients/${clientDraft.id}` : `${API_URL}/api/admin/clients`;
    await fetch(url, { method: isEdit ? "PUT" : "POST", headers: authHeaders(token), body: JSON.stringify(clientDraft) });
    closeForm();
    await load();
  }

  async function saveReview() {
    const isEdit = reviews.some((item) => item.id === reviewDraft.id);
    const url = isEdit ? `${API_URL}/api/admin/reviews/${reviewDraft.id}` : `${API_URL}/api/admin/reviews`;
    await fetch(url, { method: isEdit ? "PUT" : "POST", headers: authHeaders(token), body: JSON.stringify(reviewDraft) });
    closeForm();
    await load();
  }

  async function setDriverActive(driver: Driver, active: boolean) {
    await fetch(`${API_URL}/api/admin/drivers/${driver.id}/status`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ active, online: active ? driver.online : false })
    });
    await load();
  }

  function openService(service?: Service) {
    setServiceDraft(service ?? emptyService);
    setForm("service");
  }

  function openDriver(driver?: Driver) {
    setDriverDraft(driver ?? emptyDriver);
    setForm("driver");
  }

  function openClient(client?: Client) {
    setClientDraft(client ?? emptyClient);
    setForm("client");
  }

  function openReview(review?: Review) {
    setReviewDraft(review ?? emptyReview);
    setForm("review");
  }

  function openClientFromReview(review: Review) {
    openClient(clients.find((client) => client.id === review.clientId));
  }

  function openDriverFromReview(review: Review) {
    openDriver(drivers.find((driver) => driver.id === review.driverId));
  }

  function closeForm() {
    setForm(null);
    setServiceDraft(emptyService);
    setDriverDraft(emptyDriver);
    setClientDraft(emptyClient);
    setReviewDraft(emptyReview);
  }

  const q = query.toLowerCase();
  const filteredOrders = useMemo(() => orders.filter((item) => `${item.id} ${item.status} ${item.driverId ?? ""} ${item.clientId}`.toLowerCase().includes(q)), [orders, q]);
  const filteredServices = useMemo(() => services.filter((item) => `${item.name} ${item.id}`.toLowerCase().includes(q)), [services, q]);
  const filteredDrivers = useMemo(() => drivers.filter((item) => `${item.name} ${item.phone} ${item.car ?? ""} ${item.plate ?? ""}`.toLowerCase().includes(q)), [drivers, q]);
  const filteredClients = useMemo(() => clients.filter((item) => `${item.name} ${item.phone} ${item.birthDate ?? ""}`.toLowerCase().includes(q)), [clients, q]);
  const filteredReviews = useMemo(() => reviews.filter((item) => `${item.text} ${item.clientPhone ?? ""} ${item.driverPhone ?? ""}`.toLowerCase().includes(q)), [reviews, q]);
  const chartData = useMemo(() => [
    { name: "active", value: stats.activeOrders },
    { name: "done", value: stats.completedOrders },
    { name: "drivers", value: stats.drivers },
    { name: "revenue", value: stats.revenue }
  ], [stats]);

  if (!token) return <Login onLogin={login} />;

  return (
    <main className="admin-shell">
      <aside className="sidebar">
        <div className="logo"><Gauge size={22} /> Taxi TM</div>
        <Nav tab={tab} id="dashboard" icon={<BarChart3 size={18} />} label="Dashboard" setTab={setTab} />
        <Nav tab={tab} id="services" icon={<Settings size={18} />} label="Услуги" setTab={setTab} />
        <Nav tab={tab} id="drivers" icon={<Car size={18} />} label="Водители" setTab={setTab} />
        <Nav tab={tab} id="clients" icon={<Users size={18} />} label="Клиенты" setTab={setTab} />
        <Nav tab={tab} id="reviews" icon={<MessageSquare size={18} />} label="Отзывы" setTab={setTab} />
        <Nav tab={tab} id="orders" icon={<Receipt size={18} />} label="Заказы" setTab={setTab} />
      </aside>
      <section className="content">
        <header className="page-header">
          <div>
            <h1>{titleFor(tab)}</h1>
            <p>Управление операциями, услугами, водителями, клиентами и отзывами.</p>
          </div>
          <label className="search"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск" /></label>
        </header>
        {tab === "dashboard" && <Dashboard stats={stats} chartData={chartData} promos={promos} />}
        {tab === "services" && <Services services={filteredServices} openService={openService} />}
        {tab === "drivers" && <Drivers drivers={filteredDrivers} openDriver={openDriver} setActive={setDriverActive} />}
        {tab === "clients" && <Clients clients={filteredClients} openClient={openClient} />}
        {tab === "reviews" && <Reviews reviews={filteredReviews} openReview={openReview} openClient={openClientFromReview} openDriver={openDriverFromReview} />}
        {tab === "orders" && <Orders orders={filteredOrders} />}
      </section>
      {form === "service" && <Modal title={serviceDraft.id ? "Редактировать услугу" : "Создать услугу"} onClose={closeForm}><ServiceForm draft={serviceDraft} setDraft={setServiceDraft} save={saveService} /></Modal>}
      {form === "driver" && <Modal title={driverDraft.id ? "Редактировать водителя" : "Создать водителя"} onClose={closeForm}><DriverForm draft={driverDraft} setDraft={setDriverDraft} save={saveDriver} /></Modal>}
      {form === "client" && <Modal title={clientDraft.id ? "Редактировать клиента" : "Создать клиента"} onClose={closeForm}><ClientForm draft={clientDraft} setDraft={setClientDraft} save={saveClient} /></Modal>}
      {form === "review" && <Modal title={reviewDraft.id ? "Редактировать отзыв" : "Создать отзыв"} onClose={closeForm}><ReviewForm draft={reviewDraft} setDraft={setReviewDraft} save={saveReview} /></Modal>}
    </main>
  );
}

function Nav({ tab, id, icon, label, setTab }: { tab: Tab; id: Tab; icon: React.ReactNode; label: string; setTab: (tab: Tab) => void }) {
  return <button className={tab === id ? "nav active" : "nav"} onClick={() => setTab(id)}>{icon} {label}</button>;
}

function Dashboard({ stats, chartData, promos }: { stats: Stats; chartData: Array<{ name: string; value: number }>; promos: Promo[] }) {
  return (
    <>
      <section className="metrics">
        <Metric icon={<Receipt />} label="Активные заказы" value={stats.activeOrders} />
        <Metric icon={<Users />} label="Завершено" value={stats.completedOrders} />
        <Metric icon={<Car />} label="Водители онлайн" value={stats.drivers} />
        <Metric icon={<Gauge />} label="Выручка" value={`${stats.revenue} TMT`} />
      </section>
      <section className="grid">
        <div className="panel wide">
          <h2>Пульс платформы</h2>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Area dataKey="value" stroke="#0f766e" fill="#99f6e4" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="panel">
          <h2>Промокоды</h2>
          <div className="list">{promos.map((p) => <div key={p.code}><strong>{p.code}</strong><span>{p.discount} · {p.activations}</span></div>)}</div>
        </div>
      </section>
    </>
  );
}

function Services({ services, openService }: { services: Service[]; openService: (service?: Service) => void }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>Услуги</h2><button className="primary inline" onClick={() => openService()}><Plus size={18} /> Создать услугу</button></div>
      <table>
        <thead><tr><th>Фото</th><th>Название</th><th>Подача</th><th>Цена за км</th><th>Цена за минуту</th><th>Минимальная цена</th><th></th></tr></thead>
        <tbody>{services.map((s) => <tr key={s.id}><td>{s.imageUrl ? <img className="service-thumb" src={s.imageUrl} alt={s.name} /> : <span className="image-empty"><Car size={16} /></span>}</td><td>{s.name}</td><td>{s.base} TMT</td><td>{s.perKm} TMT</td><td>{s.perMin} TMT</td><td>{s.minimum} TMT</td><td><button className="small" onClick={() => openService(s)}>Редактировать</button></td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Drivers({ drivers, openDriver, setActive }: { drivers: Driver[]; openDriver: (driver?: Driver) => void; setActive: (driver: Driver, active: boolean) => void }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>Водители</h2><button className="primary inline" onClick={() => openDriver()}><Plus size={18} /> Создать водителя</button></div>
      <table>
        <thead><tr><th>Имя</th><th>Телефон</th><th>Авто</th><th>Рейтинг</th><th>Статус</th><th></th></tr></thead>
        <tbody>{drivers.map((d) => <tr key={d.id} onDoubleClick={() => openDriver(d)}><td>{d.name}</td><td>{d.phone}</td><td>{d.car} · {d.plate}</td><td>{d.rating}</td><td><span className={d.active ? "badge ok" : "badge danger"}>{d.active ? (d.online ? "online" : "active") : "disabled"}</span></td><td className="row-actions"><button className="small" onClick={() => openDriver(d)}>Редактировать</button><button className={d.active ? "small danger" : "small"} onClick={() => setActive(d, !d.active)}><Power size={14} /> {d.active ? "Отключить" : "Включить"}</button></td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Clients({ clients, openClient }: { clients: Client[]; openClient: (client?: Client) => void }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>Клиенты</h2><button className="primary inline" onClick={() => openClient()}><Plus size={18} /> Создать клиента</button></div>
      <table>
        <thead><tr><th>Имя</th><th>Телефон</th><th>Дата рождения</th><th>Заказов</th><th>Последний заказ</th><th>Бонусы</th><th></th></tr></thead>
        <tbody>{clients.map((c) => <tr key={c.id} onDoubleClick={() => openClient(c)}><td>{c.name}</td><td>{c.phone}</td><td>{c.birthDate || "-"}</td><td>{c.orderCount}</td><td>{c.lastOrderId || "-"}</td><td>{c.bonusBalance ?? 0}</td><td><button className="small" onClick={() => openClient(c)}>Редактировать</button></td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Reviews({ reviews, openReview, openClient, openDriver }: { reviews: Review[]; openReview: (review?: Review) => void; openClient: (review: Review) => void; openDriver: (review: Review) => void }) {
  return (
    <section className="panel">
      <div className="panel-head"><h2>Отзывы</h2><button className="primary inline" onClick={() => openReview()}><Plus size={18} /> Создать отзыв</button></div>
      <table>
        <thead><tr><th>Оценка</th><th>Клиент</th><th>Водитель</th><th>Текст</th><th>Статус</th><th></th></tr></thead>
        <tbody>{reviews.map((r) => <tr key={r.id}><td>{r.rating}</td><td className="link-cell" onDoubleClick={() => openClient(r)}>{r.clientPhone || r.clientId}<br /><span>{r.clientName}</span></td><td className="link-cell" onDoubleClick={() => openDriver(r)}>{r.driverPhone || r.driverId}<br /><span>{r.driverName}</span></td><td className="text-cell">{r.text}</td><td><span className={r.status === "published" ? "badge ok" : "badge"}>{r.status}</span></td><td><button className="small" onClick={() => openReview(r)}>Редактировать</button></td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Orders({ orders }: { orders: Order[] }) {
  return (
    <section className="panel">
      <h2>Заказы</h2>
      <table>
        <thead><tr><th>ID</th><th>Статус</th><th>Клиент</th><th>Водитель</th><th>Услуга</th><th>Сумма</th><th>Дистанция</th></tr></thead>
        <tbody>{orders.map((o) => <tr key={o.id}><td>{o.id}</td><td><span className="badge ok">{o.status}</span></td><td>{o.clientId}</td><td>{o.driverId ?? "searching"}</td><td>{o.tariffId}</td><td>{o.fare} TMT</td><td>{o.distanceKm} км</td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="modal-backdrop">
      <section className="modal">
        <header className="modal-head"><h2>{title}</h2><button className="icon-only" onClick={onClose} title="Закрыть"><X size={20} /></button></header>
        {children}
      </section>
    </div>
  );
}

function ServiceForm({ draft, setDraft, save }: { draft: Service; setDraft: (v: Service) => void; save: () => void }) {
  async function pickImage(file?: File) {
    if (!file) return;
    const imageUrl = await fileToDataURL(file);
    setDraft({ ...draft, imageUrl });
  }

  return <div className="form-grid">
    <label>Название<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
    <label>Подача<input type="number" value={draft.base} onChange={(e) => setDraft({ ...draft, base: Number(e.target.value) })} /></label>
    <label>Цена за км<input type="number" value={draft.perKm} onChange={(e) => setDraft({ ...draft, perKm: Number(e.target.value) })} /></label>
    <label>Цена за минуту<input type="number" value={draft.perMin} onChange={(e) => setDraft({ ...draft, perMin: Number(e.target.value) })} /></label>
    <label>Минимальная цена<input type="number" value={draft.minimum} onChange={(e) => setDraft({ ...draft, minimum: Number(e.target.value) })} /></label>
    <label>URL фото<input value={draft.imageUrl ?? ""} onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })} /></label>
    <label className="wide-field image-picker">
      <span><ImagePlus size={16} /> Фото услуги</span>
      <input type="file" accept="image/*" onChange={(e) => pickImage(e.target.files?.[0])} />
      {draft.imageUrl && <img className="service-preview" src={draft.imageUrl} alt="Фото услуги" />}
    </label>
    <button className="primary wide-field" onClick={save}><Save size={18} /> Сохранить</button>
  </div>;
}

function DriverForm({ draft, setDraft, save }: { draft: Driver; setDraft: (v: Driver) => void; save: () => void }) {
  return <div className="form-grid">
    <label>Имя<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
    <label>Телефон<input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></label>
    <label>Авто<input value={draft.car ?? ""} onChange={(e) => setDraft({ ...draft, car: e.target.value })} /></label>
    <label>Номер<input value={draft.plate ?? ""} onChange={(e) => setDraft({ ...draft, plate: e.target.value })} /></label>
    <label>Рейтинг<input type="number" value={draft.rating ?? 5} onChange={(e) => setDraft({ ...draft, rating: Number(e.target.value) })} /></label>
    <label>Активен<select value={draft.active ? "true" : "false"} onChange={(e) => setDraft({ ...draft, active: e.target.value === "true" })}><option value="true">Да</option><option value="false">Нет</option></select></label>
    <button className="primary wide-field" onClick={save}><Save size={18} /> Сохранить</button>
  </div>;
}

function ClientForm({ draft, setDraft, save }: { draft: Client; setDraft: (v: Client) => void; save: () => void }) {
  return <div className="form-grid">
    <label>Имя<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
    <label>Телефон<input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></label>
    <label><span><Calendar size={14} /> Дата рождения</span><input type="date" value={draft.birthDate ?? ""} onChange={(e) => setDraft({ ...draft, birthDate: e.target.value })} /></label>
    <label>Бонусы<input type="number" value={draft.bonusBalance ?? 0} onChange={(e) => setDraft({ ...draft, bonusBalance: Number(e.target.value) })} /></label>
    <label>Активен<select value={draft.active ? "true" : "false"} onChange={(e) => setDraft({ ...draft, active: e.target.value === "true" })}><option value="true">Да</option><option value="false">Нет</option></select></label>
    <label className="wide-field">Примечание<textarea value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
    <button className="primary wide-field" onClick={save}><Save size={18} /> Сохранить</button>
  </div>;
}

function ReviewForm({ draft, setDraft, save }: { draft: Review; setDraft: (v: Review) => void; save: () => void }) {
  return <div className="form-grid">
    <label>Order ID<input value={draft.orderId} onChange={(e) => setDraft({ ...draft, orderId: e.target.value })} /></label>
    <label>Client ID<input value={draft.clientId} onChange={(e) => setDraft({ ...draft, clientId: e.target.value })} /></label>
    <label>Driver ID<input value={draft.driverId} onChange={(e) => setDraft({ ...draft, driverId: e.target.value })} /></label>
    <label>Оценка<input type="number" value={draft.rating} onChange={(e) => setDraft({ ...draft, rating: Number(e.target.value) })} /></label>
    <label>Статус<input value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })} /></label>
    <label className="wide-field">Текст<textarea value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></label>
    <button className="primary wide-field" onClick={save}><Save size={18} /> Сохранить</button>
  </div>;
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return <div className="metric"><div>{icon}</div><span>{label}</span><strong>{value}</strong></div>;
}

function Login({ onLogin }: { onLogin: (login: string, password: string) => Promise<void> }) {
  const [login, setLogin] = useState("admin@taxi.tm");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");
  return (
    <main className="login">
      <section className="login-panel">
        <div className="logo"><Gauge size={22} /> Taxi TM Admin</div>
        <label>Логин<input value={login} onChange={(e) => setLogin(e.target.value)} /></label>
        <label>Пароль<input value={password} type="password" onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button className="primary" onClick={async () => {
          setError("");
          try { await onLogin(login, password); } catch (e) { setError(e instanceof Error ? e.message : "Ошибка входа"); }
        }}>Войти</button>
      </section>
    </main>
  );
}

function titleFor(tab: Tab) {
  return ({ dashboard: "Операционная панель", services: "Услуги", drivers: "Водители", clients: "Клиенты", reviews: "Отзывы", orders: "Заказы" } as Record<Tab, string>)[tab];
}

function authHeaders(token: string) {
  return { ...jsonHeaders(), Authorization: `Bearer ${token}` };
}

function jsonHeaders() {
  return { "Content-Type": "application/json" };
}

function fileToDataURL(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

createRoot(document.getElementById("root")!).render(<App />);
