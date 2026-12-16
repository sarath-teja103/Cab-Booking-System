/* ==========================================================
   Cab Booking System - script.js
   Modules (as in the report):
   1. Storage            5. Validation Module
   2. Passenger Account  6. Fare Calculation Module
   3. User Interface     7. Driver Assignment Module
   4. Booking Module     8. Output Module (confirm / history / cancel)
   ========================================================== */
"use strict";

/* ---------- Configuration ---------- */
// Fare = Base Fare + (Distance in km x Rate per km)
const CAB_TYPES = {
  Mini:  { base: 40, rate: 10 },
  Sedan: { base: 50, rate: 12 },   // 50 + (20 x 12) = 290, as in the report
  SUV:   { base: 70, rate: 16 }
};

const DRIVERS = [
  { id: "D1", name: "Ravi Teja",    vehicle: "AP07 AB 1234", cab: "Sedan" },
  { id: "D2", name: "Mahesh Babu",  vehicle: "AP07 GH 3456", cab: "Sedan" },
  { id: "D3", name: "Suresh Kumar", vehicle: "AP07 CD 5678", cab: "Mini"  },
  { id: "D4", name: "Anil Reddy",   vehicle: "AP16 JK 7788", cab: "Mini"  },
  { id: "D5", name: "Kiran Varma",  vehicle: "AP16 EF 9012", cab: "SUV"   },
  { id: "D6", name: "Venkat Rao",   vehicle: "AP07 MN 2211", cab: "SUV"   }
];

const KEYS = { users: "cab_users", bookings: "cab_bookings", session: "cab_session" };
const MAX_DISTANCE_KM = 1000;

/* ---------- 1. Storage (localStorage with in-memory fallback) ---------- */
const memoryStore = {};

function load(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : fallback;
  }
}

function save(key, value) {
  memoryStore[key] = value;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    /* storage unavailable: data stays in memory for this session */
  }
}

function removeKey(key) {
  delete memoryStore[key];
  try { window.localStorage.removeItem(key); } catch (err) { /* ignore */ }
}

/* ---------- Helpers ---------- */
const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function pad(n) { return String(n).padStart(2, "0"); }

