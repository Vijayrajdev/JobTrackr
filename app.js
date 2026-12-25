/* JobTrackr — mobile-first job application tracker
 * Backend: Firebase (when config.js provides keys) or on-device localStorage.
 */
import { parseCSV, csvCell, mapColumns, backfillPatch, extractFromNotes, MISSING_CHECKS, missingOf, dupKey } from "./parse.js";
import { renderPdf } from "./pdfviewer.js";

// =====================================================================
// Constants
// =====================================================================
const STATUSES = {
  Wishlist: { icon: "fa-bookmark", rank: 0, pill: "bg-slate-500/15 text-slate-700 dark:text-slate-300", dot: "bg-slate-400" },
  Applied: { icon: "fa-paper-plane", rank: 1, pill: "bg-sky-500/15 text-sky-700 dark:text-sky-300", dot: "bg-sky-500" },
  Screening: { icon: "fa-phone", rank: 2, pill: "bg-teal-500/15 text-teal-700 dark:text-teal-300", dot: "bg-teal-500" },
  Assessment: { icon: "fa-laptop-code", rank: 3, pill: "bg-violet-500/15 text-violet-700 dark:text-violet-300", dot: "bg-violet-500" },
  Interview: { icon: "fa-comments", rank: 4, pill: "bg-amber-500/15 text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  Negotiation: { icon: "fa-handshake", rank: 5, pill: "bg-orange-500/15 text-orange-700 dark:text-orange-300", dot: "bg-orange-500" },
  Offer: { icon: "fa-trophy", rank: 6, pill: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  Rejected: { icon: "fa-circle-xmark", rank: -1, pill: "bg-rose-500/15 text-rose-700 dark:text-rose-300", dot: "bg-rose-500" },
  Withdrawn: { icon: "fa-arrow-rotate-left", rank: -1, pill: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300", dot: "bg-zinc-400" },
  Ghosted: { icon: "fa-ghost", rank: -1, pill: "bg-stone-500/15 text-stone-700 dark:text-stone-300", dot: "bg-stone-400" },
};
const STATUS_LIST = Object.keys(STATUSES);
const CLOSED = ["Rejected", "Withdrawn", "Ghosted"];
const WORK_TYPES = ["Remote", "Hybrid", "On-site"];
const statusMeta = (s) => STATUSES[s] || STATUSES.Applied;

const PRIORITY = {
  High: { cls: "text-rose-600 dark:text-rose-400", icon: "fa-fire", order: 0 },
  Medium: { cls: "text-amber-600 dark:text-amber-400", icon: "fa-minus", order: 1 },
  Low: { cls: "text-sky-600 dark:text-sky-400", icon: "fa-arrow-down", order: 2 },
};

/** Signature themes come from Vijay's colour-themes skill (base · surface · accent). */
const SIGNATURE_THEMES = [
  { id: "southpaw", name: "Southpaw", mood: "fearless", sw: ["#013B9B", "#EAF1FF", "#FF2E86"] },
  { id: "powder", name: "Southpaw Powder", mood: "calm", sw: ["#013B9B", "#EAF1FF", "#B0E0E6"] },
  { id: "lastlap", name: "Lastlap", mood: "electric", sw: ["#01183B", "#3C7FE5", "#ED1F7E"] },
  { id: "orrin", name: "Orrin Cool", mood: "cool, until it glows", sw: ["#0B1D5C", "#2F5BFF", "#FFC214"] },
  { id: "firstline", name: "Firstline", mood: "fast", sw: ["#484547", "#FEFFFA", "#7FD4E6"] },
  { id: "secondserve", name: "Second Serve", mood: "unstoppable", sw: ["#0A1F44", "#FEFFFA", "#DAFF00"] },
  { id: "bluebird", name: "Bluebird", mood: "innovation & security", sw: ["#2D493B", "#F3EADB", "#FF7E50"] },
  { id: "creatures", name: "Small Creatures", mood: "playful", sw: ["#1B274A", "#E7D7BA", "#F38C2B"] },
  { id: "velvet", name: "Velvet Room", mood: "luxurious", sw: ["#2C2830", "#6B587C", "#F3BF4C"] },
  { id: "loft", name: "Loft", mood: "fresh", sw: ["#3A1512", "#F5E4C8", "#19D3E6"] },
];
const CLASSIC_PALETTES = [
  { id: "indigo", name: "Indigo", hex: "#4f46e5" },
  { id: "violet", name: "Grape", hex: "#7c3aed" },
  { id: "ocean", name: "Ocean", hex: "#0369a1" },
  { id: "emerald", name: "Forest", hex: "#047857" },
  { id: "sunset", name: "Sunset", hex: "#c2410c" },
  { id: "rose", name: "Rose", hex: "#e11d48" },
];
const DEFAULT_PALETTE = "southpaw";

const AVATAR_TINTS = [
  "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300",
  "bg-orange-500/15 text-orange-700 dark:text-orange-300",
];

const SOURCE_DOMAINS = [
  ["linkedin.", "LinkedIn"], ["naukri.", "Naukri"], ["indeed.", "Indeed"], ["instahyre.", "Instahyre"],
  ["wellfound.", "Wellfound"], ["angel.co", "Wellfound"], ["hirist.", "Hirist"], ["glassdoor.", "Glassdoor"],
  ["myworkdayjobs.", "Workday"], ["greenhouse.io", "Greenhouse"], ["lever.co", "Lever"], ["foundit.", "Foundit"],
  ["cutshort.", "Cutshort"], ["iimjobs.", "iimjobs"],
];

const MAX_RESUME_BYTES = 700 * 1024; // base64 inflates ~33%; Firestore docs cap at 1 MiB

// =====================================================================
// Utilities
// =====================================================================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};
const haptic = () => navigator.vibrate?.(8);
const debounce = (fn, ms) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const fmtBytes = (n) => (n > 1024 * 1024 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

/** Parse the many date shapes we have in stored data / CSVs (day-first for dd/mm/yyyy). */
const toDate = (v) => {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  if (typeof v === "string") {
    const s = v.trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return new Date(+m[1], +m[2] - 1, +m[3]);
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return new Date(+m[3], +m[2] - 1, +m[1]);
  }
  const d = new Date(v);
  return isNaN(d) ? null : d;
};
const pad = (n) => String(n).padStart(2, "0");
const dateInput = (d) => (d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : "");
const dtInput = (d) => (d ? `${dateInput(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}` : "");
const fmtDate = (v, opts = { month: "short", day: "numeric", year: "numeric" }) => {
  const d = toDate(v);
  return d ? d.toLocaleDateString(undefined, opts) : "—";
};
const fmtDateTime = (v) => {
  const d = toDate(v);
  return d
    ? d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "—";
};
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);
const relDay = (v) => {
  const d = toDate(v);
  if (!d) return "";
  const n = daysBetween(d, new Date());
  if (n === 0) return "today";
  if (n === 1) return "yesterday";
  if (n === -1) return "tomorrow";
  if (n < 0) return `in ${-n}d`;
  if (n < 7) return `${n}d ago`;
  if (n < 60) return `${Math.floor(n / 7)}w ago`;
  return `${Math.floor(n / 30)}mo ago`;
};
const startOfWeek = (d = new Date()) => {
  const s = startOfDay(d);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); // Monday
  return s;
};
const hashIdx = (s, n) => {
  let h = 0;
  for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % n;
};
const initials = (s) =>
  String(s || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
const sourceFromUrl = (url) => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const hit = SOURCE_DOMAINS.find(([d]) => host.includes(d));
    return hit ? hit[1] : "Company site";
  } catch {
    return "";
  }
};
const safeUrl = (u) => {
  try {
    const url = new URL(u);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};
const salaryNum = (s) => parseFloat(String(s || "").replace(/,/g, "").match(/[\d.]+/)?.[0] || 0);
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};
const stripUndefined = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === undefined ? null : v]));

// =====================================================================
// Toasts
// =====================================================================
function toast(msg, { type = "success", action, onAction, ms = 3200 } = {}) {
  const el = document.createElement("div");
  const icon = type === "error" ? "fa-circle-exclamation text-rose-400" : type === "info" ? "fa-circle-info text-sky-400" : "fa-circle-check text-emerald-400";
  el.setAttribute("role", type === "error" ? "alert" : "status");
  el.className =
    "pointer-events-auto fade-up w-full max-w-sm flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl bg-slate-900 text-white text-sm font-medium dark:bg-slate-100 dark:text-slate-900";
  el.innerHTML = `<i class="fas ${icon}"></i><span class="flex-1">${esc(msg)}</span>${
    action ? `<button class="font-bold text-sky-300 dark:text-sky-700 px-2 py-1">${esc(action)}</button>` : ""
  }`;
  if (action) {
    el.querySelector("button").onclick = () => {
      onAction?.();
      el.remove();
    };
  }
  $("#toasts").appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity .25s";
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 260);
  }, ms);
}

// =====================================================================
// Backends
// =====================================================================
const FB = "https://www.gstatic.com/firebasejs/11.6.1";

async function createFirebaseBackend(cfg) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${FB}/firebase-app.js`),
    import(`${FB}/firebase-auth.js`),
    import(`${FB}/firebase-firestore.js`),
  ]);
  const fbApp = initializeApp(cfg.firebase);
  const auth = A.getAuth(fbApp);
  let db;
  try {
    db = F.initializeFirestore(fbApp, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    });
  } catch {
    db = F.getFirestore(fbApp);
  }
  const root = ["job_applications", cfg.appId];
  const col = F.collection(db, ...root, "posts");
  const resumesCol = F.collection(db, ...root, "resumes"); // metadata only (small)
  const resumeDataCol = F.collection(db, ...root, "resumeData"); // the PDF bytes, fetched on demand
  const userDoc = (u) => F.doc(db, ...root, "users", u);
  return {
    kind: "firebase",
    adminEmail: cfg.adminEmail,
    onAuth: (cb) => A.onAuthStateChanged(auth, cb),
    async google() {
      const p = new A.GoogleAuthProvider();
      try {
        await A.signInWithPopup(auth, p);
      } catch (e) {
        if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(e.code))
          return A.signInWithRedirect(auth, p);
        throw e;
      }
    },
    login: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    async signup(name, e, p) {
      const c = await A.createUserWithEmailAndPassword(auth, e, p);
      await A.updateProfile(c.user, { displayName: name });
      return c.user;
    },
    reset: (e) => A.sendPasswordResetEmail(auth, e),
    logout: () => A.signOut(auth),
    subscribe(user, admin, cb, onErr) {
      const q = admin ? col : F.query(col, F.where("ownerId", "==", user.uid));
      return F.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))), onErr);
    },
    subscribeResumes(user, cb, onErr) {
      return F.onSnapshot(
        F.query(resumesCol, F.where("ownerId", "==", user.uid)),
        (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))),
        onErr,
      );
    },
    subscribeSettings(user, cb, onErr) {
      return F.onSnapshot(userDoc(user.uid), (d) => cb(d.exists() ? d.data() : {}), onErr);
    },
    saveSettings: (user, data) => F.setDoc(userDoc(user.uid), data, { merge: true }),
    async addResume(user, { name, size, data }) {
      const ref = F.doc(resumesCol);
      const b = F.writeBatch(db);
      b.set(ref, { ownerId: user.uid, name, size, createdAt: F.serverTimestamp() });
      b.set(F.doc(resumeDataCol, ref.id), { ownerId: user.uid, data });
      await b.commit();
      return ref.id;
    },
    async deleteResume(id) {
      const b = F.writeBatch(db);
      b.delete(F.doc(resumesCol, id));
      b.delete(F.doc(resumeDataCol, id));
      await b.commit();
    },
    async getResumeData(id) {
      const d = await F.getDoc(F.doc(resumeDataCol, id));
      return d.exists() ? d.data().data : null;
    },
    add: async (data) => (await F.addDoc(col, data)).id,
    update: (id, data) => F.updateDoc(F.doc(col, id), data),
    remove: (id) => F.deleteDoc(F.doc(col, id)),
    restore: (id, data) => F.setDoc(F.doc(col, id), data),
    /** Apply many {id,data} updates in small parallel chunks, reporting progress. */
    async updateMany(list, onProgress) {
      let ok = 0,
        failed = 0;
      for (let i = 0; i < list.length; i += 20) {
        const chunk = list.slice(i, i + 20);
        const res = await Promise.allSettled(chunk.map(({ id, data }) => (data === null ? F.deleteDoc(F.doc(col, id)) : F.updateDoc(F.doc(col, id), data))));
        res.forEach((r) => (r.status === "fulfilled" ? ok++ : failed++));
        onProgress?.(ok + failed, list.length, ok, failed);
      }
      return { ok, failed };
    },
    now: () => F.serverTimestamp(),
  };
}

function createLocalBackend() {
  const KEY = "jt_local_jobs";
  const RKEY = "jt_local_resumes";
  const SKEY = "jt_local_settings";
  const jobsL = new Set(),
    resL = new Set(),
    setL = new Set();
  const readJ = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k) || d);
    } catch {
      return JSON.parse(d);
    }
  };
  const writeJ = (k, v, listeners) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      throw new Error("Device storage is full — try removing resume attachments.");
    }
    listeners?.forEach((cb) => cb(readJ(k, Array.isArray(v) ? "[]" : "{}")));
  };
  const read = () => readJ(KEY, "[]");
  const write = (list) => writeJ(KEY, list, jobsL);
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) jobsL.forEach((cb) => cb(read()));
    if (e.key === RKEY) resL.forEach((cb) => cb(readJ(RKEY, "[]")));
    if (e.key === SKEY) setL.forEach((cb) => cb(readJ(SKEY, "{}")));
  });
  const user = { uid: "local", displayName: store.get("jt_local_name", ""), email: "Saved on this device", photoURL: null };
  return {
    kind: "local",
    // Dev aid: localStorage.jt_dev_admin = "1" previews the admin UI in local mode
    adminEmail: store.get("jt_dev_admin") === "1" ? user.email : undefined,
    onAuth: (cb) => setTimeout(() => cb(user)),
    subscribe(_u, _a, cb) {
      jobsL.add(cb);
      cb(read());
      return () => jobsL.delete(cb);
    },
    subscribeResumes(_u, cb) {
      resL.add(cb);
      cb(readJ(RKEY, "[]"));
      return () => resL.delete(cb);
    },
    subscribeSettings(_u, cb) {
      setL.add(cb);
      cb(readJ(SKEY, "{}"));
      return () => setL.delete(cb);
    },
    async saveSettings(_u, data) {
      writeJ(SKEY, { ...readJ(SKEY, "{}"), ...data }, setL);
    },
    async addResume(_u, { name, size, data }) {
      const id = uid();
      try {
        localStorage.setItem(`jt_local_resume_${id}`, data);
      } catch {
        throw new Error("Device storage is full — resume not saved.");
      }
      writeJ(RKEY, [...readJ(RKEY, "[]"), { id, ownerId: "local", name, size, createdAt: { seconds: Date.now() / 1000 } }], resL);
      return id;
    },
    async deleteResume(id) {
      store.del(`jt_local_resume_${id}`);
      writeJ(RKEY, readJ(RKEY, "[]").filter((r) => r.id !== id), resL);
    },
    getResumeData: async (id) => store.get(`jt_local_resume_${id}`),
    async add(data) {
      const id = uid();
      write([...read(), { id, ...data }]);
      return id;
    },
    async update(id, data) {
      write(read().map((j) => (j.id === id ? { ...j, ...data } : j)));
    },
    async remove(id) {
      write(read().filter((j) => j.id !== id));
    },
    async restore(id, data) {
      write([...read(), { id, ...data }]);
    },
    async updateMany(list, onProgress) {
      const byId = new Map(list.map((x) => [x.id, x.data]));
      write(read().flatMap((j) => (byId.has(j.id) ? (byId.get(j.id) === null ? [] : [{ ...j, ...byId.get(j.id) }]) : [j])));
      onProgress?.(list.length, list.length, list.length, 0);
      return { ok: list.length, failed: 0 };
    },
    now: () => ({ seconds: Math.floor(Date.now() / 1000) }),
  };
}

// =====================================================================
// State
// =====================================================================
let backend;
const freshFilter = () => ({ text: "", status: "All", priority: "All", mode: "All", starred: false, missing: "" });
const state = {
  user: null,
  isAdmin: false,
  jobs: [], // what the UI shows (admin: scoped to the selected user)
  allJobs: [], // everything the subscription returned
  owner: store.get("jt_owner", ""), // admin user filter: "" = all users, "__me" = me, else owner email/id
  resumes: [],
  settings: {},
  loaded: false,
  view: "home",
  filter: freshFilter(),
  sort: store.get("jt_sort", "updated"),
  detailId: null,
  editId: null,
  formStatus: "Applied",
  formResume: undefined, // undefined = unchanged, null = none, {id} = library resume
  select: { on: false, ids: new Set() },
  unsubs: [],
  installPrompt: null,
  pdf: null,
};
const jobById = (id) => state.jobs.find((j) => j.id === id);

// ---- Admin: filter the whole app to one user ---------------------------
const ownerKey = (j) => j.ownerEmail || j.ownerId || "unknown";
const ownerLabel = (key) => (key === "__me" ? "Me" : key === "unknown" ? "Unknown user" : key);
function applyOwnerScope() {
  const o = state.isAdmin ? state.owner : "";
  state.jobs = !o ? state.allJobs : state.allJobs.filter((j) => (o === "__me" ? j.ownerId === state.user.uid : ownerKey(j) === o));
}
/** Users present in the data, with counts, busiest first. */
function ownerList() {
  const map = new Map();
  for (const j of state.allJobs) {
    const k = j.ownerId === state.user.uid ? "__me" : ownerKey(j);
    const e = map.get(k) || { key: k, total: 0, active: 0, interviews: 0, offers: 0, last: null };
    e.total++;
    if (!CLOSED.includes(j.status) && j.status !== "Wishlist") e.active++;
    if (["Interview", "Negotiation"].includes(j.status)) e.interviews++;
    if (j.status === "Offer") e.offers++;
    const a = lastActivity(j);
    if (a && (!e.last || a > e.last)) e.last = a;
    map.set(k, e);
  }
  return [...map.values()].sort((a, b) => (b.key === "__me") - (a.key === "__me") || b.total - a.total || a.key.localeCompare(b.key));
}
function setOwner(key, { silent = false } = {}) {
  state.owner = key || "";
  store.set("jt_owner", state.owner);
  if (state.select.on) state.select = { on: false, ids: new Set() };
  applyOwnerScope();
  updateOwnerBtn();
  renderAll();
  if (!silent) toast(state.owner ? `Showing ${ownerLabel(state.owner)} · ${plural(state.jobs.length, "application")}` : "Showing all users", { type: "info" });
}
function updateOwnerBtn() {
  const btn = $("#ownerBtn");
  // Desktop: pill in the header row. Mobile: its own row under the header, so the page title keeps its space.
  btn.classList.toggle("md:inline-flex", state.isAdmin);
  $("#ownerStrip").classList.toggle("hidden", !state.isAdmin);
  $("#ownerStrip").classList.toggle("md:hidden", state.isAdmin);
  const label = state.owner ? ownerLabel(state.owner) : "All users";
  $$(".ownerLabel").forEach((el) => (el.textContent = label));
  $$('[data-action="pick-owner"]').forEach((b) => b.setAttribute("aria-label", `Filter by user: ${label}`));
}
function openOwnerSheet() {
  const users = ownerList();
  const row = (u) => {
    const on = state.owner === u.key;
    const name = ownerLabel(u.key);
    return `<button class="owner-row w-full flex items-center gap-3 p-3 rounded-2xl border text-left ${on ? "border-primary-500 bg-primary-500/5" : "border-line hover:bg-surface2"}"
        data-owner="${esc(u.key)}" role="radio" aria-checked="${on}" data-search="${esc(name.toLowerCase())}">
      <span class="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center font-extrabold text-sm ${u.key === "__me" ? "bg-solid text-white" : AVATAR_TINTS[hashIdx(u.key, AVATAR_TINTS.length)]}">${esc(u.key === "__me" ? initials(state.user.displayName || state.user.email) : initials(name.split("@")[0].replace(/[._-]+/g, " ")))}</span>
      <span class="flex-1 min-w-0">
        <span class="block text-sm font-bold truncate">${esc(name)}${u.key === "__me" ? ` <span class="text-muted font-medium">(${esc(state.user.email || "")})</span>` : ""}</span>
        <span class="block text-xs text-muted">${plural(u.total, "application")} · ${u.active} active${u.interviews ? ` · ${u.interviews} interviewing` : ""}${u.offers ? ` · ${plural(u.offers, "offer")}` : ""}${u.last ? ` · active ${esc(relDay(u.last))}` : ""}</span>
      </span>
      ${on ? `<i class="fas fa-check text-accent"></i>` : ""}
    </button>`;
  };
  openGeneric(
    `<div class="px-5 pt-2 pb-5">
      ${sheetHeader("Filter by user", `${plural(users.length, "user")} · ${plural(state.allJobs.length, "application")} in total`)}
      ${users.length > 6 ? `<input id="ownerSearch" type="search" class="field mb-3" placeholder="Search by email…" aria-label="Search users" autocomplete="off">` : ""}
      <div class="space-y-2" role="radiogroup" aria-label="Users">
        <button class="owner-row w-full flex items-center gap-3 p-3 rounded-2xl border text-left ${!state.owner ? "border-primary-500 bg-primary-500/5" : "border-line hover:bg-surface2"}" data-owner="" role="radio" aria-checked="${!state.owner}" data-search="all users">
          <span class="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center bg-surface2 text-accent"><i class="fas fa-users"></i></span>
          <span class="flex-1 min-w-0"><span class="block text-sm font-bold">All users</span><span class="block text-xs text-muted">${plural(state.allJobs.length, "application")}</span></span>
          ${!state.owner ? `<i class="fas fa-check text-accent"></i>` : ""}
        </button>
        ${users.map(row).join("")}
      </div>
    </div>`,
    { tall: users.length > 6 },
  );
  $("#ownerSearch")?.addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$("#genericBody .owner-row").forEach((r) => (r.style.display = !q || r.dataset.search.includes(q) ? "" : "none"));
  });
}
const resumeById = (id) => state.resumes.find((r) => r.id === id);
const lastActivity = (j) => toDate(j.lastStatusChange) || toDate(j.createdAt) || toDate(j.date);
const weeklyGoal = () => parseInt(store.get("jt_goal", "10"), 10) || 10;
/** Jobs the signed-in user owns (bulk actions never touch other users' data, even for admins). */
const myJobs = () => state.jobs.filter((j) => backend.kind === "local" || j.ownerId === state.user.uid);
const defaultResume = () => resumeById(state.settings.defaultResumeId);
const resumeNameOf = (j) => (j.resumeId ? resumeById(j.resumeId)?.name || j.resumeName || "Resume" : j.resumeBase64 ? j.resumeName || "resume.pdf" : "");

const reachedRank = (j) => {
  let r = statusMeta(j.status).rank;
  (j.statusHistory || []).forEach((h) => (r = Math.max(r, statusMeta(h.status).rank)));
  if (r < 1 && j.status !== "Wishlist") r = 1;
  return r;
};

// =====================================================================
// Theme
// =====================================================================
const mql = window.matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const mode = store.get("jt_mode", "system");
  const dark = mode === "dark" || (mode === "system" && mql.matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.dataset.palette = store.get("jt_palette", DEFAULT_PALETTE);
  const bg = getComputedStyle(root).getPropertyValue("--bg").trim().split(/\s+/).map(Number);
  if (bg.length === 3) $("#metaTheme").setAttribute("content", `rgb(${bg.join(",")})`);
}
mql.addEventListener?.("change", applyTheme);

// =====================================================================
// Sheets (with Android back-button support)
// =====================================================================
const sheetStack = [];
const closing = new Set();
function openSheet(id) {
  const root = $(`#sheet-${id}`);
  if (!root || sheetStack.includes(id)) return;
  root.classList.remove("hidden");
  root.querySelector(".sheet").style.transform = "";
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("sheet-open")));
  sheetStack.push(id);
  history.pushState({ sheet: id }, "");
  document.body.style.overflow = "hidden";
}
function hideSheet(id) {
  closing.delete(id);
  const root = $(`#sheet-${id}`);
  root.classList.remove("sheet-open");
  const i = sheetStack.indexOf(id);
  if (i > -1) sheetStack.splice(i, 1);
  setTimeout(() => {
    if (!sheetStack.includes(id)) root.classList.add("hidden");
  }, 320);
  if (!sheetStack.length) document.body.style.overflow = "";
  if (id === "detail") state.detailId = null;
  if (id === "pdf") {
    state.pdf?.ctrl?.destroy();
    state.pdf = null;
  }
}
function closeSheet(id) {
  if (!sheetStack.includes(id) || closing.has(id)) return;
  if (id === "detail") state.detailId = null;
  if (sheetStack[sheetStack.length - 1] === id && history.state?.sheet === id) {
    closing.add(id); // popstate is async — don't go back twice
    history.back();
  } else hideSheet(id);
}
window.addEventListener("popstate", () => {
  const top = sheetStack[sheetStack.length - 1];
  if (top) hideSheet(top);
  else route();
});

