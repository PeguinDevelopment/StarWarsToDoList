/* Holonet Command – Studien-Kommandozentrale.
   Aufbau: Zustand (state) → render() baut die Ansicht neu, Klicks laufen über data-action. Alles bleibt lokal im Browser. */
(() => {
  'use strict';
  const D = window.SW, G = window.GFX;
  const KEY = 'holonet-command-v1';
  const SCHEMA = 1;
  const $ = s => document.querySelector(s);

  // ---------- Helfer ----------
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const isoDay = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const validDay = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const dt = iso => new Date(iso + 'T12:00');
  const addDays = (iso, n) => isoDay(dt(iso).getTime() + n * 864e5);
  const daysBetween = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
  const daysLeft = iso => daysBetween(isoDay(), iso);
  const fmtDay = iso => dt(iso).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
  function dueLabel(iso) {
    const n = daysLeft(iso);
    if (n === 0) return 'heute';
    if (n === 1) return 'morgen';
    if (n < 0) return `überfällig (${fmtDay(iso)})`;
    return n < 7 ? fmtDay(iso) : `${fmtDay(iso)} · in ${n} T.`;
  }
  const weekStart = (t = Date.now()) => { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDay(d.getTime()); };
  const fmtRes = cost => Object.entries(cost).map(([k, v]) => `<span class="res-chip r-${k}" title="${D.RESOURCES[k].name}">${D.RESOURCES[k].icon} ${Math.round(v * 10) / 10}</span>`).join('');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Zustand ----------
  function defaultState() {
    return {
      app: 'holonet-command', schema: SCHEMA, createdAt: Date.now(),
      faction: null, callsign: '',
      res: { credits: 0, durastahl: 0, tibanna: 0, kyber: 0 },
      xp: 0, rankIdx: 0,
      modules: [],        // { id, name, planet, ects, exam, passed, createdAt }
      sectors: clone(D.DEFAULT_SECTORS),
      tasks: [],          // { id, title, moduleId, sectorId, kind, size, due, important, subs:[{id,t,done}], note, repeat, done, doneAt, reward }
      parts: {},          // Bauteil-ID → Anzahl
      fleet: [],          // { id, ship: 'fraktion:klasse', builtAt, station }
      conquered: [],      // eroberte freie Planeten (IDs)
      focus: null,        // laufender Sprung { start, end, min, moduleId }
      focusLog: [],       // { at, min, moduleId }
      log: [],            // { at, text }
      msg: null,          // letzter Funkspruch { from, text, at }
      lastTribute: isoDay(),
      settings: { focusMin: 25 },
      tutorialDone: false,
      templates: [],      // Vorlagen: { id, title, moduleId, sectorId, kind, size, important, repeat, note, subs: [Text] }
      archive: [],        // aufgeräumte erledigte Missionen, nur für die Statistik: { at, moduleId }
    };
  }
  function migrate(s) {
    const d = defaultState();
    for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
    s.res = Object.assign({ credits: 0, durastahl: 0, tibanna: 0, kyber: 0 }, s.res);
    s.settings = Object.assign(d.settings, s.settings);
    if (!Array.isArray(s.templates)) s.templates = [];
    if (!Array.isArray(s.archive)) s.archive = [];
    s.schema = SCHEMA;
    return s;
  }
  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return migrate(JSON.parse(raw)); } catch (e) { console.warn(e); }
    return defaultState();
  }
  let state = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('⚠ Speichern fehlgeschlagen – bitte ein Backup exportieren.'); }
  }

  const ui = { search: '', showWait: {}, oneSkip: [], back: null, tut: null, view: 'bruecke', filter: 'alle', showDone: false, sheet: null, holoTimer: 0, undo: null };
  const F = () => D.FACTIONS[state.faction] || D.FACTIONS.rebellen;

  // ---------- Abgeleitete Werte ----------
  const moduleById = id => state.modules.find(m => m.id === id);
  const sectorById = id => state.sectors.find(s => s.id === id);
  const planetById = id => D.PLANETS.find(p => p.id === id);
  const rankName = (i = state.rankIdx) => F().ranks[Math.min(i, F().ranks.length - 1)];
  const rankFor = xp => D.RANK_XP.reduce((r, need, i) => (xp >= need ? i : r), 0);
  const examsPassed = () => state.modules.filter(m => m.passed).length;
  const ectsTotal = () => state.modules.filter(m => m.passed).reduce((a, m) => a + (+m.ects || 0), 0);
  const fleetPower = () => state.fleet.reduce((a, s) => a + (D.CLASSES[D.shipClass(s.ship)]?.power || 0), 0);
  const isStudy = t => !!t.moduleId;
  const moduleTasks = mid => state.tasks.filter(t => t.moduleId === mid);
  function readiness(m) {
    const ts = moduleTasks(m.id);
    const total = ts.reduce((a, t) => a + (t.size || 1), 0);
    const done = ts.filter(t => t.done).reduce((a, t) => a + (t.size || 1), 0);
    return m.passed ? 1 : total ? done / total : 0;
  }
  function stage(m) {
    if (m.passed) return F().win[0].toUpperCase() + F().win.slice(1);
    const r = readiness(m);
    if (!moduleTasks(m.id).some(t => t.done)) return 'Aufklärung';
    return r < 0.4 ? 'Brückenkopf' : r < 0.8 ? 'Offensive' : 'Kontrolle';
  }
  const focusMinutes = (mid, since = 0) => state.focusLog.filter(f => (!mid || f.moduleId === mid) && f.at >= since).reduce((a, f) => a + f.min, 0);
  /* Wartet auf etwas: t.wait = { for: 'Rückmeldung Prüfungsamt', until: 'JJJJ-MM-TT' | null }.
     Solange sie wartet, steht sie eingeklappt unter „⏸ wartet“; ab „until“ taucht sie zum Nachschauen unter „Für heute“ auf. */
  const waitBack = t => !!t.wait && !t.done && !!validDay(t.wait.until) && t.wait.until <= isoDay();
  const isWaiting = t => !!t.wait && !t.done && !waitBack(t);
  // Für heute: selbst ausgewählt, für heute (oder früher) geplant oder Nachschau-Tag erreicht
  const isToday = t => !t.done && !isWaiting(t) && (t.today || (!!t.due && t.due <= isoDay()) || waitBack(t));
  const targetName = t => (t.moduleId ? (moduleById(t.moduleId)?.name || 'Modul') : (sectorById(t.sectorId)?.name || 'Nebenmission'));
  const targetPlanet = t => (t.moduleId ? planetById(moduleById(t.moduleId)?.planet) : null);

  // ---------- Ressourcen, XP, Funksprüche ----------
  function gain(res, factor = 1) { for (const [k, v] of Object.entries(res)) state.res[k] = Math.max(0, (state.res[k] || 0) + v * factor); }
  const canPay = cost => Object.entries(cost).every(([k, v]) => (state.res[k] || 0) + 1e-9 >= v);
  function addXp(n) {
    state.xp = Math.max(0, state.xp + n);
    const r = rankFor(state.xp);
    if (r > state.rankIdx) {
      state.rankIdx = r;
      gain(D.REWARD.rankUp);
      logEntry(`Beförderung zum ${rankName(r)}.`);
      say('rank', {}, true);
    } else if (r < state.rankIdx) state.rankIdx = r;
  }
  function logEntry(text) { state.log.unshift({ at: Date.now(), text }); state.log.length = Math.min(state.log.length, 300); }
  function say(ev, vars = {}, big = false) {
    const pool = D.MESSAGES[ev]; if (!pool) return;
    const lines = [...(pool.all || []), ...(pool[state.faction] || [])];
    const v = Object.assign({ rank: rankName(), win: F().win, planet: 'das Zielsystem', name: '', min: '' }, vars);
    const text = pick(lines).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
    state.msg = { from: pick(F().senders), text, at: Date.now() };
    showHolo(state.msg, big);
  }

  // ---------- Gegenangriffe (optional, im ☰-Menü) ----------
  /* Bleibt ein Fach RAID_DAYS Tage ohne erledigte Mission und ohne Sprung, greift der Feind den Planeten an.
     Die nächste Mission oder der nächste Sprung für das Fach wehrt ihn ab und bringt einen Bonus. Verlieren kann man nichts. */
  const RAID_DAYS = 14, RAID_BONUS = { credits: 40, kyber: 1 }, RAID_XP = 20;
  function lastActivity(m) {
    return Math.max(m.createdAt || 0, state.settings.raidsOn || 0, m.raidEnd || 0,
      ...state.tasks.filter(t => t.moduleId === m.id && t.doneAt).map(t => t.doneAt),
      ...state.focusLog.filter(f => f.moduleId === m.id).map(f => f.at));
  }
  // „Das Imperium greift … an“ / „Die Rebellen greifen … an“
  const ENEMY = { Imperium: ['Das Imperium', 'greift', 'zieht sich'], Rebellen: ['Die Rebellen', 'greifen', 'ziehen sich'], Separatisten: ['Die Separatisten', 'greifen', 'ziehen sich'], Jedi: ['Die Jedi', 'greifen', 'ziehen sich'] };
  const enemy = () => ENEMY[F().enemy] || ['Der Feind', 'greift', 'zieht sich'];
  const attacks = name => `${enemy()[0]} ${enemy()[1]} ${name} an`;
  const raided = () => state.modules.filter(m => m.raid && !m.passed);
  function raidAlert(m) {
    const p = planetById(m.planet);
    showHolo({ from: pick(F().senders), text: `Alarm! ${attacks(p?.name || m.name)}. ${m.name} lag zu lange brach. Eine Mission oder ein Sprung für das Fach wehrt den Angriff ab.` }, true);
  }
  function checkRaids() {
    if (!state.settings.raids) return;
    const now = Date.now(); let first = null;
    for (const m of state.modules) {
      if (m.passed || m.raid) continue;
      if (now - lastActivity(m) >= RAID_DAYS * 864e5) {
        m.raid = { at: now }; first = first || m;
        logEntry(`Gegenangriff: ${attacks(planetById(m.planet)?.name || m.name)}.`);
      }
    }
    if (first) { save(); raidAlert(first); }
  }
  function defend(mid) {
    const m = moduleById(mid); if (!m?.raid) return false;
    m.raid = null; m.raidEnd = Date.now();
    gain(RAID_BONUS); addXp(RAID_XP);
    const name = planetById(m.planet)?.name || m.name;
    logEntry(`Angriff auf ${name} abgewehrt.`);
    setTimeout(() => showHolo({ from: pick(F().senders), text: `Angriff auf ${name} abgewehrt! ${enemy()[0]} ${enemy()[2]} zurück. Bonus: 40 Credits und 1 Kyberkristall.` }, true), 400);
    return true;
  }

  // ---------- Missionen ----------
  function newTask(p = {}) {
    return Object.assign({ id: 't' + uid(), title: '', moduleId: null, sectorId: null, kind: 'mission', size: 2, due: null, important: false,
      subs: [], note: '', repeat: null, today: false, wait: null, done: false, doneAt: null, reward: null, createdAt: Date.now() }, p);
  }
  function completeTask(t) {
    const size = t.size || 1;
    const res = isStudy(t) ? D.REWARD.study(size) : D.REWARD.side(size);
    const onTime = t.kind === 'abgabe' && (!t.due || isoDay() <= t.due);
    if (onTime) for (const [k, v] of Object.entries(D.REWARD.abgabeOnTime)) res[k] = (res[k] || 0) + v;
    const xp = (isStudy(t) ? D.XP.study : D.XP.side) * size;
    t.done = true; t.doneAt = Date.now(); t.reward = { res, xp }; t.today = false; t.wait = null;
    gain(res);
    const p = targetPlanet(t);
    logEntry(`Mission erfüllt: ${t.title}${p ? ' (' + p.name + ')' : ''}`);
    if (t.repeat) spawnRepeat(t);
    const before = state.rankIdx;
    addXp(xp);
    const defended = t.moduleId && defend(t.moduleId);
    if (state.rankIdx === before && !defended) say(onTime ? 'abgabe' : 'mission', { planet: p ? p.name : targetName(t) });
    return res;
  }
  function uncompleteTask(t) {
    if (t.reward) { gain(t.reward.res, -1); addXp(-t.reward.xp); }
    t.done = false; t.doneAt = null; t.reward = null;
    // die noch unberührte nächste Runde einer Wiederholung wieder entfernen
    if (t.repeat && t.nextId) { const n = state.tasks.find(x => x.id === t.nextId); if (n && !n.done && !n.subs.some(s => s.done)) state.tasks = state.tasks.filter(x => x !== n); t.nextId = null; }
  }
  function nextRepeat(r, from = isoDay()) {
    if (r === 'day') return addDays(from, 1);
    if (r === 'week') return addDays(from, 7);
    const d = dt(from), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return isoDay(d.getTime());
  }
  function spawnRepeat(t) {
    const n = newTask({ title: t.title, moduleId: t.moduleId, sectorId: t.sectorId, kind: t.kind, size: t.size, important: t.important,
      note: t.note, repeat: t.repeat, due: nextRepeat(t.repeat), subs: t.subs.map(s => ({ id: 's' + uid(), t: s.t, done: false })) });
    state.tasks.push(n); t.nextId = n.id;
  }
  function toggleTask(id, ev) {
    const t = state.tasks.find(x => x.id === id); if (!t) return;
    const snap = clone(state);
    if (t.done) { uncompleteTask(t); toast('Mission wieder offen.'); }
    else {
      const res = completeTask(t);
      fx(ev, res);
      ui.undo = snap;
      toast(`✓ ${esc(t.title)}`, true);
    }
    save(); render();
  }
  const RLABEL = { day: 'täglich', week: 'wöchentlich', month: 'monatlich' };

  // ---------- Tribut (passives Einkommen eroberter Systeme) ----------
  function tributePerDay() {
    const sum = {}, add = (y, f = 1) => { for (const [k, v] of Object.entries(y)) sum[k] = (sum[k] || 0) + v * f; };
    const stationed = new Set(state.fleet.map(s => s.station).filter(Boolean));
    for (const id of state.conquered) { const p = planetById(id); if (p) add(p.yield, stationed.has(id) ? 2 : 1); }
    for (const m of state.modules) {
      const f = stationed.has(m.planet) ? 2 : 1;
      if (m.passed) add({ credits: 12, durastahl: 2 }, f);
      else if (stage(m) === 'Kontrolle') add({ credits: 5 }, f);
    }
    return sum;
  }
  function collectTribute() {
    const today = isoDay();
    if (!validDay(state.lastTribute) || state.lastTribute >= today) { state.lastTribute = today; return; }
    const days = Math.min(7, daysBetween(state.lastTribute, today));
    state.lastTribute = today;
    const per = tributePerDay();
    if (!Object.keys(per).length) return;
    gain(per, days);
    const parts = Object.entries(per).map(([k, v]) => `${Math.round(v * days * 10) / 10} ${D.RESOURCES[k].name}`).join(', ');
    logEntry(`Tribut für ${days} Tag${days > 1 ? 'e' : ''}: ${parts}`);
    setTimeout(() => toast(`Tribut eingegangen: ${parts}`), 600);
  }

  // ---------- Werft ----------
  function craft(pid) {
    const p = D.PARTS[pid]; if (!p || !canPay(p.cost)) return;
    gain(p.cost, -1); state.parts[pid] = (state.parts[pid] || 0) + 1;
    save(); render(); toast(`${p.icon} ${p.name} gefertigt`);
  }
  function shipUnlocked(cls) {
    const u = D.CLASSES[cls].unlock;
    if (u.rank != null) return state.rankIdx >= u.rank;
    return examsPassed() >= u.exams;
  }
  function unlockText(cls) {
    const u = D.CLASSES[cls].unlock;
    return u.rank != null ? `ab Rang ${rankName(u.rank)}` : `nach ${u.exams} bestandene${u.exams > 1 ? 'n' : 'r'} Klausur${u.exams > 1 ? 'en' : ''}`;
  }
  const hasParts = cls => Object.entries(D.CLASSES[cls].parts).every(([k, n]) => (state.parts[k] || 0) >= n);
  function build(cls) {
    if (!shipUnlocked(cls) || !hasParts(cls)) return;
    for (const [k, n] of Object.entries(D.CLASSES[cls].parts)) state.parts[k] -= n;
    const ship = state.faction + ':' + cls;
    state.fleet.push({ id: 'f' + uid(), ship, builtAt: Date.now(), station: null });
    logEntry(`Stapellauf: ${D.shipName(ship)}`);
    say('build', { name: D.shipName(ship) }, true);
    save(); render();
  }
  function conquer(pid) {
    const p = planetById(pid);
    if (!p || state.conquered.includes(pid) || fleetPower() < p.power || !canPay(p.cost)) return;
    gain(p.cost, -1); state.conquered.push(pid);
    logEntry(`${p.name} ${F().win}.`);
    say('conquer', { planet: p.name }, true);
    closeSheet(); save(); render();
  }

  // ---------- Klausur ----------
  function passExam(mid) {
    const m = moduleById(mid); if (!m || m.passed) return;
    m.passed = true; m.passedAt = Date.now();
    const p = planetById(m.planet);
    gain(D.REWARD.examPassed(+m.ects || 0));
    logEntry(`Klausur bestanden: ${m.name}. ${p ? p.name + ' ist ' + F().win + '.' : ''}`);
    addXp(D.XP.ects * (+m.ects || 0));
    say('exam_passed', { planet: p ? p.name : m.name }, true);
    burst();
    closeSheet(); save(); render();
  }
  function failExam(mid) {
    const m = moduleById(mid); if (!m) return;
    m.exam = null; m.retreats = (m.retreats || 0) + 1;
    logEntry(`Rückzug von ${planetById(m.planet)?.name || m.name}. Neuer Angriff wird geplant.`);
    toast('Rückzug ist kein Ende. Neuer Termin, neuer Plan.');
    closeSheet(); save(); render();
  }

  // ---------- Fokus-Timer (Hyperraumsprung) ----------
  let warpRAF = 0, jumpTick = 0, warpSpeed = 1;
  // Sprungdauern; im Debug-Modus zusätzlich 10 Sekunden zum Testen
  const DEBUG_MIN = 1 / 6;
  const jumpDurs = () => ui.debug ? [DEBUG_MIN, 25, 50, 90] : [25, 50, 90];
  const durLabel = min => min < 1 ? Math.round(min * 60) + ' s' : min + ' Min.';
  const curDur = () => (state.settings.focusMin < 1 && !ui.debug) ? 25 : state.settings.focusMin;
  const durSeg = () => `<div class="seg">${jumpDurs().map(n => `<button class="${curDur() === n ? 'on' : ''}" data-action="set-focus-min" data-min="${n}">${n < 1 ? '10 s' : n + '′'}</button>`).join('')}</div>`;
  function startFocus(min, moduleId, opts = {}) {
    min = +min || 25;
    if (!(ui.debug && min === DEBUG_MIN)) min = Math.max(5, Math.min(180, Math.round(min)));
    state.focus = { start: Date.now(), end: Date.now() + min * 60e3, min, moduleId: moduleId || null, planet: opts.planet || null, shipId: opts.shipId || null, task: opts.task || null };
    state.settings.focusMin = min;
    save(); openJump();
  }
  function openJump() {
    const f = state.focus; if (!f) return;
    const m = moduleById(f.moduleId);
    const el = $('#jump');
    el.innerHTML = `<canvas id="warp"></canvas>
      <div class="jump-ui">
        <div class="jump-label">HYPERRAUMSPRUNG${(f.planet || m) ? ' · Ziel: ' + esc(planetById(f.planet || m.planet)?.name || '') : ''}</div>
        <div class="jump-sub">${m ? esc(m.name) : 'Freier Flug'}${state.fleet.find(x => x.id === f.shipId) ? ' · ' + esc(D.shipName(state.fleet.find(x => x.id === f.shipId).ship)) : ''}</div>
        ${f.task ? `<div class="jump-task">${esc(f.task)}</div>` : ''}
        <div id="jump-time" class="jump-time">--:--</div>
        <div class="jump-bar"><i id="jump-prog"></i></div>
        <button class="btn ghost" data-action="abort-focus">Sprung abbrechen</button>
      </div>`;
    el.hidden = false;
    startWarp($('#warp'));
    clearInterval(jumpTick); jumpTick = setInterval(tickJump, 500); tickJump();
  }
  function tickJump() {
    const f = state.focus; if (!f) return closeJump();
    const left = f.end - Date.now();
    if (left <= 0) return finishFocus();
    const s = Math.ceil(left / 1000);
    const t = $('#jump-time'); if (t) t.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    const p = $('#jump-prog'); if (p) p.style.width = `${(1 - left / (f.end - f.start)) * 100}%`;
    document.title = `${t ? t.textContent : ''} · Hyperraum`;
  }
  function finishFocus() {
    const f = state.focus; if (!f) return;
    state.focus = null;
    const res = { tibanna: f.min * D.REWARD.focusPerMin.tibanna, credits: f.min * D.REWARD.focusPerMin.credits };
    gain(res);
    state.focusLog.push({ at: f.end, min: f.min, moduleId: f.moduleId });
    logEntry(`Hyperraumsprung: ${f.min} Min.${f.moduleId ? ' für ' + (moduleById(f.moduleId)?.name || '') : ''}`);
    addXp(Math.round(f.min * D.XP.focusPerMin));
    const fm = f.moduleId || state.modules.find(x => x.planet === f.planet && !x.passed)?.id;
    if (fm) ui.defendAfter = fm;
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    save(); render();
    showArrival(f, res);
  }
  /* Ankunft: Sterne bremsen ab, der Zielplanet taucht auf und wächst, das eigene Schiff fliegt hinein, dann die Belohnung. */
  function showArrival(f, res) {
    clearInterval(jumpTick);
    const m = moduleById(f.moduleId);
    const p = planetById(f.planet) || planetById(m?.planet) || planetById(state.conquered[0]) || planetById(state.modules[0]?.planet) || D.PLANETS[0];
    const ship = state.fleet.find(x => x.id === f.shipId) || state.fleet.find(x => x.station === p.id) || state.fleet[state.fleet.length - 1];
    const cls = ship ? D.shipClass(ship.ship) : 'jaeger';
    const el = $('#jump');
    if (el.hidden || !$('#warp')) { el.innerHTML = '<canvas id="warp"></canvas>'; el.hidden = false; startWarp($('#warp')); }
    document.title = 'Holonet Command';
    const t0 = performance.now();
    const brake = now => { const k = Math.min(1, (now - t0) / 1600); warpSpeed = 1 - k * 0.97; if (k < 1) requestAnimationFrame(brake); };
    if (reduceMotion) warpSpeed = 0; else requestAnimationFrame(brake);
    el.querySelector('.jump-ui')?.remove();
    el.insertAdjacentHTML('beforeend', `<div class="arrive ${reduceMotion ? 'static' : ''}">
      <div class="arrive-planet">${G.planet(p, 260, { owned: !!m?.passed || state.conquered.includes(p.id) })}</div>
      <div class="arrive-ship">${G.ship(cls, 54)}</div>
      <div class="arrive-ui">
        <div class="jump-label">Austritt aus dem Hyperraum</div>
        <div class="arrive-title">Ankunft: ${esc(p.name)}</div>
        <div class="jump-sub">${f.min < 1 ? Math.round(f.min * 60) + ' Sekunden' : f.min + ' Minuten'} Fokus${ship ? ' · ' + esc(D.shipName(ship.ship)) : ''}${m ? ' · ' + esc(m.name) : ''}</div>
        <div class="arrive-res">${fmtRes(res)}</div>
        <button class="btn big" data-action="arrive-done">Andocken</button>
      </div></div>`);
    ui.arrivalMin = f.min < 1 ? Math.round(f.min * 60) + ' Sek.' : f.min;
  }
  async function abortFocus() {
    if (!(await ask('Brichst du jetzt ab, gibt es für diesen Sprung keine Belohnung.', { title: 'Sprung abbrechen?', ok: 'Abbrechen', cancel: 'Weiterfliegen', danger: true }))) return;
    if (!state.focus) return;
    state.focus = null; closeJump(); say('abort', {}, true); save(); render();
  }
  function closeJump() {
    clearInterval(jumpTick); cancelAnimationFrame(warpRAF);
    const el = $('#jump'); el.hidden = true; el.innerHTML = '';
    document.title = 'Holonet Command';
  }
  function startWarp(cv) {
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const fit = () => { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; };
    fit(); addEventListener('resize', fit, { once: true });
    const stars = Array.from({ length: 220 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() }));
    const col = getComputedStyle(document.documentElement).getPropertyValue('--accent2').trim() || '#fff';
    warpSpeed = 1;
    const draw = () => {
      const w = cv.width, h = cv.height, cx = w / 2, cy = h / 2, k = Math.min(w, h) * .5;
      ctx.fillStyle = 'rgba(3,5,10,.35)'; ctx.fillRect(0, 0, w, h);
      for (const s of stars) {
        const pz = s.z; s.z -= reduceMotion ? 0 : 0.006 * warpSpeed;
        if (s.z <= 0.02) { s.x = Math.random() * 2 - 1; s.y = Math.random() * 2 - 1; s.z = 1; continue; }
        const x1 = cx + s.x / pz * k, y1 = cy + s.y / pz * k, x2 = cx + s.x / s.z * k, y2 = cy + s.y / s.z * k;
        ctx.strokeStyle = Math.random() < .15 ? col : '#dfe8ff';
        ctx.globalAlpha = Math.min(1, (1 - s.z) * 1.4);
        ctx.lineWidth = (1 - s.z) * 2.2 * devicePixelRatio;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      warpRAF = requestAnimationFrame(draw);
    };
    draw();
  }

  // ---------- Kleine Ansichtsbausteine ----------
  const resBar = () => `<div class="resbar">${Object.entries(D.RESOURCES).map(([k, r]) =>
    `<span class="res r-${k}" title="${r.name}"><b>${r.icon}</b>${Math.floor(state.res[k] || 0)}</span>`).join('')}</div>`;
  const sizePips = n => `<span class="pips" title="Aufwand: ${D.SIZES[n]}">${'▮'.repeat(n)}${'▯'.repeat(3 - n)}</span>`;

  function taskRow(t, inGroup = false, opts = {}) {
    if (typeof inGroup !== 'boolean') inGroup = false;
    const subsDone = t.subs.filter(s => s.done).length;
    const overdue = !t.done && t.due && t.due < isoDay();
    const p = targetPlanet(t);
    return `<li class="task ${t.done ? 'done' : ''} ${t.important ? 'imp' : ''} kind-${t.kind}">
      <button class="check" data-action="toggle" data-id="${t.id}" aria-label="${t.done ? 'Wieder öffnen' : 'Erledigt'}"><span></span></button>
      <button class="task-main" data-action="edit-task" data-id="${t.id}">
        <span class="task-title">${t.important ? '<b class="imp-mark">!</b> ' : ''}${opts.q ? markHit(t.title, opts.q) : esc(t.title)}</span>
        ${opts.found ? `<span class="found small muted">${opts.found}</span>` : ''}
        <span class="task-meta">
          ${inGroup === true ? '' : `<span class="tag ${p ? 'tag-planet' : ''}">${p ? G.planet(p, 14) : ''}${esc(targetName(t))}</span>`}
          ${t.kind !== 'mission' ? `<span class="tag kind">${D.KINDS[t.kind].icon} ${D.KINDS[t.kind].name}</span>` : ''}
          ${t.today && !t.done ? '<span class="tag sun">☀ heute</span>' : ''}
          ${t.due && !t.done ? `<span class="tag ${overdue ? 'warn' : ''}">⏱ ${dueLabel(t.due)}</span>` : ''}
          ${t.wait && !t.done ? `<span class="tag wait ${waitBack(t) ? 'back' : ''}">${waitBack(t) ? `⏸ Nachschauen${t.wait.for ? ': ' + esc(t.wait.for) : ''}`
            : `⏸ wartet${t.wait.for ? ' auf ' + esc(t.wait.for) : ''}${validDay(t.wait.until) ? ' · bis ' + dueLabel(t.wait.until) : ''}`}</span>` : ''}
          ${t.repeat ? `<span class="tag">↻ ${RLABEL[t.repeat]}</span>` : ''}
          ${t.subs.length ? `<span class="tag">${subsDone}/${t.subs.length}</span>` : ''}
          ${sizePips(t.size || 1)}
        </span>
      </button>
    </li>`;
  }
  const sortTasks = ts => ts.slice().sort((a, b) => (b.important - a.important) || ((a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0) || a.createdAt - b.createdAt);

  function targetOptions(sel) {
    const mods = state.modules.filter(m => !m.passed);
    return `${mods.length ? `<optgroup label="Studium · Fächer">${mods.map(m => `<option value="m:${m.id}" ${sel === 'm:' + m.id ? 'selected' : ''}>${esc(m.name)} · ${esc(planetById(m.planet)?.name || '')}</option>`).join('')}</optgroup>` : ''}
      <optgroup label="Alltag · Nebenmissionen">${state.sectors.map(s => `<option value="s:${s.id}" ${sel === 's:' + s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>`;
  }

  function radarItems(days = 14) {
    const today = isoDay(), lim = addDays(today, days), items = [];
    for (const t of state.tasks) if (!t.done && !isWaiting(t) && t.due && t.due <= lim && (t.kind === 'abgabe' || t.kind === 'klausur' || t.important))
      items.push({ due: t.due, title: t.title, sub: targetName(t), kind: t.kind, id: t.id });
    for (const m of state.modules) if (!m.passed && m.exam && m.exam >= today && m.exam <= addDays(today, 30))
      items.push({ due: m.exam, title: `Entscheidungsschlacht: ${m.name}`, sub: `${planetById(m.planet)?.name || ''} · Bereitschaft ${Math.round(readiness(m) * 100)} %`, kind: 'exam', mid: m.id });
    return items.sort((a, b) => (a.due < b.due ? -1 : 1));
  }

  // ---------- Ansichten ----------
  function viewBruecke() {
    const f = F(), next = D.RANK_XP[state.rankIdx + 1];
    const prog = next ? (state.xp - D.RANK_XP[state.rankIdx]) / (next - D.RANK_XP[state.rankIdx]) : 1;
    const today = isoDay();
    const todayTasks = sortTasks(state.tasks.filter(isToday));
    const imp = sortTasks(state.tasks.filter(t => t.important && !t.done && !t.wait && !isToday(t)));
    const soon = state.tasks.filter(t => !t.done && !isWaiting(t) && t.due && t.due > today && t.due <= addDays(today, 7)).sort((a, b) => a.due.localeCompare(b.due));
    const anyOpen = state.tasks.some(t => !t.done && !isWaiting(t));
    const doneToday = state.tasks.filter(t => t.done && t.doneAt && isoDay(t.doneAt) === today);
    const msg = state.msg || { from: pick(f.senders), text: pick(D.MESSAGES.briefing.all) };
    const pending = state.modules.filter(m => !m.passed && m.exam && m.exam < today);
    const radar = radarItems();
    const focusToday = focusMinutes(null, dt(today).setHours(0, 0, 0, 0));
    return `
      <section class="card rank-card">
        <div class="rank-row">${G.emblem(state.faction, 40)}
          <div class="rank-txt"><div class="eyebrow">${esc(f.name)}</div><div class="rank-name">${esc(rankName())}${state.callsign ? ' ' + esc(state.callsign) : ''}</div></div>
          <div class="rank-xp">${state.xp} XP</div></div>
        <div class="xpbar"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>
        <div class="small muted">${next ? `Noch ${next - state.xp} XP bis ${esc(rankName(state.rankIdx + 1))}` : 'Höchster Rang erreicht.'}</div>
      </section>

      ${raided().map(m => `<section class="card alert raid-card"><div><b>⚔ ${esc(attacks(planetById(m.planet)?.name || ''))}!</b>
        <div class="small">${esc(m.name)} lag ${RAID_DAYS} Tage brach. Eine Mission oder ein Sprung für das Fach wehrt den Angriff ab.</div></div>
        <div class="row gap"><button class="btn" data-action="open-module" data-id="${m.id}">Verteidigen</button></div></section>`).join('')}

      ${pending.map(m => `<section class="card alert"><div><b>Ergebnis melden:</b> Klausur ${esc(m.name)} (${fmtDay(m.exam)})</div>
        <div class="row gap"><button class="btn" data-action="exam-pass" data-id="${m.id}">Bestanden</button><button class="btn ghost" data-action="exam-fail" data-id="${m.id}">Nicht bestanden</button></div></section>`).join('')}

      <section class="card holo-card"><div class="holo-from">⟟ Funkspruch von ${esc(msg.from)}</div><div class="holo-text">${esc(msg.text)}</div></section>

      <section class="card jump-card">
        <div class="card-head"><h2>Hyperraumsprung</h2><span class="muted small">heute ${focusToday} Min.</span></div>
        <p class="small muted">Fokus-Timer: Lernzeit am Stück, danach Tibanna-Gas und Credits.</p>
        <div class="row gap wrap">
          <select id="jump-mod" class="inp">${'<option value="">Freier Flug</option>' + state.modules.filter(m => !m.passed).map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
          ${durSeg()}
        </div>
        <button class="btn big" data-action="start-focus">Springen · ${durLabel(curDur())}</button>
      </section>

      <section class="card today-card">
        <div class="card-head"><h2>☀ Für heute</h2><span class="muted small">${doneToday.length} erledigt · <button class="link small" data-action="pick-today">${todayTasks.length ? 'ändern' : 'aussuchen'}</button></span></div>
        ${quickAdd('bruecke')}
        ${todayTasks.length ? `<ul class="tasks">${todayTasks.map(t => taskRow(t)).join('')}</ul>`
          : `<p class="muted small">${doneToday.length ? 'Alles für heute erledigt. Stark.' : 'Such dir 1–3 Missionen für heute aus. Mehr muss nicht sein.'}</p>`}
        ${anyOpen ? '<button class="btn big ghost" data-action="one">◎ Gib mir eine Mission</button>' : ''}
      </section>

      ${imp.length ? `<section class="card"><button class="fold" data-action="fold" data-k="imp">${state.settings.foldImp ? '▸' : '▾'} <b>! Wichtig</b><span class="muted small">${imp.length}</span></button>
        ${state.settings.foldImp ? '' : `<ul class="tasks">${imp.slice(0, 8).map(t => taskRow(t)).join('')}</ul>`}</section>` : ''}
      ${soon.length ? `<section class="card"><button class="fold" data-action="fold" data-k="soon">${state.settings.foldSoon ? '▸' : '▾'} <b>📅 Demnächst geplant</b><span class="muted small">${soon.length} · 7 Tage</span></button>
        ${state.settings.foldSoon ? '' : `<ul class="tasks">${soon.map(t => taskRow(t)).join('')}</ul>`}</section>` : ''}

      <section class="card radar-card">
        <div class="card-head"><h2>Deadline-Radar</h2><span class="muted small">14 Tage · Klausuren 30</span></div>
        ${radar.length ? `<ul class="radar">${radar.map(r => {
          const n = daysLeft(r.due), lvl = n <= 2 ? 'red' : n <= 7 ? 'amber' : 'ok';
          return `<li class="lvl-${lvl}" ${r.id ? `data-action="edit-task" data-id="${r.id}"` : `data-action="open-module" data-id="${r.mid}"`}>
            <span class="radar-days"><b>${n < 0 ? '!' : n}</b><small>${n === 1 ? 'Tag' : 'Tage'}</small></span>
            <span class="radar-txt"><b>${esc(r.title)}</b><small>${esc(r.sub)} · ${fmtDay(r.due)}</small></span>
            <span class="radar-bar"><i style="width:${Math.max(6, 100 - Math.max(0, n) * (r.kind === 'exam' ? 3.3 : 7))}%"></i></span></li>`;
        }).join('')}</ul>` : '<p class="muted small">Radar ist leer. Keine Abgaben oder Klausuren in Sicht.</p>'}
      </section>

      <section class="card droid-card">${G.droid(56)}<div><div class="eyebrow">${D.DROID.name} · Ingenieursdroide</div><div>${esc(D.DROID.lines[new Date().getDate() % D.DROID.lines.length])}</div></div></section>`;
  }

  function quickAdd(where) {
    const def = where === 'bruecke' ? '' : (ui.filter.startsWith('m:') || ui.filter.startsWith('s:') ? ui.filter : '');
    return `<form class="quick" data-submit="quick-add" data-where="${where}">
      <input class="inp" name="title" placeholder="Neue Mission …" autocomplete="off" required>
      <select class="inp" name="target" aria-label="Fach oder Sektor">${targetOptions(def)}</select>
      <button class="btn" aria-label="Hinzufügen">＋</button>
    </form>`;
  }

  function viewGalaxie() {
    const used = new Map(state.modules.map(m => [m.planet, m]));
    const map = `<svg class="galaxy" viewBox="0 0 1050 720" role="img" aria-label="Galaxiekarte">
      <defs><radialGradient id="neb1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".18"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></radialGradient>
      <radialGradient id="neb2"><stop offset="0" stop-color="#6a5cff" stop-opacity=".16"/><stop offset="1" stop-color="#6a5cff" stop-opacity="0"/></radialGradient></defs>
      <rect width="1050" height="720" fill="#04060c"/>
      <ellipse cx="480" cy="360" rx="420" ry="250" fill="url(#neb2)"/><ellipse cx="700" cy="420" rx="260" ry="160" fill="url(#neb1)"/>
      ${G.starfield(1050, 720, 260)}
      ${state.modules.filter(m => !m.passed).map(m => { const p = planetById(m.planet); return p ? `<line x1="${p.x}" y1="${p.y}" x2="470" y2="330" class="route"/>` : ''; }).join('')}
      ${D.PLANETS.map(p => {
        const m = used.get(p.id), owned = state.conquered.includes(p.id), ship = state.fleet.find(s => s.station === p.id);
        const size = m ? 78 : owned ? 60 : 46;
        const cls = (m ? (m.passed ? 'pl mod won' : 'pl mod') : owned ? 'pl owned' : 'pl free') + (m?.raid && !m.passed ? ' raid' : '');
        return `<g class="${cls}" data-action="open-planet" data-id="${p.id}" transform="translate(${p.x - size / 2} ${p.y - size / 2})" tabindex="0">
          ${m?.raid && !m.passed ? `<circle class="raid-ring" cx="${size / 2}" cy="${size / 2}" r="${size / 2 + 6}"/><text class="raid-mark" x="${size / 2}" y="-8" text-anchor="middle">⚔</text>` : ''}
          <g>${G.planet(p, size, { progress: m ? readiness(m) : null, owned: owned || (m && m.passed) }).replace('<svg ', `<svg x="0" y="0" `)}</g>
          ${ship ? `<g transform="translate(${size - 14} -6)">${G.ship(D.shipClass(ship.ship), 22, 'mini')}</g>` : ''}
          <text x="${size / 2}" y="${size + 14}" text-anchor="middle" class="pl-name">${esc(p.name)}</text>
          ${m ? `<text x="${size / 2}" y="${size + 30}" text-anchor="middle" class="pl-mod">${esc(m.name.length > 18 ? m.name.slice(0, 17) + '…' : m.name)}</text>` : ''}
        </g>`;
      }).join('')}
    </svg>`;
    const per = tributePerDay();
    return `
      <section class="card map-card"><div class="map-scroll">${map}</div>
        <div class="legend small"><span><i class="lg mod"></i>Fach (Ring = Bereitschaft)</span><span><i class="lg owned"></i>erobert</span><span><i class="lg free"></i>frei</span>
          <span>Flottenstärke <b>${fleetPower()}</b></span><span>Tribut/Tag ${Object.keys(per).length ? fmtRes(per) : '–'}</span></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Feldzug: Fächer</h2><button class="btn small" data-action="new-module">＋ Fach</button></div>
        ${state.modules.length ? `<ul class="modules">${state.modules.slice().sort((a, b) => a.passed - b.passed || (a.exam || '9') .localeCompare(b.exam || '9')).map(moduleCard).join('')}</ul>`
          : `<p class="muted">Leg deine Fächer an. Jedes Fach wird ein Planet, den du mit erledigten Missionen einnimmst. Die bestandene Klausur sichert ihn.</p>`}
      </section>`;
  }
  function moduleCard(m) {
    const p = planetById(m.planet), r = readiness(m), open = moduleTasks(m.id).filter(t => !t.done).length;
    const n = m.exam ? daysLeft(m.exam) : null;
    return `<li class="module ${m.passed ? 'won' : ''}" data-action="open-module" data-id="${m.id}">
      ${p ? G.planet(p, 52, { progress: r, owned: m.passed }) : ''}
      <div class="module-txt"><b>${esc(m.name)}</b>
        <small>${m.raid && !m.passed ? '<b class="raid-tag">⚔ Angriff</b> · ' : ''}${esc(p?.name || '')} · ${stage(m)} · ${m.ects || 0} ECTS</small>
        <div class="readybar"><i style="width:${Math.round(r * 100)}%"></i></div>
        <small>${m.passed ? '✓ Klausur bestanden' : `${open} offene Missionen · ${Math.round(focusMinutes(m.id) / 6) / 10} h Fokus${m.exam ? ` · Klausur ${n >= 0 ? 'in ' + n + ' T.' : fmtDay(m.exam)}` : ''}`}</small>
      </div>
      <span class="pct">${Math.round(r * 100)}%</span>
    </li>`;
  }

  /* Missionen: oben Studium (je Fach eine Karte = Planet), darunter Alltag (je Sektor eine Karte).
     Jede Karte hat ihr eigenes Eingabefeld – man sieht immer, wo eine Mission landet. */
  function groupCard(g) {
    const open = sortTasks(g.list.filter(t => !isWaiting(t))), waiting = g.list.filter(isWaiting), wk = g.kind + ':' + g.id;
    return `<section class="card group">
      <div class="card-head">
        <h2 ${g.kind === 'm' ? `class="clickable" data-action="open-module" data-id="${g.id}" title="Fach öffnen"` : ''}>${g.planet ? G.planet(g.planet, 26, { progress: g.progress }) : `<i class="dot" style="background:${g.color}"></i>`} ${esc(g.title)}</h2>
        <span class="muted small">${esc(g.sub)}</span>
      </div>
      <form class="quick" data-submit="quick-add" data-where="group" data-target="${g.kind}:${g.id}">
        <input class="inp" name="title" placeholder="Mission für ${esc(g.title)} …" autocomplete="off" required>
        <button type="button" class="btn ghost tpl-btn" data-action="tpl-pick" data-target="${wk}" aria-label="Aus Vorlage" title="Aus Vorlage">📋</button>
        <button class="btn" aria-label="Hinzufügen">＋</button>
      </form>
      ${open.length ? `<ul class="tasks">${open.map(t => taskRow(t, true)).join('')}</ul>` : ''}
      ${waiting.length ? `<button class="link small wait-toggle" data-action="show-wait" data-k="${wk}">⏸ ${waiting.length} ${waiting.length === 1 ? 'wartet' : 'warten'} ${ui.showWait[wk] ? '▾' : '▸'}</button>
        ${ui.showWait[wk] ? `<ul class="tasks">${waiting.map(t => taskRow(t, true)).join('')}</ul>` : ''}` : ''}
      <button class="link small" data-action="new-task" data-target="${g.kind}:${g.id}">＋ mit Details (Abgabe, Datum, Teilziele …)</button>
    </section>`;
  }
  function viewMissionen() {
    const fl = ['alle', 'studium', 'alltag'].includes(ui.filter) ? ui.filter : 'alle';
    const active = state.modules.filter(m => !m.passed);
    const open = state.tasks.filter(t => !t.done);
    const nStudy = open.filter(t => moduleById(t.moduleId) && !moduleById(t.moduleId).passed).length;
    const nSide = open.filter(t => !t.moduleId).length;
    const searching = !!ui.search.trim();
    let html = `<div class="search-box"><span aria-hidden="true">⌕</span>
      <input type="search" class="inp search-in" data-input="search" value="${esc(ui.search)}" placeholder="Missionen durchsuchen …" autocomplete="off" enterkeyhint="search" aria-label="Missionen durchsuchen">
      <button class="x search-clear" data-action="search-clear" aria-label="Suche löschen" ${ui.search ? '' : 'hidden'}>✕</button></div>
      <div id="search-out">${searchResults()}</div><div id="mission-groups" ${searching ? 'hidden' : ''}>`;
    html += `<div class="chips">${[['alle', 'Alle'], ['studium', `Studium · ${nStudy}`], ['alltag', `Alltag · ${nSide}`]]
      .map(([k, l]) => `<button class="chip ${fl === k ? 'on' : ''}" data-action="filter" data-f="${k}">${l}</button>`).join('')}</div>`;
    if (fl !== 'alltag') {
      html += `<div class="sec-head"><h2>Studium · Fächer</h2><button class="btn small" data-action="new-module">＋ Fach</button></div>`;
      if (!active.length) html += `<section class="card empty">
        <p><b>Noch keine Fächer angelegt.</b></p>
        <p class="muted small">So ist es aufgebaut: <b>Fach</b> (z. B. „Mechanik 2“) → darin <b>Missionen</b> (z. B. „Übungsblatt 4“) → optional <b>Teilziele</b> (z. B. „Aufgabe 1, 2, 3“). Jedes Fach wird ein Planet in der Galaxie.</p>
        <button class="btn big" data-action="new-module">＋ Erstes Fach anlegen</button></section>`;
      for (const m of active) {
        const p = planetById(m.planet), list = open.filter(t => t.moduleId === m.id), r = readiness(m);
        html += groupCard({ kind: 'm', id: m.id, title: m.name, planet: p, progress: r, list,
          sub: `${list.length} offen · ${Math.round(r * 100)} %${m.exam && m.exam >= isoDay() ? ` · Klausur in ${daysLeft(m.exam)} T.` : ''}` });
      }
    }
    if (fl !== 'studium') {
      html += `<div class="sec-head sec-alltag"><h2>Alltag · Nebenmissionen</h2><button class="btn small ghost" data-action="open-settings">Sektoren ändern</button></div>`;
      for (const s of state.sectors) {
        const list = open.filter(t => !t.moduleId && t.sectorId === s.id);
        html += groupCard({ kind: 's', id: s.id, title: s.name, color: s.color, list, sub: `${list.length} offen` });
      }
      const orphan = open.filter(t => !t.moduleId && !sectorById(t.sectorId));
      if (orphan.length) html += `<section class="card"><div class="card-head"><h2>Ohne Zuordnung</h2></div><ul class="tasks">${orphan.map(taskRow).join('')}</ul></section>`;
    }
    const done = state.tasks.filter(t => t.done && (fl === 'alle' || (fl === 'studium') === !!t.moduleId)).sort((a, b) => b.doneAt - a.doneAt);
    if (done.length) html += `<section class="card"><button class="link" data-action="toggle-done">${ui.showDone ? '▾' : '▸'} Erledigt (${done.length})</button>
      ${ui.showDone ? `<ul class="tasks">${done.slice(0, 60).map(t => taskRow(t)).join('')}</ul>` : ''}</section>`;
    return html + '</div>';
  }

  /* Suche: Titel, Teilziele, Notiz, „Worauf?“, Fach und Sektor. Groß/klein und Umlaute egal.
     Beim Tippen wird nur die Trefferliste neu gezeichnet, damit das Eingabefeld den Fokus behält. */
  const fold = v => String(v || '').toLocaleLowerCase('de').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
  function markHit(text, q) {
    const f = fold(text), i = f.indexOf(q);
    if (i < 0 || f.length !== String(text).length) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }
  function searchResults() {
    const raw = ui.search.trim(); if (!raw) return '';
    const words = fold(raw).split(/\s+/).filter(Boolean), hits = [];
    for (const t of state.tasks) {
      const parts = [['', t.title], ...t.subs.map(x => ['Teilziel', x.t]), ['Notiz', t.note], ['Wartet auf', t.wait?.for], ['Ziel', targetName(t)]];
      const all = fold(parts.map(p => p[1] || '').join(' \n '));
      if (!words.every(w => all.includes(w))) continue;
      const titleHit = words.some(w => fold(t.title).includes(w));
      let found = '';
      if (!titleHit) {
        const p = parts.find(([k, v]) => k && v && words.some(w => fold(v).includes(w)));
        if (p) { const w = words.find(w => fold(p[1]).includes(w)); found = `⌕ ${p[0]}: ${markHit(p[1].length > 60 ? p[1].slice(0, 60) + ' …' : p[1], w)}`; }
      }
      hits.push({ t, found, q: words.find(w => fold(t.title).includes(w)), rank: (t.done ? 2 : isWaiting(t) ? 1 : 0) * 2 + (titleHit ? 0 : 1) });
    }
    hits.sort((a, b) => a.rank - b.rank || (b.t.doneAt || 0) - (a.t.doneAt || 0));
    if (!hits.length) return `<section class="card"><p class="muted">Nichts gefunden für „${esc(raw)}“.<br><small>Gesucht wird in Missionen, Teilzielen, Notizen, Fächern und Sektoren.</small></p></section>`;
    const row = h => taskRow(h.t, false, { found: h.found, q: h.q });
    const open = hits.filter(h => !h.t.done), done = hits.filter(h => h.t.done);
    return `<p class="small muted">${hits.length} Treffer${done.length ? ` · davon ${done.length} erledigt` : ''}</p>
      ${open.length ? `<section class="card"><ul class="tasks">${open.map(row).join('')}</ul></section>` : ''}
      ${done.length ? `<section class="card"><div class="card-head"><h2>✓ Erledigt</h2></div><ul class="tasks">${done.map(row).join('')}</ul></section>` : ''}`;
  }
  function updateSearch() {
    const out = $('#search-out'), groups = $('#mission-groups'); if (!out) return;
    out.innerHTML = searchResults();
    if (groups) groups.hidden = !!ui.search.trim();
    $('.search-clear')?.toggleAttribute('hidden', !ui.search);
  }

  // Vorlagen
  const tplById = id => state.templates.find(p => p.id === id);
  const tplOf = t => state.templates.find(p => fold(p.title) === fold(t.title));
  function taskFromTemplate(p, target) {
    const tgt = target || (p.moduleId && moduleById(p.moduleId) && !moduleById(p.moduleId).passed ? 'm:' + p.moduleId : 's:' + (sectorById(p.sectorId) ? p.sectorId : state.sectors[0].id));
    return newTask({ title: p.title, kind: p.kind || 'mission', size: p.size || 2, important: !!p.important, repeat: p.repeat || null, note: p.note || '',
      moduleId: tgt.startsWith('m:') ? tgt.slice(2) : null, sectorId: tgt.startsWith('s:') ? tgt.slice(2) : null,
      subs: (p.subs || []).map(x => ({ id: 's' + uid(), t: x, done: false })), due: p.repeat ? isoDay() : null });
  }
  // „Eine Mission“: erst Für heute, dann Wichtig, dann Studium, dann alles Offene – Übersprungene zuletzt
  function onePool() {
    const open = state.tasks.filter(t => !t.done && !isWaiting(t) && !ui.oneSkip.includes(t.id));
    for (const pool of [open.filter(isToday), open.filter(t => t.important), open.filter(t => t.moduleId), open]) if (pool.length) return sortTasks(pool);
    return [];
  }

  function viewWerft() {
    const cls = D.CLASS_ORDER;
    return `
      <section class="card"><div class="card-head"><h2>Lager</h2><span class="muted small">Ressourcen aus Missionen & Sprüngen</span></div>
        <div class="stock">${Object.entries(D.RESOURCES).map(([k, r]) => `<div class="stock-item r-${k}"><b>${r.icon}</b><span>${Math.floor(state.res[k] || 0)}</span><small>${r.name}</small></div>`).join('')}</div>
        <p class="small muted">Studienmission: ${fmtRes(D.REWARD.study(2))} (mittel) · Nebenmission: ${fmtRes(D.REWARD.side(2))} · 25 Min. Sprung: ${fmtRes({ tibanna: 5, credits: 5 })} · pünktliche Abgabe: +${fmtRes(D.REWARD.abgabeOnTime)}</p>
      </section>

      <section class="card"><div class="card-head"><h2>Werkbank</h2><span class="muted small">Ressourcen → Bauteile</span></div>
        <ul class="parts">${Object.entries(D.PARTS).map(([id, p]) => `<li>
          <span class="part-icon">${p.icon}</span>
          <span class="part-txt"><b>${p.name}</b><small>${fmtRes(p.cost)}</small></span>
          <span class="part-have">×${state.parts[id] || 0}</span>
          <button class="btn small" data-action="craft" data-id="${id}" ${canPay(p.cost) ? '' : 'disabled'}>Fertigen</button></li>`).join('')}</ul>
      </section>

      <section class="card"><div class="card-head"><h2>Baupläne · ${esc(F().short)}</h2><span class="muted small">Bauteile → Schiffe</span></div>
        <ul class="blueprints">${cls.map(c => {
          const C = D.CLASSES[c], unlocked = shipUnlocked(c), ok = unlocked && hasParts(c), id = state.faction + ':' + c;
          return `<li class="${unlocked ? '' : 'locked'}">
            <div class="bp-art">${G.ship(c, 64)}</div>
            <div class="bp-txt"><b>${esc(D.shipName(id))}</b><small>${C.name} · Kampfkraft ${C.power}</small>
              <div class="bp-parts">${Object.entries(C.parts).map(([k, n]) => `<span class="${(state.parts[k] || 0) >= n ? 'ok' : ''}">${D.PARTS[k].icon} ${state.parts[k] || 0}/${n}</span>`).join('')}</div>
              ${unlocked ? '' : `<small class="lock">🔒 ${unlockText(c)}</small>`}</div>
            <button class="btn small" data-action="build" data-id="${c}" ${ok ? '' : 'disabled'}>Bauen</button></li>`;
        }).join('')}</ul>
      </section>

      <section class="card"><div class="card-head"><h2>Hangar</h2><span class="muted small">${state.fleet.length} Schiffe · Stärke ${fleetPower()}</span></div>
        ${state.fleet.length ? `<ul class="hangar">${state.fleet.map(s => {
          const c = D.shipClass(s.ship);
          return `<li>${G.ship(c, 44)}<div class="bp-txt"><b>${esc(s.name || D.shipName(s.ship))}</b><small>${D.CLASSES[c]?.name || ''} · Kampfkraft ${D.CLASSES[c]?.power || 0}</small></div>
            <select class="inp small" data-change="station" data-id="${s.id}"><option value="">Im Hangar</option>${stationOptions(s)}</select></li>`;
        }).join('')}</ul><p class="small muted">Ein stationiertes Schiff verdoppelt den Tribut seines Planeten (eroberte Systeme, bestandene Fächer).</p>`
          : '<p class="muted small">Noch keine Schiffe. Fertige Bauteile und bau dein erstes Schiff.</p>'}
      </section>`;
  }
  function stationOptions(s) {
    const taken = new Map(state.fleet.filter(x => x.station && x.id !== s.id).map(x => [x.station, x]));
    const opts = [...state.modules.map(m => ({ id: m.planet, label: `${planetById(m.planet)?.name} (${m.name})` })),
      ...state.conquered.map(id => ({ id, label: planetById(id)?.name }))];
    return opts.filter(o => !taken.has(o.id)).map(o => `<option value="${o.id}" ${s.station === o.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  }

  function viewLogbuch() {
    const now = Date.now(), weeks = [];
    for (let i = 7; i >= 0; i--) { const ws = addDays(weekStart(now), -7 * i); weeks.push({ ws, we: addDays(ws, 7) }); }
    const inWeek = (t, w) => isoDay(t) >= w.ws && isoDay(t) < w.we;
    const wkFocus = weeks.map(w => state.focusLog.filter(f => inWeek(f.at, w)).reduce((a, f) => a + f.min, 0) / 60);
    const wkTasks = weeks.map(w => state.tasks.filter(t => t.done && t.doneAt && inWeek(t.doneAt, w)).length + state.archive.filter(a => inWeek(a.at, w)).length);
    const maxF = Math.max(1, ...wkFocus), maxT = Math.max(1, ...wkTasks);
    const modH = state.modules.map(m => ({ m, h: focusMinutes(m.id) / 60 })).filter(x => x.h > 0).sort((a, b) => b.h - a.h);
    const maxH = Math.max(1, ...modH.map(x => x.h));
    const doneAll = state.tasks.filter(t => t.done).length + state.archive.length;
    const bars = (vals, max, fmt) => `<div class="bars">${vals.map((v, i) => `<div class="bar"><i style="height:${(v / max * 100).toFixed(1)}%"></i><b>${fmt(v)}</b><small>${i === 7 ? 'jetzt' : 'KW' + kw(weeks[i].ws)}</small></div>`).join('')}</div>`;
    return `
      <section class="card"><div class="card-head"><h2>Kennzahlen</h2></div>
        <div class="kpis">
          <div><b>${doneAll}</b><small>Missionen</small></div>
          <div><b>${(Math.round(focusMinutes() / 6) / 10).toString().replace('.', ',')}</b><small>Stunden Fokus</small></div>
          <div><b>${streak()}</b><small>Tage Serie</small></div>
          <div><b>${ectsTotal()}</b><small>ECTS gesichert</small></div>
        </div></section>
      <section class="card"><div class="card-head"><h2>Fokus-Stunden pro Woche</h2></div>${bars(wkFocus, maxF, v => (Math.round(v * 10) / 10).toString().replace('.', ','))}</section>
      <section class="card"><div class="card-head"><h2>Missionen pro Woche</h2></div>${bars(wkTasks, maxT, v => v)}</section>
      ${modH.length ? `<section class="card"><div class="card-head"><h2>Fokus je Fach</h2></div>
        <ul class="hbars">${modH.map(x => `<li><span>${esc(x.m.name)}</span><i style="width:${(x.h / maxH * 100).toFixed(1)}%"></i><b>${(Math.round(x.h * 10) / 10).toString().replace('.', ',')} h</b></li>`).join('')}</ul></section>` : ''}
      <section class="card"><div class="card-head"><h2>Kapitänslog</h2></div>
        ${state.log.length ? `<ul class="log">${state.log.slice(0, 40).map(l => `<li><time>${new Date(l.at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time>${esc(l.text)}</li>`).join('')}</ul>` : '<p class="muted small">Noch keine Einträge.</p>'}
      </section>
      ${ui.debug ? `<section class="card debug-card"><div class="card-head"><h2>🛠 Debug</h2></div>
        <div class="row gap wrap">
          <button class="btn ghost" data-action="tut-restart">Tutorial jetzt zeigen</button>
          <button class="btn ghost" data-action="tut-reset">Tutorial beim nächsten Start wieder zeigen</button>
          <button class="btn ghost" data-action="debug-raid">Gegenangriff jetzt auslösen</button>
        </div>
        <p class="small muted">Nur zum Testen. Vor dem Löschen wird automatisch ein Backup gespeichert.</p>
        ${ui.debugBackedUp
          ? `<p><b>✓ Backup gespeichert.</b> Jetzt wirklich alles löschen? Missionen, Fächer, Schiffe, Ressourcen und Einstellungen sind dann weg, und die App startet wie beim ersten Mal.</p>
             <div class="row gap wrap"><button class="btn danger" data-action="debug-wipe">Ja, jetzt alles löschen</button><button class="btn ghost" data-action="debug-cancel">Abbrechen</button></div>`
          : '<button class="btn ghost danger" data-action="debug-backup">Daten löschen (mit Backup)</button>'}
      </section>` : ''}
      <p class="footer-note" data-action="secret-tap">Holonet Command · gebaut von Penguin Development</p>`;
  }
  function kw(iso) { const d = dt(iso); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); const j = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - j) / 864e5 - 3 + ((j.getDay() + 6) % 7)) / 7); }
  function streak() {
    const days = new Set([...state.tasks.filter(t => t.done && t.doneAt).map(t => isoDay(t.doneAt)), ...state.archive.map(a => isoDay(a.at)), ...state.focusLog.map(f => isoDay(f.at))]);
    let d = isoDay(); if (!days.has(d)) d = addDays(d, -1);
    let n = 0; while (days.has(d)) { n++; d = addDays(d, -1); }
    return n;
  }

  // ---------- Tutorial mit Meister Pinnwin ----------
  /* Jeder Schritt: Ansicht (view), hervorgehobenes Element (hl, CSS-Selektor) und Text. {rank} wird ersetzt. */
  const MENTOR = 'Meister Pinnwin';
  const TUT = [
    { view: 'bruecke', text: 'Hallo, {rank}! <b>Dein Semester ist eine Galaxie.</b> Jedes Fach ist ein Planet, den du einnehmen willst.' },
    { view: 'missionen', hl: '.sec-head [data-action="new-module"]', text: 'Zuerst die Karte: <b>Leg alle Fächer an.</b> Den Klausurtermin trägst du nach, sobald er feststeht.' },
    { view: 'missionen', hl: '.group', text: 'Planeten fallen Stück für Stück. <b>Jede Aufgabe ist eine Mission.</b> Kleine Missionen heißt öfter siegen.' },
    { view: 'galaxie', hl: '.map-card', text: 'Abgaben und Übungen bringen dich näher ran. Erst die bestandene <b>Klausur</b> sichert den Planeten.' },
    { view: 'bruecke', hl: '.jump-card', text: '<b>Fokus-Zeit</b> erzeugt Treibstoff für deine Flotte.' },
    { view: 'werft', hl: '#nav [data-view="werft"]', text: 'Erledigtes wird Material für Schiffe. <b>Große Schiffe gibt es nur für bestandene Klausuren.</b>' },
    { view: 'missionen', hl: '.sec-alltag', text: 'Alltag zählt auch, bringt aber weniger. <b>Gewonnen wird im Studium.</b>' },
    { view: 'missionen', text: 'Los geht’s: Leg dein erstes Fach an. Backup und Einstellungen findest du oben im ☰-Menü.', last: true },
  ];
  function startTutorial() { closeSheet(); ui.tut = 0; showTut(); }
  function showTut() {
    const st = TUT[ui.tut]; if (!st) return endTutorial();
    ui.view = st.view; render();
    document.querySelectorAll('.tut-hl').forEach(e => e.classList.remove('tut-hl'));
    const target = st.hl && document.querySelector(st.hl);
    if (target) { target.classList.add('tut-hl'); target.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' }); }
    else scrollTo(0, 0);
    const el = $('#tut');
    el.innerHTML = `<div class="tut-box">
      <div class="tut-pinn">${G.mentor(104, true)}</div>
      <div class="tut-bubble">
        <div class="tut-name">${MENTOR} <span>${ui.tut + 1} / ${TUT.length}</span></div>
        <p>${st.text.replace('{rank}', esc(rankName()))}</p>
        <div class="tut-btns">
          ${ui.tut > 0 ? '<button class="btn ghost small" data-action="tut-prev">Zurück</button>' : '<button class="btn ghost small" data-action="tut-skip">Überspringen</button>'}
          ${st.last ? '<button class="btn small" data-action="tut-first-module">＋ Erstes Fach anlegen</button><button class="btn ghost small" data-action="tut-skip">Fertig</button>'
            : '<button class="btn small" data-action="tut-next">Weiter</button>'}
        </div>
      </div></div>`;
    el.hidden = false;
  }
  function endTutorial() {
    ui.tut = null; state.tutorialDone = true; save();
    document.querySelectorAll('.tut-hl').forEach(e => e.classList.remove('tut-hl'));
    const el = $('#tut'); el.hidden = true; el.innerHTML = '';
    render();
  }

  // ---------- Rendern ----------
  const VIEWS = { bruecke: viewBruecke, galaxie: viewGalaxie, missionen: viewMissionen, werft: viewWerft, logbuch: viewLogbuch };
  function applyTheme() {
    const f = F(), r = document.documentElement.style;
    r.setProperty('--accent', f.accent); r.setProperty('--accent2', f.accent2); r.setProperty('--glow', f.glow); r.setProperty('--bg', f.bg);
    document.documentElement.dataset.faction = state.faction || 'rebellen';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', f.bg);
  }
  function render() {
    if (!state.faction) return renderOnboarding();
    applyTheme();
    $('#top').innerHTML = `<div class="top-l">${G.emblem(state.faction, 22)}<span class="brand">HOLONET<b>COMMAND</b></span></div><div class="top-r">${resBar()}<button class="menu-btn" data-action="open-settings" aria-label="Menü">☰</button></div>`;
    const y = scrollY;
    const hadSearch = document.activeElement?.dataset?.input === 'search';
    $('#view').innerHTML = VIEWS[ui.view]();
    if (hadSearch) { const i = $('.search-in'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === ui.view));
    $('#nav').hidden = false;
    scrollTo(0, y);
    if (ui.sheet) renderSheet();
  }
  function renderOnboarding() {
    $('#nav').hidden = true; $('#top').innerHTML = '';
    $('#view').innerHTML = `<section class="onboard">
      <div class="eyebrow">Holonet Command</div>
      <h1>Wähle deine Seite</h1>
      <p class="muted">Missionen erledigen, Ressourcen sammeln, Schiffe bauen und Systeme einnehmen. Jedes Studienmodul wird ein Planet. Die Fraktion kannst du später ändern.</p>
      <label class="field"><span>Rufname (optional)</span><input class="inp" id="callsign" maxlength="24" placeholder="z. B. Red Five" value="${esc(state.callsign)}"></label>
      <div class="factions">${Object.entries(D.FACTIONS).map(([id, f]) => `<button class="faction" data-action="pick-faction" data-id="${id}" style="--accent:${f.accent};--accent2:${f.accent2};--bg:${f.bg}">
        ${G.emblem(id, 44)}<b>${f.name}</b><small>${f.blurb}</small><small class="ranks">${f.ranks[0]} → ${f.ranks[f.ranks.length - 1]}</small></button>`).join('')}</div>
    </section>`;
  }

  // ---------- Sheets (Bearbeiten-Dialoge) ----------
  function openSheet(name, arg) { ui.sheet = { name, arg }; renderSheet(); $('#sheet-layer').hidden = false; }
  function closeSheet() { ui.sheet = null; $('#sheet-layer').hidden = true; $('#sheet-body').innerHTML = ''; }
  function renderSheet() {
    const s = ui.sheet; if (!s) return;
    const fn = SHEETS[s.name]; if (!fn) return closeSheet();
    $('#sheet-body').innerHTML = fn(s.arg);
  }
  const SHEETS = {
    task(d) {
      const tgt = d.moduleId ? 'm:' + d.moduleId : d.sectorId ? 's:' + d.sectorId : '';
      return `<h2>${d._new ? 'Neue Mission' : 'Mission bearbeiten'}</h2>
        <label class="field"><span>Titel</span><input class="inp" data-f="title" value="${esc(d.title)}" placeholder="z. B. Übungsblatt 4 Analysis"></label>
        <label class="field"><span>Ziel</span><select class="inp" data-f="target">${targetOptions(tgt)}${d.moduleId && moduleById(d.moduleId)?.passed ? `<option value="m:${d.moduleId}" selected>${esc(moduleById(d.moduleId).name)}</option>` : ''}</select></label>
        <div class="field"><span>Typ</span><div class="seg">${Object.entries(D.KINDS).map(([k, v]) => `<button class="${d.kind === k ? 'on' : ''}" data-action="draft" data-k="kind" data-v="${k}">${v.icon} ${v.name}</button>`).join('')}</div></div>
        <div class="field"><span>Aufwand</span><div class="seg">${[1, 2, 3].map(n => `<button class="${d.size === n ? 'on' : ''}" data-action="draft" data-k="size" data-v="${n}">${D.SIZES[n]}</button>`).join('')}</div></div>
        <div class="row gap wrap">
          <label class="field grow"><span>${d.kind === 'abgabe' ? 'Abgabe bis' : 'Datum'}</span><input class="inp" type="date" data-f="due" value="${d.due || ''}"></label>
          <label class="field grow"><span>Wiederholen</span><select class="inp" data-f="repeat"><option value="">nie</option>${Object.entries(RLABEL).map(([k, l]) => `<option value="${k}" ${d.repeat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <div class="row gap wrap">
          <label class="check-row"><input type="checkbox" data-f="today" ${d.today ? 'checked' : ''}> ☀ Für heute</label>
          <label class="check-row"><input type="checkbox" data-f="important" ${d.important ? 'checked' : ''}> ! Wichtig</label>
          <button class="btn small ${d.wait ? '' : 'ghost'}" data-action="draft-wait">⏸ ${d.wait ? 'Wartet' : 'Wartet auf etwas'}</button>
        </div>
        ${d.wait ? `<div class="wait-box">
          <label class="field"><span>Worauf?</span><input class="inp" data-f="waitFor" value="${esc(d.wait.for || '')}" maxlength="80" placeholder="z. B. Korrektur vom Tutor, Rückmeldung Prüfungsamt"></label>
          <label class="field"><span>Nachschauen am (optional)</span><input class="inp" type="date" data-f="waitUntil" value="${d.wait.until || ''}"></label>
          <p class="small muted">Bis dahin steht die Mission eingeklappt unter „⏸ wartet“ und taucht nicht in „Für heute“ oder im Radar auf.</p>
          <button class="btn small ghost" data-action="draft-wait">▶ Es geht weiter</button></div>` : ''}
        <div class="field"><span>Teilziele</span>
          <ul class="subs">${d.subs.map((x, i) => `<li><button class="check mini ${x.done ? 'on' : ''}" data-action="sub-toggle" data-i="${i}"><span></span></button><span class="${x.done ? 'done' : ''}">${esc(x.t)}</span>
            <button class="x" data-action="sub-move" data-i="${i}" data-d="-1" aria-label="Nach oben" ${i ? '' : 'disabled'}>▲</button><button class="x" data-action="sub-move" data-i="${i}" data-d="1" aria-label="Nach unten" ${i < d.subs.length - 1 ? '' : 'disabled'}>▼</button>
            <button class="x" data-action="sub-del" data-i="${i}" aria-label="Entfernen">✕</button></li>`).join('')}</ul>
          <form class="row gap" data-submit="sub-add"><input class="inp grow" name="t" placeholder="Teilziel hinzufügen …" autocomplete="off"><button class="btn small">＋</button></form>
          <button class="link small" data-action="tpl-pick" data-into="1">📋 Teilziele aus einer Vorlage einfügen</button>
        </div>
        <label class="field"><span>Notiz</span><textarea class="inp" data-f="note" rows="2">${esc(d.note)}</textarea></label>
        <p class="small muted">Belohnung: ${fmtRes(d.moduleId ? D.REWARD.study(d.size) : D.REWARD.side(d.size))}${d.kind === 'abgabe' ? ' + ' + fmtRes(D.REWARD.abgabeOnTime) + ' wenn pünktlich' : ''}</p>
        <div class="row gap sheet-actions">
          <button class="btn" data-action="task-save">Speichern</button>
          ${d.done ? '' : '<button class="btn ghost" data-action="task-jump">✷ Sprung dafür starten</button>'}
          <button class="btn ghost" data-action="tpl-save">📋 ${tplOf(d) ? 'Vorlage aktualisieren' : 'Als Vorlage speichern'}</button>
          ${d._new ? '' : `<button class="btn ghost danger" data-action="task-del">Löschen</button>`}
        </div>`;
    },
    module(d) {
      const free = D.PLANETS.filter(p => p.id === d.planet || (!state.modules.some(m => m.planet === p.id) && !state.conquered.includes(p.id)));
      return `<h2>${d._new ? 'Neues Fach' : 'Fach bearbeiten'}</h2>
        <label class="field"><span>Name des Fachs</span><input class="inp" data-f="name" value="${esc(d.name)}" placeholder="z. B. Technische Mechanik 2"></label>
        <div class="row gap wrap">
          <label class="field grow"><span>ECTS</span><input class="inp" type="number" min="0" max="30" data-f="ects" value="${d.ects ?? 5}"></label>
          <label class="field grow"><span>Klausurtermin</span><input class="inp" type="date" data-f="exam" value="${d.exam || ''}"></label>
        </div>
        <div class="field"><span>Planet</span><div class="planet-pick">${free.map(p => `<button class="${d.planet === p.id ? 'on' : ''}" data-action="draft" data-k="planet" data-v="${p.id}">${G.planet(p, 40)}<small>${p.name}</small></button>`).join('')}</div></div>
        <div class="row gap sheet-actions">
          <button class="btn" data-action="module-save">Speichern</button>
          ${d._new ? '' : `<button class="btn ghost danger" data-action="module-del">Löschen</button>`}
        </div>`;
    },
    moduleView(id) {
      const m = moduleById(id); if (!m) return '';
      const p = planetById(m.planet), r = readiness(m), ts = sortTasks(moduleTasks(id).filter(t => !t.done));
      const n = m.exam ? daysLeft(m.exam) : null;
      return `<div class="mv-head">${p ? G.planet(p, 84, { progress: r, owned: m.passed }) : ''}<div><div class="eyebrow">${esc(p?.name || '')} · ${stage(m)}</div><h2>${esc(m.name)}</h2>
          <div class="small muted">${m.ects || 0} ECTS · ${Math.round(focusMinutes(id) / 6) / 10} h Fokus${m.exam ? ` · Klausur ${fmtDay(m.exam)}${n >= 0 ? ` (in ${n} Tagen)` : ''}` : ' · kein Klausurtermin'}</div></div></div>
        ${m.raid && !m.passed ? `<div class="raid-box">⚔ <b>${esc(attacks(p?.name || ''))}.</b> Erledige eine Mission oder spring hierher, um ihn abzuwehren.</div>` : ''}
        <div class="field"><span>Kampfbereitschaft ${Math.round(r * 100)} %</span><div class="readybar big"><i style="width:${Math.round(r * 100)}%"></i></div></div>
        <div class="row gap wrap">
          <button class="btn ghost" data-action="edit-module" data-id="${id}">Bearbeiten</button>
          ${m.passed ? '' : `<button class="btn ghost" data-action="exam-pass" data-id="${id}">Klausur bestanden ✓</button>`}
        </div>
        ${m.passed ? '' : `<form class="quick" data-submit="quick-add" data-where="module" data-mid="${id}"><input class="inp" name="title" placeholder="Neue Mission für ${esc(m.name)} …" autocomplete="off" required><button class="btn">＋</button></form>`}
        <ul class="tasks">${ts.map(t => taskRow(t)).join('') || '<p class="muted small">Keine offenen Missionen.</p>'}</ul>
        ${m.passed ? '' : jumpHere(m.planet)}`;
    },
    planet(id) {
      const p = planetById(id), m = state.modules.find(x => x.planet === id && !x.passed);
      if (m) { ui.sheet = { name: 'moduleView', arg: m.id }; return SHEETS.moduleView(m.id); }
      const owned = state.conquered.includes(id), pow = fleetPower();
      return `<div class="mv-head">${G.planet(p, 84, { owned })}<div><div class="eyebrow">${owned ? 'Eigenes System' : 'Freies System'}</div><h2>${p.name}</h2>
        <div class="small">Tribut pro Tag: ${fmtRes(p.yield)}</div></div></div>
        ${owned ? `<p>${p.name} ist ${F().win}. Stationiere ein Schiff in der Werft, um den Tribut zu verdoppeln.</p>` : `
        <div class="req"><div class="${pow >= p.power ? 'ok' : 'no'}">Flottenstärke ${pow} / ${p.power}</div><div class="${canPay(p.cost) ? 'ok' : 'no'}">Sprungtreibstoff ${fmtRes(p.cost)}</div></div>
        <button class="btn big" data-action="conquer" data-id="${id}" ${pow >= p.power && canPay(p.cost) ? '' : 'disabled'}>Flotte entsenden</button>
        <p class="small muted">Alternativ kannst du ein Fach auf diesen Planeten legen (Galaxie → ＋ Fach).</p>`}
        ${jumpHere(id)}`;
    },
    jumpPick(id) {
      const t = state.tasks.find(x => x.id === id); if (!t) return '';
      const m = moduleById(t.moduleId), p = m && !m.passed ? planetById(m.planet) : null;
      return `<div class="eyebrow">✷ Hyperraumsprung</div><h2>${esc(t.title)}</h2>
        <div class="small muted">${esc(targetName(t))}${p ? ' · Ziel ' + esc(p.name) : ''}</div>
        ${jumpHere(p?.id || null, { bare: true, mid: m && !m.passed ? m.id : null, taskId: t.id })}`;
    },
    pickToday() {
      const open = sortTasks(state.tasks.filter(t => !t.done && !isWaiting(t)));
      const n = open.filter(isToday).length;
      return `<h2>☀ Für heute aussuchen</h2>
        <p class="small muted">Tipp an, was du heute angehen willst. 1–3 Missionen reichen. Geplante und fällige stehen schon drin.</p>
        <p class="small"><b>${n}</b> für heute</p>
        <ul class="picks">${open.map(t => {
          const auto = !t.today && isToday(t);
          return `<li><button class="pick ${isToday(t) ? 'on' : ''}" data-action="pick" data-id="${t.id}" ${auto ? 'disabled title="Für heute geplant oder fällig"' : ''}>
            <span class="pick-box">${isToday(t) ? '☀' : ''}</span><span><b>${esc(t.title)}</b><small>${esc(targetName(t))}${auto ? ' · geplant' : ''}</small></span></button></li>`;
        }).join('') || '<p class="muted">Keine offenen Missionen.</p>'}</ul>
        <div class="sheet-actions"><button class="btn" data-action="close-sheet">Fertig</button></div>`;
    },
    one() {
      const pool = onePool(), t = pool[0];
      if (!t) return `<h2>◎ Eine Mission</h2><p class="muted">Gerade nichts offen. Gönn dir eine Pause.</p><div class="sheet-actions"><button class="btn" data-action="close-sheet">Schließen</button></div>`;
      const p = targetPlanet(t), open = t.subs.filter(x => !x.done);
      return `<div class="one">
        <div class="eyebrow">◎ Deine nächste Mission</div>
        <div class="one-head">${p ? G.planet(p, 54) : ''}<div><h2>${esc(t.title)}</h2><div class="small muted">${esc(targetName(t))}${t.due ? ' · ' + dueLabel(t.due) : ''}</div></div></div>
        ${open.length ? `<div class="small"><b>Nächstes Teilziel:</b> ${esc(open[0].t)}</div>` : '<p class="small muted">Zu groß? Öffne die Mission und zerleg sie in Teilziele.</p>'}
        <div class="row gap wrap sheet-actions">
          <button class="btn" data-action="one-done" data-id="${t.id}">✓ Erledigt</button>
          <button class="btn ghost" data-action="one-jump" data-id="${t.id}">✷ Sprung dafür starten</button>
          <button class="btn ghost" data-action="one-skip" data-id="${t.id}">Was anderes</button>
          <button class="btn ghost" data-action="edit-task" data-id="${t.id}">Öffnen</button>
        </div></div>`;
    },
    tplPick(a) {
      return `<h2>📋 ${a.into ? 'Teilziele aus Vorlage' : 'Aus Vorlage anlegen'}</h2>
        <p class="small muted">${a.into ? 'Die Teilziele der Vorlage kommen an die Mission dran. Doppelte werden übersprungen.' : 'Antippen legt die Mission mit allen Teilzielen hier an.'}</p>
        ${state.templates.length ? `<ul class="tpls">${state.templates.map(p => `<li><button class="tpl-row" data-action="tpl-apply" data-id="${p.id}"><b>${esc(p.title || 'Ohne Namen')}</b>
          <small>${p.subs.length} Teilziele${p.repeat ? ' · ↻ ' + RLABEL[p.repeat] : ''}</small></button></li>`).join('')}</ul>`
          : '<p class="muted">Noch keine Vorlagen. Zum Beispiel „Übungsblatt“ mit den Teilzielen Aufgaben lesen, Lösen, Abgeben.</p>'}
        <div class="row gap sheet-actions"><button class="btn ghost" data-action="tpl-new">＋ Neue Vorlage</button><button class="btn ghost" data-action="tpl-back">Zurück</button></div>`;
    },
    tpl(d) {
      const tgt = d.moduleId ? 'm:' + d.moduleId : d.sectorId ? 's:' + d.sectorId : '';
      return `<h2>${d._new ? 'Neue Vorlage' : 'Vorlage bearbeiten'}</h2>
        <label class="field"><span>Name</span><input class="inp" data-f="title" value="${esc(d.title)}" maxlength="80" placeholder="z. B. Übungsblatt"></label>
        <label class="field"><span>Standard-Ziel</span><select class="inp" data-f="target">${targetOptions(tgt)}</select></label>
        <div class="field"><span>Typ</span><div class="seg">${Object.entries(D.KINDS).map(([k, v]) => `<button class="${d.kind === k ? 'on' : ''}" data-action="draft" data-k="kind" data-v="${k}">${v.icon} ${v.name}</button>`).join('')}</div></div>
        <div class="field"><span>Aufwand</span><div class="seg">${[1, 2, 3].map(n => `<button class="${d.size === n ? 'on' : ''}" data-action="draft" data-k="size" data-v="${n}">${D.SIZES[n]}</button>`).join('')}</div></div>
        <div class="row gap wrap">
          <label class="field grow"><span>Wiederholen</span><select class="inp" data-f="repeat"><option value="">nie</option>${Object.entries(RLABEL).map(([k, l]) => `<option value="${k}" ${d.repeat === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="check-row"><input type="checkbox" data-f="important" ${d.important ? 'checked' : ''}> ! Wichtig</label>
        </div>
        <div class="field"><span>Teilziele</span>
          <ul class="subs">${d.subs.map((x, i) => `<li><span>${esc(x)}</span>
            <button class="x" data-action="tsub-move" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'}>▲</button><button class="x" data-action="tsub-move" data-i="${i}" data-d="1" ${i < d.subs.length - 1 ? '' : 'disabled'}>▼</button>
            <button class="x" data-action="tsub-del" data-i="${i}" aria-label="Entfernen">✕</button></li>`).join('')}</ul>
          <form class="row gap" data-submit="tsub-add"><input class="inp grow" name="t" placeholder="Teilziel hinzufügen …" autocomplete="off"><button class="btn small">＋</button></form></div>
        <label class="field"><span>Notiz</span><textarea class="inp" data-f="note" rows="2">${esc(d.note)}</textarea></label>
        <div class="row gap sheet-actions"><button class="btn" data-action="tpl-store">Speichern</button>
          ${d._new ? '<button class="btn ghost" data-action="tpl-back">Abbrechen</button>' : '<button class="btn ghost danger" data-action="tpl-del">Löschen</button>'}</div>`;
    },
    settings() {
      return `<h2>☰ Menü</h2>
        <label class="field"><span>Rufname</span><input class="inp" data-set="callsign" maxlength="24" value="${esc(state.callsign)}"></label>
        <div class="field"><span>Fraktion</span><div class="seg wrap">${Object.entries(D.FACTIONS).map(([id, f]) => `<button class="${state.faction === id ? 'on' : ''}" data-action="set-faction" data-id="${id}">${f.short}</button>`).join('')}</div>
          <small class="muted">Bereits gebaute Schiffe bleiben. Neue Baupläne kommen von der neuen Fraktion.</small></div>
        <div class="field"><span>Nebenmissionen (Sektoren)</span>
          <ul class="sectors">${state.sectors.map(s => `<li><i class="dot" style="background:${s.color}"></i><input class="inp" data-sector="${s.id}" value="${esc(s.name)}"><button class="x" data-action="sector-del" data-id="${s.id}" aria-label="Löschen">✕</button></li>`).join('')}</ul>
          <form class="row gap" data-submit="sector-add"><input class="inp grow" name="n" placeholder="Neuer Sektor …"><button class="btn small">＋</button></form></div>
        <div class="field"><span>⚔ Gegenangriffe</span>
          <label class="check-row"><input type="checkbox" data-set="raids" ${state.settings.raids ? 'checked' : ''}> Feind greift vernachlässigte Fächer an</label>
          <small class="muted">Bleibt ein Fach ${RAID_DAYS} Tage ohne Mission oder Sprung, ${esc(enemy()[1])} ${esc(enemy()[0].replace(/^D/, 'd'))} den Planeten an. Die nächste Mission oder ein Sprung dafür wehrt ihn ab und bringt einen Bonus. Verlieren kannst du nichts.</small></div>
        <div class="field"><span>📋 Vorlagen</span>
          ${state.templates.length ? `<ul class="tpls">${state.templates.map(p => `<li><button class="tpl-row" data-action="tpl-edit" data-id="${p.id}"><b>${esc(p.title || 'Ohne Namen')}</b><small>${p.subs.length} Teilziele · ${esc(p.moduleId ? (moduleById(p.moduleId)?.name || 'Fach') : (sectorById(p.sectorId)?.name || ''))}</small></button></li>`).join('')}</ul>` : '<small class="muted">Noch keine. In einer Mission „Als Vorlage speichern“ oder hier neu anlegen.</small>'}
          <div><button class="btn ghost small" data-action="tpl-new">＋ Neue Vorlage</button></div>
          <small class="muted">Benutzen: in Missionen das 📋 neben dem Eingabefeld eines Fachs oder Sektors.</small></div>
        <div class="field"><span>Aufräumen</span><div><button class="btn ghost small" data-action="clear-done">🧹 Erledigte Missionen aufräumen</button></div>
          <small class="muted">Statistik und Kapitänslog bleiben erhalten.</small></div>
        <div class="field"><span>Hilfe</span><div><button class="btn ghost" data-action="tut-restart">Tutorial mit Meister Pinnwin ansehen</button></div></div>
        <div class="field"><span>Daten</span><div class="row gap wrap">
          <button class="btn ghost" data-action="export">⇩ Backup speichern</button><button class="btn ghost" data-action="import">⇧ Backup laden</button>
          <button class="btn ghost danger" data-action="reset">Alles zurücksetzen</button></div>
          <small class="muted">Alle Daten liegen nur auf diesem Gerät. Ab und zu ein Backup speichern.</small></div>`;
    },
  };
  /* Hyperraumsprung direkt zu einem Planeten: Dauer und Schiff wählen. */
  function jumpShipFor(pid) {
    return state.fleet.find(x => x.id === ui.jumpShip) || state.fleet.find(x => x.station === pid) || state.fleet[0] || null;
  }
  function jumpHere(pid, o = {}) {
    const p = planetById(pid), sel = jumpShipFor(pid);
    return `<section class="jump-here ${o.bare ? 'bare' : ''}">
      ${o.bare ? '' : `<div class="eyebrow">✷ Hyperraumsprung nach ${esc(p.name)}</div>`}
      <p class="small muted">${p ? `Fokuszeit am Stück. Dein Schiff fliegt mit und kommt am Ende bei ${esc(p.name)} an.` : 'Fokuszeit am Stück. Freier Flug, dein Schiff fliegt mit.'}</p>
      ${durSeg()}
      ${state.fleet.length ? `<div class="ship-pick">${state.fleet.map(x => `<button class="${sel?.id === x.id ? 'on' : ''}" data-action="jump-ship" data-id="${x.id}">
        ${G.ship(D.shipClass(x.ship), 34)}<small>${esc(D.shipName(x.ship))}${x.station ? `<i>${x.station === pid ? 'hier stationiert' : 'bei ' + esc(planetById(x.station)?.name || '')}</i>` : ''}</small></button>`).join('')}</div>`
        : '<p class="small muted">Noch kein Schiff. Bau eins in der Werft.</p>'}
      <button class="btn big" data-action="jump-here" data-planet="${pid || ''}" data-mid="${o.mid || ''}" data-task="${o.taskId || ''}">Springen · ${durLabel(curDur())}</button>
    </section>`;
  }
  function saveTaskDraft() {
    const d = ui.sheet.arg; readDraftFields(d);
    d.title = d.title.trim(); if (!d.title) { toast('Bitte einen Titel eingeben.'); return null; }
    if (!d.moduleId && !d.sectorId) d.sectorId = state.sectors[0]?.id || null;
    if (d.wait && d.today) d.today = false;
    const isNew = d._new; delete d._new;
    if (isNew) state.tasks.push(d); else { const i = state.tasks.findIndex(t => t.id === d.id); if (i >= 0) state.tasks[i] = d; }
    save(); return d;
  }
  function readDraftFields(d) {
    document.querySelectorAll('#sheet-body [data-f]').forEach(el => {
      const k = el.dataset.f;
      if (el.type === 'checkbox') d[k] = el.checked;
      else if (k === 'target') { const v = el.value; d.moduleId = v.startsWith('m:') ? v.slice(2) : null; d.sectorId = v.startsWith('s:') ? v.slice(2) : null; }
      else if (k === 'due' || k === 'exam') d[k] = validDay(el.value);
      else if (k === 'repeat') d[k] = el.value || null;
      else if (k === 'waitFor') { if (d.wait) d.wait.for = el.value.trim(); }
      else if (k === 'waitUntil') { if (d.wait) d.wait.until = validDay(el.value); }
      else if (k === 'ects') d[k] = Math.max(0, Math.min(30, parseInt(el.value, 10) || 0));
      else d[k] = el.value;
    });
  }
  // ---------- Bestätigung (statt des Browser-Popups) ----------
  function ask(text, { title = 'Bestätigen', ok = 'OK', cancel = 'Abbrechen', danger = false } = {}) {
    return new Promise(resolve => {
      const el = $('#dialog'), prev = document.activeElement;
      el.innerHTML = `<div class="dlg-card" role="document">
        <div class="eyebrow">${esc(title)}</div>
        <p>${esc(text)}</p>
        <div class="row gap dlg-actions"><button class="btn ghost" data-dlg="0">${esc(cancel)}</button><button class="btn ${danger ? 'danger solid' : ''}" data-dlg="1">${esc(ok)}</button></div></div>`;
      el.hidden = false; requestAnimationFrame(() => el.classList.add('show'));
      el.querySelector('[data-dlg="1"]').focus();
      const done = v => {
        el.classList.remove('show'); el.hidden = true; el.innerHTML = '';
        el.onclick = null; document.removeEventListener('keydown', key, true); prev?.focus?.(); resolve(v);
      };
      const key = ev => {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); done(false); }
        else if (ev.key === 'Tab') { const b = [...el.querySelectorAll('button')], i = b.indexOf(document.activeElement); ev.preventDefault(); b[(i + (ev.shiftKey ? b.length - 1 : 1)) % b.length].focus(); }
      };
      el.onclick = ev => { const b = ev.target.closest('[data-dlg]'); if (b) done(b.dataset.dlg === '1'); else if (ev.target === el) done(false); };
      document.addEventListener('keydown', key, true);
    });
  }

  // ---------- Holo-Popup, Toast, Effekte ----------
  function showHolo(msg, big) {
    const el = $('#holo');
    el.innerHTML = `<div class="holo-from">⟟ ${esc(msg.from)}</div><div class="holo-text">${esc(msg.text)}</div>`;
    el.className = big ? 'show big' : 'show';
    clearTimeout(ui.holoTimer); ui.holoTimer = setTimeout(() => { el.className = ''; }, big ? 6000 : 3800);
  }
  let toastTimer = 0;
  function toast(html, undo) {
    const el = $('#toast');
    el.innerHTML = `<span>${html}</span>${undo ? '<button data-action="undo">Rückgängig</button>' : ''}`;
    el.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.classList.remove('show'); ui.undo = null; }, undo ? 5000 : 2800);
  }
  function fx(ev, res) {
    if (reduceMotion || !ev) return;
    const x = ev.clientX || innerWidth / 2, y = ev.clientY || innerHeight / 2, host = $('#fx');
    Object.entries(res).forEach(([k, v], i) => {
      const s = document.createElement('div'); s.className = 'float r-' + k;
      s.textContent = `+${Math.round(v * 10) / 10} ${D.RESOURCES[k].icon}`;
      s.style.left = x + 'px'; s.style.top = y - i * 22 + 'px';
      host.appendChild(s); setTimeout(() => s.remove(), 1300);
    });
    const r = document.createElement('div'); r.className = 'shock'; r.style.left = x + 'px'; r.style.top = y + 'px';
    host.appendChild(r); setTimeout(() => r.remove(), 700);
  }
  function burst() {
    if (reduceMotion) return;
    const host = $('#fx');
    for (let i = 0; i < 40; i++) {
      const s = document.createElement('div'); s.className = 'spark';
      const a = Math.random() * Math.PI * 2, d = 80 + Math.random() * 200;
      s.style.left = innerWidth / 2 + 'px'; s.style.top = innerHeight / 2 + 'px';
      s.style.setProperty('--dx', Math.cos(a) * d + 'px'); s.style.setProperty('--dy', Math.sin(a) * d + 'px');
      host.appendChild(s); setTimeout(() => s.remove(), 1100);
    }
  }

  // ---------- Backup ----------
  function exportData(prefix = 'holonet-backup') {
    const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `${prefix}-${isoDay()}.json`; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('Backup gespeichert.');
  }
  async function importData(text) {
    let s; try { s = JSON.parse(text); } catch { return toast('Datei nicht lesbar.'); }
    if (!s || s.app !== 'holonet-command') return toast('Das ist kein Holonet-Command-Backup.');
    if (!(await ask('Der aktuelle Stand wird durch das Backup ersetzt.', { title: 'Backup laden?', ok: 'Laden' }))) return;
    state = migrate(s); save(); closeSheet(); render(); toast('Backup geladen.');
  }

  // ---------- Ereignisse ----------
  const ACTIONS = {
    nav(el) { if (ui.tut != null) endTutorial(); ui.view = el.dataset.view; closeSheet(); render(); scrollTo(0, 0); },
    'pick-faction'(el) {
      state.faction = el.dataset.id; state.callsign = ($('#callsign')?.value || '').trim();
      if (!state.fleet.length) state.fleet.push({ id: 'f' + uid(), ship: state.faction + ':jaeger', builtAt: Date.now(), station: null });
      logEntry(`Dienstantritt bei: ${F().name}. Erstes Schiff: ${D.shipName(state.faction + ':jaeger')}.`);
      state.msg = { from: pick(F().senders), text: `Willkommen, ${rankName()}. Ihr erstes Schiff steht im Hangar. Legen Sie unter „Missionen“ Ihre Fächer an – jedes wird ein Planet.`, at: Date.now() };
      save(); render(); startTutorial();
    },
    'set-faction'(el) { state.faction = el.dataset.id; save(); render(); },
    toggle(el, ev) { toggleTask(el.dataset.id, ev); },
    undo() { if (ui.undo) { state = ui.undo; ui.undo = null; save(); render(); $('#toast').classList.remove('show'); } },
    filter(el) { ui.filter = el.dataset.f; render(); },
    'toggle-done'() { ui.showDone = !ui.showDone; render(); },
    'set-focus-min'(el) { state.settings.focusMin = +el.dataset.min; save(); render(); },
    'start-focus'() { startFocus(curDur(), $('#jump-mod')?.value); },
    'jump-ship'(el) { ui.jumpShip = el.dataset.id; renderSheet(); },
    'jump-here'(el) {
      const pid = el.dataset.planet || null;
      const m = moduleById(el.dataset.mid) || (pid && state.modules.find(x => x.planet === pid && !x.passed));
      const ship = jumpShipFor(pid), t = state.tasks.find(x => x.id === el.dataset.task);
      closeSheet(); render();
      startFocus(curDur(), m?.id, { planet: pid, shipId: ship?.id, task: t?.title });
    },
    'task-jump'() { const d = saveTaskDraft(); if (d) openSheet('jumpPick', d.id); },
    'abort-focus'() { abortFocus(); },
    'arrive-done'() {
      closeJump();
      const d = ui.defendAfter && defend(ui.defendAfter); ui.defendAfter = null;
      if (!d) say('focus', { min: ui.arrivalMin || '' }, true);
      save(); render();
    },
    'new-task'(el) { const t = newTask({ _new: true }), g = el.dataset.target || ''; if (g.startsWith('m:')) t.moduleId = g.slice(2); else if (g.startsWith('s:')) t.sectorId = g.slice(2); openSheet('task', t); },
    'edit-task'(el) { const t = state.tasks.find(x => x.id === el.dataset.id); if (t) openSheet('task', clone(t)); },
    draft(el) {
      const d = ui.sheet.arg; readDraftFields(d);
      d[el.dataset.k] = el.dataset.k === 'size' ? +el.dataset.v : el.dataset.v; renderSheet();
    },
    'sub-toggle'(el) { const d = ui.sheet.arg; readDraftFields(d); const s = d.subs[+el.dataset.i]; s.done = !s.done; renderSheet(); },
    'sub-move'(el) {
      const d = ui.sheet.arg; readDraftFields(d); const i = +el.dataset.i, j = i + +el.dataset.d;
      if (j < 0 || j >= d.subs.length) return; [d.subs[i], d.subs[j]] = [d.subs[j], d.subs[i]]; renderSheet();
    },
    'draft-wait'() { const d = ui.sheet.arg; readDraftFields(d); d.wait = d.wait ? null : { for: '', until: null }; if (d.wait) d.today = false; renderSheet(); document.querySelector('#sheet-body [data-f="waitFor"]')?.focus(); },
    'pick-today'() { openSheet('pickToday'); },
    pick(el) { const t = state.tasks.find(x => x.id === el.dataset.id); if (t) { t.today = !t.today; save(); render(); } },
    fold(el) { const k = el.dataset.k === 'imp' ? 'foldImp' : 'foldSoon'; state.settings[k] = !state.settings[k]; save(); render(); },
    'show-wait'(el) { ui.showWait[el.dataset.k] = !ui.showWait[el.dataset.k]; render(); },
    'search-clear'() { ui.search = ''; updateSearch(); const i = $('.search-in'); if (i) { i.value = ''; i.focus(); } },
    one() { ui.oneSkip = []; openSheet('one'); },
    'one-skip'(el) { ui.oneSkip.push(el.dataset.id); if (!onePool().length) ui.oneSkip = [el.dataset.id]; renderSheet(); },
    'one-done'(el, ev) { closeSheet(); toggleTask(el.dataset.id, ev); },
    'one-jump'(el) { openSheet('jumpPick', el.dataset.id); },
    'tpl-pick'(el) {
      const into = !!el.dataset.into;
      if (into) readDraftFields(ui.sheet.arg);
      ui.back = into ? ui.sheet : null;
      openSheet('tplPick', { into, target: el.dataset.target || null });
    },
    'tpl-back'() {
      if (ui.back) { const b = ui.back; ui.back = null; openSheet(b.name, b.arg); }
      else if (ui.sheet?.name === 'tpl' && ui.sheet.arg._from) openSheet('tplPick', ui.sheet.arg._from);
      else if (ui.sheet?.name === 'tplPick') { closeSheet(); render(); }
      else openSheet('settings');
    },
    'tpl-apply'(el) {
      const p = tplById(el.dataset.id), a = ui.sheet.arg; if (!p) return;
      if (a.into && ui.back) {
        const d = ui.back.arg, have = new Set(d.subs.map(x => fold(x.t)));
        const add = p.subs.filter(x => !have.has(fold(x)));
        add.forEach(x => d.subs.push({ id: 's' + uid(), t: x, done: false }));
        const b = ui.back; ui.back = null; openSheet(b.name, b.arg);
        toast(add.length ? `${add.length} Teilziele eingefügt.` : 'Alle Teilziele waren schon da.');
      } else {
        const t = taskFromTemplate(p, a.target); state.tasks.push(t);
        closeSheet(); save(); render(); toast(`„${esc(t.title)}“ aus Vorlage angelegt.`);
      }
    },
    'tpl-save'() {
      const d = ui.sheet.arg; readDraftFields(d);
      if (!d.title.trim()) return toast('Erst einen Titel eingeben.');
      const old = tplOf(d);
      const p = { id: old?.id || 'p' + uid(), title: d.title.trim(), moduleId: d.moduleId, sectorId: d.sectorId, kind: d.kind, size: d.size,
        important: !!d.important, repeat: d.repeat || null, note: d.note || '', subs: d.subs.map(x => x.t) };
      if (old) state.templates[state.templates.indexOf(old)] = p; else state.templates.push(p);
      save(); renderSheet(); toast(old ? `Vorlage „${esc(p.title)}“ aktualisiert.` : 'Als Vorlage gespeichert. Benutzen über 📋 in Missionen.');
    },
    'tpl-new'() {
      const from = ui.sheet?.name === 'tplPick' ? ui.sheet.arg : null;
      openSheet('tpl', { _new: true, _from: from, id: 'p' + uid(), title: '', moduleId: null, sectorId: state.sectors[0]?.id, kind: 'mission', size: 2, important: false, repeat: null, note: '', subs: [] });
    },
    'tpl-edit'(el) { const p = tplById(el.dataset.id); if (p) openSheet('tpl', clone(p)); },
    'tsub-move'(el) {
      const d = ui.sheet.arg; readDraftFields(d); const i = +el.dataset.i, j = i + +el.dataset.d;
      if (j < 0 || j >= d.subs.length) return; [d.subs[i], d.subs[j]] = [d.subs[j], d.subs[i]]; renderSheet();
    },
    'tsub-del'(el) { const d = ui.sheet.arg; readDraftFields(d); d.subs.splice(+el.dataset.i, 1); renderSheet(); },
    'tpl-store'() {
      const d = ui.sheet.arg; readDraftFields(d);
      d.title = d.title.trim(); if (!d.title) return toast('Bitte einen Namen eingeben.');
      const from = d._from, isNew = d._new; delete d._new; delete d._from;
      const i = state.templates.findIndex(p => p.id === d.id);
      if (i >= 0) state.templates[i] = d; else state.templates.push(d);
      save(); toast(isNew ? 'Vorlage gespeichert.' : 'Vorlage aktualisiert.');
      if (from) openSheet('tplPick', from); else openSheet('settings');
    },
    async 'tpl-del'() {
      const d = ui.sheet.arg; if (!(await ask(`„${d.title || 'Ohne Namen'}“ wird gelöscht. Missionen daraus bleiben.`, { title: 'Vorlage löschen?', ok: 'Löschen', danger: true }))) return;
      state.templates = state.templates.filter(p => p.id !== d.id); save(); openSheet('settings');
    },
    'clear-done'() {
      const done = state.tasks.filter(t => t.done);
      if (!done.length) return toast('Nichts aufzuräumen.');
      const snap = clone(state);
      done.forEach(t => state.archive.push({ at: t.doneAt || Date.now(), moduleId: t.moduleId || null }));
      state.tasks = state.tasks.filter(t => !t.done);
      ui.undo = snap; save(); render(); toast(`${done.length} erledigte Missionen aufgeräumt.`, true);
    },
    'sub-del'(el) { const d = ui.sheet.arg; readDraftFields(d); d.subs.splice(+el.dataset.i, 1); renderSheet(); },
    'task-save'() {
      const isNew = ui.sheet.arg._new, d = saveTaskDraft(); if (!d) return;
      closeSheet(); render(); toast(isNew ? 'Mission angelegt.' : 'Gespeichert.');
    },
    async 'task-del'() {
      const d = ui.sheet.arg; if (!(await ask(`„${d.title || 'Ohne Titel'}“ wird gelöscht.`, { title: 'Mission löschen?', ok: 'Löschen', danger: true }))) return;
      state.tasks = state.tasks.filter(t => t.id !== d.id); closeSheet(); save(); render();
    },
    'new-module'() {
      const free = D.PLANETS.find(p => !state.modules.some(m => m.planet === p.id) && !state.conquered.includes(p.id));
      openSheet('module', { _new: true, id: 'm' + uid(), name: '', ects: 5, exam: null, planet: free?.id || 'tatooine', passed: false, createdAt: Date.now() });
    },
    'edit-module'(el) { const m = moduleById(el.dataset.id); if (m) openSheet('module', clone(m)); },
    'module-save'() {
      const d = ui.sheet.arg; readDraftFields(d);
      d.name = d.name.trim(); if (!d.name) return toast('Bitte einen Namen für das Fach eingeben.');
      const isNew = d._new; delete d._new;
      const old = moduleById(d.id), examChanged = !old || old.exam !== d.exam;
      if (isNew) state.modules.push(d); else Object.assign(old, d);
      if (d.exam && examChanged) say('exam_set', { planet: planetById(d.planet)?.name });
      if (isNew) logEntry(`Neues Ziel: ${d.name} auf ${planetById(d.planet)?.name}.`);
      save(); render(); openSheet('moduleView', d.id);
    },
    async 'module-del'() {
      const d = ui.sheet.arg, n = moduleTasks(d.id).length;
      if (!(await ask(`„${d.name}“ wird gelöscht.${n ? ` Seine ${n} Missionen werden mitgelöscht.` : ''}`, { title: 'Fach löschen?', ok: 'Löschen', danger: true }))) return;
      state.modules = state.modules.filter(m => m.id !== d.id);
      state.tasks = state.tasks.filter(t => t.moduleId !== d.id);
      state.fleet.forEach(s => { if (s.station === d.planet) s.station = null; });
      if (ui.filter === 'm:' + d.id) ui.filter = 'alle';
      closeSheet(); save(); render();
    },
    'open-module'(el) { openSheet('moduleView', el.dataset.id); },
    'open-planet'(el) { openSheet('planet', el.dataset.id); },
    async 'exam-pass'(el) { const m = moduleById(el.dataset.id); if (m && await ask(`Klausur „${m.name}“ bestanden? Dann gilt der Planet als erobert.`, { title: 'Klausur bestanden?', ok: 'Ja, bestanden' })) passExam(m.id); },
    'exam-fail'(el) { failExam(el.dataset.id); },
    craft(el) { craft(el.dataset.id); },
    build(el) { build(el.dataset.id); },
    conquer(el) { conquer(el.dataset.id); },
    'open-settings'() { openSheet('settings'); },
    async 'sector-del'(el) {
      const s = sectorById(el.dataset.id), n = state.tasks.filter(t => t.sectorId === s.id && !t.done).length;
      if (state.sectors.length <= 1) return toast('Mindestens ein Sektor muss bleiben.');
      if (!(await ask(`„${s.name}“ wird gelöscht.${n ? ` ${n} offene Missionen wandern nach „${state.sectors.find(x => x !== s).name}“.` : ''}`, { title: 'Sektor löschen?', ok: 'Löschen', danger: true }))) return;
      state.sectors = state.sectors.filter(x => x !== s);
      state.tasks.forEach(t => { if (t.sectorId === s.id) t.sectorId = state.sectors[0].id; });
      save(); render();
    },
    export() { exportData(); },
    import() { $('#file-in').click(); },
    async reset() {
      if (!(await ask('Alle Missionen, Fächer, Schiffe und Ressourcen werden gelöscht. Das lässt sich nicht rückgängig machen. Vorher ein Backup speichern!', { title: 'Alles zurücksetzen?', ok: 'Weiter', danger: true }))) return;
      if (!(await ask('Wirklich alles löschen?', { title: 'Letzte Warnung', ok: 'Alles löschen', danger: true }))) return;
      state = defaultState(); closeSheet(); save(); render();
    },
    'close-sheet'() { closeSheet(); render(); },
    'tut-next'() { ui.tut++; showTut(); },
    'tut-prev'() { ui.tut = Math.max(0, ui.tut - 1); showTut(); },
    'tut-skip'() { endTutorial(); },
    'tut-first-module'() { endTutorial(); ui.view = 'missionen'; render(); ACTIONS['new-module'](); },
    'tut-restart'() { startTutorial(); },
    'tut-reset'() { state.tutorialDone = false; save(); toast('Das Tutorial erscheint beim nächsten Start wieder.'); },
    // Versteckt: 5× schnell auf die Fußzeile im Logbuch tippen
    'secret-tap'() {
      const now = Date.now();
      ui.taps = (ui.taps || []).filter(t => now - t < 3000).concat(now);
      if (ui.taps.length >= 5 && !ui.debug) { ui.debug = true; ui.taps = []; render(); toast('Debug-Bereich freigeschaltet 🛠'); }
    },
    'debug-backup'() { exportData('holonet-backup-vor-loeschen'); ui.debugBackedUp = true; render(); },
    'debug-raid'() {
      if (!state.settings.raids) return toast('Erst im ☰-Menü die Gegenangriffe einschalten.');
      const m = state.modules.find(x => !x.passed && !x.raid);
      if (!m) return toast('Kein Fach ohne laufenden Angriff.');
      m.raid = { at: Date.now() }; logEntry(`Gegenangriff (Test): ${planetById(m.planet)?.name}`); save(); render(); raidAlert(m);
    },
    'debug-cancel'() { ui.debugBackedUp = false; render(); },
    'debug-wipe'() {
      if (!ui.debugBackedUp) return;
      try { localStorage.removeItem(KEY); } catch (e) { /* egal */ }
      location.reload();
    },
  };

  document.addEventListener('click', ev => {
    const el = ev.target.closest('[data-action]'); if (!el || el.disabled) return;
    const fn = ACTIONS[el.dataset.action]; if (!fn) return;
    ev.preventDefault(); fn(el, ev);
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && ev.target.dataset?.input === 'search' && ui.search) { ev.preventDefault(); ACTIONS['search-clear'](); return; }
    if (ev.key === 'Escape' && ui.sheet) { closeSheet(); render(); }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('g[data-action]')) { ev.preventDefault(); ACTIONS[ev.target.dataset.action](ev.target, ev); }
  });
  document.addEventListener('submit', ev => {
    const f = ev.target; ev.preventDefault();
    const kind = f.dataset.submit;
    if (kind === 'quick-add') {
      const title = f.elements.title.value.trim(); if (!title) return;
      let target = f.elements.target ? f.elements.target.value : '';
      if (f.dataset.mid) target = 'm:' + f.dataset.mid;
      if (f.dataset.target) target = f.dataset.target;
      if (!target) target = state.modules.find(m => !m.passed) ? 'm:' + state.modules.find(m => !m.passed).id : 's:' + state.sectors[0].id;
      const t = newTask({ title, moduleId: target.startsWith('m:') ? target.slice(2) : null, sectorId: target.startsWith('s:') ? target.slice(2) : null });
      if (f.dataset.where === 'bruecke') t.today = true;
      state.tasks.push(t); save(); render();
      const inp = f.dataset.where === 'module' ? document.querySelector('#sheet-body .quick input') : f.dataset.target ? document.querySelector(`.quick[data-target="${f.dataset.target}"] input`) : document.querySelector(`.quick[data-where="${f.dataset.where}"] input`);
      inp?.focus();
      toast('Mission angelegt.');
    } else if (kind === 'sub-add') {
      const d = ui.sheet.arg, t = f.elements.t.value.trim(); if (!t) return;
      readDraftFields(d); d.subs.push({ id: 's' + uid(), t, done: false }); renderSheet();
      document.querySelector('#sheet-body form[data-submit="sub-add"] input')?.focus();
    } else if (kind === 'tsub-add') {
      const d = ui.sheet.arg, t = f.elements.t.value.trim(); if (!t) return;
      readDraftFields(d); d.subs.push(t); renderSheet();
      document.querySelector('#sheet-body form[data-submit="tsub-add"] input')?.focus();
    } else if (kind === 'sector-add') {
      const n = f.elements.n.value.trim(); if (!n) return;
      const colors = ['#9fb3c8', '#5fd3c6', '#f2c14e', '#c58bff', '#ff8a6a', '#7dd87d'];
      state.sectors.push({ id: 'x' + uid(), name: n, color: colors[state.sectors.length % colors.length] });
      save(); render();
    }
  });
  document.addEventListener('change', ev => {
    const el = ev.target;
    if (el.dataset.change === 'station') {
      const s = state.fleet.find(x => x.id === el.dataset.id); if (!s) return;
      s.station = el.value || null; save(); render();
      if (s.station) toast(`${D.shipName(s.ship)} über ${planetById(s.station)?.name} stationiert.`);
    } else if (el.dataset.set === 'raids') {
      state.settings.raids = el.checked;
      if (el.checked) { state.settings.raidsOn = Date.now(); toast(`Gegenangriffe an. Frühestens in ${RAID_DAYS} Tagen wird es ernst.`); }
      else { state.modules.forEach(m => { m.raid = null; }); toast('Gegenangriffe aus.'); }
      save(); render();
    } else if (el.dataset.set === 'callsign') { state.callsign = el.value.trim(); save(); render(); }
    else if (el.dataset.sector) { const s = sectorById(el.dataset.sector); if (s && el.value.trim()) { s.name = el.value.trim(); save(); render(); } }
    else if (el.dataset.f === 'target' && ui.sheet?.name === 'task') { readDraftFields(ui.sheet.arg); renderSheet(); }
  });
  // Suche: nur die Trefferliste neu zeichnen, damit das Eingabefeld den Fokus behält
  document.addEventListener('input', ev => {
    const el = ev.target;
    if (el.dataset.input === 'search') { ui.search = el.value; updateSearch(); return; }
  });
  $('#file-in').addEventListener('change', async ev => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (file) importData(await file.text());
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    collectTribute(); checkRaids(); save();
    if (state.focus && Date.now() >= state.focus.end) finishFocus(); else if (!ui.sheet) render();
  });

  // ---------- Start ----------
  collectTribute(); save(); render();
  if (state.faction && state.tutorialDone) checkRaids(), render();
  if (state.faction && !state.tutorialDone && !state.focus) startTutorial();
  if (state.focus) { if (Date.now() >= state.focus.end) finishFocus(); else openJump(); }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  window.HC = { get state() { return state; }, ACTIONS };   // für Tests in der Konsole
})();
