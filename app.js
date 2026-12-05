(() => {
'use strict';
const M = PaceModel, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], KEY = 'pace-lab-v2';
const SHOES = [['norm', 'Normale'], ['light', 'Leggera'], ['spike', 'Chiodata'], ['carbon', 'Carbonio'], ['worn', 'Molto usurata']];
const SURFS = ['Pista', 'Asfalto', 'Sterrato', 'Erba', 'Trail'], EFF = { max: 'Massimale', hard: 'Molto impegnativo', controlled: 'Controllato' };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const z2 = v => String(v).padStart(2, '0');
const fmt = s => { if (!isFinite(s) || s <= 0) return '—'; if (s < 120) return s.toFixed(1).replace('.', ',') + ' s'; const n = Math.round(s), h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), x = n % 60; return h ? `${h}:${z2(m)}:${z2(x)}` : `${m}:${z2(x)}`; };
const pc = s => fmt(s) + '/km';
const tm = s => { const p = String(s).trim().replace(',', '.').split(':').map(Number); if (!p.length || p.length > 3 || p.some(x => !isFinite(x) || x < 0)) return 0; return p.reduce((a, x) => a * 60 + x, 0); };
const lab = d => d >= 1000 ? `${String(d / 1000).replace('.', ',')} km` : `${d} m`;
const shoeL = v => (SHOES.find(s => s[0] === v) || [0, v])[1];

function load() {
  try { const k = localStorage.getItem(KEY); if (k) return M.migrate(JSON.parse(k)); } catch (e) {}
  let best = [];   // primo avvio: recupera i dati salvati dalle versioni precedenti, qualunque sia la chiave
  try { for (let i = 0; i < localStorage.length; i++) { try { const x = M.migrate(JSON.parse(localStorage.getItem(localStorage.key(i)))); if (x.length > best.length) best = x; } catch (e) {} } } catch (e) {}
  return best;
}
let recs = load(), mdl = null, kind = 'race', mt = 0;
const msg = t => { const m = $('#message'); m.textContent = t; clearTimeout(mt); mt = setTimeout(() => m.textContent = '', 6000); };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ schemaVersion: 2, records: recs })); } catch (e) { msg('Salvataggio non riuscito (memoria piena o navigazione privata): esporta un backup.'); } };
const model = () => mdl || (mdl = M.createModel(recs, { corrections: $('#corr').checked }));
const changed = () => { mdl = null; save(); };

/* ---------- inizializzazione campi ---------- */
$$('[id=addCond],[id=fcCond]').forEach(b => b.append($('#cond').content.cloneNode(true)));
$$('select[name=shoe]').forEach(s => s.innerHTML = SHOES.map(([v, l]) => `<option value="${v}">${l}</option>`).join(''));
$$('select[name=surface]').forEach(s => s.innerHTML = SURFS.map(x => `<option${x === 'Asfalto' ? ' selected' : ''}>${x}</option>`).join(''));
$('#target').innerHTML = M.TARGETS.map(d => `<option value="${d}"${d === 5000 ? ' selected' : ''}>${lab(d)}</option>`).join('');
$('[name=date]').value = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const cv = box => { const g = n => box.querySelector(`[name=${n}]`).value; return { shoe: g('shoe'), surface: g('surface'), temp: g('temp'), gain: g('gain') }; };

