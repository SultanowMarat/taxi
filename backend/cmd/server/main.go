package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/redis/go-redis/v9"
)

const (
	roleClient = "client"
	roleDriver = "driver"
	roleAdmin  = "admin"

	msgLocationUpdate = 1
	msgDriverLocation = 2
	msgIncomingOrder  = 3
	msgOrderAssigned  = 4
	msgOrderStatus    = 5
	msgOrderCompleted = 6
)

type appState struct {
	mu          sync.Mutex
	users       map[string]User
	usersByPhone map[string]string
	tariffs     []Tariff
	promos      []Promo
	reviews     map[string]Review
	orders      map[string]Order
	driverLocs  map[string]DriverLocation
	ws          map[string]*wsClient
	redis       *redis.Client
	log         *AsyncLogger
}

type User struct {
	ID           string  `json:"id"`
	Phone        string  `json:"phone"`
	Role         string  `json:"role"`
	Name         string  `json:"name"`
	Car          string  `json:"car,omitempty"`
	Plate        string  `json:"plate,omitempty"`
	Rating       float64 `json:"rating,omitempty"`
	BonusBalance int     `json:"bonusBalance,omitempty"`
	Online       bool    `json:"online,omitempty"`
	Active       bool    `json:"active"`
	BirthDate    string  `json:"birthDate,omitempty"`
	Notes        string  `json:"notes,omitempty"`
}

type Tariff struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Base     float64 `json:"base"`
	PerKm    float64 `json:"perKm"`
	PerMin   float64 `json:"perMin"`
	Minimum  float64 `json:"minimum"`
	ImageURL string  `json:"imageUrl,omitempty"`
}

type Promo struct {
	Code        string `json:"code"`
	Discount    string `json:"discount"`
	Activations int    `json:"activations"`
}

