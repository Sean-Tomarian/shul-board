/* =====================================================================
   CONFIGURATION — the only file you normally need to edit.
   ---------------------------------------------------------------------
   1. SHEET_CONFIG   – where the data comes from (Google Sheet "Everyday")
   2. SHEET_FIELDS   – which Sheet columns are used, and from which day
   3. SHUL_CONFIG    – Shul name, plaque, footer, fixed services
   4. LAYOUT         – which rows appear in which section of the timetable
   Colors and fonts live in css/theme.css.
   ===================================================================== */
window.TT = window.TT || {};

/* ---------------------------------------------------------------------
   1. DATA SOURCE
   The app tries the first source that is configured, in this order:
     appsScriptUrl  → a private Apps Script web app (see apps-script/Code.gs)
     csvUrl         → any CSV URL ("File → Share → Publish to web → CSV")
     spreadsheetId  → Google's gviz CSV endpoint (sheet must be shared as
                      "Anyone with the link – Viewer")
   No credentials are ever stored here.
   --------------------------------------------------------------------- */
TT.SHEET_CONFIG = {
  // Compute the daily luach in-browser (KosherJava + Yalkut Yosef engine) instead of
  // reading the Everyday tab. Set to false to fall back to the Everyday Google-Sheet tab.
  useComputed: true,
  spreadsheetId: "1mdpc_XMw6abOUGrbBREKzsml_WmRHy3PcZygxeHtBQs",
  sheetName: "Everyday",
  headerRows: 2,          // row 1 = offsets (0:25:00…), row 2 = column names
  csvUrl: "",
  appsScriptUrl: "",
  dateOrder: "DMY",       // "30/8/26" → 30 Aug 2026

  // Identity columns (matched loosely: spaces and ״/" differences ignored)
  columns: {
    date: "Date",
    hebrewDate: "Hebrew Date",
    dayName: "יום",
    title: "Parasha / Holiday"
  },

  cacheLastLoad: true     // keep the last good load in the browser for offline use
};

/* ---------------------------------------------------------------------
   2. SHEET FIELDS
   key     – internal name used by the layout and overrides  (group.key)
   day     – which row of the week to read:
             "friday", "shabbat", or "nextThursday" (the Thursday after
             this Shabbat — the coming week's weekday times)
   type    – "time" (default) or "text"
   column  – the column header in the "Everyday" tab
   label   – name shown in the editor
   Columns not listed here (זריחה, עלות השחר, ק״ש…) are never shown.
   --------------------------------------------------------------------- */
TT.SHEET_FIELDS = [
  { group: "friday",  key: "candleLighting", day: "friday",  column: "הדלקת נרות",   label: "הדלקת נרות" },
  { group: "friday",  key: "shirHashirim",   day: "friday",  column: "שיר השירים",   label: "שיר השירים" },
  { group: "shabbat", key: "shiur",          day: "shabbat", column: "שיעור שבת",    label: "שיעור שבת" },
  { group: "shabbat", key: "mincha",         day: "shabbat", column: "מנחה יום שבת", label: "מנחה יום שבת" },
  { group: "shabbat", key: "seudahShlishit", day: "shabbat", column: "סעודה שלישית", label: "סעודה שלישית" },
  { group: "motzaei", key: "motzaeiShabbat", day: "shabbat", column: "צאת שבת",      label: "צאת שבת" },
  { group: "motzaei", key: "tzeitHakochavim",day: "shabbat", column: "צאת הכוכבים",  label: "צאת הכוכבים" },
  { group: "motzaei", key: "rabbeinuTam",    day: "shabbat", column: "ר״ת",          label: "ר״ת" },
  { group: "weekday", key: "minchaMaariv",   day: "nextThursday", column: "מנחה יום חול", label: "מנחה וערבית א׳–ה׳" },
  // Shown in the editor only, as a reminder of what the Sheet says about sponsorship this week:
  { group: "sponsors", key: "sheetNote",     day: "shabbat", column: "Sponsorship",  label: "הקדשה בגיליון (לעיון)", type: "text" }
  // To use another column, add a line here, e.g.:
  // { group: "shabbat", key: "shkiah", day: "shabbat", column: "שקיעה", label: "שקיעה" },
];

/* ---------------------------------------------------------------------
   2a. OVERRIDES TAB — single source of truth, shared with the TV board.
   The "Overrides" tab of the SAME Google Sheet is a label→value form the
   gabbai fills each week for the COMING Shabbat (column A = label,
   column B = the time — the value both the TV board and this app read).
   This app applies it ONLY to the coming Shabbat; every other week still
   comes from the Everyday tab exactly as before, so nothing breaks.
   `map`:   tab label (col A) → this app's field path (group.key)
   `flags`: checkbox rows — TRUE / כן / 1 / ✓ turns the flag on
   Labels are matched loosely (spaces, ״, ׳, ', seconds all ignored).
   Empty / 0 cells are skipped (the Everyday default stays).
   --------------------------------------------------------------------- */
