/**
 * Seed Collection scoreboard backend  (contract v1.4, 2026-12-20: every score change is one row in the Ledger tab)
 * Google Sheet "Groupings & Points 2026" + this Apps Script web app.
 *
 * Paste this whole file into Extensions > Apps Script of the Sheet (a bound script).
 * One-time setup (see README.md): type the accounts and PINs into the Users tab, run applyPins() (menu Camp),
 * run checkSetup(), then Deploy > New deployment > Web app (Execute as: Me, Access: Anyone).
 *
 * The web app is the ONLY thing that touches the Sheet. Every action except signIn needs a token.
 * Transport: POST, text/plain body = JSON {action, token, requestId, ...}. Replies are HTTP 200:
 *   {ok:true, data}  or  {ok:false, error:{code, message, ...}}
 */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
var CONFIG = {
  SPREADSHEET_ID: '',          // leave '' for a script bound to the Sheet
  LOCK_WAIT_MS: 8000,          // wait for the script lock before answering BUSY
  SESSION_CACHE_S: 60,         // session check cache for read-only calls (getLive etc.)
  STANDINGS_CACHE_S: 10,
  CONFIG_CACHE_S: 300,
  PIN_ROUNDS: 300,             // hash stretching rounds
  REQUEST_CACHE_S: 21600,      // 6 h, the CacheService maximum
  MAX_LIVE_EVENTS: 10
};

var FRUITS = ['peach', 'strawberry', 'orange'];
var RETIRED_ACTIONS = ['getHands', 'drawHand', 'overwriteCard', 'getRound', 'chooseCard', 'submitRound'];

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
function ApiError(code, message, extra) {
  this.code = code;
  this.message = message;
  this.extra = extra || {};
}
function conflict_(reason, message, extra) {
  var e = new ApiError('CONFLICT', message, extra);
  e.extra.reason = reason;
  return e;
}
function bad_(message) { return new ApiError('VALIDATION', message); }

// ---------------------------------------------------------------------------
// Web app entry points
// ---------------------------------------------------------------------------
function doGet() {
  return json_({ ok: false, error: { code: 'VALIDATION', message: 'Use POST. The public GET was retired.' } });
}

