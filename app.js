import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, collection, query, orderBy, limit, getDocs }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAauqj0OSk3bRO2CBkrtgCGzo76jaO2_Bw",
  authDomain: "habit-tracker-6be79.firebaseapp.com",
  projectId: "habit-tracker-6be79",
  storageBucket: "habit-tracker-6be79.firebasestorage.app",
  messagingSenderId: "1007298473464",
  appId: "1:1007298473464:web:e7aa9b5fdef13691873a0d"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const CALORIE_TARGET = 2500;
const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const $ = id => document.getElementById(id);
let user = null;
let range = 7;
let state = { prayers: {}, workout: false };

function iso(d) { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
function today() { return iso(new Date()); }
function daysBack(n) { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); }

function renderChips() {
  $("prayers").innerHTML = "";
  PRAYERS.forEach(p => {
    const el = document.createElement("div");
    el.className = "chip" + (state.prayers[p] ? " on" : "");
    el.textContent = p;
    el.onclick = () => { state.prayers[p] = !state.prayers[p]; renderChips(); };
    $("prayers").appendChild(el);
  });
  $("workout").className = "chip" + (state.workout ? " on" : "");
}
$("workout").onclick = () => { state.workout = !state.workout; renderChips(); };

function updateDeficit() {
  const k = Number($("kcal").value);
  if (k) {
    const diff = CALORIE_TARGET - k;
    $("deficit").innerHTML = diff >= 0
      ? `<span class="good">Deficit: ${diff} kcal</span>`
      : `<span class="bad">Surplus: ${-diff} kcal</span>`;
  } else { $("deficit").textContent = ""; }
}
$("kcal").addEventListener("input", updateDeficit);

async function loadDay() {
  const snap = await getDoc(doc(db, "users", user.uid, "days", $("date").value));
  const d = snap.exists() ? snap.data() : {};
  state.prayers = d.prayers || {};
  state.workout = !!d.workout;
  $("sleep").value = d.sleep ?? "";
  $("kcal").value = d.kcal ?? "";
  renderChips();
  updateDeficit();
}

async function saveDay() {
  const data = {
    prayers: state.prayers, workout: state.workout,
    sleep: Number($("sleep").value) || 0,
    kcal: Number($("kcal").value) || 0
  };
  await setDoc(doc(db, "users", user.uid, "days", $("date").value), data);
  $("save").textContent = "Saved";
  setTimeout(() => $("save").textContent = "Save", 1200);
  loadHistory();
  if (!$("dashView").hidden) loadDashboard();
}

async function fetchDays(n) {
  const q = query(collection(db, "users", user.uid, "days"), orderBy("__name__", "desc"), limit(n));
  const snap = await getDocs(q);
  const out = [];
  snap.forEach(s => out.push({ id: s.id, ...s.data() }));
  return out;
}

async function loadHistory() {
  const days = await fetchDays(14);
  let html = "<tr><th>Date</th><th>Pray</th><th>Gym</th><th>Sleep</th><th>Net</th></tr>";
  days.forEach(d => {
    const prayed = Object.values(d.prayers || {}).filter(Boolean).length;
    const net = d.kcal ? CALORIE_TARGET - d.kcal : "-";
    html += `<tr><td>${d.id.slice(5)}</td><td>${prayed}/5</td><td>${d.workout ? "Yes" : "No"}</td><td>${d.sleep || "-"}</td><td>${net}</td></tr>`;
  });
  $("history").innerHTML = html;
}

/* ---------- Dashboard ---------- */
function barChart(items, { max, line }) {
  // items: [{label, value, color}], optional line: [numbers] on its own scale
  const W = 320, H = 130, pad = 18, n = items.length, bw = (W - 10) / n;
  let s = `<svg viewBox="0 0 ${W} ${H + pad}">`;
  const hi = max || Math.max(1, ...items.map(i => Math.abs(i.value)));
  const mid = H / 2;
  const signed = items.some(i => i.value < 0) || line;
  const base = signed ? mid : H;
  const scale = (signed ? mid : H) / hi;
  items.forEach((it, i) => {
    const h = Math.abs(it.value) * scale, x = 5 + i * bw;
    const y = it.value >= 0 ? base - h : base;
    if (it.value !== null && !isNaN(it.value))
      s += `<rect x="${x + 1}" y="${y}" width="${Math.max(1, bw - 2)}" height="${h}" rx="2" fill="${it.color}"/>`;
    if (n <= 10 || i % Math.ceil(n / 8) === 0)
      s += `<text x="${x + bw / 2}" y="${H + 12}" font-size="9" text-anchor="middle" fill="#64748b">${it.label}</text>`;
  });
  if (signed) s += `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#94a3b8" stroke-width="1"/>`;
  if (line && line.length) {
    const lm = Math.max(1, ...line.map(Math.abs));
    const pts = line.map((v, i) => `${5 + i * bw + bw / 2},${mid - (v / lm) * (mid - 6)}`).join(" ");
    s += `<polyline points="${pts}" fill="none" stroke="#0f172a" stroke-width="2"/>`;
  }
  return s + "</svg>";
}

