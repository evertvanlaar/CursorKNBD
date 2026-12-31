// Cookiemelding (stap 9): Google Analytics laadt pas na toestemming.
// Eén script in de <head> van elke pagina met Analytics. Zonder opgeslagen 'granted' doet gtag() niets en
// wordt gtag.js niet geladen; js/v2.js toont de melding en roept na 'Accept' window.knLoadGa() aan.
// Alleen op kalanera.gr (niet op localhost of Vercel-previews) en niet op apparaten die zijn uitgesloten:
// open één keer https://kalanera.gr/?notrack=1 (weer meetellen: ?notrack=0). De keuze staat in localStorage.
// Gebruik: node tools/build/consent-ga.mjs [--check]  (vervangt het oude snippet in alle *.html)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const GA_ID = 'G-12LDX13JG6';
export const CONSENT_KEY = 'kalanera_consent';
export const NOTRACK_KEY = 'kalanera_notrack';
export const CONSENT_COMMENT = '<!-- Google Analytics pas na toestemming (cookiemelding, js/v2.js); na het laden, zodat de hoofdfoto voorrang krijgt -->';
export const CONSENT_GA_SCRIPT = `<script>window.dataLayer=window.dataLayer||[];function gtag(){if(window.__knGa)dataLayer.push(arguments)}(function(){var h=location.hostname,q=new URLSearchParams(location.search).get('notrack'),off=false;try{if(q==='1')localStorage.setItem('${NOTRACK_KEY}','1');if(q==='0')localStorage.removeItem('${NOTRACK_KEY}');off=localStorage.getItem('${NOTRACK_KEY}')==='1'}catch(e){}window.__knNoGa=off||(h!=='kalanera.gr'&&h!=='www.kalanera.gr');if(q==='1'||q==='0')alert('Kala Nera Guide: Analytics is '+(off?'OFF':'ON')+' on this device.')})();window.knLoadGa=function(){if(window.__knGa||window.__knNoGa)return;window.__knGa=1;gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'granted'});gtag('js',new Date());gtag('config','${GA_ID}');var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${GA_ID}';document.head.appendChild(s)};try{if(localStorage.getItem('${CONSENT_KEY}')==='granted')addEventListener('load',function(){setTimeout(window.knLoadGa,0)})}catch(e){}</script>`;

// Oud: optioneel commentaar, het laad-script na 'load' en het dataLayer/config-script (één of meer regels).
const OLD = /([ \t]*)(?:<!-- Google tag \(gtag\.js\) -->\s*\n[ \t]*)?(?:<!-- Analytics pas na het laden[^\n]*-->\s*\n[ \t]*)?<script>addEventListener\('load',function\(\)\{setTimeout\(function\(\)\{var s=document\.createElement\('script'\);s\.async=true;s\.src='https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-12LDX13JG6';document\.head\.appendChild\(s\)\},0\)\}\)<\/script>\s*<script>\s*window\.dataLayer\s*=\s*window\.dataLayer\s*\|\|\s*\[\];\s*function gtag\(\)\{dataLayer\.push\(arguments\);\}\s*gtag\('js',\s*new Date\(\)\);\s*gtag\('config',\s*'G-12LDX13JG6'\);\s*<\/script>/;

// Huidig script (elke versie): één regel met window.knLoadGa=. Zo komt een wijziging hierboven op alle pagina's.
const CURRENT = /<script>window\.dataLayer=[^\n]*?window\.knLoadGa=[^\n]*?<\/script>/;

export function applyConsentGa(html) {
  if (html.includes('window.knLoadGa=')) return html.replace(CURRENT, () => CONSENT_GA_SCRIPT);
  return html.replace(OLD, (m, ind) => `${ind}${CONSENT_COMMENT}\n${ind}${CONSENT_GA_SCRIPT}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const check = process.argv.includes('--check');
  const files = [
    ...fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')),
    ...fs.readdirSync(path.join(ROOT, 'business')).filter((f) => f.endsWith('.html')).map((f) => 'business/' + f),
  ];
  let changed = 0, already = 0, none = 0;
  for (const f of files) {
    const p = path.join(ROOT, f);
    const html = fs.readFileSync(p, 'utf8');
    if (!html.includes('googletagmanager.com/gtag/js')) { none++; continue; }
    const next = applyConsentGa(html);
    if (html.includes(CONSENT_GA_SCRIPT)) { already++; continue; }
    if (next === html) { console.log('NIET HERKEND:', f); continue; }
    changed++;
    if (!check) fs.writeFileSync(p, next);
  }
  console.log(`${check ? 'zou wijzigen' : 'gewijzigd'}: ${changed}, al actueel: ${already}, zonder Analytics: ${none}`);
}
