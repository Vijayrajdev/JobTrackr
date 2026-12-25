/* Pure helpers (no DOM): CSV parsing, column mapping, backfill from notes.
 * Kept separate so they can be unit-tested with plain Node. */

export function parseCSV(text) {
  const rows = [];
  let row = [],
    cell = "",
    q = false;
  text = String(text || "").replace(/^\ufeff/, "");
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

export const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Accepted header spellings → field. First match wins. */
export const COLUMN_ALIASES = {
  company: ["company", "company name", "organisation", "organization"],
  position: ["role", "position", "title", "job title", "designation"],
  status: ["status", "stage"],
  priority: ["priority"],
  date: ["date applied", "applied", "applied on", "date", "application date"],
  locationText: ["location", "city"],
  location: ["work type", "work mode", "mode", "remote/hybrid/on-site", "workplace"],
  salary: ["salary", "ctc", "compensation", "expected ctc"],
  jobLink: ["job link", "link", "url", "job url", "posting"],
  platform: ["source", "platform", "applied via"],
  recruiterName: ["recruiter name", "recruiter", "hr name", "contact name"],
  recruiterEmail: ["recruiter email", "hr email", "contact email", "email"],
  recruiterLinkedIn: ["recruiter linkedin", "linkedin", "recruiter linkedin url"],
  referral: ["referral", "referred by"],
  nextStep: ["next step", "next action"],
  nextStepDate: ["next step date", "next action date", "follow up date", "follow-up date"],
  interviewDate: ["interview", "interview date"],
  notes: ["notes", "comments", "remarks"],
  resumeName: ["resume file name", "resume", "resume name", "cv"],
};

/** Legacy v1 export order (no header row). */
const LEGACY_ORDER = ["company", "position", "status", "salary", "date", "platform", "jobLink", "notes"];

export function mapColumns(headerRow) {
  const head = headerRow.map((h) => h.trim().toLowerCase());
  const hasHeader = head.some((h) => COLUMN_ALIASES.company.includes(h));
  const map = {};
  if (!hasHeader) {
    LEGACY_ORDER.forEach((k, i) => (map[k] = i));
    return { hasHeader, map };
  }
  for (const [field, names] of Object.entries(COLUMN_ALIASES)) {
    const i = head.findIndex((h, idx) => names.includes(h) && !Object.values(map).includes(idx));
    if (i >= 0) map[field] = i;
  }
  return { hasHeader, map };
}

const CITIES = [
  "Bengaluru", "Bangalore", "Hyderabad", "Chennai", "Pune", "Mumbai", "Navi Mumbai", "Delhi", "New Delhi", "Gurugram", "Gurgaon",
  "Noida", "Kolkata", "Ahmedabad", "Kochi", "Cochin", "Coimbatore", "Trivandrum", "Thiruvananthapuram", "Jaipur", "Chandigarh",
  "Indore", "Mysuru", "Mysore", "Mangaluru", "Visakhapatnam", "Bhubaneswar", "Nagpur", "Madurai", "Vadodara",
  "Singapore", "Dubai", "London", "Berlin", "Amsterdam", "Dublin", "Toronto", "New York", "San Francisco", "Seattle", "Sydney",
];
const CITY_CANON = { Bangalore: "Bengaluru", Gurgaon: "Gurugram", Cochin: "Kochi", Mysore: "Mysuru", Trivandrum: "Thiruvananthapuram" };

/** Pull structured fields out of free-text notes. Only returns what it finds. */
export function extractFromNotes(notes) {
  const t = String(notes || "");
  const out = {};
  if (!t.trim()) return out;
  const email = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (email) out.recruiterEmail = email[0];
  const linkedinProfile = t.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[^\s)>,]+/i);
  if (linkedinProfile) out.recruiterLinkedIn = linkedinProfile[0];
  const jobUrl =
    t.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/jobs\/[^\s)>,]+/i) ||
    t.match(/https?:\/\/[^\s)>,]*(?:naukri|indeed|instahyre|wellfound|hirist|myworkdayjobs|greenhouse|lever|foundit|cutshort|iimjobs)[^\s)>,]*/i) ||
    t.match(/https?:\/\/[^\s)>,]*(?:careers|jobs)[^\s)>,]*/i);
  if (jobUrl) out.jobLink = jobUrl[0];
  // ₹24 LPA · 24 LPA · 24-28 LPA · Rs. 24,00,000 · ₹ 24L · 30 lakhs · CTC 24
  const sal =
    t.match(/(?:₹|rs\.?|inr)?\s*\d{1,3}(?:\.\d+)?\s*(?:-|–|to)\s*\d{1,3}(?:\.\d+)?\s*(?:lpa|lakhs?|l\b)/i) ||
    t.match(/(?:₹|rs\.?|inr)?\s*\d{1,3}(?:\.\d+)?\s*(?:lpa|lakhs?\s*(?:per annum|pa)?|l\b)/i) ||
    t.match(/(?:₹|rs\.?|inr)\s*\d{1,2},\d{2},\d{3}(?:,\d{3})?/i) ||
    t.match(/(?:ctc|salary|package)\s*(?:of|:|-)?\s*(?:₹|rs\.?|inr)?\s*\d{1,3}(?:\.\d+)?\s*(?:lpa|l|lakhs?)?/i);
  if (sal) out.salary = sal[0].replace(/^(ctc|salary|package)\s*(of|:|-)?\s*/i, "").replace(/\s+/g, " ").trim();
  const city = CITIES.find((c) => new RegExp(`\\b${c}\\b`, "i").test(t));
  if (city) out.locationText = CITY_CANON[city] || city;
  if (/\bremote\b/i.test(t)) out.location = "Remote";
  else if (/\bhybrid\b/i.test(t)) out.location = "Hybrid";
  else if (/\b(on-?site|in-?office|work from office|wfo)\b/i.test(t)) out.location = "On-site";
  return out;
}

/** Fill only empty fields of `job` from its notes. Returns the patch (may be empty). */
export function backfillPatch(job) {
  const found = extractFromNotes(job.notes);
  const patch = {};
  for (const [k, v] of Object.entries(found)) {
    if (k === "location") continue; // work mode has a default value; don't second-guess it
    if (!String(job[k] ?? "").trim()) patch[k] = v;
  }
  return patch;
}

export const MISSING_CHECKS = {
  resume: { label: "No resume", icon: "fa-file-circle-xmark", test: (j) => !j.resumeId && !j.resumeBase64 },
  link: { label: "No link", icon: "fa-link-slash", test: (j) => !String(j.jobLink || "").trim() },
  salary: { label: "No salary", icon: "fa-indian-rupee-sign", test: (j) => !String(j.salary || "").trim() },
  recruiter: {
    label: "No recruiter",
    icon: "fa-user-slash",
    test: (j) => !String(j.recruiterName || "").trim() && !String(j.recruiterEmail || "").trim() && !String(j.recruiterLinkedIn || "").trim(),
  },
};
export const missingOf = (j) => Object.keys(MISSING_CHECKS).filter((k) => MISSING_CHECKS[k].test(j));

export const dupKey = (company, position, date) =>
  [company, position, date].map((s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ")).join("|");