type Review struct {
	ID        string    `json:"id"`
	OrderID   string    `json:"orderId"`
	ClientID  string    `json:"clientId"`
	DriverID  string    `json:"driverId"`
	Rating    int       `json:"rating"`
	Text      string    `json:"text"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
}

type ClientView struct {
	User
	OrderCount  int        `json:"orderCount"`
	LastOrderID string     `json:"lastOrderId,omitempty"`
	LastOrderAt *time.Time `json:"lastOrderAt,omitempty"`
}

type ReviewView struct {
	Review
	ClientName  string `json:"clientName"`
	ClientPhone string `json:"clientPhone"`
	DriverName  string `json:"driverName"`
	DriverPhone string `json:"driverPhone"`
}

type Point struct {
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
	Address string  `json:"address"`
}

type Order struct {
	ID          string    `json:"id"`
	ClientID    string    `json:"clientId"`
	DriverID    string    `json:"driverId,omitempty"`
	Status      string    `json:"status"`
	TariffID    string    `json:"tariffId"`
	From        Point     `json:"from"`
	To          Point     `json:"to"`
	DistanceKm  float64   `json:"distanceKm"`
	DurationMin float64   `json:"durationMin"`
	Fare        float64   `json:"fare"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type DriverLocation struct {
	DriverID  string    `json:"driverId"`
	Lat       float64   `json:"lat"`
	Lng       float64   `json:"lng"`
	SpeedKmh  float64   `json:"speedKmh"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type wsClient struct {
	id     string
	role   string
	userID string
	conn   *websocket.Conn
	send   chan []byte
}

type AsyncLogger struct {
	service string
	ch      chan map[string]any
	file    *os.File
}

func NewAsyncLogger(service, path string) *AsyncLogger {
	if path == "" {
		path = fmt.Sprintf("logs/%s.log", service)
	}
	_ = os.MkdirAll(strings.TrimSuffix(path, "/"+lastPathPart(path)), 0755)
	f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0644)
	if err != nil {
		f = os.Stdout
	}
	l := &AsyncLogger{service: service, ch: make(chan map[string]any, 2048), file: f}
	go l.loop()
	return l
}

func lastPathPart(path string) string {
	parts := strings.FieldsFunc(path, func(r rune) bool { return r == '/' || r == '\\' })
	if len(parts) == 0 {
		return path
	}
	return parts[len(parts)-1]
}

func (l *AsyncLogger) loop() {
	enc := json.NewEncoder(l.file)
	for entry := range l.ch {
		_ = enc.Encode(entry)
	}
}

func (l *AsyncLogger) Info(fn, event string, fields map[string]any) {
	l.write("info", fn, event, fields, false)
}

func (l *AsyncLogger) Error(fn, event string, fields map[string]any) {
	l.write("error", fn, event, fields, true)
}

func (l *AsyncLogger) write(level, fn, event string, fields map[string]any, mustKeep bool) {
	if fields == nil {
		fields = map[string]any{}
	}
	fields["ts"] = time.Now().UTC().Format(time.RFC3339Nano)
	fields["level"] = level
	fields["service"] = l.service
	fields["fn"] = fn
	fields["event"] = event
	if mustKeep {
		l.ch <- fields
		return
	}
	select {
	case l.ch <- fields:
	default:
	}
}

func main() {
	state := newState()
	mux := http.NewServeMux()
	state.routes(mux)
	port := env("PORT", "8080")
	state.log.Info("main", "server_start", map[string]any{"port": port})
	if err := http.ListenAndServe(":"+port, cors(recoverer(mux, state.log))); err != nil {
		state.log.Error("main", "server_failed", map[string]any{"error": err.Error()})
	}
}

func newState() *appState {
	logger := NewAsyncLogger("backend", env("LOG_FILE", "/var/log/taxi/backend.log"))
	st := &appState{
		users: map[string]User{},
		usersByPhone: map[string]string{},
		tariffs: []Tariff{
			{ID: "standard", Name: "Standart", Base: 7, PerKm: 1.8, PerMin: 1.0, Minimum: 20},
			{ID: "comfort", Name: "Comfort", Base: 10, PerKm: 2.5, PerMin: 1.2, Minimum: 30},
			{ID: "vip", Name: "VIP", Base: 15, PerKm: 4.0, PerMin: 1.5, Minimum: 40},
			{ID: "courier", Name: "Kuryer", Base: 8, PerKm: 2.0, PerMin: 0.8, Minimum: 25},
		},
		promos: []Promo{
			{Code: "FIRST20", Discount: "20%", Activations: 100},
			{Code: "TRIP3_30", Discount: "30%", Activations: 50},
			{Code: "SAVE5", Discount: "5 TMT", Activations: 999},
		},
		reviews: map[string]Review{},
		orders: map[string]Order{},
		driverLocs: map[string]DriverLocation{},
		ws: map[string]*wsClient{},
		log: logger,
	}
	st.seed()
	if raw := os.Getenv("REDIS_URL"); raw != "" {
		opt, err := redis.ParseURL(raw)
		if err == nil {
			st.redis = redis.NewClient(opt)
			logger.Info("newState", "redis_configured", nil)
		}
	}
	return st
}

func (s *appState) seed() {
	for _, u := range []User{
		{ID: "client_1", Phone: "+99361000001", Role: roleClient, Name: "Maksat", BonusBalance: 50, Active: true, BirthDate: "1994-04-12", Notes: "Постоянный клиент, предпочитает Standart."},
		{ID: "driver_1", Phone: "+99361000002", Role: roleDriver, Name: "Muhammet", Car: "Nissan Maxima 2018", Plate: "DB3167AH", Rating: 4.9, Active: true},
		{ID: "driver_2", Phone: "+99361000003", Role: roleDriver, Name: "Aman", Car: "Toyota Camry 2020", Plate: "AC1234TM", Rating: 4.7, Active: true},
		{ID: "admin_1", Phone: "admin@taxi.tm", Role: roleAdmin, Name: "Admin", Active: true},
	} {
		s.users[u.ID] = u
		s.usersByPhone[u.Phone] = u.ID
	}
	now := time.Now().UTC()
	s.reviews["rev_1"] = Review{ID: "rev_1", OrderID: "demo_order", ClientID: "client_1", DriverID: "driver_1", Rating: 5, Text: "Водитель приехал быстро, машина чистая.", Status: "published", CreatedAt: now}
	s.reviews["rev_2"] = Review{ID: "rev_2", OrderID: "demo_order_2", ClientID: "client_1", DriverID: "driver_2", Rating: 4, Text: "Хорошая поездка, можно точнее показывать подачу.", Status: "pending", CreatedAt: now.Add(-2 * time.Hour)}
}

func (s *appState) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /health", s.health)
	mux.HandleFunc("POST /api/auth/otp/send", s.sendOTP)
	mux.HandleFunc("POST /api/auth/otp/verify", s.verifyOTP)
	mux.HandleFunc("POST /api/admin/login", s.adminLogin)
	mux.HandleFunc("GET /api/me", s.me)
	mux.HandleFunc("GET /api/tariffs", s.getTariffs)
	mux.HandleFunc("GET /api/promos", s.getPromos)
	mux.HandleFunc("GET /api/drivers", s.getDrivers)
	mux.HandleFunc("POST /api/drivers/online", s.setDriverOnline)
	mux.HandleFunc("GET /api/admin/services", s.getTariffs)
	mux.HandleFunc("POST /api/admin/services", s.createService)
	mux.HandleFunc("PUT /api/admin/services/{id}", s.updateService)
	mux.HandleFunc("POST /api/admin/drivers", s.createDriver)
	mux.HandleFunc("PUT /api/admin/drivers/{id}", s.updateDriver)
	mux.HandleFunc("POST /api/admin/drivers/{id}/status", s.setDriverStatus)
	mux.HandleFunc("GET /api/admin/clients", s.getClients)
	mux.HandleFunc("POST /api/admin/clients", s.createClient)
	mux.HandleFunc("PUT /api/admin/clients/{id}", s.updateClient)
	mux.HandleFunc("GET /api/admin/reviews", s.getReviews)
	mux.HandleFunc("POST /api/admin/reviews", s.createReview)
	mux.HandleFunc("PUT /api/admin/reviews/{id}", s.updateReview)
	mux.HandleFunc("GET /api/orders", s.getOrders)
	mux.HandleFunc("POST /api/orders", s.createOrder)
	mux.HandleFunc("GET /api/orders/{id}", s.getOrder)
	mux.HandleFunc("POST /api/orders/{id}/accept", s.acceptOrder)
	mux.HandleFunc("POST /api/orders/{id}/decline", s.declineOrder)
	mux.HandleFunc("POST /api/orders/{id}/status", s.updateOrderStatus)
	mux.HandleFunc("GET /api/admin/stats", s.adminStats)
	mux.HandleFunc("POST /api/client-log", s.clientLog)
	mux.HandleFunc("GET /ws", s.websocket)
}

func (s *appState) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"ok": true, "service": "backend", "time": time.Now().UTC()})
}

func (s *appState) sendOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ Phone string `json:"phone"` }
	_ = json.NewDecoder(r.Body).Decode(&req)
	s.log.Info("sendOTP", "auth_send_otp", map[string]any{"phone_hash": shortHash(req.Phone)})
	writeJSON(w, map[string]any{"ok": true, "message": "OTP sent in debug mode"})
}

func (s *appState) verifyOTP(w http.ResponseWriter, r *http.Request) {
	var req struct{ Phone, OTP string }
	_ = json.NewDecoder(r.Body).Decode(&req)
	if req.OTP != env("OTP_CODE_DEBUG", "1234") {
		s.log.Error("verifyOTP", "auth_verify_otp_failed", map[string]any{"phone_hash": shortHash(req.Phone)})
		http.Error(w, "invalid otp", http.StatusUnauthorized)
		return
	}
	s.mu.Lock()
	id, ok := s.usersByPhone[req.Phone]
	user := s.users[id]
	s.mu.Unlock()
	if !ok {
		http.Error(w, "unknown phone", http.StatusUnauthorized)
		return
	}
	token := makeToken(user.Role, user.ID)
	s.log.Info("verifyOTP", "auth_verify_otp_success", map[string]any{"user_id": user.ID, "role": user.Role})
	writeJSON(w, map[string]any{"token": token, "user": user})
}

func (s *appState) adminLogin(w http.ResponseWriter, r *http.Request) {
	var req struct{ Login, Password string }
	_ = json.NewDecoder(r.Body).Decode(&req)
	if req.Login != "admin@taxi.tm" || req.Password != "admin123" {
		http.Error(w, "invalid credentials", http.StatusUnauthorized)
		return
	}
	u := s.users["admin_1"]
	writeJSON(w, map[string]any{"token": makeToken(roleAdmin, u.ID), "user": u})
}

func (s *appState) me(w http.ResponseWriter, r *http.Request) {
	_, id, err := auth(r)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	s.mu.Lock()
	u := s.users[id]
	s.mu.Unlock()
	writeJSON(w, u)
}

func (s *appState) getTariffs(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, s.tariffs)
}

func (s *appState) getPromos(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, s.promos)
}

func (s *appState) createService(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	var req Tariff
	_ = json.NewDecoder(r.Body).Decode(&req)
	if strings.TrimSpace(req.Name) == "" {
		http.Error(w, "service name required", http.StatusBadRequest)
		return
	}
	if req.ID == "" {
		req.ID = "svc_" + id8()
	}
	s.mu.Lock()
	s.tariffs = append(s.tariffs, req)
	s.mu.Unlock()
	s.log.Info("createService", "admin_service_create", map[string]any{"service_id": req.ID})
	writeJSON(w, req)
}

func (s *appState) updateService(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	id := r.PathValue("id")
	var req Tariff
	_ = json.NewDecoder(r.Body).Decode(&req)
	req.ID = id
	s.mu.Lock()
	defer s.mu.Unlock()
	for i, current := range s.tariffs {
		if current.ID == id {
			s.tariffs[i] = req
			s.log.Info("updateService", "admin_service_update", map[string]any{"service_id": id})
			writeJSON(w, req)
			return
		}
	}
	http.NotFound(w, r)
}

func (s *appState) getDrivers(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []User{}
	for _, u := range s.users {
		if u.Role == roleDriver {
			if loc, ok := s.driverLocs[u.ID]; ok {
				u.Online = loc.UpdatedAt.After(time.Now().Add(-45 * time.Second))
			}
			out = append(out, u)
		}
	}
	writeJSON(w, out)
}

func (s *appState) createDriver(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	var req User
	_ = json.NewDecoder(r.Body).Decode(&req)
	if strings.TrimSpace(req.Phone) == "" || strings.TrimSpace(req.Name) == "" {
		http.Error(w, "driver phone and name required", http.StatusBadRequest)
		return
	}
	req.ID = "driver_" + id8()
	req.Role = roleDriver
	req.Active = true
	if req.Rating == 0 {
		req.Rating = 5
	}
	s.mu.Lock()
	s.users[req.ID] = req
	s.usersByPhone[req.Phone] = req.ID
	s.mu.Unlock()
	s.log.Info("createDriver", "admin_driver_create", map[string]any{"driver_id": req.ID})
	writeJSON(w, req)
}

func (s *appState) updateDriver(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	id := r.PathValue("id")
	var req User
	_ = json.NewDecoder(r.Body).Decode(&req)
	s.mu.Lock()
	defer s.mu.Unlock()
	current, ok := s.users[id]
	if !ok || current.Role != roleDriver {
		http.NotFound(w, r)
		return
	}
	delete(s.usersByPhone, current.Phone)
	current.Phone = fallback(req.Phone, current.Phone)
	current.Name = fallback(req.Name, current.Name)
	current.Car = fallback(req.Car, current.Car)
	current.Plate = fallback(req.Plate, current.Plate)
	if req.Rating > 0 {
		current.Rating = req.Rating
	}
	current.Active = req.Active
	s.users[id] = current
	s.usersByPhone[current.Phone] = id
	s.log.Info("updateDriver", "admin_driver_update", map[string]any{"driver_id": id})
	writeJSON(w, current)
}

func (s *appState) setDriverStatus(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	id := r.PathValue("id")
	var req struct {
		Active bool `json:"active"`
		Online bool `json:"online"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[id]
	if !ok || u.Role != roleDriver {
		http.NotFound(w, r)
		return
	}
	u.Active = req.Active
	u.Online = req.Active && req.Online
	s.users[id] = u
	if !u.Online {
		delete(s.driverLocs, id)
	}
	s.log.Info("setDriverStatus", "admin_driver_status_update", map[string]any{"driver_id": id, "active": u.Active, "online": u.Online})
	writeJSON(w, u)
}

func (s *appState) setDriverOnline(w http.ResponseWriter, r *http.Request) {
	_, id, err := auth(r)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var req struct {
		Online bool    `json:"online"`
		Lat    float64 `json:"lat"`
		Lng    float64 `json:"lng"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	s.mu.Lock()
	u := s.users[id]
	if !u.Active {
		s.mu.Unlock()
		http.Error(w, "driver disabled", http.StatusForbidden)
		return
	}
	u.Online = req.Online
	s.users[id] = u
	if req.Online {
		s.driverLocs[id] = DriverLocation{DriverID: id, Lat: req.Lat, Lng: req.Lng, UpdatedAt: time.Now().UTC()}
	}
	s.mu.Unlock()
	writeJSON(w, map[string]any{"ok": true})
}

func (s *appState) getClients(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []ClientView{}
	for _, u := range s.users {
		if u.Role != roleClient {
			continue
		}
		view := ClientView{User: u}
		for _, o := range s.orders {
			if o.ClientID != u.ID {
				continue
			}
			view.OrderCount++
			if view.LastOrderAt == nil || o.CreatedAt.After(*view.LastOrderAt) {
				t := o.CreatedAt
				view.LastOrderAt = &t
				view.LastOrderID = o.ID
			}
		}
		out = append(out, view)
	}
	writeJSON(w, out)
}

func (s *appState) createClient(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	var req User
	_ = json.NewDecoder(r.Body).Decode(&req)
	if strings.TrimSpace(req.Phone) == "" || strings.TrimSpace(req.Name) == "" {
		http.Error(w, "client phone and name required", http.StatusBadRequest)
		return
	}
	req.ID = "client_" + id8()
	req.Role = roleClient
	req.Active = true
	s.mu.Lock()
	s.users[req.ID] = req
	s.usersByPhone[req.Phone] = req.ID
	s.mu.Unlock()
	s.log.Info("createClient", "admin_client_create", map[string]any{"client_id": req.ID})
	writeJSON(w, req)
}

func (s *appState) updateClient(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	id := r.PathValue("id")
	var req User
	_ = json.NewDecoder(r.Body).Decode(&req)
	s.mu.Lock()
	defer s.mu.Unlock()
	current, ok := s.users[id]
	if !ok || current.Role != roleClient {
		http.NotFound(w, r)
		return
	}
	delete(s.usersByPhone, current.Phone)
	current.Phone = fallback(req.Phone, current.Phone)
	current.Name = fallback(req.Name, current.Name)
	current.BirthDate = fallback(req.BirthDate, current.BirthDate)
	current.Notes = req.Notes
	if req.BonusBalance >= 0 {
		current.BonusBalance = req.BonusBalance
	}
	current.Active = req.Active
	s.users[id] = current
	s.usersByPhone[current.Phone] = id
	s.log.Info("updateClient", "admin_client_update", map[string]any{"client_id": id})
	writeJSON(w, current)
}

func (s *appState) getReviews(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []ReviewView{}
	for _, review := range s.reviews {
		view := ReviewView{Review: review}
		if client, ok := s.users[review.ClientID]; ok {
			view.ClientName = client.Name
			view.ClientPhone = client.Phone
		}
		if driver, ok := s.users[review.DriverID]; ok {
			view.DriverName = driver.Name
			view.DriverPhone = driver.Phone
		}
		out = append(out, view)
	}
	writeJSON(w, out)
}

func (s *appState) createReview(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	var req Review
	_ = json.NewDecoder(r.Body).Decode(&req)
	if req.ID == "" {
		req.ID = "rev_" + id8()
	}
	if req.Status == "" {
		req.Status = "pending"
	}
	req.CreatedAt = time.Now().UTC()
	s.mu.Lock()
	s.reviews[req.ID] = req
	s.mu.Unlock()
	s.log.Info("createReview", "admin_review_create", map[string]any{"review_id": req.ID})
	writeJSON(w, req)
}

func (s *appState) updateReview(w http.ResponseWriter, r *http.Request) {
	if !requireAdmin(w, r) {
		return
	}
	id := r.PathValue("id")
	var req Review
	_ = json.NewDecoder(r.Body).Decode(&req)
	s.mu.Lock()
	defer s.mu.Unlock()
	current, ok := s.reviews[id]
	if !ok {
		http.NotFound(w, r)
		return
	}
	if req.Rating > 0 {
		current.Rating = req.Rating
	}
	if req.Text != "" {
		current.Text = req.Text
	}
	if req.Status != "" {
		current.Status = req.Status
	}
	s.reviews[id] = current
	s.log.Info("updateReview", "admin_review_update", map[string]any{"review_id": id, "status": current.Status})
	writeJSON(w, current)
}

func (s *appState) getOrders(w http.ResponseWriter, r *http.Request) {
	role, id, _ := auth(r)
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Order{}
	for _, o := range s.orders {
		if role == roleClient && o.ClientID != id {
			continue
		}
		if role == roleDriver && o.DriverID != "" && o.DriverID != id {
			continue
		}
		out = append(out, o)
	}
	writeJSON(w, out)
}

func (s *appState) createOrder(w http.ResponseWriter, r *http.Request) {
	_, clientID, err := auth(r)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var req struct {
		TariffID string `json:"tariffId"`
		From     Point  `json:"from"`
		To       Point  `json:"to"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	dist := haversine(req.From.Lat, req.From.Lng, req.To.Lat, req.To.Lng)
	dur := math.Max(6, dist/32*60)
	fare := s.price(req.TariffID, dist, dur)
	now := time.Now().UTC()
	order := Order{ID: "ord_"+id8(), ClientID: clientID, Status: "searching", TariffID: req.TariffID, From: req.From, To: req.To, DistanceKm: round(dist), DurationMin: round(dur), Fare: fare, CreatedAt: now, UpdatedAt: now}
	s.mu.Lock()
	s.orders[order.ID] = order
	s.mu.Unlock()
	s.log.Info("createOrder", "create_order", map[string]any{"order_id": order.ID, "user_id": clientID, "fare": fare})
	s.broadcastToRole(roleDriver, msgIncomingOrder, order)
	writeJSON(w, order)
}

func (s *appState) getOrder(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s.mu.Lock()
	o, ok := s.orders[id]
	s.mu.Unlock()
	if !ok {
		http.NotFound(w, r)
		return
	}
	writeJSON(w, o)
}

func (s *appState) acceptOrder(w http.ResponseWriter, r *http.Request) {
	_, driverID, err := auth(r)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	id := r.PathValue("id")
	s.mu.Lock()
	order, ok := s.orders[id]
	if !ok || order.Status != "searching" {
		s.mu.Unlock()
		http.Error(w, "order unavailable", http.StatusConflict)
		return
	}
	order.DriverID = driverID
	order.Status = "accepted"
	order.UpdatedAt = time.Now().UTC()
	s.orders[id] = order
	s.mu.Unlock()
	s.log.Info("acceptOrder", "atomic_order_assignment_success", map[string]any{"order_id": id, "driver_id": driverID})
	s.broadcastUser(order.ClientID, msgOrderAssigned, order)
	s.broadcastUser(driverID, msgOrderAssigned, order)
	writeJSON(w, order)
}

func (s *appState) declineOrder(w http.ResponseWriter, r *http.Request) {
	_, driverID, _ := auth(r)
	s.log.Info("declineOrder", "decline_order", map[string]any{"order_id": r.PathValue("id"), "driver_id": driverID})
	writeJSON(w, map[string]any{"ok": true})
}

func (s *appState) updateOrderStatus(w http.ResponseWriter, r *http.Request) {
	_, userID, err := auth(r)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var req struct{ Status string `json:"status"` }
	_ = json.NewDecoder(r.Body).Decode(&req)
	id := r.PathValue("id")
	s.mu.Lock()
	order, ok := s.orders[id]
	if !ok || order.DriverID != userID {
		s.mu.Unlock()
		http.Error(w, "order unavailable", http.StatusConflict)
		return
	}
	order.Status = req.Status
	order.UpdatedAt = time.Now().UTC()
	s.orders[id] = order
	s.mu.Unlock()
	msg := byte(msgOrderStatus)
	if req.Status == "completed" {
		msg = byte(msgOrderCompleted)
	}
	s.log.Info("updateOrderStatus", "order_status_update", map[string]any{"order_id": id, "driver_id": userID, "status": req.Status})
	s.broadcastUser(order.ClientID, msg, order)
	s.broadcastUser(order.DriverID, msg, order)
	writeJSON(w, order)
}

func (s *appState) adminStats(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	active, done, revenue := 0, 0, 0.0
	for _, o := range s.orders {
		if o.Status == "completed" {
			done++
			revenue += o.Fare
		} else {
			active++
		}
	}
	writeJSON(w, map[string]any{"activeOrders": active, "completedOrders": done, "revenue": round(revenue), "drivers": len(s.driverLocs)})
}

func (s *appState) clientLog(w http.ResponseWriter, r *http.Request) {
	s.log.Info("clientLog", "frontend_critical_log", map[string]any{"source": r.Header.Get("X-App")})
	writeJSON(w, map[string]any{"ok": true})
}

var upgrader = websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}

func (s *appState) websocket(w http.ResponseWriter, r *http.Request) {
	role, userID, err := auth(r)
	if err != nil {
		token := r.URL.Query().Get("token")
		role, userID, err = parseToken(token)
	}
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	c := &wsClient{id: "conn_"+id8(), role: role, userID: userID, conn: conn, send: make(chan []byte, 128)}
	s.mu.Lock()
	s.ws[c.id] = c
	s.mu.Unlock()
	s.log.Info("websocket", "websocket_connect", map[string]any{"connection_id": c.id, "user_id": userID, "role": role})
	go c.writer(s)
	c.reader(s)
}

func (c *wsClient) reader(s *appState) {
	defer func() {
		s.mu.Lock()
		delete(s.ws, c.id)
		s.mu.Unlock()
		_ = c.conn.Close()
		s.log.Info("websocket", "websocket_disconnect", map[string]any{"connection_id": c.id, "user_id": c.userID})
	}()
	for {
		mt, payload, err := c.conn.ReadMessage()
		if err != nil {
			return
		}
		if mt != websocket.BinaryMessage || len(payload) < 2 {
			s.log.Error("websocket", "websocket_protobuf_decode_error", map[string]any{"connection_id": c.id})
			continue
		}
		switch payload[0] {
		case msgLocationUpdate:
			var loc DriverLocation
			if err := json.Unmarshal(payload[1:], &loc); err != nil {
				s.log.Error("websocket", "websocket_protobuf_decode_error", map[string]any{"connection_id": c.id})
				continue
			}
			loc.DriverID = c.userID
			s.handleLocation(loc)
		}
	}
}

func (c *wsClient) writer(s *appState) {
	for msg := range c.send {
		if err := c.conn.WriteMessage(websocket.BinaryMessage, msg); err != nil {
			return
		}
	}
}

func (s *appState) handleLocation(loc DriverLocation) {
	now := time.Now().UTC()
	s.mu.Lock()
	prev, hadPrev := s.driverLocs[loc.DriverID]
	if hadPrev {
		seconds := now.Sub(prev.UpdatedAt).Seconds()
		if seconds > 0 {
			loc.SpeedKmh = haversine(prev.Lat, prev.Lng, loc.Lat, loc.Lng) / seconds * 3600
		}
	}
	loc.UpdatedAt = now
	s.driverLocs[loc.DriverID] = loc
	assignedClients := []string{}
	for _, o := range s.orders {
		if o.DriverID == loc.DriverID && o.Status != "completed" {
			assignedClients = append(assignedClients, o.ClientID)
		}
	}
	s.mu.Unlock()
	if s.redis != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 250*time.Millisecond)
		err := s.redis.GeoAdd(ctx, "drivers:geo", &redis.GeoLocation{Name: loc.DriverID, Longitude: loc.Lng, Latitude: loc.Lat}).Err()
		cancel()
		if err != nil {
			s.log.Error("handleLocation", "redis_geoadd_error", map[string]any{"driver_id": loc.DriverID, "error": err.Error()})
		} else {
			s.log.Info("handleLocation", "redis_geoadd_success", map[string]any{"driver_id": loc.DriverID})
		}
	}
	s.broadcastToRole(roleAdmin, msgDriverLocation, loc)
	for _, clientID := range assignedClients {
		s.broadcastUser(clientID, msgDriverLocation, loc)
	}
}