// Swipe down on the top of a sheet to dismiss (mobile)
$$(".sheet").forEach((sheet) => {
  let startY = null,
    dy = 0;
  sheet.addEventListener(
    "touchstart",
    (e) => {
      if (window.innerWidth >= 768) return;
      if (e.touches[0].clientY - sheet.getBoundingClientRect().top > 56) return;
      startY = e.touches[0].clientY;
      dy = 0;
      sheet.style.transition = "none";
    },
    { passive: true },
  );
  sheet.addEventListener(
    "touchmove",
    (e) => {
      if (startY === null) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      sheet.style.transform = `translateY(${dy}px)`;
    },
    { passive: true },
  );
  sheet.addEventListener("touchend", () => {
    if (startY === null) return;
    sheet.style.transition = "";
    startY = null;
    const id = sheet.closest(".sheet-root").id.replace("sheet-", "");
    if (dy > 110) closeSheet(id);
    else sheet.style.transform = "";
  });
});

function openGeneric(html, { tall = false } = {}) {
  $("#genericBody").innerHTML = html;
  $("#sheet-generic .sheet").classList.toggle("tall", tall);
  $("#sheet-generic .sheet").classList.toggle("dialog", !tall);
  openSheet("generic");
}
const sheetHeader = (title, sub = "") => `
  <div class="flex items-start justify-between gap-3 mb-4">
    <div><h3 class="font-extrabold text-lg">${title}</h3>${sub ? `<p class="text-sm text-muted">${sub}</p>` : ""}</div>
    <button class="icon-btn -mr-2 -mt-1 shrink-0" data-close aria-label="Close" title="Close"><i class="fas fa-xmark"></i></button>
  </div>`;

/** Promise-based confirm dialog (no native confirm(): friendlier on mobile and for AI agents). */
function confirmSheet({ title, body = "", okLabel = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    openGeneric(`
      <div class="px-5 pt-2 pb-5">
        ${sheetHeader(title)}
        <div class="text-sm text-muted leading-relaxed">${body}</div>
        <div class="grid grid-cols-2 gap-2 mt-5">
          <button class="btn btn-ghost" data-close>Cancel</button>
          <button class="btn ${danger ? "bg-rose-600 text-white" : "btn-primary"}" id="confirmOk">${esc(okLabel)}</button>
        </div>
      </div>`);
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const watch = setInterval(() => {
      if (!sheetStack.includes("generic") || !$("#confirmOk")) {
        clearInterval(watch);
        finish(false);
      }
    }, 200);
    $("#confirmOk").onclick = () => {
      clearInterval(watch);
      finish(true);
      // The caller usually replaces this sheet (e.g. with progress); close it only if it didn't.
      setTimeout(() => $("#confirmOk") && closeSheet("generic"), 60);
    };
  });
}

// =====================================================================
// Routing — views plus deep links for people and AI agents (e.g. Meta's Muse)
//   #home  #jobs  #board  #insights  #settings
//   #jobs?q=google&status=Interview&missing=resume
//   #job/<id>                       → open an application
//   #new?company=Acme&role=Data%20Engineer&link=https://…   → prefilled form
// =====================================================================
const VIEW_TITLES = { home: "Home", jobs: "Applications", board: "Pipeline", insights: "Insights", settings: "Settings" };
function parseHash() {
  const [path, qs = ""] = location.hash.slice(1).split("?");
  const params = Object.fromEntries(new URLSearchParams(qs));
  let p = path || "";
  try {
    p = decodeURIComponent(p);
  } catch {}
  return { path: p, params };
}
function route() {
  if (!state.user) return;
  const { path, params } = parseHash();
  if (path === "new") {
    setView(state.view, { push: false });
    history.replaceState(history.state, "", `#${state.view}`);
    return openForm(null, params);
  }
  if (path.startsWith("job/")) {
    const id = path.slice(4);
    if (!state.loaded) return; // retried after first snapshot
    history.replaceState(history.state, "", "#jobs");
    setView("jobs", { push: false });
    if (jobById(id)) openDetail(id);
    else toast("That application wasn't found", { type: "error" });
    return;
  }
  if (state.isAdmin && "owner" in params) setOwner(params.owner === "me" ? "__me" : params.owner, { silent: true });
  if (path === "jobs" && Object.keys(params).length) {
    state.filter = { ...freshFilter(), text: params.q || "", status: params.status || "All", missing: params.missing || "", priority: params.priority || "All" };
    $("#searchInput").value = state.filter.text;
  }
  setView(VIEW_TITLES[path] ? path : "home", { push: false });
}

function setView(view, { push = true } = {}) {
  if (!VIEW_TITLES[view]) view = "home";
  if (view !== "jobs" && state.select.on) exitSelect();
  state.view = view;
  $$(".view").forEach((v) => v.classList.toggle("hidden", v.id !== `view-${view}`));
  $$("[data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
    if (b.classList.contains("nav-item") || b.classList.contains("side-link")) b.setAttribute("aria-current", b.dataset.view === view ? "page" : "false");
  });
  $("#viewTitle").textContent = VIEW_TITLES[view];
  document.title = `${VIEW_TITLES[view]} · JobTrackr`;
  if (push && location.hash !== `#${view}`) history.replaceState(history.state, "", `#${view}`);
  renderView();
  window.scrollTo({ top: 0 });
}

function renderView() {
  if (!state.user) return;
  ({ home: renderHome, jobs: renderJobs, board: renderBoard, insights: renderInsights, settings: renderSettings })[state.view]?.();
}
function renderAll() {
  renderView();
  renderAlertBadge();
  if (state.detailId) {
    if (jobById(state.detailId)) renderDetail(state.detailId);
    else closeSheet("detail");
  }
}

// =====================================================================
// Shared fragments
// =====================================================================
const statusPill = (s, extra = "") =>
  `<span class="pill ${statusMeta(s).pill} ${extra}"><i class="fas ${statusMeta(s).icon} text-[10px]" aria-hidden="true"></i>${esc(s)}</span>`;
const avatar = (j, size = "w-11 h-11 text-sm") =>
  `<div class="${size} rounded-xl shrink-0 flex items-center justify-center font-extrabold ${AVATAR_TINTS[hashIdx(j.company, AVATAR_TINTS.length)]}" aria-hidden="true">${esc(initials(j.company))}</div>`;
const missingBadges = (j) =>
  missingOf(j)
    .map((k) => `<span class="mini-badge"><i class="fas ${MISSING_CHECKS[k].icon}" aria-hidden="true"></i>${MISSING_CHECKS[k].label}</span>`)
    .join("");

function jobCard(j, { compact = false } = {}) {
  const meta = [j.location && (j.locationText ? `${j.location} · ${j.locationText}` : j.location), j.platform].filter(Boolean);
  const pr = PRIORITY[j.priority];
  const sel = state.select.on;
  const checked = state.select.ids.has(j.id);
  const nextDue = toDate(j.nextStepDate);
  const overdue = nextDue && daysBetween(nextDue, new Date()) >= 0;
  return `
  <button data-job="${esc(j.id)}" class="card fade-up w-full min-w-0 text-left p-3.5 flex gap-3 items-start transition active:scale-[.99] hover:border-primary-300 dark:hover:border-primary-700"
    ${compact ? `draggable="true"` : ""} ${sel ? `role="checkbox" aria-checked="${checked}"` : ""}
    aria-label="${esc(`${j.company}, ${j.position}, ${j.status}`)}">
    ${sel ? `<span class="check mt-2.5"><i class="fas fa-check"></i></span>` : ""}
    ${avatar(j, compact ? "w-9 h-9 text-xs" : "w-11 h-11 text-sm")}
    <div class="flex-1 min-w-0">
      <div class="flex items-center gap-1.5">
        <p class="font-bold truncate">${esc(j.company)}</p>
        ${j.starred ? `<i class="fas fa-star text-amber-400 text-xs" title="Starred"></i>` : ""}
        ${j.priority === "High" ? `<i class="fas fa-fire text-xs ${pr.cls}" title="High priority"></i>` : ""}
        ${j.resumeId || j.resumeBase64 ? `<i class="fas fa-paperclip text-muted text-[11px]" title="Resume attached"></i>` : ""}
      </div>
      <p class="text-sm text-muted truncate">${esc(j.position)}</p>
      ${compact ? "" : `<p class="text-xs text-muted mt-1.5 truncate">${meta.map(esc).join(" · ") || "&nbsp;"}</p>`}
      ${
        j.nextStep && !CLOSED.includes(j.status)
          ? `<p class="text-xs mt-1 truncate ${overdue ? "text-rose-600 dark:text-rose-400 font-semibold" : "text-accent"}"><i class="fas fa-arrow-right text-[10px] mr-1"></i>${esc(j.nextStep)}${nextDue ? ` · ${esc(relDay(nextDue))}` : ""}</p>`
          : ""
      }
      ${!compact && missingOf(j).length ? `<div class="flex flex-wrap gap-1 mt-2">${missingBadges(j)}</div>` : ""}
      ${state.isAdmin && !state.owner && j.ownerEmail ? `<p class="text-[11px] text-accent truncate mt-0.5">${esc(j.ownerEmail)}</p>` : ""}
    </div>
    <div class="flex flex-col items-end gap-1.5 shrink-0">
      ${compact ? "" : statusPill(j.status)}
      <span class="text-[11px] text-muted">${esc(relDay(j.date))}</span>
    </div>
  </button>`;
}

const emptyBlock = (icon, title, sub, cta = "") => `
  <div class="card p-8 text-center fade-up">
    <div class="w-14 h-14 mx-auto rounded-2xl bg-primary-500/10 text-accent flex items-center justify-center text-xl mb-3"><i class="fas ${icon}"></i></div>
    <p class="font-bold">${title}</p>
    <p class="text-sm text-muted mt-1">${sub}</p>
    ${cta}
  </div>`;
const sectionHead = (title, link = "") =>
  `<div class="flex items-center justify-between mt-7 mb-3"><h2 class="font-extrabold text-base">${title}</h2>${link}</div>`;