/* ---------- righe di ripetute (distanza, tempo, recupero dopo, tipo di recupero) ---------- */
function addRow(box, v = {}, time = true) {
  const r = document.createElement('div'); r.className = 'rep' + (time ? '' : ' nt');
  r.innerHTML = `<input class="d" inputmode="numeric" placeholder="m" aria-label="Distanza" value="${esc(v.d ?? '')}">${time ? `<input class="t" inputmode="decimal" placeholder="m:ss" aria-label="Tempo" value="${esc(v.t ?? '')}">` : ''}<input class="r" inputmode="numeric" placeholder="rec s" aria-label="Recupero" value="${esc(v.r ?? '')}"><select class="k" aria-label="Tipo di recupero"><option value="rest">Fermo</option><option value="jog"${v.k === 'jog' ? ' selected' : ''}>Corsa</option></select><button type="button" class="x" aria-label="Rimuovi">×</button>`;
  r.querySelector('.x').onclick = () => { r.remove(); summ(); }; r.oninput = summ; box.appendChild(r);
}
const rows = (box, time = true) => [...box.children].map(r => ({ distance: +r.querySelector('.d').value, seconds: time ? tm(r.querySelector('.t').value) : 1, recovery: +r.querySelector('.r').value || 0, recoveryType: r.querySelector('.k').value }));
function dup(box, time) { const l = box.lastElementChild; if (!l) return addRow(box, {}, time); addRow(box, { d: l.querySelector('.d').value, t: time ? l.querySelector('.t').value : '', r: l.querySelector('.r').value, k: l.querySelector('.k').value }, time); summ(); }
function summ() {
  const r = rows($('#reps')).filter(x => x.distance > 0 && x.seconds > 0);
  if (!r.length) { $('#sum').textContent = ''; return; }
  const d = r.reduce((a, x) => a + x.distance, 0), s = r.reduce((a, x) => a + x.seconds, 0);
  $('#sum').textContent = `${r.length} ripetute · ${(d / 1000).toFixed(2).replace('.', ',')} km · ritmo medio ${pc(s / d * 1000)}`;
}
addRow($('#reps'), { d: 400, r: 120 }); [[500, 90], [600, 120], [700, 0]].forEach(([d, r]) => addRow($('#trRows'), { d, r }, false));
$('#addRep').onclick = () => addRow($('#reps')); $('#dupRep').onclick = () => dup($('#reps'), true);
$('#trAdd').onclick = () => addRow($('#trRows'), {}, false); $('#trDup').onclick = () => dup($('#trRows'), false);

