/* PACE LAB · model.js v2 (nessun DOM). Metri e secondi ovunque.
   Browser: window.PaceModel · Node: require('./model.js')
   Modello 1: velocità critica CS + riserva D′ (bilancio con recupero esponenziale), stima bayesiana su griglia,
              con calo oltre i 30′ e "lag" sui tempi brevi: valido da 400 m a 10 km. Usa gare E ripetute.
   Modello 2: Riegel personale (solo gare). Pesi dei modelli = errore reale nel backtest sulle tue gare.
   Le condizioni (scarpa, superficie, dislivello, temperatura) sono coefficienti medi, non personali. */
(function (root) {
'use strict';
const DAY = 864e5, TARGETS = [400, 800, 1500, 3000, 5000, 10000];
const P = { tau: 400, jog: 1.25, tau0: 25, k: .07, hl: 70, dp: 200, dpS: .4, sR: .02, sW: .25, sess: .6 };
const SHOE = { norm: 1, normale: 1, light: .99, leggera: .99, spike: .985, chiodata: .985, carbon: .975, carbonio: .975, worn: 1.01, usurata: 1.01 };
const SURF = { pista: 1, asfalto: 1, sterrato: 1.03, erba: 1.05, trail: 1.08 };
const EF = { max: [1, 1], hard: [.6, .985], controlled: [.3, .95] }; // [peso, moltiplicatore tempo]
const ZONES = { soglia: [.12, 'Soglia'], vo2: [.55, 'VO₂max'], veloce: [.85, 'Ripetute veloci'], massimo: [1, 'Massimale'] };
const fin = Number.isFinite, dateMs = v => { const n = Date.parse(v); return fin(n) ? n : NaN; };
const lk = (o, k) => { const v = o[String(k || '').toLowerCase()]; return v == null ? 1 : v; };
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const cdf = z => { const t = 1 / (1 + .2316419 * Math.abs(z)), p = .3989423 * Math.exp(-z * z / 2) * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };

// moltiplicatore del tempo dovuto alle condizioni (>1 = più lento). Pendenza % = D+ / (km·10)
function cond(r, distM) {
  const km = distM / 1000, t = r.temp == null || r.temp === '' ? 15 : +r.temp, g = +r.gain || 0;
  return lk(SHOE, r.shoe) * lk(SURF, r.surface) * (1 + .025 * g / (km * 10)) * (1 + .003 * Math.max(0, t - 15) + .002 * Math.max(0, 5 - t));
}
const curve = (m, t) => m.cs * (1 - P.k * Math.max(0, Math.log(t / 1800))) * t + m.dp * t / (t + P.tau0);
const timeFor = (m, d) => { let lo = 5, hi = 2e4; for (let i = 0; i < 50; i++) { const x = (lo + hi) / 2; curve(m, x) < d ? lo = x : hi = x; } return (lo + hi) / 2; };
// D′ consumato: ogni tratto oltre CS consuma (v−CS)·t, il recupero lo riduce (più lento se in corsa)
function wEnd(m, segs) {
  let W = 0, mx = 0, last = 0;
  for (const s of segs) { W += Math.max(0, s.d / s.t - m.cs) * s.t; last = W; mx = Math.max(mx, W); W *= Math.exp(-(s.rec || 0) / (P.tau * (s.jog ? P.jog : 1))); }
  return { last, mx };
}

/* ---------- dati ---------- */
function sanitizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const temp = raw.temp === '' || raw.temp == null ? 15 : Number(raw.temp), gain = raw.gain === '' || raw.gain == null ? 0 : Number(raw.gain);
  const base = { id: String(raw.id || newId()), date: String(raw.date || ''), notes: String(raw.notes || '').slice(0, 500), shoe: String(raw.shoe || 'norm').slice(0, 20), surface: String(raw.surface || 'Pista').slice(0, 20), temp, gain };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(base.date) || !fin(dateMs(base.date)) || !fin(temp) || temp < -30 || temp > 50 || !fin(gain) || gain < 0 || gain > 5000) return null;
  if (raw.type === 'race') {
    const distance = Number(raw.distance), seconds = Number(raw.seconds), effort = raw.effort;
    if (!fin(distance) || !fin(seconds) || distance < 400 || distance > 10000 || seconds <= 45 || !Object.prototype.hasOwnProperty.call(EF, effort)) return null;
    return { ...base, type: 'race', distance, seconds, effort };
  }
  if (raw.type === 'session') {
    const rpe = Number(raw.rpe), repetitions = Array.isArray(raw.repetitions) ? raw.repetitions.slice(0, 50).map(x => ({ distance: Number(x.distance), seconds: Number(x.seconds), recovery: Number(x.recovery || 0), recoveryType: x.recoveryType === 'jog' ? 'jog' : 'rest' })) : [];
    if (!fin(rpe) || rpe < 1 || rpe > 10 || !repetitions.length || !repetitions.every(x => fin(x.distance) && fin(x.seconds) && fin(x.recovery) && x.distance >= 50 && x.distance <= 5000 && x.seconds > 8 && x.recovery >= 0 && x.distance / x.seconds < 12)) return null;
    return { ...base, type: 'session', rpe, repetitions };
  }
  return null;
}
function migrate(input) {
  const source = Array.isArray(input) ? input : (input && (input.records || input.efforts)) || [];
  const today = new Date().toISOString().slice(0, 10), out = [];
  for (const old of source) {
    let c = old;
    if (old && old.type === 'reps' && Array.isArray(old.segs)) c = { ...old, type: 'session', repetitions: old.segs.map(s => ({ distance: s.d, seconds: s.sec, recovery: s.rec, recoveryType: s.recoveryType })) };
    if (old && old.type === 'race' && old.km) c = { ...old, distance: Number(old.km) * 1000, seconds: old.sec, effort: old.effort === 'ctrl' ? 'controlled' : old.effort };
    if (old && Array.isArray(old.reps) && old.d) c = { ...old, type: 'session', repetitions: old.reps.map((seconds, i) => ({ distance: old.d, seconds, recovery: i === old.reps.length - 1 ? 0 : old.recovery || old.rec || 0 })) };
    const v = sanitizeRecord({ ...c, date: c && c.date || today }); if (v) out.push(v);
  }
  if (input && Array.isArray(input.tests)) for (const t of input.tests) {
    const v = sanitizeRecord({ id: t.id, type: 'race', date: t.date || today, distance: Number(t.km) * 1000, seconds: t.sec, effort: t.effort || 'max', shoe: t.shoe, surface: String(t.surface || 'Pista').split(' ')[0], notes: t.notes, gain: t.gain }); if (v) out.push(v);
  }
  if (input && Array.isArray(input.workouts)) for (const w of input.workouts) {
    const reps = Array.isArray(w.reps) ? w.reps : [];
    const v = sanitizeRecord({ id: w.id, type: 'session', date: /^\d{4}-\d{2}-\d{2}$/.test(w.date || '') ? w.date : today, rpe: w.rpe || 5, shoe: w.shoe, surface: w.surface, notes: w.notes, gain: w.gain, repetitions: reps.map((seconds, i) => ({ distance: w.dist, seconds, recovery: i === reps.length - 1 ? 0 : w.recovery || 0, recoveryType: 'rest' })) }); if (v) out.push(v);
  }
  return out;
}
const usableRaces = (records, asOf = Date.now()) => records.filter(x => x.type === 'race' && dateMs(x.date) <= asOf);