function todayString() {
  const d = new Date();
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function formatDate(iso) {            // 2026-11-25 -> 25-11-2026
  const p = iso.split("-");
  return p[2] + "-" + p[1] + "-" + p[0];
}

function formatTime(hhmm) {           // 09:30 -> 09:30 AM
  const p = hhmm.split(":");
  const h = parseInt(p[0], 10);
  return pad(h % 12 === 0 ? 12 : h % 12) + ":" + p[1] + " " + (h < 12 ? "AM" : "PM");
}

function formatINR(amount) {
  const n = Number(amount);
  return "₹" + (Number.isInteger(n) ? n : n.toFixed(2));
}

function tripDateTime(date, time) {
  return new Date(date + "T" + time);
}

function setMsg(el, text, type) {
  el.textContent = text || "";
  el.className = "msg" + (type ? " " + type : "");
}

/* ---------- App state ---------- */
let currentUser = null;
let pendingBooking = null;

/* ---------- 2. Passenger Account Module ---------- */
function seedAdmin() {
  const users = load(KEYS.users, []);
  if (!users.some((u) => u.role === "admin")) {
    users.push({
      id: "U0", name: "Administrator", email: "admin@cab.com",
      phone: "9999999999", password: "admin123", role: "admin"
    });
    save(KEYS.users, users);
  }
}

function isValidEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
function isValidPhone(phone) { return /^[6-9]\d{9}$/.test(phone); }

function handleRegister(e) {
  e.preventDefault();
  const msg = $("registerMsg");
  const name = $("regName").value.trim();
  const email = $("regEmail").value.trim().toLowerCase();
  const phone = $("regPhone").value.trim();
  const password = $("regPassword").value;

  if (name.length < 2) return setMsg(msg, "Enter your full name.", "error");
  if (!isValidEmail(email)) return setMsg(msg, "Enter a valid email address.", "error");
  if (!isValidPhone(phone)) return setMsg(msg, "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.", "error");
  if (password.length < 6) return setMsg(msg, "Password must be at least 6 characters.", "error");

  const users = load(KEYS.users, []);
  if (users.some((u) => u.email === email)) {
    return setMsg(msg, "An account with this email already exists. Log in instead.", "error");
  }

  const user = { id: "U" + Date.now(), name, email, phone, password, role: "passenger" };
  users.push(user);
  save(KEYS.users, users);
  $("registerForm").reset();
  setMsg(msg, "");
  startSession(user);
}

function handleLogin(e) {
  e.preventDefault();
  const msg = $("loginMsg");
  const email = $("loginEmail").value.trim().toLowerCase();
  const password = $("loginPassword").value;

  if (!email || !password) return setMsg(msg, "Enter your email and password.", "error");

  const user = load(KEYS.users, []).find((u) => u.email === email && u.password === password);
  if (!user) return setMsg(msg, "Email or password is incorrect.", "error");

  $("loginForm").reset();
  setMsg(msg, "");
  startSession(user);
}

function startSession(user) {
  currentUser = user;
  save(KEYS.session, user.email);
  $("nav").classList.remove("hidden");
  $("adminNav").classList.toggle("hidden", user.role !== "admin");
  $("userLabel").textContent = user.name;
  $("bName").value = user.name;
  $("bPhone").value = user.phone || "";
  showView(user.role === "admin" ? "admin" : "booking");
}

function handleLogout() {
  currentUser = null;
  pendingBooking = null;
  removeKey(KEYS.session);
  $("nav").classList.add("hidden");
  resetBookingForm();
  showView("auth");
}

/* ---------- 3. User Interface Module ---------- */
function showView(name) {
  ["auth", "booking", "history", "admin"].forEach((v) => {
    $("view-" + v).classList.toggle("hidden", v !== name);
  });
  document.querySelectorAll(".nav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === name);
  });
  if (name === "history") renderHistory();
  if (name === "admin") renderAdmin();
  window.scrollTo(0, 0);
}

function switchTab(tab) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
  $("loginForm").classList.toggle("hidden", tab !== "login");
  $("registerForm").classList.toggle("hidden", tab !== "register");
}

/* ---------- 5. Validation Module ---------- */
function validateBooking(d) {
  const errors = [];

  if (!d.pickup) errors.push("Pickup location is required.");
  if (!d.drop) errors.push("Drop location is required.");
  if (d.pickup && d.drop && d.pickup.toLowerCase() === d.drop.toLowerCase()) {
    errors.push("Pickup and drop locations must be different.");
  }
  if (!isValidPhone(d.phone)) {
    errors.push("Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.");
  }
  if (!CAB_TYPES[d.cab]) errors.push("Select a cab type.");

  if (d.distanceRaw === "" || isNaN(d.distance)) {
    errors.push("Enter the trip distance in km.");
  } else if (d.distance <= 0) {
    errors.push("Distance must be greater than 0 km.");
  } else if (d.distance > MAX_DISTANCE_KM) {
    errors.push("Distance must be " + MAX_DISTANCE_KM + " km or less.");
  }

  if (!d.date || !d.time) {
    errors.push("Select both the date and the time.");
  } else if (isNaN(tripDateTime(d.date, d.time).getTime())) {
    errors.push("Enter a valid date and time.");
  } else if (tripDateTime(d.date, d.time) <= new Date()) {
    errors.push("Date and time must be in the future.");
  }

  return errors;
}

/* ---------- 6. Fare Calculation Module ---------- */
function calcFare(cab, km) {
  const c = CAB_TYPES[cab];
  return Math.round((c.base + km * c.rate) * 100) / 100;
}

/* ---------- 7. Driver Assignment Module ---------- */
function findAvailableDriver(cab, date, time) {
  const bookings = load(KEYS.bookings, []);
  return DRIVERS.find((drv) =>
    drv.cab === cab &&
    !bookings.some((b) =>
      b.status === "Confirmed" && b.driverId === drv.id && b.date === date && b.time === time
    )
  ) || null;
}

