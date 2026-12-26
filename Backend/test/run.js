const { makeEnv } = require('./mock');
const assert = require('assert');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e.message || e).split('\n')[0]); } }

const env = makeEnv();
const X = env.__exports;
let rid = 0;
const num = v => (v === '' || v === undefined ? 0 : Number(v));
function call(body) { const o = X.doPost({ postData: { contents: JSON.stringify(body) } }); return JSON.parse(o.getContent()); }
function w(token, body) { return call(Object.assign({ token, requestId: 'req-' + (++rid) + '-xxxx' }, body)); }
function okd(r) { assert.ok(r.ok, JSON.stringify(r)); return r.data; }
function err(r, code, reason) { assert.ok(!r.ok, 'expected error, got ' + JSON.stringify(r).slice(0, 200)); assert.strictEqual(r.error.code, code, JSON.stringify(r.error)); if (reason) assert.strictEqual(r.error.reason, reason, JSON.stringify(r.error)); }

// ---- setup
t('checkSetup reports an empty Users tab', () => { const p = X.checkSetup(); assert.ok(p.some(x => /Users/.test(x))); });
function addUser(name, pin, active) {
  X.append_('Users', { username: name, display_name: name.toUpperCase(), new_pin: pin, active: active !== false, failed_attempts: 0, locked: false });
}
addUser('alex', '1234'); addUser('bea', '5678'); addUser('cy', '9999'); addUser('off', '1111', false); addUser('Dee', '4321'); addUser('zed', '0123');
t('checkSetup says PINs are waiting until applyPins runs', () => { const p = X.checkSetup(); assert.ok(p.some(x => /waiting in new_pin/.test(x))); });
t('applyPins hashes the PINs, clears new_pin, and creates the secret on first use', () => {
  const r = X.applyPins(); assert.strictEqual(r.applied.length, 6); assert.strictEqual(r.problems.length, 0);
  const d = JSON.stringify(env.tabs.Users.data); ['1234', '5678', '9999', '4321', '0123'].forEach(p => assert.ok(!d.includes(p), 'plain PIN left in the Users tab: ' + p));
  const u = X.table_('Users'); assert.ok(u.rows.every(x => x.new_pin === '' && x.salt && x.pin_hash));
});
t('applyPins gives each user a different salt and leaves already-set accounts alone when new_pin is empty', () => {
  const u = X.table_('Users'); assert.strictEqual(new Set(u.rows.map(x => x.salt)).size, u.rows.length);
  const before = JSON.stringify(u.rows.map(x => [x.salt, x.pin_hash])); X.applyPins(); assert.strictEqual(JSON.stringify(X.table_('Users').rows.map(x => [x.salt, x.pin_hash])), before);
});
t('checkSetup only complains about the switched-off account', () => { const p = X.checkSetup(); assert.strictEqual(p.length, 1); assert.ok(/off/.test(p[0]) && /not active/.test(p[0])); });
t('a PIN that is too short is not applied; a repeated user name (any case) is flagged', () => {
  addUser('ALEX', '12'); const r = X.applyPins(); assert.strictEqual(r.applied.length, 0); assert.ok(/4 to 12/.test(r.problems[0]));
  const p = X.checkSetup(); assert.ok(p.some(x => /appears twice/.test(x)));
  const u = X.table_('Users'); const row = u.rows.filter(x => x.username === 'ALEX')[0]; env.tabs.Users.data[row._row - 1] = ['', '', '', '', '', '', '', ''];
});

