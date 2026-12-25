/* JobTrackr — mobile-first job application tracker
 * Backend: Firebase (when config.js provides keys) or on-device localStorage.
 */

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
const statusMeta = (s) => STATUSES[s] || STATUSES.Applied;

const PRIORITY = {
  High: { cls: "text-rose-600 dark:text-rose-400", icon: "fa-fire", order: 0 },
  Medium: { cls: "text-amber-600 dark:text-amber-400", icon: "fa-minus", order: 1 },
  Low: { cls: "text-sky-600 dark:text-sky-400", icon: "fa-arrow-down", order: 2 },
};

const PALETTES = [
  { id: "indigo", name: "Indigo", hex: "#4f46e5" },
  { id: "violet", name: "Grape", hex: "#7c3aed" },
  { id: "ocean", name: "Ocean", hex: "#0369a1" },
  { id: "emerald", name: "Forest", hex: "#047857" },
  { id: "sunset", name: "Sunset", hex: "#c2410c" },
  { id: "rose", name: "Rose", hex: "#e11d48" },
];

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

/** Parse the many date shapes we have in stored data. */
const toDate = (v) => {
  if (!v) return null;
  if (v instanceof Date) return isNaN(v) ? null : v;
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split("-").map(Number);
    return new Date(y, m - 1, d);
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
  const day = (s.getDay() + 6) % 7; // Monday = 0
  s.setDate(s.getDate() - day);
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

// =====================================================================
// Toasts
// =====================================================================
function toast(msg, { type = "success", action, onAction, ms = 3200 } = {}) {
  const el = document.createElement("div");
  const icon = type === "error" ? "fa-circle-exclamation text-rose-400" : type === "info" ? "fa-circle-info text-sky-400" : "fa-circle-check text-emerald-400";
  el.className =
    "pointer-events-auto fade-up w-full max-w-sm flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl bg-slate-900 text-white text-sm font-medium dark:bg-slate-100 dark:text-slate-900";
  el.innerHTML = `<i class="fas ${icon}"></i><span class="flex-1">${esc(msg)}</span>${
    action ? `<button class="font-bold text-primary-300 dark:text-primary-700 px-2 py-1">${esc(action)}</button>` : ""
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
    // Offline cache: the app keeps working on flaky mobile connections.
    db = F.initializeFirestore(fbApp, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    });
  } catch {
    db = F.getFirestore(fbApp);
  }
  const col = F.collection(db, "job_applications", cfg.appId, "posts");
  return {
    kind: "firebase",
    adminEmail: cfg.adminEmail,
    onAuth: (cb) => A.onAuthStateChanged(auth, cb),
    currentUser: () => auth.currentUser,
    async google() {
      const p = new A.GoogleAuthProvider();
      try {
        await A.signInWithPopup(auth, p);
      } catch (e) {
        // Installed PWAs / iOS often block popups — fall back to a redirect.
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
      return F.onSnapshot(
        q,
        (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))),
        onErr,
      );
    },
    add: (data) => F.addDoc(col, data),
    update: (id, data) => F.updateDoc(F.doc(col, id), data),
    remove: (id) => F.deleteDoc(F.doc(col, id)),
    restore: (id, data) => F.setDoc(F.doc(col, id), data),
    now: () => F.serverTimestamp(),
  };
}

function createLocalBackend() {
  const KEY = "jt_local_jobs";
  const listeners = new Set();
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "[]");
    } catch {
      return [];
    }
  };
  const write = (list) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (e) {
      throw new Error("Device storage is full — try removing resume attachments.");
    }
    listeners.forEach((cb) => cb(read()));
  };
  window.addEventListener("storage", (e) => e.key === KEY && listeners.forEach((cb) => cb(read())));
  const user = {
    uid: "local",
    displayName: store.get("jt_local_name", ""),
    email: "Saved on this device",
    photoURL: null,
  };
  return {
    kind: "local",
    onAuth: (cb) => setTimeout(() => cb(user)),
    currentUser: () => user,
    subscribe(_u, _a, cb) {
      listeners.add(cb);
      cb(read());
      return () => listeners.delete(cb);
    },
    async add(data) {
      const list = read();
      list.push({ id: uid(), ...data });
      write(list);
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
    now: () => ({ seconds: Math.floor(Date.now() / 1000) }),
  };
}

// =====================================================================
// State
// =====================================================================
let backend;
const state = {
  user: null,
  isAdmin: false,
  jobs: [],
  loaded: false,
  view: "home",
  filter: { text: "", status: "All", priority: "All", mode: "All", starred: false },
  sort: store.get("jt_sort", "updated"),
  detailId: null,
  editId: null,
  formStatus: "Applied",
  formResume: undefined, // undefined = unchanged, null = removed, {name,data} = new
  unsub: null,
  installPrompt: null,
};
const jobById = (id) => state.jobs.find((j) => j.id === id);
const lastActivity = (j) => toDate(j.lastStatusChange) || toDate(j.createdAt) || toDate(j.date);
const weeklyGoal = () => parseInt(store.get("jt_goal", "10"), 10) || 10;

/** Highest pipeline rank a job ever reached (uses history when present). */
const reachedRank = (j) => {
  let r = statusMeta(j.status).rank;
  (j.statusHistory || []).forEach((h) => (r = Math.max(r, statusMeta(h.status).rank)));
  if (r < 1 && j.status !== "Wishlist") r = 1; // closed jobs were at least applied
  return r;
};

// =====================================================================
// Theme
// =====================================================================
const mql = window.matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const mode = store.get("jt_mode", "system");
  const dark = mode === "dark" || (mode === "system" && mql.matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.dataset.palette = store.get("jt_palette", "indigo");
  $("#metaTheme").setAttribute("content", dark ? "#0a0d16" : "#f6f7fb");
}
mql.addEventListener?.("change", applyTheme);

// =====================================================================
// Sheets (with Android back-button support)
// =====================================================================
const sheetStack = [];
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
}
/** Close via history so the hardware back button and UI close stay in sync. */
const closing = new Set();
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
  else routeFromHash();
});

// Swipe down on the top of a sheet to dismiss (mobile)
$$(".sheet").forEach((sheet) => {
  let startY = null,
    dy = 0;
  sheet.addEventListener(
    "touchstart",
    (e) => {
      if (window.innerWidth >= 768) return;
      const top = sheet.getBoundingClientRect().top;
      if (e.touches[0].clientY - top > 56) return;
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

function openGeneric(html, { wide = false } = {}) {
  $("#genericBody").innerHTML = html;
  $("#sheet-generic .sheet").classList.toggle("tall", wide);
  openSheet("generic");
}

// =====================================================================
// Navigation
// =====================================================================
const VIEW_TITLES = { home: "Home", jobs: "Applications", board: "Pipeline", insights: "Insights", settings: "Settings" };
function setView(view, { push = true } = {}) {
  if (!VIEW_TITLES[view]) view = "home";
  state.view = view;
  $$(".view").forEach((v) => v.classList.toggle("hidden", v.id !== `view-${view}`));
  $$("[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $("#viewTitle").textContent = VIEW_TITLES[view];
  if (push && location.hash !== `#${view}`) history.replaceState(history.state, "", `#${view}`);
  renderView();
  window.scrollTo({ top: 0 });
}
function routeFromHash() {
  const v = location.hash.slice(1);
  if (v && v !== state.view) setView(v, { push: false });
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
  `<span class="pill ${statusMeta(s).pill} ${extra}"><i class="fas ${statusMeta(s).icon} text-[10px]"></i>${esc(s)}</span>`;
const avatar = (j, size = "w-11 h-11 text-sm") =>
  `<div class="${size} rounded-xl shrink-0 flex items-center justify-center font-extrabold ${AVATAR_TINTS[hashIdx(j.company, AVATAR_TINTS.length)]}">${esc(initials(j.company))}</div>`;

function jobCard(j, { compact = false } = {}) {
  const meta = [j.location && (j.locationText ? `${j.location} · ${j.locationText}` : j.location), j.platform].filter(Boolean);
  const pr = PRIORITY[j.priority];
  return `
  <button data-job="${esc(j.id)}" class="card fade-up w-full text-left p-3.5 flex gap-3 items-start transition active:scale-[.99] hover:border-primary-300 dark:hover:border-primary-700"
    ${compact ? `draggable="true"` : ""}>
    ${avatar(j, compact ? "w-9 h-9 text-xs" : "w-11 h-11 text-sm")}
    <div class="flex-1 min-w-0">
      <div class="flex items-center gap-1.5">
        <p class="font-bold truncate">${esc(j.company)}</p>
        ${j.starred ? `<i class="fas fa-star text-amber-400 text-xs" aria-label="Starred"></i>` : ""}
        ${j.priority === "High" ? `<i class="fas fa-fire text-xs ${pr.cls}" aria-label="High priority"></i>` : ""}
      </div>
      <p class="text-sm text-muted truncate">${esc(j.position)}</p>
      ${
        compact
          ? ""
          : `<p class="text-xs text-muted mt-1.5 truncate">${meta.map(esc).join(" · ") || "&nbsp;"}</p>`
      }
      ${state.isAdmin && j.ownerEmail ? `<p class="text-[11px] text-accent truncate mt-0.5">${esc(j.ownerEmail)}</p>` : ""}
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
  const weekStart = startOfWeek();
  const thisWeek = jobs.filter((j) => j.status !== "Wishlist" && (toDate(j.date) || 0) >= weekStart).length;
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

  const stat = (label, value, icon, tint, filter) => `
    <button data-filter-status="${filter}" class="card p-4 text-left min-w-[44%] md:min-w-0 snap-start active:scale-[.98] transition">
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
    <button data-action="edit-goal" class="card w-full mt-5 p-4 flex items-center gap-4 text-left fade-up active:scale-[.99] transition">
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
// JOBS LIST
// =====================================================================
function filteredJobs() {
  const f = state.filter;
  const q = f.text.trim().toLowerCase();
  let list = state.jobs.filter((j) => {
    if (f.status === "Active" && (CLOSED.includes(j.status) || j.status === "Wishlist")) return false;
    if (!["All", "Active"].includes(f.status) && j.status !== f.status) return false;
    if (f.priority !== "All" && (j.priority || "Medium") !== f.priority) return false;
    if (f.mode !== "All" && j.location !== f.mode) return false;
    if (f.starred && !j.starred) return false;
    if (q) {
      const hay = [j.company, j.position, j.notes, j.platform, j.location, j.locationText, j.recruiterName, j.referral, j.ownerEmail]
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
  }[state.sort];
  return list.sort(by || (() => 0));
}

function renderJobs() {
  const counts = { All: state.jobs.length, Active: state.jobs.filter((j) => !CLOSED.includes(j.status) && j.status !== "Wishlist").length };
  STATUS_LIST.forEach((s) => (counts[s] = state.jobs.filter((j) => j.status === s).length));
  const chips = ["All", "Active", ...STATUS_LIST.filter((s) => counts[s] > 0 || state.filter.status === s)];
  $("#statusChips").innerHTML = chips
    .map(
      (s) =>
        `<button class="chip" data-chip="${s}" aria-pressed="${state.filter.status === s}">${
          STATUSES[s] ? `<span class="w-2 h-2 rounded-full ${statusMeta(s).dot}"></span>` : ""
        }${s}<span class="count">${counts[s]}</span></button>`,
    )
    .join("");
  const extra = (state.filter.priority !== "All") + (state.filter.mode !== "All") + state.filter.starred;
  $("#sortBtn").innerHTML = `<i class="fas fa-sliders"></i>${
    extra ? `<span class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-solid text-white text-[10px] font-bold flex items-center justify-center">${extra}</span>` : ""
  }`;

  const list = filteredJobs();
  if (!state.loaded) {
    $("#jobList").innerHTML = `<div class="skeleton h-24"></div>`.repeat(4);
    return;
  }
  $("#jobList").innerHTML = list.length
    ? list.map((j) => jobCard(j)).join("") + `<p class="text-center text-xs text-muted py-4 md:col-span-2 xl:col-span-3">${list.length} of ${state.jobs.length} applications</p>`
    : `<div class="md:col-span-2 xl:col-span-3">${emptyBlock(
        "fa-magnifying-glass",
        state.jobs.length ? "No matches" : "No applications yet",
        state.jobs.length ? "Try a different search or filter." : "Tap + to add your first one.",
        state.jobs.length ? `<button class="btn btn-ghost mt-4" data-action="clear-filters">Clear filters</button>` : "",
      )}</div>`;
}

function openSortSheet() {
  const f = state.filter;
  const opt = (name, val, label, cur) =>
    `<button class="chip" data-set="${name}" data-val="${val}" aria-pressed="${cur === val}">${label}</button>`;
  openGeneric(`
    <div class="px-5 pt-2 pb-5 space-y-5">
      <div class="flex items-center justify-between"><h3 class="font-extrabold text-lg">Sort &amp; filter</h3>
        <button class="text-sm font-bold text-accent" data-action="clear-filters">Reset</button></div>
      <div><span class="label">Sort by</span><div class="flex flex-wrap gap-2">
        ${[["updated", "Recently updated"], ["applied-desc", "Newest applied"], ["applied-asc", "Oldest applied"], ["priority", "Priority"], ["company", "Company A–Z"], ["salary", "Salary"]]
          .map(([v, l]) => opt("sort", v, l, state.sort))
          .join("")}</div></div>
      <div><span class="label">Priority</span><div class="flex flex-wrap gap-2">
        ${["All", "High", "Medium", "Low"].map((v) => opt("priority", v, v, f.priority)).join("")}</div></div>
      <div><span class="label">Work mode</span><div class="flex flex-wrap gap-2">
        ${["All", "Remote", "Hybrid", "On-site"].map((v) => opt("mode", v, v, f.mode)).join("")}</div></div>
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
    <p class="text-sm text-muted mb-3 hidden md:block"><i class="fas fa-up-down-left-right mr-1"></i>Drag cards between columns to update their status</p>
    <div class="board flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 md:-mx-8 md:px-8 pb-4">
      ${cols
        .map((s) => {
          const items = state.jobs
            .filter((j) => j.status === s)
            .sort((a, b) => (lastActivity(b) || 0) - (lastActivity(a) || 0));
          return `
          <div class="board-col" data-col="${s}">
            <div class="flex items-center gap-2 px-1 mb-2">
              <span class="w-2.5 h-2.5 rounded-full ${statusMeta(s).dot}"></span>
              <h3 class="font-bold text-sm">${s}</h3>
              <span class="text-xs text-muted font-semibold ml-auto tabular-nums">${items.length}</span>
            </div>
            <div class="board-drop rounded-2xl bg-surface2/70 p-2 space-y-2 min-h-[50vh] md:min-h-[60vh]">
              ${items.map((j) => jobCard(j, { compact: true })).join("") || `<p class="text-xs text-muted text-center py-8">Nothing here yet</p>`}
            </div>
          </div>`;
        })
        .join("")}
    </div>`;

  // Desktop drag & drop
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

  // Applications per week — last 8 weeks
  const weeks = [];
  const ws = startOfWeek();
  for (let i = 7; i >= 0; i--) {
    const s = new Date(ws);
    s.setDate(s.getDate() - i * 7);
    const e = new Date(s);
    e.setDate(e.getDate() + 7);
    weeks.push({ s, count: applied.filter((j) => (d => d && d >= s && d < e)(toDate(j.date))).length });
  }
  const wMax = Math.max(1, ...weeks.map((w) => w.count));

  // Sources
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

  // Status breakdown
  const statusCounts = STATUS_LIST.map((s) => [s, state.jobs.filter((j) => j.status === s).length]).filter(([, c]) => c);
  const stMax = Math.max(1, ...statusCounts.map(([, c]) => c));

  // Average days to first response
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
      ${kpi("Offer rate", pct(funnel[3][1], n) + "%", `${funnel[3][1]} offer${funnel[3][1] === 1 ? "" : "s"}`)}
      ${kpi("Avg. reply time", avgGap === null ? "—" : `${avgGap}d`, avgGap === null ? "Tracked from new status changes" : `across ${gaps.length} replies`)}
    </div>

    <div class="grid md:grid-cols-2 gap-3 mt-3">
      <div class="card p-5 fade-up">
        <h3 class="font-extrabold">Applications per week</h3>
        <p class="text-xs text-muted">Last 8 weeks · goal ${weeklyGoal()}/week</p>
        <div class="relative mt-6">
          <div class="absolute inset-x-0 border-t border-dashed border-line" style="bottom:${Math.min(100, (weeklyGoal() / Math.max(wMax, weeklyGoal())) * 100)}%"></div>
          <div class="flex items-end gap-2 h-40 relative">
          ${weeks
            .map((w) => {
              const h = (w.count / Math.max(wMax, weeklyGoal())) * 100;
              return `<div class="bar-col flex-1 h-full flex flex-col justify-end items-center relative outline-none" tabindex="0">
                  <span class="tip">${w.count} · week of ${esc(fmtDate(w.s, { month: "short", day: "numeric" }))}</span>
                  <div class="bar-v w-full max-w-[28px]" style="height:${h}%"></div>
                </div>`;
            })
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
function renderSettings() {
  const u = state.user;
  const mode = store.get("jt_mode", "system");
  const palette = store.get("jt_palette", "indigo");
  const notif = "Notification" in window ? Notification.permission : "unsupported";
  const isStandalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const row = (icon, title, sub, right, attrs = "") => `
    <${attrs ? "button" : "div"} ${attrs} class="w-full flex items-center gap-3 px-4 py-3.5 text-left ${attrs ? "active:bg-surface2 hover:bg-surface2" : ""}">
      <span class="w-9 h-9 rounded-xl bg-primary-500/10 text-accent flex items-center justify-center shrink-0"><i class="fas ${icon}"></i></span>
      <span class="flex-1 min-w-0"><span class="block font-semibold text-sm">${title}</span>${sub ? `<span class="block text-xs text-muted">${sub}</span>` : ""}</span>
      ${right || ""}
    </${attrs ? "button" : "div"}>`;
  const chevron = `<i class="fas fa-chevron-right text-muted text-xs"></i>`;

  $("#view-settings").innerHTML = `
    <div class="max-w-2xl mx-auto space-y-5 fade-up">
      <div class="card p-4 flex items-center gap-4">
        <div class="avatar-slot w-14 h-14 rounded-2xl bg-solid text-white flex items-center justify-center text-xl font-bold overflow-hidden shrink-0">${avatarInner()}</div>
        <div class="flex-1 min-w-0">
          <p class="font-extrabold text-lg truncate">${esc(u.displayName || "You")}</p>
          <p class="text-sm text-muted truncate">${esc(u.email || "")}</p>
          <p class="text-xs mt-1 text-accent font-semibold">${backend.kind === "local" ? "Local mode" : state.isAdmin ? "Administrator" : "Standard user"}</p>
        </div>
        ${backend.kind === "local" ? `<button class="btn btn-ghost !min-h-[2.4rem]" data-action="set-name">Edit</button>` : ""}
      </div>

      <div>
        <h3 class="label px-1">Appearance</h3>
        <div class="card p-4 space-y-4">
          <div class="seg">
            ${[["system", "fa-circle-half-stroke", "Auto"], ["light", "fa-sun", "Light"], ["dark", "fa-moon", "Dark"]]
              .map(([v, i, l]) => `<button data-mode="${v}" aria-pressed="${mode === v}"><i class="fas ${i} mr-1.5"></i>${l}</button>`)
              .join("")}
          </div>
          <div>
            <p class="text-sm font-semibold mb-3">Color theme</p>
            <div class="grid grid-cols-6 gap-2">
              ${PALETTES.map(
                (p) => `<button data-pal="${p.id}" class="flex flex-col items-center gap-1.5" aria-label="${p.name} theme">
                    <span class="swatch" style="background:${p.hex}" aria-pressed="${palette === p.id}"></span>
                    <span class="text-[11px] font-semibold ${palette === p.id ? "text-ink" : "text-muted"}">${p.name}</span>
                  </button>`,
              ).join("")}
            </div>
          </div>
        </div>
      </div>

      <div>
        <h3 class="label px-1">Productivity</h3>
        <div class="card divide-y divide-line overflow-hidden">
          ${row("fa-bullseye", "Weekly goal", `${weeklyGoal()} applications per week`, chevron, `data-action="edit-goal"`)}
          ${row(
            "fa-bell",
            "Phone notifications",
            notif === "granted" ? "On — you'll be alerted about due follow-ups" : notif === "denied" ? "Blocked in browser settings" : notif === "unsupported" ? (isIOS && !isStandalone ? "Install the app to enable" : "Not supported on this browser") : "Get alerts for follow-ups and interviews",
            notif === "granted" ? `<i class="fas fa-check text-emerald-500"></i>` : chevron,
            notif === "default" ? `data-action="enable-notifs"` : "",
          )}
          ${
            isStandalone
              ? ""
              : row(
                  "fa-mobile-screen-button",
                  "Install app",
                  isIOS ? "Tap Share → Add to Home Screen" : "Add JobTrackr to your home screen",
                  chevron,
                  `data-action="install"`,
                )
          }
        </div>
      </div>

      <div>
        <h3 class="label px-1">Data</h3>
        <div class="card divide-y divide-line overflow-hidden">
          ${row("fa-file-import", "Import CSV", "Bring in applications from a spreadsheet", chevron, `data-action="import"`)}
          ${row("fa-file-export", "Export CSV", `Download all ${state.jobs.length} applications`, chevron, `data-action="export"`)}
          ${
            backend.kind === "local"
              ? row("fa-circle-info", "Stored on this device", "Add Firebase keys in config.js to sync across devices.", "")
              : ""
          }
        </div>
      </div>

      ${
        backend.kind === "firebase"
          ? `<button class="btn w-full bg-rose-500/10 text-rose-600 dark:text-rose-400" data-action="logout"><i class="fas fa-arrow-right-from-bracket"></i>Log out</button>`
          : ""
      }

      <div>
        <h3 class="label px-1">About</h3>
        <div class="card p-5">
          <div class="flex items-center gap-4">
            <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-800 text-white flex items-center justify-center font-extrabold text-lg shrink-0">VR</div>
            <div>
              <p class="font-extrabold">Vijay Raj</p>
              <p class="text-sm text-accent font-semibold">Data Engineer &amp; Full-Stack Developer</p>
            </div>
          </div>
          <p class="text-sm text-muted mt-4 leading-relaxed">Job searching shouldn't feel like a second job. I built JobTrackr to bring engineering discipline to the chaos of career hunting.</p>
          <div class="flex gap-2 mt-4">
            <a class="icon-btn bg-surface2" href="https://vijayraj.vercel.app/" target="_blank" rel="noopener" aria-label="Portfolio"><i class="fas fa-globe"></i></a>
            <a class="icon-btn bg-surface2" href="mailto:vijayrajck2@gmail.com" aria-label="Email"><i class="fas fa-envelope"></i></a>
            <a class="icon-btn bg-surface2" href="https://www.linkedin.com/in/vijay-raj-02/" target="_blank" rel="noopener" aria-label="LinkedIn"><i class="fab fa-linkedin-in"></i></a>
            <a class="icon-btn bg-surface2" href="https://github.com/Vijayrajdev" target="_blank" rel="noopener" aria-label="GitHub"><i class="fab fa-github"></i></a>
          </div>
        </div>
        <p class="text-center text-xs text-muted mt-4">JobTrackr v2.0 · © 2026</p>
      </div>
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
  const hist = [...(j.statusHistory || [])].sort((a, b) => (toDate(b.at) || 0) - (toDate(a.at) || 0));
  const info = (icon, label, value) =>
    value
      ? `<div class="flex items-start gap-3 py-3"><i class="fas ${icon} w-5 text-center text-muted mt-0.5"></i>
           <div class="min-w-0 flex-1"><p class="text-xs text-muted font-semibold">${label}</p><div class="text-sm font-semibold break-words">${value}</div></div></div>`
      : "";
  const action = (icon, label, attrs, disabled = false) => `
    <button ${attrs} ${disabled ? "disabled" : ""} class="flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-surface2 active:scale-95 transition disabled:opacity-40">
      <i class="fas ${icon} text-accent text-lg"></i><span class="text-[11px] font-bold">${label}</span></button>`;

  $("#detailBody").innerHTML = `
    <div class="sticky top-0 z-10 bg-surface px-3 pt-1 pb-2 flex items-center gap-1">
      <button class="icon-btn" data-close aria-label="Close"><i class="fas fa-xmark text-lg"></i></button>
      <div class="flex-1"></div>
      <button class="icon-btn" data-action="star" data-id="${esc(j.id)}" aria-label="${j.starred ? "Unstar" : "Star"}"><i class="${j.starred ? "fas text-amber-400" : "far"} fa-star"></i></button>
      <button class="icon-btn" data-action="edit" data-id="${esc(j.id)}" aria-label="Edit"><i class="fas fa-pen"></i></button>
      <button class="icon-btn hover:!text-rose-500" data-action="delete" data-id="${esc(j.id)}" aria-label="Delete"><i class="fas fa-trash-can"></i></button>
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

      <p class="label mt-6">Status</p>
      <div class="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5 pb-1">
        ${STATUS_LIST.map(
          (s) =>
            `<button class="chip shrink-0" data-set-status="${s}" data-id="${esc(j.id)}" aria-pressed="${j.status === s}">
              <i class="fas ${statusMeta(s).icon} text-[11px]"></i>${s}</button>`,
        ).join("")}
      </div>

      <div class="grid grid-cols-4 gap-2 mt-5">
        ${action("fa-arrow-up-right-from-square", "Posting", link ? `data-action="open-link" data-id="${esc(j.id)}"` : "", !link)}
        ${action("fa-envelope-open-text", "Email", `data-action="email" data-id="${esc(j.id)}"`)}
        ${action("fa-calendar-plus", "Calendar", `data-action="ics" data-id="${esc(j.id)}"`, !toDate(j.interviewDate))}
        ${action("fa-share-nodes", "Share", `data-action="share" data-id="${esc(j.id)}"`)}
      </div>

      <div class="card mt-5 px-4 divide-y divide-line">
        ${info("fa-calendar", "Applied", `${esc(fmtDate(j.date))} <span class="text-muted font-normal">· ${esc(relDay(j.date))}</span>`)}
        ${info("fa-comments", "Next interview", toDate(j.interviewDate) ? `${esc(fmtDateTime(j.interviewDate))} <span class="text-muted font-normal">· ${esc(relDay(j.interviewDate))}</span>` : "")}
        ${info("fa-bell", "Reminder", toDate(j.specificReminderTime) ? esc(fmtDateTime(j.specificReminderTime)) : "")}
        ${info("fa-hourglass-half", "Nudge if idle", j.reminderFreq && j.reminderFreq !== "0" ? `Every ${esc(j.reminderFreq)} days` : "")}
        ${info("fa-signs-post", "Source", esc(j.platform))}
        ${info(
          "fa-user-tie",
          "Recruiter",
          j.recruiterName || j.recruiterEmail
            ? `${esc(j.recruiterName || "")}${j.recruiterEmail ? `${j.recruiterName ? "<br>" : ""}<a class="text-accent" href="mailto:${esc(j.recruiterEmail)}">${esc(j.recruiterEmail)}</a>` : ""}`
            : "",
        )}
        ${info("fa-people-arrows", "Referral", esc(j.referral))}
        ${state.isAdmin ? info("fa-user", "Owner", esc(j.ownerEmail)) : ""}
      </div>

      ${
        j.notes
          ? `<p class="label mt-6">Notes</p><div class="card p-4 text-sm whitespace-pre-wrap leading-relaxed bg-amber-500/5">${esc(j.notes)}</div>`
          : `<button class="w-full mt-5 p-4 rounded-2xl border-2 border-dashed border-line text-sm text-muted font-semibold" data-action="edit" data-id="${esc(j.id)}"><i class="fas fa-plus mr-1"></i>Add notes</button>`
      }

      ${
        j.resumeBase64
          ? `<p class="label mt-6">Resume</p>
             <button data-action="resume" data-id="${esc(j.id)}" class="card w-full p-3 flex items-center gap-3 text-left active:scale-[.99]">
               <span class="w-11 h-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center"><i class="fas fa-file-pdf"></i></span>
               <span class="flex-1 min-w-0"><span class="block text-sm font-bold truncate">${esc(j.resumeName || "resume.pdf")}</span><span class="text-xs text-muted">Tap to open</span></span>
               <i class="fas fa-download text-muted"></i></button>`
          : ""
      }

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
  const cur = $('#detailBody [data-set-status][aria-pressed="true"]');
  cur?.parentElement.scrollTo({ left: cur.offsetLeft - 20 });
}

// =====================================================================
// FORM (add + edit)
// =====================================================================
const F = (id) => $(`#f-${id}`);
function renderFormStatus() {
  F("status-chips").innerHTML = STATUS_LIST.map(
    (s) =>
      `<button type="button" class="chip shrink-0" data-form-status="${s}" aria-pressed="${state.formStatus === s}"><span class="w-2 h-2 rounded-full ${statusMeta(s).dot}"></span>${s}</button>`,
  ).join("");
}
function setResumeLabel(name) {
  F("resumeName").textContent = name || "Attach a resume";
  F("resumeClear").classList.toggle("hidden", !name);
}

function openForm(id = null) {
  const j = id ? jobById(id) : null;
  state.editId = id;
  state.formResume = undefined;
  $("#jobForm").reset();
  $("#formTitle").textContent = j ? "Edit application" : "New application";
  $("#dupWarning").classList.add("hidden");
  state.formStatus = j?.status || "Applied";
  renderFormStatus();

  const set = (k, v) => (F(k).value = v ?? "");
  set("company", j?.company);
  set("position", j?.position);
  set("date", dateInput(toDate(j?.date) || new Date()));
  set("priority", j?.priority || "Medium");
  set("link", j?.jobLink);
  set("platform", j?.platform);
  set("salary", j?.salary);
  set("location", j?.location || "Remote");
  set("locationText", j?.locationText);
  set("recruiterName", j?.recruiterName);
  set("recruiterEmail", j?.recruiterEmail);
  set("referral", j?.referral);
  set("interview", dtInput(toDate(j?.interviewDate)));
  set("reminder", dtInput(toDate(j?.specificReminderTime)));
  set("freq", j ? String(j.reminderFreq ?? "0") : "7");
  set("notes", j?.notes);
  setResumeLabel(j?.resumeName && j?.resumeBase64 ? j.resumeName : "");
  $("#contactDetails").open = !!(j?.recruiterName || j?.recruiterEmail || j?.referral);
  $("#scheduleDetails").open = !!(j?.interviewDate || j?.specificReminderTime);

  // Autocomplete from existing data
  const uniq = (k) => [...new Set(state.jobs.map((x) => x[k]).filter(Boolean))].slice(0, 50);
  $("#companyList").innerHTML = uniq("company").map((c) => `<option value="${esc(c)}">`).join("");
  $("#roleList").innerHTML = uniq("position").map((c) => `<option value="${esc(c)}">`).join("");

  $(".sheet-body", $("#sheet-form")).scrollTop = 0;
  openSheet("form");
  if (!j && window.innerWidth >= 768) setTimeout(() => F("company").focus(), 350);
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

const toBase64 = (file) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });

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
    referral: F("referral").value.trim(),
    interviewDate: F("interview").value || null,
    specificReminderTime: F("reminder").value || null,
    reminderFreq: F("freq").value,
    notes: F("notes").value,
    lastStatusChange: backend.now(),
  };
  if (state.formResume === null) {
    data.resumeBase64 = null;
    data.resumeName = null;
  } else if (state.formResume) {
    data.resumeBase64 = state.formResume.data;
    data.resumeName = state.formResume.name;
  }
  if (CLOSED.includes(data.status)) {
    data.reminderFreq = "0";
    data.specificReminderTime = null;
  }

  try {
    if (existing) {
      if (existing.status !== data.status) data.statusHistory = [...(existing.statusHistory || []), { status: data.status, at: new Date().toISOString() }];
      await backend.update(existing.id, data);
      toast("Changes saved");
    } else {
      await backend.add({
        ...data,
        starred: false,
        statusHistory: data.status !== "Applied" && data.status !== "Wishlist" ? [{ status: data.status, at: new Date().toISOString() }] : [],
        ownerId: state.user.uid,
        ownerEmail: state.user.email,
        createdAt: backend.now(),
      });
      toast(`${company} added`);
    }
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
// Actions
// =====================================================================
async function changeStatus(id, status) {
  const j = jobById(id);
  if (!j || j.status === status) return;
  const data = {
    status,
    lastStatusChange: backend.now(),
    statusHistory: [...(j.statusHistory || []), { status, at: new Date().toISOString() }],
  };
  if (CLOSED.includes(status)) {
    data.reminderFreq = "0";
    data.specificReminderTime = null;
  }
  haptic();
  try {
    await backend.update(id, data);
    toast(`${j.company} → ${status}`, {
      action: "Undo",
      onAction: () =>
        backend.update(id, {
          status: j.status,
          statusHistory: j.statusHistory || [],
          reminderFreq: j.reminderFreq ?? "0",
          specificReminderTime: j.specificReminderTime ?? null,
        }),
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

function celebrate() {
  const wrap = document.createElement("div");
  wrap.className = "fixed inset-0 pointer-events-none z-[95] overflow-hidden";
  const colors = ["#f59e0b", "#10b981", "#6366f1", "#ec4899", "#0ea5e9"];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement("span");
    const x = Math.random() * 100;
    p.style.cssText = `position:absolute;left:${x}%;top:-10px;width:8px;height:12px;border-radius:2px;background:${colors[i % 5]};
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
      label: "Follow up",
      icon: "fa-reply",
      subject: `Following up — ${j.position} application`,
      body: `${hi}\n\nI applied for the ${j.position} role at ${j.company} on ${fmtDate(j.date)} and wanted to follow up. I'm very interested in the opportunity and would love to hear about any next steps.\n\nPlease let me know if there's anything else I can share.${sign}`,
    },
    thanks: {
      label: "Thank you",
      icon: "fa-heart",
      subject: `Thank you — ${j.position} interview`,
      body: `${hi}\n\nThank you for taking the time to speak with me about the ${j.position} role at ${j.company}. I enjoyed learning more about the team, and our conversation made me even more excited about the opportunity.\n\nPlease don't hesitate to reach out if you need anything else from me.${sign}`,
    },
    status: {
      label: "Check status",
      icon: "fa-clock",
      subject: `Update on ${j.position} process`,
      body: `${hi}\n\nI hope you're doing well. I wanted to check in on the timeline for the ${j.position} role at ${j.company}. I remain very interested and am happy to provide any additional information.${sign}`,
    },
    withdraw: {
      label: "Withdraw",
      icon: "fa-hand",
      subject: `Withdrawing my application — ${j.position}`,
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
      <div class="flex items-center justify-between"><h3 class="font-extrabold text-lg">Draft an email</h3><button class="icon-btn -mr-2" data-close aria-label="Close"><i class="fas fa-xmark"></i></button></div>
      <div class="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5">
        ${Object.entries(t)
          .map(([k, v]) => `<button class="chip shrink-0" data-template="${k}" data-id="${esc(id)}" aria-pressed="${k === key}"><i class="fas ${v.icon} text-[11px]"></i>${v.label}</button>`)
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

// ---- Calendar (.ics) -------------------------------------------------
function downloadIcs(id) {
  const j = jobById(id);
  const d = toDate(j?.interviewDate);
  if (!d) return;
  const fmt = (x) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(d.getTime() + 60 * 60000);
  const escIcs = (s) => String(s || "").replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//JobTrackr//EN", "BEGIN:VEVENT",
    `UID:${j.id}-${d.getTime()}@jobtrackr`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(d)}`, `DTEND:${fmt(end)}`,
    `SUMMARY:${escIcs(`Interview — ${j.company} (${j.position})`)}`,
    `DESCRIPTION:${escIcs([j.jobLink, j.notes].filter(Boolean).join("\n"))}`,
    "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Interview reminder", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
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

function openResume(id) {
  const j = jobById(id);
  if (!j?.resumeBase64) return;
  fetch(j.resumeBase64)
    .then((r) => r.blob())
    .then((b) => downloadBlob(b, j.resumeName || "resume.pdf"));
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
      if (d === 0 && iv >= new Date(now.getTime() - 2 * 3600000)) out.push({ j, kind: "interview", text: `Interview today at ${iv.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`, icon: "fa-comments", tint: "bg-amber-500/15 text-amber-700 dark:text-amber-300", order: 0 });
      else if (d === 1) out.push({ j, kind: "interview", text: "Interview tomorrow — time to prep", icon: "fa-comments", tint: "bg-amber-500/15 text-amber-700 dark:text-amber-300", order: 1 });
    }
    if (j.status === "Offer") return;
    const rem = toDate(j.specificReminderTime);
    if (rem && now >= rem) out.push({ j, kind: "scheduled", text: `Reminder · ${fmtDateTime(rem)}`, icon: "fa-bell", tint: "bg-primary-500/15 text-accent", order: 2 });
    const freq = parseInt(j.reminderFreq ?? 7, 10);
    const last = lastActivity(j);
    if (freq > 0 && last) {
      const idle = daysBetween(last, now);
      if (idle >= freq)
        out.push({
          j,
          kind: "idle",
          text: j.status === "Wishlist" ? `On your wishlist for ${idle} days — apply?` : `No update for ${idle} days — follow up?`,
          icon: "fa-hourglass-half",
          tint: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
          order: 3,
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
    ${
      a.kind === "interview"
        ? ""
        : `<button class="btn btn-soft !min-h-[2.25rem] !px-3 text-xs shrink-0" data-dismiss="${a.kind}" data-id="${esc(a.j.id)}">${a.kind === "idle" ? "Done" : "Dismiss"}</button>`
    }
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
  openGeneric(
    `<div class="px-5 pt-2 pb-5">
      <div class="flex items-center justify-between mb-3"><h3 class="font-extrabold text-lg">Reminders</h3>
        <button class="icon-btn -mr-2" data-close aria-label="Close"><i class="fas fa-xmark"></i></button></div>
      <div id="alertList" class="space-y-2">${
        alerts.length
          ? alerts.map(alertRow).join("")
          : `<div class="text-center py-10"><div class="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xl mb-3"><i class="fas fa-check"></i></div><p class="font-bold">You're all caught up</p><p class="text-sm text-muted">No follow-ups due right now.</p></div>`
      }</div>
      ${alerts.filter((a) => a.kind !== "interview").length > 1 ? `<button class="btn btn-ghost w-full mt-4" data-action="dismiss-all">Mark all done</button>` : ""}
    </div>`,
  );
}

async function dismissAlert(id, kind) {
  const data = kind === "scheduled" ? { specificReminderTime: null } : { lastStatusChange: backend.now() };
  await backend.update(id, data);
  if (sheetStack.includes("generic") && $("#alertList")) setTimeout(openAlertsRefresh, 50);
}
function openAlertsRefresh() {
  const list = $("#alertList");
  if (!list) return;
  const alerts = computeAlerts();
  list.innerHTML = alerts.length ? alerts.map(alertRow).join("") : `<p class="text-center text-muted py-8 font-semibold">All caught up 🎉</p>`;
}

async function maybeNotify() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const today = dateInput(new Date());
  if (store.get("jt_notified") === today) return;
  const alerts = computeAlerts();
  if (!alerts.length) return;
  store.set("jt_notified", today);
  const body = alerts
    .slice(0, 3)
    .map((a) => `${a.j.company}: ${a.text}`)
    .join("\n");
  const opts = { body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "jt-daily" };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(`${alerts.length} follow-up${alerts.length > 1 ? "s" : ""} need attention`, opts);
    else new Notification(`${alerts.length} follow-ups need attention`, opts);
  } catch {}
}

// ---- CSV -------------------------------------------------------------
function parseCSV(text) {
  const rows = [];
  let row = [],
    cell = "",
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

async function importCSV(file) {
  const rows = parseCSV(await file.text());
  if (!rows.length) return toast("That file looks empty", { type: "error" });
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const hasHeader = head.includes("company");
  const idx = (names, fallback) => {
    if (!hasHeader) return fallback;
    const i = head.findIndex((h) => names.includes(h));
    return i;
  };
  const col = {
    company: idx(["company"], 0), position: idx(["position", "role", "title", "job title"], 1), status: idx(["status"], 2),
    salary: idx(["salary", "ctc"], 3), date: idx(["applied", "date", "date applied"], 4), platform: idx(["source", "platform"], 5),
    link: idx(["link", "job link", "url"], 6), notes: idx(["notes"], 7), recruiter: idx(["recruiter", "recruiter email"], -1),
    referral: idx(["referral"], -1), location: idx(["location", "work mode"], -1), priority: idx(["priority"], -1),
  };
  const get = (r, k) => (col[k] >= 0 ? (r[col[k]] || "").trim() : "");
  let count = 0;
  toast("Importing…", { type: "info", ms: 1500 });
  for (const r of rows.slice(hasHeader ? 1 : 0)) {
    const company = get(r, "company"),
      position = get(r, "position");
    if (!company || !position) continue;
    const st = STATUS_LIST.find((s) => s.toLowerCase() === get(r, "status").toLowerCase()) || "Applied";
    const d = toDate(get(r, "date"));
    const loc = get(r, "location");
    const mode = ["Remote", "Hybrid", "On-site"].find((m) => loc.toLowerCase().startsWith(m.toLowerCase()));
    const pr = ["High", "Medium", "Low"].find((p) => p.toLowerCase() === get(r, "priority").toLowerCase());
    try {
      await backend.add({
        company, position, status: st, salary: get(r, "salary"), date: dateInput(d || new Date()),
        platform: get(r, "platform") || "Import", jobLink: get(r, "link"), notes: get(r, "notes"),
        recruiterEmail: get(r, "recruiter"), referral: get(r, "referral"),
        location: mode || "Remote", locationText: mode ? loc.slice(mode.length).trim() : loc,
        priority: pr || "Medium", reminderFreq: CLOSED.includes(st) ? "0" : "7", statusHistory: [], starred: false,
        ownerId: state.user.uid, ownerEmail: state.user.email, createdAt: backend.now(), lastStatusChange: backend.now(),
      });
      count++;
    } catch (e) {
      toast(e.message, { type: "error" });
      break;
    }
  }
  toast(`Imported ${count} application${count === 1 ? "" : "s"}`);
}

function exportCSV() {
  if (!state.jobs.length) return toast("Nothing to export yet", { type: "error" });
  const cols = [
    ["Company", "company"], ["Position", "position"], ["Status", "status"], ["Priority", "priority"], ["Salary", "salary"],
    ["Applied", (j) => dateInput(toDate(j.date))], ["Source", "platform"], ["Link", "jobLink"], ["Location", "location"],
    ["City", "locationText"], ["Recruiter Name", "recruiterName"], ["Recruiter Email", "recruiterEmail"], ["Referral", "referral"],
    ["Interview", (j) => dtInput(toDate(j.interviewDate))], ["Starred", (j) => (j.starred ? "yes" : "")], ["Notes", "notes"],
    ...(state.isAdmin ? [["Applicant", "ownerEmail"]] : []),
  ];
  const cell = (v) => {
    const s = String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.map((c) => c[0]).join(","), ...state.jobs.map((j) => cols.map(([, k]) => cell(typeof k === "function" ? k(j) : j[k])).join(","))].join("\n");
  const name = (state.user.displayName || "User").replace(/\W+/g, "_");
  downloadBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), `JobTrackr_${name}_${dateInput(new Date())}.csv`);
  toast("Export downloaded");
}

function editGoal() {
  const g = weeklyGoal();
  openGeneric(`
    <div class="px-5 pt-2 pb-5 text-center">
      <h3 class="font-extrabold text-lg">Weekly goal</h3>
      <p class="text-sm text-muted">How many applications do you aim to send each week?</p>
      <div class="flex items-center justify-center gap-5 my-6">
        <button class="icon-btn !w-12 !h-12 bg-surface2 text-lg" data-goal="-1" aria-label="Decrease"><i class="fas fa-minus"></i></button>
        <span id="goalVal" class="text-5xl font-extrabold tabular-nums w-20">${g}</span>
        <button class="icon-btn !w-12 !h-12 bg-surface2 text-lg" data-goal="1" aria-label="Increase"><i class="fas fa-plus"></i></button>
      </div>
      <button class="btn btn-primary w-full" data-close>Done</button>
    </div>`);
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
  if (!t) return;
  const ds = t.dataset;

  if ("close" in ds) {
    const root = t.closest(".sheet-root");
    if (root) closeSheet(root.id.replace("sheet-", ""));
    if (!("action" in ds)) return;
  }
  if (ds.view) return setView(ds.view);
  if (ds.job) return openDetail(ds.job);
  if (ds.chip) {
    state.filter.status = ds.chip;
    haptic();
    return renderJobs();
  }
  if (ds.filterStatus) {
    state.filter = { ...state.filter, status: ds.filterStatus, text: "" };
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
    const btn = $('#genericBody [data-close].btn-primary');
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
  if (ds.template) return openEmailSheetSwap(ds.id, ds.template);
  if (ds.dismiss) return dismissAlert(ds.id, ds.dismiss);

  switch (ds.action) {
    case "new-job":
      return openForm();
    case "edit":
      return openForm(ds.id);
    case "delete":
      return deleteJob(ds.id);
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
    case "send-email": {
      const to = encodeURIComponent($("#em-to").value.trim());
      location.href = `mailto:${to}?subject=${encodeURIComponent($("#em-subject").value)}&body=${encodeURIComponent($("#em-body").value)}`;
      return;
    }
    case "ics":
      return downloadIcs(ds.id);
    case "share":
      return shareJob(ds.id);
    case "resume":
      return openResume(ds.id);
    case "open-alerts":
      return openAlerts();
    case "dismiss-all":
      for (const a of computeAlerts()) if (a.kind !== "interview") await dismissAlert(a.j.id, a.kind);
      return toast("All caught up");
    case "open-search":
      setView("jobs");
      return setTimeout(() => $("#searchInput").focus(), 50);
    case "clear-filters":
      state.filter = { text: "", status: "All", priority: "All", mode: "All", starred: false };
      $("#searchInput").value = "";
      if (sheetStack.includes("generic")) closeSheet("generic");
      return renderJobs();
    case "edit-goal":
      return editGoal();
    case "import":
      return $("#csvImport").click();
    case "export":
      return exportCSV();
    case "logout":
      return backend.logout();
    case "set-name": {
      const name = prompt("Your name", state.user.displayName || "");
      if (name !== null) {
        store.set("jt_local_name", name.trim());
        state.user.displayName = name.trim();
        updateUserUI();
        renderSettings();
      }
      return;
    }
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
        toast(/iphone|ipad/i.test(navigator.userAgent) ? "In Safari: tap Share, then “Add to Home Screen”" : "Use your browser menu → “Install app” / “Add to Home screen”", {
          type: "info",
          ms: 5000,
        });
      return;
  }
});

function openEmailSheetSwap(id, key) {
  const j = jobById(id);
  const t = emailTemplates(j)[key];
  $("#em-subject").value = t.subject;
  $("#em-body").value = t.body;
  $$("[data-template]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.template === key));
}

$("#searchInput").addEventListener(
  "input",
  debounce((e) => {
    state.filter.text = e.target.value;
    renderJobs();
  }, 120),
);
$("#sortBtn").addEventListener("click", openSortSheet);
$("#jobForm").addEventListener("submit", submitForm);
F("company").addEventListener("input", debounce(checkDuplicate, 250));
F("position").addEventListener("input", debounce(checkDuplicate, 250));
F("link").addEventListener("change", () => {
  if (!F("platform").value) F("platform").value = sourceFromUrl(F("link").value);
});
F("location").addEventListener("change", () => F("location").value === "Remote" && (F("locationText").value = ""));
F("resume").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > MAX_RESUME_BYTES) {
    e.target.value = "";
    return toast("PDF is too large (max 700 KB)", { type: "error" });
  }
  state.formResume = { name: file.name, data: await toBase64(file) };
  setResumeLabel(file.name);
});
F("resumeClear").addEventListener("click", (e) => {
  e.preventDefault();
  state.formResume = null;
  F("resume").value = "";
  setResumeLabel("");
});
$("#csvImport").addEventListener("change", (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) importCSV(f);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && sheetStack.length) closeSheet(sheetStack[sheetStack.length - 1]);
  if (e.key === "/" && !e.target.closest("input,textarea") && state.user) {
    e.preventDefault();
    setView("jobs");
    $("#searchInput").focus();
  }
  if (e.key === "n" && !e.target.closest("input,textarea,select") && state.user && !sheetStack.length) openForm();
});
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.installPrompt = e;
});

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
    else {
      const user = await backend.signup(name, email, pass);
      onUser(user);
    }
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
function onUser(user) {
  $("#splash").classList.add("hidden");
  state.unsub?.();
  if (!user) {
    state.user = null;
    state.jobs = [];
    state.loaded = false;
    $("#appShell").classList.add("hidden");
    $("#loginScreen").classList.remove("hidden");
    return;
  }
  state.user = user;
  state.isAdmin = !!backend.adminEmail && user.email === backend.adminEmail;
  $("#loginScreen").classList.add("hidden");
  $("#appShell").classList.remove("hidden");
  updateUserUI();
  const startHash = location.hash.slice(1);
  setView(startHash === "new" ? "home" : startHash || "home", { push: startHash === "new" });
  if (startHash === "new") setTimeout(() => openForm(), 300);
  state.unsub = backend.subscribe(
    user,
    state.isAdmin,
    (jobs) => {
      state.jobs = jobs;
      state.loaded = true;
      renderAll();
      maybeNotify();
    },
    (err) => toast(`Sync error: ${err.message}`, { type: "error", ms: 6000 }),
  );
}

async function boot() {
  applyTheme();
  const cfg = window.CONFIG;
  try {
    backend = cfg?.firebase?.apiKey ? await createFirebaseBackend(cfg) : createLocalBackend();
  } catch (e) {
    console.error(e);
    toast("Couldn't reach Firebase — using on-device storage", { type: "error", ms: 5000 });
    backend = createLocalBackend();
  }
  backend.onAuth(onUser);
  // Refresh relative times / reminders every minute while open
  setInterval(() => state.user && renderAlertBadge(), 60000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && state.user && renderAll());

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
boot();
