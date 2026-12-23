/**
 * Make A Wish 2026 — Wish Wall feed (same Apps Script project as Code.gs)
 *
 *   GET .../exec?action=wall
 *   → { ok: true, updatedAt, letters: [ { id, from, to, meta, house, unit, body } ] }
 *   → { ok: false, code: 'NOT_OPEN' | 'ERROR' }
 *
 * Only rows where HR has filled the display column (WALL.DISPLAY_HEADER) are published.
 * Blank cell = the letter stays off the wall. The text in that cell is what people read.
 *
 * Privacy: never returns Submission ID (it is the key for Mở khóa điều ước), email, phone,
 * gift or reason. Fields are built only from the allow-listed columns below.
 */

var WALL = {
  // Responses spreadsheet. Blank = the Sheet this script is attached to (Extensions → Apps Script).
  SPREADSHEET_ID: '1nzILCeuPCfiJKc52CdyLdLMvhZuRZbJ5B1GIdySPdcs',

  // Header of the column HR fills with the text to show (exact header text, case-insensitive).
  DISPLAY_HEADER: 'Nội dung hiển thị',

  // Optional: refuse the feed before this moment (Vietnam time). Blank = always on.
  // The website has its own opening time in assets/js/config.js (wishWallOpenAt).
  OPEN_AT: '',

  // Seconds the whole feed is cached. New / edited display text shows up within this time.
  CACHE_SECONDS: 300,

  // Text shown on "to" for letters a person wrote to themselves.
  SELF_LABEL: 'Chính mình',

  // Highlight (23/12): checkbox column; ticked letters are shown first on the wall
  // (website orders them 2 South → 1 North, from wallHighlightFrom in assets/js/config.js).
  HIGHLIGHT_HEADER: 'Highlight',

  // Region per wish: the responses sheet's own "Region" column (North / South) first.
  // Blank there → fallback tab: wish code (= Submission ID) in REGION_KEY_COLUMN,
  // "South" / "North" under the header REGION_HEADER (searched in the first 6 rows).
  REGION_SHEET: 'Total ACFC + VFBS',
  REGION_HEADER: 'Region',
  REGION_KEY_COLUMN: 1
};

function regionMap_(ss) {
  var map = {}, sh = ss.getSheetByName(WALL.REGION_SHEET);
  if (!sh || sh.getLastRow() < 2) return map;
  var v = sh.getRange(1, 1, sh.getLastRow(), Math.min(sh.getLastColumn(), 40)).getDisplayValues();
  var rCol = -1, hRow = -1, want = WALL.REGION_HEADER.trim().toLowerCase();
  for (var r = 0; r < Math.min(6, v.length) && rCol < 0; r++)
    for (var c = 0; c < v[r].length; c++) if (String(v[r][c]).trim().toLowerCase() === want) { rCol = c; hRow = r; break; }
  if (rCol < 0) return map;
  for (r = hRow + 1; r < v.length; r++) {
    var code = String(v[r][WALL.REGION_KEY_COLUMN - 1] || '').trim(), reg = String(v[r][rCol] || '').trim().toLowerCase();
    if (!code || !reg) continue;
    map[code] = normRegion_(reg);
  }
  return map;
}
function normRegion_(v) {
  v = String(v || '').trim().toLowerCase();
  return /south|nam/.test(v) ? 'South' : (/north|bắc|bac/.test(v) ? 'North' : '');
}


// ---------- Standalone helpers (Wall.gs does not depend on anything in Code.gs) ----------
var WALL_FIELDS = {
  key:           'submission id',
  senderName:    'gọi bạn là gì',
  house:         'thuộc nhà nào',
  unit:          'khối',
  senderStore:   'tại cửa hàng nào',
  senderDept:    'tại phòng ban nào',
  senderLegacy:  'phòng ban/',
  recipientType: 'dành điều ước này cho ai',
  recipientName: 'đó là ai',
  recipientTeam: 'ở team hay cửa hàng nào vậy'
};
function wallColumns_(headers) {
  var cols = {}, lower = headers.map(function (h) { return String(h).toLowerCase(); });
  Object.keys(WALL_FIELDS).forEach(function (name) {
    for (var i = 0; i < lower.length; i++) if (lower[i].indexOf(WALL_FIELDS[name]) !== -1) { cols[name] = i; break; }
  });
  return cols;
}
function wallSheet_() {
  var id = WALL.SPREADSHEET_ID || (typeof CONFIG !== 'undefined' && CONFIG.SPREADSHEET_ID) || '';
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('No spreadsheet: fill WALL.SPREADSHEET_ID in Wall.gs');
  var tabs = ss.getSheets();
  for (var i = 0; i < tabs.length; i++) {
    var lc = tabs[i].getLastColumn(); if (lc < 1) continue;
    var h = tabs[i].getRange(1, 1, 1, lc).getDisplayValues()[0];
    if (h.some(function (x) { return String(x).toLowerCase().indexOf('submission id') !== -1; })) return tabs[i];
  }
  throw new Error('No tab with a "Submission ID" column found.');
}
function wallJson_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function wallResponse_() {
  try {
    if (WALL.OPEN_AT && Date.now() < Date.parse(WALL.OPEN_AT)) return wallJson_({ ok: false, code: 'NOT_OPEN' });
    var cached = wallCacheGet_();
    if (cached) return ContentService.createTextOutput(cached).setMimeType(ContentService.MimeType.JSON);
    var body = JSON.stringify({ ok: true, updatedAt: new Date().toISOString(), letters: buildWall_() });
    wallCachePut_(body);
    return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    console.error(err);
    return wallJson_({ ok: false, code: 'ERROR' });
  }
}