console.log('auth');
t('public GET retired', () => err(JSON.parse(X.doGet().getContent()), 'VALIDATION'));
t('no token -> SESSION_EXPIRED', () => err(call({ action: 'getStandings' }), 'SESSION_EXPIRED'));
t('garbage token -> SESSION_EXPIRED', () => err(call({ action: 'getStandings', token: 'x'.repeat(40) }), 'SESSION_EXPIRED'));
t('unknown user', () => err(call({ action: 'signIn', username: 'nobody', pin: '1234' }), 'UNKNOWN_USER'));
t('inactive user cannot sign in', () => err(call({ action: 'signIn', username: 'off', pin: '1111' }), 'FORBIDDEN'));
t('wrong pin counts down', () => { const r = call({ action: 'signIn', username: 'cy', pin: '0000' }); err(r, 'WRONG_PIN'); assert.strictEqual(r.error.triesLeft, 9); });
t('10th wrong pin locks, then correct pin still LOCKED', () => {
  for (let i = 0; i < 8; i++) err(call({ action: 'signIn', username: 'cy', pin: '0000' }), 'WRONG_PIN');
  err(call({ action: 'signIn', username: 'cy', pin: '0000' }), 'LOCKED');
  err(call({ action: 'signIn', username: 'cy', pin: '9999' }), 'LOCKED');
});
let A, B;
t('sign in alex and bea', () => {
  A = okd(call({ action: 'signIn', username: 'Alex', pin: '1234', device: 'phone A' }));
  B = okd(call({ action: 'signIn', username: 'bea', pin: '5678', device: 'phone B' }));
  assert.ok(A.token.length >= 60);
  const hrs = (new Date(A.expiresAt) - Date.now()) / 3600000; assert.ok(hrs > 119.9 && hrs <= 120);
  assert.strictEqual(A.user.displayName, 'ALEX');
});
t('pin never stored in plain text', () => assert.ok(!JSON.stringify(env.tabs.Users.data).includes('1234')));
t('user names are not case sensitive, both ways', () => {
  assert.strictEqual(okd(call({ action: 'signIn', username: 'DEE', pin: '4321' })).user.username, 'Dee');
  assert.ok(call({ action: 'signIn', username: ' dee ', pin: '4321' }).ok); assert.ok(call({ action: 'signIn', username: 'dEe', pin: '4321' }).ok);
  assert.ok(call({ action: 'signIn', username: 'ALEX', pin: '1234' }).ok);
});
t('user names ignore ALL spaces, not just the ends', () => {
  X.append_('Users', { username: 'Grace Tan', display_name: 'Grace', new_pin: '7777', active: true, failed_attempts: 0, locked: false }); X.applyPins();
  ['gracetan', 'Grace Tan', 'GRACETAN ', ' g r a c e t a n ', 'grace   tan'].forEach(n => assert.ok(call({ action: 'signIn', username: n, pin: '7777' }).ok, n));
  err(call({ action: 'signIn', username: '   ', pin: '7777' }), 'VALIDATION'); err(call({ action: 'signIn', username: 'grace', pin: '7777' }), 'UNKNOWN_USER');
  const G = okd(call({ action: 'signIn', username: 'gracetan', pin: '7777' })); assert.strictEqual(G.user.username, 'Grace Tan'); assert.ok(call({ action: 'getStandings', token: G.token }).ok);
  X.append_('Users', { username: 'GRACE tan', display_name: 'dup', active: true, failed_attempts: 0, locked: false });
  assert.ok(X.checkSetup().some(x => /appears twice/.test(x)));
  const u = X.table_('Users'); const dup = u.rows.filter(x => x.username === 'GRACE tan')[0]; env.tabs.Users.data[dup._row - 1] = ['', '', '', '', '', '', '', ''];
});
t('a PIN with a leading zero works', () => {
  assert.ok(call({ action: 'signIn', username: 'zed', pin: '0123' }).ok); err(call({ action: 'signIn', username: 'zed', pin: '123' }), 'VALIDATION'); err(call({ action: 'signIn', username: 'zed', pin: '0124' }), 'WRONG_PIN');
});
t('token stored only as hash', () => assert.ok(!JSON.stringify(env.tabs.Sessions.data).includes(A.token)));
const TA = () => A.token, TB = () => B.token;

console.log('read actions');
t('getConfig', () => { const d = okd(call({ action: 'getConfig', token: TA() })); assert.strictEqual(d.tokenHours, 120); assert.strictEqual(d.cardRoundsPerDay, 3); assert.strictEqual(d.cards.length, 9); assert.strictEqual(d.tribes.length, 4); assert.strictEqual(d.currentDay, 1); assert.ok(!('rockyGroundFactor' in d)); assert.strictEqual(d.cards[0].cardId, 'livingwater'); });
t('getStandings is POST-only and needs token', () => { const d = okd(call({ action: 'getStandings', token: TA() })); assert.strictEqual(d.tribes.length, 4); assert.strictEqual(d.latestEvent.eventId, 0); });
t('retired actions', () => ['getHands', 'drawHand', 'getRound', 'submitRound', 'chooseCard', 'overwriteCard', 'nope'].forEach(a => err(call({ action: a, token: TA() }), 'VALIDATION')));