function doPost(e) {
  var out;
  try {
    var req;
    try {
      req = JSON.parse((e && e.postData && e.postData.contents) || '');
    } catch (err) {
      throw bad_('Body must be a JSON string');
    }
    if (!req || typeof req !== 'object' || typeof req.action !== 'string') throw bad_('action is required');
    out = { ok: true, data: route_(req) };
    if (out.data && out.data.__replayed) {
      delete out.data.__replayed;
      out.replayed = true;
      out.data.replayed = true;
    }
  } catch (err) {
    if (err instanceof ApiError) {
      var o = { code: err.code, message: err.message };
      for (var k in err.extra) o[k] = err.extra[k];
      out = { ok: false, error: o };
    } else {
      console.error(err && err.stack ? err.stack : String(err));
      out = { ok: false, error: { code: 'SERVER', message: 'Unexpected server error' } };
    }
  }
  return json_(out);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Simple trigger: a manual edit of Users/Sessions/Settings/Points clears the caches. */
function onEdit(e) {
  try {
    var cache = CacheService.getScriptCache();
    cache.put('authVer', Date.now() + '-' + Math.random(), 21600);
    cache.removeAll(['st', 'cfg']);
  } catch (err) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
var READ_ACTIONS = {
  getConfig: getConfig_,
  getStandings: getStandings_,
  getTally: getTally_,
  getCardDay: getCardDay_,
  getLive: getLive_,
  getFeed: getFeed_
};
var WRITE_ACTIONS = {
  setDay: setDay_,
  awardSeeds: awardSeeds_,
  awardFruits: awardFruits_,
  adjustPoints: adjustPoints_,
  setCardRound: setCardRound_,
  playCard: playCard_,
  undoLast: undoLast_
};

function route_(req) {
  var a = req.action;
  if (a === 'signIn') return signIn_(req);
  if (a === 'signOut') return signOut_(req);
  if (RETIRED_ACTIONS.indexOf(a) >= 0) throw bad_('unknown action: ' + a);
  if (READ_ACTIONS.hasOwnProperty(a)) {
    var u = authenticate_(req.token, false);
    return READ_ACTIONS[a](req, u);
  }
  if (WRITE_ACTIONS.hasOwnProperty(a)) return withWrite_(req, WRITE_ACTIONS[a]);
  throw bad_('unknown action: ' + a);
}

/** Runs a write: fresh auth, requestId idempotency, script lock, audit row, cache invalidation. */
function withWrite_(req, fn) {
  var user = authenticate_(req.token, true);
  var rid = req.requestId;
  if (typeof rid !== 'string' || rid.length < 4 || rid.length > 80) throw bad_('requestId is required (4-80 characters)');
  var cache = CacheService.getScriptCache();
  var hit = cache.get('rq:' + rid);
  if (hit) return replay_(hit);
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(CONFIG.LOCK_WAIT_MS);
  } catch (err) {
    throw new ApiError('BUSY', 'The server is busy, try again');
  }
  try {
    hit = cache.get('rq:' + rid);
    if (hit) return replay_(hit);
    var back = findAuditByRequest_(rid);
    if (back) return replay_(back);
    var res = fn(req, user);                 // {data, audit:{action, tab, key, old, undoOf, note}}
    var data = res.data;
    var a = res.audit || {};
    var payload = JSON.stringify(data);
    audit_(user.username, a.action || req.action, a.tab || '', a.key || '', a.old === undefined ? '' : a.old,
      payload.length > 40000 ? payload.substring(0, 40000) : payload, a.undoOf || '', a.note || '', rid);
    cache.put('rq:' + rid, payload.length < 90000 ? payload : '{}', CONFIG.REQUEST_CACHE_S);
    cache.removeAll(['st', 'cfg']);
    return data;
  } finally {
    lock.releaseLock();
  }
}

function replay_(jsonText) {
  var d;
  try { d = JSON.parse(jsonText); } catch (e) { d = {}; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) d = { value: d };
  d.__replayed = true;
  return d;
}

function findAuditByRequest_(rid) {
  var t = table_('AuditLog');
  for (var i = t.rows.length - 1; i >= 0; i--) {
    if (String(t.rows[i].request_id) === rid) return String(t.rows[i].new_value || '{}');
  }
  return null;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function nowIso_() { return new Date().toISOString(); }

function cellVal_(v) {
  if (v instanceof Date) return v.toISOString();
  return v;
}
function truthy_(v) {
  if (v === true) return true;
  var s = String(v).trim().toUpperCase();
  return s === 'TRUE' || s === 'YES' || s === '1';
}
function num_(v) {
  if (v === '' || v === null || v === undefined) return 0;
  var n = Number(v);
  return isNaN(n) ? 0 : n;
}
function isInt_(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }
function int_(v, field, opts) {
  opts = opts || {};
  if (!isInt_(v)) throw bad_(field + ' must be a whole number');
  if (opts.nonZero && v === 0) throw bad_(field + ' must be a non-zero whole number');
  if (opts.min !== undefined && v < opts.min) throw bad_(field + ' must be at least ' + opts.min);
  if (opts.max !== undefined && v > opts.max) throw bad_(field + ' must be at most ' + opts.max);
  return v;
}
function str_(v, field, min, max) {
  if (typeof v !== 'string') throw bad_(field + ' is required');
  var s = v.trim();
  if (s.length < min || s.length > max) throw bad_(field + ' must be ' + min + '-' + max + ' characters');
  return s;
}

/** Keeps free text as plain text in Sheets (no formulas, no auto date or number parsing). */
function prep_(v) {
  if (typeof v === 'string' && v.length && /^[=+\-@\d]/.test(v)) return "'" + v;
  return v === undefined || v === null ? '' : v;
}

function ss_() {
  return CONFIG.SPREADSHEET_ID ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}
function sheet_(name) {
  var s = ss_().getSheetByName(name);
  if (!s) throw new ApiError('SERVER', 'Missing tab: ' + name);
  return s;
}

/** Reads a tab as objects keyed by header. Rows whose first cell is blank are skipped. */
function table_(name, maxCols, keyHeader) {
  if (name === 'Points' || name === 'Standings') SpreadsheetApp.flush();   // formulas must be up to date
  var sh = sheet_(name);
  var lastRow = sh.getLastRow();
  var lastCol = Math.min(maxCols || sh.getLastColumn(), sh.getLastColumn());
  var t = { sh: sh, name: name, headers: [], idx: {}, rows: [] };
  if (lastRow < 1 || lastCol < 1) return t;
  var vals = sh.getRange(1, 1, lastRow, lastCol).getValues();
  t.headers = vals[0].map(function (h) { return String(h); });
  t.headers.forEach(function (h, i) { if (h !== '' && !(h in t.idx)) t.idx[h] = i; });
  var keyIdx = keyHeader && (keyHeader in t.idx) ? t.idx[keyHeader] : 0;
  for (var r = 1; r < vals.length; r++) {
    if (vals[r][keyIdx] === '' || vals[r][keyIdx] === null) continue;
    var o = { _row: r + 1 };
    for (var c = 0; c < t.headers.length; c++) {
      if (t.headers[c] !== '' && !(t.headers[c] in o)) o[t.headers[c]] = cellVal_(vals[r][c]);
    }
    t.rows.push(o);
  }
  return t;
}

function setCell_(t, rowNum, header, value) {
  if (!(header in t.idx)) throw new ApiError('SERVER', 'Missing column ' + header + ' in ' + t.name);
  var rng = t.sh.getRange(rowNum, t.idx[header] + 1);
  if (value === '' || value === null) rng.clearContent(); else rng.setValue(prep_(value));
}

/** Appends one row by header names. Returns the row number. */
function append_(name, obj) {
  var sh = sheet_(name);
  var lastCol = sh.getLastColumn();
  var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var row = sh.getLastRow() + 1;
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 500);
  var vals = headers.map(function (h) { return obj.hasOwnProperty(h) ? prep_(obj[h]) : ''; });
  sh.getRange(row, 1, 1, lastCol).setValues([vals]);
  return row;
}


// ---------------------------------------------------------------------------
// Ledger: the one list of everything that changes a score (source of truth)
// ---------------------------------------------------------------------------
var LEDGER_COLS = 16;
function ledger_() { return table_('Ledger', LEDGER_COLS, 'tribe_id'); }
function isActive_(r) { return String(r.status) !== 'Voided'; }

/** Appends rows to the Ledger in one write. Each obj uses Ledger header names. Returns the entry ids. */
function ledgerAdd_(list, user, batchId) {
  var sh = sheet_('Ledger');
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var first = sh.getLastRow() + 1;
  if (first + list.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 500);
  var at = nowIso_();
  var ids = [];
  var vals = list.map(function (o, i) {
    var id = 'L' + (first + i);
    ids.push(id);
    var full = {};
    for (var k in o) full[k] = o[k];
    full.entry_id = id; full.timestamp = at; full.status = 'Active'; full.entered_by = user; full.batch_id = batchId;
    return headers.map(function (h) { return full.hasOwnProperty(h) ? prep_(full[h]) : ''; });
  });
  sh.getRange(first, 1, list.length, headers.length).setValues(vals);
  return ids;
}

/** Gives a hand-added row an id (so supersedes can point at it) and returns it. */
function ledgerId_(t, r) {
  if (r.entry_id) return String(r.entry_id);
  var id = 'L' + r._row;
  setCell_(t, r._row, 'entry_id', id);
  r.entry_id = id;
  return id;
}
function ledgerVoid_(t, r) { setCell_(t, r._row, 'status', 'Voided'); r.status = 'Voided'; }
function ledgerRestore_(t, r) { setCell_(t, r._row, 'status', 'Active'); r.status = 'Active'; }

/** Next batch id: the prefix plus the id the coming event will get (every write adds exactly one event). */
function batchId_(prefix) { return prefix + (latestEventId_() + 1); }

function nextId_(prefix, name) {
  var sh = sheet_(name);
  var n = Math.max(sh.getLastRow(), 1);
  return prefix + n;                       // rows are never deleted, so ids stay unique
}

// ---------------------------------------------------------------------------
// Settings (fixed blocks: A:C key/value, E:F tribes, H:J groups, L:N fruit bonuses)
// ---------------------------------------------------------------------------
function settings_() {
  var vals = sheet_('Settings').getRange(1, 1, 40, 14).getValues();
  var s = { kv: {}, tribes: [], groups: [], fruitBonus: {} };
  for (var r = 1; r < vals.length; r++) {
    var row = vals[r];
    if (row[0] !== '') s.kv[String(row[0]).replace(/\s*\(retired\)$/, '')] = row[1];
    if (row[4] !== '') s.tribes.push({ tribeId: String(row[4]), name: String(row[5]) });
    if (row[7] !== '') s.groups.push({ groupId: String(row[7]), tribeId: String(row[8]), name: String(row[9]) });
    if (row[11] !== '') s.fruitBonus[String(row[11]).toLowerCase()] = num_(row[12]);
  }
  return s;
}
function currentDay_(s) { return int_(Number(s.kv.current_day) || 1, 'current_day'); }
function tribeIds_(s) { return s.tribes.map(function (t) { return t.tribeId; }); }
function tribeName_(s, id) {
  for (var i = 0; i < s.tribes.length; i++) if (s.tribes[i].tribeId === id) return s.tribes[i].name;
  return id;
}
function mustTribe_(s, id, field) {
  if (typeof id !== 'string' || tribeIds_(s).indexOf(id) < 0) throw bad_(field + ' is not a known tribe');
  return id;
}
function dayArg_(req, s, field) {
  if (req.day === undefined || req.day === null) return currentDay_(s);
  return int_(req.day, field || 'day', { min: 1, max: 4 });
}

// ---------------------------------------------------------------------------
// Secrets, hashing, sessions
// ---------------------------------------------------------------------------
//var _pepper = null;
var _pepper = null;
function pepper_() {
  if (_pepper) return _pepper;
  _pepper = PropertiesService.getScriptProperties().getProperty('PEPPER');
  if (!_pepper) throw new ApiError('NOT_READY', 'Server is not set up (run applyPins)');
  return _pepper;
}
/** User names ignore case and ALL spaces: "Grace Tan", "gracetan " and "GRACETAN" are the same account. */
function userKey_(u) { return String(u === null || u === undefined ? '' : u).replace(/\s+/g, '').toLowerCase(); }
function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b < 0 ? b + 256 : b)).toString(16)).slice(-2); }).join('');
}
function hmac_(msg) {
  return hex_(Utilities.computeHmacSha256Signature(msg, pepper_()));
}
function hashPin_(pin, salt) {
  var h = hmac_(salt + ':' + pin);
  for (var i = 0; i < CONFIG.PIN_ROUNDS; i++) h = hmac_(h + ':' + salt);
  return h;
}
function hashToken_(token) { return hmac_('token:' + token); }
function newToken_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}
function safeEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function signIn_(req) {
  var username = userKey_(str_(req.username, 'username', 1, 80));   // ignores case and spaces
  if (!username) throw bad_('username is required');
  var pin = typeof req.pin === 'string' ? req.pin : (isInt_(req.pin) ? String(req.pin) : '');
  if (pin.length < 4 || pin.length > 12) throw bad_('pin must be 4-12 characters');
  var device = typeof req.device === 'string' ? req.device.substring(0, 60) : '';
  var lock = LockService.getScriptLock();
  try { lock.waitLock(CONFIG.LOCK_WAIT_MS); } catch (e) { throw new ApiError('BUSY', 'The server is busy, try again'); }
  try {
    var s = settings_();
    var maxTries = Number(s.kv.max_pin_tries) || 10;
    var hours = Number(s.kv.token_hours) || 120;
    var users = table_('Users');
    var u = null;
    users.rows.forEach(function (r) { if (userKey_(r.username) === username) u = r; });
    if (!u) throw new ApiError('UNKNOWN_USER', 'Unknown user');
    if (!truthy_(u.active)) throw new ApiError('FORBIDDEN', 'This account is switched off', { reason: 'SWITCHED_OFF' });
    if (truthy_(u.locked)) throw new ApiError('LOCKED', 'This account is locked. Ask an organizer to unlock it');
    if (!u.pin_hash || !u.salt) throw new ApiError('FORBIDDEN', 'This account has no PIN yet. Ask an organizer', { reason: 'NO_PIN' });
    var ok = safeEq_(hashPin_(pin, String(u.salt)), String(u.pin_hash));
    if (!ok) {
      var fails = num_(u.failed_attempts) + 1;
      setCell_(users, u._row, 'failed_attempts', fails);
      if (fails >= maxTries) {
        setCell_(users, u._row, 'locked', true);
        audit_(u.username, 'lockout', 'Users', u.username, '', 'locked after ' + fails + ' wrong PINs', '', '', '');
        throw new ApiError('LOCKED', 'Too many wrong PINs. This account is locked');
      }
      throw new ApiError('WRONG_PIN', 'Wrong PIN', { triesLeft: maxTries - fails });
    }
    setCell_(users, u._row, 'failed_attempts', 0);
    var token = newToken_();
    var now = Date.now();
    var exp = new Date(now + hours * 3600 * 1000).toISOString();
    append_('Sessions', {
      token_hash: hashToken_(token), username: u.username, created_at: new Date(now).toISOString(),
      expires_at: exp, revoked: false, device: device
    });
    return { token: token, expiresAt: exp, user: { username: u.username, displayName: String(u.display_name || u.username) } };
  } finally {
    lock.releaseLock();
  }
}

