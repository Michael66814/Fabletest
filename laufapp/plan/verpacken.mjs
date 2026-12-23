/* Prüft eine Plan-Datei und legt sie verschlüsselt neben die App: node plan/verpacken.mjs <plan.json>
   Der Klartext und der private Schlüssel gehören nicht ins Repository. */
import { readFileSync, writeFileSync } from 'node:fs';
import { lesePlan } from '../js/plan.js';
import { verschliesse } from '../js/planpost.js';

const { schluessel, ...plan } = lesePlan(readFileSync(process.argv[2], 'utf8'));
const oeffentlich = JSON.parse(readFileSync(new URL('schluessel.json', import.meta.url), 'utf8'));
writeFileSync(new URL('plan.json', import.meta.url), JSON.stringify(await verschliesse(JSON.stringify(plan), oeffentlich)) + '\n');
console.log(`„${plan.name}“ verpackt.`);