TT.OVERRIDES_CONFIG = {
  enabled: true,
  sheetName: "Overrides",              // same spreadsheetId as SHEET_CONFIG
  // Read via the PUBLISHED CSV (same source the TV board uses). The gviz export
  // types column B as time and drops literal-text cells (fixed times, dedications,
  // font/color names); the published CSV returns them all as text.
  csvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQFNYAMkQbz0U57lsLPQFwW6gw63A1zODvyGUH2ADjQJF4duh-Q7RjweaXjlMLqCnEopHcLoq2URCAE/pub?gid=863959084&single=true&output=csv",
  cacheKey: "tt.overridesCache.v1",
  map: {
    "מנחה גדולה ער\"ש": "friday.minchaGedola",
    "שיר השירים":        "friday.shirHashirim",
    "הדלקת נרות":        "friday.candleLighting",
    "שחרית":             "shabbat.shacharit",
    "קידוש קהילתי":      "shabbat.kiddush",
    "שיעור שבת":         "shabbat.shiur",
    "מנחה יום שבת":      "shabbat.mincha",
    "סעודה שלישית":      "shabbat.seudahShlishit",
    "מוצאי שבת":         "motzaei.motzaeiShabbat",
    "ר\"ת":              "motzaei.rabbeinuTam",
    "הודעה מיוחדת":      "announcement.text",
    // Weekday times (end of the sheet)
    "שחרית א׳–ה׳":       "weekday.shacharitWeekday",
    "שחרית יום ו׳":      "weekday.shacharitFriday",
    "מנחה וערבית א׳–ה׳": "weekday.minchaMaariv",
    "מנחה צום":          "weekday.minchaTzom",
    // Dedications (free text; blank = not shown)
    "הקדשת הקידוש":      "sponsors.kiddush",
    "הקדשת סעודה שלישית": "sponsors.seudah"
    // Note: "מנחה וקבלת שבת" / "שקיעה" / "תוספת" have no matching field here —
    // the printed timetable shows מנחה-ער״ש from the candle-lighting time.
  },
  flags: {
    "ברכת הלבנה במוצ\"ש": "flags.birkatHalevana"
  },
  /* Font + color per free-text box. The cell value may be a key
     (classic/simple/bold, navy/bronze/red/black) or its Hebrew label
     (קלאסי/פשוט/מודגש, כחול/ברונזה/אדום/שחור); blank = use the default. */
  styles: {
    "גופן הודעה":          "announcement.font",
    "צבע הודעה":           "announcement.color",
    "גופן הקדשת קידוש":    "sponsors.kiddushFont",
    "צבע הקדשת קידוש":     "sponsors.kiddushColor",
    "גופן הקדשת סעודה":    "sponsors.seudahFont",
    "צבע הקדשת סעודה":     "sponsors.seudahColor"
  }
};

/* ---------------------------------------------------------------------
   2b. CHAG TAB — next Yom Tov / special day (shared with the TV board).
   When the chag falls within `withinDays` of the shown Shabbat, a small
   "חג הקרוב" line is added to the sheet with its times (non-empty rows).
   `rows`: tab label (col A) → short name shown on the sheet.
   --------------------------------------------------------------------- */
TT.CHAG_CONFIG = {
  enabled: true,
  sheetName: "Chag",                 // same spreadsheetId as SHEET_CONFIG
  cacheKey: "tt.chagCache.v1",
  withinDays: 14,
  rows: [
    ["הדלקת נרות",     "הדלקת נרות"],
    ["מנחה ערב חג",    "מנחה ע\"ח"],
    ["ערבית ליל חג",   "ערבית"],
    ["שחרית",          "שחרית"],
    ["מוסף",           "מוסף"],
    ["מנחה",           "מנחה"],
    ["ערבית מוצאי חג", "ערבית מוצ\"ח"],
    ["צאת החג",        "צאת החג"]
  ]
};

/* ---------------------------------------------------------------------
   2b. TORANIM — Kiddush duty roster, read from the synagogue website.
   Each Shabbat's names are matched by date and shown under the
   Kiddush row. The names are one editable field per week.
   --------------------------------------------------------------------- */
TT.TORANIM_CONFIG = {
  enabled: true,
  url: "https://talsal.github.io/yosef-ly-synagogue/toranim/",
  attachTo: "shabbat.kiddush",       // the row it belongs to
  inline: true,                      // true: on the same line, after the label; false: a line underneath
  template: "(תורנים: {names})",     // {names} → "דן א׳ ואורן ס׳"
  joiner: " ו",                      // between the names
  fieldLabel: "תורנים"
};

