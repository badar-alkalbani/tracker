import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, setPersistence, browserLocalPersistence }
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
const DAYS_SHOWN = 7;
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
function barChart(items, { max, fmt }) {
  const W = 320, H = 130, pad = 18, n = items.length, bw = (W - 10) / n;
  const compact = n > 10, fs = compact ? 7 : 11;
  let s = `<svg viewBox="0 -14 ${W} ${H + pad + 14}">`;
  const scale = H / max;
  items.forEach((it, i) => {
    const h = it.value * scale, x = 5 + i * bw, y = H - h;
    s += `<rect x="${x + 1}" y="${y}" width="${Math.max(1, bw - 2)}" height="${h}" rx="2" fill="${it.color}"/>`;
    if (it.value > 0)
      s += `<text x="${x + bw / 2}" y="${y - 3}" font-size="${fs}" text-anchor="middle" fill="#0f172a">${fmt(it.value, compact)}</text>`;
    if (n <= 10 || i % Math.ceil(n / 8) === 0)
      s += `<text x="${x + bw / 2}" y="${H + 12}" font-size="9" text-anchor="middle" fill="#64748b">${it.label}</text>`;
  });
  s += `<line x1="0" x2="${W}" y1="${H}" y2="${H}" stroke="#94a3b8" stroke-width="1"/>`;
  return s + "</svg>";
}

function avg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }

async function loadDashboard() {
  const all = await fetchDays(1000);
  const byId = Object.fromEntries(all.map(d => [d.id, d]));
  const dates = [];
  for (let i = DAYS_SHOWN - 1; i >= 0; i--) dates.push(daysBack(i));
  const rows = dates.map(id => ({ id, d: byId[id] }));
  const logged = rows.filter(r => r.d);

  const deficits = all.filter(d => d.kcal).map(d => CALORIE_TARGET - d.kcal);
  const totalDef = deficits.reduce((x, y) => x + y, 0);
  $("stats").innerHTML = `<div class="stat"><b class="${totalDef >= 0 ? "good" : "bad"}">${deficits.length ? totalDef + " kcal" : "-"}</b><span>${totalDef >= 0 ? "Total deficit" : "Total surplus"} (all logged days)</span></div>`;

  const lab = id => id.slice(8);
  $("sleepChart").innerHTML = barChart(rows.map(r => ({
    label: lab(r.id), value: r.d?.sleep || 0,
    color: (r.d?.sleep || 0) >= 7 ? "#0f766e" : "#f59e0b" })),
    { max: 12, fmt: v => +v.toFixed(1) });

  $("prayerChart").innerHTML = barChart(rows.map(r => {
    const c = r.d ? Object.values(r.d.prayers || {}).filter(Boolean).length : 0;
    return { label: lab(r.id), value: c, color: c === 5 ? "#0f766e" : "#5eead4" };
  }), { max: 5, fmt: (v, compact) => compact ? v : `${v}/5` });

  $("workoutChart").innerHTML = barChart(rows.map(r => ({
    label: lab(r.id), value: r.d?.workout ? 1 : 0, color: "#0f766e" })),
    { max: 1, fmt: () => "Done" });
}

function showTab(name) {
  $("logView").hidden = name !== "log";
  $("dashView").hidden = name !== "dash";
  $("moneyView").hidden = name !== "money";
  $("tabLog").classList.toggle("on", name === "log");
  $("tabDash").classList.toggle("on", name === "dash");
  $("tabMoney").classList.toggle("on", name === "money");
  if (name === "dash") loadDashboard();
  if (name === "money") loadMoney();
}
$("tabLog").onclick = () => showTab("log");
$("tabDash").onclick = () => showTab("dash");
$("tabMoney").onclick = () => showTab("money");

/* ---------- Money ---------- */
const ACCOUNTS = [["sohar", "Sohar International"], ["nbo", "NBO"], ["muscat", "Bank Muscat"], ["cash", "Cash"]];
const salaryOf = acc => ACCOUNTS.reduce((s, [k]) => s + (acc[k] || 0), 0);
const accountsOf = d => d.accounts || (d.salary ? { sohar: d.salary } : {});
const DEFAULT_ITEMS = [["Petrol", 73], ["Food", 60], ["Car clean", 8], ["Saving for ROP", 40], ["Barber", 8],
  ["Clothes", 16], ["Rent", 100], ["Omantel", 15], ["House", 100], ["Loan", 50], ["Sadaqa", 10], ["Jamiya", 170]]
  .map(([name, amount]) => ({ name, amount, fixed: true }));
