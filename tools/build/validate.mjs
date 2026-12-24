/**
 * Controle per bedrijf (Status "Active" of "Preview") vóór er pagina's gebouwd worden.
 *
 *   fout          de pagina klopt niet (geen naam, onbekende categorie, foto ontbreekt in pix/ …)
 *   waarschuwing  de pagina werkt, maar is niet af (geen tekst, foto nog niet bewerkt …)
 *
 * Foto "bewerkt" = verkleind, kaartvarianten pix/w480 + pix/w960 aanwezig en een focuspunt in
 * data/photo-focus.json dat bij deze versie van de foto hoort (sha). Dat doet tools/images/photos.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const CATEGORIES = ['Camp', 'Drink', 'Eat', 'Other', 'Rent', 'Shop', 'Sleep', 'Travel'];
const MAX_PHOTO_BYTES = 700 * 1024; // na photos.mjs zit een foto ruim hieronder

const str = (v) => String(v ?? '').trim();

/** Bestandsnaam uit PhotoURL, of '' als het geen /pix/-adres is. */
export function photoFile(url) {
  const m = str(url).match(/\/pix\/([^/?#]+)$/i);
  return m ? decodeURIComponent(m[1]) : '';
}

export const photoSha = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
export const variantName = (file) => file.replace(/\.(jpe?g|png)$/i, '.webp');
/** WebP-maten per foto: 480/960 voor kaartjes en bedrijfspagina, 1600 voor de bedrijfspagina op scherpe telefoons. */
export const VARIANT_WIDTHS = [480, 960, 1600];
/** Zelfde maten als AVIF (±30 % kleiner dan WebP bij gelijke scherpte); browsers zonder AVIF nemen de WebP. */
export const avifName = (file) => file.replace(/\.(jpe?g|png)$/i, '.avif');

/** Wat er nog aan een foto moet gebeuren; [] = klaar. */
export function photoTodo(root, file, focusPhotos) {
  const abs = path.join(root, 'pix', file);
  if (!fs.existsSync(abs)) return ['ontbreekt'];
  const todo = [];
  const entry = focusPhotos[file];
  if (!entry || entry.sha !== photoSha(abs) || !entry.detail || !entry.magazine) todo.push('focuspunt');
  for (const w of VARIANT_WIDTHS) if (!fs.existsSync(path.join(root, 'pix', `w${w}`, variantName(file)))) todo.push(`w${w}`);
  for (const w of VARIANT_WIDTHS) if (!fs.existsSync(path.join(root, 'pix', `w${w}`, avifName(file)))) todo.push(`w${w} avif`);
  if (fs.statSync(abs).size > MAX_PHOTO_BYTES) todo.push('verkleinen');
  return todo;
}

/**
 * @returns {{ errors: string[], warnings: string[], byName: Map<string, {errors: string[], warnings: string[]}> }}
 */
export function validateRows(rows, { root, origin, focusPhotos }) {
  const errors = [];
  const warnings = [];
  const byName = new Map();
  const host = new URL(origin).host.replace(/^www\./, '');

  for (const r of rows) {
    const name = str(r.Name) || `(rij ${r.row_number ?? '?'} zonder naam)`;
    const e = [];
    const w = [];

    if (!str(r.Name)) e.push('Name is leeg');
    const cat = str(r.Category);
    if (!cat) e.push('Category is leeg');
    else if (!CATEGORIES.includes(cat)) e.push(`Category "${cat}" bestaat niet (kies uit ${CATEGORIES.join(', ')})`);

    const url = str(r.PhotoURL);
    const file = photoFile(url);
    if (!url) e.push('PhotoURL is leeg');
    else if (!file) e.push(`PhotoURL is geen /pix/-adres: ${url}`);
    else {
      let ok = false;
      try { ok = new URL(url).host.replace(/^www\./, '') === host; } catch { /* ongeldige URL */ }
      if (!ok) e.push(`PhotoURL wijst niet naar ${host}: ${url}`);
      const todo = photoTodo(root, file, focusPhotos);
      if (!/\.(jpe?g|png)$/i.test(file)) w.push(`foto pix/${file} is geen .jpg of .png (de kaartjes krijgen dan geen kleine variant)`);
      if (todo.includes('ontbreekt')) e.push(`foto pix/${file} staat niet in de repo (hoofdletters tellen mee)`);
      else if (todo.length) w.push(`foto pix/${file} nog niet bewerkt (${todo.join(', ')}): draai tools/images/photos.mjs`);
    }

    if (!str(r.Location)) w.push('Location is leeg');
    if (!str(r.Summary_en_imp)) w.push('Summary_en_imp (Engelse tekst) is leeg');
    if (!str(r.Summary_el_imp)) w.push('Summary_el_imp (Griekse tekst) is leeg');
    if (!str(r.Phone) && !str(r.Website) && !str(r.Email)) w.push('geen Phone, Website of Email');
    const site = str(r.Website);
    // Zonder http(s):// is goed (de pagina zet er https:// voor); "Instagram" zonder domein niet.
    if (site && site !== '-' && !/^(https?:\/\/)?[^\s/.]+(\.[^\s/.]+)+(\/\S*)?$/i.test(site)) w.push(`Website is geen geldig adres: ${site}`);
    const maps = str(r.GoogleMapsLink);
    if (maps && !/^https:\/\//i.test(maps)) w.push(`GoogleMapsLink is geen https-adres: ${maps}`);

    byName.set(name, { errors: e, warnings: w });
    e.forEach((m) => errors.push(`${name}: ${m}`));
    w.forEach((m) => warnings.push(`${name}: ${m}`));
  }
  return { errors, warnings, byName };
}
