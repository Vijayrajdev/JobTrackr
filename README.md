# 🚀 JobTrackr

[![License: MIT](https://img.shields.io/badge/License-MIT-4f46e5.svg)](LICENSE)
![PWA](https://img.shields.io/badge/PWA-installable-0369a1)
![Mobile first](https://img.shields.io/badge/design-mobile--first-047857)

JobTrackr is a **mobile-first job application tracker** that you can install on your phone's home screen. Track every application, interview and follow-up in one place, see where your search is working, and never forget to follow up. There's no backend to run: it uses Firebase if you add your keys, or stores everything on your device if you don't.

Made with ❤️ by Vijay

<p align="center">
  <img src="docs/1-home.png" width="200" alt="Home screen" />
  <img src="docs/2-jobs.png" width="200" alt="Applications list" />
  <img src="docs/6-detail.png" width="200" alt="Application details" />
  <img src="docs/4-insights.png" width="200" alt="Insights" />
</p>

## ✨ What's new in v2

* **📱 Built for phones.** Bottom tab bar, a big ➕ button for adding jobs, bottom sheets you can swipe down to close, 44px touch targets, no zoom-on-focus on iOS, safe-area support for notched phones, and the Android back button closes sheets.
* **📲 Installable app (PWA).** Add it to your home screen and it opens full screen with its own icon. It works offline, shows a badge count on the app icon, and has shortcuts for *New application* and *Pipeline*.
* **🎨 Color themes.** Six accent palettes (Indigo, Grape, Ocean, Forest, Sunset and Rose) plus Auto, Light and Dark modes. Every palette passes WCAG AA contrast in both modes.
* **🗂 Pipeline board.** A Kanban view with one column per stage. Swipe between stages on mobile, or drag and drop cards on desktop.
* **📊 Insights.** Response, interview and offer rates, average time to a reply, applications per week against your goal, a pipeline funnel, and which sources actually get replies.
* **🎯 Weekly goal.** A progress ring on the home screen tracks applications sent this week.
* **🗓 Interviews.** Log your next interview, see upcoming interviews on the home screen, and add them to your calendar (`.ics` file with a 30-minute alert).
* **🔔 Smart reminders.** Get nudged when an application has gone quiet, when a scheduled reminder is due, or when an interview is today or tomorrow. You can also turn on phone notifications.
* **✉️ Email templates.** Follow-up, thank-you, status check and withdrawal emails, already filled in with the company, role and recruiter's name. Edit them, then copy or open them in your mail app.
* **🕓 Status timeline.** Every status change is timestamped and shown on the application's history.
* **⚡ Quicker updates.** Change status with one tap, undo a status change or a delete, star important jobs, and share a job with others.
* **🔍 Search and filters.** Search across company, role, notes and contacts. Filter with status chips (with counts), priority, work mode or starred, and choose from six sort orders.
* **🧠 Smart form.** Paste a job link and the source is filled in for you (LinkedIn, Naukri, Indeed, Workday…). Company and role names autocomplete, and you're warned about duplicates.
* **🛡 Safer by default.** Everything you type is HTML-escaped before display. Non-admin users only download their own applications, Firestore rules are included, resume size is limited to stay within Firestore's 1 MB document limit, and CSV import/export now handles commas, quotes and line breaks properly.

## 📋 Features

### 📊 Dashboard
* Greeting, weekly goal ring and KPI cards (Active, Interviews, Offers, Response rate). Tap a card to see those applications.
* *Needs attention* list with one-tap **Done** or **Dismiss**.
* Upcoming interviews and recent activity.

### 📝 Detailed tracking
* Company, role, status, priority, applied date, salary, work mode and city, source, job link.
* Recruiter name and email, referral, next interview, reminder date, and how many idle days before you're nudged.
* Notes and a PDF resume attachment.
* **10 pipeline stages:** Wishlist → Applied → Screening → Assessment → Interview → Negotiation → Offer, plus Rejected, Withdrawn and Ghosted.

### 🛠 Data
* **Import CSV:** works with JobTrackr exports or any sheet that has a `Company` column (columns are matched by name). Header-less files use the v1 column order.
* **Export CSV:** UTF-8 (opens correctly in Excel), with every field included.

### 🎨 Color themes

| Palette | Solid (buttons) | Contrast on white |
| --- | --- | --- |
| Indigo *(default)* | `#4f46e5` | 6.3 : 1 |
| Grape | `#7c3aed` | 5.7 : 1 |
| Ocean | `#0369a1` | 5.9 : 1 |
| Forest | `#047857` | 5.5 : 1 |
| Sunset | `#c2410c` | 5.2 : 1 |
| Rose | `#e11d48` | 4.7 : 1 |

Neutral surfaces and text are CSS variables that switch for dark mode. Each palette replaces the `--p-*` scale, and Tailwind's `primary-*` classes read from those variables, so every screen updates instantly when you switch themes. See [`app.css`](app.css).

<p align="center">
  <img src="docs/8-dark-ocean.png" width="220" alt="Dark mode with the Ocean palette" />
</p>

## 🛠️ Tech stack

* **Frontend:** HTML5, CSS3 (design tokens) and vanilla JavaScript (ES modules), with no build step.
* **Styling:** Tailwind CSS (Play CDN) wired to CSS-variable themes, plus Plus Jakarta Sans and Font Awesome 6.
* **Backend:** Firebase Auth (Email/Password and Google) and Cloud Firestore with an offline cache, or `localStorage` when no keys are set.
* **PWA:** Web App Manifest and a service worker ([`sw.js`](sw.js)) that caches the app for offline use.

## ⚙️ Setup

### Option 1: Try it instantly (local mode)
Serve the folder (see [How to run](#-how-to-run)). Without a `config.js`, JobTrackr runs in **Local mode**: no login, and data is saved on that device only. A *Local* badge appears in the top bar.

### Option 2: Sync across devices (Firebase)

1. **Create a Firebase project** in the [Firebase Console](https://console.firebase.google.com/).
2. **Authentication:** turn on the **Email/Password** and **Google** sign-in providers. Under *Settings → Authorized domains*, add `localhost`, `127.0.0.1` and your hosting domain.
3. **Firestore:** create a database, then paste the contents of [`firestore.rules`](firestore.rules) into *Firestore → Rules*. Replace `ADMIN_EMAIL` with your admin email address.
4. **Get your keys:** go to *Project settings → Your apps → Web (</>)* and copy the `firebaseConfig` object.
5. **Configure:** copy the example config and fill in your keys:

```bash
cp config.example.js config.js
```

```javascript
window.CONFIG = {
  firebase: {
    apiKey: "AIzaSy...",
    authDomain: "...",
    projectId: "...",
    storageBucket: "...",
    messagingSenderId: "...",
    appId: "..."
  },
  adminEmail: "your-admin-email@example.com", // this email gets Admin access
  appId: "job-trackr-ent-v1"
};
```

`config.js` is listed in `.gitignore`, so your keys are never committed.

## 🚀 How to run

Browsers block ES modules and service workers on `file://`, so serve the folder over HTTP.

**VS Code:** install the **Live Server** extension, then right-click `index.html` → **Open with Live Server**.

**Python:**
```bash
python3 -m http.server 8000
# open http://localhost:8000
```

### 📲 Install on your phone
1. Deploy to any HTTPS static host, such as Firebase Hosting, Vercel, Netlify or GitHub Pages. Add that domain to Firebase *Authorized domains*.
2. **Android (Chrome):** open the site and tap *Install app*, or go to *Settings → Install app* in JobTrackr.
3. **iPhone (Safari):** tap **Share → Add to Home Screen**. Phone notifications on iOS only work after the app is installed.

### ⌨️ Desktop shortcuts
| Key | Action |
| --- | --- |
| `n` | New application |
| `/` | Search |
| `Esc` | Close sheet |

## 📂 Project structure

```
JobTrackr/
├── index.html           # App shell: login, layout, sheets
├── app.js               # All logic: data layer, views, insights, reminders
├── app.css              # Design tokens, color palettes, components
├── sw.js                # Service worker (offline app shell)
├── manifest.webmanifest # PWA manifest
├── icons/               # App icons (SVG + PNG)
├── firestore.rules      # Owner-only Firestore security rules
├── config.example.js    # Firebase config template (copy to config.js)
└── docs/                # Screenshots
```

## 👤 Admin access

* **Standard user:** can create and view only their own applications.
* **Admin:** can see every user's applications, with the owner's email shown on each card. Log in with the email set in `CONFIG.adminEmail`, and use the same email in `firestore.rules`.

## 🔁 Upgrading from v1

Your existing Firestore data works as-is, with no migration needed. Older records simply have no status history until their next status change, and the new fields (interview date, recruiter name, starred) start out empty.

## 📄 License

This project is licensed under the **MIT License**. See [LICENSE](LICENSE) for details.

© 2026 Vijay Raj