/* ---------- 4. Booking Module ---------- */
function readBookingForm() {
  const raw = $("bDistance").value.trim();
  return {
    name: currentUser ? currentUser.name : "",
    phone: $("bPhone").value.trim(),
    pickup: $("bPickup").value.trim(),
    drop: $("bDrop").value.trim(),
    date: $("bDate").value,
    time: $("bTime").value,
    cab: $("bCab").value,
    distanceRaw: raw,
    distance: raw === "" ? NaN : Number(raw)
  };
}

function showFormErrors(errors) {
  const box = $("bookingErrors");
  if (!errors.length) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  box.innerHTML = errors.map((e) => "<li>" + esc(e) + "</li>").join("");
  box.classList.remove("hidden");
}

function handleEstimate(e) {
  e.preventDefault();
  const data = readBookingForm();
  const errors = validateBooking(data);
  showFormErrors(errors);

  if (errors.length) {
    pendingBooking = null;
    renderMeterEmpty();
    return;
  }

  data.fare = calcFare(data.cab, data.distance);
  pendingBooking = data;
  renderEstimate(data);
}

function handleConfirm() {
  if (!pendingBooking || !currentUser) return;
  const d = pendingBooking;

  // Re-check: the chosen time may have passed while the estimate was open
  if (tripDateTime(d.date, d.time) <= new Date()) {
    renderEstimate(d, "That time has already passed. Change the date or time and get a new estimate.", "error");
    return;
  }

  const driver = findAvailableDriver(d.cab, d.date, d.time);
  if (!driver) {
    renderEstimate(d, "No " + d.cab + " driver is free at this time. Choose another time or cab type.", "error");
    return;
  }

  const bookings = load(KEYS.bookings, []);
  let id;
  do {
    id = "CB" + Math.floor(100000 + Math.random() * 900000);
  } while (bookings.some((b) => b.id === id));

  const booking = {
    id,
    userEmail: currentUser.email,
    passenger: d.name,
    phone: d.phone,
    pickup: d.pickup,
    drop: d.drop,
    date: d.date,
    time: d.time,
    cab: d.cab,
    distance: d.distance,
    fare: d.fare,
    driverId: driver.id,
    driverName: driver.name,
    vehicle: driver.vehicle,
    status: "Confirmed",
    createdAt: Date.now()
  };

  bookings.push(booking);
  save(KEYS.bookings, bookings);

  pendingBooking = null;
  renderConfirmation(booking);
}

function resetBookingForm() {
  $("bookingForm").reset();
  if (currentUser) {
    $("bName").value = currentUser.name;
    $("bPhone").value = currentUser.phone || "";
  }
  $("bDate").min = todayString();
  showFormErrors([]);
  pendingBooking = null;
  renderMeterEmpty();
}

/* ---------- 8. Output Module ---------- */
function renderMeterEmpty() {
  $("resultPanel").innerHTML =
    '<div class="meter-empty">' +
      '<p class="meter-label">Fare meter</p>' +
      '<p class="meter-digits">₹ --</p>' +
      '<p class="meter-hint">Fill in the trip details and choose <strong>Get fare estimate</strong>. Your fare and driver will appear here.</p>' +
    "</div>";
}

function renderEstimate(d, noticeText, noticeType) {
  const c = CAB_TYPES[d.cab];
  $("resultPanel").innerHTML =
    '<p class="meter-label">Estimated fare</p>' +
    '<p class="meter-digits">' + esc(formatINR(d.fare)) + "</p>" +
    '<p class="calc">' + esc(formatINR(c.base)) + " + (" + esc(d.distance) + " km × " + esc(formatINR(c.rate)) + ") = " + esc(formatINR(d.fare)) + "</p>" +
    (noticeText ? '<p class="notice ' + noticeType + '">' + esc(noticeText) + "</p>" : "") +
    "<dl>" +
      "<div><dt>Passenger</dt><dd>" + esc(d.name) + "</dd></div>" +
      "<div><dt>Pickup</dt><dd>" + esc(d.pickup) + "</dd></div>" +
      "<div><dt>Drop</dt><dd>" + esc(d.drop) + "</dd></div>" +
      "<div><dt>Date and time</dt><dd>" + esc(formatDate(d.date)) + ", " + esc(formatTime(d.time)) + "</dd></div>" +
      "<div><dt>Cab type</dt><dd>" + esc(d.cab) + "</dd></div>" +
      "<div><dt>Distance</dt><dd>" + esc(d.distance) + " km</dd></div>" +
    "</dl>" +
    '<div class="actions">' +
      '<button type="button" class="btn btn-primary" id="confirmBtn">Confirm booking</button>' +
      '<button type="button" class="btn btn-ghost" id="editBtn">Change details</button>' +
    "</div>";

  $("confirmBtn").addEventListener("click", handleConfirm);
  $("editBtn").addEventListener("click", () => { $("bPickup").focus(); });
}