console.log('awardSeeds');
t('write needs requestId', () => err(call({ action: 'awardSeeds', token: TA(), gameId: 'D1_CHEER', results: [{ entityId: 'T1', seeds: 5 }] }), 'VALIDATION'));
let aw;
t('tribe award', () => { aw = okd(w(TA(), { action: 'awardSeeds', gameId: 'D1_CHEER', results: [{ entityId: 'T1', seeds: 30 }, { entityId: 'T2', seeds: 20 }, { entityId: 'T3', seeds: 20 }, { entityId: 'T4', seeds: 10 }] })); assert.strictEqual(aw.scored, 'full'); assert.strictEqual(aw.gamePoints.T1, 30); });
t('ALREADY_SCORED without overwrite', () => err(w(TA(), { action: 'awardSeeds', gameId: 'D1_CHEER', results: [{ entityId: 'T1', seeds: 99 }] }), 'CONFLICT', 'ALREADY_SCORED'));
t('group game sums two groups, rejects tribe ids', () => {
  err(w(TA(), { action: 'awardSeeds', gameId: 'D1_MASS', results: [{ entityId: 'T1', seeds: 5 }] }), 'VALIDATION');
  const d = okd(w(TA(), { action: 'awardSeeds', gameId: 'D1_MASS', results: [{ entityId: 'T1A', seeds: 10 }, { entityId: 'T1B', seeds: 15 }] }));
  assert.strictEqual(d.gamePoints.T1, 25); assert.strictEqual(d.scored, 'partial');
});
t('container row refused; unknown game; non-integer', () => {
  err(w(TA(), { action: 'awardSeeds', gameId: 'D3_RACE', results: [{ entityId: 'T1', seeds: 1 }] }), 'VALIDATION');
  err(w(TA(), { action: 'awardSeeds', gameId: 'NOPE', results: [{ entityId: 'T1', seeds: 1 }] }), 'VALIDATION');
  const r = w(TA(), { action: 'awardSeeds', gameId: 'D1_WORD', results: [{ entityId: 'T1', seeds: 1.5 }] }); err(r, 'VALIDATION'); assert.ok(/results\[0\]\.seeds/.test(r.error.message));
});
t('consumeFlags refused, empty list ok', () => {
  err(w(TA(), { action: 'awardSeeds', gameId: 'D1_WORD', consumeFlags: ['F1'], results: [{ entityId: 'T1', seeds: 5 }] }), 'VALIDATION');
  okd(w(TA(), { action: 'awardSeeds', gameId: 'D1_WORD', consumeFlags: [], results: [{ entityId: 'T1', seeds: 5 }, { entityId: 'T2', seeds: 3 }] }));
});
t('container sums stations into tribe', () => { okd(w(TA(), { action: 'awardSeeds', gameId: 'D3_RACE_1', results: [{ entityId: 'T4', seeds: 7 }] })); const d = okd(call({ action: 'getStandings', token: TA() })); const t4 = d.tribes.find(x => x.tribeId === 'T4'); assert.strictEqual(t4.games, 17); });
t('getConfig passes CardDefs amount and fruit, blank or wrong cells as null', () => { const c = okd(call({ action: 'getConfig', token: TA() })).cards; const by = id => c.find(x => x.cardId === id); assert.strictEqual(by('livingwater').amount, 100); assert.strictEqual(by('photosynthesis').amount, 25); assert.strictEqual(by('photosynthesis').fruit, 'peach'); assert.strictEqual(by('shield').amount, null); assert.strictEqual(by('storms').amount, null); assert.strictEqual(by('rains').amount, 50); assert.strictEqual(by('rains').fruit, null); });
t('Amazing Race total placing is its own scorable game, outside the container', () => { const a = okd(w(TA(), { action: 'awardSeeds', gameId: 'D3_RACE_TOTAL', results: [{ entityId: 'T2', seeds: 160 }, { entityId: 'T1', seeds: 130 }, { entityId: 'T3', seeds: 100 }, { entityId: 'T4', seeds: 70 }] })); assert.strictEqual(a.scored, 'full'); assert.strictEqual(a.gamePoints.T2, 160); const g = okd(call({ action: 'getConfig', token: TA() })).games.find(x => x.gameId === 'D3_RACE_TOTAL'); assert.strictEqual(g.rowType, 'item'); assert.strictEqual(g.parentId, ''); okd(w(TA(), { action: 'undoLast', kind: 'award', awardId: a.awardId })); });
t('overwrite then undo restores previous value', () => {
  const o = okd(w(TA(), { action: 'awardSeeds', gameId: 'D1_CHEER', overwrite: true, results: [{ entityId: 'T1', seeds: 99 }] }));
  assert.strictEqual(o.gamePoints.T1, 99);
  const u = okd(w(TA(), { action: 'undoLast', kind: 'award' })); assert.strictEqual(u.awardId, o.awardId);
  const s = okd(call({ action: 'getTally', token: TA() })); assert.strictEqual(s.games.find(g => g.gameId === 'D1_CHEER').points.T1, 30);
});
t('undo of an award that a later overwrite replaced is refused; undoing the overwrite restores it', () => {
  const first = okd(w(TA(), { action: 'awardSeeds', gameId: 'FIN_PROPS', results: [{ entityId: 'T1', seeds: 10 }] }));
  const second = okd(w(TA(), { action: 'awardSeeds', gameId: 'FIN_PROPS', overwrite: true, results: [{ entityId: 'T1', seeds: 20 }] }));
  err(w(TA(), { action: 'undoLast', kind: 'award', awardId: first.awardId }), 'CONFLICT', 'LATER_AWARD_EXISTS');
  assert.strictEqual(okd(call({ action: 'getStandings', token: TA() })).tribes.find(x => x.tribeId === 'T1').finale, 20);
  okd(w(TA(), { action: 'undoLast', kind: 'award' }));
  assert.strictEqual(okd(call({ action: 'getStandings', token: TA() })).tribes.find(x => x.tribeId === 'T1').finale, 10);
  okd(w(TA(), { action: 'undoLast', kind: 'award', awardId: first.awardId }));
  assert.strictEqual(okd(call({ action: 'getStandings', token: TA() })).tribes.find(x => x.tribeId === 'T1').finale, 0);
  err(w(TA(), { action: 'undoLast', kind: 'award', awardId: first.awardId }), 'CONFLICT', 'NOTHING_TO_UNDO');
});
t('a row typed by hand into the Ledger counts, can be overwritten, and the overwrite can be undone', () => {
  X.append_('Ledger', { day: 4, category: 'finale', game_id: 'FIN_PROPS', tribe_id: 'T2', seeds: 3 });   // no entry_id, no status
  X.onEdit({});
  assert.strictEqual(okd(call({ action: 'getStandings', token: TA() })).tribes.find(x => x.tribeId === 'T2').finale, 3);
  const r = w(TA(), { action: 'awardSeeds', gameId: 'FIN_PROPS', results: [{ entityId: 'T2', seeds: 9 }] }); err(r, 'CONFLICT', 'ALREADY_SCORED'); assert.strictEqual(r.error.current, 3);
  okd(w(TA(), { action: 'awardSeeds', gameId: 'FIN_PROPS', overwrite: true, results: [{ entityId: 'T2', seeds: 9 }] }));
  assert.strictEqual(okd(call({ action: 'getStandings', token: TA() })).tribes.find(x => x.tribeId === 'T2').finale, 9);
  okd(w(TA(), { action: 'undoLast', kind: 'award' }));
  assert.strictEqual(okd(call({ action: 'getStandings', token: TA() })).tribes.find(x => x.tribeId === 'T2').finale, 3);
  const t = X.table_('Ledger', 16, 'tribe_id'); const row = t.rows.find(x => String(x.game_id) === 'FIN_PROPS' && String(x.tribe_id) === 'T2' && num(x.seeds) === 3);
  X.setCell_(t, row._row, 'status', 'Voided'); X.onEdit({});                               // hand-void it
  assert.strictEqual(okd(call({ action: 'getStandings', token: TA() })).tribes.find(x => x.tribeId === 'T2').finale, 0);
});
t('every score change is one Ledger row with a batch id', () => {
  const led = env.tabs.Ledger.data; const h = led[0]; const bi = h.indexOf('batch_id'), ci = h.indexOf('category');
  assert.ok(led.slice(1).every(r => !r[ci] || r[bi] || r[h.indexOf('entered_by')] === ''));
  assert.ok(led.slice(1).filter(r => r[ci]).length >= 6);
});