function signOut_(req) {
  var u = authenticate_(req.token, true);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(CONFIG.LOCK_WAIT_MS); } catch (e) { throw new ApiError('BUSY', 'The server is busy, try again'); }
  try {
    var h = hashToken_(req.token);
    var t = table_('Sessions');
    t.rows.forEach(function (r) {
      if (String(r.token_hash) === h) setCell_(t, r._row, 'expires_at', new Date(Date.now() - 1000).toISOString());
    });
    CacheService.getScriptCache().remove('s:' + h);
    return { signedOut: true, username: u.username };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Checks a token. fresh=true reads the Sheet; fresh=false may use a 60 s cache
 * (cleared by any manual edit of Users or Sessions, see onEdit).
 */
function authenticate_(token, fresh) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw new ApiError('SESSION_EXPIRED', 'Sign in again');
  var h = hashToken_(token);
  var cache = CacheService.getScriptCache();
  var verdict = null;
  if (!fresh) {
    var got = cache.getAll(['s:' + h, 'authVer']);
    if (got['s:' + h]) {
      var c = JSON.parse(got['s:' + h]);
      if (c.v === (got.authVer || '0')) verdict = c;
    }
  }
  if (!verdict) {
    var ver = cache.get('authVer') || '0';
    verdict = { v: ver, status: 'none', username: '', exp: 0 };
    var sess = table_('Sessions');
    var row = null;
    for (var i = sess.rows.length - 1; i >= 0; i--) {
      if (String(sess.rows[i].token_hash) === h) { row = sess.rows[i]; break; }
    }
    if (row) {
      var users = table_('Users');
      var urow = null;
      users.rows.forEach(function (r) { if (userKey_(r.username) === userKey_(row.username)) urow = r; });
      verdict.username = String(row.username);
      verdict.exp = new Date(row.expires_at).getTime();
      verdict.displayName = urow ? String(urow.display_name || urow.username) : String(row.username);
      if (truthy_(row.revoked)) verdict.status = 'revoked';
      else if (!urow || !truthy_(urow.active)) verdict.status = 'inactive';
      else verdict.status = 'ok';
    }
    cache.put('s:' + h, JSON.stringify(verdict), CONFIG.SESSION_CACHE_S);
  }
  if (verdict.status === 'none') throw new ApiError('SESSION_EXPIRED', 'Sign in again');
  if (verdict.status === 'revoked' || verdict.status === 'inactive') throw new ApiError('FORBIDDEN', 'Access was removed. Ask an organizer', { reason: 'ACCESS_REMOVED' });
  if (!(verdict.exp > Date.now())) throw new ApiError('SESSION_EXPIRED', 'Sign in again');
  return { username: verdict.username, displayName: verdict.displayName || verdict.username };
}

// ---------------------------------------------------------------------------
// Audit + events
// ---------------------------------------------------------------------------
function audit_(user, action, tab, key, oldV, newV, undoOf, note, requestId) {
  append_('AuditLog', {
    audit_id: nextId_('AU', 'AuditLog'), timestamp: nowIso_(), user: user, action: action, tab: tab, key: key,
    old_value: typeof oldV === 'string' ? oldV : JSON.stringify(oldV), new_value: newV, undo_of: undoOf, note: note,
    request_id: requestId
  });
}

function latestEventId_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get('lastEv');
  if (c !== null && c !== undefined) return Number(c);
  var sh = sheet_('Events');
  var lr = sh.getLastRow();
  var id = 0;
  if (lr >= 2) id = Number(sh.getRange(lr, 1).getValue()) || 0;
  cache.put('lastEv', String(id), CONFIG.REQUEST_CACHE_S);
  return id;
}

/** Adds one row to Events (call under the lock). detail goes in play_json. */
function addEvent_(type, label, by, refId, detail) {
  var sh = sheet_('Events');
  var lr = sh.getLastRow();
  var last = lr >= 2 ? Number(sh.getRange(lr, 1).getValue()) || 0 : 0;
  var id = last + 1;
  var at = nowIso_();
  if (type !== 'card') {                                  // every feed entry knows its day (cards read it from CardPlays)
    detail = detail || {};
    if (detail.day === undefined) detail.day = currentDay_(settings_());
  }
  append_('Events', { event_id: id, at: at, by: by, type: type, label: label, ref_id: refId || '', play_json: detail ? JSON.stringify(detail) : '' });
  var cache = CacheService.getScriptCache();
  cache.put('lastEv', String(id), CONFIG.REQUEST_CACHE_S);
  cache.put('latest', JSON.stringify({ eventId: id, type: type, label: label, at: at, by: by }), CONFIG.REQUEST_CACHE_S);
  return id;
}

function latestEvent_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get('latest');
  if (c) return JSON.parse(c);
  var sh = sheet_('Events');
  var lr = sh.getLastRow();
  if (lr < 2) return { eventId: 0, type: null, label: null, at: null, by: null };
  var v = sh.getRange(lr, 1, 1, 5).getValues()[0];
  var o = { eventId: Number(v[0]), type: String(v[3]), label: String(v[4]), at: cellVal_(v[1]), by: String(v[2]) };
  cache.put('latest', JSON.stringify(o), CONFIG.REQUEST_CACHE_S);
  return o;
}

function eventObj_(row) {
  var o = { eventId: Number(row.event_id), type: String(row.type), at: cellVal_(row.at), by: String(row.by), label: String(row.label) };
  return o;
}
function parseJson_(v) {
  if (!v) return null;
  try { return JSON.parse(String(v)); } catch (e) { return null; }
}

// ---------------------------------------------------------------------------
// Points / standings readers
// ---------------------------------------------------------------------------
/** A container's own cells are always blank, so its status comes from its stations: all scored = full, some = partial. */
function containerScored_(list) {
  var kids = {};
  list.forEach(function (g) {
    if (g.parentId && g.rowType !== 'container') { (kids[g.parentId] = kids[g.parentId] || []).push(g.scored); }
  });
  list.forEach(function (g) {
    if (g.rowType !== 'container') return;
    var k = kids[g.gameId] || [];
    var full = k.filter(function (x) { return x === 'full'; }).length;
    var part = k.filter(function (x) { return x === 'partial'; }).length;
    g.scored = k.length && full === k.length ? 'full' : (full + part > 0 ? 'partial' : 'none');
  });
  return list;
}
function gamesList_() {
  var t = table_('Points', 25);
  return containerScored_(t.rows.map(function (r) {
    var sc = String(r.scored || 'no');
    return {
      gameId: String(r.game_id), day: num_(r.day), category: String(r.category), parentId: String(r.parent_id || ''),
      rowType: String(r.row_type), mode: String(r.mode || 'tribe'), name: String(r.name), sort: num_(r.sort),
      scored: sc === 'yes' ? 'full' : (sc === 'partial' ? 'partial' : 'none')
    };
  }));
}

function standingsRows_() {
  SpreadsheetApp.flush();
  var t = table_('Standings', 16);
  var s = settings_();
  var order = tribeIds_(s);
  var rows = [];
  t.rows.forEach(function (r) {
    if (order.indexOf(String(r.tribe_id)) < 0) return;
    rows.push({
      tribeId: String(r.tribe_id), name: String(r.tribe), games: num_(r.games), daily: num_(r.daily), cards: num_(r.cards),
      adjustments: num_(r.adjustments), subtotal: num_(r.subtotal), peaches: num_(r.peaches), strawberries: num_(r.strawberries),
      oranges: num_(r.oranges), multiplier: num_(r.multiplier), fruitBonus: num_(r.fruit_bonus),
      finale: num_(r.finale), total: num_(r.total), rank: num_(r.rank), _sort: num_(r.sort_key)
    });
  });
  return rows;
}

