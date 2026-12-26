// In-memory mock of the Apps Script services used by Code.gs, with a re-implementation of the Sheet formulas.
const crypto = require('crypto');
const fs = require('fs');
const vm = require('vm');

function parseInput(v) {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  if (v.startsWith('=')) return '#FORMULA:' + v;
  if (/^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return '#DATE:' + v;
  if (v === 'TRUE') return true;
  if (v === 'FALSE') return false;
  return v;
}

class Range {
  constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) { const v = (this.sh.data[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(v === undefined ? '' : v); }
      out.push(row);
    }
    return out;
  }
  getValue() { return this.getValues()[0][0]; }
  setValues(vals) { for (let i = 0; i < vals.length; i++) for (let j = 0; j < vals[i].length; j++) this.sh._set(this.r + i, this.c + j, parseInput(vals[i][j])); }
  setValue(v) { this.sh._set(this.r, this.c, parseInput(v)); }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh._set(this.r + i, this.c + j, ''); }
}
class Sheet {
  constructor(name, rows, maxRows, maxCols) { this.name = name; this.data = rows.map(r => r.slice()); this.maxRows = maxRows || 1000; this.maxCols = maxCols; }
  _set(r, c, v) { while (this.data.length < r) this.data.push([]); const row = this.data[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getLastRow() { let last = 0; this.data.forEach((row, i) => { if (row.some(v => v !== '' && v !== undefined)) last = i + 1; }); return last; }
  getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(n, k) { this.maxRows += k; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); }
}

function build() {
  const H = (s) => s.split(',');
  const tabs = {};
  const add = (name, headers, rows, maxRows) => { tabs[name] = new Sheet(name, [headers].concat(rows || []), maxRows); };
  // Settings: A:C key/value, E:F tribes, H:J groups, L:N fruit bonus
  const settings = [['setting', 'value', 'note', '', 'tribe_id', 'name', '', 'group_id', 'tribe_id', 'name', '', 'fruit', 'bonus_per_fruit', 'note']];
  const kv = [['current_day', 1], ['event_name', 'Youth Camp 2026'], ['token_hours', 120], ['max_pin_tries', 10], ['card_rounds_per_day', 3]];
  const tribes = [['T1', 'Living Water'], ['T2', 'Spiritual Fervour'], ['T3', 'Firm Foundation'], ['T4', 'Mighty Wind']];
  const groups = ['T1A', 'T1B', 'T2A', 'T2B', 'T3A', 'T3B', 'T4A', 'T4B'].map(g => [g, g.slice(0, 2), 'Group ' + g.slice(2)]);
  const fruits = [['Peach', 0.05], ['Strawberry', 0.03], ['Orange', 0.01]];
  for (let i = 0; i < 9; i++) {
    const row = ['', '', '', '', '', '', '', '', '', '', '', '', '', ''];
    if (kv[i]) { row[0] = kv[i][0]; row[1] = kv[i][1]; }
    if (tribes[i]) { row[4] = tribes[i][0]; row[5] = tribes[i][1]; }
    if (groups[i]) { row[7] = groups[i][0]; row[8] = groups[i][1]; row[9] = groups[i][2]; }
    if (fruits[i]) { row[11] = fruits[i][0]; row[12] = fruits[i][1]; }
    settings.push(row);
  }
  tabs.Settings = new Sheet('Settings', settings);
  const ph = H('game_id,day,category,parent_id,row_type,mode,name,sort').concat(['T1', 'T2', 'T3', 'T4', 'T1A', 'T1B', 'T2A', 'T2B', 'T3A', 'T3B', 'T4A', 'T4B', 'T1_pts', 'T2_pts', 'T3_pts', 'T4_pts', 'scored']);
  const pr = (id, day, cat, parent, rt, mode, name) => [id, day, cat, parent, rt, mode, name, 1].concat(new Array(17).fill(''));
  tabs.Points = new Sheet('Points', [ph,
    pr('D1_CHEER', 1, 'game', '', 'item', 'tribe', 'Cheer 1'), pr('D1_MASS', 1, 'game', '', 'item', 'group', 'Mass game'),
    pr('D3_RACE', 3, 'game', '', 'container', 'tribe', 'Amazing Race'), pr('D3_RACE_1', 3, 'game', 'D3_RACE', 'item', 'tribe', 'Station 1'), pr('D3_RACE_TOTAL', 3, 'game', '', 'item', 'tribe', 'Amazing Race: Total Placing'),
    pr('D1_WORD', 1, 'daily', '', 'item', 'tribe', 'Word of the day'), pr('FIN_PROPS', 4, 'finale', '', 'item', 'tribe', 'Props')]);
  add('Standings', H('tribe_id,tribe,games,daily,cards,adjustments,subtotal,peaches,strawberries,oranges,multiplier,fruit_bonus,finale,total,rank,sort_key'), [['T1'], ['T2'], ['T3'], ['T4']].map(r => r.concat(new Array(15).fill(''))));
  add('Presets', H('game_id,mode,place,seeds'));
  add('Ledger', H('entry_id,timestamp,day,category,game_id,batch_id,tribe_id,group_id,seeds,fruit,fruit_count,status,entered_by,note,suggested_seeds,supersedes'));
  const defs = [['Living Waters', 'power', 'none', 'end_of_day', 'Restore all', 'n', 'livingwater', 'ok', 100, ''], ['Photosynthesis', 'power', 'none', 'end_of_day', 'Convert 25 seeds into 1 peach.', 'n', 'photosynthesis', 'ok', 25, 'Peach'],
    ['Shield of Faith', 'power', 'none', 'reactive', 'Block any one attack.', 'n', 'shield', 'ok', '', ''], ['Reap What You Sow', 'power', 'other', 'reactive', 'Another team receives the same attack you received.', 'n', 'reap', 'ok', '', ''],
    ['Bird Is Hungry', 'attack', 'other', 'attack', 'Steal 5%', 'n', 'bird', 'ok', 5, ''], ['Thorn Trap', 'attack', 'other', 'attack', 'Steal 1 fruit', 'n', 'thorn', 'ok', '', ''],
    ['Fruitful Exchange', 'attack', 'other', 'attack', 'Exchange 1 fruit', 'n', 'fruitful', 'ok', '', ''], ['Storms', 'attack', 'all', 'attack', 'All give 20', 'n', 'storms', 'ok', 'twenty', ''], ['Rains of Blessings (+50)', 'power', 'pick', 'end_of_day', 'Pick a team', 'n', 'rains', 'ok', '50', 'grape']];
  add('CardDefs', H('card,kind,target_type,timing,effect_text,notes,card_id,wording,amount,fruit'), defs);
  add('CardPlays', H('play_id,round,timestamp,day,tribe_id,card,target_tribe_id,status,entered_by,responds_to_play_id'));
  add('CardDays', H('day,current_round,set_by,set_at'), [[1, 1, '', ''], [2, 1, '', ''], [3, 1, '', ''], [4, 1, '', '']]);
  add('Events', H('event_id,at,by,type,label,ref_id,play_json'));
  add('Users', H('username,display_name,new_pin,salt,pin_hash,active,failed_attempts,locked'));
  add('Sessions', H('token_hash,username,created_at,expires_at,revoked,device'));
  add('AuditLog', H('audit_id,timestamp,user,action,tab,key,old_value,new_value,undo_of,note,request_id'));
  return tabs;
}

// Re-implementation of the Sheet formulas (Points view columns and Standings), all read from the Ledger.
function recompute(tabs) {
  const P = tabs.Points; const hd = P.data[0]; const ix = n => hd.indexOf(n);
  const L = tabs.Ledger; const lh = L.data[0]; const li = n => lh.indexOf(n);
  const num = v => (v === '' || v === undefined || isNaN(Number(v)) ? 0 : Number(v));
  const T = ['T1', 'T2', 'T3', 'T4'];
  const GROUPS = ['T1A', 'T1B', 'T2A', 'T2B', 'T3A', 'T3B', 'T4A', 'T4B'];
  const lrows = L.data.slice(1).filter(r => r[li('tribe_id')] !== '' && r[li('tribe_id')] !== undefined);
  const live = lrows.filter(r => r[li('status')] !== 'Voided');
  // view cells I:T for item rows
  for (let r = 1; r < P.data.length; r++) {
    const row = P.data[r]; if (!row[0]) continue;
    const isItem = row[ix('row_type')] === 'item'; const mode = row[ix('mode')];
    const cell = (ent, key, want) => {
      if (!(isItem && mode === want)) return '';
      const hits = live.filter(x => x[li('game_id')] === row[0] && x[li(key)] === ent);
      return hits.length ? hits.reduce((a, x) => a + num(x[li('seeds')]), 0) : '';
    };
    T.forEach(t => { row[ix(t)] = cell(t, 'tribe_id', 'tribe'); });
    GROUPS.forEach(g => { row[ix(g)] = cell(g, 'group_id', 'group'); });
  }
  for (let r = 1; r < P.data.length; r++) {
    const row = P.data[r]; if (!row[0]) continue;
    T.forEach(t => {
      const val = (rw) => rw[ix('mode')] === 'group' ? num(rw[ix(t + 'A')]) + num(rw[ix(t + 'B')]) : num(rw[ix(t)]);
      let v;
      if (row[ix('row_type')] === 'container') { v = 0; P.data.forEach((c, k) => { if (k > 0 && c[ix('parent_id')] === row[0]) v += val(c); }); }
      else v = val(row);
      row[ix(t + '_pts')] = v;
    });
    const ents = row[ix('mode')] === 'group' ? GROUPS : T;
    const filled = ents.filter(e => row[ix(e)] !== '' && row[ix(e)] !== undefined).length;
    row[ix('scored')] = filled === 0 ? 'no' : (filled === ents.length ? 'yes' : 'partial');
  }
  const S = tabs.Standings; const sh = S.data[0];
  const bonus = { Peach: 0.05, Strawberry: 0.03, Orange: 0.01 };
  const rows = [];
  for (let r = 1; r <= 4; r++) {
    const row = S.data[r]; const t = row[0];
    const sumCat = cat => live.filter(x => x[li('tribe_id')] === t && x[li('category')] === cat).reduce((a, x) => a + num(x[li('seeds')]), 0);
    const fr = f => live.filter(x => x[li('tribe_id')] === t && String(x[li('fruit')]).toLowerCase() === f.toLowerCase()).reduce((a, x) => a + num(x[li('fruit_count')]), 0);
    const games = sumCat('game'), daily = sumCat('daily'), finale = sumCat('finale'), cards = sumCat('card'), adj = sumCat('adjustment');
    const sub = games + daily + cards + adj;
    const g = fr('Peach'), a = fr('Strawberry'), w = fr('Orange');
    const mult = 1 + g * bonus.Peach + a * bonus.Strawberry + w * bonus.Orange;
    const fb = Math.round(sub * (mult - 1));
    const total = sub + fb + finale;
    Object.assign(row, [t, S.data[r][1] || ['Living Water', 'Spiritual Fervour', 'Firm Foundation', 'Mighty Wind'][r - 1], games, daily, cards, adj, sub, g, a, w, Math.round(mult * 1000) / 1000, fb, finale, total, 0, 0]);
    rows.push(row);
  }
  rows.forEach((row, i) => { row[14] = 1 + rows.filter(o => o[13] > row[13]).length; row[15] = row[13] + row[2] / 100000 + (5 - (i + 1)) / 100000000; });
}

function makeEnv() {
  const tabs = build();
  const cacheMap = new Map();
  const props = new Map();
  const env = {
    tabs, console, Date, JSON, Math, Number, String, Array, Object, isNaN, parseInt, parseFloat,
    Logger: { log: (m) => env._log.push(String(m)) }, _log: [],
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: (n) => tabs[n] || null }),
      flush: () => recompute(tabs)
    },
    CacheService: { getScriptCache: () => ({
      get: k => cacheMap.has(k) ? cacheMap.get(k) : null,
      getAll: ks => { const o = {}; ks.forEach(k => { if (cacheMap.has(k)) o[k] = cacheMap.get(k); }); return o; },
      put: (k, v) => { cacheMap.set(k, String(v)); },
      remove: k => cacheMap.delete(k), removeAll: ks => ks.forEach(k => cacheMap.delete(k)) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.has(k) ? props.get(k) : null, setProperty: (k, v) => props.set(k, v) }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, msg) => Array.from(crypto.createHash('sha256').update(msg).digest()).map(b => b > 127 ? b - 256 : b),
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (msg, key) => Array.from(crypto.createHmac('sha256', key).update(msg).digest()).map(b => b > 127 ? b - 256 : b)
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; }, getContent() { return t; } }) },
    _cache: cacheMap
  };
  vm.createContext(env);
  vm.runInContext(fs.readFileSync(__dirname + '/../Code.gs', 'utf8') + '\n;this.__exports={doPost,doGet,checkSetup,applyPins,clearCampData_,revokeAllSessions,append_,table_,setCell_,onEdit};', env);
  recompute(tabs);
  return env;
}
module.exports = { makeEnv };