function renderConfirmation(b) {
  $("resultPanel").innerHTML =
    '<p class="meter-label">Booking confirmed</p>' +
    '<p class="meter-digits">' + esc(b.id) + "</p>" +
    '<p class="notice success">Your ' + esc(b.cab) + " is booked. Keep this booking ID for reference.</p>" +
    "<dl>" +
      "<div><dt>Passenger</dt><dd>" + esc(b.passenger) + "</dd></div>" +
      "<div><dt>Pickup</dt><dd>" + esc(b.pickup) + "</dd></div>" +
      "<div><dt>Drop</dt><dd>" + esc(b.drop) + "</dd></div>" +
      "<div><dt>Date and time</dt><dd>" + esc(formatDate(b.date)) + ", " + esc(formatTime(b.time)) + "</dd></div>" +
      "<div><dt>Cab type</dt><dd>" + esc(b.cab) + "</dd></div>" +
      "<div><dt>Distance</dt><dd>" + esc(b.distance) + " km</dd></div>" +
      "<div><dt>Fare</dt><dd>" + esc(formatINR(b.fare)) + "</dd></div>" +
      "<div><dt>Driver</dt><dd>" + esc(b.driverName) + " (" + esc(b.vehicle) + ")</dd></div>" +
      "<div><dt>Status</dt><dd>" + esc(b.status) + "</dd></div>" +
    "</dl>" +
    '<div class="actions">' +
      '<button type="button" class="btn btn-primary" id="newBookingBtn">Book another cab</button>' +
      '<button type="button" class="btn btn-ghost" id="viewHistoryBtn">View my bookings</button>' +
    "</div>";

  $("newBookingBtn").addEventListener("click", resetBookingForm);
  $("viewHistoryBtn").addEventListener("click", () => showView("history"));
}

function badge(status) {
  return '<span class="badge ' + status.toLowerCase() + '">' + esc(status) + "</span>";
}

function canCancel(b) {
  return b.status === "Confirmed" && tripDateTime(b.date, b.time) > new Date();
}

function bookingRows(list, withPassenger) {
  return list.map((b) =>
    "<tr>" +
      "<td>" + esc(b.id) + "</td>" +
      (withPassenger ? "<td>" + esc(b.passenger) + "<br>" + esc(b.phone) + "</td>" : "") +
      "<td>" + esc(b.pickup) + " to " + esc(b.drop) + "<br>" + esc(b.distance) + " km</td>" +
      '<td class="num">' + esc(formatDate(b.date)) + "<br>" + esc(formatTime(b.time)) + "</td>" +
      "<td>" + esc(b.cab) + "</td>" +
      '<td class="num">' + esc(formatINR(b.fare)) + "</td>" +
      "<td>" + esc(b.driverName) + "<br>" + esc(b.vehicle) + "</td>" +
      "<td>" + badge(b.status) + "</td>" +
      (withPassenger ? "" :
        "<td>" + (canCancel(b) ? '<button type="button" class="btn btn-danger" data-cancel="' + esc(b.id) + '">Cancel</button>' : "") + "</td>") +
    "</tr>"
  ).join("");
}

