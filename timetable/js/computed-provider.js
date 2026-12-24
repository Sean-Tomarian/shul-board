/* =====================================================================
   COMPUTED PROVIDER — generates the Everyday-tab raw table in-memory
   from KosherJava (calendar + Hebrew date + parasha/holiday) and the
   Yalkut Yosef zmanim engine (zmanim.js), so the Everyday luach upload
   is no longer needed. Output schema matches what SheetNormalizer reads:
   a header row + daily rows with the columns referenced by SHEET_CONFIG
   and SHEET_FIELDS. All other Everyday columns are intentionally omitted
   (the normalizer ignores them).
   Requires: window.KosherZmanim, window.YZmanim (zmanim.js).
   ===================================================================== */
window.TT = window.TT || {};

TT.ComputedProvider = (function () {
  const KZ = window.KosherZmanim;
  const SHUL = { name: "מודיעין", lat: 31.88503, lng: 35.00979, elevation: 275,
                 timeZone: "Asia/Jerusalem", useElevation: true, candleOffsetMin: 20 };
  const HEADERS = ["Date", "Hebrew Date", "יום", "Parasha / Holiday", "הדלקת נרות",
    "שיר השירים", "שיעור שבת", "מנחה יום שבת", "סעודה שלישית", "צאת שבת",
    "צאת הכוכבים", "ר״ת", "מנחה יום חול", "Sponsorship"];
  const DAY_HE = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

  const fmtHM = new Intl.DateTimeFormat("he-IL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: SHUL.timeZone });
  function hhmm(d) {
    if (!d) return "";
    const p = fmtHM.formatToParts(d); let h = "00", m = "00";
    for (const x of p) { if (x.type === "hour") h = x.value; if (x.type === "minute") m = x.value; }
    return h.padStart(2, "0") + ":" + m;
  }
  function minOf(d) { if (!d) return null; const s = hhmm(d); return (+s.slice(0, 2)) * 60 + (+s.slice(3, 5)); }
  const mround5 = m => Math.round(m / 5) * 5;
  const toHM = m => (m == null ? "" : String((m / 60 | 0)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"));

  function plainDate(d) {
    const T = KZ.Temporal;
    return (T && T.PlainDate) ? T.PlainDate.from({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }) : d;
  }
  function jcalFor(d) {
    const jc = new KZ.JewishCalendar(plainDate(d));
    jc.setInIsrael(true);
    return jc;
  }

  const CHANUKAH_N = ["", "א׳ נר", "ב׳ נרות", "ג׳ נרות", "ד׳ נרות", "ה׳ נרות", "ו׳ נרות", "ז׳ נרות", "ח׳ נרות"];
  // defective (haser) spellings used by the Rabanut luach, keyed by KosherJava's male spelling
  const KTIV = { "חוקת": "חקת", "קדושים": "קדשים" };
  const ktiv = s => KTIV[s] || s;
  // parshiot the Rabanut luach writes with a hyphen (KosherJava male spelling as the key).
  // Combined (double) parshiot + לך-לך / שלח-לך; all other two-word names stay spaced.
  const HYPHEN = new Set(["לך לך", "שלח לך", "כי תצא", "כי תבוא", "ויקהל פקודי", "תזריע מצורע",
    "אחרי מות קדושים", "בהר בחקתי", "חוקת בלק", "מטות מסעי", "נצבים וילך"]);
  const GER = ["", "א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ז׳", "ח׳"];

  /** Holiday-Shabbat title in the Rabanut luach's style (ordinals, ktiv, חוה״מ). */
  function holidayTitle(jc, yt) {
    const day = jc.getJewishDayOfMonth();          // 1..30
    if (/ראש השנה/.test(yt)) return "ראש השנה " + (GER[day] || day);           // Tishrei 1/2
    if (/סוכות|סכות/.test(yt)) { const n = day - 14; return "סכות " + (GER[n] || n) + (n >= 2 ? " (חוה״מ)" : ""); }
    if (/שמיני עצרת/.test(yt)) return "שמיני עצרת - שמחת תורה";
    if (/פסח/.test(yt)) { const n = day - 14; return "פסח " + (GER[n] || n) + (n >= 2 && n <= 6 ? " (חוה״מ)" : ""); }
    return yt;
  }
  function pName(p) {
    const s = p.split(" ").map(ktiv).join(" ");
    return HYPHEN.has(p) ? s.replace(/ /g, "-") : s;
  }

  /** Hebrew title for a given day: parasha / yom-tov / special-shabbat / chanukah / rosh-chodesh. */
  function titleFor(d, jc, hdf) {
    const parts = [];
    let parsha = ""; try { parsha = hdf.formatParsha(jc) || ""; } catch (e) {}
    let yt = ""; try { if (jc.isYomTov && jc.isYomTov()) yt = hdf.formatYomTov(jc) || ""; } catch (e) {}
    if (parsha) {
      parts.push("פרשת " + pName(parsha));
      if (yt && !/חנוכה/.test(yt)) parts.push(yt);  // minor yom tov that week (e.g. ט״ו בשבט); chanukah handled below
    } else if (yt) {
      parts.push(holidayTitle(jc, yt));        // holiday Shabbat (ראש השנה א׳ / סכות א׳ / פסח ג׳ (חוה״מ) …)
    }
    try { const sp = hdf.formatSpecialParsha ? hdf.formatSpecialParsha(jc) : ""; if (sp) parts.push("שבת " + sp); } catch (e) {}
    try { if (jc.isRoshChodesh && jc.isRoshChodesh()) { const rc = hdf.formatRoshChodesh ? hdf.formatRoshChodesh(jc) : ""; if (rc) parts.push(rc); } } catch (e) {}
    try {
      let cd = jc.getDayOfChanukah ? jc.getDayOfChanukah() : -1;
      // On Friday the displayed candles are those lit Friday night = the coming Shabbat's day.
      if (d.getDay() === 5) { const nd = jcalFor(new Date(d.getTime() + 864e5)).getDayOfChanukah(); if (nd > 0) cd = nd; }
      if (cd > 0) parts.push("חנוכה: " + (CHANUKAH_N[cd] || cd));
    } catch (e) {}
    return parts.join(" · ");
  }

  /** @returns rows:string[][] (header + daily) for [startIso, endIso] inclusive. */
  function build(startIso, endIso) {
    const D = TT.Dates;
    const rows = [HEADERS.slice()];
    const hdf = new KZ.HebrewDateFormatter();
    hdf.setHebrewFormat(true);
    // Calculation offsets (minutes before the named base), from the Overrides tab via TT.OFFSETS; else defaults.
    const off = (k, d) => { const v = (window.TT && TT.OFFSETS) ? TT.OFFSETS[k] : undefined; return (typeof v === "number" && isFinite(v)) ? v : d; };
    const shul = Object.assign({}, SHUL, { candleOffsetMin: off("candle", 20) });
    let cur = D.fromIso(startIso);
    const end = D.fromIso(endIso);
    while (cur <= end) {
      const d = new Date(cur);
      const dow = d.getDay();
      const z = YZmanim.zmanim(d, shul);
      const jc = jcalFor(d);
      const row = new Array(HEADERS.length).fill("");
      row[0] = D.iso(d);                       // Date (ISO; normalizer parses it)
      try { row[1] = hdf.format(jc); } catch (e) { row[1] = ""; }  // Hebrew Date
      row[2] = DAY_HE[dow];                    // יום
      row[3] = titleFor(d, jc, hdf);           // Parasha / Holiday
      if (z) {
        const candleM = minOf(z.candle), shkiaM = minOf(z.shkia), motzM = minOf(z.motzaei);
        if (dow === 5) {                        // Friday
          row[4] = hhmm(z.candle);              // הדלקת נרות
          row[5] = toHM(mround5(candleM - off("shir", 15))); // שיר השירים
        }
        if (dow === 6) {                        // Shabbat
          row[9] = hhmm(z.motzaei);             // צאת שבת
          row[10] = hhmm(z.tzeis);              // צאת הכוכבים
          row[11] = hhmm(z.rt);                 // ר״ת
          const seuda = mround5(motzM - off("seuda", 50));        // סעודה שלישית
          const minchaShab = seuda - off("minchaShabbat", 25);    // מנחה יום שבת
          row[8] = toHM(seuda);
          row[7] = toHM(minchaShab);
          row[6] = toHM(minchaShab - off("shiur", 60));           // שיעור שבת
        }
        if (dow === 4) {                         // Thursday row holds the week's מנחה יום חול.
          // Peg it to the EARLIEST sunset of the Sun–Thu week (min over the five days) so
          // Mincha is before every day's sunset, whether sunsets lengthen or shorten.
          let best = null;
          for (let k = 4; k >= 0; k--) {          // Sunday … Thursday
            const dd = new Date(d); dd.setDate(dd.getDate() - k);
            const zz = YZmanim.zmanim(dd, shul);
            const sm = zz ? minOf(zz.shkia) : null;
            if (sm != null) { const v = mround5(sm - off("minchaWeekday", 15)); if (best == null || v < best) best = v; }
          }
          if (best != null) row[12] = toHM(best); // מנחה יום חול
        }
      }
      rows.push(row);
      cur.setDate(cur.getDate() + 1);
    }
    return rows;
  }

  /** Same shape as SheetProvider.load(). */
  async function load(cfg) {
    const D = TT.Dates;
    const today = D.today();
    const start = cfg.computedStart || D.addDays(today, -90);
    const end = cfg.computedEnd || D.addDays(today, 400);
    const rows = build(start, end);
    return { rows, source: { kind: "computed", label: "מחושב (KosherJava + Yalkut Yosef)" },
             fetchedAt: new Date().toISOString(), fromCache: false };
  }

  return { build, load, HEADERS, SHUL };
})();