console.log('todaySeeds');
t('todaySeeds = day 1 game + daily seeds', () => { const d = okd(call({ action: 'getStandings', token: TA() })); const t1 = d.tribes.find(x => x.tribeId === 'T1'); assert.strictEqual(t1.todaySeeds, 30 + 25 + 5); const c = okd(call({ action: 'getCardDay', token: TA() })); assert.strictEqual(c.tribes.find(x => x.tribeId === 'T1').todaySeeds, 60); });

console.log('adjustments');
let adj;
t('adjustPoints adds to subtotal and total', () => { adj = okd(w(TA(), { action: 'adjustPoints', tribeId: 'T3', delta: 15, comment: 'Helped clean up' })); assert.strictEqual(adj.totals.adjustments, 15); assert.strictEqual(adj.totals.subtotal, 20 + 15); assert.ok(adj.adjustmentId); });
t('validation messages name the field', () => {
  assert.ok(/delta/.test(w(TA(), { action: 'adjustPoints', tribeId: 'T3', delta: 0, comment: 'abc' }).error.message));
  assert.ok(/comment/.test(w(TA(), { action: 'adjustPoints', tribeId: 'T3', delta: 1, comment: 'ab' }).error.message));
  assert.ok(/tribeId/.test(w(TA(), { action: 'adjustPoints', tribeId: 'T9', delta: 1, comment: 'abc' }).error.message));
});
t('comment starting with = stays text', () => { okd(w(TA(), { action: 'adjustPoints', tribeId: 'T2', delta: -5, comment: '=1+1 sneaky' })); const lh = env.tabs.Ledger.data[0]; const row = env.tabs.Ledger.data.filter(r => r[lh.indexOf('category')] === 'adjustment').slice(-1)[0]; assert.strictEqual(row[lh.indexOf('note')], '=1+1 sneaky'); });
t('undo adjustment (latest, then named), then NOTHING_TO_UNDO', () => {
  const u = okd(w(TA(), { action: 'undoLast', kind: 'adjustment' })); assert.strictEqual(u.totals.adjustments, 0);
  const u2 = okd(w(TA(), { action: 'undoLast', kind: 'adjustment', adjustmentId: adj.adjustmentId })); assert.strictEqual(u2.tribeId, 'T3');
  err(w(TA(), { action: 'undoLast', kind: 'adjustment' }), 'CONFLICT', 'NOTHING_TO_UNDO');
});

console.log('fruits');
t('awardFruits raises multiplier and bonus', () => { const d = okd(w(TA(), { action: 'awardFruits', gameId: 'D1_CHEER', awards: [{ tribeId: 'T1', fruit: 'peach', count: 2 }, { tribeId: 'T2', fruit: 'strawberry', count: 1 }] })); assert.strictEqual(d.tribes.T1.peaches, 2); assert.strictEqual(d.tribes.T1.multiplier, 1.1); });
t('NO_FRUIT on negative below zero', () => err(w(TA(), { action: 'awardFruits', awards: [{ tribeId: 'T3', fruit: 'peach', count: -1 }] }), 'CONFLICT', 'NO_FRUIT'));
t('fruit undo voids the rows and restores counts', () => { const u = okd(w(TA(), { action: 'undoLast', kind: 'fruit' })); const d = okd(call({ action: 'getStandings', token: TA() })); assert.strictEqual(d.tribes.find(x => x.tribeId === 'T1').peaches, 0); assert.ok(u.awardId.startsWith('FR')); err(w(TA(), { action: 'undoLast', kind: 'fruit' }), 'CONFLICT', 'NOTHING_TO_UNDO'); });