/** Game seeds and daily points entered for each tribe on a day (voided rows are not counted). */
function todaySeeds_(day) {
  var s = settings_();
  var out = {};
  tribeIds_(s).forEach(function (id) { out[id] = 0; });
  ledger_().rows.forEach(function (r) {
    if (!isActive_(r) || num_(r.day) !== day) return;
    var c = String(r.category);
    if ((c === 'game' || c === 'daily') && out.hasOwnProperty(String(r.tribe_id))) out[String(r.tribe_id)] += num_(r.seeds);
  });
  return out;
}

function standingsData_(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) {
    var c = cache.get('st');
    if (c) return JSON.parse(c);
  }
  var s = settings_();
  var day = currentDay_(s);
  var rows = standingsRows_();
  var today = todaySeeds_(day);
  rows.sort(function (a, b) { return b._sort - a._sort; });
  var leader = rows.length ? rows[0].total : 0;
  var board = [];
  rows.forEach(function (r, i) {
    r.todaySeeds = today[r.tribeId] || 0;
    r.gapToLeader = leader - r.total;
    board.push({ position: i + 1, tribeId: r.tribeId, name: r.name, total: r.total, gapToLeader: r.gapToLeader });
    delete r._sort;
  });
  // tribes in tribe-number order, leaderboard in rank order
  rows.sort(function (a, b) { return a.tribeId < b.tribeId ? -1 : 1; });
  var data = { day: day, tribes: rows, leaderboard: board };
  if (!fresh) cache.put('st', JSON.stringify(data), CONFIG.STANDINGS_CACHE_S);
  return data;
}

function tribeRow_(data, id) {
  for (var i = 0; i < data.tribes.length; i++) if (data.tribes[i].tribeId === id) return data.tribes[i];
  return null;
}
function totalsOf_(r) {
  return { games: r.games, daily: r.daily, cards: r.cards, adjustments: r.adjustments, subtotal: r.subtotal,
    fruitBonus: r.fruitBonus, finale: r.finale, total: r.total };
}

// ---------------------------------------------------------------------------
// Read actions
// ---------------------------------------------------------------------------
/** CardDefs `amount` (optional column at the end): a number of 0 or more, else null (the app uses its default). */
function cardAmount_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return isFinite(n) && n >= 0 ? n : null;
}
/** CardDefs `fruit` (optional column at the end): peach, strawberry or orange, else null. */
function cardFruit_(v) {
  var f = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
  return FRUITS.indexOf(f) >= 0 ? f : null;
}

function getConfig_(req, user) {
  var cache = CacheService.getScriptCache();
  var c = cache.get('cfg');
  var cfg;
  if (c) {
    cfg = JSON.parse(c);
  } else {
    var s = settings_();
    var cards = table_('CardDefs').rows.map(function (r) {
      return {
        cardId: String(r.card_id), card: String(r.card), kind: String(r.kind), targetType: String(r.target_type),
        timing: String(r.timing), effectText: String(r.effect_text), note: String(r.notes || ''), wording: String(r.wording || 'ok'),
        amount: cardAmount_(r.amount), fruit: cardFruit_(r.fruit)
      };
    });
    var presets = table_('Presets').rows.map(function (r) {
      return { gameId: String(r.game_id), mode: String(r.mode), place: num_(r.place), seeds: r.seeds === '' ? null : num_(r.seeds) };
    });
    var fruits = FRUITS.map(function (f) { return { fruit: f, bonusPerFruit: s.fruitBonus[f] || 0 }; });
    cfg = {
      eventName: String(s.kv.event_name || ''), days: [1, 2, 3, 4], tokenHours: Number(s.kv.token_hours) || 120,
      cardRoundsPerDay: Number(s.kv.card_rounds_per_day) || 3, tribes: s.tribes, groups: s.groups,
      presets: presets, fruits: fruits, cards: cards
    };
    cache.put('cfg', JSON.stringify(cfg), CONFIG.CONFIG_CACHE_S);
  }
  cfg.games = gamesList_();          // scored changes after every award, so never cached
  var s2 = settings_();
  cfg.currentDay = currentDay_(s2);
  cfg.user = user;
  cfg.serverTime = nowIso_();
  return cfg;
}

function getStandings_(req) {
  var d = standingsData_(false);
  return { day: d.day, tribes: d.tribes, leaderboard: d.leaderboard, latestEvent: latestEvent_(), serverTime: nowIso_() };
}

/** Per-game breakdown (tribe points per game) plus the tribe totals. */
function getTally_(req) {
  var s = settings_();
  var onlyDay = req.day === undefined || req.day === null ? null : int_(req.day, 'day', { min: 1, max: 4 });
  var t = table_('Points', 25);
  var games = [];
  t.rows.forEach(function (r) {
    if (onlyDay !== null && num_(r.day) !== onlyDay) return;
    var pts = {};
    var inputs = {};
    tribeIds_(s).forEach(function (id) { pts[id] = num_(r[id + '_pts']); });
    s.tribes.forEach(function (x) { inputs[x.tribeId] = r[x.tribeId] === '' ? null : num_(r[x.tribeId]); });
    s.groups.forEach(function (g) { inputs[g.groupId] = r[g.groupId] === '' ? null : num_(r[g.groupId]); });
    var sc = String(r.scored || 'no');
    games.push({
      gameId: String(r.game_id), day: num_(r.day), category: String(r.category), parentId: String(r.parent_id || ''),
      rowType: String(r.row_type), mode: String(r.mode || 'tribe'), name: String(r.name),
      scored: sc === 'yes' ? 'full' : (sc === 'partial' ? 'partial' : 'none'), points: pts, inputs: inputs
    });
  });
  var d = standingsData_(false);
  if (onlyDay === null) containerScored_(games);
  return { day: d.day, games: games, tribes: d.tribes, leaderboard: d.leaderboard, latestEvent: latestEvent_() };
}

function playsOfDay_(day) {
  var plays = table_('CardPlays').rows.filter(function (r) { return num_(r.day) === day; });
  var eff = ledger_().rows.filter(function (e) { return String(e.category) === 'card'; });
  var defs = table_('CardDefs').rows;
  return plays.map(function (p) {
    var def = null;
    defs.forEach(function (d) { if (String(d.card).toLowerCase() === String(p.card).toLowerCase()) def = d; });
    return {
      playId: String(p.play_id), round: num_(p.round), tribeId: String(p.tribe_id), card: String(p.card),
      cardId: def ? String(def.card_id) : '', targetTribeId: p.target_tribe_id === '' ? null : String(p.target_tribe_id),
      respondsToPlayId: p.responds_to_play_id === '' ? null : String(p.responds_to_play_id),
      enteredBy: String(p.entered_by), enteredAt: cellVal_(p.timestamp), status: String(p.status),
      effects: eff.filter(function (e) { return String(e.batch_id) === String(p.play_id); }).map(function (e) {
        var o = { tribeId: String(e.tribe_id), seeds: num_(e.seeds), suggestedSeeds: e.suggested_seeds === '' ? num_(e.seeds) : num_(e.suggested_seeds) };
        if (e.fruit !== '' && e.fruit !== undefined) { o.fruit = String(e.fruit).toLowerCase(); o.fruitDelta = num_(e.fruit_count); }
        return o;
      })
    };
  });
}

function roundOfDay_(day) {
  var t = table_('CardDays');
  var r = 1;
  t.rows.forEach(function (x) { if (num_(x.day) === day) r = num_(x.current_round) || 1; });
  return r;
}

function getCardDay_(req) {
  var s = settings_();
  var day = dayArg_(req, s);
  var d = standingsData_(false);
  var today = todaySeeds_(day);
  var tribes = d.tribes.map(function (r) {
    return { tribeId: r.tribeId, subtotal: r.subtotal, todaySeeds: today[r.tribeId] || 0, peaches: r.peaches, strawberries: r.strawberries, oranges: r.oranges };
  });
  return { day: day, round: roundOfDay_(day), rounds: Number(s.kv.card_rounds_per_day) || 3, tribes: tribes, plays: playsOfDay_(day) };
}