// =====================================================================
// HOME
// =====================================================================
function renderHome() {
  const el = $("#view-home");
  if (!state.loaded) {
    el.innerHTML = `<div class="skeleton h-28 mb-4"></div><div class="grid grid-cols-2 gap-3"><div class="skeleton h-24"></div><div class="skeleton h-24"></div></div><div class="skeleton h-40 mt-6"></div>`;
    return;
  }
  const jobs = state.jobs;
  const name = (state.user.displayName || "").split(" ")[0];
  const thisWeek = jobs.filter((j) => j.status !== "Wishlist" && (toDate(j.date) || 0) >= startOfWeek()).length;
  const goal = weeklyGoal();
  const pct = Math.min(100, Math.round((thisWeek / goal) * 100));
  const active = jobs.filter((j) => !CLOSED.includes(j.status) && j.status !== "Wishlist").length;
  const interviews = jobs.filter((j) => ["Interview", "Negotiation"].includes(j.status)).length;
  const offers = jobs.filter((j) => j.status === "Offer").length;
  const applied = jobs.filter((j) => j.status !== "Wishlist");
  const responded = applied.filter((j) => reachedRank(j) >= 2 || j.status === "Rejected").length;
  const rate = applied.length ? Math.round((responded / applied.length) * 100) : 0;
  const alerts = computeAlerts();
  const now = new Date();
  const upcoming = jobs
    .filter((j) => toDate(j.interviewDate) && toDate(j.interviewDate) >= startOfDay(now) && !CLOSED.includes(j.status))
    .sort((a, b) => toDate(a.interviewDate) - toDate(b.interviewDate))
    .slice(0, 3);
  const recent = [...jobs].sort((a, b) => (lastActivity(b) || 0) - (lastActivity(a) || 0)).slice(0, 5);
  const missingCounts = Object.fromEntries(Object.keys(MISSING_CHECKS).map((k) => [k, myJobs().filter(MISSING_CHECKS[k].test).length]));
  const anyMissing = Object.values(missingCounts).some(Boolean);

  const stat = (label, value, icon, tint, filter) => `
    <button data-filter-status="${filter}" class="card p-4 text-left min-w-[44%] md:min-w-0 snap-start active:scale-[.98] transition" aria-label="${label}: ${value}">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-muted uppercase tracking-wider">${label}</span>
        <span class="w-8 h-8 rounded-lg flex items-center justify-center ${tint}"><i class="fas ${icon} text-sm"></i></span>
      </div>
      <p class="text-3xl font-extrabold mt-2 tabular-nums">${value}</p>
    </button>`;

  el.innerHTML = `
    <div class="fade-up">
      <p class="text-sm text-muted font-medium">${esc(new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}</p>
      <h2 class="text-2xl md:text-3xl font-extrabold tracking-tight mt-0.5">${greeting()}${name ? `, ${esc(name)}` : ""} 👋</h2>
    </div>
    ${
      !jobs.length
        ? `<div class="mt-5">${emptyBlock(
            "fa-rocket",
            "Let's start your search",
            "Add your first application, or import a CSV from your old tracker.",
            `<div class="flex flex-col sm:flex-row gap-2 justify-center mt-5">
               <button class="btn btn-primary" data-action="new-job"><i class="fas fa-plus"></i>Add application</button>
               <button class="btn btn-ghost" data-action="import"><i class="fas fa-file-import"></i>Import CSV</button>
             </div>`,
          )}</div>`
        : `
    <button data-action="edit-goal" class="card w-full mt-5 p-4 flex items-center gap-4 text-left fade-up active:scale-[.99] transition" aria-label="Weekly goal: ${thisWeek} of ${goal}. Edit goal">
      <div class="ring w-16 h-16 shrink-0 flex items-center justify-center" style="--val:${pct}">
        <div class="w-12 h-12 rounded-full bg-surface flex items-center justify-center font-extrabold text-sm tabular-nums">${pct}%</div>
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-xs font-bold text-muted uppercase tracking-wider">This week</p>
        <p class="text-lg font-extrabold"><span class="tabular-nums">${thisWeek}</span> <span class="text-muted font-semibold text-base">/ ${goal} applications</span></p>
        <p class="text-xs text-muted mt-0.5">${thisWeek >= goal ? "Goal reached — great work! 🎉" : `${goal - thisWeek} more to hit your goal`}</p>
      </div>
      <i class="fas fa-pen text-muted text-xs"></i>
    </button>

    <div class="flex md:grid md:grid-cols-4 gap-3 mt-3 overflow-x-auto no-scrollbar snap-x -mx-4 px-4 md:mx-0 md:px-0">
      ${stat("Active", active, "fa-bolt", "bg-sky-500/15 text-sky-700 dark:text-sky-300", "Active")}
      ${stat("Interviews", interviews, "fa-comments", "bg-amber-500/15 text-amber-700 dark:text-amber-300", "Interview")}
      ${stat("Offers", offers, "fa-trophy", "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", "Offer")}
      ${stat("Response", rate + "%", "fa-reply", "bg-primary-500/15 text-accent", "All")}
    </div>

    ${
      anyMissing
        ? `<div class="card mt-3 p-4 fade-up">
        <div class="flex items-center justify-between gap-2">
          <p class="font-extrabold text-sm"><i class="fas fa-wand-magic-sparkles text-accent mr-1.5"></i>Fill the gaps</p>
          ${
            missingCounts.resume && defaultResume()
              ? `<button class="btn btn-soft !min-h-[2.25rem] !px-3 text-xs" data-action="attach-default">Attach default resume</button>`
              : !defaultResume() && missingCounts.resume
                ? `<button class="btn btn-soft !min-h-[2.25rem] !px-3 text-xs" data-view="settings">Set default resume</button>`
                : ""
          }
        </div>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
          ${Object.entries(missingCounts)
            .map(
              ([k, n]) => `<button data-missing="${k}" class="rounded-xl bg-surface2 px-3 py-2.5 text-left active:scale-[.98] transition ${n ? "" : "opacity-50"}" ${n ? "" : "disabled"} aria-label="${n} ${MISSING_CHECKS[k].label.toLowerCase()} — tap to fix">
                <span class="block text-xl font-extrabold tabular-nums">${n}</span>
                <span class="block text-xs text-muted font-semibold">${MISSING_CHECKS[k].label.replace("No ", "missing ")}</span></button>`,
            )
            .join("")}
        </div>
      </div>`
        : ""
    }

    ${
      alerts.length
        ? sectionHead(
            `Needs attention <span class="ml-1 pill bg-rose-500/15 text-rose-700 dark:text-rose-300">${alerts.length}</span>`,
            `<button data-action="open-alerts" class="text-sm font-bold text-accent py-1">See all</button>`,
          ) + `<div class="grid gap-2 md:grid-cols-2">${alerts.slice(0, 4).map(alertRow).join("")}</div>`
        : ""
    }
    ${
      upcoming.length
        ? sectionHead("Upcoming interviews") +
          `<div class="grid gap-2 md:grid-cols-3">${upcoming
            .map(
              (j) => `
          <button data-job="${esc(j.id)}" class="card p-4 text-left flex items-center gap-3 active:scale-[.99] transition">
            <div class="w-12 shrink-0 text-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 py-1.5">
              <p class="text-[10px] font-bold uppercase">${esc(fmtDate(j.interviewDate, { month: "short" }))}</p>
              <p class="text-lg font-extrabold leading-tight">${toDate(j.interviewDate).getDate()}</p>
            </div>
            <div class="min-w-0">
              <p class="font-bold truncate">${esc(j.company)}</p>
              <p class="text-xs text-muted truncate">${esc(toDate(j.interviewDate).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))} · ${esc(relDay(j.interviewDate))}</p>
            </div>
          </button>`,
            )
            .join("")}</div>`
        : ""
    }
    ${sectionHead("Recent activity", `<button data-view="jobs" class="text-sm font-bold text-accent py-1">View all</button>`)}
    <div class="grid gap-3 md:grid-cols-2">${recent.map((j) => jobCard(j)).join("")}</div>`
    }`;
}

// =====================================================================
// JOBS LIST + selection
// =====================================================================
function filteredJobs() {
  const f = state.filter;
  const q = f.text.trim().toLowerCase();
  const list = state.jobs.filter((j) => {
    if (f.status === "Active" && (CLOSED.includes(j.status) || j.status === "Wishlist")) return false;
    if (!["All", "Active"].includes(f.status) && j.status !== f.status) return false;
    if (f.priority !== "All" && (j.priority || "Medium") !== f.priority) return false;
    if (f.mode !== "All" && j.location !== f.mode) return false;
    if (f.starred && !j.starred) return false;
    if (f.missing && !MISSING_CHECKS[f.missing]?.test(j)) return false;
    if (q) {
      const hay = [j.company, j.position, j.notes, j.platform, j.location, j.locationText, j.recruiterName, j.recruiterEmail, j.referral, j.nextStep, j.ownerEmail]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const by = {
    updated: (a, b) => (lastActivity(b) || 0) - (lastActivity(a) || 0),
    "applied-desc": (a, b) => (toDate(b.date) || 0) - (toDate(a.date) || 0),
    "applied-asc": (a, b) => (toDate(a.date) || 0) - (toDate(b.date) || 0),
    company: (a, b) => String(a.company).localeCompare(String(b.company)),
    priority: (a, b) => (PRIORITY[a.priority]?.order ?? 1) - (PRIORITY[b.priority]?.order ?? 1),
    salary: (a, b) => salaryNum(b.salary) - salaryNum(a.salary),
    next: (a, b) => (toDate(a.nextStepDate) || 8e15) - (toDate(b.nextStepDate) || 8e15),
  }[state.sort];
  return list.sort(by || (() => 0));
}

function renderJobs() {
  const counts = { All: state.jobs.length, Active: state.jobs.filter((j) => !CLOSED.includes(j.status) && j.status !== "Wishlist").length };
  STATUS_LIST.forEach((s) => (counts[s] = state.jobs.filter((j) => j.status === s).length));
  const chips = ["All", "Active", ...STATUS_LIST.filter((s) => counts[s] > 0 || state.filter.status === s)];
  $("#statusChips").innerHTML =
    (state.filter.missing
      ? `<button class="chip" data-action="clear-missing" aria-pressed="true" aria-label="Remove filter ${MISSING_CHECKS[state.filter.missing].label}"><i class="fas ${MISSING_CHECKS[state.filter.missing].icon}"></i>${MISSING_CHECKS[state.filter.missing].label}<i class="fas fa-xmark ml-1"></i></button>`
      : "") +
    chips
      .map(
        (s) =>
          `<button class="chip" data-chip="${s}" aria-pressed="${state.filter.status === s}">${
            STATUSES[s] ? `<span class="w-2 h-2 rounded-full ${statusMeta(s).dot}"></span>` : ""
          }${s}<span class="count">${counts[s]}</span></button>`,
      )
      .join("");
  const extra = (state.filter.priority !== "All") + (state.filter.mode !== "All") + state.filter.starred + !!state.filter.missing;
  $("#sortBtn").innerHTML = `<i class="fas fa-sliders"></i>${
    extra ? `<span class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-solid text-white text-[10px] font-bold flex items-center justify-center">${extra}</span>` : ""
  }`;
  renderSelectUI();

  if (!state.loaded) {
    $("#jobList").innerHTML = `<div class="skeleton h-24"></div>`.repeat(4);
    return;
  }
  const list = filteredJobs();
  $("#jobList").innerHTML = list.length
    ? list.map((j) => jobCard(j)).join("") + `<p class="text-center text-xs text-muted py-4 md:col-span-2 xl:col-span-3">${list.length} of ${state.jobs.length} applications${state.isAdmin && state.owner ? ` · ${esc(ownerLabel(state.owner))}` : ""}</p>`
    : `<div class="md:col-span-2 xl:col-span-3">${emptyBlock(
        "fa-magnifying-glass",
        state.jobs.length ? "No matches" : "No applications yet",
        state.jobs.length ? "Try a different search or filter." : "Tap + to add your first one.",
        state.jobs.length ? `<button class="btn btn-ghost mt-4" data-action="clear-filters">Clear filters</button>` : "",
      )}</div>`;
}

function renderSelectUI() {
  const on = state.select.on;
  $("#selectBtn").setAttribute("aria-pressed", on);
  $("#selectBtn").classList.toggle("!bg-solid", on);
  $("#selectBtn").classList.toggle("!text-white", on);
  $("#selectBar").classList.toggle("hidden", !on);
  $("#selectBar").classList.toggle("flex", on);
  $("#bulkBar").classList.toggle("hidden", !on);
  $("#selCount").textContent = `${state.select.ids.size} selected`;
  $$("#bulkBar [data-bulk]").forEach((b) => (b.disabled = !state.select.ids.size));
}
function enterSelect(firstId) {
  state.select.on = true;
  state.select.ids = new Set(firstId ? [firstId] : []);
  haptic();
  renderJobs();
}
function exitSelect() {
  state.select = { on: false, ids: new Set() };
  renderJobs();
}
function toggleSelect(id) {
  const s = state.select.ids;
  s.has(id) ? s.delete(id) : s.add(id);
  const card = $(`#jobList [data-job="${CSS.escape(id)}"]`);
  card?.setAttribute("aria-checked", s.has(id));
  renderSelectUI();
}

// Long-press a card to start selecting
(() => {
  let timer = null,
    fired = false;
  const list = $("#jobList");
  list.addEventListener(
    "touchstart",
    (e) => {
      const card = e.target.closest("[data-job]");
      if (!card || state.select.on) return;
      fired = false;
      timer = setTimeout(() => {
        fired = true;
        enterSelect(card.dataset.job);
      }, 480);
    },
    { passive: true },
  );
  const cancel = () => clearTimeout(timer);
  list.addEventListener("touchmove", cancel, { passive: true });
  list.addEventListener("touchend", (e) => {
    cancel();
    if (fired) e.preventDefault(); // don't open the detail after a long-press
  });
  list.addEventListener("contextmenu", (e) => {
    const card = e.target.closest("[data-job]");
    if (card && !state.select.on && matchMedia("(pointer: fine)").matches) {
      e.preventDefault();
      enterSelect(card.dataset.job);
    }
  });
})();

function openSortSheet() {
  const f = state.filter;
  const opt = (name, val, label, cur) => `<button class="chip" data-set="${name}" data-val="${val}" aria-pressed="${cur === val}">${label}</button>`;
  openGeneric(`
    <div class="px-5 pt-2 pb-5 space-y-5">
      <div class="flex items-center justify-between"><h3 class="font-extrabold text-lg">Sort &amp; filter</h3>
        <button class="text-sm font-bold text-accent" data-action="clear-filters">Reset</button></div>
      <div><span class="label">Sort by</span><div class="flex flex-wrap gap-2">
        ${[["updated", "Recently updated"], ["applied-desc", "Newest applied"], ["applied-asc", "Oldest applied"], ["next", "Next step due"], ["priority", "Priority"], ["company", "Company A–Z"], ["salary", "Salary"]]
          .map(([v, l]) => opt("sort", v, l, state.sort))
          .join("")}</div></div>
      <div><span class="label">Missing</span><div class="flex flex-wrap gap-2">
        ${opt("missing", "", "Any", f.missing)}${Object.entries(MISSING_CHECKS)
          .map(([k, v]) => opt("missing", k, v.label, f.missing))
          .join("")}</div></div>
      <div><span class="label">Priority</span><div class="flex flex-wrap gap-2">
        ${["All", "High", "Medium", "Low"].map((v) => opt("priority", v, v, f.priority)).join("")}</div></div>
      <div><span class="label">Work type</span><div class="flex flex-wrap gap-2">
        ${["All", ...WORK_TYPES].map((v) => opt("mode", v, v, f.mode)).join("")}</div></div>
      <div><span class="label">Show</span><div class="flex flex-wrap gap-2">
        ${opt("starred", "false", "Everything", String(f.starred))}${opt("starred", "true", "★ Starred only", String(f.starred))}</div></div>
      <button class="btn btn-primary w-full" data-close>Show ${filteredJobs().length} results</button>
    </div>`);
}

// =====================================================================
// BOARD
// =====================================================================
function renderBoard() {
  const el = $("#view-board");
  const cols = STATUS_LIST.filter((s) => !["Withdrawn", "Ghosted"].includes(s) || state.jobs.some((j) => j.status === s));
  el.innerHTML = `
    <p class="text-sm text-muted mb-3 md:hidden"><i class="fas fa-hand-pointer mr-1"></i>Swipe across stages · tap a card to move it</p>
    <p class="text-sm text-muted mb-3 hidden md:block"><i class="fas fa-up-down-left-right mr-1"></i>Drag cards between columns, or open a card to change its status</p>
    <div class="board flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 md:-mx-8 md:px-8 pb-4">
      ${cols
        .map((s) => {
          const items = state.jobs.filter((j) => j.status === s).sort((a, b) => (lastActivity(b) || 0) - (lastActivity(a) || 0));
          return `
          <section class="board-col" data-col="${s}" aria-label="${s}: ${items.length}">
            <div class="flex items-center gap-2 px-1 mb-2">
              <span class="w-2.5 h-2.5 rounded-full ${statusMeta(s).dot}"></span>
              <h3 class="font-bold text-sm">${s}</h3>
              <span class="text-xs text-muted font-semibold ml-auto tabular-nums">${items.length}</span>
            </div>
            <div class="board-drop rounded-2xl bg-surface2/70 p-2 space-y-2 min-h-[50vh] md:min-h-[60vh]">
              ${items.map((j) => jobCard(j, { compact: true })).join("") || `<p class="text-xs text-muted text-center py-8">Nothing here yet</p>`}
            </div>
          </section>`;
        })
        .join("")}
    </div>`;
  $$("[draggable]", el).forEach((card) => {
    card.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/plain", card.dataset.job);
      card.classList.add("dragging");
    });
    card.addEventListener("dragend", () => card.classList.remove("dragging"));
  });
  $$(".board-col", el).forEach((col) => {
    col.addEventListener("dragover", (e) => {
      e.preventDefault();
      col.classList.add("drag-over");
    });
    col.addEventListener("dragleave", (e) => !col.contains(e.relatedTarget) && col.classList.remove("drag-over"));
    col.addEventListener("drop", (e) => {
      e.preventDefault();
      col.classList.remove("drag-over");
      const id = e.dataTransfer.getData("text/plain");
      if (id) changeStatus(id, col.dataset.col);
    });
  });
}

// =====================================================================
// INSIGHTS
// =====================================================================
function renderInsights() {
  const el = $("#view-insights");
  const applied = state.jobs.filter((j) => j.status !== "Wishlist");
  if (!applied.length) {
    el.innerHTML = emptyBlock("fa-chart-simple", "No data yet", "Insights appear once you've logged a few applications.");
    return;
  }
  const n = applied.length;
  const stage = (r) => applied.filter((j) => reachedRank(j) >= r).length;
  const funnel = [
    ["Applied", n],
    ["Heard back", applied.filter((j) => reachedRank(j) >= 2 || j.status === "Rejected").length],
    ["Interviewed", stage(4)],
    ["Offers", stage(6)],
  ];
  const weeks = [];
  const ws = startOfWeek();
  for (let i = 7; i >= 0; i--) {
    const s = new Date(ws);
    s.setDate(s.getDate() - i * 7);
    const e = new Date(s);
    e.setDate(e.getDate() + 7);
    weeks.push({ s, count: applied.filter((j) => ((d) => d && d >= s && d < e)(toDate(j.date))).length });
  }
  const wMax = Math.max(1, ...weeks.map((w) => w.count), weeklyGoal());
  const srcMap = {};
  applied.forEach((j) => {
    const k = (j.platform || "Unknown").trim() || "Unknown";
    srcMap[k] = srcMap[k] || { n: 0, resp: 0 };
    srcMap[k].n++;
    if (reachedRank(j) >= 2) srcMap[k].resp++;
  });
  let sources = Object.entries(srcMap).sort((a, b) => b[1].n - a[1].n);
  if (sources.length > 6) {
    const other = sources.slice(5).reduce((a, [, v]) => ({ n: a.n + v.n, resp: a.resp + v.resp }), { n: 0, resp: 0 });
    sources = [...sources.slice(0, 5), ["Other", other]];
  }
  const sMax = Math.max(1, ...sources.map(([, v]) => v.n));
  const statusCounts = STATUS_LIST.map((s) => [s, state.jobs.filter((j) => j.status === s).length]).filter(([, c]) => c);
  const stMax = Math.max(1, ...statusCounts.map(([, c]) => c));
  const gaps = applied
    .map((j) => {
      const a = toDate(j.date);
      const first = (j.statusHistory || []).find((h) => statusMeta(h.status).rank >= 2 || h.status === "Rejected");
      const f = first && toDate(first.at);
      return a && f ? daysBetween(a, f) : null;
    })
    .filter((x) => x !== null && x >= 0);
  const avgGap = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const kpi = (label, value, sub) => `
    <div class="card p-4"><p class="text-xs font-bold text-muted uppercase tracking-wider">${label}</p>
    <p class="text-2xl font-extrabold mt-1 tabular-nums">${value}</p><p class="text-xs text-muted mt-0.5">${sub}</p></div>`;

  el.innerHTML = `
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 fade-up">
      ${kpi("Response rate", pct(funnel[1][1], n) + "%", `${funnel[1][1]} of ${n} replied`)}
      ${kpi("Interview rate", pct(funnel[2][1], n) + "%", `${funnel[2][1]} reached interviews`)}
      ${kpi("Offer rate", pct(funnel[3][1], n) + "%", plural(funnel[3][1], "offer"))}
      ${kpi("Avg. reply time", avgGap === null ? "—" : `${avgGap}d`, avgGap === null ? "Tracked from new status changes" : `across ${plural(gaps.length, "reply")}`.replace("replys", "replies"))}
    </div>
    <div class="grid md:grid-cols-2 gap-3 mt-3">
      <div class="card p-5 fade-up">
        <h3 class="font-extrabold">Applications per week</h3>
        <p class="text-xs text-muted">Last 8 weeks · dashed line = goal of ${weeklyGoal()}</p>
        <div class="relative mt-6">
          <div class="absolute inset-x-0 border-t border-dashed border-line" style="bottom:${(weeklyGoal() / wMax) * 100}%"></div>
          <div class="flex items-end gap-2 h-40 relative">
          ${weeks
            .map(
              (w, i) => `<div class="bar-col flex-1 h-full flex flex-col justify-end items-center relative outline-none" tabindex="0" aria-label="${w.count} applications, week of ${esc(fmtDate(w.s, { month: "short", day: "numeric" }))}">
                  <span class="tip">${w.count} · week of ${esc(fmtDate(w.s, { month: "short", day: "numeric" }))}</span>
                  <div class="bar-v w-full max-w-[28px] ${i === 7 ? "is-now" : ""}" style="height:${(w.count / wMax) * 100}%"></div>
                </div>`,
            )
            .join("")}
          </div>
        </div>
        <div class="flex gap-2 mt-2 border-t border-line pt-2">${weeks
          .map((w, i) => `<span class="flex-1 text-center text-[10px] text-muted">${i === 7 ? "Now" : esc(fmtDate(w.s, { day: "numeric", month: "numeric" }))}</span>`)
          .join("")}</div>
      </div>
      <div class="card p-5 fade-up">
        <h3 class="font-extrabold">Pipeline funnel</h3>
        <p class="text-xs text-muted">How far your applications get</p>
        <div class="space-y-4 mt-5">
          ${funnel
            .map(
              ([label, c]) => `
            <div class="bar-col relative outline-none" tabindex="0">
              <span class="tip">${c} of ${n} · ${pct(c, n)}%</span>
              <div class="flex justify-between text-sm mb-1.5"><span class="font-semibold">${label}</span><span class="text-muted tabular-nums">${c} <span class="text-xs">(${pct(c, n)}%)</span></span></div>
              <div class="bg-surface2 rounded-r"><div class="bar-h" style="width:${pct(c, n)}%"></div></div>
            </div>`,
            )
            .join("")}
        </div>
      </div>
      <div class="card p-5 fade-up">
        <h3 class="font-extrabold">Where you apply</h3>
        <p class="text-xs text-muted">Applications by source, with reply rate</p>
        <div class="space-y-3.5 mt-5">
          ${sources
            .map(
              ([name, v]) => `
            <div class="bar-col relative outline-none" tabindex="0">
              <span class="tip">${v.n} applied · ${v.resp} progressed</span>
              <div class="flex justify-between text-sm mb-1.5"><span class="font-semibold truncate">${esc(name)}</span><span class="text-muted tabular-nums shrink-0 ml-2">${v.n} · <span class="text-xs">${pct(v.resp, v.n)}% reply</span></span></div>
              <div class="bg-surface2 rounded-r"><div class="bar-h" style="width:${(v.n / sMax) * 100}%"></div></div>
            </div>`,
            )
            .join("")}
        </div>
      </div>
      <div class="card p-5 fade-up">
        <h3 class="font-extrabold">By status</h3>
        <p class="text-xs text-muted">Tap a status to see those applications</p>
        <div class="space-y-1 mt-4">
          ${statusCounts
            .map(
              ([s, c]) => `
            <button data-filter-status="${s}" class="w-full flex items-center gap-3 py-2 px-2 -mx-2 rounded-xl hover:bg-surface2 active:bg-surface2">
              <span class="w-28 shrink-0 text-left">${statusPill(s)}</span>
              <div class="flex-1 bg-surface2 rounded-r"><div class="bar-h" style="width:${(c / stMax) * 100}%"></div></div>
              <span class="w-8 text-right text-sm font-bold tabular-nums">${c}</span>
            </button>`,
            )
            .join("")}
        </div>
      </div>
    </div>`;
}