console.log('cards');
t('setCardRound', () => { assert.strictEqual(okd(w(TA(), { action: 'setCardRound', round: 2 })).round, 2); err(w(TA(), { action: 'setCardRound', round: 4 }), 'VALIDATION'); assert.strictEqual(okd(call({ action: 'getCardDay', token: TB() })).round, 2); });
t('target rules', () => {
  err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'bird', effects: [] }), 'VALIDATION');
  err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'bird', targetTribeId: 'T1', effects: [] }), 'VALIDATION');
  err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'shield', targetTribeId: 'T2', effects: [] }), 'VALIDATION');
  err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'storms', targetTribeId: 'T2', effects: [] }), 'VALIDATION');
  err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'nothing', effects: [] }), 'VALIDATION');
  err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'shield', respondsToPlayId: 'P99', effects: [] }), 'VALIDATION');
});
let bird, shield;
t('attack applies immediately and stamps the round', () => {
  bird = okd(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'Bird Is Hungry', targetTribeId: 'T2', effects: [{ tribeId: 'T2', seeds: -2, suggestedSeeds: -2 }, { tribeId: 'T1', seeds: 2 }] }));
  assert.strictEqual(bird.round, 2);
  const d = okd(call({ action: 'getStandings', token: TA() })); assert.strictEqual(d.tribes.find(x => x.tribeId === 'T2').cards, -2); assert.strictEqual(d.tribes.find(x => x.tribeId === 'T1').cards, 2);
});
t('response (Shield) reverses effects; suggestedSeeds kept next to final seeds', () => {
  shield = okd(w(TB(), { action: 'playCard', tribeId: 'T2', card: 'shield', respondsToPlayId: bird.playId, effects: [{ tribeId: 'T2', seeds: 2, suggestedSeeds: 2 }, { tribeId: 'T1', seeds: -1, suggestedSeeds: -2 }] }));
  const day = okd(call({ action: 'getCardDay', token: TA() })); const p = day.plays.find(x => x.playId === shield.playId);
  assert.strictEqual(p.respondsToPlayId, bird.playId); assert.strictEqual(p.effects[1].seeds, -1); assert.strictEqual(p.effects[1].suggestedSeeds, -2);
});
t('Reap What You Sow needs a target even as a response', () => {
  err(w(TA(), { action: 'playCard', tribeId: 'T2', card: 'reap', respondsToPlayId: bird.playId, effects: [] }), 'VALIDATION');
  okd(w(TA(), { action: 'playCard', tribeId: 'T2', card: 'reap', targetTribeId: 'T3', respondsToPlayId: bird.playId, effects: [{ tribeId: 'T3', seeds: -2 }] }));
});
t('flags refused', () => { err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'shield', effects: [{ tribeId: 'T1', seeds: 0, flag: 'halve_next_award' }] }), 'VALIDATION'); });
t('HAS_RESPONSES unless voidResponses; default undo takes the newest play', () => {
  err(w(TA(), { action: 'undoLast', kind: 'play', playId: bird.playId }), 'CONFLICT', 'HAS_RESPONSES');
  const u = okd(w(TA(), { action: 'undoLast', kind: 'play' })); assert.strictEqual(u.voidedPlayIds.length, 1);   // the Reap play
  const u2 = okd(w(TA(), { action: 'undoLast', kind: 'play', playId: bird.playId, voidResponses: true })); assert.deepStrictEqual(u2.voidedPlayIds.sort(), [bird.playId, shield.playId].sort());
  const d = okd(call({ action: 'getStandings', token: TA() })); assert.strictEqual(d.tribes.find(x => x.tribeId === 'T2').cards, 0);
  err(w(TA(), { action: 'undoLast', kind: 'play' }), 'CONFLICT', 'NOTHING_TO_UNDO');
});
t('Photosynthesis: not enough seeds, then ok', () => {
  const r = w(TA(), { action: 'playCard', tribeId: 'T4', card: 'photosynthesis', effects: [{ tribeId: 'T4', seeds: -20, fruit: 'peach', fruitDelta: 1 }] });
  err(r, 'CONFLICT', 'NOT_ENOUGH_SEEDS');           // T4 has 17 seeds
  okd(w(TA(), { action: 'adjustPoints', tribeId: 'T4', delta: 10, comment: 'top up' }));
  const p = okd(w(TA(), { action: 'playCard', tribeId: 'T4', card: 'photosynthesis', effects: [{ tribeId: 'T4', seeds: -20, fruit: 'peach', fruitDelta: 1 }] }));
  const d = okd(call({ action: 'getStandings', token: TA() })); const t4 = d.tribes.find(x => x.tribeId === 'T4'); assert.strictEqual(t4.peaches, 1); assert.strictEqual(t4.cards, -20); assert.strictEqual(t4.multiplier, 1.05);
  assert.ok(p.effects[0].fruit === 'peach');
});
t('Thorn Trap steals a fruit; NO_FRUIT when victim has none; undo restores', () => {
  err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'thorn', targetTribeId: 'T3', effects: [{ tribeId: 'T3', seeds: 0, fruit: 'strawberry', fruitDelta: -1 }, { tribeId: 'T1', seeds: 0, fruit: 'strawberry', fruitDelta: 1 }] }), 'CONFLICT', 'NO_FRUIT');
  const th = okd(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'thorn', targetTribeId: 'T4', effects: [{ tribeId: 'T4', seeds: 0, fruit: 'peach', fruitDelta: -1 }, { tribeId: 'T1', seeds: 0, fruit: 'peach', fruitDelta: 1 }] }));
  let d = okd(call({ action: 'getStandings', token: TA() })); assert.strictEqual(d.tribes.find(x => x.tribeId === 'T4').peaches, 0); assert.strictEqual(d.tribes.find(x => x.tribeId === 'T1').peaches, 1);
  okd(w(TA(), { action: 'undoLast', kind: 'play' }));
  d = okd(call({ action: 'getStandings', token: TA() })); assert.strictEqual(d.tribes.find(x => x.tribeId === 'T4').peaches, 1);
});
t('undo refused if a later play spent the fruit', () => {
  // T4 holds 1 peach from Photosynthesis. T4 loses it to a Thorn Trap by T1, then undoing Photosynthesis would go below 0.
  okd(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'thorn', targetTribeId: 'T4', effects: [{ tribeId: 'T4', seeds: 0, fruit: 'peach', fruitDelta: -1 }, { tribeId: 'T1', seeds: 0, fruit: 'peach', fruitDelta: 1 }] }));
  const photo = env.tabs.CardPlays.data.find(r => r[5] === 'Photosynthesis' && r[7] === 'Applied');
  err(w(TA(), { action: 'undoLast', kind: 'play', playId: photo[0] }), 'CONFLICT', 'NO_FRUIT');
  okd(w(TA(), { action: 'undoLast', kind: 'play' }));
});
t('fruit fields come as a pair', () => err(w(TA(), { action: 'playCard', tribeId: 'T1', card: 'shield', effects: [{ tribeId: 'T1', seeds: 0, fruit: 'peach' }] }), 'VALIDATION'));

