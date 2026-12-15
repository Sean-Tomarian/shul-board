/* =====================================================================
   DATA PROVIDER — fetches the raw table (array of string rows).
   Knows about URLs and CSV, nothing about Shabbat or columns.
   ===================================================================== */
window.TT = window.TT || {};

TT.SheetProvider = (function () {
  const CACHE_KEY = "tt.sheetCache.v1";

  /** RFC-4180 CSV parser → string[][] */
  function parseCSV(text) {
    const rows = [];
    let row = [], field = "", i = 0, inQuotes = false;
    text = text.replace(/^﻿/, "");
    while (i < text.length) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQuotes = true; i++; continue; }
      if (c === ",") { row.push(field); field = ""; i++; continue; }
      if (c === "\r") { i++; continue; }
      if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
      field += c; i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function describeSource(cfg) {
    if (cfg.appsScriptUrl) {
      const sep = cfg.appsScriptUrl.includes("?") ? "&" : "?";
      return { kind: "appsScript", url: cfg.appsScriptUrl + sep + "sheet=" + encodeURIComponent(cfg.sheetName) };
    }
    if (cfg.csvUrl) return { kind: "csv", url: cfg.csvUrl };
    if (cfg.spreadsheetId) {
      // JSONP (a <script> tag) works both from a web server and from a double-clicked index.html
      const url = "https://docs.google.com/spreadsheets/d/" + encodeURIComponent(cfg.spreadsheetId) +
        "/gviz/tq?headers=" + (cfg.headerRows || 1) + "&sheet=" + encodeURIComponent(cfg.sheetName);
      return { kind: "gviz", url };
    }
    return null;
  }

  /** Google Visualization JSONP → string[][] (first row = column labels, then displayed values) */
  function fetchGvizJsonp(url) {
    const SHARE_HINT = "ודאו שהגיליון משותף לצפייה (כל מי שיש לו את הקישור) ושיש חיבור לאינטרנט.";
    return new Promise((resolve, reject) => {
      const cb = "ttGviz_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
      const script = document.createElement("script");
      const done = () => { delete window[cb]; script.remove(); clearTimeout(timer); };
      const timer = setTimeout(() => { done(); reject(new Error("הגיליון לא הגיב בזמן. " + SHARE_HINT)); }, 20000);
      window[cb] = resp => {
        done();
        if (!resp || resp.status === "error") {
          const e = resp && resp.errors && resp.errors[0];
          return reject(new Error("שגיאה מהגיליון: " + (e ? (e.detailed_message || e.message) : "")));
        }
        const t = resp.table;
        const cell = c => (c == null ? "" : c.f != null ? String(c.f) : c.v == null ? "" : String(c.v));
        resolve([t.cols.map(c => c.label || "")].concat(t.rows.map(r => r.c.map(cell))));
      };
      script.onerror = () => { done(); reject(new Error("לא ניתן לקרוא את הגיליון. " + SHARE_HINT)); };
      script.src = url + "&tqx=out:json;responseHandler:" + cb + "&_=" + Date.now();
      document.head.appendChild(script);
    });
  }

  async function fetchTable(source) {
    if (source.kind === "gviz") return fetchGvizJsonp(source.url);
    let res;
    try {
      res = await fetch(source.url, { cache: "no-store", redirect: "follow" });
    } catch (e) {
      throw new Error("לא ניתן להתחבר למקור הנתונים (רשת / CORS). אם הגיליון פרטי — יש לשתף אותו לצפייה, או להשתמש ב-Apps Script.");
    }
    if (!res.ok) {
      throw new Error("הגיליון החזיר שגיאה " + res.status +
        (res.status === 401 || res.status === 403 ? " — הגיליון אינו משותף לצפייה ציבורית." : ""));
    }
    const text = await res.text();
    if (source.kind === "appsScript") {
      const data = JSON.parse(text);
      if (!Array.isArray(data)) throw new Error(data && data.error ? data.error : "תשובת Apps Script לא תקינה");
      return data.map(r => r.map(v => (v == null ? "" : String(v))));
    }
    if (/^\s*<(!doctype|html)/i.test(text)) {
      throw new Error("התקבל דף HTML במקום CSV — כנראה נדרשת התחברות. יש לשתף את הגיליון לצפייה (\"כל מי שיש לו את הקישור\").");
    }
    return parseCSV(text);
  }

  function saveCache(payload, key) {
    try { localStorage.setItem(key || CACHE_KEY, JSON.stringify(payload)); } catch (e) { /* storage unavailable */ }
  }
  function readCache(key) {
    try { return JSON.parse(localStorage.getItem(key || CACHE_KEY) || "null"); } catch (e) { return null; }
  }

  /**
   * Load the table.
   * @param cfg          TT.SHEET_CONFIG
   * @param overrideUrl  optional CSV URL (e.g. ?csv= for testing)
   * @returns {rows, source:{kind,label}, fetchedAt, fromCache, error?}
   */
  async function load(cfg, overrideUrl) {
    // Computed luach (KosherJava + Yalkut Yosef) replaces ONLY the Everyday tab, unless a manual
    // CSV is given. The Overrides/Chag/שיעורים loaders reuse SHEET_CONFIG (inheriting useComputed)
    // but set their own sheetName, so they must still hit their real tab.
    if (cfg.useComputed && cfg.sheetName === "Everyday" && !overrideUrl && window.TT && TT.ComputedProvider) {
      return TT.ComputedProvider.load(cfg);
    }
    const source = overrideUrl ? { kind: "csv", url: overrideUrl } : describeSource(cfg);
    if (!source) throw new Error("לא הוגדר מקור נתונים ב-SHEET_CONFIG");
    try {
      const rows = await fetchTable(source);
      const payload = { rows, source: { kind: source.kind, label: labelFor(source, cfg) }, fetchedAt: new Date().toISOString() };
      if (cfg.cacheLastLoad && !overrideUrl) saveCache(payload, cfg.cacheKey);
      return Object.assign({ fromCache: false }, payload);
    } catch (err) {
      const cached = cfg.cacheLastLoad && !overrideUrl ? readCache(cfg.cacheKey) : null;
      if (cached) return Object.assign({ fromCache: true, error: err.message }, cached);
      throw err;
    }
  }

  function labelFor(source, cfg) {
    if (source.kind === "appsScript") return "Google Sheets (Apps Script) · " + cfg.sheetName;
    if (source.kind === "gviz") return "Google Sheets · " + cfg.sheetName;
    return "CSV · " + source.url.split("/").pop().split("?")[0];
  }

  /** Load a CSV file chosen by the user (File → Download → CSV of the Everyday tab). */
  function loadFile(file) {
    return file.text().then(text => ({
      rows: parseCSV(text),
      source: { kind: "file", label: "קובץ CSV · " + file.name },
      fetchedAt: new Date().toISOString(),
      fromCache: false
    }));
  }

  return { load, loadFile, parseCSV };
})();
