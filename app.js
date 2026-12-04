
(() => {
  'use strict';

  const M = window.PaceModel;
  const KEY = 'pace-lab-data';
  const LEGACY = 'pace-lab-2-data';

  const $ = id => document.getElementById(id);
  const form = $('recordForm');

  let kind = 'race';
  let records = load();

  // CARICAMENTO DATI
  function load() {
    try {
      const modern = JSON.parse(localStorage.getItem(KEY) || 'null');

      if (modern && Array.isArray(modern.records)) {
        return M.migrate(modern);
      }

      const legacy = JSON.parse(localStorage.getItem(LEGACY) || 'null');

      return M.migrate(legacy);

    } catch (error) {
      console.error(error);
      return [];
    }
  }

  // SALVATAGGIO DATI
  function save() {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          schemaVersion: 1,
          records
        })
      );

      return true;

    } catch (error) {
      console.error(error);
      message('Errore nel salvataggio. Esporta un backup.');
      return false;
    }
  }

  // MESSAGGI
  function message(text) {
    $('message').textContent = text;
  }

  // CONVERSIONE TEMPI
  function parseTime(value) {
    const xs = String(value).trim().split(':').map(Number);

    if (
      !xs.length ||
      xs.length > 3 ||
      xs.some(x => !Number.isInteger(x) || x < 0)
    ) {
      return NaN;
    }

    if (xs.length === 1) return xs[0];

    if (xs.length === 2) {
      if (xs[1] >= 60) return NaN;
      return xs[0] * 60 + xs[1];
    }

    if (xs[1] >= 60 || xs[2] >= 60) return NaN;

    return xs[0] * 3600 + xs[1] * 60 + xs[2];
  }

  // FORMATTAZIONE TEMPI
  function fmt(seconds) {
    if (!Number.isFinite(seconds)) return '--';

    seconds = Math.round(seconds);

    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;

    return h
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  }

  function today() {
    const d = new Date();
    const offset = d.getTimezoneOffset() * 60000;

    return new Date(d.getTime() - offset)
      .toISOString()
      .slice(0, 10);
  }

  function newId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  // GESTIONE RIPETUTE
  function addRep(row = {
    distance: 400,
    time: '1:20',
    recovery: 90,
    recoveryType: 'rest'
  }) {
    const el = document.createElement('div');

    el.className = 'rep';

    el.innerHTML = `
      <input aria-label="Distanza metri"
        type="number" min="50" max="5000"
        value="${row.distance}">

      <input aria-label="Tempo"
        type="text"
        value="${row.time}"
        placeholder="1:20">

      <input aria-label="Recupero secondi"
        type="number" min="0"
        value="${row.recovery}">

      <select aria-label="Tipo recupero">
        <option value="rest">Fermo</option>
        <option value="jog">Corsa lenta</option>
      </select>

      <button type="button"
        aria-label="Rimuovi ripetuta"
        class="danger">×</button>
    `;

    el.querySelector('select').value = row.recoveryType;

    el.querySelector('button').onclick = () => {
      if ($('reps').children.length > 1) {
        el.remove();
      } else {
        message('Servono almeno una ripetuta.');
      }
    };

    $('reps').append(el);
  }

  function setKind(next) {
    kind = next;

    document.querySelectorAll('[data-kind]').forEach(x => {
      x.classList.toggle('selected', x.dataset.kind === next);
    });

    $('raceFields').hidden = next !== 'race';
    $('sessionFields').hidden = next !== 'session';

    $('raceFields').querySelectorAll('input, select').forEach(x => {
      x.disabled = next !== 'race';
    });

    $('sessionFields').querySelectorAll('input, select').forEach(x => {
      x.disabled = next !== 'session';
    });
  }

  // INIZIALIZZAZIONE
  document.querySelectorAll('[data-kind]').forEach(x => {
    x.onclick = () => setKind(x.dataset.kind);
  });

  $('addRep').onclick = () => addRep();

  $('duplicateRep').onclick = () => {
    const last = $('reps').lastElementChild;

    if (!last) return addRep();

    const i = last.querySelectorAll('input');
    const s = last.querySelector('select');

    addRep({
      distance: i[0].value,
      time: i[1].value,
      recovery: i[2].value,
      recoveryType: s.value
    });
  };

  addRep();

  form.elements.date.value = today();

  // SALVATAGGIO RECORD
  form.onsubmit = e => {
    e.preventDefault();
    message('');

    const fd = new FormData(form);

    let raw;

    if (kind === 'race') {

      raw = {
        id: newId(),
        type: 'race',
        date: fd.get('date'),
        distance: fd.get('distance'),
        seconds: parseTime(fd.get('time')),
        effort: fd.get('effort'),
        shoe: fd.get('shoe'),
        surface: fd.get('surface'),
        notes: fd.get('notes')
      };

    } else {

      const repetitions = [...document.querySelectorAll('.rep')].map(el => {
        const x = el.querySelectorAll('input');

        return {
          distance: x[0].value,
          seconds: parseTime(x[1].value),
          recovery: x[2].value,
          recoveryType: el.querySelector('select').value
        };
      });

      raw = {
        id: newId(),
        type: 'session',
        date: fd.get('date'),
        rpe: fd.get('rpe'),
        repetitions,
        shoe: fd.get('shoe'),
        surface: fd.get('surface'),
        notes: fd.get('notes')
      };
    }

    const record = M.sanitizeRecord(raw);

    if (!record) {
      message('Controlla data, distanze, tempi e recuperi: un valore non è valido.');
      return;
    }

    records.push(record);

    if (!save()) {
      records.pop();
      return;
    }

    form.reset();

    form.elements.date.value = today();

    $('reps').replaceChildren();

    addRep();

    message('Salvato correttamente sul dispositivo.');

    renderHistory();
  };

  // NAVIGAZIONE
  document.querySelectorAll('nav button').forEach(button => {

    button.onclick = () => {

      document.querySelectorAll('.tab').forEach(x => {
        x.hidden = x.id !== button.dataset.tab;
      });

      document.querySelectorAll('nav button').forEach(x => {
        x.classList.toggle('active', x === button);
      });

      if (button.dataset.tab === 'history') {
        renderHistory();
      }
    };
  });

  // DISTANZE OBIETTIVO
  M.TARGETS.forEach(d => {
    const o = document.createElement('option');

    o.value = d;
    o.textContent = d >= 1000 ? `${d / 1000} km` : `${d} m`;

    $('target').append(o);
  });

  // PREVISIONI
  $('forecastButton').onclick = () => {

    const p = M.predict(records, Number($('target').value));

    if (!p) {
      $('forecastResult').innerHTML = `
        <p class="hint">
          Inserisci almeno una gara o un test valido.
          Con due o più distanze il modello può stimare molto meglio.
        </p>
      `;
      return;
    }

    const b = p.backtest;

    const models = p.candidates
      .map(x => `${x.name}: ${fmt(x.seconds)}`)
      .join(' · ');

    $('forecastResult').innerHTML = `
      <div class="result">

        <div class="hint">STIMA CENTRALE</div>

        <div class="time">${fmt(p.seconds)}</div>

        <div>
          Fascia orientativa:
          ${fmt(p.low)} – ${fmt(p.high)}
        </div>

      </div>

      <div class="metrics">

        <div class="metric">
          <span>Modelli</span>
          <strong>${models}</strong>
        </div>

        <div class="metric">
          <span>Gare/test usati</span>
          <strong>${p.races}</strong>
        </div>

        ${p.cs ? `
          <div class="metric">
            <span>CS stimata</span>
            <strong>${p.cs.cs.toFixed(2)} m/s</strong>
          </div>
        ` : ''}

        <div class="metric">
          <span>Backtest personale</span>
          <strong>
            ${b.n >= 1
              ? `Errore medio ${b.maePercent.toFixed(1)}% (${b.n} casi)`
              : 'Dati insufficienti'}
          </strong>
        </div>

      </div>

      <p class="hint">
        ${p.extrapolated
          ? 'La distanza è fuori dall’intervallo delle prove: la fascia è allargata. '
          : ''}
        Non sono applicati bonus automatici per scarpe, caldo o fondo:
        non sarebbero affidabili senza dati personali confrontabili.
      </p>
    `;
  };

  // STORICO
  function renderHistory() {

    const list = $('historyList');

    if (!records.length) {
      list.innerHTML = '<p class="hint">Ancora nessun dato salvato.</p>';
      return;
    }

    const sorted = records.slice().sort((a, b) => {
      return b.date.localeCompare(a.date);
    });

    list.replaceChildren(...sorted.map(r => {

      const el = document.createElement('div');

      el.className = 'record';

      const title = r.type === 'race'
        ? `${r.distance} m · ${fmt(r.seconds)}`
        : `${r.repetitions.map(x => x.distance).join(' / ')} m`;

      let detail = r.type === 'race'
        ? `${r.date} · Sforzo: ${r.effort}`
        : `${r.date} · ${r.repetitions.length} ripetute · RPE ${r.rpe}`;

      if (r.type === 'session') {

        const fit = M.fitCriticalSpeed(M.usableRaces(records));
        const a = M.analyseSession(r, fit);

        detail += ` · Passo lavoro ${fmt(a.pace)}/km`;
      }

      const info = document.createElement('div');

      info.innerHTML = `
        <strong>${title}</strong>
        <br>
        <small>${detail}</small>
        ${r.notes ? `<br><small>${r.notes}</small>` : ''}
      `;

      const del = document.createElement('button');

      del.className = 'danger';
      del.textContent = 'Elimina';

      del.onclick = () => {

        const previous = records;

        records = records.filter(x => x.id !== r.id);

        if (!save()) {
          records = previous;
          return;
        }

        renderHistory();
        message('Record eliminato.');
      };

      el.append(info, del);

      return el;
    }));
  }

  // ESPORTAZIONE BACKUP
  $('exportButton').onclick = () => {

    const blob = new Blob(
      [JSON.stringify({
        schemaVersion: 1,
        records
      }, null, 2)],
      { type: 'application/json' }
    );

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = `pace-lab-backup-${today()}.json`;

    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // IMPORTAZIONE BACKUP
  $('importInput').onchange = async e => {

    const f = e.target.files[0];

    if (!f) return;

    try {

      const incoming = M.migrate(JSON.parse(await f.text()));

      if (!incoming.length) {
        throw new Error('Backup vuoto o non valido');
      }

      const previous = records;

      records = incoming;

      if (!save()) {
        records = previous;
        return;
      }

      renderHistory();

      message(`${incoming.length} record importati correttamente.`);

    } catch (error) {

      console.error(error);

      message('Backup non valido: nessun dato è stato modificato.');

    }

    e.target.value = '';
  };

  // CANCELLAZIONE DATI
  $('clearButton').onclick = () => {

    if (confirm('Cancellare tutti i dati locali? Esporta prima un backup se vuoi conservarli.')) {

      const previous = records;

      records = [];

      if (!save()) {
        records = previous;
        return;
      }

      renderHistory();

      message('Dati locali cancellati.');
    }
  };

  // INIZIALIZZAZIONE FINALE
  setKind('race');

})();