function getLive_(req) {
  var latest = latestEventId_();
  if (req.sinceEventId === undefined || req.sinceEventId === null) return { eventId: latest, events: [], truncated: false };
  var since = int_(req.sinceEventId, 'sinceEventId', { min: 0 });
  if (since > latest) return { eventId: latest, events: [], truncated: true };   // the Sheet was reset: tell the app to reload everything
  if (since === latest) return { eventId: latest, events: [], truncated: false };
  var sh = sheet_('Events');
  var lr = sh.getLastRow();
  var startRow = Math.max(2, since + 2);                  // event n lives on row n + 1
  if (startRow > lr) return { eventId: latest, events: [], truncated: false };
  var vals = sh.getRange(startRow, 1, lr - startRow + 1, 7).getValues();
  var evs = [];
  vals.forEach(function (v) {
    if (Number(v[0]) > since) {
      var o = { eventId: Number(v[0]), type: String(v[3]), at: cellVal_(v[1]), by: String(v[2]), label: String(v[4]) };
      if (o.type === 'card') o.play = parseJson_(v[6]);
      evs.push(o);
    }
  });
  var truncated = evs.length > CONFIG.MAX_LIVE_EVENTS;
  if (truncated) evs = evs.slice(evs.length - CONFIG.MAX_LIVE_EVENTS);
  return { eventId: latest, events: evs, truncated: truncated };
}

/** Activity feed, newest first. {limit?, beforeEventId?}. Each entry carries a detail object. */
function getFeed_(req) {
  var limit = req.limit === undefined ? 30 : int_(req.limit, 'limit', { min: 1, max: 100 });
  var types = null;
  if (req.types !== undefined && req.types !== null) {
    if (!Array.isArray(req.types)) throw bad_('types must be an array of event types');
    types = req.types.map(String);
  }
  var t = table_('Events', 7);
  var rows = t.rows;
  if (req.beforeEventId !== undefined && req.beforeEventId !== null) {
    var b = int_(req.beforeEventId, 'beforeEventId', { min: 1 });
    rows = rows.filter(function (r) { return Number(r.event_id) < b; });
  }
  if (types) rows = rows.filter(function (r) { return types.indexOf(String(r.type)) >= 0; });   // filter first, so a busy day cannot push a screen's entries out of the page
  rows = rows.slice(-limit).reverse();
  var needLedger = false, needPlays = false;
  rows.forEach(function (r) {
    var ty = String(r.type);
    if (ty === 'award' || ty === 'fruit' || ty === 'adjustment') needLedger = true;
    if (ty === 'card') needPlays = true;
  });
  var live = {};                                           // batch id -> has a live Ledger row
  if (needLedger) ledger_().rows.forEach(function (r) { var b2 = String(r.batch_id || ''); if (b2 && isActive_(r)) live[b2] = true; });
  var plays = {};
  if (needPlays) table_('CardPlays', 12).rows.forEach(function (p) { plays[String(p.play_id)] = p; });
  return {
    eventId: latestEventId_(),
    events: rows.map(function (r) {
      var o = eventObj_(r);
      var d = parseJson_(r.play_json);
      o.detail = d;
      var ty = o.type, ref = String(r.ref_id || '');
      o.day = d && d.day !== undefined ? num_(d.day) : null;
      o.voided = false;
      if (ty === 'award' || ty === 'fruit' || ty === 'adjustment') o.voided = !live[ref];
      if (ty === 'card') {
        var p = plays[ref];
        if (p) { o.voided = String(p.status) === 'Voided'; if (o.day === null) o.day = num_(p.day); }
      }
      return o;
    })
  };
}

// ---------------------------------------------------------------------------
// Write actions
// ---------------------------------------------------------------------------
function setDay_(req, user) {
  var s = settings_();
  var day = int_(req.day, 'day', { min: 1, max: 4 });
  var old = currentDay_(s);
  var t = sheet_('Settings');
  var vals = t.getRange(1, 1, 40, 1).getValues();
  var row = -1;
  for (var i = 1; i < vals.length; i++) if (String(vals[i][0]) === 'current_day') row = i + 1;
  if (row < 0) throw new ApiError('SERVER', 'Settings has no current_day row');
  t.getRange(row, 2).setValue(day);
  CacheService.getScriptCache().removeAll(['cfg', 'st']);
  addEvent_('day', 'Day ' + day + ' started', user.username, '', { day: day });
  return { data: { day: day }, audit: { action: 'setDay', tab: 'Settings', key: 'current_day', old: String(old) } };
}

function setCardRound_(req, user) {
  var s = settings_();
  var rounds = Number(s.kv.card_rounds_per_day) || 3;
  var day = dayArg_(req, s);
  var round = int_(req.round, 'round', { min: 1, max: rounds });
  var t = table_('CardDays');
  var old = roundOfDay_(day);
  var existing = null;
  t.rows.forEach(function (r) { if (num_(r.day) === day) existing = r; });
  if (existing) {
    setCell_(t, existing._row, 'current_round', round);
    setCell_(t, existing._row, 'set_by', user.username);
    setCell_(t, existing._row, 'set_at', nowIso_());
  } else {
    append_('CardDays', { day: day, current_round: round, set_by: user.username, set_at: nowIso_() });
  }
  addEvent_('round', 'Card round ' + round + ' (day ' + day + ')', user.username, '', { day: day, round: round });
  return { data: { day: day, round: round }, audit: { action: 'setCardRound', tab: 'CardDays', key: String(day), old: String(old) } };
}

function awardSeeds_(req, user) {
  var s = settings_();
  if (req.consumeFlags !== undefined && !(Array.isArray(req.consumeFlags) && req.consumeFlags.length === 0)) {
    throw bad_('consumeFlags is not supported');
  }
  var gameId = str_(req.gameId, 'gameId', 1, 40);
  if (!Array.isArray(req.results) || !req.results.length) throw bad_('results must be a non-empty list');
  var pts = table_('Points', 25);
  var game = null;
  pts.rows.forEach(function (r) { if (String(r.game_id) === gameId) game = r; });
  if (!game) throw bad_('gameId is not a known game');
  if (String(game.row_type) === 'container') throw bad_('gameId is a container, score one of its stations');
  var mode = String(game.mode || 'tribe');
  var valid = mode === 'group' ? s.groups.map(function (g) { return g.groupId; }) : tribeIds_(s);
  var led = ledger_();
  var live = led.rows.filter(function (r) { return isActive_(r) && String(r.game_id) === gameId; });
  var key = mode === 'group' ? 'group_id' : 'tribe_id';
  var seen = {};
  var results = [];
  var prev = {};
  var hitsOf = {};
  req.results.forEach(function (x, i) {
    var f = 'results[' + i + ']';
    if (!x || typeof x.entityId !== 'string' || valid.indexOf(x.entityId) < 0) {
      throw bad_(f + '.entityId must be one of ' + valid.join(', ') + ' for a ' + mode + '-scored game');
    }
    if (seen[x.entityId]) throw bad_(f + '.entityId is repeated');
    seen[x.entityId] = true;
    int_(x.seeds, f + '.seeds');
    results.push({ entityId: x.entityId, seeds: x.seeds });
    var hits = live.filter(function (r) { return String(r[key]) === x.entityId; });
    hitsOf[x.entityId] = hits;
    prev[x.entityId] = hits.length ? hits.reduce(function (a, r) { return a + num_(r.seeds); }, 0) : null;
    if (hits.length && req.overwrite !== true) {
      throw conflict_('ALREADY_SCORED', x.entityId + ' already has points for this game', { gameId: gameId, entityId: x.entityId, current: prev[x.entityId] });
    }
  });
  var rows = results.map(function (x) {
    var hits = hitsOf[x.entityId];
    var ids = hits.map(function (r) { return ledgerId_(led, r); });
    hits.forEach(function (r) { ledgerVoid_(led, r); });
    var row = { day: num_(game.day), category: String(game.category), game_id: gameId, seeds: x.seeds, supersedes: ids.join(',') };
    if (mode === 'group') {
      row.group_id = x.entityId;
      s.groups.forEach(function (g) { if (g.groupId === x.entityId) row.tribe_id = g.tribeId; });
    } else {
      row.tribe_id = x.entityId;
    }
    return row;
  });
  var awardId = batchId_('AW');
  ledgerAdd_(rows, user.username, awardId);
  SpreadsheetApp.flush();
  var after = table_('Points', 25).rows.filter(function (r) { return String(r.game_id) === gameId; })[0];
  var gp = {};
  tribeIds_(s).forEach(function (id) { gp[id] = num_(after[id + '_pts']); });
  var sc = String(after.scored || 'no');
  addEvent_('award', 'Scored ' + String(game.name), user.username, awardId, { awardId: awardId, gameId: gameId, results: results, day: num_(game.day) });
  return {
    data: { awardId: awardId, gameId: gameId, mode: mode, results: results, gamePoints: gp, scored: sc === 'yes' ? 'full' : (sc === 'partial' ? 'partial' : 'none') },
    audit: { action: 'awardSeeds', tab: 'Ledger', key: awardId, old: prev }
  };
}