// =====================================================================
// SETTINGS
// =====================================================================
function settingsRow(icon, title, sub, right, attrs = "") {
  const tag = attrs ? "button" : "div";
  return `
    <${tag} ${attrs} class="w-full flex items-center gap-3 px-4 py-3.5 text-left ${attrs ? "active:bg-surface2 hover:bg-surface2" : ""}">
      <span class="w-9 h-9 rounded-xl bg-primary-500/10 text-accent flex items-center justify-center shrink-0"><i class="fas ${icon}"></i></span>
      <span class="flex-1 min-w-0"><span class="block font-semibold text-sm">${title}</span>${sub ? `<span class="block text-xs text-muted">${sub}</span>` : ""}</span>
      ${right || ""}
    </${tag}>`;
}
const chevron = `<i class="fas fa-chevron-right text-muted text-xs"></i>`;

function renderSettings() {
  const u = state.user;
  const mode = store.get("jt_mode", "system");
  const palette = store.get("jt_palette", DEFAULT_PALETTE);
  const notif = "Notification" in window ? Notification.permission : "unsupported";
  const isStandalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const def = defaultResume();
  const usage = (id) => state.jobs.filter((j) => j.resumeId === id).length;
  const last = lastBulk();
  const audit = (state.settings.audit || []).slice().reverse().slice(0, 15);
  const mine = myJobs();
  const missingResume = mine.filter(MISSING_CHECKS.resume.test).length;
  const notesFixable = mine.filter((j) => Object.keys(backfillPatch(j)).length).length;

  $("#view-settings").innerHTML = `
    <div class="max-w-2xl mx-auto space-y-6 fade-up">
      <div class="card p-4 flex items-center gap-4">
        <div class="avatar-slot w-14 h-14 rounded-2xl bg-solid text-white flex items-center justify-center text-xl font-bold overflow-hidden shrink-0">${avatarInner()}</div>
        <div class="flex-1 min-w-0">
          <p class="font-extrabold text-lg truncate">${esc(u.displayName || "You")}</p>
          <p class="text-sm text-muted truncate">${esc(u.email || "")}</p>
          <p class="text-xs mt-1 text-accent font-semibold">${backend.kind === "local" ? "Local mode" : state.isAdmin ? "Administrator" : "Standard user"}</p>
        </div>
        ${backend.kind === "local" ? `<button class="btn btn-ghost !min-h-[2.4rem]" data-action="set-name">Edit</button>` : ""}
      </div>

      <section aria-labelledby="h-appearance">
        <h3 id="h-appearance" class="label px-1">Appearance</h3>
        <div class="card p-4 space-y-5">
          <div class="seg" role="group" aria-label="Colour mode">
            ${[["system", "fa-circle-half-stroke", "Auto"], ["light", "fa-sun", "Light"], ["dark", "fa-moon", "Dark"]]
              .map(([v, i, l]) => `<button data-mode="${v}" aria-pressed="${mode === v}"><i class="fas ${i} mr-1.5"></i>${l}</button>`)
              .join("")}
          </div>
          <div>
            <p class="text-sm font-semibold">Signature themes</p>
            <p class="text-xs text-muted mb-3">Base · surface · accent combinations from your colour collection</p>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              ${SIGNATURE_THEMES.map(
                (t) => `<button class="theme-card" data-pal="${t.id}" aria-pressed="${palette === t.id}" aria-label="${t.name} theme">
                  <div class="theme-swatches">${t.sw.map((c) => `<span style="background:${c}"></span>`).join("")}</div>
                  <p class="text-sm font-bold mt-2 truncate">${t.name}</p>
                  <p class="text-[11px] text-muted truncate">${t.mood}</p>
                </button>`,
              ).join("")}
            </div>
          </div>
          <div>
            <p class="text-sm font-semibold mb-3">Classic accents</p>
            <div class="grid grid-cols-6 gap-2">
              ${CLASSIC_PALETTES.map(
                (p) => `<button data-pal="${p.id}" class="flex flex-col items-center gap-1.5" aria-label="${p.name} theme">
                    <span class="swatch" style="background:${p.hex}" aria-pressed="${palette === p.id}"></span>
                    <span class="text-[11px] font-semibold ${palette === p.id ? "text-ink" : "text-muted"}">${p.name}</span>
                  </button>`,
              ).join("")}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="h-resumes">
        <h3 id="h-resumes" class="label px-1">Resumes</h3>
        <div class="card overflow-hidden">
          <div class="p-4">
            <p class="text-sm font-semibold">Default resume</p>
            <p class="text-xs text-muted mb-3">Your base resume. New applications use it automatically.</p>
            ${
              def
                ? `<div class="flex items-center gap-3 p-3 rounded-2xl bg-surface2">
                    <span class="w-11 h-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0"><i class="fas fa-file-pdf"></i></span>
                    <span class="flex-1 min-w-0"><span class="block text-sm font-bold truncate">${esc(def.name)}</span>
                    <span class="block text-xs text-muted">${fmtBytes(def.size || 0)} · used by ${plural(usage(def.id), "application")}</span></span>
                  </div>
                  <div class="grid grid-cols-3 gap-2 mt-3">
                    <button class="btn btn-ghost !min-h-[2.5rem] text-xs" data-preview-resume="${esc(def.id)}"><i class="fas fa-eye"></i>Preview</button>
                    <button class="btn btn-ghost !min-h-[2.5rem] text-xs" data-action="upload-default"><i class="fas fa-arrow-up-from-bracket"></i>Replace</button>
                    <button class="btn btn-ghost !min-h-[2.5rem] text-xs text-rose-600 dark:text-rose-400" data-delete-resume="${esc(def.id)}"><i class="fas fa-trash-can"></i>Delete</button>
                  </div>`
                : `<button class="w-full p-4 rounded-2xl border-2 border-dashed border-line text-sm font-semibold text-muted flex items-center justify-center gap-2" data-action="upload-default">
                    <i class="fas fa-arrow-up-from-bracket"></i>Upload default resume (PDF, max 700 KB)</button>`
            }
          </div>
          ${
            def
              ? `<div class="border-t border-line">${settingsRow(
                  "fa-paperclip",
                  "Attach default resume to applications",
                  missingResume ? `${plural(missingResume, "application")} without a resume` : "Every application has a resume",
                  chevron,
                  `data-action="attach-default"`,
                )}</div>`
              : ""
          }
          ${
            state.resumes.filter((r) => r.id !== def?.id).length
              ? `<div class="border-t border-line px-4 pt-3 pb-2"><p class="text-xs font-bold text-muted uppercase tracking-wider">Library</p></div>
                 <div class="divide-y divide-line">${state.resumes
                   .filter((r) => r.id !== def?.id)
                   .map(
                     (r) => `<div class="flex items-center gap-2 px-4 py-2.5">
                       <i class="fas fa-file-pdf text-rose-500 w-5 text-center"></i>
                       <span class="flex-1 min-w-0"><span class="block text-sm font-semibold truncate">${esc(r.name)}</span>
                       <span class="block text-xs text-muted">${fmtBytes(r.size || 0)} · ${plural(usage(r.id), "application")}</span></span>
                       <button class="icon-btn" data-preview-resume="${esc(r.id)}" aria-label="Preview ${esc(r.name)}" title="Preview"><i class="fas fa-eye"></i></button>
                       <button class="icon-btn" data-default-resume="${esc(r.id)}" aria-label="Make ${esc(r.name)} the default" title="Make default"><i class="far fa-star"></i></button>
                       <button class="icon-btn" data-delete-resume="${esc(r.id)}" aria-label="Delete ${esc(r.name)}" title="Delete"><i class="fas fa-trash-can"></i></button>
                     </div>`,
                   )
                   .join("")}</div>`
              : ""
          }
        </div>
      </section>

      <section aria-labelledby="h-data">
        <h3 id="h-data" class="label px-1">Data</h3>
        <div class="card divide-y divide-line overflow-hidden">
          ${settingsRow("fa-wand-magic-sparkles", "Fill missing fields from notes", notesFixable ? `${plural(notesFixable, "application")} have details in notes (email, salary, link, city)` : "Nothing to fill right now", chevron, `data-action="backfill"`)}
          ${settingsRow("fa-file-import", "Import CSV", "Preview, check duplicates, then import", chevron, `data-action="import"`)}
          ${settingsRow("fa-file-export", "Export CSV", `Download all ${plural(state.jobs.length, "application")}`, chevron, `data-action="export"`)}
          ${settingsRow("fa-shield-halved", "Download backup", "Full JSON backup of your applications", chevron, `data-action="backup"`)}
          ${last ? settingsRow("fa-rotate-left", `Undo: ${esc(last.label)}`, `${plural(last.count, "application")} · ${esc(fmtDateTime(last.at))}`, chevron, `data-action="undo-bulk"`) : ""}
          ${backend.kind === "local" ? settingsRow("fa-circle-info", "Stored on this device", "Add Firebase keys in config.js to sync across devices.", "") : ""}
        </div>
      </section>

      ${
        audit.length
          ? `<section aria-labelledby="h-audit">
        <h3 id="h-audit" class="label px-1">Activity log</h3>
        <div class="card divide-y divide-line overflow-hidden">
          ${audit
            .map(
              (a) => `<div class="px-4 py-3 flex items-start gap-3">
              <i class="fas ${a.undo ? "fa-rotate-left" : "fa-bolt"} text-muted mt-1 w-4 text-center"></i>
              <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold">${esc(a.action)}</p>
                <p class="text-xs text-muted">${esc(fmtDateTime(a.at))} · ${plural(a.count || 0, "application")}${a.failed ? ` · ${a.failed} failed` : ""}${a.file ? ` · ${esc(a.file)}` : ""}</p>
              </div></div>`,
            )
            .join("")}
        </div>
      </section>`
          : ""
      }

      <section aria-labelledby="h-prod">
        <h3 id="h-prod" class="label px-1">App</h3>
        <div class="card divide-y divide-line overflow-hidden">
          ${settingsRow("fa-bullseye", "Weekly goal", `${weeklyGoal()} applications per week`, chevron, `data-action="edit-goal"`)}
          ${settingsRow(
            "fa-bell",
            "Phone notifications",
            notif === "granted" ? "On — you'll be alerted about due follow-ups" : notif === "denied" ? "Blocked in browser settings" : notif === "unsupported" ? (isIOS && !isStandalone ? "Install the app to enable" : "Not supported on this browser") : "Get alerts for follow-ups and interviews",
            notif === "granted" ? `<i class="fas fa-check text-emerald-500"></i>` : chevron,
            notif === "default" ? `data-action="enable-notifs"` : "",
          )}
          ${isStandalone ? "" : settingsRow("fa-mobile-screen-button", "Install app", isIOS ? "Tap Share → Add to Home Screen" : "Add JobTrackr to your home screen", chevron, `data-action="install"`)}
          ${settingsRow("fa-robot", "Shortcuts & AI agent links", "Keyboard shortcuts and deep links for assistants like Muse", chevron, `data-action="help"`)}
        </div>
      </section>

      ${backend.kind === "firebase" ? `<button class="btn w-full bg-rose-500/10 text-rose-600 dark:text-rose-400" data-action="logout"><i class="fas fa-arrow-right-from-bracket"></i>Log out</button>` : ""}

      <section aria-labelledby="h-about">
        <h3 id="h-about" class="label px-1">About</h3>
        <div class="card p-5">
          <div class="flex items-center gap-4">
            <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-800 text-white flex items-center justify-center font-extrabold text-lg shrink-0">VR</div>
            <div><p class="font-extrabold">Vijay Raj</p><p class="text-sm text-accent font-semibold">Data Engineer &amp; Full-Stack Developer</p></div>
          </div>
          <p class="text-sm text-muted mt-4 leading-relaxed">Job searching shouldn't feel like a second job. I built JobTrackr to bring engineering discipline to the chaos of career hunting.</p>
          <div class="flex gap-2 mt-4">
            <a class="icon-btn bg-surface2" href="https://vijayraj.vercel.app/" target="_blank" rel="noopener" aria-label="Portfolio" title="Portfolio"><i class="fas fa-globe"></i></a>
            <a class="icon-btn bg-surface2" href="mailto:vijayrajck2@gmail.com" aria-label="Email" title="Email"><i class="fas fa-envelope"></i></a>
            <a class="icon-btn bg-surface2" href="https://www.linkedin.com/in/vijay-raj-02/" target="_blank" rel="noopener" aria-label="LinkedIn" title="LinkedIn"><i class="fab fa-linkedin-in"></i></a>
            <a class="icon-btn bg-surface2" href="https://github.com/Vijayrajdev" target="_blank" rel="noopener" aria-label="GitHub" title="GitHub"><i class="fab fa-github"></i></a>
          </div>
        </div>
        <p class="text-center text-xs text-muted mt-4">JobTrackr v2.1 · © 2026</p>
      </section>
    </div>`;
}

