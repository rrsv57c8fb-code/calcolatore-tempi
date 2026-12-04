# PACE LAB

Una web app statica, in italiano, per salvare gare/test e sessioni di ripetute e stimare tempi da **400 m a 10 km**. Funziona su GitHub Pages senza server: i dati restano nel browser e puoi esportarli in JSON.

## Modello: cosa fa davvero

Le previsioni usano solo gare o test, con maggiore peso per sforzi massimali e risultati recenti (emivita di 70 giorni). È una scelta prudente: una ripetuta con recupero non è una prestazione massimale continua e convertirla in una “gara equivalente” richiederebbe coefficienti non validati.

- **CS/D′**: regressione lineare `d = CS × t + D′` su prove fra 2 e 20 minuti e su almeno due distanze. CS è una velocità critica stimata; D′ è l’intercetta del modello. Non viene presentato come parametro fisiologico misurato.
- **Riegel personale**: regressione ponderata di `ln(t) = a + b ln(d)`. L’esponente è limitato a 1,00–1,20 come protezione contro dati scarsi o incoerenti.
- Se c’è una sola gara, viene mostrata una sola estrapolazione Riegel con esponente 1,06 e fascia ampia.
- Quando CS/D′ e Riegel sono disponibili, la stima centrale è la loro media semplice. La fascia combina disaccordo fra modelli, errore da backtest e un supplemento per estrapolazione.

Il **backtest** prevede ogni gara con i soli risultati precedenti. Con meno di tre casi non viene spacciato per una misura personale affidabile.

## Ripetute e recupero

Ogni riga ha distanza, tempo, recupero e tipo di recupero modificabili: puoi salvare 500/600/700 m senza forzare una struttura uniforme. L’app calcola volume, passo pesato sulla distanza e variabilità. Se esiste una CS/D′ derivata da gare, mostra anche un bilancio D′ esplorativo: usa una costante di recupero fissa e dichiarata di 300 s. Non è una misura fisiologica, né è usata per “inventare” una previsione.

## Fattori contestuali

Scarpa e superficie vengono registrate per aiutarti a confrontare i dati, ma **non** applicano bonus/penalità in secondi. Con pochi dati personali, correzioni automatiche per carbonio, meteo, pendenza o fondo darebbero una falsa precisione.

## Limiti importanti

- È un aiuto per pianificare, non una garanzia e non un parere medico.
- Test non massimali, percorsi diversi, vento, caldo, dislivello, cronometri e stato di forma possono cambiare molto il risultato.
- CS/D′ è meno adatto a prove troppo brevi o troppo lunghe; la previsione fuori dalle distanze già corse è esplicitamente marcata come estrapolazione.
- Inserisci data ISO, prova, condizioni e sforzo onestamente. Due o più distanze recenti aiutano molto più di un modello complicato.

## Test automatici

Richiede Node.js 18+.

```bash
npm test
```

I test controllano un atleta sintetico CS/D′, Riegel, validazione delle ripetute miste, backtest senza fuga di dati e media pesata per distanza.

## Pubblicazione su GitHub Pages

1. Crea un repository GitHub vuoto, ad esempio `pace-lab`.
2. Copia tutti i file di questa cartella nella radice del repository, poi fai commit e push sul branch `main`.
3. Su GitHub apri **Settings → Pages**.
4. In **Build and deployment**, scegli **Deploy from a branch**, branch `main`, cartella `/(root)`, quindi **Save**.
5. Dopo qualche minuto apri l’indirizzo Pages indicato da GitHub. Prova prima ad aggiungere un test e a esportare un backup.

Per aggiornare l’app, modifica i file, fai commit e push: Pages pubblicherà la nuova versione. I dati locali dell’utente non sono nel repository; usa Export/Import per trasferirli.
