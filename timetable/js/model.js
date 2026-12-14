/* =====================================================================
   TIMETABLE MODEL
   normalized week  +  fixed services / sponsor slots  →  defaults
   defaults         +  overrides                       →  final model
   final model      +  LAYOUT                          →  render model
   ===================================================================== */
window.TT = window.TT || {};

TT.Model = (function () {
  const V = TT.Values;

  /** Shabbat Mevarchin: a Rosh Chodesh falls in the 6 days after this Shabbat
   *  (excluding the Shabbat before Rosh Hashana — 1 Tishrei is not blessed).
   *  Computed from the civil date via the Intl Hebrew calendar (no extra library). */
  function isShabbatMevarchin(shabbatIso) {
    try {
      const base = TT.Dates.fromIso(shabbatIso);
      const fmt = new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long" });
      for (let i = 1; i <= 7; i++) {
        const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
        const parts = fmt.formatToParts(d);
        const day = +(parts.find(p => p.type === "day") || {}).value;
        const month = (parts.find(p => p.type === "month") || {}).value || "";
        if (day === 1 || day === 30) return !/tishri/i.test(month);
      }
    } catch (e) {}
    return false;
  }

  /** ברכת הלבנה: is it said on this Motzaei Shabbat? Molad-based window, Edot HaMizrach /
   *  Sephardic custom — sayable from 7 days after the molad until 14d 18h 22m after it.
   *  Pure-JS (no extra library): anchored to one known molad and stepped by the exact
   *  synodic month (765433 chalakim); matches KosherZmanim to the minute. Motzaei time is
   *  read as Israel time (GMT+2). Mirrors the shul board's auto-detection. */
  function birkatHalevana(shabbatIso, motzaeiTime) {
    try {
      const base = TT.Dates.fromIso(shabbatIso);
      const Y = base.getFullYear(), M = base.getMonth(), D = base.getDate();
      const m = /^(\d{1,2}):(\d{2})/.exec(String(motzaeiTime || "").trim());
      const h = m ? +m[1] : 19, mi = m ? +m[2] : 0;
      const mz = Date.UTC(Y, M, D, h - 2, mi);                 // Israel (GMT+2) wall → UTC
      const SEED = Date.UTC(2026, 11, 9, 9, 11, 13, 333);      // molad Tevet 5787 (KosherZmanim)
      const MONTH = 765433 * (10 / 3) * 1000;                  // synodic month in ms (1 chelek = 10/3 s)
      const k = Math.round((mz - SEED) / MONTH);
      let molad = null;
      for (let i = k - 2; i <= k + 2; i++) { const t = SEED + i * MONTH; if (t <= mz && (molad === null || t > molad)) molad = t; }
      const earliest = molad + 7 * 24 * 3600 * 1000;           // 7 days after molad (Sephardic)
      const latest   = molad + (14 * 24 * 60 + 18 * 60 + 22) * 60 * 1000; // 14d 18h 22m after molad
      return mz >= earliest && mz <= latest;
    } catch (e) { return false; }
  }

  /**
   * Merge the Sheet week with fixed services and sponsor slots.
   * Returns { defaults, sources, labels, types, optional }
   *   sources[path]: "sheet" | "fixed" | "slot"
   *   types[path]:   "time" | "text"
   */
  function buildDefaults(week, shul, fields, external) {
    external = external || {};
    const defaults = {
      date: week.date,
      header: { parasha: week.header.parasha, hebrewDate: week.header.hebrewDate },
      friday: Object.assign({}, week.friday),
      shabbat: Object.assign({}, week.shabbat),
      motzaei: Object.assign({}, week.motzaei),
      weekday: Object.assign({}, week.weekday),
      sponsors: Object.assign({}, week.sponsors),
      toranim: {},
      flags: {},
      announcement: { text: null, font: null, color: null },
      shiurim: {}
    };
    const sources = {}, labels = {}, types = {}, optional = {};
    const add = (path, source, label, type) => { sources[path] = source; labels[path] = label; types[path] = type; };

    add("header.parasha", "sheet", "פרשה / חג", "text");
    add("header.hebrewDate", "sheet", "תאריך עברי", "text");
    fields.forEach(f => add(f.group + "." + f.key, "sheet", f.label, f.type === "text" ? "text" : "time"));

    (shul.fixedServices || []).forEach(s => {
      defaults[s.section] = defaults[s.section] || {};
      const isText = s.text != null;
      defaults[s.section][s.key] = isText ? V.cleanText(s.text) : V.cleanTime(s.time);
      const p = s.section + "." + s.key;
      add(p, "fixed", s.editorLabel || s.label, isText ? "text" : "time");   // poster shows s.label
      if (s.optional) optional[p] = true;
    });

    (shul.sponsors || []).forEach(s => {
      defaults.sponsors[s.key] = null;               // empty slot until a name is typed
      add("sponsors." + s.key, "slot", s.label, "text");
    });

    if (shul.announcement) {
      add("announcement.text", "slot", shul.announcement.label || "הודעה", "longtext");
    }
    // font/color of the free-text boxes, edited next to each box
    styledBases(shul).forEach(base => {
      const sp = stylePaths(base);
      add(sp.font, "style", "גופן", "style");
      add(sp.color, "style", "צבע", "style");
    });

    (shul.flags || []).forEach(f => {
      defaults.flags[f.key] = null;                  // off unless ticked for this week
      add("flags." + f.key, "flag", f.label, "flag");
    });

    // shiurim from the Sheet's שיעורים tab (page 2): each one's time, switchable per week.
    // If "זמן במילים" names an Everyday column (e.g. "שיעור שבת"), the time is that week's value of it.
    (external.shiurim || []).forEach(s => {
      const p = "shiurim." + s.key;
      const link = linkedField(s.time, fields);
      if (link) s.linked = link.group + "." + link.key;
      const linkedValue = link ? (defaults[link.group] || {})[link.key] : null;
      defaults.shiurim[s.key] = link ? (linkedValue || null) : (s.time || s.dayLabel || s.name);   // no time → show the day text instead
      add(p, "sheet", s.name + " · " + s.dayLabel + (link ? " (מ„" + link.column + "”)" : ""), "text");
      optional[p] = true;
    });

    const tc = external.toranimConfig;
    if (tc && tc.enabled) {
      const names = (external.toranim || []).filter(Boolean);
      defaults.toranim.names = names.length ? names.join(tc.joiner || ", ") : null;
      add("toranim.names", "web", tc.fieldLabel || "תורנים", "text");
    }

    return { defaults, sources, labels, types, optional };
  }

  /** "שיעור שבת" → the SHEET_FIELDS entry with that column/label (normalised: no spaces / quote variants) */
  function linkedField(text, fields) {
    if (!text || V.toMinutes(text) != null) return null;
    const n = t => String(t || "").replace(/[\s"״'׳]/g, "");
    return (fields || []).find(f => n(f.column) === n(text) || n(f.label) === n(text)) || null;
  }

  function valueAt(model, path) {
    const [g, k] = path.split(".");
    return model[g] ? model[g][k] : null;
  }

  function formatTime(t, shul) {
    if (!t) return t;
    return shul.stripLeadingZero ? String(t).replace(/^0(\d:)/, "$1") : t;
  }

  /* ---------- font/color of free-text boxes ---------- */
  /** the text boxes that get font/color controls */
  function styledBases(shul) {
    const out = [];
    if (shul.announcement) out.push("announcement.text");
    (shul.sponsors || []).forEach(s => { if (s.styled) out.push("sponsors." + s.key); });
    return out;
  }
  /** where the chosen font/color keys are stored ("announcement.font", "sponsors.kiddushFont", …) */
  function stylePaths(base) {
    const [g, k] = base.split(".");
    return k === "text" ? { font: g + ".font", color: g + ".color" } : { font: g + "." + k + "Font", color: g + "." + k + "Color" };
  }
  function styleDefaults(base, shul) {
    if (base === "announcement.text") return shul.announcement || {};
    const sp = (shul.sponsors || []).find(s => "sponsors." + s.key === base);
    return (sp && sp.styled) || {};
  }
  /** chosen (or default) keys for a box */
  function styleKeys(final, base, shul) {
    const d = styleDefaults(base, shul), sp = stylePaths(base);
    return { font: valueAt(final, sp.font) || d.defaultFont, color: valueAt(final, sp.color) || d.defaultColor };
  }
  /** font-family / color values for a box (only listed choices are ever used) */
  function resolveStyle(final, base, shul) {
    const ts = shul.textStyles || {}, k = styleKeys(final, base, shul);
    const f = (ts.fonts || []).find(o => o.key === k.font), c = (ts.colors || []).find(o => o.key === k.color);
    return { family: f ? f.family : "", color: c ? c.value : "" };
  }

  /** Turn the final model into sections/rows for the renderer. Empty rows are dropped. */
  function buildRenderModel(final, layout, shul, toranimConfig) {
    const referenced = new Set();
    layout.sections.forEach(sec => sec.rows.forEach(r => {
      referenced.add(r.value);
      if (r.also) referenced.add(r.also.value);
      if (r.note) referenced.add(r.note.value);
    }));

    const sections = layout.sections.map(sec => {
      const rows = sec.rows.map(r => {
        const row = { label: r.label, time: valueAt(final, r.value), path: r.value, suffix: r.suffix };
        if (r.extra) {
          const t = valueAt(final, r.extra.value);
          if (!V.isEmpty(t)) row.extra = { label: r.extra.label, time: formatTime(t, shul) };
        }
        if (r.also) {
          const t = valueAt(final, r.also.value);
          if (!V.isEmpty(t)) {
            if (V.isEmpty(row.time)) { row.time = t; row.label = r.also.fallbackLabel || r.also.label; }
            else row.also = { label: r.also.label, time: formatTime(t, shul) };
          }
        }
        if (r.note) {
          const t = valueAt(final, r.note.value);
          if (!V.isEmpty(t)) {
            row.note = (r.note.prefix ? r.note.prefix + " " : "") + formatTime(t, shul);
            row.noteAbove = !!r.note.above;
            row.notePrefix = r.note.prefix || "";
            row.noteValue = formatTime(t, shul);
          }
        }
        return row;
      });
      (shul.fixedServices || []).filter(s => (s.layoutSection || s.section) === sec.id && !referenced.has(s.section + "." + s.key)).forEach(s => {
        const p = s.section + "." + s.key;
        rows.push({ label: s.label, time: valueAt(final, p), path: p });
      });
      let visible = rows.filter(r => !V.isEmpty(r.time));
      if (sec.sortByTime) {
        visible = visible
          .map((r, i) => ({ r, i, m: V.toMinutes(r.time) }))
          .map(x => Object.assign(x, { m: x.m == null ? Infinity : x.m }))   // rows without a time go last
          .sort((a, b) => (a.m - b.m) || (a.i - b.i))
          .map(x => x.r);
      }
      visible.forEach(r => {
        const m = String(r.time).trim().match(/^(\d{1,2}:\d{2})\s*(.*)$/);
        const rest = m ? m[2].trim() : String(r.time).trim();
        r.time = m ? formatTime(V.cleanTime(m[1]), shul) : null;
        if (rest) (r.inlines = r.inlines || []).push(rest);
        if (r.suffix && r.time) (r.inlines = r.inlines || []).push(r.suffix);
      });
      return { id: sec.id, type: sec.type, side: sec.side, title: sec.title, position: sec.position, rows: visible };
    });

    // per-week flags that change a row's text (e.g. ברכת הלבנה)
    (shul.flags || []).forEach(f => {
      let on = !V.isEmpty(valueAt(final, "flags." + f.key));
      // ברכת הלבנה is auto-detected from the molad; a truthy sheet flag can still force it on
      // (a literal "FALSE"/empty must NOT — so check for a true value, not just non-empty).
      if (f.key === "birkatHalevana") {
        const manual = String(valueAt(final, "flags." + f.key) || "").trim();
        on = /^(true|כן|yes|1|v|✓)$/i.test(manual) || birkatHalevana(final.date, valueAt(final, "motzaei.motzaeiShabbat"));
      }
      if (!on) return;
      const sec = sections.find(s => s.id === f.section);
      const row = sec && sec.rows.find(r => r.path === f.row);
      if (row) row.label = f.labelWhenOn;
    });

    // extra lines (sponsors, toranim) go under the row they belong to,
    // or at the end of that row's section if the row is hidden this week
    function attach(attachTo, text, path, inline) {
      for (const sec of sections) {
        const row = sec.rows.find(r => r.path === attachTo);
        if (row) {
          if (inline) (row.inlines = row.inlines || []).push(text);
          else (row.lines = row.lines || []).push(text);
          return;
        }
      }
      const group = attachTo.split(".")[0];
      const sec = sections.find(s => s.id === group && s.type === "list") || sections.find(s => s.type === "list");
      if (sec) sec.rows.push({ label: "", time: null, lines: [text], path });
    }
    (shul.sponsors || []).forEach(sp => {
      const name = valueAt(final, "sponsors." + sp.key);
      if (V.isEmpty(name)) return;
      const text = sp.template.replace("{name}", name);
      attach(sp.attachTo, sp.styled ? { text, style: resolveStyle(final, "sponsors." + sp.key, shul) } : text, "sponsors." + sp.key);
    });
    if (toranimConfig && toranimConfig.enabled) {
      const names = valueAt(final, "toranim.names");
      if (!V.isEmpty(names)) attach(toranimConfig.attachTo, toranimConfig.template.replace("{names}", names), "toranim.names", !!toranimConfig.inline);
    }

    return {
      shulName: shul.shulName,
      plaqueLines: shul.plaqueLines,
      logo: shul.logo,
      title: final.header.parasha || "",
      mevarchin: isShabbatMevarchin(final.date),
      hebrewDate: shul.showDates ? (final.header.hebrewDate || "") : "",
      civilDate: shul.showDates ? TT.Dates.display(final.date) : "",
      sections,
      announcement: V.isEmpty(valueAt(final, "announcement.text")) ? "" : String(valueAt(final, "announcement.text")).trim(),
      announcementStyle: resolveStyle(final, "announcement.text", shul),
      footer: shul.footer
    };
  }

  /**
   * Where a shiur given in words ("לאחר ערבית", "בין מנחה לערבית", …) belongs in its day:
   * just after the time of the prayer it names, that week. Unknown words → end of the day.
   */
  function relativeMinutes(text, group, final) {
    if (!text) return null;
    const t = String(text);
    const at = path => { const m = V.toMinutes(valueAt(final, path)); return m == null ? null : m + 0.5; };
    const rules = {
      friday:  [[/שיר השירים/, "friday.shirHashirim"], [/מנחה|ערבית|קבלת שבת/, "friday.candleLighting"], [/שחרית/, "weekday.shacharitFriday"]],
      shabbat: [[/סעודה/, "shabbat.seudahShlishit"], [/מנחה/, "shabbat.mincha"], [/קידוש/, "shabbat.kiddush"],
                [/שחרית|תפילה/, "shabbat.shacharit"], [/ערבית|מוצ/, "motzaei.motzaeiShabbat"]],
      week:    [[/מנחה|ערבית/, "weekday.minchaMaariv"], [/שחרית/, "weekday.shacharitWeekday"]]
    };
    for (const [re, path] of rules[group] || []) if (re.test(t)) return at(path);
    return null;
  }

  /** Page 2: the Shabbat shiurim section(s) from LAYOUT_SHIURIM + the weekday shiurim from the Sheet */
  function buildShiurimRenderModel(final, layout, shul, list, cfg) {
    // order of page 2: Friday → Shabbat → Sunday … Thursday (the list arrives sorted by day, then time)
    const of = g => (list || []).filter(s => s.group === g);
    const friday = {
      id: "shiurimFriday", type: "list", title: cfg.fridayTitle || "יום ו׳", sortByTime: true,
      rows: of("friday").map(s => ({ label: s.name, value: "shiurim." + s.key }))
    };
    // the Sheet's Shabbat shiurim join the first LAYOUT_SHIURIM section (Shabbat, sorted by time).
    // A built-in row whose value a tab row now links to (e.g. "שיעור שבת") is dropped, so it isn't shown twice.
    const linked = new Set((list || []).map(s => s.linked).filter(Boolean));
    const shabbat = layout.sections.map((sec, i) => Object.assign({}, sec, {
      rows: sec.rows.filter(r => !linked.has(r.value))
        .concat(i > 0 ? [] : of("shabbat").map(s => ({ label: s.name, value: "shiurim." + s.key })))
    }));
    const week = {
      id: "shiurimWeek", type: "list", title: cfg.weekTitle || "במהלך השבוע",
      rows: of("week").map(s => ({ label: s.name, value: "shiurim." + s.key, suffix: "(" + s.dayLabel + ")" }))
    };
    const page2Shul = Object.assign({}, shul, { sponsors: [], flags: [], announcement: null });
    const rm = buildRenderModel(final, { sections: [friday].concat(shabbat, [week]) }, page2Shul, null);
    // Each shiur's "שעה" is either a time ("19:30", optionally with a note) or words such as
    // "לאחר ערבית". Words are shown in the time column and sorted right after the prayer they name.
    const byKey = {};
    (list || []).forEach(s => { byKey["shiurim." + s.key] = s; });
    const sortKey = new Map();
    rm.sections.forEach(sec => {
      const isWeek = sec.id === "shiurimWeek";
      sec.rows.forEach((r, i) => {
        const s = byKey[r.path];
        const raw = String(valueAt(final, r.path) == null ? "" : valueAt(final, r.path)).trim();
        const m = raw.match(/^(\d{1,2}:\d{2})\s*(.*)$/);
        let minutes, inlines = [];
        if (s) {
          if (m) { r.time = formatTime(V.cleanTime(m[1]), shul); if (m[2]) inlines.push(m[2]); r.timeText = null; }
          else { r.time = null; r.timeText = raw && raw !== s.dayLabel ? raw : null; }  // the day label alone = "no time given"
          r.inlines = inlines.length ? inlines : undefined;
          minutes = m ? V.toMinutes(m[1]) : relativeMinutes(r.timeText, s.group, final);
        } else {
          minutes = V.toMinutes(r.time);
        }
        sortKey.set(r, { day: s ? s.order : (sec.id === "shiurimFriday" ? 1 : 2), min: minutes == null ? Infinity : minutes, i });
      });
      sec.rows.sort((a, b) => { const x = sortKey.get(a), y = sortKey.get(b); return (x.day - y.day) || (x.min - y.min) || (x.i - y.i); });
      // weekday section: a small sub-heading ("יום א׳") above each day's shiurim instead of "(יום א׳)" on every row
      if (isWeek) {
        const out = [];
        let last = null;
        sec.rows.forEach(r => {
          const s = byKey[r.path], d = s ? s.dayLabel : "";
          if (d && d !== last) { out.push({ subhead: d }); last = d; }
          out.push(r);
        });
        sec.rows = out;
      }
    });
    rm.title = cfg.pageTitle || "לוח שיעורים";
    rm.hebrewDate = final.header.parasha || "";            // date line: "פרשת … · 7.11.2026"
    rm.announcement = "";
    rm.disclaimer = cfg.disclaimer || "";
    rm.wordsStyle = cfg.wordsStyle || "line";
    rm.footer = Object.assign({}, rm.footer, { line: cfg.footerLine || "" });
    rm.page = 2;
    return rm;
  }

  return { buildDefaults, buildRenderModel, buildShiurimRenderModel, valueAt, styledBases, stylePaths, styleKeys };
})();
