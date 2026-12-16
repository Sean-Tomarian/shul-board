/* =====================================================================
   NORMALIZER — raw table → normalized week objects.
   This is the ONLY place that knows Sheet column names.
   ===================================================================== */
window.TT = window.TT || {};

TT.Values = (function () {
  const EMPTY = /^(|null|undefined|0|0?0:00(:00)?|#REF!|#N\/A|#VALUE!|#ERROR!|-)$/i;

  /** true for blank, 0, 0:00, 00:00, 0:00:00, sheet errors */
  function isEmpty(v) {
    if (v === null || v === undefined) return true;
    return EMPTY.test(String(v).trim());
  }

  /** "9:05" → "09:05", "18:42:00" → "18:42"; keeps suffixes like "¼". Non-times returned trimmed. */
  function cleanTime(v) {
    if (isEmpty(v)) return null;
    const s = String(v).trim();
    const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(.*)$/);
    if (!m) return s;
    return m[1].padStart(2, "0") + ":" + m[2] + (m[3] || "");
  }

  function cleanText(v) {
    return isEmpty(v) ? null : String(v).trim();
  }

  /** minutes since midnight for sorting; null if not a time */
  function toMinutes(t) {
    const m = String(t || "").match(/^(\d{1,2}):(\d{2})/);
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }

  return { isEmpty, cleanTime, cleanText, toMinutes };
})();

TT.Dates = (function () {
  const pad = n => String(n).padStart(2, "0");
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function fromIso(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
  function addDays(s, n) { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); }

  /** "30/8/26", "30/08/2026", "2026-08-30" → "2026-08-30" (or null) */
  function parse(v, order) {
    if (v == null) return null;
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return iso(new Date(+m[1], +m[2] - 1, +m[3]));
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (!m) return null;
    let [a, b, y] = [+m[1], +m[2], +m[3]];
    if (y < 100) y += 2000;
    const [day, month] = order === "MDY" ? [b, a] : [a, b];
    const d = new Date(y, month - 1, day);
    return d.getMonth() === month - 1 ? iso(d) : null;
  }

  /** the Shabbat on or after the given ISO date */
  function shabbatOnOrAfter(s) {
    const d = fromIso(s);
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
    return iso(d);
  }

  function display(s) { const d = fromIso(s); return d.getDate() + "." + (d.getMonth() + 1) + "." + d.getFullYear(); }

  return { iso, fromIso, addDays, parse, shabbatOnOrAfter, display, today: () => iso(new Date()) };
})();

