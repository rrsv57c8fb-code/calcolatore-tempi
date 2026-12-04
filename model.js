/* PACE LAB calculation module. Seconds and metres throughout. */
(function (root) {
  'use strict';
  const DAY = 86400000, HALF_LIFE_DAYS = 70;
  const TARGETS = [400, 800, 1500, 3000, 5000, 10000];
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const finite = n => Number.isFinite(n);
  const raceWeight = effort => effort === 'max' ? 1 : effort === 'hard' ? 0.55 : 0.25;
  const dateMs = value => { const n = Date.parse(value); return finite(n) ? n : NaN; };

  function sanitizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const base = { id: String(raw.id || cryptoSafeId()), date: String(raw.date || ''), notes: String(raw.notes || '').slice(0, 500), shoe: String(raw.shoe || 'norm'), surface: String(raw.surface || 'Pista') };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(base.date) || !finite(dateMs(base.date))) return null;
    if (raw.type === 'race') {
      const distance = Number(raw.distance), seconds = Number(raw.seconds), effort = raw.effort;
      if (!finite(distance) || !finite(seconds) || distance < 400 || distance > 10000 || seconds <= 45 || !['max', 'hard', 'controlled'].includes(effort)) return null;
      return { ...base, type: 'race', distance, seconds, effort };
    }
    if (raw.type === 'session') {
      const rpe = Number(raw.rpe), repetitions = Array.isArray(raw.repetitions) ? raw.repetitions.slice(0, 50).map(x => ({ distance: Number(x.distance), seconds: Number(x.seconds), recovery: Number(x.recovery || 0), recoveryType: x.recoveryType === 'jog' ? 'jog' : 'rest' })) : [];
      if (!finite(rpe) || rpe < 1 || rpe > 10 || !repetitions.length || !repetitions.every(x => finite(x.distance) && finite(x.seconds) && finite(x.recovery) && x.distance >= 50 && x.distance <= 5000 && x.seconds > 8 && x.recovery >= 0)) return null;
      return { ...base, type: 'session', rpe, repetitions };
    }
    return null;
  }
  function cryptoSafeId() { return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`; }

  function migrate(input) {
    const source = Array.isArray(input) ? input : (input && (input.records || input.efforts)) || [];
    const today = new Date().toISOString().slice(0, 10), out = [];
    for (const old of source) {
      let candidate = old;
      if (old && old.type === 'reps' && Array.isArray(old.segs)) candidate = { ...old, type: 'session', repetitions: old.segs.map(s => ({ distance: s.d, seconds: s.sec, recovery: s.rec, recoveryType: s.recoveryType })) };
      if (old && old.type === 'race' && old.km) candidate = { ...old, distance: Number(old.km) * 1000, seconds: old.sec };
      if (old && Array.isArray(old.reps) && old.d) candidate = { ...old, type: 'session', repetitions: old.reps.map((seconds, i) => ({ distance: old.d, seconds, recovery: i === old.reps.length - 1 ? 0 : old.recovery || old.rec || 0 })) };
      const valid = sanitizeRecord({ ...candidate, date: candidate && candidate.date || today });
      if (valid) out.push(valid);
    }
    if (input && Array.isArray(input.tests)) for (const test of input.tests) {
      const valid = sanitizeRecord({ id: test.id, type: 'race', date: test.date || today, distance: Number(test.km) * 1000, seconds: test.sec, effort: test.effort === 'controlled' ? 'controlled' : test.effort || 'max', shoe: test.shoe, surface: test.surface, notes: test.notes });
      if (valid) out.push(valid);
    }
    // Original single-file PACE LAB stored uniform sessions in `workouts`.
    if (input && Array.isArray(input.workouts)) for (const workout of input.workouts) {
      const reps = Array.isArray(workout.reps) ? workout.reps : [];
      const valid = sanitizeRecord({ id: workout.id, type: 'session', date: /^\d{4}-\d{2}-\d{2}$/.test(workout.date || '') ? workout.date : today, rpe: workout.rpe || 5, shoe: workout.shoe, surface: workout.surface, notes: workout.notes, repetitions: reps.map((seconds, i) => ({ distance: workout.dist, seconds, recovery: i === reps.length - 1 ? 0 : workout.recovery || 0, recoveryType: 'rest' })) });
      if (valid) out.push(valid);
    }
    return out;
  }

  function usableRaces(records, asOf = Date.now()) {
    return records.filter(x => x.type === 'race' && dateMs(x.date) <= asOf).map(x => ({ ...x, weight: raceWeight(x.effort) * Math.pow(.5, Math.max(0, asOf - dateMs(x.date)) / DAY / HALF_LIFE_DAYS) })).filter(x => x.weight > .02);
  }
  // Weighted d = CS*t + D′ fit. It is appropriate only where linearity is plausible (about 2–20 min).
  function fitCriticalSpeed(races) {
    const points = races.filter(x => x.seconds >= 120 && x.seconds <= 1200);
    if (points.length < 2 || new Set(points.map(x => x.distance)).size < 2) return null;
    const sw = points.reduce((s, p) => s + p.weight, 0), mt = points.reduce((s, p) => s + p.weight * p.seconds, 0) / sw, md = points.reduce((s, p) => s + p.weight * p.distance, 0) / sw;
    const den = points.reduce((s, p) => s + p.weight * (p.seconds - mt) ** 2, 0);
    if (den < 1e-6) return null;
    const cs = points.reduce((s, p) => s + p.weight * (p.seconds - mt) * (p.distance - md), 0) / den, dPrime = md - cs * mt;
    if (!(cs > 2 && cs < 9 && dPrime > -300 && dPrime < 1500)) return null;
    const rms = Math.sqrt(points.reduce((s, p) => s + p.weight * (p.distance - (cs * p.seconds + dPrime)) ** 2, 0) / sw);
    return { cs, dPrime, rms, n: points.length, distances: points.map(x => x.distance) };
  }
  function csTime(fit, distance) { return fit && fit.cs > 0 ? (distance - fit.dPrime) / fit.cs : NaN; }
  function fitRiegel(races) {
    if (races.length < 2 || new Set(races.map(x => x.distance)).size < 2) return null;
    const sw = races.reduce((s, p) => s + p.weight, 0), mx = races.reduce((s, p) => s + p.weight * Math.log(p.distance), 0) / sw, my = races.reduce((s, p) => s + p.weight * Math.log(p.seconds), 0) / sw;
    const den = races.reduce((s, p) => s + p.weight * (Math.log(p.distance) - mx) ** 2, 0);
    if (den < 1e-8) return null;
    const exponent = clamp(races.reduce((s, p) => s + p.weight * (Math.log(p.distance) - mx) * (Math.log(p.seconds) - my), 0) / den, 1.0, 1.2);
    const intercept = my - exponent * mx;
    const residuals = races.map(p => Math.log(p.seconds) - (intercept + exponent * Math.log(p.distance)));
    const rmsLog = Math.sqrt(residuals.reduce((s, e, i) => s + races[i].weight * e * e, 0) / sw);
    return { intercept, exponent, rmsLog, n: races.length };
  }
  function riegelTime(fit, distance) { return fit ? Math.exp(fit.intercept + fit.exponent * Math.log(distance)) : NaN; }

  function predict(records, distance, asOf = Date.now(), calibration) {
    if (!finite(distance) || distance < 400 || distance > 10000) return null;
    const races = usableRaces(records, asOf), cs = fitCriticalSpeed(races), riegel = fitRiegel(races);
    const candidates = [];
    const ct = csTime(cs, distance); if (finite(ct) && ct > 0) candidates.push({ name: 'CS/D′', seconds: ct });
    const rt = riegelTime(riegel, distance); if (finite(rt) && rt > 0) candidates.push({ name: 'Riegel personale', seconds: rt });
    if (!candidates.length && races.length === 1) candidates.push({ name: 'Riegel 1,06 (un solo dato)', seconds: races[0].seconds * Math.pow(distance / races[0].distance, 1.06) });
    if (!candidates.length) return null;
    const mean = candidates.reduce((s, x) => s + x.seconds, 0) / candidates.length;
    const disagreement = candidates.length > 1 ? Math.sqrt(candidates.reduce((s, x) => s + Math.log(x.seconds / mean) ** 2, 0) / candidates.length) : 0;
    const bt = calibration || backtest(records);
    const baseLog = bt && bt.n >= 3 ? bt.rmseLog : .07;
    const coverage = races.length ? Math.min(...races.map(x => x.distance)) <= distance && Math.max(...races.map(x => x.distance)) >= distance : false;
    const spread = Math.sqrt(baseLog ** 2 + disagreement ** 2 + (coverage ? 0 : .04 ** 2));
    return { seconds: mean, low: mean * Math.exp(-1.28 * spread), high: mean * Math.exp(1.28 * spread), spread, races: races.length, cs, riegel, candidates, extrapolated: !coverage, backtest: bt };
  }
  function backtest(records) {
    const races = records.filter(x => x.type === 'race' && x.effort !== 'controlled').slice().sort((a, b) => a.date.localeCompare(b.date));
    const errors = [];
    for (let i = 0; i < races.length; i++) {
      const prior = races.slice(0, i); if (!prior.length) continue;
      const result = predict(prior, races[i].distance, dateMs(races[i].date), { n: 0, rmseLog: .07 });
      if (result) errors.push(Math.log(result.seconds / races[i].seconds));
    }
    if (!errors.length) return { n: 0, rmseLog: null, maePercent: null };
    return { n: errors.length, rmseLog: Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / errors.length), maePercent: errors.reduce((s, e) => s + Math.abs(Math.expm1(e)), 0) / errors.length * 100 };
  }
  // W′ balance is descriptive: recovery kinetics vary by athlete and recovery intensity.
  function analyseSession(session, csFit) {
    const reps = session.repetitions, totalDistance = reps.reduce((s, r) => s + r.distance, 0), totalSeconds = reps.reduce((s, r) => s + r.seconds, 0);
    const paces = reps.map(r => r.seconds / r.distance * 1000), mean = totalSeconds / totalDistance * 1000;
    const sd = Math.sqrt(paces.reduce((s, p) => s + (p - mean) ** 2, 0) / paces.length);
    const result = { totalDistance, totalSeconds, pace: mean, fastest: Math.min(...paces), slowest: Math.max(...paces), variability: mean ? sd / mean * 100 : 0, wbal: null };
    if (!csFit) return result;
    let spent = 0, minimum = csFit.dPrime;
    const rows = reps.map(r => {
      const speed = r.distance / r.seconds, cost = Math.max(0, speed - csFit.cs) * r.seconds;
      spent = Math.min(csFit.dPrime, spent + cost); minimum = Math.min(minimum, csFit.dPrime - spent);
      // A transparent, deliberately conservative 300 s time constant; not a personal physiological estimate.
      spent *= Math.exp(-r.recovery / 300);
      return { percentCS: speed / csFit.cs * 100, remainingAfter: csFit.dPrime - Math.min(csFit.dPrime, spent) };
    });
    result.wbal = { rows, minimum, assumption: 'Recupero modellato con costante fissa di 300 s: indicatore esplorativo, non misura fisiologica.' };
    return result;
  }
  const api = { TARGETS, sanitizeRecord, migrate, usableRaces, fitCriticalSpeed, csTime, fitRiegel, riegelTime, predict, backtest, analyseSession };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PaceModel = api;
})(typeof self !== 'undefined' ? self : globalThis);