/* ---------------------------------------------------------------------
   3. SHUL
   --------------------------------------------------------------------- */
TT.SHUL_CONFIG = {
  shulName: { line1: "בית הכנסת", line2: "יוסף-לי" },

  // Text on the stone plaque in the Aron Kodesh (one word per line)
  plaqueLines: ["שויתי", "ה׳", "לנגדי", "תמיד"],

  /* Optional picture for the top of the poster (Aron Kodesh / windows),
     used instead of the drawn one. Use the largest version you have —
     at least 1000px wide — or it will look blurry.
     cropHeight: "auto" = a tall picture (a whole poster) is cropped to its
     top part, a wide one (just the header) is used whole;
     or a number: 1 = whole picture, 0.3 = top 30%.
     A picture chosen in the editor ("בחירת תמונת כותרת") replaces this.
     If nothing is available, the drawn version is used.             */
  topImage: { src: "assets/top.jpg", cropHeight: "auto", autoCropTop: 0.27 },

  // Optional logo beside the header (path or URL). Leave "" for none.
  logo: { src: "", alt: "" },

  footer: {
    title: "ברכת שבת שלום",
    line: "רב הקהילה והוועד"        // set to "" to hide
  },

  showDates: true,                  // Hebrew + civil date under the Parasha
  stripLeadingZero: true,           // "08:00" → "8:00"

  /* Services that are NOT in the Sheet. Each one becomes a row in its
     section and can be changed per week in the editor.
     section:  "friday" | "shabbat" | "weekday"
     layoutSection: optional — show the row in another LAYOUT section
                    (e.g. "shiurimShabbat" on page 2) instead of `section`
     time:     a time, or text: "…" for a line without a time
     optional: true → the editor shows an on/off switch for the week
     editorLabel: optional — a different name in the editor panel only  */
  fixedServices: [
    // placeholder: empty by default (not shown); type a time in the editor for the weeks it's held
    { key: "minchaGedola", section: "friday", label: "מנחה גדולה", editorLabel: "מנחה גדולה ערב שבת", time: "" },
    { key: "shacharit",  section: "shabbat", label: "שחרית",          time: "08:00" },
    { key: "kiddush",    section: "shabbat", label: "קידוש קהילתי",   time: "10:30" },

    { key: "shacharitWeekday", section: "weekday", label: "שחרית ימים א׳–ה׳", text: "07:00" },   // text field: a time, optionally with a note, e.g. "07:00 (הודו)"
    { key: "shacharitFriday",  section: "weekday", label: "שחרית יום ו׳",      time: "07:30" },
    { key: "minchaTzom",       section: "weekday", label: "מנחה צום (יום א׳)",   time: "" }
  ],

  /* Font and color choices offered next to the free-text boxes
     (the announcement and the Kiddush dedication).                     */
  textStyles: {
    fonts: [
      { key: "classic", label: "קלאסי", family: "var(--font-body)" },
      { key: "simple",  label: "פשוט",  family: "\"Assistant\", sans-serif" },
      { key: "bold",    label: "מודגש", family: "\"Secular One\", \"Assistant\", sans-serif" }
    ],
    colors: [
      { key: "navy",   label: "כחול",   value: "#10284a" },
      { key: "bronze", label: "ברונזה", value: "#4a2c05" },
      { key: "red",    label: "אדום",   value: "#9b1c1c" },
      { key: "black",  label: "שחור",   value: "#1a1a1a" }
    ]
  },

  /* Free-text announcement for a given Shabbat (empty = not shown).
     Shown in a frame just above the closing blessing.                  */
  announcement: { label: "הודעה מיוחדת (טקסט חופשי)", defaultFont: "classic", defaultColor: "navy" },

  /* Per-week checkboxes (off by default). When ticked for a Shabbat, the
     row `row` in section `section` shows `labelWhenOn` instead.        */
  flags: [
    { key: "birkatHalevana", label: "ברכת הלבנה במוצאי שבת",
      section: "shabbat", row: "motzaei.motzaeiShabbat",
      labelWhenOn: "ערבית מוצאי שבת + ברכת הלבנה" }
  ],

  /* Sponsorship slots: empty by default. Type a name in the editor for a
     given week and the line appears under the matching row.            */
  sponsors: [
    // the full line is typed in the editor (no fixed prefix); font/color can be chosen per week
    { key: "kiddush", label: "הקדשת הקידוש (הטקסט המלא)", template: "{name}", attachTo: "shabbat.kiddush",
      styled: { defaultFont: "classic", defaultColor: "bronze" },
      placeholder: "למשל: הקידוש נתרם ע״י משפחת כהן לע״נ…" },
    { key: "seudah", label: "הקדשת הסעודה השלישית (הטקסט המלא)", template: "{name}", attachTo: "shabbat.seudahShlishit",
      styled: { defaultFont: "classic", defaultColor: "bronze" },
      placeholder: "למשל: ס. שלישית נתרמה ע״י משפחת כהן…" }
  ]
};