// =====================================================================
// DETAIL
// =====================================================================
function renderDetail(id) {
  const j = jobById(id);
  if (!j) return;
  state.detailId = id;
  const link = safeUrl(j.jobLink);
  const li = safeUrl(j.recruiterLinkedIn);
  const hist = [...(j.statusHistory || [])].sort((a, b) => (toDate(b.at) || 0) - (toDate(a.at) || 0));
  const info = (icon, label, value) =>
    value
      ? `<div class="flex items-start gap-3 py-3"><i class="fas ${icon} w-5 text-center text-muted mt-0.5" aria-hidden="true"></i>
           <div class="min-w-0 flex-1"><p class="text-xs text-muted font-semibold">${label}</p><div class="text-sm font-semibold break-words">${value}</div></div></div>`
      : "";
  const action = (icon, label, attrs, disabled = false) => `
    <button ${attrs} ${disabled ? "disabled" : ""} class="flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-surface2 active:scale-95 transition disabled:opacity-40" aria-label="${label}">
      <i class="fas ${icon} text-accent text-lg" aria-hidden="true"></i><span class="text-[11px] font-bold">${label}</span></button>`;
  const rName = resumeNameOf(j);
  const nextDue = toDate(j.nextStepDate);
  const missing = missingOf(j);
  const jid = esc(j.id);

  $("#detailBody").innerHTML = `
    <div class="sticky top-0 z-10 bg-surface px-3 pt-1 pb-2 flex items-center gap-1">
      <button class="icon-btn" data-close aria-label="Close" title="Close"><i class="fas fa-xmark text-lg"></i></button>
      <div class="flex-1"></div>
      <button class="icon-btn" data-action="star" data-id="${jid}" aria-label="${j.starred ? "Unstar" : "Star"}" title="${j.starred ? "Unstar" : "Star"}"><i class="${j.starred ? "fas text-amber-400" : "far"} fa-star"></i></button>
      <button class="icon-btn" data-action="duplicate" data-id="${jid}" aria-label="Duplicate application" title="Duplicate"><i class="fas fa-clone"></i></button>
      <button class="icon-btn" data-action="edit" data-id="${jid}" aria-label="Edit application" title="Edit"><i class="fas fa-pen"></i></button>
      <button class="icon-btn hover:!text-rose-500" data-action="delete" data-id="${jid}" aria-label="Delete application" title="Delete"><i class="fas fa-trash-can"></i></button>
    </div>
    <div class="px-5 pb-8">
      <div class="flex items-center gap-4">
        ${avatar(j, "w-16 h-16 text-xl rounded-2xl")}
        <div class="min-w-0">
          <h2 class="text-xl font-extrabold leading-tight">${esc(j.company)}</h2>
          <p class="text-muted font-medium">${esc(j.position)}</p>
          <div class="flex flex-wrap gap-1.5 mt-2">
            ${j.priority ? `<span class="pill bg-surface2 ${PRIORITY[j.priority]?.cls || ""}"><i class="fas ${PRIORITY[j.priority]?.icon || "fa-minus"}"></i>${esc(j.priority)}</span>` : ""}
            ${j.location ? `<span class="pill bg-surface2 text-muted"><i class="fas fa-location-dot"></i>${esc(j.location)}${j.locationText ? ` · ${esc(j.locationText)}` : ""}</span>` : ""}
            ${j.salary ? `<span class="pill bg-surface2 text-muted"><i class="fas fa-indian-rupee-sign"></i>${esc(j.salary)}</span>` : ""}
          </div>
        </div>
      </div>

      ${
        missing.length
          ? `<div class="flex flex-wrap items-center gap-1.5 mt-4">${missingBadges(j)}
             <button class="text-xs font-bold text-accent ml-1 py-1" data-action="edit" data-id="${jid}">Fill in</button></div>`
          : ""
      }

      <p class="label mt-6" id="statusLbl">Status</p>
      <div class="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 pb-1" role="radiogroup" aria-labelledby="statusLbl">
        ${STATUS_LIST.map(
          (s) =>
            `<button class="chip shrink-0" role="radio" data-set-status="${s}" data-id="${jid}" aria-checked="${j.status === s}" aria-pressed="${j.status === s}">
              <i class="fas ${statusMeta(s).icon} text-[11px]"></i>${s}</button>`,
        ).join("")}
      </div>

      <div class="grid grid-cols-4 gap-2 mt-5">
        ${action("fa-arrow-up-right-from-square", "Posting", link ? `data-action="open-link" data-id="${jid}"` : "", !link)}
        ${action("fa-envelope-open-text", "Email", `data-action="email" data-id="${jid}"`)}
        ${action("fa-calendar-plus", "Calendar", `data-action="ics" data-id="${jid}"`, !toDate(j.interviewDate))}
        ${action("fa-share-nodes", "Share", `data-action="share" data-id="${jid}"`)}
      </div>

      ${
        j.nextStep
          ? `<div class="card mt-5 p-4 flex items-center gap-3 ${nextDue && daysBetween(nextDue, new Date()) >= 0 ? "border-rose-400/60" : ""}">
              <span class="w-10 h-10 rounded-xl bg-primary-500/10 text-accent flex items-center justify-center shrink-0"><i class="fas fa-list-check"></i></span>
              <div class="flex-1 min-w-0"><p class="text-xs text-muted font-semibold">Next step${nextDue ? ` · due ${esc(fmtDate(nextDue))} (${esc(relDay(nextDue))})` : ""}</p>
              <p class="text-sm font-bold">${esc(j.nextStep)}</p></div>
              <button class="btn btn-soft !min-h-[2.25rem] !px-3 text-xs" data-dismiss="next" data-id="${jid}">Done</button>
            </div>`
          : ""
      }

      <div class="card mt-5 px-4 divide-y divide-line">
        ${info("fa-calendar", "Applied", `${esc(fmtDate(j.date))} <span class="text-muted font-normal">· ${esc(relDay(j.date))}</span>`)}
        ${info("fa-comments", "Next interview", toDate(j.interviewDate) ? `${esc(fmtDateTime(j.interviewDate))} <span class="text-muted font-normal">· ${esc(relDay(j.interviewDate))}</span>` : "")}
        ${info("fa-bell", "Reminder", toDate(j.specificReminderTime) ? esc(fmtDateTime(j.specificReminderTime)) : "")}
        ${info("fa-hourglass-half", "Nudge if idle", j.reminderFreq && j.reminderFreq !== "0" ? `Every ${esc(j.reminderFreq)} days` : "")}
        ${info("fa-signs-post", "Source", esc(j.platform))}
        ${info(
          "fa-user-tie",
          "Recruiter",
          j.recruiterName || j.recruiterEmail || li
            ? `${esc(j.recruiterName || "")}
               <div class="flex flex-wrap gap-2 mt-1.5">
                 ${j.recruiterEmail ? `<button class="pill bg-primary-500/10 text-accent !py-1.5" data-action="email" data-id="${jid}"><i class="fas fa-envelope"></i>${esc(j.recruiterEmail)}</button>` : ""}
                 ${li ? `<a class="pill bg-[#0a66c2]/10 text-[#0a66c2] dark:text-sky-300 !py-1.5" href="${esc(li)}" target="_blank" rel="noopener"><i class="fab fa-linkedin"></i>LinkedIn profile</a>` : ""}
               </div>`
            : "",
        )}
        ${info("fa-people-arrows", "Referral", esc(j.referral))}
        ${
          state.isAdmin
            ? info(
                "fa-user",
                "Owner",
                `${esc(j.ownerEmail || "Unknown")}${
                  state.owner !== ownerKey(j) && !(state.owner === "__me" && j.ownerId === state.user.uid)
                    ? `<button class="block mt-1.5 pill bg-primary-500/10 text-accent !py-1.5" data-owner="${esc(j.ownerId === state.user.uid ? "__me" : ownerKey(j))}" data-close-detail><i class="fas fa-filter"></i>Show only this user</button>`
                    : ""
                }`,
              )
            : ""
        }
      </div>

      ${
        rName
          ? `<p class="label mt-6">Resume</p>
             <div class="card p-3 flex items-center gap-3">
               <span class="w-11 h-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0"><i class="fas fa-file-pdf"></i></span>
               <span class="flex-1 min-w-0"><span class="block text-sm font-bold truncate">${esc(rName)}</span>
               <span class="text-xs text-muted">${j.resumeId && j.resumeId === state.settings.defaultResumeId ? "Default resume" : "Attached"}</span></span>
               <button class="btn btn-soft !min-h-[2.4rem] !px-3 text-xs" data-action="preview-resume" data-id="${jid}"><i class="fas fa-eye"></i>Preview</button>
               <button class="icon-btn" data-action="download-resume" data-id="${jid}" aria-label="Download resume" title="Download"><i class="fas fa-download"></i></button>
             </div>`
          : ""
      }

      <p class="label mt-6">Notes</p>
      <form class="flex gap-2 mb-2" data-quick-note="${jid}">
        <input class="field" name="note" placeholder="Log an update… (adds a dated line)" aria-label="Add a dated note" autocomplete="off" />
        <button class="btn btn-primary !px-3 shrink-0" aria-label="Add note"><i class="fas fa-plus"></i></button>
      </form>
      ${j.notes ? `<div class="card p-4 text-sm whitespace-pre-wrap leading-relaxed bg-amber-500/5">${esc(j.notes)}</div>` : ""}

      <p class="label mt-6">Timeline</p>
      <div class="relative pl-6">
        <div class="absolute left-[7px] top-2 bottom-2 w-0.5 bg-line"></div>
        ${hist
          .map(
            (h) => `<div class="relative pb-4"><span class="absolute -left-6 top-1 w-4 h-4 rounded-full border-[3px] border-surface ${statusMeta(h.status).dot}"></span>
              <p class="text-sm font-semibold">Moved to ${esc(h.status)}</p><p class="text-xs text-muted">${esc(fmtDateTime(h.at))}</p></div>`,
          )
          .join("")}
        <div class="relative"><span class="absolute -left-6 top-1 w-4 h-4 rounded-full border-[3px] border-surface bg-primary-500"></span>
          <p class="text-sm font-semibold">Applied</p><p class="text-xs text-muted">${esc(fmtDate(j.date))}</p></div>
      </div>
    </div>`;
}

function openDetail(id) {
  renderDetail(id);
  $("#detailBody").scrollTop = 0;
  openSheet("detail");
  const cur = $('#detailBody [data-set-status][aria-checked="true"]');
  cur?.parentElement.scrollTo({ left: cur.offsetLeft - 20 });
}

// =====================================================================
// RESUMES: library, preview, download
// =====================================================================
const resumeCache = new Map();
async function resumeDataFor({ resumeId, legacy }) {
  if (legacy) return legacy;
  if (resumeCache.has(resumeId)) return resumeCache.get(resumeId);
  const data = await backend.getResumeData(resumeId);
  if (data) resumeCache.set(resumeId, data);
  return data;
}
const jobResumeRef = (j) => (j.resumeId ? { resumeId: j.resumeId } : j.resumeBase64 ? { legacy: j.resumeBase64 } : null);

const toBase64 = (file) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });

async function uploadResume(file) {
  if (!file) return null;
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) {
    toast("Please choose a PDF file", { type: "error" });
    return null;
  }
  if (file.size > MAX_RESUME_BYTES) {
    toast(`PDF is too large (${fmtBytes(file.size)}, max 700 KB)`, { type: "error" });
    return null;
  }
  const data = await toBase64(file);
  const id = await backend.addResume(state.user, { name: file.name, size: file.size, data });
  resumeCache.set(id, data);
  return id;
}

async function previewResume(ref, name) {
  $("#pdfTitle").textContent = name || "Resume";
  $("#pdfStatus").textContent = "Loading…";
  $("#pdfPages").innerHTML = `<div class="skeleton h-[70vh] max-w-xl mx-auto"></div>`;
  openSheet("pdf");
  try {
    const data = await resumeDataFor(ref);
    if (!data) throw new Error("Resume file not found");
    state.pdf = { data, name };
    const ctrl = await renderPdf(data, $("#pdfPages"), { onStatus: (s) => ($("#pdfStatus").textContent = s) });
    if (!state.pdf) return ctrl.destroy(); // closed while loading
    state.pdf.ctrl = ctrl;
    $("#pdfStatus").textContent = plural(ctrl.pages, "page");
  } catch (e) {
    // Fallback: let the browser's own viewer try
    $("#pdfStatus").textContent = "Preview unavailable here";
    $("#pdfPages").innerHTML = `<div class="text-center py-16 px-6"><i class="fas fa-file-pdf text-4xl text-muted mb-3"></i>
      <p class="font-bold">${esc(e.message || "Couldn't render this PDF")}</p>
      <p class="text-sm text-muted mt-1">Use “Open in new tab” or “Download” above.</p></div>`;
    if (state.pdf === null) state.pdf = { name };
  }
}
async function downloadResume(ref, name) {
  try {
    const data = await resumeDataFor(ref);
    if (!data) throw new Error("Resume file not found");
    downloadBlob(await (await fetch(data)).blob(), name || "resume.pdf");
  } catch (e) {
    toast(e.message, { type: "error" });
  }
}
async function openPdfInTab() {
  if (!state.pdf?.data) return;
  const blob = await (await fetch(state.pdf.data)).blob();
  const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function setDefaultResume(id) {
  await backend.saveSettings(state.user, { defaultResumeId: id || null });
  if (id) toast(`Default resume: ${resumeById(id)?.name || "set"}`);
}

async function deleteResumeFlow(id) {
  const r = resumeById(id);
  if (!r) return;
  const users = state.jobs.filter((j) => j.resumeId === id);
  const ok = await confirmSheet({
    title: `Delete ${esc(r.name)}?`,
    body: users.length
      ? `<b>${plural(users.length, "application")}</b> use this resume. They'll show “No resume” afterwards.<br><br>The PDF itself can't be restored after deleting — a JSON backup of the affected applications will download first.`
      : "This removes the PDF from your library. It can't be undone.",
    okLabel: "Delete resume",
    danger: true,
  });
  if (!ok) return;
  if (users.length) {
    await runBulk({
      label: `Detach “${r.name}”`,
      patches: users.map((j) => ({ id: j.id, data: { resumeId: null, resumeName: null } })),
      file: r.name,
      backup: true,
      quiet: true,
    });
  }
  if (state.settings.defaultResumeId === id) await setDefaultResume(null);
  await backend.deleteResume(id);
  resumeCache.delete(id);
  await addAudit({ action: "Deleted resume", count: users.length, file: r.name });
  toast(`Deleted ${r.name}`);
}

// =====================================================================
// BULK ENGINE: backup → progress → audit log → undo
// =====================================================================
const bulkKey = () => `jt_last_bulk_${state.user?.uid}`;
const lastBulk = () => {
  try {
    return JSON.parse(store.get(bulkKey(), "null"));
  } catch {
    return null;
  }
};
async function addAudit(entry) {
  const audit = [...(state.settings.audit || []), { at: new Date().toISOString(), ...entry }].slice(-50);
  state.settings.audit = audit;
  try {
    await backend.saveSettings(state.user, { audit });
  } catch {}
}

function backupJSON(jobs = state.jobs, label = "backup") {
  const clean = jobs.map(({ resumeBase64, ...j }) =>
    JSON.parse(JSON.stringify({ ...j, resumeName: j.resumeName || resumeNameOf(j) || null, hadInlineResume: !!resumeBase64 })),
  );
  const payload = { app: "JobTrackr", version: 2, exportedAt: new Date().toISOString(), count: clean.length, jobs: clean };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `JobTrackr_${label}_${dateInput(new Date())}.json`);
}

function progressSheet(title) {
  openGeneric(`
    <div class="px-5 pt-2 pb-6" aria-live="polite">
      <h3 class="font-extrabold text-lg mb-1">${esc(title)}</h3>
      <p id="bulkMsg" class="text-sm text-muted mb-4">Starting…</p>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="bulkProg"><div style="width:0%"></div></div>
      <div id="bulkDone" class="hidden mt-5"></div>
    </div>`);
  return (done, total, ok, failed) => {
    const p = Math.round((done / Math.max(1, total)) * 100);
    const bar = $("#bulkProg");
    if (!bar) return;
    bar.setAttribute("aria-valuenow", p);
    bar.firstElementChild.style.width = `${p}%`;
    $("#bulkMsg").textContent = `${done} of ${total} · ${ok} done${failed ? ` · ${failed} failed` : ""}`;
  };
}

/**
 * Apply a set of patches with a backup, progress, audit entry and undo.
 * patches: [{ id, data }] where data === null means "delete this document".
 * kind "import": patches are new docs to create (data); undo deletes them.
 */
async function runBulk({ label, patches, file = "", backup = false, kind = "update", quiet = false }) {
  if (!patches.length) return toast("Nothing to change", { type: "info" });
  if (backup) backupJSON(kind === "import" ? state.jobs : state.jobs.filter((j) => patches.some((p) => p.id === j.id)), "backup");
  const progress = quiet ? null : progressSheet(label);
  let result,
    undo;
  if (kind === "import") {
    const ids = [];
    let failed = 0;
    for (let i = 0; i < patches.length; i += 10) {
      const res = await Promise.allSettled(patches.slice(i, i + 10).map((p) => backend.add(p.data)));
      res.forEach((r) => (r.status === "fulfilled" ? ids.push(r.value) : failed++));
      progress?.(Math.min(i + 10, patches.length), patches.length, ids.length, failed);
    }
    result = { ok: ids.length, failed };
    undo = ids.map((id) => ({ id, data: null }));
  } else {
    // Remember previous values of exactly the fields we change
    undo = patches.map(({ id, data }) => {
      const j = jobById(id) || {};
      return { id, data: Object.fromEntries(Object.keys(data).map((k) => [k, j[k] === undefined ? null : j[k]])) };
    });
    result = await backend.updateMany(patches.map((p) => ({ id: p.id, data: stripUndefined(p.data) })), progress);
  }
  store.set(bulkKey(), JSON.stringify({ label, at: new Date().toISOString(), count: result.ok, undo }));
  await addAudit({ action: label, count: result.ok, failed: result.failed, file });
  haptic();
  if (!quiet) {
    const done = $("#bulkDone");
    if (done) {
      done.classList.remove("hidden");
      done.innerHTML = `
        <div class="p-4 rounded-2xl ${result.failed ? "bg-amber-500/15" : "bg-emerald-500/15"} text-sm font-semibold">
          <i class="fas ${result.failed ? "fa-triangle-exclamation" : "fa-circle-check"} mr-1"></i>
          ${result.ok} succeeded${result.failed ? ` · ${result.failed} failed (try again — nothing was duplicated)` : ""}
        </div>
        <div class="grid grid-cols-2 gap-2 mt-4">
          <button class="btn btn-ghost" data-action="undo-bulk"><i class="fas fa-rotate-left"></i>Undo</button>
          <button class="btn btn-primary" data-close>Done</button>
        </div>`;
    }
  }
  return result;
}

async function undoBulk() {
  const last = lastBulk();
  if (!last) return toast("Nothing to undo", { type: "info" });
  const ok = await confirmSheet({
    title: "Undo last bulk action?",
    body: `<b>${esc(last.label)}</b> · ${plural(last.count, "application")} · ${esc(fmtDateTime(last.at))}`,
    okLabel: "Undo",
  });
  if (!ok) return;
  const progress = progressSheet(`Undoing: ${last.label}`);
  const res = await backend.updateMany(last.undo, progress);
  store.del(bulkKey());
  await addAudit({ action: `Undo: ${last.label}`, count: res.ok, failed: res.failed, undo: true });
  const done = $("#bulkDone");
  if (done) {
    done.classList.remove("hidden");
    done.innerHTML = `<p class="text-sm font-semibold"><i class="fas fa-circle-check text-emerald-500 mr-1"></i>Restored ${plural(res.ok, "application")}${res.failed ? ` · ${res.failed} failed` : ""}</p>
      <button class="btn btn-primary w-full mt-4" data-close>Done</button>`;
  }
  if (state.view === "settings") renderSettings();
}

// ---- Attach default resume to many applications --------------------
function attachResumeSheet({ resumeId, ids = null, title }) {
  const r = resumeById(resumeId);
  const mine = myJobs();
  const pool = ids ? mine.filter((j) => ids.includes(j.id)) : mine;
  const scopes = ids
    ? [["selected", `Selected (${pool.length})`, pool]]
    : [
        ["missing", `Only missing resume (${pool.filter(MISSING_CHECKS.resume.test).length})`, pool.filter(MISSING_CHECKS.resume.test)],
        ["all", `All applications (${pool.length})`, pool],
        ["active", `Only active (${pool.filter((j) => !CLOSED.includes(j.status)).length})`, pool.filter((j) => !CLOSED.includes(j.status))],
      ];
  let scope = scopes[0][0];
  const plan = (overwrite) => {
    const list = scopes.find((s) => s[0] === scope)[2];
    const already = list.filter((j) => j.resumeId === resumeId);
    const different = list.filter((j) => j.resumeId !== resumeId && (j.resumeId || j.resumeBase64));
    const target = list.filter((j) => j.resumeId !== resumeId && (overwrite || !(j.resumeId || j.resumeBase64)));
    return { list, already, different, target };
  };
  const draw = () => {
    const overwrite = $("#ow")?.checked || false;
    const p = plan(overwrite);
    $("#attachSummary").innerHTML = `
      Will attach to <b class="text-ink">${plural(p.target.length, "application")}</b>.
      ${p.already.length ? `<br>${p.already.length} already have it (skipped, no duplicates).` : ""}
      ${p.different.length ? `<br>${p.different.length} have a different resume — ${overwrite ? "<b>will be replaced</b>" : "kept (tick overwrite to replace)"}.` : ""}`;
    $("#attachGo").textContent = `Attach to ${p.target.length}`;
    $("#attachGo").disabled = !p.target.length;
  };
  openGeneric(`
    <div class="px-5 pt-2 pb-5">
      ${sheetHeader(title || "Attach resume", `<i class="fas fa-file-pdf text-rose-500 mr-1"></i>${esc(r?.name || "")}`)}
      <fieldset class="space-y-2" aria-label="Which applications">
        ${scopes
          .map(
            ([v, label], i) => `<label class="flex items-center gap-3 p-3 rounded-xl border border-line cursor-pointer has-[:checked]:border-primary-500 has-[:checked]:bg-primary-500/5">
            <input type="radio" name="scope" value="${v}" ${i === 0 ? "checked" : ""} class="w-4 h-4 accent-[rgb(var(--p-solid))]"> <span class="text-sm font-semibold">${label}</span></label>`,
          )
          .join("")}
      </fieldset>
      <label class="flex items-center gap-3 mt-4 text-sm"><input id="ow" type="checkbox" class="w-4 h-4"> Overwrite existing (tailored) resumes</label>
      <label class="flex items-center gap-3 mt-2 text-sm"><input id="bk" type="checkbox" class="w-4 h-4" checked> Download a backup first</label>
      <p id="attachSummary" class="text-sm text-muted mt-4 leading-relaxed"></p>
      <button id="attachGo" class="btn btn-primary w-full mt-5">Attach</button>
    </div>`);
  $$('#genericBody input[name="scope"]').forEach((el) => el.addEventListener("change", () => ((scope = el.value), draw())));
  $("#ow").addEventListener("change", draw);
  draw();
  $("#attachGo").onclick = async () => {
    const p = plan($("#ow").checked);
    const ok = await confirmSheet({
      title: `Attach to ${plural(p.target.length, "application")}?`,
      body: `<b>${esc(r.name)}</b> will be attached to exactly <b>${p.target.length}</b> application${p.target.length === 1 ? "" : "s"}. You can undo this afterwards.`,
      okLabel: `Attach to ${p.target.length}`,
    });
    if (!ok) return;
    await runBulk({
      label: `Attached “${r.name}”`,
      patches: p.target.map((j) => ({ id: j.id, data: { resumeId, resumeName: r.name, resumeBase64: null } })),
      file: r.name,
      backup: $("#bk")?.checked ?? true,
    });
    if (state.select.on) exitSelect();
  };
}