/* ---------- stima ---------- */
function fit(R, S) {
  const cells = []; let Jm = 1e18;
  for (let cs = 2; cs <= 7.001; cs += .05) for (let i = 0; i < 48; i++) {
    const dp = 60 * Math.pow(10, i / 47), m = { cs, dp }; let J = (Math.log(dp / P.dp) / P.dpS) ** 2;
    for (const r of R) { const x = Math.log(curve(m, r.t) / r.d) / P.sR; J += r.w * x * x; }
    for (const s of S) {
      const q = wEnd(m, s.segs), phi = Math.min(1, Math.max(.1, (s.rpe - 2) / 8)), x = (q.last - phi * dp) / (P.sW * dp); J += s.w * x * x;
      if (q.mx > 1.05 * dp) { const y = (q.mx - 1.05 * dp) / (.05 * dp); J += 4 * y * y; }
    }
    cells.push({ m, J }); if (J < Jm) Jm = J;
  }
  const o = cells.map(c => ({ m: c.m, q: Math.exp(-(c.J - Jm) / 2) })).filter(c => c.q > .01).sort((a, b) => b.q - a.q).slice(0, 300), sq = o.reduce((a, c) => a + c.q, 0);
  return o.map(c => ({ m: c.m, q: c.q / sq }));
}
function riegel(R) {
  if (!R.length) return null;
  const L = R.map(r => ({ x: Math.log(r.d), y: Math.log(r.t), w: r.w })), sw = L.reduce((a, p) => a + p.w, 0), mx = L.reduce((a, p) => a + p.w * p.x, 0) / sw, my = L.reduce((a, p) => a + p.w * p.y, 0) / sw;
  const sxx = L.reduce((a, p) => a + p.w * (p.x - mx) ** 2, 0), sxy = L.reduce((a, p) => a + p.w * (p.x - mx) * (p.y - my), 0);
  const b = Math.min(1.15, Math.max(1.02, (sxy + .05 * 1.06) / (sxx + .05))), a = my - b * mx;
  return { a, b, sd: Math.sqrt(L.reduce((s, p) => s + p.w * (p.y - a - b * p.x) ** 2, 0) / sw) };
}
function build(recs, asOf, corr) {
  const R = [], S = []; let newest = 0;
  for (const r of recs) {
    const t0 = dateMs(r.date); if (!fin(t0) || t0 > asOf) continue; newest = Math.max(newest, t0);
    const w = Math.pow(.5, (asOf - t0) / DAY / P.hl);
    if (r.type === 'race') { const e = EF[r.effort] || EF.max; R.push({ d: r.distance, t: r.seconds * e[1] / (corr ? cond(r, r.distance) : 1), w: w * e[0] }); }
    else if (r.type === 'session') {
      const c = corr ? cond(r, r.repetitions.reduce((a, x) => a + x.distance, 0)) : 1;
      S.push({ segs: r.repetitions.map(x => ({ d: x.distance * (1 - .08 * Math.exp(-(x.seconds / c) / 120)), t: x.seconds / c, rec: x.recovery, jog: x.recoveryType === 'jog' })), rpe: r.rpe, w: w * P.sess });
    }
  }
  const f = R.length || S.length ? fit(R, S) : [], mean = k => f.reduce((a, c) => a + c.q * c.m[k], 0);
  return { R, S, f, rg: riegel(R), age: newest ? (asOf - newest) / DAY : 1e3, cs: mean('cs'), dp: mean('dp') };
}
function atB(B, d, cf, bt) {
  let a = 0, a2 = 0; for (const c of B.f) { const l = Math.log(timeFor(c.m, d)); a += c.q * l; a2 += c.q * l * l; }
  const sd1 = Math.sqrt(Math.max(0, a2 - a * a)), ds = B.R.map(r => r.d), ok = bt && bt.n >= 3;
  const ext = !ds.length || d < Math.min(...ds) / 1.6 || d > Math.max(...ds) * 1.6;
  const M = [{ mu: a, w: ok ? 1 / (bt.cs ** 2 + 1e-4) : .6 }];
  if (B.rg) M.push({ mu: B.rg.a + B.rg.b * Math.log(d), w: (ok ? 1 / (bt.rg ** 2 + 1e-4) : .4) * (ext ? .3 : 1) });
  const sw = M.reduce((s, x) => s + x.w, 0), mu = M.reduce((s, x) => s + x.w * x.mu, 0) / sw, dis2 = M.reduce((s, x) => s + x.w * (x.mu - mu) ** 2, 0) / sw, fl = ok ? Math.max(.012, bt.pool) : .025;
  const sd = Math.sqrt(sd1 ** 2 + dis2 + fl ** 2 + (ext ? .03 ** 2 : 0) + (B.R.length ? 0 : .04 ** 2) + 1e-4 * Math.max(0, (B.age - 60) / 30));
  const sec = Math.exp(mu) * cf;
  return { sec, lo: sec * Math.exp(-1.28 * sd), hi: sec * Math.exp(1.28 * sd), sd, tCS: Math.exp(M[0].mu) * cf, tRG: B.rg ? Math.exp(M[1].mu) * cf : null, ext };
}
// ogni gara (non "controllata") prevista solo con i dati precedenti
function backtest(records, corr = true) {
  const rs = records.filter(x => x.type === 'race' && x.effort !== 'controlled').slice().sort((a, b) => a.date.localeCompare(b.date)), er = { cs: [], rg: [], all: [] };
  for (const r of rs) {
    const pr = records.filter(x => x.date < r.date); if (!pr.length) continue;
    const x = atB(build(pr, dateMs(r.date), corr), r.distance, corr ? cond(r, r.distance) : 1, null), a = Math.log(r.seconds);
    er.cs.push(Math.log(x.tCS) - a); er.all.push(Math.log(x.sec) - a); if (x.tRG) er.rg.push(Math.log(x.tRG) - a);
  }
  const rm = a => a.length ? Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) : .05, n = er.all.length, cs = rm(er.cs), rg = rm(er.rg);
  return { n, cs, rg, pool: Math.min(cs, er.rg.length ? rg : cs), rmseLog: n ? rm(er.all) : null, maePercent: n ? er.all.reduce((s, v) => s + Math.abs(Math.expm1(v)), 0) / n * 100 : null };
}
// crea il modello una volta (fit + backtest), poi .at(distanza, condizioni) è istantaneo: adatto al simulatore
function createModel(records, o = {}) {
  const asOf = o.asOf || Date.now(), corr = o.corrections !== false, B = build(records, asOf, corr);
  if (!B.R.length && !B.S.length) return null;
  const bt = o.backtest || backtest(records, corr);
  const m = {
    B, bt, corrections: corr, fit: { cs: B.cs, dPrime: B.dp },
    at(d, c) {
      if (!(d >= 400 && d <= 10000)) return null;
      const cf = corr && c ? cond(c, d) : 1, x = atB(B, d, cf, bt);
      return { seconds: x.sec, low: x.lo, high: x.hi, spread: x.sd, races: B.R.length, sessions: B.S.length, onlyReps: !B.R.length, extrapolated: x.ext, backtest: bt,
        cs: { cs: B.cs, dPrime: B.dp }, adjustment: { factor: cf, seconds: x.sec - x.sec / cf },
        candidates: [{ name: 'Velocità critica / D′', seconds: x.tCS }].concat(x.tRG ? [{ name: 'Riegel personale', seconds: x.tRG }] : []) };
    }
  };
  return m;
}
const predict = (records, distance, o = {}) => { const m = createModel(records, o); return m ? m.at(distance, o.conditions) : null; };