function fruitCounts_(fresh) {
  var d = standingsData_(fresh);
  var c = {};
  d.tribes.forEach(function (r) { c[r.tribeId] = { peach: r.peaches, strawberry: r.strawberries, orange: r.oranges }; });
  return c;
}
function fruitName_(v, field) {
  var f = String(v || '').toLowerCase();
  if (FRUITS.indexOf(f) < 0) throw bad_(field + ' must be peach, strawberry or orange');
  return f;
}
function cap_(w) { return w.charAt(0).toUpperCase() + w.slice(1); }

function awardFruits_(req, user) {
  var s = settings_();
  if (!Array.isArray(req.awards) || !req.awards.length) throw bad_('awards must be a non-empty list');
  var gameId = req.gameId ? str_(req.gameId, 'gameId', 1, 40) : '';
  var game = null;
  if (gameId) {
    table_('Points', 25).rows.forEach(function (r) { if (String(r.game_id) === gameId) game = r; });
    if (!game) throw bad_('gameId is not a known game');
  }
  var note = req.note ? str_(req.note, 'note', 1, 200) : '';
  var counts = fruitCounts_(true);
  var list = [];
  req.awards.forEach(function (a, i) {
    var f = 'awards[' + i + ']';
    var tid = mustTribe_(s, a && a.tribeId, f + '.tribeId');
    var fruit = fruitName_(a.fruit, f + '.fruit');
    int_(a.count, f + '.count', { nonZero: true });
    counts[tid][fruit] += a.count;
    if (counts[tid][fruit] < 0) throw conflict_('NO_FRUIT', tribeName_(s, tid) + ' does not have that many ' + fruit + 's', { tribeId: tid, fruit: fruit });
    list.push({ tribeId: tid, fruit: fruit, count: a.count });
  });
  var awardId = batchId_('FR');
  var day = game ? num_(game.day) : currentDay_(s);
  ledgerAdd_(list.map(function (a) {
    return { day: day, category: 'fruit', game_id: gameId, tribe_id: a.tribeId, fruit: cap_(a.fruit), fruit_count: a.count, note: note };
  }), user.username, awardId);
  var label = 'Fruits: ' + list.map(function (a) { return tribeName_(s, a.tribeId) + ' ' + (a.count > 0 ? '+' : '') + a.count + ' ' + a.fruit; }).join(', ');
  addEvent_('fruit', label, user.username, awardId, { awardId: awardId, gameId: gameId, awards: list, day: day });
  var d = standingsData_(true);
  var tribes = {};
  d.tribes.forEach(function (r) { tribes[r.tribeId] = { peaches: r.peaches, strawberries: r.strawberries, oranges: r.oranges, multiplier: r.multiplier, fruitBonus: r.fruitBonus, total: r.total }; });
  return { data: { awardId: awardId, gameId: gameId, awards: list, tribes: tribes }, audit: { action: 'awardFruits', tab: 'Ledger', key: awardId } };
}

function adjustPoints_(req, user) {
  var s = settings_();
  var tid = mustTribe_(s, req.tribeId, 'tribeId');
  var delta = int_(req.delta, 'delta', { nonZero: true });
  var comment = str_(req.comment, 'comment', 3, 200);
  var id = batchId_('ADJ');
  ledgerAdd_([{ day: currentDay_(s), category: 'adjustment', tribe_id: tid, seeds: delta, note: comment }], user.username, id);
  var label = 'Adjustment: ' + tribeName_(s, tid) + ' ' + (delta > 0 ? '+' : '') + delta;
  addEvent_('adjustment', label, user.username, id, { adjustmentId: id, tribeId: tid, delta: delta, comment: comment });
  var r = tribeRow_(standingsData_(true), tid);
  return { data: { adjustmentId: id, tribeId: tid, delta: delta, totals: totalsOf_(r) }, audit: { action: 'adjustPoints', tab: 'Ledger', key: id } };
}

function findCard_(ref) {
  var rows = table_('CardDefs').rows;
  var q = String(ref || '').toLowerCase();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].card).toLowerCase() === q || String(rows[i].card_id).toLowerCase() === q) return rows[i];
  }
  throw bad_('card is not a known card');
}

function playCard_(req, user) {
  var s = settings_();
  var tid = mustTribe_(s, req.tribeId, 'tribeId');
  var def = findCard_(req.card);
  var day = dayArg_(req, s);
  var tt = String(def.target_type);
  var target = null;
  if (tt === 'none' || tt === 'all') {
    if (req.targetTribeId !== undefined && req.targetTribeId !== null) throw bad_('targetTribeId is not allowed for ' + def.card);
  } else {
    target = mustTribe_(s, req.targetTribeId, 'targetTribeId');
    if (target === tid) throw bad_('targetTribeId must be a different tribe');
  }
  var plays = table_('CardPlays');
  var resp = null;
  if (req.respondsToPlayId !== undefined && req.respondsToPlayId !== null) {
    plays.rows.forEach(function (p) { if (String(p.play_id) === String(req.respondsToPlayId)) resp = p; });
    if (!resp || String(resp.status) !== 'Applied' || num_(resp.day) !== day) {
      throw bad_('respondsToPlayId must be a non-voided play of the same day');
    }
  }
  if (req.flag !== undefined) throw bad_('flag is not supported');
  if (!Array.isArray(req.effects)) throw bad_('effects must be a list');
  var counts = fruitCounts_(true);
  var st = standingsData_(true);
  var effects = [];
  var spend = {};
  req.effects.forEach(function (e, i) {
    var f = 'effects[' + i + ']';
    if (!e || typeof e !== 'object') throw bad_(f + ' must be an object');
    if (e.flag !== undefined && e.flag !== null && e.flag !== '') throw bad_(f + '.flag is not supported');
    var et = mustTribe_(s, e.tribeId, f + '.tribeId');
    var seeds = int_(e.seeds, f + '.seeds');
    var sug = e.suggestedSeeds === undefined || e.suggestedSeeds === null ? seeds : int_(e.suggestedSeeds, f + '.suggestedSeeds');
    var o = { tribeId: et, seeds: seeds, suggestedSeeds: sug };
    var hasF = e.fruit !== undefined && e.fruit !== null && e.fruit !== '';
    var hasD = e.fruitDelta !== undefined && e.fruitDelta !== null;
    if (hasF !== hasD) throw bad_(f + ' needs both fruit and fruitDelta');
    if (hasF) {
      o.fruit = fruitName_(e.fruit, f + '.fruit');
      o.fruitDelta = int_(e.fruitDelta, f + '.fruitDelta', { nonZero: true });
      counts[et][o.fruit] += o.fruitDelta;
      if (o.fruitDelta > 0 && seeds < 0) spend[et] = (spend[et] || 0) + (-seeds);
    }
    effects.push(o);
  });
  effects.forEach(function (o) {
    if (o.fruit && counts[o.tribeId][o.fruit] < 0) {
      throw conflict_('NO_FRUIT', tribeName_(s, o.tribeId) + ' does not have that ' + o.fruit, { tribeId: o.tribeId, fruit: o.fruit });
    }
  });
  for (var sid in spend) {
    var sub = tribeRow_(st, sid).subtotal;
    if (sub < spend[sid]) {
      throw conflict_('NOT_ENOUGH_SEEDS', tribeName_(s, sid) + ' needs ' + spend[sid] + ' seeds but has ' + sub, { tribeId: sid, needed: spend[sid], subtotal: sub });
    }
  }
  var round = roundOfDay_(day);
  var playId = nextId_('P', 'CardPlays');
  var at = nowIso_();
  append_('CardPlays', { play_id: playId, round: round, timestamp: at, day: day, tribe_id: tid, card: String(def.card),
    target_tribe_id: target || '', status: 'Applied', entered_by: user.username,
    responds_to_play_id: resp ? String(resp.play_id) : '' });
  if (effects.length) {
    ledgerAdd_(effects.map(function (o) {
      return { day: day, category: 'card', tribe_id: o.tribeId, seeds: o.seeds, suggested_seeds: o.suggestedSeeds,
        fruit: o.fruit ? cap_(o.fruit) : '', fruit_count: o.fruit ? o.fruitDelta : '' };
    }), user.username, playId);
  }
  var play = {
    playId: playId, round: round, tribeId: tid, card: String(def.card), cardId: String(def.card_id), targetTribeId: target,
    respondsToPlayId: resp ? String(resp.play_id) : null, enteredBy: user.username, enteredAt: at, status: 'Applied', effects: effects
  };
  var label = resp
    ? tribeName_(s, tid) + ' responded with ' + def.card
    : tribeName_(s, tid) + ' played ' + def.card + (target ? ' on ' + tribeName_(s, target) : '');
  addEvent_('card', label, user.username, playId, play);
  return { data: play, audit: { action: 'playCard', tab: 'CardPlays', key: playId } };
}