func (s *appState) broadcastToRole(role string, msgType byte, payload any) {
	frame := encodeFrame(msgType, payload)
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.ws {
		if c.role == role {
			select { case c.send <- frame: default: }
		}
	}
}

func (s *appState) broadcastUser(userID string, msgType byte, payload any) {
	frame := encodeFrame(msgType, payload)
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.ws {
		if c.userID == userID {
			select { case c.send <- frame: default: }
		}
	}
}

func encodeFrame(msgType byte, payload any) []byte {
	raw, _ := json.Marshal(payload)
	return append([]byte{msgType}, raw...)
}

func (s *appState) price(tariffID string, km, min float64) float64 {
	t := s.tariffs[0]
	for _, candidate := range s.tariffs {
		if candidate.ID == tariffID {
			t = candidate
			break
		}
	}
	return round(math.Max(t.Minimum, t.Base+km*t.PerKm+min*t.PerMin))
}

func makeToken(role, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(role+":"+id))
}

func auth(r *http.Request) (string, string, error) {
	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		return "", "", errors.New("missing token")
	}
	return parseToken(strings.TrimPrefix(header, "Bearer "))
}

func requireAdmin(w http.ResponseWriter, r *http.Request) bool {
	role, _, err := auth(r)
	if err != nil || role != roleAdmin {
		http.Error(w, "admin required", http.StatusUnauthorized)
		return false
	}
	return true
}

