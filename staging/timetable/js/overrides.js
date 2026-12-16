/* =====================================================================
   OVERRIDE MANAGER — manual per-week changes, stored in localStorage.
   Never writes to the Google Sheet.

   Storage key "tt.overrides.v1":
   {
     "2026-09-19": { "shabbat.mincha": "18:20", "header.parasha": "…" },
     "2026-09-26": { … }
   }
   An override of "" means "hide this value for this week".
   ===================================================================== */
window.TT = window.TT || {};

TT.Overrides = (function () {
  const KEY = "tt.overrides.v1";
  let memory = {};            // fallback when localStorage is unavailable

  function readAll() {
    try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return memory; }
  }
  function writeAll(all) {
    memory = all;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* keep in memory */ }
  }

  function forWeek(date) { return Object.assign({}, readAll()[date] || {}); }

  function set(date, path, value) {
    const all = readAll();
    all[date] = all[date] || {};
    all[date][path] = value;
    writeAll(all);
  }

  function clear(date, path) {
    const all = readAll();
    if (!all[date]) return;
    delete all[date][path];
    if (!Object.keys(all[date]).length) delete all[date];
    writeAll(all);
  }

  function clearWeek(date) { const all = readAll(); delete all[date]; writeAll(all); }
  function clearEverything() { writeAll({}); }
  function weeksWithOverrides() { return Object.keys(readAll()).sort(); }

  /**
   * Apply overrides to a defaults model (does not mutate it).
   * Returns { model, meta } where meta[path] = { source, defaultValue, overridden }.
   */
  function apply(defaults, overrides, defaultSources) {
    const model = JSON.parse(JSON.stringify(defaults));
    const meta = {};
    Object.keys(defaultSources).forEach(path => {
      const [g, k] = path.split(".");
      const def = defaults[g] ? defaults[g][k] : null;
      const has = Object.prototype.hasOwnProperty.call(overrides, path);
      if (has) { model[g] = model[g] || {}; model[g][k] = overrides[path] === "" ? null : overrides[path]; }
      meta[path] = { source: defaultSources[path], defaultValue: def == null ? null : def, overridden: has };
    });
    return { model, meta };
  }

  return { forWeek, set, clear, clearWeek, clearEverything, weeksWithOverrides, apply };
})();
