/**
 * Zhú (竹) · Learn Chinese · Google Apps Script backend
 * ------------------------------------------------------------------
 * Reads every content tab of the "chinese db" Google Sheet and returns it
 * as JSON. Columns are matched by their header in row 1, so you can
 * reorder columns or add new rows freely.
 *
 * Writes go ONLY to the Progress tab (one row per learner).
 *
 * Setup:
 *  1. Open the "chinese db" sheet > Extensions > Apps Script.
 *  2. Paste this file into Code.gs and save.
 *  3. Deploy > New deployment > Web app.
 *       Execute as: Me    Who has access: Anyone
 *  4. Copy the web app URL into js/config.js (API_URL).
 */

var SPREADSHEET_ID = '1pdFvSHBSFHWkCjANgxx-QCF1h6aqtUNcNUAIF9KxVEU';
var CONTENT_TABS = ['Lessons', 'Tones', 'Pinyin', 'Characters', 'Vocabulary', 'Phrases', 'Grammar', 'Dialogues'];
var NUMBER_COLUMNS = { unit: true, order: true, tone: true, strokes: true, turn: true };
var PROGRESS_TAB = 'Progress';

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
}

function readTab_(sheet) {
  if (!sheet) return [];
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  var values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var obj = {}, has = false;
    for (var c = 0; c < headers.length; c++) {
      var key = headers[c];
      if (!key) continue;
      var v = String(values[r][c] == null ? '' : values[r][c]).trim();
      if (v !== '') has = true;
      obj[key] = NUMBER_COLUMNS[key] && v !== '' && !isNaN(Number(v)) ? Number(v) : v;
    }
    if (has) rows.push(obj);
  }
  return rows;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'course';
  var ss = ss_();
  if (action === 'progress') {
    var id = e.parameter.learner_id || '';
    var row = findProgressRow_(ss, id);
    return json_({ ok: true, progress_json: row ? row.json : '' });
  }
  var data = {};
  CONTENT_TABS.forEach(function (name) { data[name] = readTab_(ss.getSheetByName(name)); });
  return json_({ ok: true, updated: new Date().toISOString(), data: data });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action !== 'saveProgress' || !body.learner_id) return json_({ ok: false, error: 'bad request' });
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var ss = ss_();
      var sheet = ss.getSheetByName(PROGRESS_TAB) || ss.insertSheet(PROGRESS_TAB);
      if (sheet.getLastRow() === 0) sheet.appendRow(['updated_at', 'learner_id', 'progress_json']);
      var found = findProgressRow_(ss, body.learner_id);
      var values = [[new Date().toISOString(), body.learner_id, String(body.progress_json || '')]];
      if (found) sheet.getRange(found.row, 1, 1, 3).setValues(values);
      else sheet.getRange(sheet.getLastRow() + 1, 1, 1, 3).setValues(values);
    } finally {
      lock.releaseLock();
    }
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function findProgressRow_(ss, learnerId) {
  var sheet = ss.getSheetByName(PROGRESS_TAB);
  if (!sheet || sheet.getLastRow() < 2) return null;
  var vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][1]) === String(learnerId)) return { row: i + 2, json: vals[i][2] };
  }
  return null;
}
