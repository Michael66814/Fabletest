/* Kleine Helfer für die Oberfläche. Texte landen immer als Text im Dokument, nie als HTML. */

function bauen(knoten, attr, kinder) {
  for (const [k, v] of Object.entries(attr || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) knoten.addEventListener(k.slice(2), v);
    else if (k === 'stil') for (const [n, w] of Object.entries(v)) knoten.style.setProperty(n, w);
    else if (k === 'wert') knoten.value = v;
    else knoten.setAttribute(k, v === true ? '' : v);
  }
  for (const kind of kinder.flat(Infinity)) {
    if (kind !== null && kind !== undefined && kind !== false) knoten.append(kind);
  }
  return knoten;
}

export const el = (name, attr, ...kinder) => bauen(document.createElement(name), attr, kinder);
export const svg = (name, attr, ...kinder) => bauen(document.createElementNS('http://www.w3.org/2000/svg', name), attr, kinder);

let uhr = 0;
export function meldung(text) {
  const m = document.getElementById('meldung');
  m.textContent = text;
  m.classList.add('sichtbar');
  clearTimeout(uhr);
  uhr = setTimeout(() => m.classList.remove('sichtbar'), 4500);
}

/* Rückfrage; liefert true, wenn bestätigt wurde. */
export function frage(text, ja, nein = 'Abbrechen') {
  return new Promise((fertig) => {
    const d = el('dialog', { onclose: () => { fertig(d.returnValue === 'ja'); d.remove(); } },
      el('form', { method: 'dialog' },
        el('p', null, text),
        el('div', { class: 'knoepfe' },
          el('button', { class: 'knopf leise', value: 'nein' }, nein),
          el('button', { class: 'knopf warnung', value: 'ja' }, ja))));
    document.body.append(d);
    d.showModal();
  });
}
