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
  ["log", "dash", "money", "feed"].forEach(n => {
    $(n + "View").hidden = n !== name;
    $("tab" + n[0].toUpperCase() + n.slice(1)).classList.toggle("on", n === name);
  });
  if (name === "dash") loadDashboard();
  if (name === "money") loadMoney();
  if (name === "feed" && !$("feedList").children.length) renderFeed();
}
$("tabLog").onclick = () => showTab("log");
$("tabDash").onclick = () => showTab("dash");
$("tabMoney").onclick = () => showTab("money");
$("tabFeed").onclick = () => showTab("feed");

/* ---------- Feed ---------- */
const THOUGHTS = [
  ["The unexamined life is not worth living.", "Socrates"],
  ["No man ever steps in the same river twice, for it is not the same river and he is not the same man.", "Heraclitus"],
  ["It is not things that disturb us, but our judgments about things.", "Epictetus"],
  ["We suffer more often in imagination than in reality.", "Seneca"],
  ["The impediment to action advances action. What stands in the way becomes the way.", "Marcus Aurelius"],
  ["He who has a why to live can bear almost any how.", "Nietzsche"],
  ["Life can only be understood backwards, but it must be lived forwards.", "Kierkegaard"],
  ["One must imagine Sisyphus happy.", "Camus"],
  ["I think, therefore I am.", "Descartes"],
  ["Existence precedes essence.", "Sartre"],
  ["Whereof one cannot speak, thereof one must be silent.", "Wittgenstein"],
  ["A journey of a thousand miles begins with a single step.", "Lao Tzu"],
  ["Ship of Theseus: if every plank of a ship is replaced over time, is it still the same ship? Your own cells are replaced over the years. What makes you the same person?", "Thought experiment"],
  ["Experience machine: you can plug into a machine that gives you any life you want, feeling completely real. Would you? If not, what do you value beyond feeling good?", "Thought experiment (Nozick)"],
  ["Veil of ignorance: design a society without knowing who you will be in it. Rich or poor, healthy or sick. Which rules would you choose?", "Thought experiment (Rawls)"],
  ["Allegory of the cave: prisoners see only shadows on a wall and take them for reality. What shadows might you be mistaking for the real thing?", "Plato"],
  ["Brain in a vat: how could you prove right now that your experiences are not being fed to you? What does your answer say about knowledge?", "Thought experiment"],
  ["Trolley problem: you can divert a runaway trolley to kill one person instead of five. Does it change if you must push someone to stop it? Why?", "Thought experiment"]
,
  ["Man is condemned to be free.", "Sartre"],
  ["Hell is other people.", "Sartre, No Exit"],
  ["Man is born free, and everywhere he is in chains.", "Rousseau"],
  ["Waste no more time arguing what a good man should be. Be one.", "Marcus Aurelius"],
  ["He suffers more than necessary, who suffers before it is necessary.", "Seneca"],
  ["Everything flows, nothing stands still.", "Heraclitus (attributed)"],
  ["There is nothing either good or bad, but thinking makes it so.", "Shakespeare, Hamlet"],
  ["That which does not kill us makes us stronger.", "Nietzsche"],
  ["The only thing I know is that I know nothing.", "Socrates (attributed)"],
  ["Mary's room: Mary knows every physical fact about colour but has lived in black and white. When she first sees red, does she learn something new? What does that say about consciousness?", "Thought experiment (Jackson)"],
  ["Teleporter: a machine destroys you here and rebuilds an exact copy there. Did you survive the trip? Would you step in?", "Thought experiment (Parfit)"],
  ["Sorites paradox: one grain of sand is not a heap, and adding one grain never makes a heap. Yet heaps exist. Where does the logic break?", "Paradox"],
  ["Buridan's ass: a donkey equally hungry and equally close to two identical piles of hay. Can it ever choose? How do you choose when options are equal?", "Paradox"],
  ["Philosophical zombie: imagine a being that acts exactly like you but has no inner experience. Is that even possible? How could you tell?", "Thought experiment"],
  ["The mind is not a vessel to be filled but a fire to be kindled.", "Plutarch (paraphrased)"]
];
const THEORIES = [
  ["Moon landing conspiracy theories", "debunked"], ["John F. Kennedy assassination conspiracy theories", "disputed"],
  ["Area 51", "disputed"], ["Project MKUltra", "documented"], ["Operation Northwoods", "documented"],
  ["Tuskegee Syphilis Study", "documented"], ["Gulf of Tonkin incident", "disputed"], ["Operation Paperclip", "documented"],
  ["Flat Earth", "debunked"], ["Paul is dead", "debunked"], ["Mandela effect", "disputed"],
  ["Chemtrail conspiracy theory", "debunked"], ["9/11 conspiracy theories", "debunked"], ["Illuminati", "disputed"],
  ["Dead Internet theory", "disputed"], ["Business Plot", "disputed"], ["COINTELPRO", "documented"],
  ["Philadelphia Experiment", "debunked"], ["Roswell incident", "disputed"], ["Phoebus cartel", "documented"],
  ["Operation Mockingbird", "disputed"],
  ["Operation Gladio", "documented"], ["Reptilian conspiracy theory", "debunked"], ["New World Order (conspiracy theory)", "debunked"],
  ["Bilderberg Group", "disputed"], ["HAARP", "debunked"], ["Montauk Project", "debunked"], ["Bermuda Triangle", "debunked"],
  ["Operation Ajax", "documented"], ["Iran\u2013Contra affair", "documented"], ["Watergate scandal", "documented"],
  ["Nayirah testimony", "documented"], ["Operation Sea-Spray", "documented"], ["Dyatlov Pass incident", "disputed"],
  ["D. B. Cooper", "disputed"], ["Shakespeare authorship question", "disputed"], ["Hollow Earth", "debunked"]
];
const STATUS = { documented: ["Documented", "#15803d"], debunked: ["Debunked", "#b91c1c"], disputed: ["Disputed or unproven", "#b45309"] };
const FEED_KINDS = { quran: "Quran verse", philosophy: "Food for thought", conspiracy: "Conspiracy file", empires: "Rise and fall of empires", history: "On this day", random: "Random discovery" };
let feedPrefs = { quran: true, philosophy: true, conspiracy: true, history: true, random: true, empires: true };
try { Object.assign(feedPrefs, JSON.parse(localStorage.getItem("feedPrefs") || "{}")); } catch (e) {}
const lastPick = {};
function pick(kind, list) {
  let i;
  do { i = Math.floor(Math.random() * list.length); } while (list.length > 1 && i === lastPick[kind]);
  lastPick[kind] = i; return list[i];
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function shorten(t, n = 500) {
  if (t.length <= n) return t;
  const cut = t.slice(0, n), k = cut.lastIndexOf(". ");
  return k > n * 0.4 ? cut.slice(0, k + 1) : cut + "...";
}

/* Empires: endless pool from Wikipedia, plus notes for famous ones */
const EMPIRE_NOTES = {
  "Roman Empire": { tag: "Overexpansion", points: ["Defending huge frontiers was very costly", "Debased coins caused inflation and heavy taxes", "Generals fought civil wars over the throne", "Armies relied more and more on hired foreign troops"] },
  "Abbasid Caliphate": { tag: "Internal division", points: ["Provincial governors became independent rulers", "Palace soldiers controlled the caliphs", "The Mongols sacked Baghdad in 1258"] },
  "Ottoman Empire": { tag: "Failure to reform", points: ["Fell behind Europe in industry and military technology", "Heavy debt to European lenders", "Nationalist revolts in the provinces", "Defeat in the First World War"] },
  "Mongol Empire": { tag: "Succession and size", points: ["Disputes over succession split it into rival khanates", "Too vast to rule from one centre", "Local rulers adopted local cultures and loyalties"] },
  "Al-Andalus": { tag: "Internal division", points: ["Broke into small rival taifa kingdoms", "Some rulers paid tribute to Christian kingdoms", "Granada fell to Castile and Aragon in 1492"] },
  "Mughal Empire": { tag: "Succession and rivals", points: ["Succession wars after Aurangzeb", "Costly campaigns drained the treasury", "Regional powers and the British East India Company rose"] },
  "Aztec Empire": { tag: "Outside invasion", points: ["Subject peoples resented tribute and joined the Spanish", "Smallpox killed a large share of the population", "Spanish steel weapons and horses gave an edge"] },
  "Soviet Union": { tag: "Economic stagnation", points: ["Planned economy stalled while the arms race was costly", "Nationalist movements grew in the republics", "Reforms loosened political control faster than the economy improved"] },
  "Han dynasty": { tag: "Court corruption", points: ["Eunuchs and in-laws fought for control of the court", "Land concentrated in a few hands, hurting peasants", "The Yellow Turban rebellion and warlords broke central rule"] },
  "Classic Maya collapse": { tag: "Climate and warfare", points: ["Long droughts strained farming", "Rival city-states fought constant wars", "Causes are still debated by historians"] },
  "Byzantine Empire": { tag: "Outside pressure", points: ["Lost much of Anatolia to the Seljuks", "The Fourth Crusade sacked Constantinople in 1204", "Became financially dependent on Italian merchants", "Ottomans took the city in 1453"] },
  "British Empire": { tag: "Cost and new powers", points: ["Two world wars drained its finances", "Independence movements grew in the colonies", "The United States and Soviet Union became the new superpowers"] }
};
let empireTotal = 0;
const WP = "https://en.wikipedia.org/w/api.php?format=json&origin=*&";
async function wp(params) {
  const r = await fetch(WP + params);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
async function randomFormerState() {
  const q = encodeURIComponent('hastemplate:"Infobox former country" (empire OR caliphate OR sultanate OR dynasty OR khanate)');
  if (!empireTotal) {
    const j = await wp(`action=query&list=search&srsearch=${q}&srlimit=1&srnamespace=0`);
    empireTotal = Math.min(j.query.searchinfo.totalhits, 5000);
  }
  const off = Math.floor(Math.random() * empireTotal);
  const j = await wp(`action=query&list=search&srsearch=${q}&srlimit=1&sroffset=${off}&srnamespace=0`);
  return j.query.search[0].title;
}
async function declineText(title) {
  const p = encodeURIComponent(title);
  const s = await wp(`action=parse&prop=sections&page=${p}`);
  const sec = s.parse.sections.find(x => /decline|\bfall\b|collapse|dissolution|downfall|demise|disintegration|end of|overthrow|abolition/i.test(x.line));
  if (!sec) return null;
  const t = await wp(`action=parse&prop=text&disableeditsection=1&section=${sec.index}&page=${p}`);
  const html = new DOMParser().parseFromString(t.parse.text["*"], "text/html");
  const ps = [...html.querySelectorAll("p")].map(x => x.textContent.replace(/\[[^\]]*\]/g, "").trim()).filter(x => x.length > 60);
  if (!ps.length) return null;
  return { section: sec.line.replace(/<[^>]+>/g, ""), text: shorten(ps.slice(0, 2).join(" "), 650) };
}
async function fillEmpire(body) {
  const curated = Object.keys(EMPIRE_NOTES);
  let title, j;
  for (let i = 0; i < 4 && !j; i++) {
    let t;
    if (i === 3 || Math.random() < 0.25) t = pick("empNote", curated);
    else t = await randomFormerState().catch(() => pick("empNote", curated));
    const r = await fetch("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(t.replace(/ /g, "_")));
    if (!r.ok) continue;
    const x = await r.json();
    if (x.type === "standard" && (x.extract || "").length > 200) { title = t; j = x; }
  }
  if (!j) throw new Error("no article found");
  const note = EMPIRE_NOTES[title];
  const dec = await declineText(j.title).catch(() => null);
  body.innerHTML = `<p><b>${esc(j.title)}</b></p>` +
    (j.description ? `<p class="note">${esc(j.description)}</p>` : "") +
    `<p>${esc(shorten(j.extract, 350))}</p>` +
    (dec ? `<p><b>Why it fell</b> <span class="note">(Wikipedia section: ${esc(dec.section)})</span></p><p>${esc(dec.text)}</p>`
         : `<p class="note">This article has no dedicated decline section.</p>`) +
    (note ? `<p><b>Common explanations</b><span class="tag" style="background:#475569">${esc(note.tag)}</span></p><ul>${note.points.map(p => `<li>${esc(p)}</li>`).join("")}</ul><p class="note">Historians disagree about causes. These are widely cited ones.</p>` : "") +
    `<p class="note"><a href="${esc(j.content_urls.desktop.page)}" target="_blank" rel="noopener">Read more on Wikipedia</a></p>`;
}

async function fillCard(kind) {
  const el = $("f-" + kind); if (!el) return;
  const body = el.querySelector(".fbody");
  body.textContent = "Loading...";
  try {
    if (kind === "quran") {
      const n = 1 + Math.floor(Math.random() * 6236);
      const res = await fetch(`https://api.alquran.cloud/v1/ayah/${n}/editions/quran-uthmani,en.sahih`);
      const [ar, en] = (await res.json()).data;
      body.innerHTML = `<p class="ar" dir="rtl" lang="ar">${esc(ar.text)}</p><p>${esc(en.text)}</p><p class="note">Surah ${esc(ar.surah.englishName)} (${ar.surah.number}:${ar.numberInSurah}), Sahih International</p>`;
    } else if (kind === "philosophy") {
      const [t, by] = pick(kind, THOUGHTS);
      body.innerHTML = `<p class="quote">${esc(t)}</p><p class="note">${esc(by)}</p>`;
    } else if (kind === "empires") {
      await fillEmpire(body);
    } else if (kind === "history") {
      const d = new Date(), p = n => String(n).padStart(2, "0");
      const res = await fetch(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${p(d.getMonth() + 1)}/${p(d.getDate())}`);
      const ev = (await res.json()).events;
      const e = ev[Math.floor(Math.random() * ev.length)];
      body.innerHTML = `<p class="quote">${esc(e.year)}</p><p>${esc(e.text)}</p>`;
    } else if (kind === "random") {
      const res = await fetch("https://en.wikipedia.org/api/rest_v1/page/random/summary");
      const j = await res.json();
      body.innerHTML = `<p><b>${esc(j.title)}</b></p><p>${esc(shorten(j.extract))}</p><p class="note"><a href="${esc(j.content_urls.desktop.page)}" target="_blank" rel="noopener">Read more on Wikipedia</a></p>`;
    } else {
      const [title, st] = pick(kind, THEORIES);
      const res = await fetch("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_")));
      const j = await res.json();
      const [label, color] = STATUS[st];
      body.innerHTML = `<p><b>${esc(j.title)}</b><span class="tag" style="background:${color}">${label}</span></p><p>${esc(shorten(j.extract))}</p><p class="note"><a href="${esc(j.content_urls.desktop.page)}" target="_blank" rel="noopener">Read more on Wikipedia</a></p>`;
    }
  } catch (e) { body.textContent = "Could not load (" + (e.message || e) + "). Tap the refresh icon to try again."; }
}

function renderFeed() {
  const prefs = $("feedPrefs"); prefs.innerHTML = "";
  Object.entries(FEED_KINDS).forEach(([k, label]) => {
    const c = mk("div", { className: "chip" + (feedPrefs[k] ? " on" : ""), textContent: label });
    c.onclick = () => {
      feedPrefs[k] = !feedPrefs[k];
      try { localStorage.setItem("feedPrefs", JSON.stringify(feedPrefs)); } catch (e) {}
      renderFeed();
    };
    prefs.appendChild(c);
  });
  const list = $("feedList"); list.innerHTML = "";
  Object.entries(FEED_KINDS).filter(([k]) => feedPrefs[k]).forEach(([k, label]) => {
    const card = mk("div", { className: "card", id: "f-" + k });
    const btn = mk("button", { textContent: "\u21bb", title: "Show another" });
    btn.onclick = () => fillCard(k);
    const head = mk("div", { className: "fhead" });
    head.append(mk("h2", { textContent: label }), btn);
    card.append(head, mk("div", { className: "fbody" }));
    list.appendChild(card);
    fillCard(k);
  });
}
$("feedRefresh").onclick = renderFeed;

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
