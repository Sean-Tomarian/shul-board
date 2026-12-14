/* =====================================================================
   TORANIM PROVIDER — reads the Kiddush duty roster (תורנים) from the
   synagogue website and returns  Map("2026-10-10" → ["דן א׳", "אורן ס׳"]).
   Knows nothing about the poster; the model attaches the names.
   ===================================================================== */
window.TT = window.TT || {};

TT.ToranimProvider = (function () {
  const CACHE_KEY = "tt.toranimCache.v1";
  const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

  /** "10 באוקטובר 2026" → "2026-10-10" */
  function parseHebrewDate(text) {
    const m = String(text || "").trim().match(/^(\d{1,2})\s+ב?([֐-׿]+)\s+(\d{4})$/);
    if (!m) return null;
    const month = MONTHS.indexOf(m[2]);
    if (month === -1) return null;
    return TT.Dates.iso(new Date(+m[3], month, +m[1]));
  }

  /** Parse the roster page: every .toranim-row has a .date and the names in .toranim-names */
  function parse(htmlText) {
    const doc = new DOMParser().parseFromString(htmlText, "text/html");
    const map = new Map();
    doc.querySelectorAll(".toranim-row").forEach(row => {
      const date = parseHebrewDate((row.querySelector(".date") || {}).textContent);
      if (!date) return;
      const names = [...row.querySelectorAll(".toranim-names span:not(.empty-state)")]
        .map(s => s.textContent.trim()).filter(Boolean);
      map.set(date, names);
    });
    return map;
  }

  async function load(cfg) {
    if (!cfg || !cfg.enabled || !cfg.url) return { map: new Map(), status: "off" };
    try {
      const res = await fetch(cfg.url, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const map = parse(await res.text());
      if (!map.size) throw new Error("לא נמצאה רשימת תורנים בעמוד");
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: new Date().toISOString(), rows: [...map] })); } catch (e) { /* storage unavailable */ }
      return { map, status: "ok" };
    } catch (err) {
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (e) { /* ignore */ }
      if (cached) return { map: new Map(cached.rows), status: "cached", error: err.message };
      return { map: new Map(), status: "error", error: err.message };
    }
  }

  return { load, parse, parseHebrewDate };
})();