function renderHistory() {
  const box = $("historyBox");
  if (!currentUser) return;

  const list = load(KEYS.bookings, [])
    .filter((b) => b.userEmail === currentUser.email)
    .sort((a, b) => b.createdAt - a.createdAt);

  if (!list.length) {
    box.innerHTML = '<p class="empty">You have no bookings yet. Choose <strong>Book a cab</strong> to make your first one.</p>';
    return;
  }

  box.innerHTML =
    "<table><thead><tr>" +
      "<th>Booking ID</th><th>Trip</th><th>Date and time</th><th>Cab</th><th>Fare</th><th>Driver</th><th>Status</th><th></th>" +
    "</tr></thead><tbody>" + bookingRows(list, false) + "</tbody></table>";
}

function handleCancel(id) {
  const bookings = load(KEYS.bookings, []);
  const b = bookings.find((x) => x.id === id && currentUser && x.userEmail === currentUser.email);
  if (!b || !canCancel(b)) return;
  if (!window.confirm("Cancel booking " + id + "?")) return;

  b.status = "Cancelled";
  save(KEYS.bookings, bookings);
  renderHistory();
}

function renderAdmin() {
  if (!currentUser || currentUser.role !== "admin") return;

  const bookings = load(KEYS.bookings, []).sort((a, b) => b.createdAt - a.createdAt);
  const confirmed = bookings.filter((b) => b.status === "Confirmed");
  const cancelled = bookings.filter((b) => b.status === "Cancelled");
  const revenue = confirmed.reduce((sum, b) => sum + b.fare, 0);

  $("adminStats").innerHTML =
    '<div class="stat"><b>' + bookings.length + "</b><span>Total bookings</span></div>" +
    '<div class="stat"><b>' + confirmed.length + "</b><span>Confirmed</span></div>" +
    '<div class="stat"><b>' + cancelled.length + "</b><span>Cancelled</span></div>" +
    '<div class="stat"><b>' + esc(formatINR(revenue)) + "</b><span>Confirmed fare total</span></div>";

  $("adminBox").innerHTML = bookings.length
    ? "<table><thead><tr><th>Booking ID</th><th>Passenger</th><th>Trip</th><th>Date and time</th><th>Cab</th><th>Fare</th><th>Driver</th><th>Status</th></tr></thead><tbody>" +
      bookingRows(bookings, true) + "</tbody></table>"
    : '<p class="empty">No bookings have been made yet.</p>';

  const upcoming = (drvId) => confirmed.filter((b) => b.driverId === drvId && tripDateTime(b.date, b.time) > new Date()).length;

  $("driverBox").innerHTML =
    "<table><thead><tr><th>Driver</th><th>Vehicle</th><th>Cab type</th><th>Upcoming trips</th></tr></thead><tbody>" +
    DRIVERS.map((d) =>
      "<tr><td>" + esc(d.name) + "</td><td>" + esc(d.vehicle) + "</td><td>" + esc(d.cab) + '</td><td class="num">' + upcoming(d.id) + "</td></tr>"
    ).join("") + "</tbody></table>";
}

/* ---------- Start-up ---------- */
function init() {
  seedAdmin();

  // Cab type dropdown, built from the configuration
  $("bCab").innerHTML = Object.keys(CAB_TYPES).map((name) =>
    '<option value="' + esc(name) + '">' + esc(name) + " (" + esc(formatINR(CAB_TYPES[name].base)) + " + " + esc(formatINR(CAB_TYPES[name].rate)) + "/km)</option>"
  ).join("");
  $("bCab").value = "Sedan";
  $("bDate").min = todayString();

  // Events
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));
  document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));
  $("loginForm").addEventListener("submit", handleLogin);
  $("registerForm").addEventListener("submit", handleRegister);
  $("logoutBtn").addEventListener("click", handleLogout);
  $("bookingForm").addEventListener("submit", handleEstimate);
  $("resetBtn").addEventListener("click", resetBookingForm);
  $("historyBox").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cancel]");
    if (btn) handleCancel(btn.dataset.cancel);
  });

  // Restore an existing session
  const email = load(KEYS.session, null);
  const user = email ? load(KEYS.users, []).find((u) => u.email === email) : null;
  if (user) startSession(user); else showView("auth");
}

document.addEventListener("DOMContentLoaded", init);
