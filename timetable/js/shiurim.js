/* =====================================================================
   SHIURIM — turns the Sheet's "שיעורים" tab into a list:
   [{ key, name, time, day, dayLabel, group, order }]
   group: "friday" | "shabbat" | "week".  Order of the week: Friday, Shabbat,
   then Sunday … Thursday; within a day by time (no time → last).
   ===================================================================== */
window.TT = window.TT || {};

TT.Shiurim = (function () {
  // the shiurim week starts on Friday morning: ו, שבת, א … ה
  const DAYS = { "ו": 1, "א": 4, "ב": 5, "ג": 6, "ד": 7, "ה": 8 };
  const clean = s => String(s == null ? "" : s).trim();

  /** "א" / "א׳" / "א'" → { label: "יום א׳", order: 1 }; other text kept as written */
  function day(raw) {
    const t = clean(raw);
    const k = t.replace(/[׳'"״]/g, "").replace(/^יום\s*/, "").trim();
    if (k === "ש" || k === "ז" || k === "שבת") return { label: "שבת", order: 2, group: "shabbat" };   // ז = the 7th day
    if (k === "ו") return { label: "יום ו׳", order: 1, group: "friday" };
    if (DAYS[k]) return { label: "יום " + k + "׳", order: DAYS[k], group: "week" };
    if (/כל יום/.test(t)) return { label: t, order: 3, group: "week" };   // daily: first in the weekday section
    return { label: t, order: 9, group: "week" };
  }

  /** small stable id from the shiur's name + day (so per-week changes survive reordering the Sheet) */
  function keyFor(name, dayText) {
    let h = 0;
    for (const ch of name + "|" + dayText) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return "s" + h.toString(36);
  }

  function parse(rows, cfg) {
    const starts = (cell, name) => clean(cell).startsWith(name);
    const headerRow = rows.findIndex(r => r.some(c => starts(c, cfg.columns.name)));
    if (headerRow === -1) throw new Error("לא נמצאה שורת כותרות בלשונית " + cfg.sheetName);
    const head = rows[headerRow];
    const col = name => head.findIndex(c => starts(c, name));
    const ci = { name: col(cfg.columns.name), time: col(cfg.columns.time), day: col(cfg.columns.day), disabled: col(cfg.columns.disabled),
                 words: cfg.columns.timeWords ? col(cfg.columns.timeWords) : -1 };
    // no "זמן במילים" header yet → use the column right after "Disabled?" if its header is empty
    if (ci.words === -1 && cfg.columns.timeWords && ci.disabled >= 0 && !clean(head[ci.disabled + 1])) ci.words = ci.disabled + 1;
    const list = [];
    rows.slice(headerRow + 1).forEach(r => {
      const name = clean(r[ci.name]);
      if (!name) return;
      if (ci.disabled >= 0 && /^(true|1|כן|v|x)$/i.test(clean(r[ci.disabled]))) return;
      const d = day(r[ci.day]);
      let time = ci.time >= 0 ? TT.Values.cleanTime(r[ci.time]) : null;
      if (!time && ci.words >= 0 && clean(r[ci.words])) time = clean(r[ci.words]);   // "לאחר ערבית"
      list.push({ key: keyFor(name, clean(r[ci.day])), name, time, day: clean(r[ci.day]), dayLabel: d.label, group: d.group, order: d.order });
    });
    const mins = t => { const m = TT.Values.toMinutes(t); return m == null ? Infinity : m; };
    list.sort((a, b) => (a.order - b.order) || (mins(a.time) - mins(b.time)));
    return list;
  }

  return { parse, day };
})();
