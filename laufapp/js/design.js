/* Läuft vor dem ersten Bild, damit die App gleich im gewählten Design erscheint. Dauerhaft steht es bei den Einstellungen in der Datenbank. */
function zeigeDesign(name) {
  const seite = document.documentElement;
  seite.dataset.design = name;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(seite).getPropertyValue('--himmel').trim();
  localStorage.setItem('design', name);
}
zeigeDesign(localStorage.getItem('design') || 'morgen');