TT.SheetNormalizer = (function () {
  const V = TT.Values, D = TT.Dates;

  /** loose header key: no spaces, unify gershayim/geresh/quotes, lowercase */
  function norm(h) {
    return String(h || "").toLowerCase()
      .replace(/[״“”"״]/g, '"')
      .replace(/[׳‘’'׳`]/g, "'")
      .replace(/\s+/g, "");
  }

  /** Find the header row (the one with the Date column) and index columns. */
  function indexColumns(rows, cfg) {
    const want = norm(cfg.columns.date);
    for (let r = 0; r < Math.min(rows.length, 10); r++) {
      const cells = rows[r].map(norm);
      // exact match, or "0:25:00 Date"-style merged gviz headers ending with the name
      const hit = cells.findIndex(c => c === want || (c.endsWith(want) && c.length - want.length <= 10));
      if (hit !== -1) {
        const find = name => {
          const n = norm(name);
          let i = cells.indexOf(n);
          if (i === -1) i = cells.findIndex(c => c.endsWith(n));
          return i;
        };
        return { headerRow: r, find };
      }
    }
    throw new Error("לא נמצאה שורת כותרות עם העמודה \"" + cfg.columns.date + "\" בלשונית " + cfg.sheetName);
  }

  /**
   * The Chanukah candle count in a Shabbat title comes from the Friday row, since that
   * Shabbat's candles are lit on Friday:
   *   Shabbat "פרשת וישב · חנוכה: ב׳ נרות" + Friday "חנוכה: א׳ נר"  →  "פרשת וישב · חנוכה: א׳ נר"
   * Only the "חנוכה…" part is replaced; other parts of either title are left as they are.
   */
  function withFridayChanukah(satTitle, friTitle) {
    if (!satTitle || !friTitle) return satTitle;
    const parts = t => t.split(/\s*·\s*/);
    const friPart = parts(friTitle).find(x => /^חנוכה/.test(x));
    if (!friPart) return satTitle;
    const sat = parts(satTitle);
    const i = sat.findIndex(x => /^חנוכה/.test(x));
    if (i === -1) return satTitle;
    sat[i] = friPart;
    return sat.join(" · ");
  }

  /**
   * Build a schedule from the raw table.
   * @returns {weekFor(date), shabbatot:[{date,title}], warnings:[], rowCount}
   */
  function create(rows, cfg, fields) {
    const { headerRow, find } = indexColumns(rows, cfg);
    const col = {
      date: find(cfg.columns.date),
      hebrewDate: find(cfg.columns.hebrewDate),
      dayName: find(cfg.columns.dayName),
      title: find(cfg.columns.title)
    };
    const warnings = [];
    const fieldCols = fields.map(f => {
      const i = find(f.column);
      if (i === -1) warnings.push("העמודה \"" + f.column + "\" לא נמצאה בגיליון");
      return i;
    });

    // date → row record (raw strings kept for debugging)
    const byDate = new Map();
    for (let r = headerRow + 1; r < rows.length; r++) {
      const cells = rows[r];
      const date = D.parse(cells[col.date], cfg.dateOrder);
      if (!date) continue;
      byDate.set(date, { date, sheetRow: r + 1, cells });
    }

    const get = (rec, i) => (rec && i >= 0 ? rec.cells[i] : undefined);

    // Shabbatot = rows whose date is a Saturday (cross-checked with the יום column)
    const shabbatot = [];
    byDate.forEach(rec => {
      const isSat = D.fromIso(rec.date).getDay() === 6;
      const dayName = String(get(rec, col.dayName) || "").trim();
      if (isSat && dayName && dayName !== "שבת") warnings.push(rec.date + ": התאריך הוא שבת אך בעמודת יום כתוב \"" + dayName + "\"");
      if (isSat) {
        const fri = byDate.get(D.addDays(rec.date, -1));
        shabbatot.push({ date: rec.date, title: withFridayChanukah(V.cleanText(get(rec, col.title)), V.cleanText(get(fri, col.title))) || "" });
      }
    });
    shabbatot.sort((a, b) => a.date.localeCompare(b.date));

    /** Normalized week for a Shabbat date (ISO). */
    function weekFor(shabbatDate) {
      const fridayDate = D.addDays(shabbatDate, -1);
      const sat = byDate.get(shabbatDate) || null;
      const fri = byDate.get(fridayDate) || null;
      const week = {
        date: shabbatDate,
        fridayDate,
        found: { friday: !!fri, shabbat: !!sat },
        sheetRows: { friday: fri ? fri.sheetRow : null, shabbat: sat ? sat.sheetRow : null },
        header: {
          parasha: withFridayChanukah(V.cleanText(get(sat, col.title)), V.cleanText(get(fri, col.title))) || V.cleanText(get(fri, col.title)) || "",
          hebrewDate: V.cleanText(get(sat, col.hebrewDate)) || "",
          fridayTitle: V.cleanText(get(fri, col.title)) || "",
          day: V.cleanText(get(sat, col.dayName)) || ""
        },
        friday: {}, shabbat: {}, motzaei: {}
      };
      const DAY_OFFSET = { friday: -1, shabbat: 0, nextThursday: 5 };
      fields.forEach((f, i) => {
        const rec = byDate.get(D.addDays(shabbatDate, DAY_OFFSET[f.day] || 0));
        week[f.group] = week[f.group] || {};
        const raw = get(rec, fieldCols[i]);
        week[f.group][f.key] = f.type === "text" ? V.cleanText(raw) : V.cleanTime(raw);
      });
      return week;
    }

    return { weekFor, shabbatot, warnings, rowCount: byDate.size, hasDate: d => byDate.has(d) };
  }

  return { create };
})();
