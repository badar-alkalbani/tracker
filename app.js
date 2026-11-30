import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, setPersistence, browserLocalPersistence }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, doc, setDoc, getDoc, getDocFromCache, collection, query, orderBy, limit, getDocs, getDocsFromCache }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// PASTE YOUR firebaseConfig VALUES HERE (copy them from your current app.js)
const firebaseConfig = {
  apiKey: "PASTE",
  authDomain: "PASTE",
  projectId: "PASTE",
  appId: "PASTE"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence);
// Keeps a copy of your data on the phone so the app shows it instantly
const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const $ = id => document.getElementById(id);
let user = null;
let state = { prayers: {}, workout: false };

function today() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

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
  const t = Number($("target").value), k = Number($("kcal").value);
  if (t && k) {
    const diff = t - k;
    $("deficit").innerHTML = diff >= 0
      ? `<span class="good">Deficit: ${diff} kcal</span>`
      : `<span class="bad">Surplus: ${-diff} kcal</span>`;
  } else { $("deficit").textContent = ""; }
}
["target", "kcal"].forEach(id => $(id).addEventListener("input", updateDeficit));

function applyDay(snap, date) {
  if ($("date").value !== date) return; // you switched days, ignore stale result
  const d = snap.exists() ? snap.data() : {};
  state.prayers = d.prayers || {};
  state.workout = !!d.workout;
  $("sleep").value = d.sleep ?? "";
  $("kcal").value = d.kcal ?? "";
  $("target").value = d.target ?? localStorage.getItem("target") ?? "";
  renderChips();
  updateDeficit();
}

async function loadDay() {
  const date = $("date").value;
  const ref = doc(db, "users", user.uid, "days", date);
  try { applyDay(await getDocFromCache(ref), date); } catch (e) {} // instant, from the phone
  try { applyDay(await getDoc(ref), date); } catch (e) {}          // then fresh from the server
}

async function saveDay() {
  const data = {
    prayers: state.prayers,
    workout: state.workout,
    sleep: Number($("sleep").value) || 0,
    kcal: Number($("kcal").value) || 0,
    target: Number($("target").value) || 0
  };
  localStorage.setItem("target", data.target);
  await setDoc(doc(db, "users", user.uid, "days", $("date").value), data);
  $("save").textContent = "Saved";
  setTimeout(() => $("save").textContent = "Save", 1200);
  loadHistory();
}

function renderHistory(snap) {
  let html = "<tr><th>Date</th><th>Pray</th><th>Gym</th><th>Sleep</th><th>Net</th></tr>";
  snap.forEach(s => {
    const d = s.data();
    const prayed = Object.values(d.prayers || {}).filter(Boolean).length;
    const net = d.target && d.kcal ? d.target - d.kcal : "-";
    html += `<tr><td>${s.id.slice(5)}</td><td>${prayed}/5</td><td>${d.workout ? "Yes" : "No"}</td><td>${d.sleep || "-"}</td><td>${net}</td></tr>`;
  });
  $("history").innerHTML = html;
}

async function loadHistory() {
  const q = query(collection(db, "users", user.uid, "days"), orderBy("__name__", "desc"), limit(14));
  try { const c = await getDocsFromCache(q); if (!c.empty) renderHistory(c); } catch (e) {}
  try { renderHistory(await getDocs(q)); } catch (e) {}
}

$("date").onchange = loadDay;
$("save").onclick = saveDay;
$("loginBtn").onclick = async () => {
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    alert("Login error: " + e.code);
  }
};
$("logoutBtn").onclick = () => signOut(auth);

onAuthStateChanged(auth, u => {
  user = u;
  $("loading").hidden = true;
  $("login").hidden = !!u;
  $("app").hidden = !u;
  if (u) { $("date").value = today(); loadDay(); loadHistory(); }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