/* ---------- schede ---------- */
function show(t) {
  $$('.tab').forEach(s => s.hidden = s.id !== t); $$('.bar button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  if (t === 'forecast') renderF(); if (t === 'history') renderH(); scrollTo(0, 0);
}
$$('.bar button').forEach(b => b.onclick = () => show(b.dataset.tab));
$$('[data-kind]').forEach(b => b.onclick = () => { kind = b.dataset.kind; $$('[data-kind]').forEach(x => x.classList.toggle('on', x === b)); $('#raceF').hidden = kind !== 'race'; $('#sessF').hidden = kind !== 'session'; });

/* ---------- salvataggio ---------- */
$('#recordForm').onsubmit = e => {
  e.preventDefault(); const f = new FormData(e.target);
  const base = { date: f.get('date'), surface: f.get('surface'), shoe: f.get('shoe'), temp: f.get('temp'), gain: f.get('gain'), notes: f.get('notes') };
  const r = kind === 'race' ? { ...base, type: 'race', distance: +f.get('distance'), seconds: tm(f.get('time')), effort: f.get('effort') } : { ...base, type: 'session', rpe: +f.get('rpe'), repetitions: rows($('#reps')) };
  const c = M.sanitizeRecord(r);
  if (!c) return msg(kind === 'race' ? 'Controlla distanza (400–10000 m), tempo (es. 12:34) e condizioni.' : 'Controlla le righe: distanza ≥ 50 m, tempo valido, recupero ≥ 0, fatica 1–10.');
  const sig = x => JSON.stringify({ ...x, id: 0 }); if (recs.some(x => sig(x) === sig(c))) return msg('Questa prova è già salvata.');
  recs.push(c); changed(); msg('Salvato ✓');
  e.target.querySelector('[name=time]').value = ''; $$('#reps .t').forEach(i => i.value = ''); summ();
};

/* ---------- previsione ---------- */
function renderF() {
  const out = $('#fOut'), m = model();
  if (!m) { out.innerHTML = '<p class="hint">Inserisci almeno una gara o una seduta di ripetute per ottenere una previsione.</p>'; $('#planOut').innerHTML = $('#goalOut').innerHTML = ''; return; }
  const d = +$('#target').value, c = cv($('#fcCond')), p = m.at(d, c), bt = p.backtest, adj = p.adjustment.seconds, ch = [];
  ch.push(`<span class="chip">${p.races} gare/test + ${p.sessions} sedute</span>`);
  if (p.onlyReps) ch.push('<span class="chip warn">Solo ripetute: stima poco affidabile</span>');
  if (p.extrapolated && !p.onlyReps) ch.push('<span class="chip warn">Distanza lontana da quelle provate</span>');
  if (m.corrections && Math.abs(adj) >= .5) ch.push(`<span class="chip">Correzioni condizioni ${adj > 0 ? '+' : '−'}${Math.abs(adj).toFixed(0)} s</span>`);
  ch.push(bt.n >= 3 ? `<span class="chip">Errore medio sulle tue ${bt.n} gare passate: ${bt.maePercent.toFixed(1)}%</span>` : `<span class="chip">Per misurare l'affidabilità servono almeno 3 gare (ora ${bt.n})</span>`);
  const rows2 = M.TARGETS.map(t => { const x = m.at(t, c); return `<tr><td>${lab(t)}</td><td><b>${fmt(x.seconds)}</b></td><td>${pc(x.seconds / t * 1000)}</td><td class="s">${fmt(x.low)} – ${fmt(x.high)}</td></tr>`; }).join('');
  out.innerHTML = `<div class="res"><div class="s">${lab(d)} · ${esc(shoeL(c.shoe))}</div><div class="big">${fmt(p.seconds)}</div><div>${pc(p.seconds / d * 1000)}</div><div class="band"><i></i></div><div class="ends"><span>${fmt(p.low)}</span><span>fascia 80%</span><span>${fmt(p.high)}</span></div></div><div>${ch.join('')}</div>
  <p class="s">Velocità critica stimata ${pc(1000 / p.cs.cs)} · D′ ≈ ${Math.round(p.cs.dPrime)} m</p>
  <table><tr><th>Distanza</th><th>Tempo</th><th>Ritmo</th><th>Fascia</th></tr>${rows2}</table>`;
  const plan = M.racePlan(p.seconds, d, $('#style').value);
  $('#planOut').innerHTML = `<table><tr><th>Arrivo</th><th>Parziale</th><th>Tempo</th><th>Ritmo</th></tr>${plan.map(x => `<tr><td>${d <= 3000 ? x.to + ' m' : (x.to / 1000).toLocaleString('it', { maximumFractionDigits: 2 }) + ' km'}</td><td>${fmt(x.split)}</td><td><b>${fmt(x.elapsed)}</b></td><td>${pc(x.pace)}</td></tr>`).join('')}</table>`;
  const t = tm($('#goalT').value), g = t > 0 ? M.goal(m, d, t, c) : null;
  $('#goalOut').innerHTML = g ? `<div class="card"><b>Obiettivo ${fmt(t)}</b><div class="s">${g.gap > 0 ? `Oggi ti mancano ${fmt(g.gap)} (${g.gapPct.toFixed(1)}%)` : `Sei già avanti di ${fmt(-g.gap)} (${(-g.gapPct).toFixed(1)}%)`} · ritmo necessario ${pc(g.pace)} · probabilità indicativa ${Math.round(g.chance * 100)}%</div></div>` : '';
}
$('#forecast').addEventListener('input', e => { if (e.target.id === 'corr') mdl = null; renderF(); });

/* ---------- ritmi di allenamento su ripetute variabili ---------- */
$('#trCalc').onclick = () => {
  const m = model(), out = $('#trOut'); if (!m) return msg('Inserisci prima almeno una gara o una seduta.');
  const reps = rows($('#trRows'), false);
  if (!reps.length || reps.some(r => !(r.distance >= 50 && r.distance <= 5000))) return msg('Inserisci le distanze delle ripetute (50–5000 m).');
  out.innerHTML = `<p class="s">Velocità critica stimata ${pc(1000 / m.fit.cs)} · D′ ≈ ${Math.round(m.fit.dPrime)} m${m.B.R.length ? '' : ' · stima da sole ripetute: poco affidabile'}</p>` +
    M.trainingPlans(m.fit, reps).map(z => `<div class="card"><b>${z.label}</b> <span class="chip">${z.percentCS.toFixed(0)}% CS</span><div class="s">${pc(z.pace)} · stessa velocità su tutte le ripetute</div>${z.reps.map(r => `<div class="rec"><span>${r.distance} m</span><b>${fmt(r.seconds)}</b><span class="s">rec ${r.recovery} s</span></div>`).join('')}</div>`).join('');
};

/* ---------- storico, record, progressi ---------- */
function renderH() {
  const L = recs.slice().sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
  $('#hList').innerHTML = L.length ? L.map(r => {
    let t, s;
    if (r.type === 'race') { t = `${lab(r.distance)} · ${fmt(r.seconds)}`; s = EFF[r.effort]; }
    else { const d = r.repetitions.map(x => x.distance), n = d.length; t = `${d.every(x => x === d[0]) && n > 1 ? `${n}×${d[0]} m` : d.join(' · ') + ' m'} · ${pc(M.analyseSession(r).pace)}`; s = `RPE ${r.rpe}`; }
    return `<div class="rec"><div><b>${t}</b><div class="s">${esc(r.date)} · ${s} · ${esc(shoeL(r.shoe))} · ${esc(r.surface)} · ${r.temp} °C · ${r.gain} m D+${r.notes ? `<br>${esc(r.notes)}` : ''}</div></div><button class="danger" data-del="${esc(r.id)}">Elimina</button></div>`;
  }).join('') : '<p class="hint">Ancora niente: parti da “Inserisci”.</p>';
  $$('[data-del]').forEach(b => b.onclick = () => { recs = recs.filter(x => String(x.id) !== b.dataset.del); changed(); renderH(); });
  const pb = M.personalBests(recs, $('#corr').checked);
  $('#pbList').innerHTML = pb.length ? pb.map(x => `<div class="rec"><span>${lab(x.distance)}</span><b>${fmt(x.seconds)}</b><span class="s">${esc(x.date)}</span></div>`).join('') : '<p class="hint">Nessuna gara registrata.</p>';
  const pr = M.sessionProgress(recs, $('#corr').checked);
  $('#progList').innerHTML = pr.length ? pr.map(x => { const f = x.series[0], l = x.series[x.series.length - 1]; return `<div class="rec"><div><b>${esc(x.label)}</b><div class="s">${x.series.length} sedute · ${pc(f.pace)} → ${pc(l.pace)} (RPE ${f.rpe} → ${l.rpe})</div></div><b>${x.changePct > 0 ? '+' : '−'}${Math.abs(x.changePct).toFixed(1)}%</b></div>`; }).join('') : '<p class="hint">Compaiono quando ripeti la stessa serie almeno due volte.</p>';
}

/* ---------- backup ---------- */
$('#exportB').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ schemaVersion: 2, records: recs })], { type: 'application/json' })); a.download = 'pace-lab-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e3); };
$('#imp').onchange = async e => {
  try { const f = e.target.files[0]; if (!f || f.size > 5e6) throw 0; const inc = M.migrate(JSON.parse(await f.text())), ids = new Set(recs.map(r => String(r.id))), add = inc.filter(r => !ids.has(String(r.id)));
    recs.push(...add); changed(); renderH(); msg(`Importate ${add.length} prove (${inc.length - add.length} già presenti).`); } catch (x) { msg('File non valido.'); }
  e.target.value = '';
};
let ck = 0;
$('#clearB').onclick = e => {
  if (!ck) { ck = setTimeout(() => { ck = 0; e.target.textContent = 'Cancella tutto'; }, 4000); e.target.textContent = 'Tocca ancora per confermare'; return; }
  clearTimeout(ck); ck = 0; e.target.textContent = 'Cancella tutto'; recs = []; changed(); renderH();
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

})();

