/**
 * Apps Script web app for the synagogue timetable + TV board.
 *
 *  doGet  — read a whitelisted tab (used by the timetable to read "Everyday"
 *           while the spreadsheet stays private). Read-only.
 *  doPost — write the resolved schedule rows that the TV board renders, into
 *           a "Board" tab. Protected by a shared secret so only our app can write.
 *
 * Setup (once):
 *   1. Open the spreadsheet → Extensions → Apps Script.
 *   2. Paste this file (replace what's there), Save.
 *   3. Change SECRET below to your own random string (keep it private).
 *   4. Deploy → New deployment → type "Web app"
 *        Execute as:      Me
 *        Who has access:  Anyone
 *   5. Copy the Web app URL — it goes into the timetable app's config
 *      (SHEET_CONFIG.boardPushUrl) and the SECRET into SHEET_CONFIG.boardSecret.
 *   After any edit to this file you must Deploy → Manage deployments → Edit →
 *   Version: "New version" for it to take effect.
 */

const ALLOWED_TABS = ["Everyday", "TVBoard"];
const BOARD_TAB = "TVBoard";   // the board reads this tab; must NOT be your existing "Board" tab
const SECRET = "CHANGE-ME-to-a-random-string";   // ← set your own; must match the app's boardSecret

function doGet(e) {
  const name = (e && e.parameter && e.parameter.sheet) || "Everyday";
  if (ALLOWED_TABS.indexOf(name) === -1) return json_({ error: "tab not allowed" });
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) return json_({ error: "tab not found: " + name });
  return json_(sheet.getDataRange().getDisplayValues());
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.secret !== SECRET) return json_({ error: "bad secret" });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(BOARD_TAB);
    if (!sh) sh = ss.insertSheet(BOARD_TAB);

    const header = ["scope", "section", "name", "time", "order", "forDate"];
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const data = [header].concat(rows.map(function (r) {
      const a = (r || []).slice(0, 6);
      while (a.length < 6) a.push("");
      return a.map(function (v) { return v == null ? "" : String(v); });
    }));

    sh.clearContents();
    sh.getRange(1, 1, data.length, header.length).setValues(data);
    return json_({ ok: true, wrote: rows.length });
  } catch (err) {
    return json_({ error: String(err) });
  }
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