// ---- Bulk actions from selection ------------------------------------
function bulkChooser(kind) {
  const ids = [...state.select.ids];
  const mineIds = new Set(myJobs().map((j) => j.id));
  const own = ids.filter((id) => mineIds.has(id));
  if (!own.length) return toast("Select at least one of your applications", { type: "error" });
  if (kind === "export") return exportCSV(state.jobs.filter((j) => state.select.ids.has(j.id)), "selected");
  if (kind === "resume") {
    if (!state.resumes.length)
      return openGeneric(`<div class="px-5 pt-2 pb-5">${sheetHeader("Attach resume")}
        <p class="text-sm text-muted">Your resume library is empty. Upload a default resume first.</p>
        <button class="btn btn-primary w-full mt-4" data-action="upload-default">Upload resume</button></div>`);
    return openGeneric(`<div class="px-5 pt-2 pb-5">${sheetHeader("Choose a resume", `For ${plural(own.length, "selected application")}`)}
      <div class="space-y-2">${[...state.resumes]
        .sort((a, b) => (b.id === state.settings.defaultResumeId) - (a.id === state.settings.defaultResumeId))
        .map(
          (r) => `<button class="w-full flex items-center gap-3 p-3 rounded-xl border border-line text-left hover:bg-surface2" data-pick-resume="${esc(r.id)}">
            <i class="fas fa-file-pdf text-rose-500"></i><span class="flex-1 min-w-0 text-sm font-semibold truncate">${esc(r.name)}</span>
            ${r.id === state.settings.defaultResumeId ? `<span class="pill bg-primary-500/10 text-accent">Default</span>` : ""}</button>`,
        )
        .join("")}</div></div>`);
  }
  const options = { status: STATUS_LIST, priority: ["High", "Medium", "Low"], worktype: WORK_TYPES }[kind];
  const title = { status: "Set status", priority: "Set priority", worktype: "Set work type" }[kind];
  openGeneric(`<div class="px-5 pt-2 pb-5">${sheetHeader(title, `For ${plural(own.length, "selected application")}`)}
    <div class="flex flex-wrap gap-2">${options.map((o) => `<button class="chip" data-bulk-set="${kind}" data-val="${o}">${o}</button>`).join("")}</div></div>`);
}

async function applyBulkSet(kind, val) {
  const own = myJobs().filter((j) => state.select.ids.has(j.id));
  const field = { status: "Status", priority: "Priority", worktype: "Work type" }[kind];
  const ok = await confirmSheet({
    title: `Set ${field.toLowerCase()} to ${esc(val)}?`,
    body: `This changes <b>${plural(own.length, "application")}</b>. You can undo it afterwards.`,
    okLabel: `Apply to ${own.length}`,
  });
  if (!ok) return;
  const now = new Date().toISOString();
  const patches = own.map((j) => {
    if (kind === "priority") return { id: j.id, data: { priority: val } };
    if (kind === "worktype") return { id: j.id, data: { location: val } };
    const data = { status: val, lastStatusChange: backend.now() };
    if (j.status !== val) data.statusHistory = [...(j.statusHistory || []), { status: val, at: now }];
    if (CLOSED.includes(val)) Object.assign(data, { reminderFreq: "0", specificReminderTime: null });
    return { id: j.id, data };
  });
  await runBulk({ label: `${field} → ${val}`, patches });
  exitSelect();
}

// ---- Backfill missing fields from notes ------------------------------
async function backfillFlow() {
  const patches = myJobs()
    .map((j) => ({ id: j.id, j, data: backfillPatch(j) }))
    .filter((p) => Object.keys(p.data).length);
  if (!patches.length) return toast("Nothing to fill — notes don't contain new details", { type: "info" });
  const names = { recruiterEmail: "email", recruiterLinkedIn: "LinkedIn", jobLink: "link", salary: "salary", locationText: "city" };
  const ok = await confirmSheet({
    title: `Fill ${plural(patches.length, "application")} from notes?`,
    body: `Only empty fields are filled — nothing you've typed is overwritten.<div class="mt-3 max-h-48 overflow-auto space-y-1.5">${patches
      .slice(0, 30)
      .map(
        (p) =>
          `<div class="text-xs"><b class="text-ink">${esc(p.j.company)}</b> · ${Object.entries(p.data)
            .map(([k, v]) => `${names[k]}: ${esc(v)}`)
            .join(", ")}</div>`,
      )
      .join("")}${patches.length > 30 ? `<div class="text-xs">…and ${patches.length - 30} more</div>` : ""}</div>`,
    okLabel: `Fill ${patches.length}`,
  });
  if (!ok) return;
  await runBulk({ label: "Filled fields from notes", patches: patches.map(({ id, data }) => ({ id, data })), backup: true });
}

// =====================================================================
// FORM (add + edit)
// =====================================================================
const F = (id) => $(`#f-${id}`);
function renderFormStatus() {
  F("status-chips").innerHTML = STATUS_LIST.map(
    (s) =>
      `<button type="button" role="radio" class="chip shrink-0" data-form-status="${s}" aria-checked="${state.formStatus === s}" aria-pressed="${state.formStatus === s}"><span class="w-2 h-2 rounded-full ${statusMeta(s).dot}"></span>${s}</button>`,
  ).join("");
}
function renderResumeSelect(current) {
  const def = defaultResume();
  const opts = [`<option value="">No resume</option>`];
  if (current === "legacy") opts.push(`<option value="legacy">${esc(resumeNameOf(jobById(state.editId)))} (attached)</option>`);
  const sorted = [...state.resumes].sort((a, b) => (b.id === def?.id) - (a.id === def?.id) || String(a.name).localeCompare(b.name));
  sorted.forEach((r) => opts.push(`<option value="${esc(r.id)}">${esc(r.name)}${r.id === def?.id ? " — default" : ""}</option>`));
  opts.push(`<option value="__upload">＋ Upload a new PDF…</option>`);
  F("resumeSel").innerHTML = opts.join("");
  F("resumeSel").value = current || "";
  F("resumePreview").disabled = !current;
}

/** Open the add/edit form. `prefill` comes from deep links / share target / duplicate. */
function openForm(id = null, prefill = null) {
  const j = id ? jobById(id) : null;
  state.editId = id;
  state.formResume = undefined;
  $("#jobForm").reset();
  $("#formTitle").textContent = j ? "Edit application" : "New application";
  $("#dupWarning").classList.add("hidden");
  const p = prefill || {};
  const pick = (...keys) => keys.map((k) => p[k]).find((v) => v !== undefined && v !== "");
  const src = j || {};
  state.formStatus = j?.status || STATUS_LIST.find((s) => s.toLowerCase() === String(pick("status") || "").toLowerCase()) || "Applied";
  renderFormStatus();
  const set = (k, v) => (F(k).value = v ?? "");
  set("company", src.company ?? pick("company"));
  set("position", src.position ?? pick("position", "role", "title"));
  set("date", dateInput(toDate(src.date ?? pick("date")) || new Date()));
  set("priority", src.priority || ["High", "Medium", "Low"].find((x) => x.toLowerCase() === String(pick("priority") || "").toLowerCase()) || "Medium");
  set("link", src.jobLink ?? pick("link", "jobLink", "url"));
  set("platform", src.platform ?? (pick("source", "platform") || (pick("link", "url") ? sourceFromUrl(pick("link", "url")) : "")));
  set("salary", src.salary ?? pick("salary"));
  set("location", src.location || WORK_TYPES.find((w) => w.toLowerCase() === String(pick("worktype", "location") || "").toLowerCase()) || "Remote");
  set("locationText", src.locationText ?? pick("city"));
  set("recruiterName", src.recruiterName ?? pick("recruiter", "recruiterName"));
  set("recruiterEmail", src.recruiterEmail ?? pick("email", "recruiterEmail"));
  set("recruiterLinkedIn", src.recruiterLinkedIn ?? pick("linkedin", "recruiterLinkedIn"));
  set("referral", src.referral ?? pick("referral"));
  set("nextStep", src.nextStep ?? pick("next", "nextStep"));
  set("nextStepDate", dateInput(toDate(src.nextStepDate ?? pick("due", "nextStepDate"))));
  set("interview", dtInput(toDate(src.interviewDate ?? pick("interview"))));
  set("reminder", dtInput(toDate(src.specificReminderTime)));
  set("freq", j ? String(j.reminderFreq ?? "0") : "7");
  set("notes", src.notes ?? pick("notes", "text"));
  // Resume: existing job keeps its own; a new one starts with the default resume
  const current = j ? (j.resumeId ? j.resumeId : j.resumeBase64 ? "legacy" : "") : prefill?.resumeId || defaultResume()?.id || "";
  if (!j && current) state.formResume = { id: current };
  renderResumeSelect(current);
  $("#contactDetails").open = !!(F("recruiterName").value || F("recruiterEmail").value || F("referral").value || F("recruiterLinkedIn").value);
  $("#scheduleDetails").open = !!(F("interview").value || F("reminder").value || F("nextStep").value);
  const uniq = (k) => [...new Set(state.jobs.map((x) => x[k]).filter(Boolean))].slice(0, 50);
  $("#companyList").innerHTML = uniq("company").map((c) => `<option value="${esc(c)}">`).join("");
  $("#roleList").innerHTML = uniq("position").map((c) => `<option value="${esc(c)}">`).join("");
  $(".sheet-body", $("#sheet-form")).scrollTop = 0;
  openSheet("form");
  if (prefill) checkDuplicate();
  if (!j && window.innerWidth >= 768) setTimeout(() => F(F("company").value ? "position" : "company").focus(), 350);
}

function checkDuplicate() {
  const c = F("company").value.trim().toLowerCase();
  const p = F("position").value.trim().toLowerCase();
  const dup = c && state.jobs.find((j) => j.id !== state.editId && String(j.company).toLowerCase() === c && (!p || String(j.position).toLowerCase() === p));
  const w = $("#dupWarning");
  if (dup) {
    w.innerHTML = `<i class="fas fa-triangle-exclamation mr-1"></i>You already have <b>${esc(dup.company)} — ${esc(dup.position)}</b> (${esc(dup.status)}, ${esc(relDay(dup.date))}).`;
    w.classList.remove("hidden");
  } else w.classList.add("hidden");
}

async function submitForm(e) {
  e.preventDefault();
  const company = F("company").value.trim();
  const position = F("position").value.trim();
  if (!company || !position) {
    toast("Company and role are required", { type: "error" });
    (company ? F("position") : F("company")).focus();
    return;
  }
  const btn = $("#saveJobBtn");
  btn.disabled = true;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i>`;
  const existing = state.editId ? jobById(state.editId) : null;
  const data = {
    company,
    position,
    status: state.formStatus,
    date: F("date").value || dateInput(new Date()),
    priority: F("priority").value,
    jobLink: F("link").value.trim(),
    platform: F("platform").value.trim(),
    salary: F("salary").value.trim(),
    location: F("location").value,
    locationText: F("locationText").value.trim(),
    recruiterName: F("recruiterName").value.trim(),
    recruiterEmail: F("recruiterEmail").value.trim(),
    recruiterLinkedIn: F("recruiterLinkedIn").value.trim(),
    referral: F("referral").value.trim(),
    nextStep: F("nextStep").value.trim(),
    nextStepDate: F("nextStepDate").value || null,
    interviewDate: F("interview").value || null,
    specificReminderTime: F("reminder").value || null,
    reminderFreq: F("freq").value,
    notes: F("notes").value,
    lastStatusChange: backend.now(),
  };
  // Auto-fill empty fields from the notes (never overwrites what was typed)
  const filled = backfillPatch(data);
  Object.assign(data, filled);
  if (filled.jobLink && !data.platform) data.platform = sourceFromUrl(filled.jobLink);
  if (state.formResume === null) Object.assign(data, { resumeId: null, resumeName: null, resumeBase64: null });
  else if (state.formResume?.id) Object.assign(data, { resumeId: state.formResume.id, resumeName: resumeById(state.formResume.id)?.name || null, resumeBase64: null });
  if (CLOSED.includes(data.status)) Object.assign(data, { reminderFreq: "0", specificReminderTime: null });

  try {
    if (existing) {
      if (existing.status !== data.status) data.statusHistory = [...(existing.statusHistory || []), { status: data.status, at: new Date().toISOString() }];
      await backend.update(existing.id, data);
      toast("Changes saved");
    } else {
      await backend.add({
        ...data,
        starred: false,
        statusHistory: !["Applied", "Wishlist"].includes(data.status) ? [{ status: data.status, at: new Date().toISOString() }] : [],
        ownerId: state.user.uid,
        ownerEmail: state.user.email,
        createdAt: backend.now(),
      });
      toast(`${company} added`);
      if (state.isAdmin && state.owner && state.owner !== "__me" && state.owner !== state.user.email)
        setTimeout(() => toast(`It's saved under your account — switch to “Me” to see it`, { type: "info", action: "Switch", onAction: () => setOwner("__me") }), 500);
    }
    const names = { recruiterEmail: "recruiter email", recruiterLinkedIn: "LinkedIn", jobLink: "job link", salary: "salary", locationText: "city" };
    if (Object.keys(filled).length) setTimeout(() => toast(`Filled ${Object.keys(filled).map((k) => names[k]).join(", ")} from notes`, { type: "info" }), 400);
    haptic();
    closeSheet("form");
  } catch (err) {
    toast(err.message || "Could not save", { type: "error" });
  } finally {
    btn.disabled = false;
    btn.textContent = "Save";
  }
}

// =====================================================================
// Single-job actions
// =====================================================================
async function changeStatus(id, status) {
  const j = jobById(id);
  if (!j || j.status === status) return;
  const data = { status, lastStatusChange: backend.now(), statusHistory: [...(j.statusHistory || []), { status, at: new Date().toISOString() }] };
  if (CLOSED.includes(status)) Object.assign(data, { reminderFreq: "0", specificReminderTime: null });
  haptic();
  try {
    await backend.update(id, data);
    toast(`${j.company} → ${status}`, {
      action: "Undo",
      onAction: () =>
        backend.update(id, { status: j.status, statusHistory: j.statusHistory || [], reminderFreq: j.reminderFreq ?? "0", specificReminderTime: j.specificReminderTime ?? null }),
    });
    if (status === "Offer") celebrate();
  } catch (e) {
    toast(e.message, { type: "error" });
  }
}

async function deleteJob(id) {
  const j = jobById(id);
  if (!j) return;
  const { id: _id, ...data } = j;
  try {
    if (state.detailId === id) closeSheet("detail");
    await backend.remove(id);
    haptic();
    toast(`Deleted ${j.company}`, { action: "Undo", ms: 6000, onAction: () => backend.restore(id, data) });
  } catch (e) {
    toast(e.message, { type: "error" });
  }
}

function duplicateJob(id) {
  const j = jobById(id);
  if (!j) return;
  closeSheet("detail");
  setTimeout(
    () =>
      openForm(null, {
        company: j.company, position: j.position, link: "", source: j.platform, salary: j.salary, worktype: j.location, city: j.locationText,
        recruiter: j.recruiterName, email: j.recruiterEmail, linkedin: j.recruiterLinkedIn, referral: j.referral, priority: j.priority,
        resumeId: j.resumeId, status: "Wishlist",
      }),
    350,
  );
}

async function addQuickNote(id, text) {
  const j = jobById(id);
  if (!j || !text.trim()) return;
  const stamp = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const notes = `[${stamp}] ${text.trim()}${j.notes ? `\n${j.notes}` : ""}`;
  const patch = { notes, lastStatusChange: backend.now(), ...backfillPatch({ ...j, notes: text }) };
  await backend.update(id, patch);
  toast("Note added");
}

function celebrate() {
  const wrap = document.createElement("div");
  wrap.className = "fixed inset-0 pointer-events-none z-[95] overflow-hidden";
  const hi = getComputedStyle(document.documentElement).getPropertyValue("--hi").trim();
  const colors = [`rgb(${hi.split(" ").join(",")})`, "#f59e0b", "#10b981", "#6366f1", "#0ea5e9"];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement("span");
    p.style.cssText = `position:absolute;left:${Math.random() * 100}%;top:-10px;width:8px;height:12px;border-radius:2px;background:${colors[i % 5]};
      transform:rotate(${Math.random() * 360}deg);transition:transform 1.8s cubic-bezier(.2,.6,.4,1),opacity 1.8s;`;
    wrap.appendChild(p);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        p.style.transform = `translate(${(Math.random() - 0.5) * 200}px, ${innerHeight + 40}px) rotate(${Math.random() * 720}deg)`;
        p.style.opacity = "0.2";
      }),
    );
  }
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 2000);
  toast("Congratulations on the offer! 🎉", { ms: 4000 });
}

// ---- Email templates -------------------------------------------------
function emailTemplates(j) {
  const me = state.user.displayName || "";
  const hi = j.recruiterName ? `Hi ${j.recruiterName.split(" ")[0]},` : "Hi there,";
  const sign = `\n\nBest regards,\n${me}`;
  return {
    followup: {
      label: "Follow up", icon: "fa-reply", subject: `Following up — ${j.position} application`,
      body: `${hi}\n\nI applied for the ${j.position} role at ${j.company} on ${fmtDate(j.date)} and wanted to follow up. I'm very interested in the opportunity and would love to hear about any next steps.\n\nPlease let me know if there's anything else I can share.${sign}`,
    },
    thanks: {
      label: "Thank you", icon: "fa-heart", subject: `Thank you — ${j.position} interview`,
      body: `${hi}\n\nThank you for taking the time to speak with me about the ${j.position} role at ${j.company}. I enjoyed learning more about the team, and our conversation made me even more excited about the opportunity.\n\nPlease don't hesitate to reach out if you need anything else from me.${sign}`,
    },
    status: {
      label: "Check status", icon: "fa-clock", subject: `Update on ${j.position} process`,
      body: `${hi}\n\nI hope you're doing well. I wanted to check in on the timeline for the ${j.position} role at ${j.company}. I remain very interested and am happy to provide any additional information.${sign}`,
    },
    withdraw: {
      label: "Withdraw", icon: "fa-hand", subject: `Withdrawing my application — ${j.position}`,
      body: `${hi}\n\nThank you for considering me for the ${j.position} role at ${j.company}. After careful thought, I've decided to withdraw my application at this time.\n\nI appreciate your time and hope our paths cross again.${sign}`,
    },
  };
}
function openEmailSheet(id, key = "followup") {
  const j = jobById(id);
  if (!j) return;
  const t = emailTemplates(j);
  const cur = t[key];
  openGeneric(`
    <div class="px-5 pt-2 pb-5 space-y-4">
      ${sheetHeader("Draft an email")}
      <div class="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5" role="radiogroup" aria-label="Template">
        ${Object.entries(t)
          .map(([k, v]) => `<button class="chip shrink-0" role="radio" data-template="${k}" data-id="${esc(id)}" aria-checked="${k === key}" aria-pressed="${k === key}"><i class="fas ${v.icon} text-[11px]"></i>${v.label}</button>`)
          .join("")}
      </div>
      <div><label class="label" for="em-to">To</label><input id="em-to" class="field" type="email" value="${esc(j.recruiterEmail || "")}" placeholder="recruiter@company.com"></div>
      <div><label class="label" for="em-subject">Subject</label><input id="em-subject" class="field" value="${esc(cur.subject)}"></div>
      <div><label class="label" for="em-body">Message</label><textarea id="em-body" class="field resize-none" rows="9">${esc(cur.body)}</textarea></div>
      <div class="grid grid-cols-2 gap-2">
        <button class="btn btn-ghost" data-action="copy-email"><i class="fas fa-copy"></i>Copy</button>
        <button class="btn btn-primary" data-action="send-email"><i class="fas fa-paper-plane"></i>Open mail</button>
      </div>
    </div>`);
}
function swapEmailTemplate(id, key) {
  const t = emailTemplates(jobById(id))[key];
  $("#em-subject").value = t.subject;
  $("#em-body").value = t.body;
  $$("[data-template]").forEach((b) => {
    b.setAttribute("aria-pressed", b.dataset.template === key);
    b.setAttribute("aria-checked", b.dataset.template === key);
  });
}

