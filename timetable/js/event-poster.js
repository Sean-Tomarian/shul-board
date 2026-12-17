/* =====================================================================
   EVENT POSTER — a single fast/chag schedule as a render model for the
   existing Renderer. Reuses: the Overrides tab (gabbai's times), the
   Yalkut Yosef engine (zmanim.js / window.YZmanim) for computed
   עלות/צאת/נרות, and kosher-zmanim for calendar detection.

   Replaces the standalone event.html — same data, timetable styling.
   ===================================================================== */
window.TT = window.TT || {};

TT.EventPoster = (function () {
  const KZ = window.KosherZmanim;
  const V = TT.Values;
  const ZCFG = { lat: 31.88503, lng: 35.00979, elevation: 275,
    timeZone: "Asia/Jerusalem", useElevation: true, candleOffsetMin: 20 };
  const WINDOW_DAYS = 30;
  const normLabel = s => String(s == null ? "" : s).replace(/[\s"'׳״.″′]/g, "");

  /* ---------- date / zmanim helpers ---------- */
  function plainDate(d) { const T = KZ.Temporal;
    return (T && T.PlainDate) ? T.PlainDate.from({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }) : d; }
  function jewishCalFor(d) { let jc; try { jc = new KZ.JewishCalendar(plainDate(d)); } catch (e) { try { jc = new KZ.JewishCalendar(d); } catch (_) { jc = new KZ.JewishCalendar(); } }
    try { jc.setInIsrael(true); } catch (_) {} return jc; }
  const fmtTime = d => d ? new Intl.DateTimeFormat("he-IL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: ZCFG.timeZone }).format(d) : "";
  const fmtMs = ms => (ms || ms === 0) ? fmtTime(new Date(ms)) : "";
  function zmanimFor(d) { return window.YZmanim.zmanim(d, ZCFG); }
  function hebDateOf(d) { try { const hdf = new KZ.HebrewDateFormatter(); hdf.setHebrewFormat(true); return hdf.format(jewishCalFor(d)); } catch (e) { return ""; } }
  const DOW = ["יום ראשון", "יום שני", "יום שלישי", "יום רביעי", "יום חמישי", "יום שישי", "שבת"];

  /* ---------- detection ---------- */
  function nextFast(now) {
    for (let i = 0; i <= WINDOW_DAYS; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const jc = jewishCalFor(d);
      if (jc.isTaanis && jc.isTaanis()) {
        let name = ""; try { const hdf = new KZ.HebrewDateFormatter(); hdf.setHebrewFormat(true); name = hdf.formatYomTov(jc); } catch (e) {}
        if (/כיפור/.test(name)) continue;
        return { kind: "fast", date: d, daysAway: i, name, isTishaBav: /באב/.test(name) };
      }
    }
    return null;
  }
  function nextChag(now) {
    for (let i = 0; i <= WINDOW_DAYS; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const jc = jewishCalFor(d);
      if (jc.isYomTovAssurBemelacha && jc.isYomTovAssurBemelacha()) {
        let name = "יום טוב"; try { const hdf = new KZ.HebrewDateFormatter(); hdf.setHebrewFormat(true); name = hdf.formatYomTov(jc) || name; } catch (e) {}
        const erevDate = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
        return { kind: "chag", date: d, erevDate, daysAway: i, name };
      }
    }
    return null;
  }
  /** detect both from a JS Date "now" (defaults to today) */
  function detect(now) { now = now || new Date(); return { fast: nextFast(now), chag: nextChag(now) }; }

  /* ---------- rows ---------- */
  function fastRows(ev, ov) {
    const z = zmanimFor(ev.date), rows = [];
    // Start of fast — manual override (Overrides "תחילת הצום") wins, else engine.
    const startOv = ov("תחילת הצום");
    if (startOv) rows.push({ label: "תחילת הצום", time: startOv });
    else if (ev.isTishaBav) { const prev = new Date(ev.date.getFullYear(), ev.date.getMonth(), ev.date.getDate() - 1);
      rows.push({ label: "תחילת הצום (שקיעה)", time: fmtMs(zmanimFor(prev).shkia) }); }
    else rows.push({ label: "תחילת הצום (עלות השחר)", time: fmtMs(z.alos) });
    const shacharit = ov("שחרית צום") || ov("שחרית א׳–ה׳"); if (shacharit) rows.push({ label: "שחרית", time: shacharit });
    const mincha = ov("מנחה צום"); if (mincha) rows.push({ label: "מנחה", time: mincha });
    // End of fast — manual override (Overrides "סיום הצום") wins, else engine.
    const endOv = ov("סיום הצום");
    rows.push(endOv ? { label: "סיום הצום", time: endOv }
                    : { label: "סיום הצום (צאת הכוכבים)", time: fmtMs(z.tzeis) });
    return rows.filter(r => r.time);
  }
  function chagRows(ev, ov) {
    const z = zmanimFor(ev.date);
    const candle = ov("הדלקת נרות חג") || fmtMs(zmanimFor(ev.erevDate).candle);
    const motzaei = ov("מוצאי חג") || fmtMs(z.motzaei);
    const rows = [];
    if (candle) rows.push({ label: "הדלקת נרות + מנחה", time: candle });
    const shacharit = ov("שחרית חג"); if (shacharit) rows.push({ label: "שחרית", time: shacharit });
    const mincha = ov("מנחה חג"); if (mincha) rows.push({ label: "מנחה", time: mincha });
    if (motzaei) rows.push({ label: "מוצאי חג", time: motzaei });
    const rt = ov("רבינו תם חג"); if (rt) rows.push({ label: 'ר"ת', time: rt });
    return rows.filter(r => r.time);
  }

  function leadLabel(daysAway) {
    return daysAway === 0 ? "היום" : daysAway === 1 ? "מחר" : daysAway === 2 ? "בעוד יומיים" : "בעוד " + daysAway + " ימים";
  }

  /**
   * Render model for the Renderer.
   *   ev           — a detected event ({kind, date, name, daysAway, ...})
   *   shul         — SHUL_CONFIG (shulName / plaqueLines / logo / footer)
   *   overridesMap — state.overrides.map (label→value), or null
   *   topImage     — state.topImage
   */
  function renderModel(ev, shul, overridesMap, topImage) {
    const ov = label => {
      const raw = overridesMap ? overridesMap.get(normLabel(label)) : "";
      return V.cleanTime(raw) || "";
    };
    const rows = ev.kind === "fast" ? fastRows(ev, ov) : chagRows(ev, ov);
    return {
      shulName: shul.shulName,
      plaqueLines: shul.plaqueLines,
      logo: shul.logo,
      topImage: topImage,
      title: ev.name || (ev.kind === "fast" ? "צום" : "חג"),
      mevarchin: false,
      hebrewDate: hebDateOf(ev.date),
      civilDate: DOW[ev.date.getDay()] + "  ·  " + leadLabel(ev.daysAway),
      sections: [{
        id: "event", type: "list",
        title: ev.kind === "fast" ? "זמני הצום" : "זמני החג",
        rows: rows
      }],
      announcement: "",
      announcementStyle: {},
      footer: Object.assign({}, shul.footer, { title: ev.kind === "fast" ? "צום קל ומועיל" : "חג שמח" }),
      isEvent: true,
      eventName: ev.name || (ev.kind === "fast" ? "צום" : "חג")
    };
  }

  return { detect, renderModel, leadLabel };
})();
