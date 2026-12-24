/* =====================================================================
   APP — wires provider → normalizer → model → overrides → renderer,
   and runs the editor UI. No schedule values live here.
   ===================================================================== */
(function () {
  const { SHEET_CONFIG, SHEET_FIELDS, SHUL_CONFIG, LAYOUT, TORANIM_CONFIG, SHIURIM_CONFIG, OVERRIDES_CONFIG, CHAG_CONFIG, LAYOUT_SHIURIM, Shiurim, SheetProvider, SheetNormalizer,
          ToranimProvider, Overrides, Model, Renderer, Dates, Values } = TT;

  // match the TV board's normKey: ignore spaces, ״ ׳ ' " . and the ″ ′ marks
  const normLabel = s => String(s == null ? "" : s).replace(/[\s"'׳״.″′]/g, "");

  const GROUPS = [
    { id: "header",  title: "כותרת" },
    { id: "friday",  title: "ערב שבת" },
    { id: "shabbat", title: "שבת" },
    { id: "announcement", title: "הודעה מיוחדת" },
    { id: "flags", title: "סימונים לשבת זו" },
    { id: "shiurim", title: "שיעורים במהלך השבוע — דף 2 (מלשונית שיעורים)" },
    { id: "toranim", title: "תורני קידוש (מאתר בית הכנסת)" },
    { id: "sponsors", title: "הקדשות (ריק = לא מוצג)" },
    { id: "motzaei", title: "מוצאי שבת" },
    { id: "weekday", title: "ימות החול (סוף העלון)" }
  ];
  const SOURCE_TEXT = { sheet: "גיליון", fixed: "קבוע", slot: "אופציונלי", web: "אתר", flag: "", override: "שינוי ידני" };
  const FORMAT_KEY = "tt.format";
  const PAGE_KEY = "tt.page";
  const TIME_RE = /^\d{1,2}:\d{2}$/;

  const $ = sel => document.querySelector(sel);
  const params = new URLSearchParams(location.search);

  const state = {
    load: null,          // provider result
    schedule: null,      // normalizer result
    date: null,          // selected Shabbat (ISO)
    mode: params.get("mode") === "display" ? "display" : "edit",
    current: null,       // { defaults, sources, labels, types, optional, meta, week }
    format: pickFormat(),// "a4" | "whatsapp"
    topImage: null,      // { src (data URL), width, height, cropHeight } once loaded
    toranim: { map: new Map(), status: "loading" },
    shiurim: { list: [], status: "loading" },
    overrides: { map: null, status: "loading" },   // Overrides tab (coming Shabbat only)
    chag: { map: null, status: "loading" },         // Chag tab (next Yom Tov / special day)
    page: pickPage(),    // 1 = Shabbat timetable, 2 = shiurim
    event: pickEvent(),  // "none" | "fast" | "chag" — a standalone fast/chag poster
    events: { fast: null, chag: null },   // detected upcoming events
    eventRm: null        // last event render model (for export filename)
  };

  const usedPaths = new Set();
  LAYOUT.sections.forEach(s => s.rows.forEach(r => usedPaths.add(r.value)));
  (SHUL_CONFIG.fixedServices || []).forEach(s => usedPaths.add(s.section + "." + s.key));
  (SHUL_CONFIG.sponsors || []).forEach(s => usedPaths.add("sponsors." + s.key));
  (SHUL_CONFIG.flags || []).forEach(f => usedPaths.add("flags." + f.key));
  if (LAYOUT_SHIURIM) LAYOUT_SHIURIM.sections.forEach(s => s.rows.forEach(r => usedPaths.add(r.value)));
  if (TORANIM_CONFIG && TORANIM_CONFIG.enabled) usedPaths.add("toranim.names");
  usedPaths.add("header.parasha"); usedPaths.add("header.hebrewDate");

  function pickFormat() {
    const fromUrl = new URLSearchParams(location.search).get("fmt");
    let saved = null;
    try { saved = localStorage.getItem("tt.format"); } catch (e) { /* storage unavailable */ }
    return (fromUrl || saved) === "whatsapp" ? "whatsapp" : "a4";
  }
  function pickPage() {
    const fromUrl = new URLSearchParams(location.search).get("page");
    let saved = null;
    try { saved = localStorage.getItem("tt.page"); } catch (e) { /* storage unavailable */ }
    return (fromUrl || saved) === "2" ? 2 : 1;
  }
  function pickEvent() {
    const v = (new URLSearchParams(location.search).get("event") || "").toLowerCase();
    return (v === "fast" || v === "chag") ? v : "none";
  }
  /** detection "today" — real today, or ?sim=YYYY-MM-DD for testing */
  function eventToday() {
    const s = params.get("sim");
    if (s) { const d = new Date(s + "T00:00:00"); if (!isNaN(d)) return d; }
    return new Date();
  }
  const isReadOnly = path => state.current.sources[path] === "sheet" && state.current.types[path] === "text" && !usedPaths.has(path);

  /* ---------------- data loading ---------------- */
  async function loadData(fromFile) {
    setSource("loading");
    try {
      state.load = fromFile ? await SheetProvider.loadFile(fromFile) : await SheetProvider.load(SHEET_CONFIG, params.get("csv"));
      state.schedule = SheetNormalizer.create(state.load.rows, SHEET_CONFIG, SHEET_FIELDS);
      setSource(state.load.fromCache ? "cached" : "ok");
      buildWeekSelect();
      selectDate(pickInitialDate());
    } catch (err) {
      console.error(err);
      setSource("error", err.message);
      if (!state.schedule) $("#stageMessage").hidden = false;
    }
  }

  function pickInitialDate() {
    const wanted = params.get("date");
    const list = state.schedule.shabbatot.map(s => s.date);
    if (wanted && list.includes(Dates.shabbatOnOrAfter(wanted))) return Dates.shabbatOnOrAfter(wanted);
    return nearestShabbat(Dates.shabbatOnOrAfter(Dates.today()));
  }

  function nearestShabbat(target) {
    const list = state.schedule.shabbatot.map(s => s.date);
    if (!list.length) return target;
    return list.find(d => d >= target) || list[list.length - 1];
  }

  /* ---------------- Overrides tab (shared with the TV board) ---------------- */
  async function loadOverridesTab() {
    const el = $("#overridesStatus");
    if (!OVERRIDES_CONFIG || !OVERRIDES_CONFIG.enabled) { state.overrides = { map: null, status: "off" }; if (el) el.hidden = true; return; }
    if (el) el.textContent = "לשונית Overrides: טוען…";
    try {
      const res = await SheetProvider.load(Object.assign({}, SHEET_CONFIG,
        { sheetName: OVERRIDES_CONFIG.sheetName, headerRows: 1, cacheKey: OVERRIDES_CONFIG.cacheKey, csvUrl: OVERRIDES_CONFIG.csvUrl || "" }));
      const m = new Map(), mc = new Map();
      res.rows.slice(1).forEach(r => { const label = (r[0] || "").trim(); if (!label) return;
        m.set(normLabel(label), r[1] !== undefined ? r[1] : "");
        mc.set(normLabel(label), r[2] !== undefined ? r[2] : ""); });   // column C = gabbai's manual override
      state.overrides = { map: m.size ? m : null, mapC: m.size ? mc : null, status: res.fromCache ? "cached" : "ok" };
      // Calculation offsets (minutes before the named base) → shared with ComputedProvider via TT.OFFSETS.
      const offOf = (label, def) => { const raw = mc.get(normLabel(label)); const n = parseInt(String(raw == null ? "" : raw).replace(/[^\d-]/g, ""), 10); return isFinite(n) ? n : def; };   // offset = gabbai's column-C minutes; blank → default
      TT.OFFSETS = {
        minchaWeekday: offOf("מנחה יום חול — דקות לפני השקיעה", 15),
        candle:        offOf("הדלקת נרות — דקות לפני השקיעה", 20),
        shir:          offOf("שיר השירים — דקות לפני הדלקת נרות", 15),
        seuda:         offOf("סעודה שלישית — דקות לפני צאת שבת", 50),
        minchaShabbat: offOf("מנחה יום שבת — דקות לפני סעודה שלישית", 25),
        shiur:         offOf("שיעור שבת — דקות לפני מנחה יום שבת", 60),
      };
      // If the computed luach already built with default offsets (overrides lost the boot race), rebuild now.
      if (state.schedule) { loadData(); }
      if (el) el.textContent = (res.fromCache ? "לשונית Overrides: עותק שמור" : "לשונית Overrides: מקור אחיד עם לוח הטלוויזיה") + " · " + m.size + " שורות";
    } catch (err) {
      console.error(err);
      state.overrides = { map: null, status: "error" };
      if (el) el.textContent = "לשונית Overrides: לא ניתן לטעון";
    }
    if (state.event !== "none") renderPoster();        // event poster reads the Overrides map directly
    else if (state.current) { renderPoster(); renderFields(); }
  }

  /** the coming Shabbat — the one the Overrides tab is maintained for */
  function comingShabbat() { return nearestShabbat(Dates.shabbatOnOrAfter(Dates.today())); }

  /** match a sheet font/color cell (key or Hebrew label) to its style key, or null */
  function styleKeyFromValue(stylePath, raw) {
    const v = String(raw == null ? "" : raw).trim();
    if (!v) return null;
    const list = /Color$|\.color$/.test(stylePath) ? (SHUL_CONFIG.textStyles || {}).colors : (SHUL_CONFIG.textStyles || {}).fonts;
    const hit = (list || []).find(o => o.key === v || o.label === v);
    return hit ? hit.key : null;
  }

  /** {path: value} from the Overrides tab — applied ONLY to the coming Shabbat */
  function sheetOverridesFor(date) {
    const cfg = OVERRIDES_CONFIG;
    if (!cfg || !cfg.enabled || !state.overrides.map || date !== comingShabbat()) return {};
    // Astronomical Shabbat times are engine-computed defaults (same logic as the TV board). For these
    // the Overrides tab applies ONLY the gabbai's manual column-C value — never the formula column-B,
    // which duplicates the retired Everyday luach. Fixed/manual rows still read column B.
    const engine = new Set(["שיר השירים","הדלקת נרות","שיעור שבת","מנחה יום שבת","סעודה שלישית","מוצאי שבת","ר\"ת","מנחה וערבית א׳–ה׳"].map(normLabel));
    const getB = label => state.overrides.map.get(normLabel(label));
    const getC = label => state.overrides.mapC ? state.overrides.mapC.get(normLabel(label)) : "";
    const out = {};
    Object.keys(cfg.map || {}).forEach(label => {
      const raw = engine.has(normLabel(label)) ? getC(label) : getB(label);
      const v = Values.cleanTime(raw);                      // strips seconds; text passes through; null for empty/0/errors
      if (v != null && v !== "") out[cfg.map[label]] = v;   // empty cell → keep the engine/default value
    });
    Object.keys(cfg.flags || {}).forEach(label => {
      if (/^(true|כן|yes|1|v|✓)$/i.test(String(getB(label) || "").trim())) out[cfg.flags[label]] = "1";
    });
    Object.keys(cfg.styles || {}).forEach(label => {
      const key = styleKeyFromValue(cfg.styles[label], getB(label));
      if (key) out[cfg.styles[label]] = key;               // empty / unknown → keep the default style
    });
    return out;
  }

  /* ---------------- Chag tab (shared with the TV board) ---------------- */
  async function loadChagTab() {
    if (!CHAG_CONFIG || !CHAG_CONFIG.enabled) { state.chag = { map: null, status: "off" }; return; }
    try {
      const res = await SheetProvider.load(Object.assign({}, SHEET_CONFIG,
        { sheetName: CHAG_CONFIG.sheetName, headerRows: 1, cacheKey: CHAG_CONFIG.cacheKey }));
      const m = new Map();
      res.rows.forEach(r => { const label = (r[0] || "").trim(); if (label) m.set(normLabel(label), r[1] !== undefined ? r[1] : ""); });
      state.chag = { map: m.size ? m : null, status: res.fromCache ? "cached" : "ok" };
    } catch (err) { console.error(err); state.chag = { map: null, status: "error" }; }
    if (state.current) renderPoster();
  }

  /** "חג הקרוב" line for the shown Shabbat, or "" — pulled from the Chag tab */
  function chagNoteFor(shabbatDate) {
    const cfg = CHAG_CONFIG, m = state.chag.map;
    if (!cfg || !cfg.enabled || !m) return "";
    const name = String(m.get(normLabel("שם החג")) || "").trim();
    const rawDate = String(m.get(normLabel("לאיזו חג")) || "").trim();
    if (!name || !rawDate) return "";
    const chagIso = Dates.parse(rawDate, "DMY") || Dates.parse(rawDate);
    if (!chagIso) return "";
    const days = Math.round((Dates.fromIso(chagIso) - Dates.fromIso(shabbatDate)) / 86400000);
    if (days < -1 || days > (cfg.withinDays || 14)) return "";    // only when the chag is near this sheet
    const hebDate = String(m.get(normLabel("תאריך עברי")) || "").trim();
    const parts = (cfg.rows || []).map(([label, short]) => {
      const v = Values.cleanTime(m.get(normLabel(label)));
      return (v != null && v !== "") ? short + " " + v : null;
    }).filter(Boolean);
    if (!parts.length) return "";
    return name + (hebDate ? " (" + hebDate + ")" : "") + " — " + parts.join(" · ");
  }

  /* ---------------- pipeline ---------------- */
  function compute() {
    const week = state.schedule.weekFor(state.date);
    const { defaults, sources, labels, types, optional } = Model.buildDefaults(week, SHUL_CONFIG, SHEET_FIELDS,
      { toranimConfig: TORANIM_CONFIG, toranim: state.toranim.map.get(state.date), shiurim: state.shiurim.list });
    // Sheet-only: the Overrides tab is the single source of per-week changes. Legacy per-week edits
    // saved in browser localStorage are ignored (the in-app editor is gone — edit the sheet instead).
    const sheetOv = sheetOverridesFor(state.date);
    const combined = sheetOv;
    const { model, meta } = Overrides.apply(defaults, combined, sources);
    state.current = { week, defaults, sources, labels, types, optional, meta, final: model, sheetPaths: Object.keys(sheetOv) };
  }

  /** render model of page 1 (Shabbat timetable) or page 2 (shiurim) */
  function pageModel(page) {
    const rm = page === 2 && SHIURIM_CONFIG && SHIURIM_CONFIG.enabled
      ? Model.buildShiurimRenderModel(state.current.final, LAYOUT_SHIURIM, SHUL_CONFIG, state.shiurim.list, SHIURIM_CONFIG)
      : Model.buildRenderModel(state.current.final, LAYOUT, SHUL_CONFIG, TORANIM_CONFIG);
    rm.topImage = state.topImage;
    if (page !== 2) rm.chagNote = chagNoteFor(state.date);
    return rm;
  }

  function renderPoster() {
    if (state.event !== "none") { renderEventPoster(); return; }
    compute();
    const renderModel = pageModel(state.page);
    Renderer.render($("#posterHost"), renderModel, state.format);
    $("#stageMessage").hidden = true;
    fitPoster();
    const parasha = state.current.final.header.parasha || state.date;
    document.title = (state.page === 2 ? "לוח שיעורים · " : "לוח זמנים · ") + parasha;
  }

  /* ---------------- event poster (standalone fast / chag) ---------------- */
  function detectEvents() {
    if (!TT.EventPoster || !window.KosherZmanim || !window.YZmanim) return;
    try { state.events = TT.EventPoster.detect(eventToday()); } catch (e) { console.error(e); state.events = { fast: null, chag: null }; }
    updateEventButtons();
  }
  function renderEventPoster() {
    const ev = state.events[state.event];
    const host = $("#posterHost"), msg = $("#stageMessage");
    if (!ev) {
      host.innerHTML = "";
      msg.textContent = state.event === "fast" ? "אין צום קרוב ב-30 הימים הקרובים." : "אין חג קרוב ב-30 הימים הקרובים.";
      msg.hidden = false;
      state.eventRm = null;
      document.title = "לוח אירוע";
      return;
    }
    const rm = TT.EventPoster.renderModel(ev, SHUL_CONFIG, state.overrides.map, state.topImage);
    state.eventRm = rm;
    Renderer.render(host, rm, activeFormat());
    msg.hidden = true;
    fitPoster();
    document.title = "לוח אירוע · " + rm.eventName;
  }
  function updateEventButtons() {
    const f = $('[data-event="fast"]'), c = $('[data-event="chag"]');
    if (f) f.disabled = !state.events.fast;
    if (c) c.disabled = !state.events.chag;
    document.querySelectorAll("[data-event]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.event === state.event)));
  }
  function setEvent(ev) {
    state.event = (ev === "fast" || ev === "chag") ? ev : "none";
    updateEventButtons();
    document.body.classList.toggle("mode-event", state.event !== "none");
    syncUrl();
    renderPoster();
  }

  function selectDate(date) {
    state.date = nearestShabbat(Dates.shabbatOnOrAfter(date));
    syncUrl();
    renderPoster();
    renderWeekInfo();
    renderFields();
    $("#weekSelect").value = state.date;
    $("#weekDate").value = state.date;
  }

  /* ---------------- UI: source ---------------- */
  function setSource(status, message) {
    const el = $("#sourceStatus");
    if (!el) { if (status === "error" && !state.schedule) { const sm = $("#stageMessage"); if (sm) sm.hidden = false; } return; }
    el.dataset.status = status;
    const L = state.load;
    const text = {
      loading: "טוען נתונים…",
      ok: L && (L.source.label + " · " + (state.schedule ? state.schedule.rowCount : 0) + " שורות"),
      cached: L && ("עותק שמור · " + L.source.label),
      error: "הטעינה נכשלה"
    }[status];
    $("#sourceLabel").textContent = text || "";
    $("#sourceTime").textContent = L && status !== "loading"
      ? "נטען " + new Date(L.fetchedAt).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" }) : "";
    const err = $("#sourceError");
    const msg = status === "cached" ? "לא ניתן לטעון כעת (" + L.error + "). מוצג העותק האחרון שנטען." : message;
    err.hidden = !msg;
    err.querySelector(".msg").textContent = msg || "";
    const warnings = state.schedule ? state.schedule.warnings : [];
    $("#sourceWarnings").hidden = !warnings.length;
    $("#sourceWarnings").textContent = warnings.join(" · ");
  }

  /* ---------------- toranim (website) ---------------- */
  async function loadToranim() {
    const el = $("#toranimStatus");
    if (!TORANIM_CONFIG || !TORANIM_CONFIG.enabled) { if (el) el.hidden = true; return; }
    if (el) el.textContent = "תורנים: טוען מהאתר…";
    state.toranim = await ToranimProvider.load(TORANIM_CONFIG);
    if (el) el.textContent = {
      ok: "תורנים: נטען מאתר בית הכנסת · " + state.toranim.map.size + " שבתות",
      cached: "תורנים: עותק שמור (האתר לא זמין כעת)",
      error: "תורנים: לא ניתן לטעון מהאתר — אפשר להקליד ידנית",
      off: ""
    }[state.toranim.status] || "";
    if (state.current) { renderPoster(); renderFields(); }
  }

  /* ---------------- shiurim (Sheet tab, page 2) ---------------- */
  async function loadShiurim() {
    const el = $("#shiurimStatus");
    if (!SHIURIM_CONFIG || !SHIURIM_CONFIG.enabled) { if (el) el.hidden = true; return; }
    if (el) el.textContent = "שיעורים: טוען מהגיליון…";
    try {
      const res = await SheetProvider.load(Object.assign({}, SHEET_CONFIG,
        { sheetName: SHIURIM_CONFIG.sheetName, headerRows: 1, cacheKey: "tt.shiurimCache.v1" }));
      const list = Shiurim.parse(res.rows, SHIURIM_CONFIG);
      list.forEach(s => usedPaths.add("shiurim." + s.key));
      state.shiurim = { list, status: res.fromCache ? "cached" : "ok" };
      if (el) el.textContent = (res.fromCache ? "שיעורים: עותק שמור · " : "שיעורים: לשונית „" + SHIURIM_CONFIG.sheetName + "” · ") + list.length + " שיעורים";
    } catch (err) {
      console.error(err);
      state.shiurim = { list: [], status: "error" };
      if (el) el.textContent = "שיעורים: לא ניתן לטעון את לשונית „" + SHIURIM_CONFIG.sheetName + "”";
    }
    if (state.current) { renderPoster(); renderFields(); }
  }

  /* ---------------- UI: week ---------------- */
  function buildWeekSelect() {
    const sel = $("#weekSelect");
    sel.innerHTML = state.schedule.shabbatot.map(s =>
      `<option value="${s.date}">${Dates.display(s.date)} — ${escapeHtml(s.title || "שבת")}</option>`
    ).join("");
  }

  function step(dir) {
    const list = state.schedule.shabbatot.map(s => s.date);
    const i = list.indexOf(state.date);
    const next = list[Math.min(list.length - 1, Math.max(0, i + dir))];
    if (next) selectDate(next);
  }

  function renderWeekInfo() {
    if (!state.current) return;   // event mode skips the week pipeline
    const w = state.current.week;
    const part = (name, date, found, row) => found
      ? `<span class="ok">${name} ${Dates.display(date)} <small>(שורה ${row})</small></span>`
      : `<span class="missing">${name} ${Dates.display(date)} — לא נמצא בגיליון</span>`;
    $("#weekInfo").innerHTML =
      part("שישי", w.fridayDate, w.found.friday, w.sheetRows.friday) + part("שבת", w.date, w.found.shabbat, w.sheetRows.shabbat) +
      (w.header.fridayTitle ? `<span class="note">ביום שישי: ${escapeHtml(w.header.fridayTitle)}</span>` : "");
  }

  /* ---------------- UI: fields ---------------- */
  function renderFields() {
    const host = $("#fields");
    if (!host) return;   // editor removed — the Overrides tab is the control surface now
    const { sources, labels } = state.current;
    const paths = Object.keys(sources);
    host.innerHTML = GROUPS.map(g => {
      const items = paths.filter(p => p.startsWith(g.id + ".") && state.current.types[p] !== "style");
      if (!items.length) return "";
      return `<fieldset class="group"><legend>${g.title}</legend>${items.map(fieldHtml).join("")}</fieldset>`;
    }).join("");
    paths.forEach(updateFieldState);
    const count = Object.keys(Overrides.forWeek(state.date)).length;
    $("#resetWeek").disabled = !count;
    $("#overrideCount").textContent = count ? count + " שינויים ידניים בשבת זו" : "אין שינויים ידניים בשבת זו";

    function fieldHtml(p) {
      const { types, optional } = state.current;
      if (isReadOnly(p)) {
        const v = Model.valueAt(state.current.final, p);
        return v ? `<div class="field is-readonly" data-path="${p}"><label>${escapeHtml(labels[p])}</label>
          <div class="readonly-text">${escapeHtml(v)}</div></div>` : "";
      }
      if (types[p] === "flag") {
        return `<div class="field is-flag" data-path="${p}">
          <label class="switch flag-switch"><input type="checkbox" class="flag-toggle" id="f-${p}"><span>${escapeHtml(labels[p])}</span></label>
          <div class="meta"><span class="badge"></span><span class="hint"></span></div>
        </div>`;
      }
      if (types[p] === "longtext") {
        return `<div class="field is-wide" data-path="${p}">
          <label for="f-${p}">${escapeHtml(labels[p])}</label>
          <div class="control">
            <textarea id="f-${p}" rows="3" dir="rtl" placeholder="למשל: ביום ראשון בשעה 20:00 שיעור מיוחד לזכר…"></textarea>
            <button type="button" class="reset" title="מחיקת ההודעה">↺</button>
          </div>
          ${styleControls()}
          <div class="meta"><span class="badge"></span><span class="hint"></span></div>
        </div>`;
      }
      const isTime = types[p] === "time";
      const wide = isTime ? "" : " is-wide";
      const toggle = optional[p]
        ? `<label class="switch" title="מתקיים השבוע?"><input type="checkbox" class="opt-toggle"><span>השבוע</span></label>` : "";
      const spCfg = p.startsWith("sponsors.") ? (SHUL_CONFIG.sponsors || []).find(s => "sponsors." + s.key === p) : null;
      const placeholder = spCfg ? `placeholder="${escapeHtml(spCfg.placeholder || "שם התורם")}"` : "";
      const styled = Model.styledBases(SHUL_CONFIG).includes(p);
      return `<div class="field${wide}" data-path="${p}">
        <label for="f-${p}">${escapeHtml(labels[p])}</label>
        <div class="control">
          ${toggle}
          <input id="f-${p}" type="text" ${isTime ? 'dir="ltr" inputmode="numeric" placeholder="—" class="time"' : 'dir="rtl" ' + placeholder} autocomplete="off">
          <button type="button" class="reset" title="החזר לערך המקורי">↺</button>
        </div>
        ${styled ? styleControls() : ""}
        <div class="meta"><span class="badge"></span><span class="hint"></span></div>
      </div>`;
    }
  }

  /** font <select> + color swatches shown under a free-text box */
  function styleControls() {
    const cfg = SHUL_CONFIG.textStyles || {};
    const fonts = (cfg.fonts || []).map(f => `<option value="${f.key}" style="font-family:${escapeHtml(f.family)}">${escapeHtml(f.label)}</option>`).join("");
    const colors = (cfg.colors || []).map(c => `<button type="button" class="swatch" data-color="${c.key}" title="${escapeHtml(c.label)}" style="background:${escapeHtml(c.value)}"></button>`).join("");
    return `<div class="style-row">
      ${fonts ? `<label class="style-pick">גופן <select class="ann-font">${fonts}</select></label>` : ""}
      ${colors ? `<span class="style-pick">צבע <span class="swatches">${colors}</span></span>` : ""}
    </div>`;
  }

  /** show the chosen font/color in the controls and in the box itself */
  function syncStyles() {
    const cfg = SHUL_CONFIG.textStyles || {};
    Model.styledBases(SHUL_CONFIG).forEach(base => {
      const field = document.querySelector(`.field[data-path="${base}"]`);
      if (!field) return;
      const k = Model.styleKeys(state.current.final, base, SHUL_CONFIG);
      const sel = field.querySelector(".ann-font"); if (sel) sel.value = k.font;
      field.querySelectorAll(".swatch").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.color === k.color)));
      const box = field.querySelector("textarea, input[type=text]");
      const f = (cfg.fonts || []).find(o => o.key === k.font), c = (cfg.colors || []).find(o => o.key === k.color);
      if (box) { box.style.fontFamily = f ? f.family : ""; box.style.color = c ? c.value : ""; }
    });
  }

  /** store a font/color choice for this week (choosing the box's default = no change stored) */
  function setStyle(base, kind, key) {
    const sp = Model.stylePaths(base);
    const path = kind === "font" ? sp.font : sp.color;
    const defaults = base === "announcement.text" ? (SHUL_CONFIG.announcement || {})
      : (((SHUL_CONFIG.sponsors || []).find(s => "sponsors." + s.key === base) || {}).styled || {});
    if (key === (kind === "font" ? defaults.defaultFont : defaults.defaultColor)) Overrides.clear(state.date, path);
    else Overrides.set(state.date, path, key);
    refreshAfterEdit();
  }

  function updateFieldState(path) {
    if (state.current.types[path] === "style") { syncStyles(); return; }
    const el = document.querySelector(`.field[data-path="${path}"]`);
    if (!el || el.classList.contains("is-readonly")) return;
    const { meta, final } = state.current;
    const m = meta[path];
    const sheetDriven = (state.current.sheetPaths || []).includes(path);
    if (el.classList.contains("is-flag")) {
      const on = !Values.isEmpty(Model.valueAt(final, path));
      const flagInput = el.querySelector(".flag-toggle");
      flagInput.checked = on;
      flagInput.disabled = sheetDriven;
      el.classList.toggle("is-override", on);
      el.classList.toggle("is-sheet", sheetDriven);
      const badge = el.querySelector(".badge");
      badge.textContent = sheetDriven ? "מהגיליון" : (on ? "מסומן לשבת זו" : "");
      badge.dataset.kind = sheetDriven ? "sheet" : "override";
      badge.hidden = !on && !sheetDriven;
      el.querySelector(".hint").textContent = "";
      return;
    }
    const input = el.querySelector("input[type=text], textarea");
    if (document.activeElement !== input) input.value = Model.valueAt(final, path) || "";
    el.classList.toggle("is-override", m.overridden);
    el.classList.toggle("is-fixed", m.source === "fixed");
    el.classList.toggle("is-unused", !usedPaths.has(path));
    const badge = el.querySelector(".badge");
    badge.textContent = m.overridden ? SOURCE_TEXT.override : SOURCE_TEXT[m.source];
    badge.dataset.kind = m.overridden ? "override" : m.source;
    const def = m.defaultValue == null ? "ריק" : m.defaultValue;
    let hint = m.overridden ? (m.source === "fixed" ? "ברירת מחדל: " : "בגיליון: ") + def : "";
    if (m.overridden && input.value === "") hint += " · מוסתר בשבת זו";
    if (!usedPaths.has(path)) hint += (hint ? " · " : "") + "לא מוצג בלוח (ראו LAYOUT)";
    el.querySelector(".hint").textContent = hint;
    el.querySelector(".reset").hidden = !m.overridden;
    const sw = el.querySelector(".opt-toggle");
    if (sw) {
      const off = m.overridden && Model.valueAt(final, path) == null;
      sw.checked = !off;
      input.disabled = off;
      el.classList.toggle("is-off", off);
      if (off) {
        input.value = m.defaultValue || "";
        badge.textContent = "לא השבוע";
        el.querySelector(".hint").textContent = "השורה מוסתרת בשבת זו";
      }
    }
    if (m.source === "slot") {
      badge.textContent = m.overridden ? "מוצג" : SOURCE_TEXT.slot;
      badge.dataset.kind = m.overridden ? "override" : "fixed";
      el.querySelector(".hint").textContent = m.overridden ? "" : (path.startsWith("sponsors.") ? "השאירו ריק כשאין תורם" : "השאירו ריק כשאין הודעה");
    }
    // Driven by the Overrides tab this week → lock the field and say so.
    el.classList.toggle("is-sheet", sheetDriven);
    if (sheetDriven) {
      input.disabled = true;
      badge.textContent = "מהגיליון";
      badge.dataset.kind = "sheet";
      badge.hidden = false;
      el.querySelector(".reset").hidden = true;
      el.querySelector(".hint").textContent = "נקבע בלשונית Overrides";
    }
  }

  function onFieldInput(e) {
    const field = e.target.closest(".field");
    if (!field || (e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA")) return;
    const path = field.dataset.path;
    if (e.target.classList.contains("opt-toggle")) {
      if (e.target.checked) Overrides.clear(state.date, path);
      else Overrides.set(state.date, path, "");
      refreshAfterEdit();
      return;
    }
    if (e.target.classList.contains("flag-toggle")) {
      if (e.target.checked) Overrides.set(state.date, path, "1");
      else Overrides.clear(state.date, path);
      refreshAfterEdit();
      return;
    }
    const isTime = state.current.types[path] === "time";
    const raw = e.target.value.trim();
    const valid = !isTime || raw === "" || TIME_RE.test(raw);
    field.classList.toggle("is-invalid", !valid);
    if (!valid) return;
    const value = isTime && raw ? Values.cleanTime(raw) : raw;
    const def = state.current.meta[path].defaultValue;
    if ((value || null) === (def || null)) Overrides.clear(state.date, path);
    else Overrides.set(state.date, path, value);
    refreshAfterEdit();
    updateFieldState(path);
  }

  function refreshAfterEdit() {
    const keep = document.activeElement;
    renderPoster();
    Object.keys(state.current.sources).forEach(updateFieldState);
    const count = Object.keys(Overrides.forWeek(state.date)).length;
    $("#resetWeek").disabled = !count;
    $("#overrideCount").textContent = count ? count + " שינויים ידניים בשבת זו" : "אין שינויים ידניים בשבת זו";
    const opt = $("#weekSelect").querySelector(`option[value="${state.date}"]`);
    if (opt) opt.textContent = opt.textContent.replace(/ ✎$/, "") + (count ? " ✎" : "");
    if (keep && keep.focus) keep.focus();
  }

  /* ---------------- modes, formats, scaling, printing ---------------- */
  function setFormat(fmt, temporary) {
    state.format = fmt === "whatsapp" ? "whatsapp" : "a4";
    if (!temporary) try { localStorage.setItem(FORMAT_KEY, state.format); } catch (e) { /* storage unavailable */ }
    document.querySelectorAll("[data-format]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.format === state.format)));
    syncUrl();
    if (state.current) renderPoster();
  }

  function setPage(page, temporary) {
    state.page = page === 2 ? 2 : 1;
    if (!temporary) try { localStorage.setItem(PAGE_KEY, String(state.page)); } catch (e) { /* storage unavailable */ }
    document.querySelectorAll("[data-page]").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.page === state.page)));
    syncUrl();
    if (state.current) renderPoster();
  }

  function setMode(mode) {
    state.mode = mode;
    document.body.classList.toggle("mode-display", mode === "display");
    document.body.classList.toggle("mode-edit", mode === "edit");
    document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    syncUrl();
    fitPoster();
  }

  /** actual format name rendered: event mode uses the compact "<fmt>-event" variant */
  function activeFormat() { return state.event !== "none" ? state.format + "-event" : state.format; }

  function fitPoster() {
    const stage = $("#stage"), frame = $("#posterFrame"), host = $("#posterHost");
    if (!stage || !host.firstElementChild) return;
    const pad = state.mode === "display" ? 24 : 32;
    const size = Renderer.size(activeFormat());
    const s = Math.min((stage.clientWidth - pad * 2) / size.width, (stage.clientHeight - pad * 2) / size.height);
    host.style.transform = `scale(${Math.max(0.1, s)})`;
    frame.style.width = size.width * s + "px";
    frame.style.height = size.height * s + "px";
  }

  /** print / PDF: both pages, each on its own A4 sheet */
  /** base file / document name for the current poster (Shabbat page, shiurim page, or an event) */
  function posterBaseName() {
    if (state.event !== "none") return "לוח אירוע - " + ((state.eventRm ? state.eventRm.eventName : "אירוע").replace(/[\\/:*?"<>|]/g, ""));
    const title = ((state.current && state.current.final.header.parasha) || "שבת").replace(/[\\/:*?"<>|]/g, "");
    return (state.page === 2 ? "לוח שיעורים - " : "לוח זמנים - ") + title;
  }

  function printPoster(asPdf) {
    const old = document.title;
    const alt = $("#posterAlt");
    // event mode is a single poster — no second page
    if (alt && state.event === "none" && SHIURIM_CONFIG && SHIURIM_CONFIG.enabled) Renderer.render(alt, pageModel(state.page === 2 ? 1 : 2), state.format);
    else if (alt) alt.innerHTML = "";
    if (alt) alt.dataset.order = state.page === 2 ? "first" : "second";
    if (asPdf) {
      document.title = posterBaseName() + (state.event === "none" ? " - " + state.date : "");
      toast(state.event === "none" ? "בחלון ההדפסה בחרו ביעד „שמירה כ-PDF” (Save as PDF) — שני הדפים יודפסו" : "בחלון ההדפסה בחרו ביעד „שמירה כ-PDF”");
    }
    setTimeout(() => {
      window.print();
      document.title = old;
      if (alt) alt.innerHTML = "";
    }, asPdf ? 350 : 0);
  }

  function syncUrl() {
    const p = new URLSearchParams(location.search);
    if (state.date) p.set("date", state.date);
    if (state.mode === "display") p.set("mode", "display"); else p.delete("mode");
    if (state.format !== "a4") p.set("fmt", state.format); else p.delete("fmt");
    if (state.page === 2) p.set("page", "2"); else p.delete("page");
    if (state.event !== "none") p.set("event", state.event); else p.delete("event");
    try { history.replaceState(null, "", location.pathname + "?" + p.toString()); } catch (e) { /* not allowed for some local files */ }
  }

  const TOP_IMAGE_KEY = "tt.topImage.v1";

  /** Header picture: one chosen in the editor (browser storage) → assets/top-image.js → assets/top.png → drawn. */
  async function loadTopImage() {
    const cfg = SHUL_CONFIG.topImage || {};
    try {
      let src = null, custom = false;
      try { src = localStorage.getItem(TOP_IMAGE_KEY); custom = !!src; } catch (e) { /* storage unavailable */ }
      // assets/top-image.js (made by update-header-image.bat) also works when index.html is double-clicked
      if (!src) src = TT.TOP_IMAGE_DATA;
      if (!src && !cfg.src) { state.topImage = null; updateTopImageUi(false); return; }
      if (!src) {
        const res = await fetch(cfg.src);
        if (!res.ok) return;
        const blob = await res.blob();
        src = await new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(blob); });
      }
      const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
      const w = img.naturalWidth, h = img.naturalHeight;
      // "auto": a tall picture is a whole poster → keep only its top part
      const crop = typeof cfg.cropHeight === "number" ? cfg.cropHeight : (h / w > 0.8 ? (cfg.autoCropTop || 0.27) : 1);
      state.topImage = { src, width: w, height: h, cropHeight: crop };
      updateTopImageUi(custom, w, h);
    } catch (e) { console.warn("top image not loaded, using drawn header", e); }
  }

  /** Store a picture chosen by the user (scaled to max 1600px wide) and use it as the header. */
  async function chooseTopImage(file) {
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = url; });
      const scale = Math.min(1, 1600 / img.naturalWidth);
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const data = c.toDataURL("image/jpeg", 0.92);
      try { localStorage.setItem(TOP_IMAGE_KEY, data); }
      catch (e) { toast("התמונה גדולה מדי לשמירה בדפדפן"); return; }
      if (img.naturalWidth < 900) toast("שימו לב: התמונה קטנה (" + img.naturalWidth + " פיקסלים) ועלולה להיראות מטושטשת");
      else toast("תמונת הכותרת עודכנה");
      await loadTopImage();
      renderPoster();
    } catch (e) { console.error(e); toast("לא ניתן לקרוא את התמונה"); }
  }

  async function resetTopImage() {
    try { localStorage.removeItem(TOP_IMAGE_KEY); } catch (e) { /* storage unavailable */ }
    state.topImage = null;
    await loadTopImage();
    renderPoster();
    toast("חזרה לתמונת הכותרת המקורית");
  }

  function updateTopImageUi(custom, w, h) {
    const info = $("#topImageInfo");
    if (!info) return;
    info.textContent = !state.topImage && !w ? "כותרת מצוירת (ללא תמונה)"
      : (custom ? "תמונה שנבחרה" : "התמונה המקורית") + (w ? " · " + w + "×" + h + " פיקסלים" : "") +
        (w && w < 900 ? " — קטנה, לכן מטושטשת" : "");
    $("#topImageReset").hidden = !custom;
  }

  /** Google Fonts CSS with every font file inlined, so exported images use the real fonts. */
  let fontCssPromise = null;
  function embeddedFontCss() {
    if (fontCssPromise) return fontCssPromise;
    const link = document.getElementById("fontsCss");
    fontCssPromise = (async () => {
      let css = await (await fetch(link.href)).text();
      const urls = [...new Set(css.match(/https:[^)'"]+/g) || [])];
      const toData = async u => {
        const blob = await (await fetch(u)).blob();
        return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
      };
      const datas = await Promise.all(urls.map(toData));
      urls.forEach((u, i) => { css = css.split(u).join(datas[i]); });
      return css;
    })().catch(e => { fontCssPromise = null; throw e; });
    return fontCssPromise;
  }

  /** Render the WhatsApp version (1080×1920 PNG) whatever format is on screen. */
  async function makeWhatsAppPng() {
    const prev = state.format;
    if (prev !== "whatsapp") setFormat("whatsapp", true);
    try {
      const node = document.querySelector("#posterHost .poster");
      if (!node || !window.htmlToImage) throw new Error("html-to-image not loaded");
      await document.fonts.ready;
      const size = Renderer.size(activeFormat());   // event mode exports the compact whatsapp-event size
      const opts = { width: size.width, height: size.height, pixelRatio: 1080 / size.width,
                     fontEmbedCSS: await embeddedFontCss() };
      await window.htmlToImage.toPng(node, opts);           // first pass warms up fonts/images
      return await window.htmlToImage.toPng(node, opts);
    } finally {
      if (prev !== "whatsapp") setFormat(prev, true);
    }
  }

  /** Copy the WhatsApp image to the clipboard — paste (Ctrl+V) into WhatsApp Desktop / Web. */
  async function copyImage() {
    if (!navigator.clipboard || !window.ClipboardItem) { toast("הדפדפן לא תומך בהעתקת תמונה — השתמשו ב„שמירת תמונה”"); return; }
    toast("מעתיק תמונה…");
    try {
      const blob = makeWhatsAppPng().then(url => fetch(url)).then(r => r.blob());
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast((state.page === 2 ? "דף השיעורים" : "לוח הזמנים") + " הועתק — הדביקו (Ctrl+V) בצ׳אט של וואטסאפ");
    } catch (e) {
      console.error(e); toast("ההעתקה נכשלה — השתמשו ב„שמירת תמונה”");
    }
  }

  /** Save the WhatsApp image (1080×1920) to the Downloads folder. */
  async function saveImage() {
    toast("יוצר תמונה…");
    try {
      const url = await makeWhatsAppPng();
      const a = document.createElement("a");
      a.download = posterBaseName() + (state.event === "none" ? " - " + state.date : "") + ".png";
      a.href = url; a.click();
      toast("התמונה נשמרה בתיקיית ההורדות. בוואטסאפ צרפו אותה כתמונה וסמנו HD");
    } catch (e) {
      console.error(e); toast("יצירת התמונה נכשלה — השתמשו ב-PDF");
    }
  }

  /* ---------------- helpers ---------------- */
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  let toastTimer;
  function toast(text) {
    const t = $("#toast"); t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
  }

  /* ---------------- events ---------------- */
  function bind() {
    $("#prevWeek").addEventListener("click", () => step(-1));
    $("#nextWeek").addEventListener("click", () => step(1));
    $("#thisWeek").addEventListener("click", () => selectDate(Dates.today()));
    $("#weekSelect").addEventListener("change", e => selectDate(e.target.value));
    $("#weekDate").addEventListener("change", e => e.target.value && selectDate(e.target.value));
    document.querySelectorAll("[data-format]").forEach(b => b.addEventListener("click", () => setFormat(b.dataset.format)));
    document.querySelectorAll("[data-page]").forEach(b => b.addEventListener("click", () => setPage(+b.dataset.page)));
    document.querySelectorAll("[data-event]").forEach(b => b.addEventListener("click", () => setEvent(b.dataset.event)));
    document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
    $("#exitDisplay").addEventListener("click", () => setMode("edit"));
    $("#printBtn").addEventListener("click", () => printPoster(false));
    $("#pdfBtn").addEventListener("click", () => printPoster(true));
    $("#imageBtn").addEventListener("click", saveImage);
    $("#copyBtn").addEventListener("click", copyImage);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && state.mode === "display") setMode("edit"); });
    window.addEventListener("resize", fitPoster);
  }

  bind();
  setMode(state.mode);
  setFormat(state.format);
  setPage(state.page);
  detectEvents();
  if (state.event !== "none") setEvent(state.event);   // reflect ?event= on first paint
  const timeout = ms => new Promise(ok => setTimeout(ok, ms));
  // Overrides carries the calc offsets (TT.OFFSETS) the computed luach needs → load it before the first build.
  Promise.race([loadOverridesTab(), timeout(4000)]).finally(() => {
    Promise.race([loadTopImage(), timeout(4000)]).then(() => loadData());
  });
  loadToranim();
  loadShiurim();
  loadChagTab();
})();