function downloadIcs(id) {
  const j = jobById(id);
  const d = toDate(j?.interviewDate);
  if (!d) return;
  const fmt = (x) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const escIcs = (s) => String(s || "").replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//JobTrackr//EN", "BEGIN:VEVENT",
    `UID:${j.id}-${d.getTime()}@jobtrackr`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(d)}`, `DTEND:${fmt(new Date(d.getTime() + 3600000))}`,
    `SUMMARY:${escIcs(`Interview — ${j.company} (${j.position})`)}`, `DESCRIPTION:${escIcs([j.jobLink, j.notes].filter(Boolean).join("\n"))}`,
    "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Interview reminder", "END:VALARM", "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  downloadBlob(new Blob([ics], { type: "text/calendar" }), `interview-${j.company.replace(/\W+/g, "-")}.ics`);
}
function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function shareJob(id) {
  const j = jobById(id);
  const text = `${j.company} — ${j.position}\nStatus: ${j.status}${j.salary ? `\nSalary: ${j.salary}` : ""}${j.jobLink ? `\n${j.jobLink}` : ""}`;
  try {
    if (navigator.share) await navigator.share({ title: `${j.company} — ${j.position}`, text, url: safeUrl(j.jobLink) || undefined });
    else {
      await navigator.clipboard.writeText(text);
      toast("Copied to clipboard");
    }
  } catch {}
}

// ---- Alerts ----------------------------------------------------------
function computeAlerts() {
  const now = new Date();
  const out = [];
  state.jobs.forEach((j) => {
    if (CLOSED.includes(j.status)) return;
    const iv = toDate(j.interviewDate);
    if (iv) {
      const d = daysBetween(now, iv);
      if (d === 0 && iv >= new Date(now.getTime() - 2 * 3600000))
        out.push({ j, kind: "interview", text: `Interview today at ${iv.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`, icon: "fa-comments", tint: "bg-amber-500/15 text-amber-700 dark:text-amber-300", order: 0 });
      else if (d === 1) out.push({ j, kind: "interview", text: "Interview tomorrow — time to prep", icon: "fa-comments", tint: "bg-amber-500/15 text-amber-700 dark:text-amber-300", order: 1 });
    }
    const nd = toDate(j.nextStepDate);
    if (j.nextStep && nd && daysBetween(nd, now) >= 0)
      out.push({ j, kind: "next", text: `${j.nextStep} · ${daysBetween(nd, now) === 0 ? "due today" : `overdue ${relDay(nd)}`}`, icon: "fa-list-check", tint: "bg-primary-500/15 text-accent", order: 1.5 });
    if (j.status === "Offer") return;
    const rem = toDate(j.specificReminderTime);
    if (rem && now >= rem) out.push({ j, kind: "scheduled", text: `Reminder · ${fmtDateTime(rem)}`, icon: "fa-bell", tint: "bg-primary-500/15 text-accent", order: 2 });
    const freq = parseInt(j.reminderFreq ?? 7, 10);
    const last = lastActivity(j);
    if (freq > 0 && last) {
      const idle = daysBetween(last, now);
      if (idle >= freq)
        out.push({
          j, kind: "idle", order: 3, icon: "fa-hourglass-half", tint: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
          text: j.status === "Wishlist" ? `On your wishlist for ${idle} days — apply?` : `No update for ${idle} days — follow up?`,
        });
    }
  });
  return out.sort((a, b) => a.order - b.order);
}
function alertRow(a) {
  return `
  <div class="card p-3 flex items-center gap-3 fade-up">
    <button data-job="${esc(a.j.id)}" class="flex items-center gap-3 flex-1 min-w-0 text-left">
      <span class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${a.tint}"><i class="fas ${a.icon}"></i></span>
      <span class="min-w-0"><span class="block font-bold text-sm truncate">${esc(a.j.company)} <span class="text-muted font-medium">· ${esc(a.j.position)}</span></span>
      <span class="block text-xs text-muted truncate">${esc(a.text)}</span></span>
    </button>
    ${a.kind === "interview" ? "" : `<button class="btn btn-soft !min-h-[2.25rem] !px-3 text-xs shrink-0" data-dismiss="${a.kind}" data-id="${esc(a.j.id)}">${a.kind === "scheduled" ? "Dismiss" : "Done"}</button>`}
  </div>`;
}
function renderAlertBadge() {
  const n = computeAlerts().length;
  const b = $("#alertBadge");
  b.textContent = n > 9 ? "9+" : n;
  b.classList.toggle("hidden", !n);
  b.classList.toggle("flex", !!n);
  if (navigator.setAppBadge) n ? navigator.setAppBadge(n).catch(() => {}) : navigator.clearAppBadge?.().catch(() => {});
}
function openAlerts() {
  const alerts = computeAlerts();
  openGeneric(`<div class="px-5 pt-2 pb-5">${sheetHeader("Reminders")}
      <div id="alertList" class="space-y-2">${
        alerts.length
          ? alerts.map(alertRow).join("")
          : `<div class="text-center py-10"><div class="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xl mb-3"><i class="fas fa-check"></i></div><p class="font-bold">You're all caught up</p><p class="text-sm text-muted">No follow-ups due right now.</p></div>`
      }</div>
      ${alerts.filter((a) => a.kind !== "interview").length > 1 ? `<button class="btn btn-ghost w-full mt-4" data-action="dismiss-all">Mark all done</button>` : ""}
    </div>`);
}
async function dismissAlert(id, kind) {
  const data =
    kind === "scheduled" ? { specificReminderTime: null } : kind === "next" ? { nextStep: "", nextStepDate: null, lastStatusChange: backend.now() } : { lastStatusChange: backend.now() };
  await backend.update(id, data);
  setTimeout(() => {
    const list = $("#alertList");
    if (!list) return;
    const alerts = computeAlerts();
    list.innerHTML = alerts.length ? alerts.map(alertRow).join("") : `<p class="text-center text-muted py-8 font-semibold">All caught up 🎉</p>`;
  }, 60);
}
async function maybeNotify() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const today = dateInput(new Date());
  if (store.get("jt_notified") === today) return;
  const alerts = computeAlerts();
  if (!alerts.length) return;
  store.set("jt_notified", today);
  const body = alerts.slice(0, 3).map((a) => `${a.j.company}: ${a.text}`).join("\n");
  const opts = { body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "jt-daily" };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const title = `${plural(alerts.length, "follow-up")} need${alerts.length === 1 ? "s" : ""} attention`;
    if (reg) reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {}
}

// =====================================================================
// CSV import (with preview) / export
// =====================================================================
async function importCSVPreview(file) {
  const rows = parseCSV(await file.text());
  if (!rows.length) return toast("That file looks empty", { type: "error" });
  const { hasHeader, map } = mapColumns(rows[0]);
  if (!("company" in map) || !("position" in map)) return toast("Couldn't find Company and Role columns", { type: "error" });
  const get = (r, k) => (map[k] !== undefined ? String(r[map[k]] ?? "").trim() : "");
  const existing = new Set(state.allJobs.filter((j) => j.ownerId === state.user.uid || backend.kind === "local").map((j) => dupKey(j.company, j.position, dateInput(toDate(j.date)))));
  const seen = new Set();
  const byName = new Map(state.resumes.map((r) => [r.name.trim().toLowerCase(), r]));
  const def = defaultResume();
  const parsed = rows.slice(hasHeader ? 1 : 0).map((r, i) => {
    const errors = [],
      warnings = [];
    const company = get(r, "company"),
      position = get(r, "position");
    if (!company) errors.push("Missing company");
    if (!position) errors.push("Missing role");
    const rawStatus = get(r, "status");
    const status = STATUS_LIST.find((s) => s.toLowerCase() === rawStatus.toLowerCase()) || "Applied";
    if (rawStatus && status.toLowerCase() !== rawStatus.toLowerCase()) warnings.push(`Unknown status “${rawStatus}” → Applied`);
    const rawDate = get(r, "date");
    const d = toDate(rawDate);
    if (rawDate && !d) errors.push(`Bad date “${rawDate}”`);
    const rawNext = get(r, "nextStepDate");
    const nd = toDate(rawNext);
    if (rawNext && !nd) warnings.push(`Bad next-step date “${rawNext}”`);
    const email = get(r, "recruiterEmail");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) warnings.push("Recruiter email looks invalid");
    let wt = get(r, "location");
    let city = get(r, "locationText");
    // v2.0 exports used "Location" for the work type — swap it back
    if (!wt && WORK_TYPES.some((w) => w.toLowerCase() === city.toLowerCase())) [wt, city] = [city, get(r, "city") || ""];
    const mode = WORK_TYPES.find((m) => wt.toLowerCase().replace(/\s/g, "").startsWith(m.toLowerCase().replace(/-/g, ""))) || WORK_TYPES.find((m) => wt.toLowerCase().startsWith(m.toLowerCase()));
    const pr = ["High", "Medium", "Low"].find((p) => p.toLowerCase() === get(r, "priority").toLowerCase());
    const resumeName = get(r, "resumeName");
    let resume = null;
    if (resumeName) {
      const key = resumeName.toLowerCase();
      resume = byName.get(key) || (def && def.name.toLowerCase().replace(/\.pdf$/, "") === key.replace(/\.pdf$/, "") ? def : null);
      if (!resume) warnings.push(`Resume “${resumeName}” not in library`);
    }
    const date = dateInput(d || new Date());
    const data = {
      company, position, status, date,
      priority: pr || "Medium",
      location: mode || "Remote",
      locationText: city,
      salary: get(r, "salary"),
      jobLink: get(r, "jobLink"),
      platform: get(r, "platform") || (get(r, "jobLink") ? sourceFromUrl(get(r, "jobLink")) : "Import"),
      recruiterName: get(r, "recruiterName"),
      recruiterEmail: email,
      recruiterLinkedIn: get(r, "recruiterLinkedIn"),
      referral: get(r, "referral"),
      nextStep: get(r, "nextStep"),
      nextStepDate: nd ? dateInput(nd) : null,
      interviewDate: get(r, "interviewDate") || null,
      notes: get(r, "notes"),
      resumeId: resume?.id || null,
      resumeName: resume?.name || null,
      reminderFreq: CLOSED.includes(status) ? "0" : "7",
      statusHistory: [], starred: false,
    };
    const filled = backfillPatch(data);
    Object.assign(data, filled);
    const key = dupKey(company, position, date);
    const dup = existing.has(key) || seen.has(key);
    seen.add(key);
    return { line: i + (hasHeader ? 2 : 1), data, errors, warnings, dup, filled: Object.keys(filled) };
  });
  const ready = parsed.filter((p) => !p.errors.length && !p.dup);
  const dups = parsed.filter((p) => !p.errors.length && p.dup);
  const bad = parsed.filter((p) => p.errors.length);
  const unmapped = rows[0].length - Object.keys(map).length;

  openGeneric(
    `<div class="px-5 pt-2 pb-5 flex flex-col h-full">
      ${sheetHeader("Import preview", `${esc(file.name)} · ${plural(parsed.length, "row")}${hasHeader && unmapped > 0 ? ` · ${unmapped} column(s) ignored` : ""}`)}
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="rounded-xl bg-emerald-500/15 p-2"><p class="text-xl font-extrabold">${ready.length}</p><p class="text-[11px] font-semibold">Ready</p></div>
        <div class="rounded-xl bg-amber-500/15 p-2"><p class="text-xl font-extrabold">${dups.length}</p><p class="text-[11px] font-semibold">Duplicates</p></div>
        <div class="rounded-xl bg-rose-500/15 p-2"><p class="text-xl font-extrabold">${bad.length}</p><p class="text-[11px] font-semibold">Errors</p></div>
      </div>
      ${dups.length ? `<label class="flex items-center gap-3 mt-3 text-sm"><input id="impDups" type="checkbox" class="w-4 h-4"> Import duplicates anyway (same company + role + date)</label>` : ""}
      <label class="flex items-center gap-3 mt-2 text-sm"><input id="impBk" type="checkbox" class="w-4 h-4" checked> Download a backup first</label>
      <div class="mt-3 overflow-auto rounded-xl border border-line flex-1 min-h-[200px] max-h-[50vh]">
        <table class="preview-table w-full"><thead><tr><th>#</th><th></th><th>Application</th><th>Status</th><th>Applied</th><th>Resume</th></tr></thead>
        <tbody>${parsed
          .slice(0, 300)
          .map(
            (p) => `<tr>
            <td class="text-muted">${p.line}</td>
            <td>${p.errors.length ? `<i class="fas fa-circle-xmark text-rose-500" title="Error"></i>` : p.dup ? `<i class="fas fa-clone text-amber-500" title="Duplicate"></i>` : `<i class="fas fa-circle-check text-emerald-500" title="Ready"></i>`}</td>
            <td class="!whitespace-normal min-w-[11rem]"><span class="font-semibold">${esc(p.data.company) || "—"}</span> · ${esc(p.data.position) || "—"}
              ${(() => {
                const issues = [...p.errors, ...(p.dup ? ["Duplicate"] : []), ...p.warnings, ...(p.filled.length ? [`Filled ${p.filled.join(", ")} from notes`] : [])];
                return issues.length ? `<span class="block text-[11px] ${p.errors.length ? "text-rose-600 dark:text-rose-400" : "text-muted"}">${esc(issues.join(" · "))}</span>` : "";
              })()}</td>
            <td>${esc(p.data.status)}</td><td>${esc(p.data.date)}</td>
            <td>${p.data.resumeId ? `<i class="fas fa-paperclip text-accent" title="Resume matched"></i>` : ""}</td>
          </tr>`,
          )
          .join("")}</tbody></table>
      </div>
      <button id="impGo" class="btn btn-primary w-full mt-4">Import ${ready.length}</button>
    </div>`,
    { tall: true },
  );
  const count = () => ready.length + ($("#impDups")?.checked ? dups.length : 0);
  $("#impDups")?.addEventListener("change", () => ($("#impGo").textContent = `Import ${count()}`));
  $("#impGo").disabled = !count();
  $("#impDups")?.addEventListener("change", () => ($("#impGo").disabled = !count()));
  $("#impGo").onclick = async () => {
    const list = [...ready, ...($("#impDups")?.checked ? dups : [])];
    const ts = backend.now;
    await runBulk({
      label: "CSV import",
      kind: "import",
      file: file.name,
      backup: $("#impBk").checked,
      patches: list.map((p) => ({
        data: stripUndefined({ ...p.data, ownerId: state.user.uid, ownerEmail: state.user.email, createdAt: ts(), lastStatusChange: ts() }),
      })),
    });
  };
}

const EXPORT_COLS = [
  ["Company", "company"], ["Role", "position"], ["Status", "status"], ["Priority", "priority"], ["Date applied", (j) => dateInput(toDate(j.date))],
  ["Location", "locationText"], ["Work type", "location"], ["Salary", "salary"], ["Job link", "jobLink"], ["Source", "platform"],
  ["Recruiter name", "recruiterName"], ["Recruiter email", "recruiterEmail"], ["Recruiter LinkedIn", "recruiterLinkedIn"], ["Referral", "referral"],
  ["Next step", "nextStep"], ["Next step date", (j) => dateInput(toDate(j.nextStepDate))], ["Interview", (j) => dtInput(toDate(j.interviewDate))],
  ["Starred", (j) => (j.starred ? "yes" : "")], ["Notes", "notes"], ["Resume file name", (j) => resumeNameOf(j)],
];
function exportCSV(jobs = state.jobs, label = "") {
  if (!jobs.length) return toast("Nothing to export yet", { type: "error" });
  const cols = [...EXPORT_COLS, ...(state.isAdmin ? [["Applicant", "ownerEmail"]] : [])];
  const csv = [cols.map((c) => c[0]).join(","), ...jobs.map((j) => cols.map(([, k]) => csvCell(typeof k === "function" ? k(j) : j[k])).join(","))].join("\n");
  const name = (state.user.displayName || "User").replace(/\W+/g, "_");
  downloadBlob(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }), `JobTrackr_${name}${label ? `_${label}` : ""}_${dateInput(new Date())}.csv`);
  toast(`Exported ${plural(jobs.length, "application")}`);
}

// =====================================================================
// Misc sheets
// =====================================================================
function editGoal() {
  openGeneric(`
    <div class="px-5 pt-2 pb-5 text-center">
      <h3 class="font-extrabold text-lg">Weekly goal</h3>
      <p class="text-sm text-muted">How many applications do you aim to send each week?</p>
      <div class="flex items-center justify-center gap-5 my-6">
        <button class="icon-btn !w-12 !h-12 bg-surface2 text-lg" data-goal="-1" aria-label="Decrease goal"><i class="fas fa-minus"></i></button>
        <span id="goalVal" class="text-5xl font-extrabold tabular-nums w-20" aria-live="polite">${weeklyGoal()}</span>
        <button class="icon-btn !w-12 !h-12 bg-surface2 text-lg" data-goal="1" aria-label="Increase goal"><i class="fas fa-plus"></i></button>
      </div>
      <button class="btn btn-primary w-full" data-close>Done</button>
    </div>`);
}
function editNameSheet() {
  openGeneric(`<div class="px-5 pt-2 pb-5">${sheetHeader("Your name")}
    <form id="nameForm" class="space-y-4"><input id="nameInput" class="field" value="${esc(state.user.displayName || "")}" autocomplete="name" aria-label="Your name">
    <button class="btn btn-primary w-full">Save</button></form></div>`);
  $("#nameForm").onsubmit = (e) => {
    e.preventDefault();
    const name = $("#nameInput").value.trim();
    store.set("jt_local_name", name);
    state.user.displayName = name;
    updateUserUI();
    closeSheet("generic");
    renderSettings();
  };
}
function helpSheet() {
  const base = `${location.origin}${location.pathname}`;
  const row = (k, d) => `<tr><td class="py-1.5 pr-4"><kbd class="px-2 py-0.5 rounded-md bg-surface2 border border-line font-mono text-xs">${k}</kbd></td><td class="py-1.5 text-sm">${d}</td></tr>`;
  openGeneric(
    `<div class="px-5 pt-2 pb-6">${sheetHeader("Shortcuts & AI agent links")}
      <p class="label">Keyboard</p>
      <table class="mb-5">${row("n", "New application")}${row("/", "Search")}${row("s", "Select mode (on Applications)")}${row("g h / g j / g p / g i", "Go to Home / Jobs / Pipeline / Insights")}${state.isAdmin ? row("u", "Filter by user (admin)") : ""}${row("?", "This help")}${row("Esc", "Close sheet")}</table>
      <p class="label">Links that open the app at a specific screen or form (for Muse and other assistants)</p>
      <p class="text-sm text-muted mb-3">Give an AI agent these URLs to add or find applications. Details are in <a class="text-accent font-semibold" href="llms.txt" target="_blank">llms.txt</a>.</p>
      <div class="space-y-2 text-xs font-mono break-all">
        <div class="p-3 rounded-xl bg-surface2">${esc(base)}#new?company=Acme&amp;role=Data%20Engineer&amp;link=https://…&amp;salary=24%20LPA&amp;city=Bengaluru&amp;worktype=Hybrid&amp;status=Applied</div>
        <div class="p-3 rounded-xl bg-surface2">${esc(base)}#jobs?q=google&amp;status=Interview&amp;missing=resume</div>
        <div class="p-3 rounded-xl bg-surface2">${esc(base)}#job/&lt;id&gt;</div>
      </div>
      <button class="btn btn-ghost w-full mt-4" data-action="copy-new-link"><i class="fas fa-copy"></i>Copy “new application” link</button>
    </div>`,
    { tall: true },
  );
}

function avatarInner() {
  const u = state.user;
  return u?.photoURL ? `<img src="${esc(u.photoURL)}" alt="" class="w-full h-full object-cover" referrerpolicy="no-referrer">` : esc(initials(u?.displayName || u?.email || "U"));
}
function updateUserUI() {
  const u = state.user;
  $$(".avatar-slot").forEach((el) => (el.innerHTML = avatarInner()));
  $$(".user-name").forEach((el) => (el.textContent = u.displayName || (u.email || "").split("@")[0] || "You"));
  $$(".user-role").forEach((el) => (el.textContent = backend.kind === "local" ? "Local mode" : state.isAdmin ? "Administrator" : "Standard user"));
  $("#modeBadge").classList.toggle("hidden", backend.kind !== "local");
  $$('[data-action="logout"]').forEach((el) => el.classList.toggle("hidden", backend.kind === "local"));
}

// =====================================================================
// Event wiring
// =====================================================================
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button, a, [data-close]");
  if (!t || t.disabled) return;
  const ds = t.dataset;

  if ("close" in ds) {
    const root = t.closest(".sheet-root");
    if (root) closeSheet(root.id.replace("sheet-", ""));
    if (!("action" in ds)) return;
  }
  if (ds.view) return setView(ds.view);
  if ("owner" in ds && state.isAdmin) {
    if ("closeDetail" in ds) closeSheet("detail");
    else if (sheetStack.includes("generic")) closeSheet("generic");
    return setOwner(ds.owner);
  }
  if (ds.job) {
    if (state.select.on && t.closest("#jobList")) return toggleSelect(ds.job);
    return openDetail(ds.job);
  }
  if (ds.chip) {
    state.filter.status = ds.chip;
    haptic();
    return renderJobs();
  }
  if (ds.missing) {
    state.filter = { ...freshFilter(), missing: ds.missing };
    $("#searchInput").value = "";
    return setView("jobs");
  }
  if (ds.filterStatus) {
    state.filter = { ...freshFilter(), status: ds.filterStatus };
    $("#searchInput").value = "";
    return setView("jobs");
  }
  if (ds.setStatus) return changeStatus(ds.id, ds.setStatus);
  if (ds.formStatus) {
    state.formStatus = ds.formStatus;
    haptic();
    return renderFormStatus();
  }
  if (ds.set) {
    if (ds.set === "sort") {
      state.sort = ds.val;
      store.set("jt_sort", ds.val);
    } else state.filter[ds.set] = ds.set === "starred" ? ds.val === "true" : ds.val;
    $$(`[data-set="${ds.set}"]`).forEach((b) => b.setAttribute("aria-pressed", b.dataset.val === ds.val));
    const btn = $("#genericBody [data-close].btn-primary");
    if (btn) btn.textContent = `Show ${filteredJobs().length} results`;
    return renderJobs();
  }
  if (ds.mode) {
    store.set("jt_mode", ds.mode);
    applyTheme();
    return renderSettings();
  }
  if (ds.pal) {
    store.set("jt_palette", ds.pal);
    applyTheme();
    haptic();
    return renderSettings();
  }
  if (ds.goal) {
    const g = Math.max(1, Math.min(100, weeklyGoal() + Number(ds.goal)));
    store.set("jt_goal", String(g));
    $("#goalVal").textContent = g;
    return renderView();
  }
  if (ds.template) return swapEmailTemplate(ds.id, ds.template);
  if (ds.dismiss) return dismissAlert(ds.id, ds.dismiss);
  if (ds.previewResume) return previewResume({ resumeId: ds.previewResume }, resumeById(ds.previewResume)?.name);
  if (ds.defaultResume) return setDefaultResume(ds.defaultResume);
  if (ds.deleteResume) return deleteResumeFlow(ds.deleteResume);
  if (ds.bulk) return bulkChooser(ds.bulk);
  if (ds.bulkSet) return applyBulkSet(ds.bulkSet, ds.val);
  if (ds.pickResume) return attachResumeSheet({ resumeId: ds.pickResume, ids: [...state.select.ids], title: "Attach to selected" });

  switch (ds.action) {
    case "new-job":
      return openForm();
    case "pick-owner":
      return openOwnerSheet();
    case "edit":
      return openForm(ds.id);
    case "delete":
      return deleteJob(ds.id);
    case "duplicate":
      return duplicateJob(ds.id);
    case "star": {
      const j = jobById(ds.id);
      haptic();
      return backend.update(ds.id, { starred: !j.starred });
    }
    case "open-link":
      return window.open(safeUrl(jobById(ds.id)?.jobLink), "_blank", "noopener");
    case "email":
      return openEmailSheet(ds.id);
    case "copy-email":
      await navigator.clipboard?.writeText(`Subject: ${$("#em-subject").value}\n\n${$("#em-body").value}`);
      return toast("Email copied");
    case "send-email":
      location.href = `mailto:${encodeURIComponent($("#em-to").value.trim())}?subject=${encodeURIComponent($("#em-subject").value)}&body=${encodeURIComponent($("#em-body").value)}`;
      return;
    case "ics":
      return downloadIcs(ds.id);
    case "share":
      return shareJob(ds.id);
    case "preview-resume": {
      const j = jobById(ds.id);
      return previewResume(jobResumeRef(j), resumeNameOf(j));
    }
    case "download-resume": {
      const j = jobById(ds.id);
      return downloadResume(jobResumeRef(j), resumeNameOf(j));
    }
    case "pdf-zoom-in":
      return state.pdf?.ctrl?.zoomIn();
    case "pdf-zoom-out":
      return state.pdf?.ctrl?.zoomOut();
    case "pdf-open":
      return openPdfInTab();
    case "pdf-download":
      return state.pdf?.data && downloadBlob(await (await fetch(state.pdf.data)).blob(), state.pdf.name || "resume.pdf");
    case "upload-default":
      return $("#defaultResumeInput").click();
    case "attach-default":
      if (!defaultResume()) return setView("settings");
      return attachResumeSheet({ resumeId: defaultResume().id, title: "Attach default resume" });
    case "backfill":
      return backfillFlow();
    case "backup":
      return backupJSON(state.jobs, "backup");
    case "undo-bulk":
      return undoBulk();
    case "open-alerts":
      return openAlerts();
    case "dismiss-all":
      for (const a of computeAlerts()) if (a.kind !== "interview") await dismissAlert(a.j.id, a.kind);
      return toast("All caught up");
    case "open-search":
      setView("jobs");
      return setTimeout(() => $("#searchInput").focus(), 50);
    case "clear-filters":
      state.filter = freshFilter();
      $("#searchInput").value = "";
      if (sheetStack.includes("generic")) closeSheet("generic");
      return renderJobs();
    case "clear-missing":
      state.filter.missing = "";
      return renderJobs();
    case "select-all":
      state.select.ids = new Set(filteredJobs().map((j) => j.id));
      return renderJobs();
    case "select-missing-resume":
      state.select.ids = new Set(filteredJobs().filter(MISSING_CHECKS.resume.test).map((j) => j.id));
      return renderJobs();
    case "select-none":
      state.select.ids = new Set();
      return renderJobs();
    case "exit-select":
      return exitSelect();
    case "edit-goal":
      return editGoal();
    case "import":
      return $("#csvImport").click();
    case "export":
      return exportCSV();
    case "logout":
      return backend.logout();
    case "set-name":
      return editNameSheet();
    case "help":
      return helpSheet();
    case "copy-new-link":
      await navigator.clipboard?.writeText(`${location.origin}${location.pathname}#new?company=&role=&link=`);
      return toast("Link copied");
    case "enable-notifs": {
      const p = await Notification.requestPermission();
      if (p === "granted") {
        toast("Notifications enabled");
        store.set("jt_notified", "");
        maybeNotify();
      }
      return renderSettings();
    }
    case "install":
      if (state.installPrompt) {
        state.installPrompt.prompt();
        state.installPrompt = null;
      } else
        toast(/iphone|ipad/i.test(navigator.userAgent) ? "In Safari: tap Share, then “Add to Home Screen”" : "Use your browser menu → “Install app” / “Add to Home screen”", { type: "info", ms: 5000 });
      return;
  }
});