func parseToken(token string) (string, string, error) {
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil {
		return "", "", err
	}
	parts := strings.SplitN(string(raw), ":", 2)
	if len(parts) != 2 {
		return "", "", errors.New("bad token")
	}
	return parts[0], parts[1], nil
}

func fallback(v, old string) string {
	if strings.TrimSpace(v) == "" {
		return old
	}
	return v
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization,Content-Type,X-App")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func recoverer(next http.Handler, log *AsyncLogger) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				log.Error("recoverer", "panic_recovery", map[string]any{"error": fmt.Sprint(rec)})
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func env(k, fallback string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return fallback
}

func id8() string {
	var b [6]byte
	_, _ = rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}

func shortHash(s string) string {
	if len(s) <= 4 {
		return "****"
	}
	return "***" + s[len(s)-4:]
}

func haversine(lat1, lon1, lat2, lon2 float64) float64 {
	const r = 6371
	dLat := (lat2 - lat1) * math.Pi / 180
	dLon := (lon2 - lon1) * math.Pi / 180
	a := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(lat1*math.Pi/180)*math.Cos(lat2*math.Pi/180)*math.Sin(dLon/2)*math.Sin(dLon/2)
	return 2 * r * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}

func round(v float64) float64 {
	return math.Round(v*100) / 100
}