function avg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }

async function loadDashboard() {
  const all = await fetchDays(60);
  const byId = Object.fromEntries(all.map(d => [d.id, d]));
  const dates = [];
  for (let i = range - 1; i >= 0; i--) dates.push(daysBack(i));
  const rows = dates.map(id => ({ id, d: byId[id] }));
  const logged = rows.filter(r => r.d);

  // stats
  const sleeps = logged.map(r => r.d.sleep).filter(Boolean);
  const prayCounts = logged.map(r => Object.values(r.d.prayers || {}).filter(Boolean).length);
  const workouts = logged.filter(r => r.d.workout).length;
  let streak = 0, cur = new Date();
  if (!byId[iso(cur)]?.workout) cur.setDate(cur.getDate() - 1);
  while (byId[iso(cur)]?.workout) { streak++; cur.setDate(cur.getDate() - 1); }
  const sleepTotal = sleeps.reduce((x, y) => x + y, 0);
  const kcalDays = logged.filter(r => r.d.kcal);
  const deficits = kcalDays.map(r => CALORIE_TARGET - r.d.kcal);
  const totalDef = deficits.reduce((x, y) => x + y, 0);
  const defCls = totalDef >= 0 ? "good" : "bad";
  const tiles = [
    [sleeps.length ? avg(sleeps).toFixed(1) + " h" : "-", "Average sleep per day"],
    [sleeps.length ? +sleepTotal.toFixed(1) + " h" : "-", `Total sleep (${range} days)`],
    [deficits.length ? totalDef + " kcal" : "-", totalDef >= 0 ? "Total deficit" : "Total surplus", defCls],
    [deficits.length ? Math.round(avg(deficits)) + " kcal" : "-", "Average daily deficit"],
    [kcalDays.length ? kcalDays.reduce((x, r) => x + r.d.kcal, 0) + " kcal" : "-", "Total calories eaten"],
    [logged.length ? Math.round(avg(prayCounts) / 5 * 100) + "%" : "-", "Prayers completed"],
    [`${workouts} / ${range}`, "Workouts"],
    [streak + (streak === 1 ? " day" : " days"), "Workout streak"]
  ];
  $("stats").innerHTML = tiles.map(([v, l, c]) => `<div class="stat"><b class="${c || ""}">${v}</b><span>${l}</span></div>`).join("");

  const lab = id => id.slice(8);
  $("sleepChart").innerHTML = barChart(rows.map(r => ({
    label: lab(r.id), value: r.d?.sleep || 0,
    color: (r.d?.sleep || 0) >= 7 ? "#0f766e" : "#f59e0b" })), { max: 10 });

  $("prayerChart").innerHTML = barChart(rows.map(r => {
    const c = r.d ? Object.values(r.d.prayers || {}).filter(Boolean).length : 0;
    return { label: lab(r.id), value: c, color: c === 5 ? "#0f766e" : "#5eead4" };
  }), { max: 5 });

  $("prayerBars").innerHTML = PRAYERS.map(p => {
    const done = logged.filter(r => r.d.prayers?.[p]).length;
    const pct = logged.length ? Math.round(done / logged.length * 100) : 0;
    return `<div class="bar-row"><span class="name">${p}</span><div class="track"><div class="fill" style="width:${pct}%"></div></div><span class="pct">${pct}%</span></div>`;
  }).join("");

  let run = 0;
  const cum = rows.map(r => { if (r.d?.kcal) run += CALORIE_TARGET - r.d.kcal; return run; });
  $("kcalChart").innerHTML = barChart(rows.map(r => {
    const v = r.d?.kcal ? CALORIE_TARGET - r.d.kcal : 0;
    return { label: lab(r.id), value: v, color: v >= 0 ? "#15803d" : "#b91c1c" };
  }), { line: cum });
}

function showTab(dash) {
  $("logView").hidden = dash; $("dashView").hidden = !dash;
  $("tabLog").classList.toggle("on", !dash); $("tabDash").classList.toggle("on", dash);
  if (dash) loadDashboard();
}
$("tabLog").onclick = () => showTab(false);
$("tabDash").onclick = () => showTab(true);
[7, 30].forEach(n => $("r" + n).onclick = () => {
  range = n; $("r7").classList.toggle("on", n === 7); $("r30").classList.toggle("on", n === 30); loadDashboard();
});

$("date").onchange = loadDay;
$("save").onclick = saveDay;
$("loginBtn").onclick = () => signInWithPopup(auth, new GoogleAuthProvider());
$("logoutBtn").onclick = () => signOut(auth);

onAuthStateChanged(auth, u => {
  user = u;
  $("login").hidden = !!u;
  $("app").hidden = !u;
  if (u) { $("date").value = today(); loadDay(); loadHistory(); }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