document.addEventListener("submit", (e) => {
  const f = e.target.closest("[data-quick-note]");
  if (!f) return;
  e.preventDefault();
  addQuickNote(f.dataset.quickNote, f.note.value);
  f.reset();
});

$("#searchInput").addEventListener(
  "input",
  debounce((e) => {
    state.filter.text = e.target.value;
    renderJobs();
  }, 120),
);
$("#sortBtn").addEventListener("click", openSortSheet);
$("#selectBtn").addEventListener("click", () => (state.select.on ? exitSelect() : enterSelect()));
$("#jobForm").addEventListener("submit", submitForm);
F("company").addEventListener("input", debounce(checkDuplicate, 250));
F("position").addEventListener("input", debounce(checkDuplicate, 250));
F("link").addEventListener("change", () => {
  if (!F("platform").value) F("platform").value = sourceFromUrl(F("link").value);
});
F("location").addEventListener("change", () => F("location").value === "Remote" && (F("locationText").value = ""));
F("resumeSel").addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "__upload") {
    renderResumeSelect(state.formResume?.id || "");
    return F("resume").click();
  }
  state.formResume = v === "" ? null : v === "legacy" ? undefined : { id: v };
  F("resumePreview").disabled = !v;
});
F("resume").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  F("resumeHint").textContent = "Uploading…";
  try {
    const id = await uploadResume(file);
    if (id) {
      state.formResume = { id };
      // Snapshot may not have arrived yet; render with a temporary entry
      if (!resumeById(id)) state.resumes.push({ id, name: file.name, size: file.size });
      renderResumeSelect(id);
      toast(`Uploaded ${file.name}`);
    }
  } catch (err) {
    toast(err.message, { type: "error" });
  } finally {
    F("resumeHint").textContent = "PDF, max 700 KB. Uploads are saved to your resume library.";
  }
});
F("resumePreview").addEventListener("click", () => {
  const v = F("resumeSel").value;
  if (!v) return;
  if (v === "legacy") {
    const j = jobById(state.editId);
    return previewResume(jobResumeRef(j), resumeNameOf(j));
  }
  previewResume({ resumeId: v }, resumeById(v)?.name);
});
$("#defaultResumeInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const id = await uploadResume(file);
    if (!id) return;
    await setDefaultResume(id);
    await addAudit({ action: "Uploaded default resume", count: 0, file: file.name });
    const missing = myJobs().filter(MISSING_CHECKS.resume.test).length;
    if (missing) toast(`${plural(missing, "application")} have no resume`, { type: "info", action: "Attach", ms: 6000, onAction: () => attachResumeSheet({ resumeId: id, title: "Attach default resume" }) });
  } catch (err) {
    toast(err.message, { type: "error" });
  }
});
$("#csvImport").addEventListener("change", (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) importCSVPreview(f);
});

// Keep sticky toolbars below the header whatever its height (the admin user row adds height on mobile)
new ResizeObserver(([e]) => document.documentElement.style.setProperty("--header-h", `${Math.round(e.target.getBoundingClientRect().height)}px`)).observe($("header.topbar"));

let gPending = false;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && sheetStack.length) return closeSheet(sheetStack[sheetStack.length - 1]);
  if (e.target.closest("input,textarea,select") || !state.user || e.metaKey || e.ctrlKey || e.altKey) return;
  if (sheetStack.length) return;
  if (gPending) {
    gPending = false;
    const v = { h: "home", j: "jobs", p: "board", i: "insights", s: "settings" }[e.key];
    if (v) return setView(v);
  }
  if (e.key === "g") return (gPending = true), setTimeout(() => (gPending = false), 800);
  if (e.key === "/") {
    e.preventDefault();
    setView("jobs");
    $("#searchInput").focus();
  }
  if (e.key === "n") openForm();
  if (e.key === "?") helpSheet();
  if (e.key === "u" && state.isAdmin) openOwnerSheet();
  if (e.key === "s" && state.view === "jobs") state.select.on ? exitSelect() : enterSelect();
});
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.installPrompt = e;
});
const updateOnline = () => $("#offlinePill").classList.toggle("hidden", navigator.onLine);
window.addEventListener("online", updateOnline);
window.addEventListener("offline", updateOnline);

// ---- Auth UI ---------------------------------------------------------
let isLogin = true;
function setAuthMode(login) {
  isLogin = login;
  $("#btnModeLogin").setAttribute("aria-pressed", login);
  $("#btnModeSignup").setAttribute("aria-pressed", !login);
  $("#nameField").classList.toggle("hidden", login);
  $("#authSubmitBtn").textContent = login ? "Log in" : "Create account";
  $("#authPassword").autocomplete = login ? "current-password" : "new-password";
  $("#authError").classList.add("hidden");
}
const authError = (e) => {
  const map = {
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/email-already-in-use": "An account with this email already exists — try logging in.",
    "auth/weak-password": "Use at least 6 characters for your password.",
    "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
    "auth/unauthorized-domain": "This domain isn't authorised in the Firebase console.",
    "auth/popup-closed-by-user": "Sign-in was cancelled.",
    "auth/network-request-failed": "No connection. Check your internet and try again.",
  };
  const el = $("#authError");
  el.textContent = map[e.code] || e.message || String(e);
  el.classList.remove("hidden");
};
$$("[data-auth-mode]").forEach((b) => b.addEventListener("click", () => setAuthMode(b.dataset.authMode === "login")));
$("#togglePw").addEventListener("click", () => {
  const i = $("#authPassword");
  i.type = i.type === "password" ? "text" : "password";
  $("#togglePw i").className = `fas ${i.type === "password" ? "fa-eye" : "fa-eye-slash"}`;
});
$("#googleBtn").addEventListener("click", () => backend.google().catch(authError));
$("#resetPwBtn").addEventListener("click", async () => {
  const email = $("#authEmail").value.trim();
  if (!email) return authError({ message: "Enter your email above first." });
  try {
    await backend.reset(email);
    toast("Password reset link sent");
  } catch (e) {
    authError(e);
  }
});
$("#authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#authEmail").value.trim(),
    pass = $("#authPassword").value,
    name = $("#authName").value.trim();
  if (!email || !pass) return authError({ message: "Enter your email and password." });
  if (!isLogin && !name) return authError({ message: "Please enter your name." });
  const btn = $("#authSubmitBtn");
  btn.disabled = true;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i>`;
  try {
    if (isLogin) await backend.login(email, pass);
    else onUser(await backend.signup(name, email, pass));
    $("#authForm").reset();
  } catch (err) {
    authError(err);
  } finally {
    btn.disabled = false;
    btn.textContent = isLogin ? "Log in" : "Create account";
  }
});

// =====================================================================
// Boot
// =====================================================================
/** Android share sheet → JobTrackr (Web Share Target): prefill the form from a shared job link. */
function takeSharedJob() {
  const q = new URLSearchParams(location.search);
  if (!q.has("url") && !q.has("text")) return null;
  const text = [q.get("title"), q.get("text")].filter(Boolean).join("\n");
  const url = q.get("url") || text.match(/https?:\/\/\S+/)?.[0] || "";
  history.replaceState(null, "", location.pathname + location.hash);
  // LinkedIn shares look like "Data Engineer at Google | LinkedIn" or "… job at Google: Data Engineer"
  const m = text.match(/^(.+?)\s+(?:at|@)\s+(.+?)(?:\s*[|:–-]|\n|$)/i);
  const found = extractFromNotes(text);
  return { link: url, position: m?.[1]?.replace(/^(check out this job|hiring)[:\s]*/i, "").trim() || "", company: m?.[2]?.trim() || "", notes: text, salary: found.salary, city: found.locationText };
}

function onUser(user) {
  $("#splash").classList.add("hidden");
  state.unsubs.forEach((u) => u?.());
  state.unsubs = [];
  if (!user) {
    Object.assign(state, { user: null, jobs: [], allJobs: [], resumes: [], settings: {}, loaded: false });
    $("#appShell").classList.add("hidden");
    $("#loginScreen").classList.remove("hidden");
    return;
  }
  state.user = user;
  state.isAdmin = !!backend.adminEmail && user.email === backend.adminEmail;
  if (!state.isAdmin) state.owner = "";
  updateOwnerBtn();
  $("#loginScreen").classList.add("hidden");
  $("#appShell").classList.remove("hidden");
  updateUserUI();
  const shared = takeSharedJob();
  const onErr = (what) => (err) => toast(`Sync error (${what}): ${err.message}`, { type: "error", ms: 6000 });
  let first = true;
  state.unsubs.push(
    backend.subscribe(
      user,
      state.isAdmin,
      (jobs) => {
        state.allJobs = jobs;
        applyOwnerScope();
        state.loaded = true;
        renderAll();
        if (first) {
          first = false;
          if (parseHash().path.startsWith("job/")) route();
          maybeNotify();
        }
      },
      onErr("applications"),
    ),
    backend.subscribeResumes(
      user,
      (list) => {
        state.resumes = list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
        if (state.view === "settings") renderSettings();
      },
      onErr("resumes"),
    ),
    backend.subscribeSettings(
      user,
      (s) => {
        state.settings = s || {};
        // A new-application form opened before settings loaded should still get the default resume
        if (sheetStack.includes("form") && !state.editId && state.formResume === undefined && defaultResume()) {
          state.formResume = { id: defaultResume().id };
          renderResumeSelect(defaultResume().id);
        }
        if (["settings", "home"].includes(state.view)) renderView();
      },
      onErr("settings"),
    ),
  );
  route();
  if (shared) setTimeout(() => openForm(null, shared), 300);
}

async function boot() {
  applyTheme();
  updateOnline();
  const cfg = window.CONFIG;
  try {
    backend = cfg?.firebase?.apiKey ? await createFirebaseBackend(cfg) : createLocalBackend();
  } catch (e) {
    console.error(e);
    toast("Couldn't reach Firebase — using on-device storage", { type: "error", ms: 5000 });
    backend = createLocalBackend();
  }
  backend.onAuth(onUser);
  setInterval(() => state.user && renderAlertBadge(), 60000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && state.user && renderAll());
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
boot();