// ---------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------
function undoLast_(req, user) {
  var kind = req.kind;
  if (kind === 'award') return undoAward_(req, user);
  if (kind === 'fruit') return undoFruit_(req, user);
  if (kind === 'adjustment') return undoAdjustment_(req, user);
  if (kind === 'play') return undoPlay_(req, user);
  throw bad_('kind must be award, fruit, adjustment or play');
}
function nothing_() { return conflict_('NOTHING_TO_UNDO', 'There is nothing to undo'); }

/** Groups Ledger rows by batch id for one prefix (AW awards, FR fruit awards, ADJ adjustments). */
function batchesOf_(led, prefix) {
  var map = {};
  var order = [];
  led.rows.forEach(function (r) {
    var b = String(r.batch_id || '');
    if (b.indexOf(prefix) !== 0) return;
    if (!map[b]) { map[b] = []; order.push(b); }
    map[b].push(r);
  });
  return { map: map, order: order };
}
/** The batch to undo: the named one, or the newest with a live row. */
function pickBatch_(bs, named) {
  if (named) {
    var id = String(named);
    if (!bs.map[id]) throw nothing_();
    return id;
  }
  for (var i = bs.order.length - 1; i >= 0; i--) if (bs.map[bs.order[i]].some(isActive_)) return bs.order[i];
  throw nothing_();
}

function undoAward_(req, user) {
  var led = ledger_();
  var bs = batchesOf_(led, 'AW');
  var target = pickBatch_(bs, req.awardId);
  var rows = bs.map[target];
  var ids = rows.map(function (r) { return ledgerId_(led, r); });
  var later = led.rows.filter(function (r) {
    return isActive_(r) && String(r.supersedes || '').split(',').some(function (x) { return x && ids.indexOf(x) >= 0; });
  });
  if (later.length) {
    throw conflict_('LATER_AWARD_EXISTS', 'A later award replaced this one, undo that one first', { awardId: String(later[0].batch_id) });
  }
  var live = rows.filter(isActive_);
  if (!live.length) throw nothing_();
  var gameId = String(rows[0].game_id);
  var game = null;
  table_('Points', 25).rows.forEach(function (r) { if (String(r.game_id) === gameId) game = r; });
  var old = {};
  live.forEach(function (r) {
    old[String(r.group_id || r.tribe_id)] = num_(r.seeds);
    ledgerVoid_(led, r);
    String(r.supersedes || '').split(',').forEach(function (x) {
      if (!x) return;
      led.rows.forEach(function (o) { if (String(o.entry_id) === x && !isActive_(o)) ledgerRestore_(led, o); });
    });
  });
  addEvent_('undo', 'Undid scoring of ' + (game ? String(game.name) : gameId), user.username, target, { kind: 'award', awardId: target });
  return { data: { kind: 'award', awardId: target, gameId: gameId, voided: true },
    audit: { action: 'undoAward', tab: 'Ledger', key: gameId, old: old, undoOf: target } };
}

function undoFruit_(req, user) {
  var s = settings_();
  var led = ledger_();
  var bs = batchesOf_(led, 'FR');
  var target = pickBatch_(bs, req.awardId);
  var live = bs.map[target].filter(isActive_);
  if (!live.length) throw nothing_();
  var counts = fruitCounts_(true);
  live.forEach(function (r) {
    var f = String(r.fruit).toLowerCase();
    counts[String(r.tribe_id)][f] -= num_(r.fruit_count);
    if (counts[String(r.tribe_id)][f] < 0) {
      throw conflict_('NO_FRUIT', 'Undoing would leave ' + tribeName_(s, String(r.tribe_id)) + ' below 0 ' + f, { tribeId: String(r.tribe_id), fruit: f });
    }
  });
  live.forEach(function (r) { ledgerVoid_(led, r); });
  var flabel = 'Undid fruit award: ' + live.map(function (r) { var n = num_(r.fruit_count); return tribeName_(s, String(r.tribe_id)) + ' ' + (n > 0 ? '+' : '') + n + ' ' + String(r.fruit).toLowerCase(); }).join(', ');
  addEvent_('undo', flabel, user.username, target, { kind: 'fruit', awardId: target });
  return { data: { kind: 'fruit', awardId: target, voided: true },
    audit: { action: 'undoFruit', tab: 'Ledger', key: target, undoOf: target } };
}

function undoAdjustment_(req, user) {
  var led = ledger_();
  var bs = batchesOf_(led, 'ADJ');
  var target = pickBatch_(bs, req.adjustmentId);
  var live = bs.map[target].filter(isActive_);
  if (!live.length) throw nothing_();
  var s = settings_();
  var tid = String(live[0].tribe_id);
  var delta = num_(live[0].seeds);
  live.forEach(function (r) { ledgerVoid_(led, r); });
  addEvent_('undo', 'Undid adjustment for ' + tribeName_(s, tid) + ' (' + delta + ')', user.username, target, { kind: 'adjustment', adjustmentId: target });
  var r = tribeRow_(standingsData_(true), tid);
  return { data: { kind: 'adjustment', adjustmentId: target, tribeId: tid, voided: true, totals: totalsOf_(r) },
    audit: { action: 'undoAdjustment', tab: 'Ledger', key: target, undoOf: target } };
}

function undoPlay_(req, user) {
  var s = settings_();
  var plays = table_('CardPlays');
  var active = plays.rows.filter(function (r) { return String(r.status) === 'Applied'; });
  var target = null;
  if (req.playId) {
    active.forEach(function (r) { if (String(r.play_id) === String(req.playId)) target = r; });
    if (!target) throw bad_('playId is not an active play');
  } else if (active.length) {
    target = active[active.length - 1];
  }
  if (!target) throw nothing_();
  // collect the play and, for an explicit playId, its responses (newest first)
  var set = [target];
  var changed = true;
  while (changed) {
    changed = false;
    active.forEach(function (r) {
      if (set.indexOf(r) >= 0) return;
      for (var i = 0; i < set.length; i++) {
        if (String(r.responds_to_play_id) === String(set[i].play_id)) { set.push(r); changed = true; return; }
      }
    });
  }
  if (set.length > 1) {
    var ids = set.slice(1).map(function (r) { return String(r.play_id); });
    if (req.voidResponses !== true) {
      throw conflict_('HAS_RESPONSES', 'This play has responses', { responseIds: ids });
    }
  }
  set.sort(function (a, b) { return b._row - a._row; });
  var led = ledger_();
  var ids2 = set.map(function (r) { return String(r.play_id); });
  var effRows = led.rows.filter(function (e) { return String(e.category) === 'card' && isActive_(e) && ids2.indexOf(String(e.batch_id)) >= 0; });
  var counts = fruitCounts_(true);
  effRows.forEach(function (e) {
    if (e.fruit === '' || e.fruit === undefined) return;
    counts[String(e.tribe_id)][String(e.fruit).toLowerCase()] -= num_(e.fruit_count);
  });
  for (var tid in counts) for (var f in counts[tid]) {
    if (counts[tid][f] < 0) throw conflict_('NO_FRUIT', 'Undoing would leave ' + tribeName_(s, tid) + ' below 0 ' + f, { tribeId: tid, fruit: f });
  }
  effRows.forEach(function (e) { ledgerVoid_(led, e); });
  set.forEach(function (p) { setCell_(plays, p._row, 'status', 'Voided'); });
  var label = 'Undid ' + tribeName_(s, String(target.tribe_id)) + ' ' + String(target.card) + (set.length > 1 ? ' and ' + (set.length - 1) + ' response(s)' : '');
  addEvent_('undo', label, user.username, String(target.play_id), { kind: 'play', playIds: ids2 });
  return { data: { kind: 'play', playId: String(target.play_id), voidedPlayIds: ids2, voided: true },
    audit: { action: 'undoPlay', tab: 'CardPlays', key: String(target.play_id), undoOf: String(target.play_id) } };
}

