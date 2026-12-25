<div align="center">

<img src="icons/icon.svg" width="72" alt="JobTrackr logo" />

# JobTrackr

**A mobile-first job application tracker. Install it on your phone, or let an AI assistant use it for you.**

[![License: MIT](https://img.shields.io/badge/license-MIT-013B9B.svg)](LICENSE)
![PWA](https://img.shields.io/badge/PWA-installable-3C7FE5)
![No build step](https://img.shields.io/badge/build-none-2D493B)
![Firebase](https://img.shields.io/badge/backend-Firebase%20%7C%20on--device-F38C2B)

[Live demo](https://jobtrackr26.netlify.app) · [Features](#features) · [Getting started](#getting-started) · [AI agents](#using-jobtrackr-with-ai-agents) · [Data model](#data-model)

<img src="docs/1-home.png" width="200" alt="Home" />&nbsp;
<img src="docs/2-jobs.png" width="200" alt="Applications" />&nbsp;
<img src="docs/6-detail.png" width="200" alt="Application detail" />&nbsp;
<img src="docs/pdf-preview.png" width="200" alt="Resume preview" />

</div>

---

## Overview

JobTrackr keeps your whole job search in one place: every application, its status history, recruiter contacts, interviews, follow-ups and the resume you sent. It runs as a static site with no build step. It syncs through Firebase when you add your keys and falls back to on-device storage when you don't. It installs to your home screen as a Progressive Web App (PWA) and works offline.

It is designed for phones first, scales up to a desktop layout with a sidebar, and is structured so that AI agents such as Meta's Muse can operate it reliably.

## Features

### Tracking
- **Ten pipeline stages:** Wishlist, Applied, Screening, Assessment, Interview, Negotiation, Offer, Rejected, Withdrawn and Ghosted. Every status change is timestamped.
- **Detailed records:** company, role, priority, applied date, salary, work type and city, source, job link, recruiter name, email and LinkedIn, referral, next step with due date, interview date and time, and notes.
- **Quick updates:** change status with one tap, add dated notes, star, duplicate, and undo a status change or delete.
- **Smart form:** the source is detected from a pasted job link (LinkedIn, Naukri, Indeed, Workday, Greenhouse…), company and role autocomplete, and you're warned about duplicates.

### Resumes
- **Resume library:** upload PDFs once and attach them to any number of applications.
- **Default resume:** attached to every new application automatically. One action attaches it to all existing applications, with three scopes: *All*, *Only missing resume* or *Only active*. Applications that already have it are skipped, and tailored resumes are kept unless you choose to overwrite them.
- **In-app preview:** PDFs render inside the app with PDF.js, including on Android, with zoom, open-in-new-tab and download.

### Data quality
- **Missing-field badges:** each application shows *No resume*, *No link*, *No salary* or *No recruiter* where they apply, with matching filters and a dashboard card that takes you straight to them.
- **Fill from notes:** recruiter emails, LinkedIn profiles, job URLs, salaries (`₹24 LPA`, `28-32 LPA`, `Rs. 24,00,000`) and city names found in notes fill the matching empty fields. This happens on save, on import, and as a one-off action across all applications. Values you've already entered are never overwritten.

### Bulk operations
- **Selection mode:** use the *Select* button or long-press a card. You can select all, or only applications missing a resume.
- **Bulk actions:** attach a resume, set status, set priority, set work type, or export the selection.
- **Safety:** every bulk change asks for confirmation with the exact count, can download a JSON backup first, shows progress with success and failure counts, can be undone, and is recorded in an activity log (date, action, count, file name).

### Import and export
- **CSV import with preview:** each row is marked ready, duplicate (same company, role and date) or error before anything is written. Columns are matched by header name, dates may be `YYYY-MM-DD` or `DD/MM/YYYY`, and a *Resume file name* column links rows to resumes already in your library.
- **CSV export:** UTF-8, opens correctly in Excel, and can include every application or only the selected ones.
- **JSON backup:** a full download of your applications.

### Productivity
- **Home dashboard:** weekly goal progress, key numbers, a *Needs attention* list (idle applications, due next steps, reminders, interviews) and upcoming interviews.
- **Pipeline board:** swipe between stages on mobile, or drag cards between columns on desktop.
- **Insights:** response, interview and offer rates, average time to a reply, applications per week against your goal, a funnel, and reply rate by source.
- **Interviews:** add an interview to your calendar as an `.ics` file with a 30-minute alert.
- **Email templates:** follow-up, thank-you, status check and withdrawal, prefilled with the recruiter's name, the role and the applied date.
- **Phone notifications** and a badge count on the app icon for due follow-ups.

### Themes
Ten signature themes, each a base, surface and accent combination, plus six classic accent colors and Auto, Light or Dark mode. Every theme was generated by script and checked against WCAG AA contrast (4.5:1) for body text, secondary text, links and buttons in both light and dark mode.

| Theme | Base | Surface | Accent |
| --- | --- | --- | --- |
| Southpaw *(default)* | `#013B9B` | `#EAF1FF` | `#FF2E86` |
| Southpaw Powder | `#013B9B` | `#EAF1FF` | `#B0E0E6` |
| Lastlap | `#01183B` | `#3C7FE5` | `#ED1F7E` |
| Orrin Cool | `#0B1D5C` | `#2F5BFF` | `#FFC214` |
| Firstline | `#484547` | `#FEFFFA` | `#7FD4E6` |
| Second Serve | `#0A1F44` | `#FEFFFA` | `#DAFF00` |
| Bluebird | `#2D493B` | `#F3EADB` | `#FF7E50` |
| Small Creatures | `#1B274A` | `#E7D7BA` | `#F38C2B` |
| Velvet Room | `#2C2830` | `#6B587C` | `#F3BF4C` |
| Loft | `#3A1512` | `#F5E4C8` | `#19D3E6` |

<div align="center">
<img src="docs/theme-lastlap-dark.png" width="200" alt="Lastlap, dark" />&nbsp;
<img src="docs/theme-bluebird-light.png" width="200" alt="Bluebird, light" />&nbsp;
<img src="docs/theme-orrin-dark.png" width="200" alt="Orrin Cool, dark" />&nbsp;
<img src="docs/theme-picker.png" width="200" alt="Theme picker" />
</div>

## Getting started

### Run locally
JobTrackr is plain HTML, CSS and ES modules. Serve the folder over HTTP; browsers block modules and service workers on `file://`.

```bash
git clone https://github.com/Vijayrajdev/JobTrackr.git
cd JobTrackr
python3 -m http.server 8000
# open http://localhost:8000
```

Without a `config.js` the app runs in **local mode**: there's no sign-in, data is stored in the browser on that device, and a *Local* badge appears in the header.

### Connect Firebase (sync across devices)

1. Create a project in the [Firebase console](https://console.firebase.google.com/).
2. **Authentication:** enable the *Email/Password* and *Google* providers, and add your hosting domain under *Settings → Authorized domains*.
3. **Firestore:** create a database, then publish the rules from [`firestore.rules`](firestore.rules), replacing `ADMIN_EMAIL` with your admin address.
4. **Configuration:** copy the template and fill in the keys from *Project settings → Your apps → Web*:

   ```bash
   cp config.example.js config.js
   ```

   ```js
   window.CONFIG = {
     firebase: { apiKey: "…", authDomain: "…", projectId: "…", storageBucket: "…", messagingSenderId: "…", appId: "…" },
     adminEmail: "you@example.com", // can view every user's applications
     appId: "job-trackr-ent-v1",
   };
   ```

   `config.js` is git-ignored. Firebase web keys identify your project; access is enforced by the security rules.

> **Important:** Firestore projects created in *Test mode* stop accepting all requests after 30 days, and the app then reports "Missing or insufficient permissions". Publish the rules above to fix it.

### Deploy
Any static host works: Netlify, Vercel, Firebase Hosting or GitHub Pages. Upload `config.js` alongside the other files and add the domain to Firebase *Authorized domains*.

### Install on a phone
- **Android (Chrome):** open the site and choose *Install app*, or use *Settings → Install app* in JobTrackr. Once installed, JobTrackr appears in the Android share sheet, so you can share a job from LinkedIn and get a prefilled form.
- **iPhone (Safari):** tap *Share → Add to Home Screen*. iOS only allows notifications for installed web apps.

## Using JobTrackr with AI agents

JobTrackr is built so that browser-based agents such as Meta's **Muse** can use it on your behalf:

- Every icon-only button has an accessible name. Status choices are real radio groups, selected cards are real checkboxes, and every form field has a label.
- Confirmations are in-page dialogs rather than native browser pop-ups, and there's no action you can only do with a swipe or a drag.
- Links that open the app at a specific screen or prefilled form let an agent add or find applications without filling fields one by one.
- [`llms.txt`](llms.txt) describes the app, its URLs and its etiquette in a format agents read.

| Intent | URL |
| --- | --- |
| Add an application | `#new?company=Acme&role=Data%20Engineer&link=…&salary=24%20LPA&city=Bengaluru&worktype=Hybrid&status=Applied` |
| Search and filter | `#jobs?q=google&status=Interview&missing=resume` |
| One user's applications (admin) | `#jobs?owner=<email>` or `#jobs?owner=me` |
| Open one application | `#job/<id>` |
| Go to a screen | `#home`, `#jobs`, `#board`, `#insights`, `#settings` |

Supported `#new` parameters: `company`, `role`, `link`, `status`, `priority`, `salary`, `city`, `worktype`, `source`, `recruiter`, `email`, `linkedin`, `referral`, `next`, `due`, `interview`, `notes`.

## CSV format

Headers are matched case-insensitively; common synonyms are accepted (for example *Title* for Role, *CTC* for Salary).

| Column | Notes |
| --- | --- |
| Company, Role | Required |
| Status | One of the ten stages; anything else becomes *Applied*, with a warning |
| Priority | High, Medium or Low |
| Date applied | `YYYY-MM-DD` or `DD/MM/YYYY` |
| Location | City |
| Work type | Remote, Hybrid or On-site |
| Salary, Job link, Source | Free text |
| Recruiter name, Recruiter email, Recruiter LinkedIn, Referral | Contact details |
| Next step, Next step date | Shown on cards and in reminders |
| Notes | Also used to fill missing fields |
| Resume file name | Attaches a resume from your library with the same file name |

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `n` | New application |
| `/` | Search |
| `s` | Toggle selection mode (Applications) |
| `g` then `h` / `j` / `p` / `i` / `s` | Go to Home, Jobs, Pipeline, Insights or Settings |
| `u` | Filter by user (admin) |
| `?` | Shortcuts and agent links |
| `Esc` | Close the open panel |

## Architecture

```
JobTrackr/
├── index.html            App shell: sign-in, layout, panels (sheets)
├── app.js                UI, routing, Firebase/local data layer, bulk engine
├── parse.js              Pure helpers: CSV parsing, column mapping, fill-from-notes
├── pdfviewer.js          PDF.js preview (loaded on first use)
├── app.css               Design tokens, generated theme palettes, components
├── sw.js                 Service worker: offline app shell
├── manifest.webmanifest  PWA manifest, shortcuts, share target
├── llms.txt              Guide for AI agents
├── firestore.rules       Security rules (owner-only access)
├── config.example.js     Firebase config template
└── icons/, docs/         App icons and screenshots
```

**Stack:** HTML, CSS custom properties, and vanilla JavaScript ES modules; Tailwind CSS (Play CDN) reading the theme's CSS variables; Firebase Auth and Cloud Firestore with an offline cache; PDF.js; Font Awesome; Plus Jakarta Sans.

### Data model

All data lives under `job_applications/{appId}/`:

| Collection | Contents | Notes |
| --- | --- | --- |
| `posts/{id}` | One application | `ownerId` scopes access; `resumeId` points to the library |
| `resumes/{id}` | Resume metadata (`name`, `size`) | Small, listed on load |
| `resumeData/{id}` | The PDF as a data URL | Fetched only when previewed or downloaded |
| `users/{uid}` | Settings: `defaultResumeId`, activity log | Readable only by that user |

Resumes are stored once and referenced by ID, so attaching a resume to hundreds of applications costs one small field per application instead of a copy of the PDF in every record.

## Admin view

The account set in `CONFIG.adminEmail` can see every user's applications. To make that manageable, a **Filter by user** control limits the whole app (Home, Applications, Pipeline, Insights and Export) to one person:

- It's in the header on desktop and in its own row under the header on mobile; on desktop you can also press `u`.
- Each user is listed with their total, active, interviewing and offer counts and when they were last active. With more than six users, a search box appears.
- From any application, *Show only this user* filters to its owner in one tap.
- Deep link: `#jobs?owner=<email>` or `#jobs?owner=me`.
- The choice is remembered on that device. Bulk actions only ever change the admin's own applications.

## Security and privacy

- Firestore rules restrict every document to its owner. Only the configured admin email can read other users' applications.
- Each signed-in user downloads only their own applications.
- Everything you enter is HTML-escaped before display.
- Resumes are limited to 700 KB to stay within Firestore's 1 MiB document limit.
- In local mode nothing leaves the device.

## Upgrading from v1

Existing data works without migration. Resumes saved inside older applications are still previewable and downloadable. Attaching a library resume replaces the old inline copy, which also makes the app load faster.

## License

Released under the [MIT License](LICENSE). © 2026 Vijay Raj.
