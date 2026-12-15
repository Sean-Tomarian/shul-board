/* zmanim.js — Yalkut Yosef zmanim engine, a faithful JS port of the Siddur app's
   ZmanimService.kt (Yalkut Yosef preset). Uses window.KosherZmanim (kosher-zmanim).
   One sunrise/sunset pair (elevation-adjusted) drives every zman; rounding "לחומרא"
   per docs/zmanim-methods-spec.md §4 (nearest netz/chatzot/alos/minchaGedola,
   floor shkia/candle/morning-limits, ceil evening times). */
(function (global) {
  const KZ = global.KosherZmanim;
  const MIN = 60000;

  function plainDate(d) {
    const T = KZ.Temporal;
    return (T && T.PlainDate)
      ? T.PlainDate.from({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() })
      : d;
  }
  function toMs(x) {
    if (!x) return null;
    if (x instanceof Date) return x.getTime();
    if (typeof x.toMillis === "function") return x.toMillis();        // Luxon
    if (typeof x.toJSDate === "function") return x.toJSDate().getTime();
    if (typeof x.epochMilliseconds === "number") return x.epochMilliseconds; // Temporal
    const d = new Date(x); return isNaN(d) ? null : d.getTime();
  }
  const floorMin = ms => new Date(Math.floor(ms / MIN) * MIN);
  const ceilMin  = ms => new Date(Math.ceil(ms / MIN) * MIN);
  const roundMin = ms => new Date(Math.round(ms / MIN) * MIN);

  // cfg: {name,lat,lng,elevation,timeZone, useElevation=true, candleOffsetMin=20,
  //       minchaGedolaStrict=false, plagFromSunset=false, motzaeiRt=false}
  function zmanim(date, cfg) {
    const elev = cfg.useElevation === false ? 0 : (cfg.elevation || 0);
    const geo = new KZ.GeoLocation(cfg.name || "", cfg.lat, cfg.lng, elev, cfg.timeZone);
    const cal = new KZ.ComplexZmanimCalendar(geo);
    try { cal.setUseElevation(cfg.useElevation !== false); } catch (e) {}
    try { cal.setDate(plainDate(date)); } catch (e) { try { cal.setDate(date); } catch (_) {} }
    const rise = (cfg.useElevation !== false) ? cal.getSunrise() : cal.getSeaLevelSunrise();
    const set  = (cfg.useElevation !== false) ? cal.getSunset()  : cal.getSeaLevelSunset();
    const r = toMs(rise), s = toMs(set);
    if (r == null || s == null) return null;

    const hour = (s - r) / 12;      // שעה זמנית (גר״א)
    const z = (s - r) / 720;        // דקה זמנית
    const candleOff = (cfg.candleOffsetMin != null ? cfg.candleOffsetMin : 20) * MIN;
    const chatzot = (r + s) / 2;
    const tzeis = s + 13.5 * z;
    const rt = s + 72 * z;
    const minchaGedola = chatzot + (cfg.minchaGedolaStrict ? Math.max(hour / 2, 30 * MIN) : hour / 2);
    const plag = cfg.plagFromSunset ? (r + 10.75 * hour) : (tzeis - 1.25 * hour);
    const chatzotR = roundMin(chatzot);

    return {
      alos:         roundMin(r - 72 * z),
      talit:        ceilMin(r - hour),
      netz:         roundMin(r),
      shmaGra:      floorMin(r + 3 * hour),
      tfilaGra:     floorMin(r + 4 * hour),
      shmaMga:      floorMin(r + 0.2 * (s - r)),
      tfilaMga:     floorMin(r + 0.3 * (s - r)),
      chatzot:      chatzotR,
      chatzotLayla: new Date(chatzotR.getTime() + 12 * 60 * MIN),
      minchaGedola: roundMin(minchaGedola),
      minchaKetana: ceilMin(r + 9.5 * hour),
      plag:         ceilMin(plag),
      candle:       floorMin(s - candleOff),
      shkia:        floorMin(s),
      tzeis:        ceilMin(tzeis),
      rt:           ceilMin(rt),
      motzaei:      ceilMin(cfg.motzaeiRt ? rt : (s + 30 * MIN)),
    };
  }

  global.YZmanim = { zmanim };
})(window);