// ---------------------------------------------------------------------------
// Setup helpers (run by hand from the Apps Script editor, never from the web)
// ---------------------------------------------------------------------------

/**
 * Type each person's PIN in the Users tab (column new_pin), then run this (menu Camp > Apply new PINs).
 * It scrambles the PIN with a random salt and the script's secret, saves only the scrambled version, clears
 * new_pin, and clears any lock. The secret is created the first time this runs and never changes after that.
 */
function applyPins() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PEPPER')) props.setProperty('PEPPER', Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
  _pepper = null;
  var users = table_('Users');
  var done = [];
  var problems = [];
  users.rows.forEach(function (r) {
    var raw = r.new_pin;
    if (raw === '' || raw === undefined || raw === null) return;
    var pin = String(raw).trim();
    if (pin.length < 4 || pin.length > 12) { problems.push(r.username + ': a PIN needs 4 to 12 characters (not applied)'); return; }
    var salt = Utilities.getUuid().replace(/-/g, '');
    setCell_(users, r._row, 'salt', salt);
    setCell_(users, r._row, 'pin_hash', hashPin_(pin, salt));
    setCell_(users, r._row, 'new_pin', '');
    setCell_(users, r._row, 'failed_attempts', 0);
    setCell_(users, r._row, 'locked', false);
    done.push(r.username);
  });
  CacheService.getScriptCache().put('authVer', Date.now() + '-' + Math.random(), 21600);
  var msg = 'PINs applied for: ' + (done.length ? done.join(', ') : 'nobody') + (problems.length ? '. Problems: ' + problems.join('; ') : '');
  Logger.log(msg);
  try { ss_().toast(msg, 'Camp', 10); } catch (e) { /* no UI when run from the editor */ }
  return { applied: done, problems: problems };
}

/**
 * Wipes all camp activity so testing can start again: Ledger, CardPlays, Events and AuditLog rows, card rounds back
 * to 1 and the current day back to 1. Keeps Users (and their PINs), Sessions, Settings, Presets, CardDefs, Points and Standings.
 * Headers, formulas, drop-downs and formatting are not touched.
 */
function clearCampData_() {
  var lock = LockService.getScriptLock();
  lock.waitLock(CONFIG.LOCK_WAIT_MS);
  try {
    var cleared = {};
    ['Ledger', 'CardPlays', 'Events', 'AuditLog'].forEach(function (name) {
      var sh = sheet_(name);
      var lr = sh.getLastRow();
      cleared[name] = Math.max(lr - 1, 0);
      if (lr >= 2) sh.getRange(2, 1, lr - 1, sh.getLastColumn()).clearContent();
    });
    var days = table_('CardDays');
    days.rows.forEach(function (r) {
      setCell_(days, r._row, 'current_round', 1);
      setCell_(days, r._row, 'set_by', '');
      setCell_(days, r._row, 'set_at', '');
    });
    var st = sheet_('Settings');
    var vals = st.getRange(1, 1, 40, 1).getValues();
    for (var i = 1; i < vals.length; i++) if (String(vals[i][0]) === 'current_day') st.getRange(i + 1, 2).setValue(1);
    CacheService.getScriptCache().removeAll(['st', 'cfg', 'lastEv', 'latest']);
    SpreadsheetApp.flush();
    Logger.log('Camp data reset: ' + JSON.stringify(cleared));
    return cleared;
  } finally {
    lock.releaseLock();
  }
}

/** Camp menu > Reset camp data. Asks you to type RESET first. */
function resetCampData() {
  var ui = SpreadsheetApp.getUi();
  var ans = ui.prompt('Reset camp data',
    'This deletes every score, fruit, adjustment, card play, feed event and audit row, and sets the day and card rounds back to 1. ' +
    'Accounts and PINs are kept. It cannot be undone.\n\nType RESET to continue.', ui.ButtonSet.OK_CANCEL);
  if (ans.getSelectedButton() !== ui.Button.OK || String(ans.getResponseText()).trim() !== 'RESET') {
    ui.alert('Nothing was changed.');
    return;
  }
  var c = clearCampData_();
  ui.alert('Done. Removed ' + c.Ledger + ' ledger rows, ' + c.CardPlays + ' card plays, ' + c.Events + ' feed events and ' + c.AuditLog + ' audit rows.');
}

/** Adds a Camp menu to the Sheet (runs by itself when the Sheet opens). */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Camp')
    .addItem('Apply new PINs', 'applyPins')
    .addItem('Sign everyone out', 'revokeAllSessions')
    .addItem('Reset camp data (for testing)', 'resetCampData')
    .addItem('Check setup', 'checkSetup')
    .addToUi();
}

/** Cuts off every device at once (same as setting revoked to TRUE down the Sessions tab). */
function revokeAllSessions() {
  var t = table_('Sessions');
  t.rows.forEach(function (r) { setCell_(t, r._row, 'revoked', true); });
  CacheService.getScriptCache().put('authVer', Date.now() + '-' + Math.random(), 21600);
  Logger.log('Revoked ' + t.rows.length + ' sessions');
}

/** Run after setup: checks tabs, columns, the secret and users. Read the log. */
function checkSetup() {
  var need = {
    Settings: ['setting', 'value'], Points: ['game_id', 'day', 'category', 'row_type', 'mode', 'name', 'T1', 'T1A', 'T1_pts', 'scored'],
    Standings: ['tribe_id', 'tribe', 'games', 'daily', 'cards', 'adjustments', 'subtotal', 'peaches', 'multiplier', 'fruit_bonus', 'finale', 'total', 'rank', 'sort_key'],
    Presets: ['game_id', 'mode', 'place', 'seeds'],
    Ledger: ['entry_id', 'timestamp', 'day', 'category', 'game_id', 'batch_id', 'tribe_id', 'group_id', 'seeds', 'fruit', 'fruit_count', 'status', 'entered_by', 'note', 'suggested_seeds', 'supersedes'],
    CardDefs: ['card', 'kind', 'target_type', 'timing', 'effect_text', 'notes', 'card_id', 'wording'],
    CardPlays: ['play_id', 'round', 'timestamp', 'day', 'tribe_id', 'card', 'target_tribe_id', 'status', 'entered_by', 'responds_to_play_id'],
    CardDays: ['day', 'current_round', 'set_by', 'set_at'],
    Events: ['event_id', 'at', 'by', 'type', 'label', 'ref_id', 'play_json'],
    Users: ['username', 'display_name', 'new_pin', 'salt', 'pin_hash', 'active', 'failed_attempts', 'locked'],
    Sessions: ['token_hash', 'username', 'created_at', 'expires_at', 'revoked', 'device'],
    AuditLog: ['audit_id', 'timestamp', 'user', 'action', 'tab', 'key', 'old_value', 'new_value', 'undo_of', 'note', 'request_id']
  };
  var problems = [];
  Object.keys(need).forEach(function (name) {
    var sh = ss_().getSheetByName(name);
    if (!sh) { problems.push('Missing tab: ' + name); return; }
    var headers = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
    need[name].forEach(function (h) { if (headers.indexOf(h) < 0) problems.push(name + ' is missing column ' + h); });
  });
  var users = ss_().getSheetByName('Users') ? table_('Users').rows.length : 0;
  if (!users) problems.push('Users tab is empty: add accounts (username, display_name, new_pin, active TRUE), then run applyPins');
  var seenUser = {};
  if (ss_().getSheetByName('Users')) table_('Users').rows.forEach(function (r) {
    var n = userKey_(r.username);
    if (seenUser[n]) problems.push('Users: "' + r.username + '" appears twice (user names ignore case and spaces, so these are the same account)');
    seenUser[n] = true;
    if (String(r.new_pin).trim() !== '') problems.push('Users: "' + r.username + '" has a PIN waiting in new_pin: run applyPins');
    else if (!r.pin_hash) problems.push('Users: "' + r.username + '" has no PIN: type one in new_pin and run applyPins');
    if (!truthy_(r.active)) problems.push('Users: "' + r.username + '" is not active (set active to TRUE)');
  });
  var s = settings_();
  if (s.tribes.length !== 4) problems.push('Settings should list 4 tribes, found ' + s.tribes.length);
  if (!s.kv.current_day) problems.push('Settings has no current_day');
  if (problems.length) {
    Logger.log('PROBLEMS:\n- ' + problems.join('\n- '));
  } else {
    Logger.log('Setup looks good. Users: ' + users + '. Tribes: ' + s.tribes.length + '. Token hours: ' + (s.kv.token_hours || 120));
  }
  return problems;
}