console.log('live feed');
t('without since: only the latest id', () => { const d = okd(call({ action: 'getLive', token: TA() })); assert.ok(d.eventId > 10); assert.deepStrictEqual(d.events, []); });
t('with since: events after, oldest first, card play included', () => {
  const base = okd(call({ action: 'getLive', token: TA() })).eventId;
  const p = okd(w(TA(), { action: 'playCard', tribeId: 'T3', card: 'storms', effects: [{ tribeId: 'T3', seeds: 45 }, { tribeId: 'T1', seeds: -15 }] }));
  okd(w(TA(), { action: 'adjustPoints', tribeId: 'T1', delta: 3, comment: 'live test' }));
  const d = okd(call({ action: 'getLive', token: TB(), sinceEventId: base }));
  assert.strictEqual(d.events.length, 2); assert.strictEqual(d.events[0].type, 'card'); assert.strictEqual(d.events[0].play.playId, p.playId); assert.strictEqual(d.events[1].type, 'adjustment'); assert.ok(d.events[0].eventId < d.events[1].eventId);
  assert.strictEqual(d.eventId, d.events[1].eventId);
  assert.strictEqual(JSON.stringify(okd(call({ action: 'getLive', token: TB(), sinceEventId: d.eventId })).events), '[]');
});
t('only the newest 10, truncated flag', () => { const base = okd(call({ action: 'getLive', token: TA() })).eventId; for (let i = 0; i < 12; i++) okd(w(TA(), { action: 'adjustPoints', tribeId: 'T1', delta: 1, comment: 'bulk ' + i })); const d = okd(call({ action: 'getLive', token: TA(), sinceEventId: base })); assert.strictEqual(d.events.length, 10); assert.strictEqual(d.truncated, true); assert.strictEqual(d.events[9].eventId, d.eventId); });
t('getLive does not read the sheet when nothing changed', () => {
  const id = okd(call({ action: 'getLive', token: TA() })).eventId;
  const sh = env.tabs.Events; const orig = sh.getRange.bind(sh); let reads = 0; sh.getRange = (...a) => { reads++; return orig(...a); };
  const tabsRead = []; Object.values(env.tabs).forEach(s => { const g = s.getRange.bind(s); if (s !== sh) s.getRange = (...a) => { tabsRead.push(s.name); return g(...a); }; });
  const d = okd(call({ action: 'getLive', token: TA(), sinceEventId: id })); assert.deepStrictEqual(d.events, []);
  sh.getRange = orig; assert.strictEqual(reads, 0, 'Events read ' + reads); assert.deepStrictEqual(tabsRead, [], 'sheets read: ' + tabsRead.join(','));
});
t('getStandings latestEvent.eventId and type', () => { const d = okd(call({ action: 'getStandings', token: TA() })); assert.strictEqual(d.latestEvent.type, 'adjustment'); assert.strictEqual(d.latestEvent.eventId, okd(call({ action: 'getLive', token: TA() })).eventId); });
t('feed has detail incl. the comment', () => { const d = okd(call({ action: 'getFeed', token: TA(), limit: 3 })); assert.strictEqual(d.events.length, 3); assert.ok(d.events[0].detail.comment); });

