/* Macht aus ausgewählten Dateien eine Liste von Läufen. Gespeichert wird hier noch nichts. */
import { istZip, dateienImZip } from './zip.js';
import { leseFit } from './fit.js';
import { leseTabelle } from './csv.js';
import { alsIso } from './format.js';
import { bestwerteAus } from './stats.js';
import { neueId } from './db.js';

const zwei = (n) => String(n).padStart(2, '0');

function ausEinheit(e) {
  // Mit Zeitversatz aus der Uhr gilt die Ortszeit des Laufs, sonst die des Handys.
  const d = new Date(e.startUtc);
  const ort = e.versatz === null ? new Date(e.startUtc - d.getTimezoneOffset() * 60000) : new Date(e.startUtc + e.versatz * 1000);
  const iso = ort.toISOString();
  const hatSpur = e.spur.t.length > 1;
  const id = 'g' + e.startUtc;
  return {
    lauf: {
      id, quelle: 'garmin', datum: iso.slice(0, 10), zeit: iso.slice(11, 16),
      distanz: Math.round(e.distanz), dauer: Math.round(e.dauer) || null, puls: e.puls, pulsMax: e.pulsMax,
      anstieg: e.anstieg, notiz: '', schuhId: null, hatSpur, best: hatSpur ? bestwerteAus(e.spur) : null
    },
    spur: hatSpur ? { id, spur: e.spur, runden: e.runden } : null
  };
}

export function ausTabelle(text) {
  const { laeufe, fehler } = leseTabelle(text);
  return {
    fehler,
    laeufe: laeufe.map((l) => ({
      lauf: {
        id: neueId(), quelle: 'tabelle', datum: l.datum, zeit: null, distanz: l.distanz, dauer: l.dauer,
        puls: l.puls, pulsMax: null, anstieg: null, notiz: l.notiz, schuhId: null, hatSpur: false,
        best: l.best5 ? { 5000: l.best5 } : null
      },
      spur: null,
      schuhName: l.schuh
    }))
  };
}

export async function leseDateien(dateien, fortschritt = () => {}) {
  const erg = { laeufe: [], andere: 0, fehler: [] };
  let gelesen = 0;

  const fit = async (blob, name) => {
    try {
      const einheiten = leseFit(await blob.arrayBuffer());
      for (const e of einheiten || []) {
        if (e.laufen && e.distanz >= 100) erg.laeufe.push(ausEinheit(e));
        else erg.andere++;
      }
    } catch (e) {
      erg.fehler.push(`${name}: ${e instanceof RangeError ? 'Die FIT-Datei ist beschädigt.' : e.message}`);
    }
    if (++gelesen % 10 === 0) {
      fortschritt(gelesen);
      await new Promise((r) => setTimeout(r)); // Anzeige zwischendurch aktualisieren
    }
  };

  for (const datei of dateien) {
    try {
      if (await istZip(datei)) {
        let gefunden = 0;
        for await (const f of dateienImZip(datei, (n) => /\.fit$/i.test(n))) {
          gefunden++;
          await fit(f.blob, f.name);
        }
        if (!gefunden) erg.fehler.push(`${datei.name}: Im Archiv sind keine FIT-Dateien.`);
      } else if (/\.fit$/i.test(datei.name)) {
        await fit(datei, datei.name);
      } else if (/\.(csv|txt)$/i.test(datei.name)) {
        const t = ausTabelle(await datei.text());
        erg.laeufe.push(...t.laeufe);
        erg.fehler.push(...t.fehler.map((f) => `${datei.name}, ${f}`));
      } else {
        erg.fehler.push(`${datei.name}: ${/\.(gz|json)$/i.test(datei.name) ? 'Eine Sicherung oder einen Trainingsplan bitte einzeln auswählen.' : 'Dieses Format kennt die App nicht. Möglich sind ZIP, FIT und CSV.'}`);
      }
    } catch (e) {
      erg.fehler.push(`${datei.name}: ${e.message}`);
    }
  }
  return erg;
}

export const heute = () => alsIso(new Date());
