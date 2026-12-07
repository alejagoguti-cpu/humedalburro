/* Versión que se abre con doble clic (file://), sin servidor ni terminal — igual que en Sistemas Urbanos.
   Genera dos HTML con todo lo local incrustado (fotos, datos del territorio):
     · Red-de-Especies.html  → la red (index.html)
     · Video-Especies.html   → el video automático (video.html) con la red dentro (iframe srcdoc: mismo origen, el cursor puede presionar los botones)
   Uso: node tools/build_offline.js "<carpeta de salida>"
   Requiere internet solo para lo que viene de la red: three.js, gsap, fuentes e íconos. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = process.argv[2] || path.join(ROOT, 'offline');
const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const existe = (f) => { try { return fs.statSync(path.join(ROOT, f)).isFile(); } catch (e) { return false; } };
const seguro = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', gif: 'image/gif' };
const dataUri = (f) => `data:${MIME[path.extname(f).slice(1).toLowerCase()]};base64,` + fs.readFileSync(path.join(ROOT, f)).toString('base64');
const clave = (u) => { let k = String(u).split('?')[0].split('#')[0].replace(/^\.?\//, ''); try { k = decodeURIComponent(k); } catch (e) {} return k; };

let red = rd('index.html');

// 1. imágenes: todas las miniaturas + las imágenes sueltas de assets/ que nombra la red
const imgs = {};
(function recorrer(dir) {
  for (const n of fs.readdirSync(path.join(ROOT, dir))) {
    const f = dir + '/' + n, st = fs.statSync(path.join(ROOT, f));
    if (st.isDirectory()) recorrer(f); else if (MIME[path.extname(n).slice(1).toLowerCase()]) imgs[f] = dataUri(f);
  }
})('assets/thumbs');
for (const m of red.matchAll(/["'`(]\.?\/?(assets\/[^"'`)\s]+?\.(?:png|jpe?g|webp|svg|gif))["'`)]/gi)) {
  const k = clave(m[1]);
  if (!k.startsWith('assets/fotos/') && !imgs[k] && existe(k)) imgs[k] = dataUri(k);
}

// 2. datos que la red pide con fetch (territorio de MATERIALIZAR)
const datos = {};
for (const f of ['assets/kennedy_water_bodies.json', 'assets/kennedy_net.json', 'assets/lite/buildings.json', 'assets/lite/buildings_m.json', 'assets/lite/trees.json'])
  if (existe(f)) datos[f] = JSON.parse(rd(f));

// 3. shim: fetch e imágenes salen de memoria; las fotos grandes usan su miniatura
const shim = `<script>
window.__HB_IMG__ = ${JSON.stringify(imgs)};
window.__HB_DATOS__ = ${seguro(JSON.stringify(datos))};
(() => {
  const clave = ${clave.toString()};
  const img = (u) => {
    const k = clave(u);
    if (window.__HB_IMG__[k]) return window.__HB_IMG__[k];
    const f = k.match(/^assets\\/(fotos\\/.+)\\.[a-z0-9]+$/i);
    if (f && window.__HB_IMG__['assets/thumbs/' + f[1] + '.webp']) return window.__HB_IMG__['assets/thumbs/' + f[1] + '.webp'];
    return null;
  };
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, enumerable: true, get() { return d.get.call(this); },
    set(v) { const r = typeof v === 'string' && !/^(data:|blob:|https?:)/.test(v) ? img(v) : null; d.set.call(this, r || v); } });
  const nativo = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = (u, o) => {
    const k = clave(u);
    if (k in window.__HB_DATOS__) { const v = window.__HB_DATOS__[k]; return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(v), text: () => Promise.resolve(JSON.stringify(v)) }); }
    return nativo(u, o);
  };
  // <img src> escritos en el HTML (el analizador no pasa por el setter)
  document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('img[src]').forEach(e => { const r = img(e.getAttribute('src')); if (r) e.src = r; }));
})();
</script>`;
// <img src="./assets/..."> escritos en el HTML → data URI desde ya
red = red.replace(/(<img\b[^>]*?\ssrc=")(\.?\/?assets\/[^"]+)"/gi, (m, a, u) => { const k = clave(u); return imgs[k] ? a + imgs[k] + '"' : m; });
red = red.replace(/<head>/i, () => '<head>\n' + shim);   // función: el HTML trae $ que replace interpretaría

// 4. el video con la red dentro (srcdoc hereda el origen del padre, también en file://)
let video = rd('video.html');
if (!video.includes('<iframe id="app" src="index.html"')) throw new Error('video.html cambió: no encuentro el iframe de index.html');
video = video.replace('<iframe id="app" src="index.html"', '<iframe id="app"');
video = video.replace(/<\/body>/i, () => `<script>
document.getElementById('app').srcdoc = ${seguro(JSON.stringify(red))};
</script>
</body>`);

fs.mkdirSync(OUT, { recursive: true });
for (const [n, h] of [['Red-de-Especies.html', red], ['Video-Especies.html', video]]) {
  fs.writeFileSync(path.join(OUT, n), h);
  console.log(n, (Buffer.byteLength(h) / 1e6).toFixed(1) + ' MB');
}
console.log('imágenes', Object.keys(imgs).length, '· datos', Object.keys(datos).length);