function buildWall_() {
  var sheet = wallSheet_();
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < 2) return [];
  var values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  var headers = values[0];
  var cols = wallColumns_(headers);

  var want = WALL.DISPLAY_HEADER.trim().toLowerCase(), dCol = -1;
  for (var i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim().toLowerCase() === want) { dCol = i; break; }
  }
  if (dCol < 0) throw new Error('Column "' + WALL.DISPLAY_HEADER + '" not found. Add it to the sheet or change WALL.DISPLAY_HEADER.');

  var hCol = -1, wantH = WALL.HIGHLIGHT_HEADER.trim().toLowerCase();
  for (var h = 0; h < headers.length; h++) if (String(headers[h]).trim().toLowerCase() === wantH) { hCol = h; break; }
  var rCol = -1, wantR = WALL.REGION_HEADER.trim().toLowerCase();
  for (var q = 0; q < headers.length; q++) if (String(headers[q]).trim().toLowerCase() === wantR) { rCol = q; break; }
  var regions = hCol >= 0 ? regionMap_(sheet.getParent()) : {};

  var get = function (row, name) { return cols[name] == null ? '' : String(row[cols[name]] || '').trim(); };
  var out = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var text = String(row[dCol] || '').trim();
    if (!text) continue;                         // not approved → not shown

    var type = get(row, 'recipientType').toLowerCase();
    var self = type.indexOf('bản thân') !== -1;
    var senderWhere = get(row, 'senderDept') || get(row, 'senderStore') || get(row, 'senderLegacy');

    out.push({
      id: r + 1,                                 // sheet row number: stable, reveals nothing
      from: get(row, 'senderName') || 'Một người đồng nghiệp',
      to: self ? WALL.SELF_LABEL : (get(row, 'recipientName') || 'Một người đặc biệt'),
      meta: self ? senderWhere : get(row, 'recipientTeam'),
      house: get(row, 'house'),                  // ACFC / VFBS (sender) → filter chips
      unit: get(row, 'unit'),                    // Office / Store (sender) → filter chips
      body: text,
      hl: hCol >= 0 && String(row[hCol]).trim().toUpperCase() === 'TRUE',   // Highlight ticked
      region: (rCol >= 0 && normRegion_(row[rCol])) || regions[get(row, 'key')] || ''   // South / North / ''
    });
  }
  return out;
}

/* CacheService keeps at most 100 KB per key, so the feed is stored in pieces. */
function wallCachePut_(str) {
  var cache = CacheService.getScriptCache(), size = 25000, parts = {}, n = Math.ceil(str.length / size);
  for (var i = 0; i < n; i++) parts['wall:' + i] = str.substr(i * size, size);
  parts['wall:n'] = String(n);
  try { cache.putAll(parts, WALL.CACHE_SECONDS); } catch (e) { console.warn('wall cache skipped: ' + e); }
}
function wallCacheGet_() {
  var cache = CacheService.getScriptCache(), n = Number(cache.get('wall:n') || 0);
  if (!n) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push('wall:' + i);
  var got = cache.getAll(keys), s = '';
  for (var j = 0; j < n; j++) { if (got[keys[j]] == null) return null; s += got[keys[j]]; }
  return s;
}

// ---------- HELPERS (run from the editor) ----------

/** Shows what the wall would publish right now (first 5 letters) and clears the cache. */
function testWall() {
  CacheService.getScriptCache().remove('wall:n');
  var letters = buildWall_();
  console.log(letters.length + ' letter(s) would be shown.');
  var hl = letters.filter(function (l) { return l.hl; });
  console.log('Highlight: ' + hl.length + ' (South ' + hl.filter(function (l) { return l.region === 'South'; }).length +
    ', North ' + hl.filter(function (l) { return l.region === 'North'; }).length +
    ', no region ' + hl.filter(function (l) { return !l.region; }).length + ' → shown after the South/North sequence)');
  console.log(JSON.stringify(letters.slice(0, 5), null, 2));
}

/** Run after editing many display cells if you want them on the wall immediately. */
function clearWallCache() {
  CacheService.getScriptCache().remove('wall:n');
  console.log('Wall cache cleared.');
}
