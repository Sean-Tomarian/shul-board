# לוח זמנים לשבת — Shabbat Timetable Generator

Standalone HTML app. It reads the **"Everyday"** tab of the Google Sheet, builds the
weekly Shabbat timetable, lets you override individual values per week, and prints or
saves it as an A4 PDF. It is not connected to the digital board.

## Run

Double-click `index.html` (or the desktop shortcut "לוח זמנים לשבת"). No server needed:
the Sheet is read via Google's JSONP endpoint, and the header picture comes from
`assets/top-image.js`. After replacing `assets/top.png`, run `update-header-image.bat`.

### WhatsApp

"העתקת תמונה לוואטסאפ" copies the WhatsApp version (1080×1920) to the clipboard.
Paste it into WhatsApp Desktop/Web with Ctrl+V. "שמירת תמונה" saves the same picture to
Downloads. Don't send a screenshot of the screen: it is much smaller and WhatsApp
compresses it further.

Optionally, serve the folder:

```
python -m http.server 5180
```

Then open http://localhost:5180

URL options: `?date=2026-09-19`, `&mode=display`, `&csv=test/everyday-export.csv`
(the last one loads a CSV file instead of the Sheet, for testing).

## Connecting the Google Sheet

`js/config.js` → `SHEET_CONFIG`. Choose one:

| Option | What to do | Sheet stays private? |
|---|---|---|
| Link sharing (simplest) | Share → General access → *Anyone with the link → Viewer*. Nothing else to change. | No (view-only by link) |
| Apps Script (recommended for private) | Follow `apps-script/Code.gs`, then paste the web-app URL into `appsScriptUrl`. | Yes |
| Publish to web | File → Share → Publish to web → tab *Everyday* → CSV, then paste the URL into `csvUrl`. | No |
| Manual | File → Download → CSV (while on the Everyday tab), then use **"טעינת קובץ CSV"** in the app. | Yes |

No API keys or credentials are used anywhere. The last good load is cached in the
browser, so the app still works offline.

## Pipeline

```
sheet-provider.js     raw table (CSV / Apps Script)
sheet-normalizer.js   finds the header row, matches Shabbat + Friday rows by DATE,
                      cleans values (blank / 0 / 0:00 → no value)
model.js              + fixed services → defaults
overrides.js          + per-week localStorage overrides → final model
model.js              + LAYOUT → render model
renderer.js           HTML/SVG poster (knows nothing about the Sheet)
app.js                editor UI, modes, printing
```

## Where things are

| What | Where |
|---|---|
| Google Sheet ID / tab / source | `js/config.js` → `SHEET_CONFIG` |
| Which Sheet columns are used | `js/config.js` → `SHEET_FIELDS` |
| Shul name, plaque text, logo, footer, fixed services | `js/config.js` → `SHUL_CONFIG` |
| Rows and sections on the poster | `js/config.js` → `LAYOUT` |
| Colors and fonts | `css/theme.css` (fonts are loaded in `index.html`) |
| Poster geometry | `css/poster.css`, `js/renderer.js` |

### Add a timetable row

* **From the Sheet:** add the column to `SHEET_FIELDS`
  (e.g. `{ group: "shabbat", key: "shkiah", day: "shabbat", column: "שקיעה", label: "שקיעה" }`),
  then add `{ label: "שקיעה", value: "shabbat.shkiah" }` to a section in `LAYOUT`.
* **Fixed time (not in the Sheet):** add an entry to `SHUL_CONFIG.fixedServices`
  (e.g. `{ key: "shiurBoker", section: "shabbat", label: "שיעור בוקר", time: "07:15" }`).

List sections are sorted by time automatically.

### Overrides

Overrides are stored in `localStorage` under `tt.overrides.v1`, keyed by Shabbat date:
`{ "2026-09-19": { "shabbat.mincha": "18:20" } }`. They never touch the Sheet.
Clearing a field hides that row for that week only. ↺ resets one value, and
"איפוס כל השינויים" resets the whole week. Overrides are per browser: if you edit on
another computer, it won't see them.

### Formats

The top bar switches between **A4 להדפסה** (1055×1491, prints on one A4 page) and
**וואטסאפ** (1055×1876 = 9:16 phone screen, wider board, bigger times). "שמירה כתמונה"
saves the current format as a PNG (1080 px wide; WhatsApp = 1080×1920).
Rows shrink automatically when a week has many lines.

### Optional shiurim, sponsors, weekday lines

* `fixedServices` with `optional: true` (שיעור חכם רונן / ינון) get an on/off switch
  ("השבוע") in the editor. Off = the line is hidden for that Shabbat only.
* `SHUL_CONFIG.sponsors`: kiddush / seudah shlishit slots. Type a name for a week and
  "הקידוש נתרם ע״י …" appears under that row. Leave it empty and nothing is shown.
  The Sheet's *Sponsorship* text for that Shabbat is shown in the editor for reference.
* The weekday lines at the very end come from the `weekday` section in `LAYOUT`.
  *מנחה וערבית צמודים* is read from the Sheet's **מנחה יום חול** column on the
  **Thursday after** the selected Shabbat (the coming week).

### Page 2: שיעורים

The top bar switches between **דף 1 · זמנים** and **דף 2 · שיעורים**. Page 2 has two parts:

* **שבת**: `שיעור שבת` (from the Everyday tab), the fixed services with
  `layoutSection: "shiurimShabbat"` (חכם רונן, חכם ינון), and any row from the
  שיעורים tab whose day is ש / ז / שבת.
* **במהלך השבוע**: the other rows of the Sheet's **שיעורים** tab (שם, שעה, יום,
  Disabled?), sorted by day and then time. Rows marked Disabled, or without a name,
  are skipped.

Page 2's order is יום ו׳, then שבת, then Sunday through Thursday, each by time.
A shiur with no fixed time can have words in the **שעה** column, e.g. "לאחר ערבית" or
"בין מנחה לערבית". The words are shown in the time column, and the shiur is placed right
after the prayer it names, using that week's time for that prayer:
* **Friday:** שחרית, שיר השירים, מנחה/ערבית/קבלת שבת
* **Shabbat:** שחרית, קידוש, מנחה, סעודה, ערבית/מוצ״ש
* **Weekdays:** שחרית, מנחה/ערבית

Words that don't name a prayer go to the end of the day.

To add or remove a shiur, edit the tab. For one week only, use the editor's
"שיעורים במהלך השבוע — דף 2" section, which has a time box and an on/off switch per
shiur. Copy and save act on the page shown. Print/PDF always outputs both pages.

### Print / PDF

"הדפסה" prints one A4 page. "שמירה כ-PDF" opens the same dialog with a suggested file
name: choose *Save as PDF*. In Chrome/Edge, turn on *Background graphics* if the
dialog shows that option.