/* ---------------------------------------------------------------------
   4. LAYOUT
   Section types:
     "highlight" – big time blocks on both sides of the Parasha title
                   (side: "right" or "left"). A row may have an `extra`
                   value shown underneath, e.g. "(ר״ת 19:27)".
     "list"      – a navy section badge followed by timed rows
   "info"      – compact "label: value" lines (weekday times);
                 position: "afterFooter" (very end) or "beforeFooter"
   A row shows the value of `value` ("group.key"). Optional extras:
     also: { label, value, fallbackLabel } – a second item on the same line,
           e.g. "שיר השירים · מנחה 17:57" (if the main value is empty,
           the row shows fallbackLabel + the second time instead)
     note: { prefix, value, above } – a small extra line inside the row
           (above: true → the extra line is on top; the time stays level
           with the main label)
   Fixed services not
   listed in a section are added to the section with their id.
   Rows with no value are hidden.
   sortByTime: rows inside a list section are ordered by time.
   --------------------------------------------------------------------- */
TT.LAYOUT = {
  sections: [
    {
      id: "entry", type: "highlight", side: "right",
      rows: [
        { label: "הדלקת נרות", value: "friday.candleLighting" }
      ]
    },
    {
      id: "exit", type: "highlight", side: "left",
      rows: [
        { label: "צאת שבת", value: "motzaei.motzaeiShabbat",
          extra: { label: "ר״ת", value: "motzaei.rabbeinuTam" } }
        // { label: "צאת הכוכבים", value: "motzaei.tzeitHakochavim" },
      ]
    },
    {
      id: "friday", type: "list", title: "ליל שבת", sortByTime: true,
      rows: [
        { label: "שיר השירים", value: "friday.shirHashirim",
          also: { label: "מנחה", value: "friday.candleLighting", fallbackLabel: "מנחה ערב שבת" } }
      ]
    },
    {
      id: "shabbat", type: "list", title: "שבת", sortByTime: true,
      rows: [
        { label: "מנחה של שבת",       value: "shabbat.mincha" },
        { label: "סעודה שלישית",      value: "shabbat.seudahShlishit" },
        { label: "ערבית מוצאי שבת קודש", value: "motzaei.motzaeiShabbat" }
      ]
    },
    {
      id: "weekday", type: "list", title: "ימות החול",
      rows: [
        { label: "שחרית א׳–ה׳",  value: "weekday.shacharitWeekday" },
        { label: "שחרית יום ו׳", value: "weekday.shacharitFriday" },
        { label: "מנחה וערבית צמודים א׳–ה׳", value: "weekday.minchaMaariv" }
      ]
    }
  ]
};

/* ---------------------------------------------------------------------
   5. PAGE 2 — SHIURIM
   Weekday shiurim are read from the Sheet's "שיעורים" tab
   (columns: שם, שעה, יום, Disabled?). Rows marked Disabled, or with no
   name, are skipped. Day "א"…"ו" is shown as "יום א׳"…; any other text
   (e.g. "כל יום", "לאחר ערבית") is shown as written.
   The Shabbat shiurim section lists the rows below plus every fixed
   service with layoutSection: "shiurimShabbat".
   --------------------------------------------------------------------- */
TT.SHIURIM_CONFIG = {
  enabled: true,
  sheetName: "שיעורים",
  // timeWords: optional text column for shiurim without a fixed time ("לאחר ערבית"),
  //   or the name of an Everyday column (e.g. "שיעור שבת") to take that week's time from it.
  // (Text typed into the שעה column itself is dropped by Google, because that column holds times.)
  columns: { name: "שם", time: "שעה", day: "יום", disabled: "Disabled", timeWords: "זמן במילים" },
  pageTitle: "לוח שיעורים",
  fridayTitle: "יום ו׳",
  weekTitle: "במהלך השבוע",
  // how a time given in words ("אחרי ערבית") is shown:
  //   "line"   – on the same line, in a widened time slot (saves height)
  //   "above"  – on its own line above the shiur's name (roomier, costs height)
  wordsStyle: "line",
  disclaimer: "ייתכנו שינויים בזמנים ובקיום השיעורים.",   // small line above the blessing ("" = none)
  footerLine: ""                                            // line under the blessing on page 2 ("" = none)
};

TT.LAYOUT_SHIURIM = {
  sections: [
    {
      id: "shiurimShabbat", type: "list", title: "שבת", sortByTime: true,
      rows: [
        { label: "שיעור שבת", value: "shabbat.shiur" }
      ]
    }
    // the weekday shiurim section is added automatically from the Sheet
  ]
};
