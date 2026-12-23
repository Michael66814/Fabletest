/* Neben der App liegt der aktuelle Plan verschlüsselt (plan/plan.json). Öffnen kann ihn nur, wer den
   privaten Schlüssel hat; der steckt in der Plan-Datei, die einmal von Hand geladen wird. */
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
const alsText = (puffer) => btoa(Array.from(new Uint8Array(puffer), (b) => String.fromCharCode(b)).join(''));
const alsBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function verschliesse(text, oeffentlich) {
  const rsa = await crypto.subtle.importKey('jwk', oeffentlich, RSA, false, ['wrapKey']);
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: alsText(iv), schluessel: alsText(await crypto.subtle.wrapKey('raw', aes, rsa, RSA)), daten: alsText(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(text))) };
}

export async function oeffne({ iv, schluessel, daten }, privat) {
  const rsa = await crypto.subtle.importKey('jwk', privat, RSA, false, ['unwrapKey']);
  const aes = await crypto.subtle.unwrapKey('raw', alsBytes(schluessel), rsa, RSA, { name: 'AES-GCM' }, false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: alsBytes(iv) }, aes, alsBytes(daten)));
}