/* ---------- allenamento, gara, record, progressi, obiettivo ---------- */
// ritmi per ripetute di distanza e recupero qualsiasi (es. 500-600-700): stessa velocità su tutte,
// scelta in modo che a fine serie sia consumata la quota di D′ tipica della zona
function trainingPlan(fitState, reps, zone = 'vo2') {
  const phi = (ZONES[zone] || ZONES.vo2)[0], m = { cs: fitState.cs, dp: fitState.dPrime };
  const segs = v => reps.map(r => ({ d: r.distance, t: r.distance / v, rec: r.recovery || 0, jog: r.recoveryType === 'jog' }));
  let lo = m.cs * .9, hi = m.cs * 2.2;
  for (let i = 0; i < 50; i++) { const v = (lo + hi) / 2; wEnd(m, segs(v)).last < phi * m.dp ? lo = v : hi = v; }
  const v = (lo + hi) / 2;
  return { zone, label: (ZONES[zone] || ZONES.vo2)[1], speed: v, percentCS: v / m.cs * 100, pace: 1000 / v, reps: reps.map(r => ({ distance: r.distance, seconds: r.distance / v, pace: 1000 / v, recovery: r.recovery || 0 })) };
}
const trainingPlans = (fitState, reps) => Object.keys(ZONES).map(z => trainingPlan(fitState, reps, z));
// parziali per km (o 400 m in pista) a ritmo costante o con seconda metà più veloce dell'1,5%
function racePlan(seconds, distance, style = 'even', step) {
  step = step || (distance <= 3000 ? 400 : 1000);
  const s = style === 'negative' ? .015 : 0, avg = seconds / distance, out = []; let pos = 0, t = 0;
  while (pos < distance - 1e-6) { const end = Math.min(distance, pos + step), f = 1 + s * ((pos + end) / 2 < distance / 2 ? 1 : -1), seg = (end - pos) * avg * f; t += seg; out.push({ to: end, split: seg, elapsed: t, pace: seg / (end - pos) * 1000 }); pos = end; }
  const k = seconds / t; return out.map(x => ({ ...x, split: x.split * k, elapsed: x.elapsed * k, pace: x.pace * k }));
}
function personalBests(records, corr = true) {
  const by = {};
  for (const r of records) if (r.type === 'race' && r.effort !== 'controlled' && (!by[r.distance] || r.seconds < by[r.distance].seconds)) by[r.distance] = r;
  return Object.keys(by).map(Number).sort((a, b) => a - b).map(d => ({ distance: d, seconds: by[d].seconds, date: by[d].date, id: by[d].id, normalized: by[d].seconds / (corr ? cond(by[d], d) : 1) }));
}
// stesse ripetute ripetute nel tempo: ritmo medio (ponderato sulla distanza, a condizioni standard)
function sessionProgress(records, corr = true) {
  const g = {};
  for (const r of records) {
    if (r.type !== 'session') continue;
    const k = r.repetitions.map(x => x.distance).join('-'), tot = r.repetitions.reduce((a, x) => a + x.distance, 0), sec = r.repetitions.reduce((a, x) => a + x.seconds, 0);
    (g[k] = g[k] || []).push({ date: r.date, rpe: r.rpe, pace: sec / tot * 1000 / (corr ? cond(r, tot) : 1) });
  }
  return Object.keys(g).filter(k => g[k].length >= 2).map(k => {
    const d = k.split('-').map(Number), series = g[k].sort((a, b) => a.date.localeCompare(b.date));
    return { key: k, label: d.every(x => x === d[0]) ? `${d.length}×${d[0]} m` : d.join(' · ') + ' m', series, changePct: (series[series.length - 1].pace / series[0].pace - 1) * 100 };
  });
}
// obiettivo: distanza dal tempo target e probabilità indicativa (assume errore log-normale)
function goal(model, distance, target, c) {
  const p = model && model.at(distance, c); if (!p) return null;
  return { predicted: p.seconds, gap: p.seconds - target, gapPct: (p.seconds / target - 1) * 100, chance: cdf(Math.log(target / p.seconds) / p.spread), pace: target / distance * 1000 };
}
function analyseSession(session, f) {
  const reps = session.repetitions, totalDistance = reps.reduce((s, r) => s + r.distance, 0), totalSeconds = reps.reduce((s, r) => s + r.seconds, 0);
  const paces = reps.map(r => r.seconds / r.distance * 1000), mean = totalSeconds / totalDistance * 1000, sd = Math.sqrt(paces.reduce((s, p) => s + (p - mean) ** 2, 0) / paces.length);
  const res = { totalDistance, totalSeconds, pace: mean, fastest: Math.min(...paces), slowest: Math.max(...paces), variability: mean ? sd / mean * 100 : 0, wbal: null };
  if (!f) return res;
  let W = 0, minimum = f.dPrime;
  const rows = reps.map(r => {
    W = Math.min(f.dPrime, W + Math.max(0, r.distance / r.seconds - f.cs) * r.seconds); minimum = Math.min(minimum, f.dPrime - W);
    const out = { percentCS: r.distance / r.seconds / f.cs * 100, remainingAfter: f.dPrime - W };
    W *= Math.exp(-(r.recovery || 0) / (P.tau * (r.recoveryType === 'jog' ? P.jog : 1))); return out;
  });
  res.wbal = { rows, minimum, assumption: 'Recupero con costante fissa (400 s, 1,25× se in corsa): indicatore esplorativo.' };
  return res;
}
const fitCriticalSpeed = list => { const m = createModel(list); return m ? { cs: m.B.cs, dPrime: m.B.dp, n: m.B.R.length + m.B.S.length } : null; };

const api = { TARGETS, ZONES, P, cond, curve, timeFor, wEnd, sanitizeRecord, migrate, usableRaces, createModel, predict, backtest, fitCriticalSpeed,
  trainingPlan, trainingPlans, racePlan, personalBests, sessionProgress, goal, analyseSession };
if (typeof module === 'object' && module.exports) module.exports = api; else root.PaceModel = api;
})(typeof self !== 'undefined' ? self : globalThis);