// ---- feed: day, voided, types; fruit undo label; container status (CR1-CR3, CR6)
t('getFeed gives day and voided; undo marks the award voided', () => {
  const a = okd(w(TA(), { action: 'adjustPoints', tribeId: 'T2', delta: 3, comment: 'feed test' }));
  let f = okd(call({ action: 'getFeed', token: TA(), limit: 5 })); const e = f.events.find(x => x.type === 'adjustment' && x.detail.adjustmentId === a.adjustmentId);
  assert.strictEqual(e.voided, false); assert.strictEqual(typeof e.day, 'number');
  okd(w(TA(), { action: 'undoLast', kind: 'adjustment' }));
  f = okd(call({ action: 'getFeed', token: TA(), limit: 5 })); assert.strictEqual(f.events.find(x => x.eventId === e.eventId).voided, true);
});
t('getFeed types filter applies before the limit', () => {
  for (let i = 0; i < 4; i++) okd(w(TA(), { action: 'adjustPoints', tribeId: 'T1', delta: 1, comment: 'filler ' + i }));
  const f = okd(call({ action: 'getFeed', token: TA(), limit: 2, types: ['award'] })); assert.ok(f.events.length >= 1 && f.events.every(x => x.type === 'award'));
  err(call({ action: 'getFeed', token: TA(), types: 'award' }), 'VALIDATION');
});
t('fruit undo label names the tribe and fruit, not an id', () => {
  okd(w(TA(), { action: 'awardFruits', awards: [{ tribeId: 'T3', fruit: 'strawberry', count: 1 }] }));
  okd(w(TA(), { action: 'undoLast', kind: 'fruit' }));
  const f = okd(call({ action: 'getFeed', token: TA(), limit: 1 })); assert.ok(!/FR\d/.test(f.events[0].label), f.events[0].label); assert.ok(/strawberry/.test(f.events[0].label));
});
t('container scored comes from its stations', () => {
  const g = () => okd(call({ action: 'getConfig', token: TA() })).games.find(x => x.gameId === 'D3_RACE');
  okd(w(TA(), { action: 'awardSeeds', gameId: 'D3_RACE_1', results: [{ entityId: 'T1', seeds: 2 }], overwrite: true }));
  assert.notStrictEqual(g().scored, 'none');
  const tl = okd(call({ action: 'getTally', token: TA() })).games.find(x => x.gameId === 'D3_RACE'); assert.strictEqual(tl.scored, g().scored);
});

console.log('idempotency');
t('same requestId replays the original reply once', () => {
  const body = { action: 'adjustPoints', tribeId: 'T2', delta: 4, comment: 'replay test', token: TA(), requestId: 'fixed-req-id-1' };
  const n0 = env.tabs.Ledger.getLastRow(); const first = call(body); const second = call(body);
  assert.ok(first.ok && !first.replayed); assert.ok(second.ok && second.replayed === true && second.data.replayed === true);
  assert.strictEqual(second.data.adjustmentId, first.data.adjustmentId); assert.strictEqual(env.tabs.Ledger.getLastRow(), n0 + 1);
});
t('replay still works after the cache is lost (audit log backstop)', () => {
  const body = { action: 'adjustPoints', tribeId: 'T2', delta: 4, comment: 'replay test 2', token: TA(), requestId: 'fixed-req-id-2' };
  const first = call(body); env._cache.delete('rq:fixed-req-id-2'); const n0 = env.tabs.Ledger.getLastRow(); const second = call(body);
  assert.ok(second.replayed); assert.strictEqual(second.data.adjustmentId, first.data.adjustmentId); assert.strictEqual(env.tabs.Ledger.getLastRow(), n0);
});