let money = { accounts: {}, items: [] };

const r3 = n => Math.round(n * 1000) / 1000;
function mk(tag, props) { return Object.assign(document.createElement(tag), props); }
function prevMonth(m, k) { const [y, mo] = m.split("-").map(Number); const d = new Date(y, mo - 1 - k, 1); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }

function updateMoneyTotals() {
  const salary = salaryOf(money.accounts);
  const total = money.items.reduce((s, it) => s + (it.amount || 0), 0);
  const left = salary - total;
  $("moneyStats").innerHTML =
    `<div class="stat"><b>${r3(salary)}</b><span>Total salary</span></div>` +
    `<div class="stat"><b>${r3(total)}</b><span>Total expenses</span></div>` +
    `<div class="stat"><b class="${left >= 0 ? "good" : "bad"}">${r3(left)}</b><span>${left >= 0 ? "Left over" : "Over budget"}</span></div>`;
}

function renderMoney() {
  const acc = $("accounts"); acc.innerHTML = "";
  ACCOUNTS.forEach(([key, label]) => {
    const row = mk("div", { className: "acc" });
    const inp = mk("input", { type: "number", step: "0.001", min: "0", value: money.accounts[key] || "", placeholder: "0" });
    inp.oninput = () => { money.accounts[key] = Number(inp.value) || 0; updateMoneyTotals(); };
    row.append(mk("span", { textContent: label }), inp);
    acc.appendChild(row);
  });
  const box = $("items"); box.innerHTML = "";
  money.items.forEach((it, i) => {
    const row = mk("div", { className: "item" });
    const name = mk("input", { type: "text", value: it.name, placeholder: "Expense" });
    name.oninput = () => { it.name = name.value; };
    const amt = mk("input", { type: "number", step: "0.001", min: "0", value: it.amount || "", placeholder: "0" });
    amt.oninput = () => { it.amount = Number(amt.value) || 0; updateMoneyTotals(); };
    const fx = mk("input", { type: "checkbox", checked: !!it.fixed, title: "Repeats every month" });
    fx.onchange = () => { it.fixed = fx.checked; };
    const del = mk("button", { textContent: "\u00d7", title: "Remove" });
    del.onclick = () => { money.items.splice(i, 1); renderMoney(); };
    row.append(name, amt, fx, del);
    box.appendChild(row);
  });
  updateMoneyTotals();
}

async function loadMoney() {
  const m = $("month").value;
  const snap = await getDoc(doc(db, "users", user.uid, "months", m));
  if (snap.exists()) {
    const d = snap.data();
    money = { accounts: accountsOf(d), items: d.items || [] };
  } else {
    money = { accounts: {}, items: DEFAULT_ITEMS.map(x => ({ ...x })) };
    for (let k = 1; k <= 12; k++) {
      const p = await getDoc(doc(db, "users", user.uid, "months", prevMonth(m, k)));
      if (p.exists()) {
        const d = p.data();
        money = { accounts: accountsOf(d), items: (d.items || []).filter(x => x.fixed).map(x => ({ ...x })) };
        break;
      }
    }
  }
  renderMoney();
}

async function saveMoney() {
  const items = money.items.filter(it => it.name.trim() || it.amount)
    .map(it => ({ name: it.name.trim(), amount: it.amount || 0, fixed: !!it.fixed }));
  await setDoc(doc(db, "users", user.uid, "months", $("month").value), { accounts: money.accounts, salary: salaryOf(money.accounts), items });
  $("saveMoney").textContent = "Saved";
  setTimeout(() => $("saveMoney").textContent = "Save month", 1200);
}

$("addItem").onclick = () => { money.items.push({ name: "", amount: 0, fixed: false }); renderMoney(); };
$("month").onchange = loadMoney;
$("saveMoney").onclick = saveMoney;

$("date").onchange = loadDay;
$("save").onclick = saveDay;
$("loginBtn").onclick = async () => {
  await setPersistence(auth, browserLocalPersistence);
  await signInWithPopup(auth, new GoogleAuthProvider());
};
$("logoutBtn").onclick = () => signOut(auth);

onAuthStateChanged(auth, u => {
  user = u;
  $("login").hidden = !!u;
  $("app").hidden = !u;
  if (u) { $("date").value = today(); $("month").value = today().slice(0, 7); loadDay(); loadHistory(); }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