console.log('revocation');
t('inactive user -> FORBIDDEN on writes immediately and on reads after the manual edit', () => {
  const u = X.table_('Users'); const bea = u.rows.find(r => r.username === 'bea');
  X.setCell_(u, bea._row, 'active', false); X.onEdit({});
  err(w(TB(), { action: 'adjustPoints', tribeId: 'T1', delta: 1, comment: 'nope' }), 'FORBIDDEN');
  err(call({ action: 'getLive', token: TB() }), 'FORBIDDEN');
  err(call({ action: 'getStandings', token: TB() }), 'FORBIDDEN');
  assert.ok(call({ action: 'getStandings', token: TA() }).ok);
});
t('write path revokes even if the read cache is stale', () => {
  const u = X.table_('Users'); const bea = u.rows.find(r => r.username === 'bea'); X.setCell_(u, bea._row, 'active', true); X.onEdit({});
  assert.ok(call({ action: 'getLive', token: TB() }).ok);                         // cached as ok
  X.setCell_(u, bea._row, 'active', false);                                        // no onEdit (script edit)
  err(w(TB(), { action: 'adjustPoints', tribeId: 'T1', delta: 1, comment: 'nope' }), 'FORBIDDEN');
  X.setCell_(u, bea._row, 'active', true); X.onEdit({});
});
t('Sessions revoked = TRUE -> FORBIDDEN, expired -> SESSION_EXPIRED, deleted row -> SESSION_EXPIRED', () => {
  const s = X.table_('Sessions'); const rowB = s.rows.find(r => r.username === 'bea');
  X.setCell_(s, rowB._row, 'revoked', true); X.onEdit({}); err(call({ action: 'getLive', token: TB() }), 'FORBIDDEN');
  X.setCell_(s, rowB._row, 'revoked', false); X.setCell_(s, rowB._row, 'expires_at', new Date(Date.now() - 5000).toISOString()); X.onEdit({}); err(call({ action: 'getLive', token: TB() }), 'SESSION_EXPIRED');
  env.tabs.Sessions.data[rowB._row - 1] = ['', '', '', '', '', '']; X.onEdit({}); err(call({ action: 'getLive', token: TB() }), 'SESSION_EXPIRED');
});
t('signOut ends the session', () => { const C = okd(call({ action: 'signIn', username: 'alex', pin: '1234' })); okd(call({ action: 'signOut', token: C.token })); err(call({ action: 'getStandings', token: C.token }), 'SESSION_EXPIRED'); });
t('revokeAllSessions then FORBIDDEN', () => { X.revokeAllSessions(); err(call({ action: 'getStandings', token: TA() }), 'FORBIDDEN'); });
t('typing a new PIN and running applyPins unlocks a locked account', () => { const u = X.table_('Users'); const cy = u.rows.find(x => x.username === 'cy'); err(call({ action: 'signIn', username: 'cy', pin: '9999' }), 'LOCKED'); X.setCell_(u, cy._row, 'new_pin', '2468'); X.applyPins(); assert.ok(call({ action: 'signIn', username: 'cy', pin: '2468' }).ok); err(call({ action: 'signIn', username: 'cy', pin: '9999' }), 'WRONG_PIN'); });
t('an account with no PIN yet cannot sign in', () => { X.append_('Users', { username: 'nopin', display_name: 'N', active: true, failed_attempts: 0, locked: false }); err(call({ action: 'signIn', username: 'nopin', pin: '1234' }), 'FORBIDDEN'); });
t('no-PIN sign-in carries reason NO_PIN', () => { err(call({ action: 'signIn', username: 'nopin', pin: '1234' }), 'FORBIDDEN', 'NO_PIN'); });
t('setDay changes currentDay and todaySeeds base', () => { const C = okd(call({ action: 'signIn', username: 'alex', pin: '1234' })); okd(w(C.token, { action: 'setDay', day: 3 })); assert.strictEqual(okd(call({ action: 'getConfig', token: C.token })).currentDay, 3); err(w(C.token, { action: 'setDay', day: 9 }), 'VALIDATION'); });
t('bad JSON body -> VALIDATION', () => { const o = JSON.parse(X.doPost({ postData: { contents: 'not json' } }).getContent()); err(o, 'VALIDATION'); });

console.log('reset');
t('clearCampData_ wipes activity, keeps accounts, and tells open phones to reload', () => {
  const C = okd(call({ action: 'signIn', username: 'alex', pin: '1234' }));
  okd(w(C.token, { action: 'setDay', day: 2 })); okd(w(C.token, { action: 'setCardRound', round: 3 }));
  const before = okd(call({ action: 'getLive', token: C.token })).eventId; assert.ok(before > 5);
  const users = JSON.stringify(env.tabs.Users.data);
  const c = X.clearCampData_(); assert.ok(c.Ledger > 5 && c.Events > 5);
  assert.strictEqual(env.tabs.Ledger.getLastRow(), 1); assert.strictEqual(env.tabs.Events.getLastRow(), 1); assert.strictEqual(env.tabs.CardPlays.getLastRow(), 1); assert.strictEqual(env.tabs.AuditLog.getLastRow(), 1);
  assert.strictEqual(JSON.stringify(env.tabs.Users.data), users);
  assert.strictEqual(okd(call({ action: 'getConfig', token: C.token })).currentDay, 1);
  assert.strictEqual(okd(call({ action: 'getCardDay', token: C.token })).round, 1);
  const st = okd(call({ action: 'getStandings', token: C.token })); assert.ok(st.tribes.every(x => x.total === 0)); assert.strictEqual(st.latestEvent.eventId, 0);
  const live = okd(call({ action: 'getLive', token: C.token, sinceEventId: before })); assert.strictEqual(live.truncated, true); assert.strictEqual(live.eventId, 0);
  okd(w(C.token, { action: 'adjustPoints', tribeId: 'T1', delta: 5, comment: 'after reset' }));
  const l2 = okd(call({ action: 'getLive', token: C.token, sinceEventId: 0 })); assert.strictEqual(l2.events.length, 1); assert.strictEqual(l2.events[0].eventId, 1);
  assert.ok(call({ action: 'getStandings', token: C.token }).ok);          // session survived the reset
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
