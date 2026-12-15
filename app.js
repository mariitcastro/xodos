'use strict';
/* =====================================================================
   Xodó'S — um cantinho só para amigos convidados.
   - Contas no Supabase; entrada só com convite + aprovação da administração.
   - Conversas privadas cifradas de ponta a ponta no aparelho (ECDH P-256 + AES-GCM).
     O servidor guarda só texto embaralhado; ninguém (nem a administração) consegue ler.
   - Mensagem apagada é apagada de verdade (linha e arquivo).
   - Salas de voz/tela ponto a ponto (WebRTC), conferidas pelo canal autenticado.
   ===================================================================== */
const SUPABASE_URL = 'https://qhubriemetupphawjyfu.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFodWJyaWVtZXR1cHBoYXdqeWZ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2MzYyMDksImV4cCI6MjExMTIxMjIwOX0.9NpG3SbIC9qviNpT9xl5Nnd_yqMHSJAPBosipgS5Hmg';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
});

const st = {
  uid: null, email: '', me: null, priv: null,
  profiles: new Map(), channels: [], threads: [], giphyKey: '', servers: [], smembers: new Map(), server: null, lastView: {}, roles: [], mroles: [], mentions: new Map(),
  view: null, mode: 'server', msgs: new Map(), plain: new Map(), unread: new Set(), dmCount: new Map(), friends: [],
  presence: {}, online: new Set(), lobby: null, adminUnlocked: false, db: null
};
const V = { cam: null, cams: new Map(), camVideos: new Map(), camFacing: 'user', pttDown: false, chatOpen: false, chatUnread: 0, lastWatch: '', screenNoAudio: new Set(), screenAudio: new Map(), screenVideos: new Map(), miniClosed: false, room: null, peer: null, peerId: null, mic: null, screen: null, muted: false, deaf: false,
  calls: new Map(), screens: new Map(), checks: {}, speaking: {}, audios: new Map() };
const $ = sel => document.querySelector(sel);
const KAKA = { id: 'kaka', bot: true, approved: true, role: 'bot', username: 'kaka', display_name: 'Kaká',
  status: 'Recadinhos com carinho 🌸', bio: "Sou a assistente do Xodó'S. Eu só entrego recados, não leio nem guardo nada de ninguém." };
const profileOf = uid => uid === 'kaka' ? KAKA : st.profiles.get(uid);
const params = new URLSearchParams(location.search);
// endereço base do site (funciona na raiz ou numa pasta, como seunome.github.io/xodos/)
const BASE = location.origin + location.pathname.replace(/[^/]*$/, '');
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (document.getElementById('rail')) renderRail(); });
window.addEventListener('appinstalled', () => { installEvt = null; if (document.getElementById('rail')) renderRail(); toast("Xodó'S instalado! Procure o coraçãozinho no seu computador 💖"); });
async function installApp() {
  if (!installEvt) return openSettings('conta');
  installEvt.prompt();
  const { outcome } = await installEvt.userChoice.catch(() => ({}));
  if (outcome === 'accepted') installEvt = null;
  renderRail();
}

/* ---------------- utilidades ---------------- */
// ignora null/false ao montar listas de elementos (evita aparecer "null" na tela)
for (const fn of ['replaceChildren', 'append', 'prepend']) {
  const orig = Element.prototype[fn];
  Element.prototype[fn] = function (...k) { return orig.apply(this, k.filter(x => x != null && x !== false)); };
}
const NS = 'http://www.w3.org/2000/svg';
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (typeof v === 'boolean') e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
function icon(id) { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'i'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#' + id); s.append(u); return s; }
const COLORS = ['#FF3E96', '#EE6AA7', '#FF83FA', '#ffb3d1', '#d78bff', '#ff9ec4'];
function colorFor(id) { let h = 0; for (const c of String(id || '?')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; }
function nameColor(id) { let h = 0; for (const c of String(id || '?')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `var(--u${h % COLORS.length})`; }
function nameOf(uid) { const p = st.profiles.get(uid); return p ? p.display_name : 'Alguém'; }
function fmtTime(ts) {
  const d = new Date(ts), now = new Date();
  const t = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return 'Hoje às ' + t;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Ontem às ' + t;
  return d.toLocaleDateString('pt-BR') + ' ' + t;
}
let toastTimer;
function toast(msg, ms = 3800) {
  let t = $('.toast'); if (!t) { t = el('div', { class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, ms);
}
function linkify(text) {
  const out = []; let last = 0; const re = /https?:\/\/[^\s<>"']+/g; let m;
  while ((m = re.exec(text))) { out.push(text.slice(last, m.index)); out.push(el('a', { href: m[0], target: '_blank', rel: 'noopener noreferrer' }, m[0])); last = m.index + m[0].length; }
  out.push(text.slice(last)); return out;
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); toast('Copiado!'); } catch { toast('Não deu para copiar. Selecione e copie à mão.'); } }
function uuid() { return crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)); }
const IMG_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
function checkImage(file, maxMb) {
  if (!IMG_TYPES.includes(file.type)) { toast('Só dá para enviar PNG, JPG, GIF ou WEBP.'); return false; }
  if (file.size > maxMb * 1048576) { toast(`A imagem passa de ${maxMb} MB.`); return false; }
  return true;
}
function extOf(file) { return { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[file.type] || 'bin'; }

/* sons curtinhos */
let actx;
// navegadores como o Brave bloqueiam som automático: qualquer toque/tecla libera tudo que estava parado
function unblockMedia() {
  if (actx && actx.state !== 'running') actx.resume().catch(() => {});
  document.querySelectorAll('audio, video').forEach(m => { if (m.srcObject && m.paused) m.play().catch(() => {}); });
}
['pointerdown', 'keydown', 'touchend'].forEach(ev => document.addEventListener(ev, unblockMedia, { capture: true, passive: true }));
function ac() { if (!actx) { const C = window.AudioContext || window.webkitAudioContext; try { actx = new C({ sampleRate: 48000 }); } catch { try { actx = new C(); } catch { return null; } } } if (actx.state === 'suspended') actx.resume(); return actx; }
// sons de notificação (dá pra ligar/desligar em Configurações → Voz e áudio)
const SOUND_DEF = { dm: true, mention: true, all: false };
const soundCfg = () => { try { return { ...SOUND_DEF, ...(JSON.parse(localStorage.getItem('xodos-sounds') || '{}') || {}) }; } catch { return { ...SOUND_DEF }; } };
function msgPing(kind) {
  const c = soundCfg(); if (!c[kind] || V.deaf) return;
  const a = ac(); if (!a) return;
  if (a.state !== 'running') a.resume().catch(() => {});
  const t0 = a.currentTime + .01, out = a.createGain(); out.gain.value = kind === 'mention' ? .32 : .26; out.connect(a.destination);
  // "blup" suave em duas notas, parecido com o do Discord
  (kind === 'mention' ? [[784, 1046], [1046, 1318]] : [[660, 880], [990, 1180]]).forEach(([f1, f2], i) => {
    const o = a.createOscillator(), g = a.createGain(), t = t0 + i * .085; o.type = 'sine';
    o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + .06);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + .22);
    o.connect(g).connect(out); o.start(t); o.stop(t + .25);
  });
}
function chime(freqs) {
  const a = ac(); if (!a || V.deaf) return;
  freqs.forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * .09; o.frequency.value = f;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.07, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .25); o.connect(g).connect(a.destination); o.start(t); o.stop(t + .3); });
}

/* links de arquivos (privados, com validade) */
const urlCache = new Map();
// links das fotos ficam guardados no aparelho por ~50 min: ao abrir o app de novo, as fotos aparecem na hora (e vêm do cache do navegador)
const URL_STORE = 'xodos-urls';
(() => { try { const o = JSON.parse(localStorage.getItem(URL_STORE) || '{}'), now = Date.now(); for (const [k, v] of Object.entries(o)) if (v && v.exp > now + 60e3) urlCache.set(k, { p: Promise.resolve(v.u), exp: v.exp }); } catch {} })();
let urlSaveT = 0;
function rememberUrl(k, u, exp) {
  urlCache.set(k, { p: Promise.resolve(u), exp });
  clearTimeout(urlSaveT); urlSaveT = setTimeout(() => { try { const o = {}, now = Date.now(); for (const [kk, v] of urlCache) if (v.u && v.exp > now) o[kk] = { u: v.u, exp: v.exp }; localStorage.setItem(URL_STORE, JSON.stringify(o)); } catch {} }, 800);
  urlCache.get(k).u = u;
}
// pede os links de todas as fotos de uma vez só (em vez de uma por uma)
async function prefetchAvatars() {
  const now = Date.now(), need = [];
  for (const p of st.profiles.values()) for (const path of [p.avatar_path]) if (path && !(urlCache.get('profiles/' + path) && urlCache.get('profiles/' + path).exp > now)) need.push(path);
  for (let i = 0; i < need.length; i += 100) {
    try {
      const { data } = await sb.storage.from('profiles').createSignedUrls(need.slice(i, i + 100), 3600);
      (data || []).forEach(r => { if (r && r.signedUrl && r.path) rememberUrl('profiles/' + r.path, r.signedUrl, Date.now() + 50 * 60e3); });
    } catch {}
  }
}
function signedUrl(bucket, path) {
  const k = bucket + '/' + path, c = urlCache.get(k);
  if (c && c.exp > Date.now()) return c.p;
  const exp = Date.now() + 50 * 60e3;
  const p = sb.storage.from(bucket).createSignedUrl(path, 3600).then(r => { const u = r.data ? r.data.signedUrl : null; if (u && bucket === 'profiles') rememberUrl(k, u, exp); return u; }).catch(() => null);
  urlCache.set(k, { p, exp }); return p;
}

/* ---------------- personalização do perfil (como no Discord) ---------------- */
const FONTS = {
  padrao: { label: 'Padrão', fam: null },
  fofa: { label: 'Fofinha', g: 'Fredoka:wght@600', fam: '"Fredoka", sans-serif' },
  script: { label: 'Cursiva', g: 'Pacifico', fam: '"Pacifico", cursive', size: .95 },
  danca: { label: 'Dancing', g: 'Dancing+Script:wght@700', fam: '"Dancing Script", cursive', size: 1.2 },
  elegante: { label: 'Elegante', g: 'Playfair+Display:ital,wght@1,700', fam: '"Playfair Display", serif', italic: true },
  mao: { label: 'À mão', g: 'Caveat:wght@700', fam: '"Caveat", cursive', size: 1.3 },
  redonda: { label: 'Arredondada', g: 'Comfortaa:wght@700', fam: '"Comfortaa", sans-serif' },
  retro: { label: 'Retrô', g: 'Lobster', fam: '"Lobster", cursive', size: 1.05 },
  pixel: { label: 'Pixel', g: 'Press+Start+2P', fam: '"Press Start 2P", monospace', size: .74 },
  forte: { label: 'Forte', g: 'Bungee', fam: '"Bungee", sans-serif', size: .9 }
};
const DECOS = { '': { label: 'Nenhuma', e: '' }, laco: { label: 'Laço', e: '🎀' }, coracoes: { label: 'Corações', e: '💗' }, brilhos: { label: 'Brilhos', e: '✨' }, coroa: { label: 'Coroa', e: '👑' }, flores: { label: 'Flores', e: '🌸' }, estrela: { label: 'Estrela', e: '⭐' },
  borboleta: { label: 'Borboleta', e: '🦋' }, tulipa: { label: 'Tulipa', e: '🌷' }, sol: { label: 'Sol', e: '☀️' }, hibisco: { label: 'Hibisco', e: '🌺' },
  folha: { label: 'Folhinha', e: '🍂' }, abobora: { label: 'Abóbora', e: '🎃' }, floco: { label: 'Floco de neve', e: '❄️' }, boneco: { label: 'Boneco de neve', e: '⛄' },
  abelha: { label: 'Abelhinha', e: '🐝' }, mirtilo: { label: 'Mirtilo', e: '🫐' }, lavanda: { label: 'Lavanda', e: '🪻' },
  dino: { label: 'Pescoçudo', img: 'bronto' }, rex: { label: 'Rex', img: 'rex' }, stego: { label: 'Estego', img: 'stego' }, trice: { label: 'Tricerátops', img: 'trice' },
  piu: { label: 'Dino piu-piu', img: 'piu' }, ptero: { label: 'Pterossauro', img: 'ptero' }, mamae: { label: 'Mamãe e ovinhos', img: 'mamae' },
  kespada: { label: 'Emblema espada', img: 'kespada' }, kcoracao: { label: 'Emblema coração', img: 'kcoracao' }, kflecha: { label: 'Emblema flecha', img: 'kflecha' }, kcristal: { label: 'Emblema cristal', img: 'kcristal' },
  ozeus: { label: 'Zeus', img: 'ozeus', g: 'olimpo' }, ohera: { label: 'Hera', img: 'ohera', g: 'olimpo' }, oposeidon: { label: 'Poseidon', img: 'oposeidon', g: 'olimpo' }, odemeter: { label: 'Deméter', img: 'odemeter', g: 'olimpo' }, oatena: { label: 'Atena', img: 'oatena', g: 'olimpo' }, oapolo: { label: 'Apolo', img: 'oapolo', g: 'olimpo' }, oartemis: { label: 'Ártemis', img: 'oartemis', g: 'olimpo' }, oares: { label: 'Ares', img: 'oares', g: 'olimpo' }, oafrodite: { label: 'Afrodite', img: 'oafrodite', g: 'olimpo' }, ohefesto: { label: 'Hefesto', img: 'ohefesto', g: 'olimpo' }, ohermes: { label: 'Hermes', img: 'ohermes', g: 'olimpo' }, odionisio: { label: 'Dionísio', img: 'odionisio', g: 'olimpo' }, ohades: { label: 'Hades', img: 'ohades', g: 'olimpo' } };
const FRAMES = { '': { label: 'Nenhuma' }, neon: { label: 'Neon' }, rgb: { label: 'RGB gamer' }, arcoiris: { label: 'Arco-íris' }, coracoes: { label: 'Corações' }, flores: { label: 'Florzinhas' },
  estrelas: { label: 'Estrelas' }, bolhas: { label: 'Oceano' }, neve: { label: 'Neve' }, bengala: { label: 'Natal' }, primavera: { label: 'Primavera' }, verao: { label: 'Verão' }, outono: { label: 'Outono' }, inverno: { label: 'Inverno', head: 1 }, gatinho: { label: 'Gatinho', head: 1 }, anjo: { label: 'Anjinho', head: 1 }, diabinho: { label: 'Diabinho', head: 1 }, lavanda: { label: 'Lavanda & Mirtilo' }, dino: { label: 'Dinossaurinhos' },
  ozeus: { label: 'Zeus', g: 'olimpo' }, ohera: { label: 'Hera', g: 'olimpo' }, oposeidon: { label: 'Poseidon', g: 'olimpo' }, odemeter: { label: 'Deméter', g: 'olimpo' }, oatena: { label: 'Atena', g: 'olimpo' }, oapolo: { label: 'Apolo', g: 'olimpo' }, oartemis: { label: 'Ártemis', g: 'olimpo' }, oares: { label: 'Ares', g: 'olimpo' }, oafrodite: { label: 'Afrodite', g: 'olimpo' }, ohefesto: { label: 'Hefesto', g: 'olimpo' }, ohermes: { label: 'Hermes', g: 'olimpo' }, odionisio: { label: 'Dionísio', g: 'olimpo' }, ohades: { label: 'Hades', g: 'olimpo' } };
const EFFECTS = { '': { label: 'Nenhum', e: '∅' }, neve: { label: 'Neve', e: '❄️', m: 'fall' }, coracoes: { label: 'Corações', e: '💗', m: 'rise' }, brilhos: { label: 'Brilhos', e: '✨', m: 'twinkle' },
  petalas: { label: 'Pétalas', e: '🌸', m: 'fall' }, primavera: { label: 'Primavera', e: '🦋', m: 'fall' }, verao: { label: 'Verão', e: '☀️', m: 'twinkle' }, outono: { label: 'Outono', e: '🍂', m: 'fall' }, inverno: { label: 'Inverno', e: '❄️', m: 'fall' }, bolhas: { label: 'Bolhas', e: '🫧', m: 'rise' }, estrelas: { label: 'Estrelas', e: '⭐', m: 'twinkle' }, lavanda: { label: 'Lavanda', e: '🪻', m: 'twinkle' }, dino: { label: 'Dinos', e: '🦕', m: 'twinkle' },
  ozeus: { label: 'Zeus', e: '⚡', m: 'fall', g: 'olimpo' }, ohera: { label: 'Hera', e: '🦚', m: 'fall', g: 'olimpo' }, oposeidon: { label: 'Poseidon', e: '🔱', m: 'rise', g: 'olimpo' }, odemeter: { label: 'Deméter', e: '🌾', m: 'fall', g: 'olimpo' }, oatena: { label: 'Atena', e: '🦉', m: 'fall', g: 'olimpo' }, oapolo: { label: 'Apolo', e: '☀️', m: 'twinkle', g: 'olimpo' }, oartemis: { label: 'Ártemis', e: '🌙', m: 'twinkle', g: 'olimpo' }, oares: { label: 'Ares', e: '⚔️', m: 'rise', g: 'olimpo' }, oafrodite: { label: 'Afrodite', e: '🐚', m: 'rise', g: 'olimpo' }, ohefesto: { label: 'Hefesto', e: '🔥', m: 'rise', g: 'olimpo' }, ohermes: { label: 'Hermes', e: '🪽', m: 'fall', g: 'olimpo' }, odionisio: { label: 'Dionísio', e: '🍇', m: 'fall', g: 'olimpo' }, ohades: { label: 'Hades', e: '💀', m: 'rise', g: 'olimpo' } };
const fxLayer = k => EFFECTS[k] && k ? el('div', { class: 'pc-fx fx-' + k + ' ' + EFFECTS[k].m, 'aria-hidden': 'true' }, el('i', { class: 'l1' }), el('i', { class: 'l2' })) : null;
const DECO_SEASON = { borboleta: 'Primavera', tulipa: 'Primavera', sol: 'Verão', hibisco: 'Verão', folha: 'Outono', abobora: 'Outono', floco: 'Inverno', boneco: 'Inverno' };
const PALETTES = [['#FF3E96', '#FF83FA'], ['#FFB3D1', '#FFE3F0'], ['#EE6AA7', '#B865F0'], ['#FF9EC4', '#FFD86B'], ['#C084FC', '#7DD3FC'], ['#FF7A9A', '#FFC2A8'], ['#F472B6', '#FDE68A'], ['#6EE7B7', '#F9A8D4']];
const hex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : null;
// enquadramento da foto (usado no GIF, que não pode ser cortado sem perder a animação): [largura%, altura%, esquerda%, topo%]
const cropOk = a => Array.isArray(a) && a.length === 4 && a.every(n => typeof n === 'number' && isFinite(n)) && a[0] >= 100 && a[1] >= 100 && a[0] <= 4000 && a[1] <= 4000 && a[2] <= 0 && a[3] <= 0 && a[2] >= -4000 && a[3] >= -4000 ? a.map(n => Math.round(n * 10) / 10) : null;
function avImg(src, ac) {
  const im = el('img', { src, alt: '', decoding: 'async' });
  if (!ac) return im;
  im.style.cssText = `position:absolute;width:${ac[0]}%;height:${ac[1]}%;left:${ac[2]}%;top:${ac[3]}%;max-width:none;border-radius:0;object-fit:fill`;
  return el('span', { class: 'av-crop' }, im);
}
function styleOf(p) {
  const s = (p && p.style && typeof p.style === 'object') ? p.style : {};
  return { p: hex(s.p), a: hex(s.a), font: FONTS[s.font] ? s.font : 'padrao', eff: ['solid', 'gradient', 'glow'].includes(s.eff) ? s.eff : '', c1: hex(s.c1) || '#FF3E96', c2: hex(s.c2) || '#FF83FA', deco: DECOS[s.deco] ? s.deco : '', frame: FRAMES[s.frame] ? s.frame : '', fx: EFFECTS[s.fx] ? s.fx : '', ac: cropOk(s.ac) };
}
const loadedFonts = new Set();
function loadFont(key) {
  const f = FONTS[key]; if (!f || !f.g || loadedFonts.has(key)) return; loadedFonts.add(key);
  document.head.append(el('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=' + f.g + '&display=swap' }));
}
function nameStyle(p, fallback) {
  const s = styleOf(p), f = FONTS[s.font], out = [];
  if (f.fam) { loadFont(s.font); out.push(`font-family:${f.fam}`); if (f.size) out.push(`font-size:${f.size}em`); if (f.italic) out.push('font-style:italic'); }
  if (s.eff === 'gradient') out.push(`background-image:linear-gradient(90deg,${s.c1},${s.c2});-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent`);
  else if (s.eff === 'glow') out.push(`color:${s.c1};text-shadow:0 0 6px ${s.c1}aa,0 0 14px ${s.c1}66`);
  else if (s.eff === 'solid') out.push(`color:${s.c1}`);
  else if (fallback) out.push(`color:${fallback}`);
  return out.join(';');
}
// nome estilizado numa camada própria (o Safari pinta o degradê na caixa toda se ela corta texto com "…")
function nameNode(p, text, fallback) { return el('span', { class: 'pname', text: text != null ? text : (p ? p.display_name : 'Alguém'), style: nameStyle(p, fallback) }); }
function avatarEl(p, size = 32, opts = {}) {
  const uid = p ? p.id : '';
  const d = el('div', { class: 'av', style: `--s:${size}px;--c:${colorFor(uid)}` });
  if (opts.speak) d.dataset.speak = uid;
  if (size <= 44) d.classList.add('av-sm');
  if (p && p.bot) d.classList.add('bot');
  const label = el('span', { text: p && p.bot ? '🌸' : ((p && p.display_name) || '?').slice(0, 1).toUpperCase() });
  d.append(label);
  if (opts.dot) d.append(el('span', { class: 'dot' + (st.online.has(uid) ? ' on' : '') }));
  const deco = p && !p.bot && size >= 22 ? styleOf(p).deco : '';
  if (deco) { d.classList.add('has-deco'); d.append(el('span', { class: 'deco deco-' + deco + (DECOS[deco].img ? ' deco-img dimg-' + DECOS[deco].img : ''), 'aria-hidden': 'true', text: DECOS[deco].e || '' })); }
  const frame = p && !p.bot && size >= 20 ? styleOf(p).frame : '';
  if (frame) { d.classList.add('has-frame'); if (FRAMES[frame].head) d.classList.add('fr-head'); d.append(el('span', { class: 'frame fr-' + frame, 'aria-hidden': 'true' })); }
  if (p && p.bot) label.replaceWith(el('img', { src: 'kaka.svg', alt: 'Kaká' }));
  if (p && p.avatar_path) { const ac = p.bot ? null : styleOf(p).ac; signedUrl('profiles', p.avatar_path).then(u => { if (u) label.replaceWith(avImg(u, ac)); }); }
  return d;
}

/* ---------------- criptografia ---------------- */
const te = new TextEncoder(), td = new TextDecoder();
const b64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));
async function passKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(salt), iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key, bytes) { const iv = rand(12); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes)); }
async function unseal(key, s) { const [iv, ct] = String(s).split('.'); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct))); }
function recoveryCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = rand(24); let s = ''; r.forEach((n, i) => { s += A[n % A.length]; if (i % 4 === 3 && i < 23) s += '-'; }); return s; }
const normCode = c => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');

function idb() { return new Promise((res, rej) => { const r = indexedDB.open('xodos', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbOp(mode, fn) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('k', mode); const q = fn(tx.objectStore('k')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); }
const idbGet = k => idbOp('readonly', s => s.get(k)).catch(() => null);
const idbSet = (k, v) => idbOp('readwrite', s => s.put(v, k)).catch(() => {});
const idbDel = k => idbOp('readwrite', s => s.delete(k)).catch(() => {});

async function storePriv(privBytes, keyId) {
  const jwk = JSON.parse(td.decode(privBytes));
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  st.priv = { key, keyId }; await idbSet('priv:' + st.uid, st.priv);
}
async function updateMe(fields) {
  const { error } = await sb.from('profiles').update(fields).eq('id', st.uid);
  if (error) throw error; Object.assign(st.me, fields);
}
async function createKeys(password) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const priv = te.encode(JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey)));
  const { data: k, error } = await sb.from('user_keys').insert({ user_id: st.uid, jwk: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } }).select('id').single();
  if (error) throw error;
  const code = recoveryCode(), s1 = b64(rand(16)), s2 = b64(rand(16));
  await updateMe({ current_key_id: k.id, enc_priv: await seal(await passKey(password, s1), priv), enc_priv_salt: s1,
    enc_priv_recovery: await seal(await passKey(normCode(code), s2), priv), enc_priv_recovery_salt: s2 });
  await storePriv(priv, k.id);
  return code;
}
async function privFromPassword(password) { return unseal(await passKey(password, st.me.enc_priv_salt), st.me.enc_priv); }
async function privFromCode(code) { return unseal(await passKey(normCode(code), st.me.enc_priv_recovery_salt), st.me.enc_priv_recovery); }
async function rewrapPassword(priv, password) { const s = b64(rand(16)); await updateMe({ enc_priv: await seal(await passKey(password, s), priv), enc_priv_salt: s }); }
async function rewrapCode(priv) { const code = recoveryCode(), s = b64(rand(16)); await updateMe({ enc_priv_recovery: await seal(await passKey(normCode(code), s), priv), enc_priv_recovery_salt: s }); return code; }

const pubCache = new Map(), dmKeyCache = new Map();
function getPub(keyId) {
  if (!pubCache.has(keyId)) pubCache.set(keyId, sb.from('user_keys').select('jwk').eq('id', keyId).single()
    .then(({ data }) => data ? crypto.subtle.importKey('jwk', data.jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []) : null).catch(() => null));
  return pubCache.get(keyId);
}
async function dmKey(threadId, myKeyId, otherKeyId) {
  if (!st.priv || st.priv.keyId !== myKeyId) return null;
  const ck = threadId + '|' + myKeyId + '|' + otherKeyId;
  if (!dmKeyCache.has(ck)) dmKeyCache.set(ck, (async () => {
    const pub = await getPub(otherKeyId); if (!pub) return null;
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, st.priv.key, 256);
    const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode(threadId), info: te.encode('xodos-dm-v1') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  })().catch(() => null));
  return dmKeyCache.get(ck);
}

/* ---------------- telas de entrada ---------------- */
const root = $('#root');
function authScreen(...kids) { root.replaceChildren(el('div', { class: 'auth' }, el('div', { class: 'auth-card' }, el('div', { class: 'brand' }, "Xodó'S"), ...kids))); }
function field(label, input) { return el('label', { class: 'field' }, el('span', { class: 'label', text: label }), input.type === 'password' ? pwWrap(input) : input); }
function pwWrap(input) {
  const btn = el('button', { type: 'button', class: 'pw-eye', title: 'Ver senha', 'aria-label': 'Ver senha', 'aria-pressed': 'false' }, icon('i-eye'));
  btn.onclick = e => {
    e.preventDefault();
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.replaceChildren(icon(show ? 'i-eye-off' : 'i-eye'));
    const t = show ? 'Esconder senha' : 'Ver senha';
    btn.title = t; btn.setAttribute('aria-label', t); btn.setAttribute('aria-pressed', String(show));
    input.focus({ preventScroll: true });
  };
  return el('div', { class: 'pw-wrap' }, input, btn);
}
function busy(btn, on, text) { btn.disabled = on; if (text) btn.textContent = text; }

function showLogin(msg) {
  const email = el('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const pass = el('input', { class: 'input', type: 'password', autocomplete: 'current-password', required: true });
  const err = el('div', { class: 'err', text: msg || '' }), btn = el('button', { class: 'btn primary', type: 'submit', text: 'Entrar' });
  const form = el('form', { class: 'field', style: 'gap:14px', onsubmit: async e => {
    e.preventDefault(); busy(btn, true, 'Entrando…'); err.textContent = '';
    const { data, error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
    if (error) { busy(btn, false, 'Entrar'); err.textContent = error.message.includes('Invalid') ? 'Email ou senha errados.' : 'Não deu para entrar: ' + error.message; return; }
    afterLogin(data.session, pass.value).catch(fatal);
  } }, field('Email', email), field('Senha', pass), err, btn);
  authScreen(el('h2', { text: 'Que bom te ver de novo' }), el('p', { text: 'Um cantinho fechado, só para quem foi convidado.' }), form,
    el('p', { class: 'switch' }, 'Recebeu um convite? ', el('button', { type: 'button', text: 'Criar conta', onclick: () => showSignup() })),
    el('p', { class: 'switch' }, el('button', { type: 'button', text: 'Esqueci minha senha', onclick: showForgot })));
}
function showForgot() {
  authScreen(el('h2', { text: 'Esqueceu a senha?' }),
    el('p', { text: 'Fale com a administração do Xodó\'S. Ela cria uma senha temporária para você entrar.' }),
    el('p', { text: 'Depois você cria uma senha nova e digita seu código de recuperação para recuperar as conversas privadas.' }),
    el('button', { class: 'btn ghost', text: 'Voltar', onclick: () => showLogin() }));
}
const INVITE_MSG = {
  used: ['Esse convite já foi usado', 'Todas as vagas desse convite já foram usadas. Peça um convite novo para quem te chamou.'],
  expired: ['Esse convite venceu', 'Os convites valem por 7 dias. Peça um convite novo para quem te chamou.'],
  invalid: ['Convite não encontrado', 'Confira se o link chegou inteiro, ou peça um convite novo para quem te chamou.']
};
function showInviteProblem(st_) {
  const [t, d] = INVITE_MSG[st_] || INVITE_MSG.invalid;
  authScreen(el('h2', { text: t }), el('p', { text: d }),
    el('button', { class: 'btn ghost', text: 'Já tenho conta: entrar', onclick: () => showLogin() }));
}
async function checkInviteThenSignup() {
  const code = (params.get('convite') || '').trim();
  if (code) {
    authScreen(el('p', { text: 'Conferindo o convite…' }));
    const { data, error } = await sb.rpc('invite_status', { invite_code: code });
    if (!error && data && data !== 'ok') return showInviteProblem(data);
  }
  showSignup();
}
function showSignup() {
  const invite = el('input', { class: 'input', value: (params.get('convite') || '').toUpperCase(), autocomplete: 'off', style: 'text-transform:uppercase;letter-spacing:.1em' });
  const uname = el('input', { class: 'input', placeholder: 'ex.: maria.f', autocomplete: 'username', required: true, maxlength: '24' });
  const dname = el('input', { class: 'input', placeholder: 'Como seus amigos te veem', required: true, maxlength: '32' });
  const email = el('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const pass = el('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true, minlength: '8' });
  const pass2 = el('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true });
  const err = el('div', { class: 'err' }), btn = el('button', { class: 'btn primary', type: 'submit', text: 'Pedir para entrar' });
  const form = el('form', { class: 'field', style: 'gap:14px', onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const u = uname.value.trim().toLowerCase();
    if (!/^[a-z0-9_.]{2,24}$/.test(u)) return err.textContent = 'O nome de usuário usa só letras minúsculas, números, ponto e _ (2 a 24).';
    if (pass.value.length < 8) return err.textContent = 'A senha precisa ter pelo menos 8 caracteres.';
    if (pass.value !== pass2.value) return err.textContent = 'As senhas não são iguais.';
    busy(btn, true, 'Criando sua conta…');
    const inv = invite.value.trim().toUpperCase();
    if (inv) { const { data: stt } = await sb.rpc('invite_status', { invite_code: inv }); if (stt && stt !== 'ok') { busy(btn, false, 'Pedir para entrar'); return err.textContent = INVITE_MSG[stt][0] + '. ' + INVITE_MSG[stt][1]; } }
    const { data, error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value,
      options: { data: { invite: invite.value.trim().toUpperCase(), username: u, display_name: dname.value.trim() } } });
    if (error || !data.session) {
      busy(btn, false, 'Pedir para entrar');
      const m = error ? error.message : '';
      err.textContent = /already|registered/i.test(m) ? 'Esse email já tem conta. Entre com ele.'
        : /Database error/i.test(m) ? 'Convite inválido, vencido ou já usado, ou esse nome de usuário já existe.'
        : 'Não deu para criar a conta. ' + m;
      return;
    }
    st.uid = data.session.user.id; st.email = data.session.user.email;
    const { data: me } = await fetchMe(); st.me = me;
    btn.textContent = 'Gerando suas chaves secretas…';
    const code = await createKeys(pass.value);
    showRecovery(code, () => afterLogin(data.session));
  } }, field('Código do convite', invite), field('Nome de usuário', uname), field('Nome de exibição', dname), field('Email', email),
     field('Senha (mín. 8)', pass), field('Repita a senha', pass2), err, btn);
  authScreen(el('h2', { text: 'Entrar para o Xodó\'S' }), el('p', { text: 'Precisa de convite. Depois de criar a conta, a administração aprova a sua entrada.' }), form,
    el('p', { class: 'switch' }, 'Já tem conta? ', el('button', { type: 'button', text: 'Entrar', onclick: () => showLogin() })));
}
function showRecovery(code, next) {
  const ok = el('input', { type: 'checkbox' }), btn = el('button', { class: 'btn primary', text: 'Continuar', disabled: true, onclick: next });
  ok.onchange = () => btn.disabled = !ok.checked;
  authScreen(el('h2', { text: 'Seu código de recuperação' }),
    el('p', { text: 'Suas conversas privadas são trancadas com uma chave que só existe nos seus aparelhos. Se um dia perder a senha, este código é o único jeito de recuperar essas conversas.' }),
    el('div', { class: 'code-box', text: code }),
    el('button', { class: 'btn ghost', text: 'Copiar código', onclick: () => copyText(code) }),
    el('p', { text: 'Guarde num lugar seguro (anote num papel ou num gerenciador de senhas). Ninguém, nem a administração, consegue ver esse código depois.' }),
    el('label', { class: 'check' }, ok, 'Guardei meu código num lugar seguro'), btn);
}
function showPending() {
  authScreen(el('h2', { text: 'Pedido enviado' }),
    el('p', { text: 'Sua conta foi criada. Agora é só esperar a administração aprovar a sua entrada. Esta tela abre sozinha quando isso acontecer.' }),
    el('button', { class: 'btn ghost', text: 'Verificar agora', onclick: () => location.reload() }),
    el('button', { class: 'btn ghost', text: 'Sair', onclick: logout }));
  const ch = sb.channel('me-pending').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: 'id=eq.' + st.uid },
    p => { if (p.new.approved) { sb.removeChannel(ch); location.reload(); } }).subscribe();
}
function showUnlock(reason) {
  const hasKeys = !!st.me.enc_priv;
  const pass = el('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
  const err = el('div', { class: 'err', text: reason === 'wrong' ? 'Senha errada para destrancar as conversas.' : '' });
  const btn = el('button', { class: 'btn primary', type: 'submit', text: 'Destrancar' });
  const form = el('form', { class: 'field', style: 'gap:14px', onsubmit: async e => {
    e.preventDefault(); busy(btn, true, 'Destrancando…'); err.textContent = '';
    try {
      if (!hasKeys) { const code = await createKeys(pass.value); return showRecovery(code, boot); }
      await storePriv(await privFromPassword(pass.value), st.me.current_key_id); boot();
    } catch { busy(btn, false, 'Destrancar'); err.textContent = 'Senha errada.'; }
  } }, field('Sua senha', pass), err, btn);
  authScreen(el('h2', { text: hasKeys ? 'Destrancar neste aparelho' : 'Criar suas chaves secretas' }),
    el('p', { text: hasKeys ? 'Digite sua senha para abrir as conversas privadas neste aparelho.' : 'Digite sua senha para criar as chaves das suas conversas privadas.' }),
    form, hasKeys ? el('p', { class: 'switch' }, el('button', { type: 'button', text: 'Usar código de recuperação', onclick: showMustChange })) : null,
    el('p', { class: 'switch' }, el('button', { type: 'button', text: 'Sair', onclick: logout })));
}
function showMustChange() {
  const p1 = el('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const p2 = el('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const code = el('input', { class: 'input', placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX', autocomplete: 'off', style: 'text-transform:uppercase' });
  const lost = el('input', { type: 'checkbox' });
  const err = el('div', { class: 'err' }), btn = el('button', { class: 'btn primary', type: 'submit', text: 'Salvar senha nova' });
  const form = el('form', { class: 'field', style: 'gap:14px', onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    if (p1.value.length < 8) return err.textContent = 'A senha precisa ter pelo menos 8 caracteres.';
    if (p1.value !== p2.value) return err.textContent = 'As senhas não são iguais.';
    let priv = null;
    if (!lost.checked) { try { priv = await privFromCode(code.value); } catch { return err.textContent = 'Código de recuperação errado. Confira ou marque que perdeu o código.'; } }
    busy(btn, true, 'Salvando…');
    const { error } = await sb.auth.updateUser({ password: p1.value });
    if (error) { busy(btn, false, 'Salvar senha nova'); return err.textContent = 'Não deu para trocar a senha: ' + error.message; }
    await sb.rpc('clear_must_change'); st.me.must_change_password = false;
    if (priv) { await rewrapPassword(priv, p1.value); await storePriv(priv, st.me.current_key_id); boot(); }
    else { const c = await createKeys(p1.value); showRecovery(c, boot); }
  } }, field('Senha nova', p1), field('Repita a senha nova', p2), field('Código de recuperação', code),
     el('label', { class: 'check' }, lost, 'Perdi meu código. Criar chaves novas (as conversas privadas antigas ficam ilegíveis para sempre).'), err, btn);
  authScreen(el('h2', { text: 'Crie uma senha nova' }),
    el('p', { text: st.me.must_change_password ? 'Sua senha foi redefinida pela administração. Crie uma senha nova só sua.' : 'Use seu código de recuperação para destrancar as conversas e criar uma senha nova.' }),
    form, el('p', { class: 'switch' }, el('button', { type: 'button', text: 'Sair', onclick: logout })));
}
async function logout() {
  if (V.room) leaveRoom(true);
  if (st.uid) await idbDel('priv:' + st.uid);
  await sb.auth.signOut(); location.href = location.pathname;
}
function fatal(e) { console.error(e); authScreen(el('h2', { text: 'Algo deu errado' }), el('p', { text: String(e && e.message || e) }), el('button', { class: 'btn primary', text: 'Tentar de novo', onclick: () => location.reload() })); }

const ME_COLS = 'id,username,display_name,status,bio,avatar_path,banner_path,role,approved,current_key_id,created_at,welcomed,must_change_password,pronouns,style,medals,song_path,song_title,song_start';
async function fetchMe() {
  const [{ data: me, error }, { data: keys }] = await Promise.all([sb.from('profiles').select(ME_COLS).eq('id', st.uid).single(), sb.rpc('my_key_material')]);
  return { data: me ? Object.assign(me, keys || {}) : null, error };
}
async function afterLogin(session, password) {
  st.uid = session.user.id; st.email = session.user.email;
  const { data: me, error } = await fetchMe();
  // só desloga se a conta realmente não existe; outros erros (internet, banco) não devem expulsar ninguém
  if (error && error.code !== 'PGRST116') { console.warn('fetchMe', error); return fatal(new Error('Não consegui carregar sua conta agora. Confira a internet e tente de novo.')); }
  if (!me) { await sb.auth.signOut(); return showLogin('Conta não encontrada. Talvez ela tenha sido removida.'); }
  st.me = me;
  if (me.must_change_password) return showMustChange();
  if (!st.priv || st.priv.keyId !== me.current_key_id) {
    const saved = await idbGet('priv:' + st.uid);
    if (saved && saved.keyId === me.current_key_id && saved.key) st.priv = saved;
    else if (password) {
      try {
        if (!me.enc_priv) { const code = await createKeys(password); return showRecovery(code, () => afterLogin(session)); }
        await storePriv(await privFromPassword(password), me.current_key_id);
      } catch { return showUnlock('wrong'); }
    } else return showUnlock();
  }
  if (!me.approved) return showPending();
  startApp().catch(fatal);
}
async function showUnlockGrant() {
  const nonce = params.get('liberar');
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
  const home = el('a', { class: 'btn ghost', href: BASE, text: 'Abrir o Xodó\'S aqui' });
  if (!h.get('access_token')) {
    const expired = /expired|invalid/i.test(h.get('error_code') || h.get('error_description') || '');
    return authScreen(el('h2', { text: expired ? 'Esse link venceu' : 'Link inválido' }),
      el('p', { text: expired ? 'Os links valem por pouco tempo e só funcionam uma vez. Peça outro no painel da administração.' : 'Não consegui ler esse link. Peça outro no painel da administração.' }), home);
  }
  const btn = el('button', { class: 'btn primary', text: 'Sim, fui eu. Liberar o painel' });
  btn.onclick = async () => {
    busy(btn, true, 'Liberando…');
    const tmp = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'xodos-grant' } });
    const { error: e1 } = await tmp.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') || '' });
    const { error: e2 } = e1 ? { error: e1 } : await tmp.rpc('admin_grant_unlock', { nonce });
    if (e2) { busy(btn, false, 'Sim, fui eu. Liberar o painel'); return toast(/ADMIN/.test(e2.message || '') ? 'Esse link não é de uma conta de administração.' : 'Não deu para liberar. Peça outro link.'); }
    authScreen(el('h2', { text: 'Painel liberado' }),
      el('p', { text: 'Pronto! Pode voltar para o Xodó\'S no aparelho onde você pediu. O painel abre lá sozinho e fica liberado por 30 dias naquele aparelho.' }), home);
  };
  authScreen(el('h2', { text: 'Liberar o painel da administração?' }),
    el('p', { text: 'Alguém pediu para destravar o painel do Xodó\'S agora há pouco.' }),
    el('p', {}, el('b', { text: 'Só confirme se foi você.' }), ' Se não foi, feche esta página e troque sua senha.'), btn, home);
}
async function boot() {
  if (params.has('liberar')) return showUnlockGrant();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return params.get('convite') ? checkInviteThenSignup() : showLogin();
  afterLogin(session).catch(fatal);
}

/* ---------------- dados ---------------- */
async function loadProfiles() {
  const { data } = await sb.from('profiles').select('id,username,display_name,status,bio,avatar_path,banner_path,role,approved,current_key_id,created_at,pronouns,style,medals,song_path,song_title,song_start');
  st.profiles = new Map((data || []).map(p => [p.id, p]));
  const me = st.profiles.get(st.uid); if (me) Object.assign(st.me, me);
  await Promise.race([prefetchAvatars(), new Promise(r => setTimeout(r, 1500))]); // não segura a abertura do app se a internet estiver lenta
}
async function loadServers() {
  const [{ data: sv }, { data: sm }] = await Promise.all([sb.from('servers').select('*').order('created_at'), sb.from('server_members').select('*')]);
  st.servers = (sv || []).sort((a, b) => (b.is_main - a.is_main) || a.created_at.localeCompare(b.created_at));
  st.smembers = new Map(); for (const m of sm || []) { if (!st.smembers.has(m.server_id)) st.smembers.set(m.server_id, []); st.smembers.get(m.server_id).push(m); }
  if (!st.servers.some(x => x.id === st.server)) st.server = (mainServer() || st.servers[0] || {}).id || null;
}
const mainServer = () => st.servers.find(x => x.is_main);
const curServer = () => st.servers.find(x => x.id === st.server) || mainServer();
const serverChannels = sid => st.channels.filter(c => c.server_id === sid);
const serverOwner = sv => { const m = (st.smembers.get(sv.id) || []).find(x => x.role === 'owner'); return m ? m.user_id : sv.owner_id; };
const canManage = sv => !!sv && (sv.is_main ? isAdmin() : serverOwner(sv) === st.uid);
const serverMembers = sv => !sv ? members() : (st.smembers.get(sv.id) || []).map(m => st.profiles.get(m.user_id)).filter(p => p && p.approved);
function serverInitials(sv) { return sv.is_main ? 'X' : sv.name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'; }
function serverIconEl(sv) {
  const label = el('span', { text: serverInitials(sv) });
  if (sv.icon_path) signedUrl('media', sv.icon_path).then(u => { if (u) label.replaceWith(el('img', { src: u, alt: '' })); });
  return label;
}
function openServer(sid) {
  st.server = sid; st.mode = 'server';
  const last = st.lastView[sid];
  setView(last && (last.kind === 'room' || last.kind === 'channel') && st.channels.some(c => c.id === last.id) ? last : firstChannel(sid));
}
async function loadRoles() {
  const [{ data: r }, { data: m }] = await Promise.all([sb.from('roles').select('*'), sb.from('member_roles').select('*')]);
  st.roles = r || []; st.mroles = m || [];
}
const slug = n => String(n).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const serverRoles = sid => st.roles.filter(r => r.server_id === sid).sort((a, b) => b.position - a.position || a.created_at.localeCompare(b.created_at));
const rolesOf = (uid, sid) => serverRoles(sid).filter(r => st.mroles.some(m => m.role_id === r.id && m.user_id === uid));
const topRole = (uid, sid) => rolesOf(uid, sid)[0];
const serverOf = channelId => { const c = st.channels.find(x => x.id === channelId); return c ? st.servers.find(x => x.id === c.server_id) : null; };
const canModerate = sv => !!sv && ((sv.is_main ? st.adminUnlocked : serverOwner(sv) === st.uid) || rolesOf(st.uid, sv.id).some(r => r.can_manage));
const authorCanAll = (uid, sv) => !!sv && ((sv.is_main ? (st.profiles.get(uid) || {}).role === 'admin' : serverOwner(sv) === uid) || rolesOf(uid, sv.id).some(r => r.can_manage));
function userColor(uid, sid) { const r = sid && topRole(uid, sid); return r ? r.color : nameColor(uid); }
const MENTION_RE = /(https?:\/\/[^\s<>"']+)|(^|[\s(])@([a-z0-9_.\-]{2,30})/gi;
function mentionTargets(text, sv, authorId) {
  const out = { users: new Set(), roles: new Set(), all: false };
  for (const m of String(text || '').matchAll(MENTION_RE)) {
    if (m[1]) continue;
    const t = m[3].replace(/[.\-]+$/, '').toLowerCase();
    if (t === 'todos') { if (authorCanAll(authorId, sv)) out.all = true; continue; }
    const u = [...st.profiles.values()].find(p => p.username === t); if (u) { out.users.add(u.id); continue; }
    if (sv) { const r = serverRoles(sv.id).find(x => slug(x.name) === t); if (r) out.roles.add(r.id); }
  }
  return out;
}
function mentionsMe(text, sv, authorId) {
  if (!text || !String(text).includes('@')) return false;
  const t = mentionTargets(text, sv, authorId);
  return t.all || t.users.has(st.uid) || (sv ? rolesOf(st.uid, sv.id).some(r => t.roles.has(r.id)) : false);
}
function richText(text, sv, authorId) {
  const out = []; let last = 0; const s0 = String(text);
  for (const m of s0.matchAll(MENTION_RE)) {
    if (m[1]) { out.push(s0.slice(last, m.index)); out.push(el('a', { href: m[1], target: '_blank', rel: 'noopener noreferrer' }, m[1])); last = m.index + m[0].length; continue; }
    const t = m[3].replace(/[.\-]+$/, '').toLowerCase(), start = m.index + m[2].length;
    let node = null;
    if (t === 'todos' && authorCanAll(authorId, sv)) node = el('span', { class: 'mention all', text: '@todos' });
    else {
      const u = [...st.profiles.values()].find(p => p.username === t);
      if (u) node = el('span', { class: 'mention' + (u.id === st.uid ? ' me' : ''), 'data-cu': u.id, role: 'button', tabindex: '0', text: '@' + u.display_name, onclick: () => openProfile(u.id) });
      else if (sv) { const r = serverRoles(sv.id).find(x => slug(x.name) === t); if (r) node = el('span', { class: 'mention role', style: `--rc:${r.color}`, text: '@' + r.name }); }
    }
    if (!node) continue;
    out.push(s0.slice(last, start)); out.push(node); last = start + 1 + t.length;
  }
  out.push(s0.slice(last)); return out;
}
async function loadChannels() { const { data } = await sb.from('channels').select('*').order('position').order('created_at'); st.channels = data || []; }
async function loadFriends() { const { data } = await sb.from('friendships').select('*'); st.friends = data || []; }
async function loadThreads() { const { data } = await sb.from('dm_threads').select('*').order('last_at', { ascending: false }); st.threads = data || []; }
async function loadSettings() { const { data } = await sb.from('settings').select('*'); const g = (data || []).find(s => s.key === 'giphy_key'); st.giphyKey = g ? g.value : ''; }
const isAdmin = () => st.me && st.me.role === 'admin';
const members = () => [...st.profiles.values()].filter(p => p.approved);
const pending = () => [...st.profiles.values()].filter(p => !p.approved);
const otherOf = t => t.user_a === st.uid ? t.user_b : t.user_a;
const vkey = v => v ? (v.kind === 'room' ? 'c' : v.kind === 'friends' ? 'f' : v.kind[0]) + ':' + v.id : '';

/* ---------------- casca do app ---------------- */
function renderShell() {
  root.replaceChildren(el('div', { class: 'app', id: 'app' },
    el('nav', { class: 'rail', id: 'rail', 'aria-label': 'Navegação' }),
    el('aside', { class: 'side' }, el('div', { class: 'side-head', id: 'sideHead' }), el('div', { class: 'side-list', id: 'sideList' }), el('div', { id: 'voicePanel' }), el('div', { class: 'me-bar', id: 'meBar' })),
    el('main', { class: 'main', id: 'main' }),
    el('aside', { class: 'members', id: 'members', 'aria-label': 'Membros' }),
    el('div', { class: 'scrim', onclick: () => $('#app').classList.remove('show-nav', 'show-members') }),
    resizer('side'), resizer('mem')),
    el('div', { id: 'audios', hidden: true }));
  applyWidths();
}
// barras laterais ajustáveis (arraste a borda, igual ao Discord; dois cliques volta ao normal)
const WIDTHS = { side: [248, 190, 420], mem: [248, 200, 420] };
const savedWidths = () => { try { return JSON.parse(localStorage.getItem('xodos-widths') || '{}') || {}; } catch { return {}; } };
function applyWidths() {
  const w = savedWidths(), r = document.documentElement.style;
  for (const k of Object.keys(WIDTHS)) { const [d, mn, mx] = WIDTHS[k], v = Math.min(mx, Math.max(mn, +w[k] || d)); r.setProperty('--' + k + '-w', v + 'px'); }
}
function resizer(kind) {
  const h = el('div', { class: 'resizer rz-' + kind, role: 'separator', 'aria-orientation': 'vertical', 'aria-label': kind === 'side' ? 'Ajustar largura da lista de canais' : 'Ajustar largura da lista de membros', title: 'Arraste para ajustar (dois cliques volta ao normal)', tabindex: '0' });
  const set = v => { const [, mn, mx] = WIDTHS[kind]; v = Math.round(Math.min(mx, Math.max(mn, v))); document.documentElement.style.setProperty('--' + kind + '-w', v + 'px'); return v; };
  const save = v => { const w = savedWidths(); if (v == null) delete w[kind]; else w[kind] = v; try { localStorage.setItem('xodos-widths', JSON.stringify(w)); } catch {} };
  const cur = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--' + kind + '-w')) || WIDTHS[kind][0];
  h.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; e.preventDefault(); h.setPointerCapture(e.pointerId);
    const app = $('#app'), left = app.getBoundingClientRect().left, rail = ($('#rail') || {}).offsetWidth || 72; let last = cur();
    document.body.classList.add('resizing'); h.classList.add('on');
    const move = ev => { last = set(kind === 'side' ? ev.clientX - left - rail : app.getBoundingClientRect().right - ev.clientX); };
    const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); document.body.classList.remove('resizing'); h.classList.remove('on'); save(last); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
  h.addEventListener('dblclick', () => { set(WIDTHS[kind][0]); save(null); });
  h.addEventListener('keydown', e => { const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0; if (!d) return; e.preventDefault(); save(set(cur() + (kind === 'side' ? d : -d))); });
  return h;
}
function renderAll() { renderRail(); renderSide(); renderVoicePanel(); renderMeBar(); renderMembers(); updateTitle(); }
function updateTitle() { const mc = [...st.mentions.values()].reduce((a, b) => a + b, 0); const n = mc || st.unread.size; document.title = (n ? `(${n}) ` : '') + "Xodó'S"; const m = $('.top .menu'); if (m) m.classList.toggle('dot', n > 0); }

function renderRail() {
  const dmUnread = [...st.unread].filter(k => k.startsWith('d:') || k.startsWith('k:')).length + friendsIncoming().length;
  const kids = [
    el('button', { class: 'rail-btn' + (st.mode === 'dms' ? ' active' : ''), title: 'Mensagens privadas', 'aria-label': 'Mensagens privadas', onclick: () => { st.mode = 'dms'; renderAll(); } },
      icon('i-chat'), dmUnread ? el('span', { class: 'badge', text: dmUnread }) : null),
    // quem mandou mensagem no privado aparece aqui em cima, com a foto (igual ao Discord)
    ...st.threads.filter(t => st.unread.has('d:' + t.id) && st.profiles.get(otherOf(t)) && !(st.view && st.view.kind === 'dm' && st.view.id === t.id))
      .sort((a, b) => (b.last_at || b.created_at || '').localeCompare(a.last_at || a.created_at || '')).slice(0, 6).map(t => {
        const p = st.profiles.get(otherOf(t)), n = st.dmCount.get('d:' + t.id) || 1;
        return el('button', { class: 'rail-btn rail-dm', title: p.display_name, 'aria-label': 'Mensagem de ' + p.display_name, 'data-cu': p.id, onclick: () => setView({ kind: 'dm', id: t.id }) },
          avatarEl(p, 48), el('span', { class: 'badge', text: n > 99 ? '99+' : n }));
      }),
    el('hr'),
    ...st.servers.map(sv => {
      const unread = serverChannels(sv.id).some(c => st.unread.has('c:' + c.id));
      const ment = serverChannels(sv.id).reduce((a, c) => a + (st.mentions.get('c:' + c.id) || 0), 0);
      return el('button', { class: 'rail-btn' + (sv.icon_path ? ' has-img' : '') + (st.mode === 'server' && st.server === sv.id ? ' active' : ''), title: sv.name, 'aria-label': sv.name, onclick: () => openServer(sv.id) },
        serverIconEl(sv), ment ? el('span', { class: 'badge', text: ment > 99 ? '99+' : ment }) : unread ? el('span', { class: 'badge dot-only', text: '' }) : null);
    }),
    el('button', { class: 'rail-btn add', title: 'Criar servidor', 'aria-label': 'Criar servidor', onclick: openCreateServer }, icon('i-plus')),
    el('button', { class: 'rail-btn game', title: "Jogar I'm Not Extinct 🦖", 'aria-label': "Jogar I'm Not Extinct", onclick: openGame }, el('span', { class: 'game-ico', text: '🦖' })),
    el('div', { class: 'sp' })
  ];
  if (isAdmin()) { const n = pending().length; kids.push(el('button', { class: 'rail-btn', title: 'Administração', 'aria-label': 'Administração', onclick: () => openAdmin() }, icon('i-shield'), n ? el('span', { class: 'badge', text: n }) : null)); }
  if (installEvt) kids.push(el('button', { class: 'rail-btn install', title: 'Instalar o Xodó\'S no computador', 'aria-label': 'Instalar o app', onclick: installApp }, icon('i-download')));
  kids.push(el('button', { class: 'rail-btn', title: 'Configurações', 'aria-label': 'Configurações', onclick: () => openSettings() }, icon('i-gear')));
  $('#rail').replaceChildren(...kids);
}

function renderSide() {
  const head = $('#sideHead'), list = $('#sideList');
  if (st.mode === 'dms') {
    head.replaceChildren(el('b', { text: 'Mensagens' }), el('button', { class: 'icon-btn', title: 'Nova conversa', 'aria-label': 'Nova conversa', onclick: pickDmPerson }, icon('i-plus')));
    const items = st.threads.filter(t => st.profiles.get(otherOf(t))).map(t => {
      const p = st.profiles.get(otherOf(t)), k = 'd:' + t.id;
      return el('button', { class: 'dm-item' + (vkey(st.view) === k ? ' active' : '') + (st.unread.has(k) ? ' unread' : ''), 'data-cu': p.id, onclick: () => setView({ kind: 'dm', id: t.id }) },
        avatarEl(p, 32, { dot: true }), el('div', { class: 't' }, el('b', { text: p.display_name }), el('small', { text: p.status || '🔒 Criptografada' })));
    });
    const kk = 'k:kaka', inc = friendsIncoming().length;
    const friendsBtn = el('button', { class: 'dm-item friends-item' + (st.view && st.view.kind === 'friends' ? ' active' : ''), onclick: () => setView({ kind: 'friends', id: 'all' }) },
      el('span', { class: 'fr-ico' }, icon('i-users')), el('div', { class: 't' }, el('b', { text: 'Amigos' })), inc ? el('span', { class: 'fr-badge', text: inc }) : null);
    items.unshift(el('button', { class: 'dm-item' + (vkey(st.view) === kk ? ' active' : '') + (st.unread.has(kk) ? ' unread' : ''), onclick: () => setView({ kind: 'kaka', id: 'kaka' }) },
      avatarEl(KAKA, 32), el('div', { class: 't' }, el('b', {}, 'Kaká ', el('span', { class: 'bot-tag', text: 'BOT' })), el('small', { text: 'Recado de boas-vindas 💌' }))));
    list.replaceChildren(friendsBtn, el('div', { class: 'cat' }, 'Conversas'), ...(items.length ? items : [el('p', { class: 'muted', style: 'padding:8px;font-size:13px', text: 'Nenhuma conversa ainda. Clique no + ou no perfil de alguém.' })]));
    return;
  }
  const sv = curServer();
  if (!sv) { head.replaceChildren(el('b', { text: "Xodó'S" })); return list.replaceChildren(); }
  const menu = [];
  if (canManage(sv)) menu.push({ label: 'Configurações do servidor', icon: 'i-gear', run: () => openServerSettings(sv) });
  if ((sv.is_main ? !isAdmin() : serverOwner(sv) !== st.uid)) menu.push({ label: 'Sair do servidor', icon: 'i-x', danger: true, run: () => leaveServer(sv) });
  head.replaceChildren(el('b', { text: sv.name }), menu.length ? el('button', { class: 'icon-btn', title: 'Opções do servidor', 'aria-label': 'Opções do servidor', onclick: () => menu.length === 1 && canManage(sv) ? openServerSettings(sv) : actionSheet(sv.name, menu) }, icon(canManage(sv) ? 'i-gear' : 'i-menu')) : null);
  const chans = serverChannels(sv.id);
  const text = chans.filter(c => c.kind === 'text'), voice = chans.filter(c => c.kind === 'voice');
  const addBtn = kind => (canManage(sv) || canModerate(sv)) ? el('button', { class: 'icon-btn', title: 'Criar canal', 'aria-label': 'Criar canal', onclick: () => openChannelCreate(sv, kind) }, icon('i-plus')) : null;
  // trocar canais/salas de lugar: arrastando (computador) ou no modo "Organizar" com setinhas (celular)
  const canOrder = canManage(sv), ordering = canOrder && st.ordering === sv.id;
  const orderBtn = canOrder && chans.length > 1 ? el('button', { class: 'icon-btn order-btn' + (ordering ? ' on' : ''), title: ordering ? 'Pronto' : 'Trocar canais e salas de lugar', 'aria-label': ordering ? 'Terminar de organizar' : 'Organizar canais e salas', onclick: () => { st.ordering = ordering ? null : sv.id; renderSide(); } }, ordering ? '✓' : '⇅') : null;
  const chanEl = (c, list, ico, attrs, ...extra) => {
    const i = list.indexOf(c);
    if (ordering) return el('div', { class: 'chan ordering' }, icon(ico), el('span', { class: 'n', text: c.name }),
      el('button', { class: 'ord', 'aria-label': 'Subir ' + c.name, disabled: i === 0, onclick: () => moveChannel(sv, c, i - 1) }, '▲'),
      el('button', { class: 'ord', 'aria-label': 'Descer ' + c.name, disabled: i === list.length - 1, onclick: () => moveChannel(sv, c, i + 1) }, '▼'));
    const b = el('button', attrs, icon(ico), el('span', { class: 'n', text: c.name }), ...extra);
    if (canOrder) {
      b.draggable = true; b.dataset.chan = c.id;
      b.addEventListener('dragstart', e => { st.dragChan = c.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', c.name); } catch {} b.classList.add('dragging'); });
      b.addEventListener('dragend', () => { st.dragChan = null; b.classList.remove('dragging'); list.forEach(x => { const n = document.querySelector('[data-chan="' + x.id + '"]'); if (n) n.classList.remove('drop-before', 'drop-after'); }); });
      const after = e => { const r = b.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
      b.addEventListener('dragover', e => { const d = list.find(x => x.id === st.dragChan); if (!d || d.id === c.id) return; e.preventDefault(); const a = after(e); b.classList.toggle('drop-after', a); b.classList.toggle('drop-before', !a); });
      b.addEventListener('dragleave', () => b.classList.remove('drop-before', 'drop-after'));
      b.addEventListener('drop', e => { const d = list.find(x => x.id === st.dragChan); b.classList.remove('drop-before', 'drop-after'); if (!d || d.id === c.id) return; e.preventDefault();
        const rest = list.filter(x => x !== d); let to = rest.indexOf(c) + (after(e) ? 1 : 0); moveChannel(sv, d, to); });
    }
    return b;
  };
  const kids = [el('div', { class: 'cat' }, el('span', { text: 'Canais de texto' }), el('span', { class: 'cat-btns' }, orderBtn, addBtn('text')))];
  if (ordering) kids.push(el('p', { class: 'order-hint', text: 'Use as setinhas para trocar de lugar. No computador dá para arrastar também.' }));
  for (const c of text) { const k = 'c:' + c.id;
    const mc = st.mentions.get(k) || 0;
    kids.push(chanEl(c, text, 'i-hash', { class: 'chan' + (vkey(st.view) === k ? ' active' : '') + (st.unread.has(k) && !mc ? ' unread' : ''), onclick: () => setView({ kind: 'channel', id: c.id }) }, mc ? el('span', { class: 'mention-count', text: mc }) : null)); }
  kids.push(el('div', { class: 'cat' }, el('span', { text: 'Salas de voz' }), addBtn('voice')));
  for (const c of voice) {
    kids.push(chanEl(c, voice, 'i-speaker', { class: 'chan' + (st.view && st.view.kind === 'room' && st.view.id === c.id ? ' active' : '') + (st.unread.has('c:' + c.id) ? ' unread' : ''), onclick: () => openRoom(c.id) }));
    const inRoom = Object.entries(st.presence).filter(([, p]) => p.room === c.id);
    if (inRoom.length) kids.push(el('div', { class: 'vu-list' }, inRoom.map(([uid, p]) => el(V.room === c.id && uid !== st.uid ? 'button' : 'div', { class: 'vu', onclick: V.room === c.id && uid !== st.uid ? () => volumeSheet(uid, 'user') : null, title: V.room === c.id && uid !== st.uid ? 'Volume de ' + nameOf(uid) : null },
      avatarEl(st.profiles.get(uid), 22, { speak: true }), el('span', { class: 'n', text: nameOf(uid) }),
      p.sharing ? el('span', { class: 'live', text: 'AO VIVO' }) : null,
      el('span', { class: 'flags' }, V.room === c.id && uid !== st.uid ? volBadge('user', uid) : null, p.deaf ? icon('i-head-off') : p.muted ? icon('i-mic-off') : null)))));
  }
  if (!chans.length) kids.push(el('p', { class: 'muted', style: 'padding:8px;font-size:13px', text: 'Nenhum canal ainda.' }));
  list.replaceChildren(...kids);
}
async function moveChannel(sv, ch, to) {
  const all = serverChannels(sv.id), list = all.filter(x => x.kind === ch.kind).filter(x => x !== ch);
  to = Math.max(0, Math.min(list.length, to)); list.splice(to, 0, ch);
  const order = [...all.filter(x => x.kind === 'text' && ch.kind !== 'text'), ...(ch.kind === 'text' ? list : []), ...(ch.kind === 'voice' ? list : []), ...all.filter(x => x.kind === 'voice' && ch.kind !== 'voice'), ...all.filter(x => x.kind !== 'text' && x.kind !== 'voice')];
  const changed = order.map((x, i) => [x, i]).filter(([x, i]) => x.position !== i);
  if (!changed.length) return;
  const old = new Map(changed.map(([x]) => [x.id, x.position]));
  changed.forEach(([x, i]) => { x.position = i; });
  const sortCh = () => st.channels.sort((a, b) => (a.position - b.position) || String(a.created_at).localeCompare(String(b.created_at)));
  sortCh(); renderSide();
  const res = await Promise.all(changed.map(([x, i]) => sb.from('channels').update({ position: i }).eq('id', x.id)));
  if (res.some(r => r.error)) { changed.forEach(([x]) => { x.position = old.get(x.id); }); sortCh(); renderSide(); toast('Não deu para trocar de lugar. Só quem administra o servidor pode.'); }
}
function renderVoicePanel() {
  const box = $('#voicePanel');
  if (!V.room) return box.replaceChildren();
  const c = st.channels.find(x => x.id === V.room), dmTo = isDmRoom(V.room) ? dmPartner(V.room) : null;
  box.replaceChildren(el('div', { class: 'voice-panel' },
    el('div', { class: 'row' }, el('div', { class: 't', onclick: () => isDmRoom(V.room) ? setView({ kind: 'dm', id: V.room.slice(3) }) : openRoom(V.room) }, el('b', { text: 'Voz conectada' }), el('small', { text: dmTo ? 'Ligação com ' + nameOf(dmTo) : c ? ((st.servers.find(x => x.id === c.server_id) || {}).name || '') + ' / ' + c.name : '' }), V.screen ? el('small', { class: 'watch-mini', text: '👀 ' + viewersOf(st.uid).length + ' assistindo sua tela' }) : null),
      el('button', { class: 'icon-btn on', title: 'Sair da sala', 'aria-label': 'Sair da sala', onclick: () => leaveRoom() }, icon('i-hang'))),
    el('div', { class: 'row' },
      el('div', { class: 'vp-split' }, el('button', { class: 'icon-btn' + (V.muted ? ' on' : ''), title: 'Microfone (botão direito escolhe qual)', 'aria-label': 'Microfone', onclick: toggleMute, oncontextmenu: e => { e.preventDefault(); micPicker(); } }, icon(V.muted ? 'i-mic-off' : 'i-mic')),
        el('button', { class: 'icon-btn vp-caret', title: 'Escolher microfone', 'aria-label': 'Escolher microfone', onclick: micPicker }, '▾')),
      el('button', { class: 'icon-btn' + (V.deaf ? ' on' : ''), title: 'Som', 'aria-label': 'Som', onclick: toggleDeaf, oncontextmenu: e => { if (canPickOutput()) { e.preventDefault(); outputPicker(); } } }, icon(V.deaf ? 'i-head-off' : 'i-head')),
      el('button', { class: 'icon-btn' + (V.cam ? ' on' : ''), title: 'Câmera', 'aria-label': 'Câmera', onclick: toggleCam }, icon(V.cam ? 'i-cam-off' : 'i-cam')),
      el('button', { class: 'icon-btn' + (V.screen ? ' on' : ''), title: 'Compartilhar tela', 'aria-label': 'Compartilhar tela', onclick: toggleScreen }, icon('i-screen')),
      V.screen ? el('button', { class: 'icon-btn', title: 'Trocar tela', 'aria-label': 'Trocar tela', onclick: switchScreen }, icon('i-swap')) : null,
      V.screen ? el('button', { class: 'icon-btn q-btn', title: 'Qualidade da transmissão', 'aria-label': 'Qualidade da transmissão', onclick: openShareQuality }, 'HD') : null,
      el('button', { class: 'icon-btn', title: 'Configurar voz', 'aria-label': 'Configurar voz', onclick: openVoiceSettings }, icon('i-gear')))));
}
function renderMeBar() {
  const me = st.profiles.get(st.uid) || st.me;
  $('#meBar').replaceChildren(
    el('div', { class: 'who', role: 'button', tabindex: '0', onclick: () => openProfile(st.uid) }, avatarEl(me, 34, { dot: true, speak: true }),
      el('div', { class: 't' }, el('b', {}, nameNode(me, me.display_name)), el('small', { text: me.status || '@' + me.username }))),
    el('button', { class: 'icon-btn', title: 'Configurações', 'aria-label': 'Configurações', onclick: () => openSettings() }, icon('i-gear')));
}
function renderMembers() {
  // nas conversas privadas não aparece a lista de quem está online (como no Discord)
  const ap = $('#app'); if (ap) { ap.classList.toggle('dm-mode', st.mode === 'dms'); if (st.mode === 'dms') ap.classList.remove('show-members'); }
  const sv = st.mode === 'server' ? curServer() : null;
  const owner = sv && !sv.is_main ? serverOwner(sv) : null;
  const all = (sv ? serverMembers(sv) : members()).slice().sort((a, b) => a.display_name.localeCompare(b.display_name, 'pt-BR'));
  const on = all.filter(p => st.online.has(p.id)), off = all.filter(p => !st.online.has(p.id));
  const row = p => el('button', { class: 'mem' + (st.online.has(p.id) ? '' : ' off'), 'data-cu': p.id, onclick: () => openProfile(p.id) }, avatarEl(p, 32, { dot: true }),
    el('div', { class: 't' }, el('b', {}, nameNode(p, p.display_name, sv ? userColor(p.id, sv.id) : null), owner ? (p.id === owner ? el('span', { class: 'crown', title: 'Dono do servidor', text: ' ♛' }) : null) : p.role === 'admin' ? el('span', { class: 'crown', title: 'Administração', text: ' ♛' }) : null), p.status ? el('small', { text: p.status }) : null));
  const bot = el('button', { class: 'mem', onclick: () => openProfile('kaka') }, avatarEl(KAKA, 32), el('div', { class: 't' }, el('b', {}, 'Kaká ', el('span', { class: 'bot-tag', text: 'BOT' })), el('small', { text: KAKA.status })));
  const kids = [el('div', { class: 'cat' }, 'Bots — 1'), bot];
  let rest = on;
  if (sv) for (const r of serverRoles(sv.id)) {
    const inRole = rest.filter(p => (topRole(p.id, sv.id) || {}).id === r.id);
    if (!inRole.length) continue;
    rest = rest.filter(p => !inRole.includes(p));
    kids.push(el('div', { class: 'cat role-cat' }, el('span', {}, el('span', { class: 'role-dot', style: `--rc:${r.color}` }), `${r.name} — ${inRole.length}`)), ...inRole.map(row));
  }
  if (rest.length) kids.push(el('div', { class: 'cat' }, `Online — ${rest.length}`), ...rest.map(row));
  if (off.length) kids.push(el('div', { class: 'cat' }, `Offline — ${off.length}`), ...off.map(row));
  $('#members').replaceChildren(...kids);
}

/* ---------------- views ---------------- */
function setView(v) {
  if (!v || (v.kind !== 'dm' && v.kind !== 'kaka' && v.kind !== 'friends' && !st.channels.some(c => c.id === v.id))) { v = firstChannel(); }
  if (!v) v = { kind: 'friends', id: 'all' }; // ainda sem servidor: começa em Amigos (como no Discord)
  if (st.me && st.me.welcomed === false && v.kind !== 'kaka') { toast('Leia e aceite as regrinhas da Kaká primeiro.'); v = { kind: 'kaka', id: 'kaka' }; }
  st.view = v; st.unread.delete(vkey(v)); st.mentions.delete(vkey(v)); st.dmCount.delete(vkey(v));
  $('#app').classList.remove('show-nav');
  st.mode = (v.kind === 'dm' || v.kind === 'kaka' || v.kind === 'friends') ? 'dms' : 'server';
  if (st.mode === 'server') { const ch = st.channels.find(c => c.id === v.id); if (ch) { st.server = ch.server_id; st.lastView[ch.server_id] = v; } }
  renderAll(); renderMain(); updateTitle(); renderMini(); trackWatch();
}
function topBar(...mid) {
  return el('header', { class: 'top' },
    el('button', { class: 'icon-btn menu', 'aria-label': 'Abrir menu', onclick: () => $('#app').classList.add('show-nav') }, icon('i-menu')),
    ...mid,
    st.mode === 'dms' ? null : el('button', { class: 'icon-btn', title: 'Membros', 'aria-label': 'Membros', onclick: toggleMembers }, icon('i-users')));
}
function toggleMembers() { const a = $('#app'); if (innerWidth > 1100) a.classList.toggle('no-members'); else a.classList.toggle('show-members'); }

function renderMain() {
  const main = $('#main'), v = st.view;
  if (!v) return main.replaceChildren(topBar(el('h1', { text: "Xodó'S" })), el('div', { class: 'empty' }, el('b', { text: 'Bem-vindo(a) ♥' }), 'Escolha um canal ao lado.'));
  if (v.kind === 'room') return renderRoom();
  if (v.kind === 'kaka') return renderKaka();
  if (v.kind === 'friends') return renderFriends();
  let title, topic = null, placeholder, callBtn = null, dmBar = null;
  if (v.kind === 'channel') {
    const c = st.channels.find(x => x.id === v.id); if (!c) return setView(firstChannel());
    title = el('h1', {}, icon('i-hash'), c.name); topic = el('div', { class: 'topic', text: c.topic }); placeholder = 'Conversar em #' + c.name;
  } else {
    const t = st.threads.find(x => x.id === v.id); if (!t) { st.view = null; return renderMain(); }
    const p = st.profiles.get(otherOf(t));
    title = el('h1', {}, avatarEl(p, 24), p ? p.display_name : 'Conversa'); placeholder = 'Mensagem para ' + (p ? p.display_name : '');
    topic = el('div', { class: 'topic' }, el('span', { class: 'e2e' }, icon('i-lock'), 'Criptografada de ponta a ponta. Só vocês dois conseguem ler.'));
    callBtn = el('button', { class: 'icon-btn call-btn', title: 'Ligar para ' + (p ? p.display_name : ''), 'aria-label': 'Ligar', onclick: () => callDm(t.id) }, icon('i-phone'));
    dmBar = el('div', { class: 'dm-call', id: 'dmCall', 'data-tid': t.id, hidden: true });
  }
  const feed = el('div', { class: 'feed', id: 'feed' });
  main.replaceChildren(topBar(title, topic, callBtn), ...(dmBar ? [dmBar] : []), feed, composer(v, placeholder));
  if (dmBar) drawDmCall();
  ensureMessages(v).then(() => { if (st.view === v) renderFeed(true); });
  feed.append(el('div', { class: 'empty', text: 'Carregando…' }));
}
function firstChannel(sid) { sid = sid || st.server; const list = serverChannels(sid); const c = list.find(x => x.kind === 'text') || list[0] || st.channels.find(x => x.kind === 'text'); return c ? { kind: c.kind === 'voice' ? 'room' : 'channel', id: c.id } : null; }

/* ---------------- mensagens ---------------- */
async function fetchPage(v, before) {
  const table = v.kind === 'dm' ? 'dm_messages' : 'messages', col = v.kind === 'dm' ? 'thread_id' : 'channel_id';
  let q = sb.from(table).select('*').eq(col, v.id).order('created_at', { ascending: false }).limit(50);
  if (before) q = q.lt('created_at', before);
  const { data, error } = await q; if (error) { toast('Erro ao carregar mensagens.'); return []; }
  return (data || []).reverse();
}
async function ensureMessages(v) {
  const k = vkey(v); if (st.msgs.has(k)) return;
  const list = await fetchPage(v); st.msgs.set(k, { list, hasMore: list.length === 50 });
}
async function loadOlder() {
  const v = st.view, box = st.msgs.get(vkey(v)); if (!box || !box.list.length) return;
  const older = await fetchPage(v, box.list[0].created_at);
  box.list = older.concat(box.list); box.hasMore = older.length === 50;
  const feed = $('#feed'), h = feed.scrollHeight; renderFeed(false); feed.scrollTop = feed.scrollHeight - h;
}
function authorOf(m) { return m.author_id || m.sender_id; }
function renderFeed(toBottom) {
  const feed = $('#feed'); if (!feed) return;
  const box = st.msgs.get(vkey(st.view)); if (!box) return;
  const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 120;
  const kids = [];
  if (box.hasMore) kids.push(el('button', { class: 'btn small ghost older', text: 'Carregar mensagens antigas', onclick: loadOlder }));
  if (!box.list.length) kids.push(el('div', { class: 'empty' }, el('b', { text: st.view.kind === 'dm' ? 'Comecem a conversa' : 'Nada por aqui ainda' }),
    st.view.kind === 'dm' ? 'O que vocês escreverem aqui fica embaralhado no servidor. Só vocês dois conseguem ler.' : 'Mande a primeira mensagem.'));
  box.list.forEach((m, i) => kids.push(msgEl(m, box.list[i - 1])));
  feed.replaceChildren(...kids);
  if (toBottom || nearBottom) feed.scrollTop = feed.scrollHeight;
}
function appendMessage(m) {
  const feed = $('#feed'), box = st.msgs.get(vkey(st.view)); if (!feed || !box) return;
  const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 160;
  if (box.list.length === 1) return renderFeed(true);
  feed.append(msgEl(m, box.list[box.list.length - 2]));
  if (nearBottom || authorOf(m) === st.uid) feed.scrollTop = feed.scrollHeight;
}
function msgEl(m, prev) {
  const uid = authorOf(m), p = st.profiles.get(uid), dm = !!m.thread_id;
  if (m.kind === 'join') return joinEl(m);
  const replyId = dm ? null : m.reply_to;
  const first = !!replyId || !prev || prev.kind === 'join' || authorOf(prev) !== uid || new Date(m.created_at) - new Date(prev.created_at) > 5 * 60e3;
  const row = el('div', { class: 'msg' + (first ? ' first' : '') + (replyId ? ' has-reply' : ''), 'data-id': m.id });
  if (replyId) row.append(replyRefEl(replyId, false, null));
  if (!dm && uid !== st.uid && repliesToMe(m)) row.classList.add('mentioned');
  if (first) row.append(el('div', { 'data-cu': uid, onclick: () => openProfile(uid) }, avatarEl(p, 42)), el('div', { class: 'meta' },
    el('b', { 'data-cu': uid, onclick: () => openProfile(uid) }, nameNode(p, p ? p.display_name : 'Alguém que saiu', dm ? nameColor(uid) : userColor(uid, (serverOf(m.channel_id) || {}).id))),
    el('time', { text: fmtTime(m.created_at), datetime: m.created_at })));
  const body = el('div', { class: 'body' }), media = el('div', { class: 'media' });
  const fill = (text, imgUrlPromise, gif) => {
    row._text = text || '';
    if (text) body.replaceChildren(...richText(text, dm ? null : serverOf(m.channel_id), uid)); else body.remove();
    if (text && uid !== st.uid && mentionsMe(text, dm ? null : serverOf(m.channel_id), uid)) row.classList.add('mentioned');
    if (gif) media.append(imgEl(Promise.resolve(gif)));
    if (imgUrlPromise) media.append(imgEl(imgUrlPromise));
    if (!gif && !imgUrlPromise) media.remove();
  };
  row.append(body, media);
  if (!dm) fill(m.content, m.attachment_path ? signedUrl('media', m.attachment_path) : null, m.gif_url);
  else {
    body.classList.add('locked'); body.textContent = 'Destrancando…';
    const t = st.threads.find(x => x.id === m.thread_id);
    decryptDm(m, t).then(obj => {
      if (!obj) { body.textContent = '🔒 Esta mensagem foi trancada com chaves antigas e não pode mais ser lida.'; media.remove(); return; }
      body.classList.remove('locked');
      if (obj.r && !row.querySelector('.reply-ref')) { row.classList.add('has-reply'); row.prepend(replyRefEl(obj.r, true, t)); if (!row.classList.contains('first')) { row.classList.add('first'); row.insertBefore(el('div', { class: 'meta' }, el('b', { text: p ? p.display_name : '', style: `color:${nameColor(uid)}` }), el('time', { text: fmtTime(m.created_at) })), body); row.insertBefore(el('div', { onclick: () => openProfile(uid) }, avatarEl(p, 42)), row.querySelector('.meta')); } }
      fill(obj.t, obj.att ? dmAttachmentUrl(obj.att, t, m) : null, obj.gif);
    });
  }
  const canDelete = uid === st.uid || (!dm && canModerate(serverOf(m.channel_id)));
  row._ctx = () => msgActs(m, row, uid, canDelete);
  let lp;
  row.addEventListener('touchstart', e => {
    if (e.target.closest('a, img, button')) return;
    lp = setTimeout(() => { lp = null; row.classList.add('pressed'); if (navigator.vibrate) navigator.vibrate(12); msgSheet(m, row, uid, canDelete); }, 450);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(ev => row.addEventListener(ev, () => clearTimeout(lp), { passive: true }));
  const tools = el('div', { class: 'tools' }, el('button', { class: 'reply-btn', title: 'Responder', 'aria-label': 'Responder', onclick: () => startReply(m) }, icon('i-reply'), el('span', { text: 'Responder' })));
  if (canDelete) {
    const del = el('button', { title: 'Apagar mensagem', 'aria-label': 'Apagar mensagem' }, icon('i-trash'), el('span', { text: 'Apagar' }));
    del.onclick = async () => {
      if (!del.dataset.sure) { del.dataset.sure = '1'; del.lastChild.textContent = 'Apagar mesmo?'; setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.lastChild.textContent = 'Apagar'; } }, 3500); return; }
      del.disabled = true; deleteMessage(m);
    };
    tools.append(del);
  }
  row.append(tools);
  return row;
}
function joinEl(m) {
  const p = st.profiles.get(m.author_id), name = p ? p.display_name : 'Alguém';
  const row = el('div', { class: 'msg first join', 'data-id': m.id },
    el('div', { onclick: () => openProfile('kaka') }, avatarEl(KAKA, 42)),
    el('div', { class: 'meta' }, el('b', { text: 'Kaká', style: 'color:var(--lilac)', onclick: () => openProfile('kaka') }), el('span', { class: 'bot-tag', text: 'BOT' }), el('time', { text: fmtTime(m.created_at) })),
    el('div', { class: 'body' }, '🌸 ', el('b', { class: 'join-name', 'data-cu': m.author_id, text: name, onclick: () => openProfile(m.author_id) }), ' acabou de chegar no Xodó\'S! Deem oi!'));
  if (m.author_id !== st.uid && p) row.append(el('div', { class: 'media' }, el('button', { class: 'btn small', onclick: async e => {
    const b = e.currentTarget; b.disabled = true;
    try { await sendMessage({ kind: 'channel', id: m.channel_id }, `Oi, ${name}! Seja bem-vinde 💖`, null, null); } catch { b.disabled = false; toast('Não deu para mandar.'); }
  } }, 'Dar oi 👋')));
  if (m.author_id === st.uid || st.adminUnlocked) {
    const del = el('button', { title: 'Apagar aviso', 'aria-label': 'Apagar aviso' }, icon('i-trash'), el('span', { text: 'Apagar' }));
    del.onclick = () => deleteMessage(m);
    row.append(el('div', { class: 'tools' }, del));
  }
  return row;
}
function imgEl(urlPromise) {
  const ph = el('div', { class: 'ph', text: 'Carregando imagem…' });
  urlPromise.then(u => {
    if (!u) return ph.textContent = 'Imagem indisponível';
    const img = el('img', { src: u, alt: 'Imagem enviada', loading: 'lazy', onclick: () => lightbox(u) });
    img.onload = () => { const f = $('#feed'); if (f && f.scrollHeight - f.scrollTop - f.clientHeight < 400) f.scrollTop = f.scrollHeight; };
    ph.replaceWith(img);
  });
  return ph;
}
function lightbox(u) { const lb = el('div', { class: 'lightbox', onclick: () => lb.remove() }, el('img', { src: u, alt: '' })); document.body.append(lb); }

async function deleteMessage(m) {
  const dm = !!m.thread_id;
  if (m.attachment_path) { const { error } = await sb.storage.from(dm ? 'dm' : 'media').remove([m.attachment_path]); if (error) return toast('Não deu para apagar a imagem. Tente de novo.'); }
  const { error } = await sb.from(dm ? 'dm_messages' : 'messages').delete().eq('id', m.id);
  if (error) return toast('Não deu para apagar a mensagem.');
  removeMessage(m.id);
}
function removeMessage(id) {
  for (const [k, box] of st.msgs) { const i = box.list.findIndex(x => x.id === id); if (i >= 0) { box.list.splice(i, 1); st.plain.delete(id); if (k === vkey(st.view)) renderFeed(false); } }
}

/* conversas privadas cifradas */
async function decryptDm(m, t) {
  if (st.plain.has(m.id)) return st.plain.get(m.id);
  if (!t) return null;
  const mine = m.sender_id === st.uid;
  const key = await dmKey(t.id, mine ? m.sender_key_id : m.recipient_key_id, mine ? m.recipient_key_id : m.sender_key_id);
  if (!key) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(m.iv) }, key, unb64(m.ciphertext));
    const obj = JSON.parse(td.decode(pt)); st.plain.set(m.id, obj); return obj;
  } catch { return null; }
}
const blobCache = new Map();
function dmAttachmentUrl(att, t, m) {
  if (blobCache.has(att.path)) return blobCache.get(att.path);
  const p = (async () => {
    const mine = m.sender_id === st.uid;
    const key = await dmKey(t.id, mine ? m.sender_key_id : m.recipient_key_id, mine ? m.recipient_key_id : m.sender_key_id);
    const { data } = await sb.storage.from('dm').download(att.path); if (!data || !key) return null;
    const buf = new Uint8Array(await data.arrayBuffer());
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
    return URL.createObjectURL(new Blob([pt], { type: IMG_TYPES.includes(att.mime) ? att.mime : 'image/png' }));
  })().catch(() => null);
  blobCache.set(att.path, p); return p;
}


/* ---------------- responder mensagens ---------------- */
const refCache = new Map();
function findLoaded(id) { for (const box of st.msgs.values()) { const m = box.list.find(x => x.id === id); if (m) return m; } return null; }
async function getRef(id, dm, thread) {
  const hit = findLoaded(id); if (hit) return hit;
  if (!refCache.has(id)) refCache.set(id, (async () => {
    const { data } = await sb.from(dm ? 'dm_messages' : 'messages').select('*').eq('id', id).maybeSingle();
    return data || null;
  })().catch(() => null));
  return refCache.get(id);
}
async function refSnippet(r, dm, thread) {
  if (!r) return { uid: null, text: 'Mensagem apagada' };
  let text = r.content || '', gif = r.gif_url, att = r.attachment_path;
  if (dm) { const o = await decryptDm(r, thread); if (!o) return { uid: r.sender_id, text: '🔒 Mensagem trancada' }; text = o.t || ''; gif = o.gif; att = o.att; }
  if (r.kind === 'join') text = 'chegou no Xodó\'S';
  return { uid: authorOf(r), text: text ? text.replace(/\s+/g, ' ').slice(0, 120) : att ? '📷 Imagem' : gif ? '🎞️ GIF' : '' };
}
function replyRefEl(id, dm, thread) {
  const box = el('button', { class: 'reply-ref', type: 'button', title: 'Ir para a mensagem original' }, el('span', { class: 'reply-line', 'aria-hidden': 'true' }), el('span', { class: 'muted', text: 'Carregando…' }));
  box.onclick = () => jumpTo(id);
  getRef(id, dm, thread).then(r => refSnippet(r, dm, thread)).then(sn => {
    const p = sn.uid && st.profiles.get(sn.uid);
    box.replaceChildren(el('span', { class: 'reply-line', 'aria-hidden': 'true' }), p ? avatarEl(p, 16) : null,
      p ? el('b', { text: p.display_name, style: `color:${userColor(sn.uid, (serverOf(st.view && st.view.id) || {}).id)}` }) : null,
      el('span', { class: 'reply-text', text: sn.text }));
  });
  return box;
}
function jumpTo(id) {
  const node = document.querySelector(`#feed [data-id="${CSS.escape(id)}"]`);
  if (!node) return toast('Essa mensagem é mais antiga. Toque em "Carregar mensagens antigas" lá em cima.');
  node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  node.classList.remove('flash'); void node.offsetWidth; node.classList.add('flash');
}
function startReply(m) {
  if (!st.composer || !st.view || vkey(st.view) !== (m.thread_id ? 'd:' + m.thread_id : 'c:' + m.channel_id)) return;
  st.composer.setReply(m);
}
function repliesToMe(m) {
  const r = m.reply_to ? findLoaded(m.reply_to) : null;
  return !!r && authorOf(r) === st.uid;
}

/* ---------------- escrever ---------------- */
function composer(v, placeholder) {
  let file = null, replyTo = null;
  const ta = el('textarea', { rows: '1', placeholder, 'aria-label': placeholder, maxlength: '4000' });
  const fileIn = el('input', { type: 'file', accept: IMG_TYPES.join(','), hidden: true });
  const prev = el('div', { class: 'preview-att', hidden: true });
  const replyBar = el('div', { class: 'reply-bar', hidden: true });
  const setReply = m => {
    replyTo = m || null; replyBar.hidden = !replyTo;
    if (replyTo) { const who = st.profiles.get(authorOf(replyTo)); replyBar.replaceChildren(el('span', {}, 'Respondendo a ', el('b', { text: who ? who.display_name : 'alguém' })), el('button', { class: 'icon-btn', 'aria-label': 'Cancelar resposta', onclick: () => setReply(null) }, icon('i-x'))); ta.focus(); }
  };
  st.composer = { setReply };
  const sendBtn = el('button', { class: 'icon-btn', title: 'Enviar', 'aria-label': 'Enviar' }, icon('i-send'));
  const setFile = f => {
    if (f && !checkImage(f, 8)) return;
    file = f || null; prev.hidden = !file;
    if (file) { const u = URL.createObjectURL(file); prev.replaceChildren(el('img', { src: u, alt: '' }), el('span', { class: 'muted', style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis', text: file.name }),
      el('button', { class: 'icon-btn', 'aria-label': 'Tirar imagem', onclick: () => setFile(null) }, icon('i-x'))); }
  };
  const send = async (gif) => {
    const text = ta.value.trim();
    if (!text && !file && !gif) return;
    sendBtn.disabled = true;
    try {
      await sendMessage(v, text, gif ? null : file, gif || null, replyTo ? replyTo.id : null);
      setReply(null);
      if (!gif) { ta.value = ''; setFile(null); ta.style.height = ''; }
    } catch (e) { console.error(e); toast(e.userMsg || 'Não deu para enviar. Tente de novo.'); }
    sendBtn.disabled = false; ta.focus();
  };
  ta.addEventListener('keydown', e => { if (e.key === 'Escape' && replyTo && ta.dataset.mpOpen !== '1') { setReply(null); return; } if (ta.dataset.mpOpen === '1') return; if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'; });
  ta.addEventListener('paste', e => { const f = [...(e.clipboardData && e.clipboardData.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); setFile(f); } });
  fileIn.onchange = () => { setFile(fileIn.files[0]); fileIn.value = ''; };
  sendBtn.onclick = () => send();
  const wrap = el('div', { class: 'composer' }, replyBar, prev, el('div', { class: 'cbox' },
    el('button', { class: 'icon-btn', title: 'Enviar foto ou GIF do aparelho', 'aria-label': 'Enviar foto', onclick: () => fileIn.click() }, icon('i-image')),
    ta,
    el('button', { class: 'icon-btn', title: 'Buscar GIF', 'aria-label': 'Buscar GIF', onclick: () => gifPicker(wrap, url => send(url)) }, el('span', { class: 'gif-tag', text: 'GIF' })),
    sendBtn), fileIn);
  mentionPicker(ta, wrap, v);
  const main = $('#main');
  main.ondragover = e => { e.preventDefault(); };
  main.ondrop = e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/')); if (f) setFile(f); };
  return wrap;
}
async function sendMessage(v, text, file, gif, replyTo) {
  if (v.kind !== 'dm') {
    let path = null;
    if (file) { path = `${st.uid}/${uuid()}.${extOf(file)}`; const { error } = await sb.storage.from('media').upload(path, file, { contentType: file.type }); if (error) throw error; }
    const { data, error } = await sb.from('messages').insert({ channel_id: v.id, author_id: st.uid, content: text, attachment_path: path, gif_url: gif, reply_to: replyTo || null }).select().single();
    if (error) { if (path) sb.storage.from('media').remove([path]); throw error; }
    addIncoming(data);
    return;
  }
  const t = st.threads.find(x => x.id === v.id), other = st.profiles.get(otherOf(t));
  if (!other || !other.current_key_id) { const e = new Error('nokey'); e.userMsg = 'Essa pessoa ainda não terminou de configurar a conta.'; throw e; }
  const key = await dmKey(t.id, st.priv.keyId, other.current_key_id);
  if (!key) { const e = new Error('key'); e.userMsg = 'Não deu para criar a chave desta conversa.'; throw e; }
  const payload = { t: text };
  if (replyTo) payload.r = replyTo;
  let path = null;
  if (gif) payload.gif = gif;
  if (file) {
    const iv = rand(12), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await file.arrayBuffer());
    path = `${t.id}/${st.uid}/${uuid()}`;
    const { error } = await sb.storage.from('dm').upload(path, new Blob([iv, ct], { type: 'application/octet-stream' }), { contentType: 'application/octet-stream' });
    if (error) throw error;
    payload.att = { path, mime: file.type };
  }
  const iv = rand(12), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(payload)));
  const { data, error } = await sb.from('dm_messages').insert({ thread_id: t.id, sender_id: st.uid, sender_key_id: st.priv.keyId, recipient_key_id: other.current_key_id,
    iv: b64(iv), ciphertext: b64(ct), attachment_path: path }).select().single();
  if (error) { if (path) sb.storage.from('dm').remove([path]); throw error; }
  st.plain.set(data.id, payload);
  addIncoming(data);
}
// app do Windows: aviso perto do relógio quando chega DM/menção com o app escondido ou sem foco
function deskNotify(m, v, kind) {
  if (!window.xodosDesktop || typeof window.xodosDesktop.notify !== 'function' || (document.hasFocus() && !document.hidden)) return;
  const who = nameOf(authorOf(m));
  const ch = m.channel_id && st.channels.find(c => c.id === m.channel_id);
  const txt = m.thread_id ? 'Te mandou uma mensagem' : String(m.content || '').replace(/\s+/g, ' ').trim() || 'Mandou um anexo';
  try { window.xodosDesktop.notify({ title: kind === 'dm' ? who : who + (ch ? ' em #' + ch.name : ''), body: txt, view: v }); } catch {}
}
function addIncoming(m) {
  const v = m.thread_id ? { kind: 'dm', id: m.thread_id } : { kind: 'channel', id: m.channel_id }, k = vkey(v);
  const box = st.msgs.get(k);
  if (box) { if (box.list.some(x => x.id === m.id)) return; box.list.push(m); }
  const mine = authorOf(m) === st.uid, sv = m.channel_id ? serverOf(m.channel_id) : null;
  const pingKind = mine || m.kind === 'join' ? null : m.thread_id ? 'dm' : (mentionsMe(m.content, sv, m.author_id) || repliesToMe(m)) ? 'mention' : 'all';
  if (pingKind === 'dm' || pingKind === 'mention') deskNotify(m, v, pingKind);
  if (k === vkey(st.view)) {
    if (box) appendMessage(m);
    if (st.view.kind === 'room' && !V.chatOpen && !mine) { V.chatUnread++; updateChatBadge(); msgPing(pingKind === 'all' ? 'all' : pingKind); }
    else if (pingKind && (document.hidden || !document.hasFocus())) msgPing(pingKind); // conversa aberta, mas o app está em segundo plano
  }
  else if (!mine) {
    st.unread.add(k);
    if (m.thread_id) st.dmCount.set(k, (st.dmCount.get(k) || 0) + 1);
    if (m.thread_id) { const t = st.threads.find(x => x.id === m.thread_id); if (t) t.last_at = m.created_at || new Date().toISOString(); }
    if (pingKind === 'mention' && m.channel_id) st.mentions.set(k, (st.mentions.get(k) || 0) + 1);
    if (pingKind) msgPing(pingKind);
    renderRail(); renderSide(); updateTitle();
  }
}

/* ---------------- joguinho: I'm Not Extinct + medalha no perfil ---------------- */
function medalOf(p) {
  const d = p && p.medals && p.medals.dino; if (!d || !d.lv) return null;
  const mm = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  const tip = "I'm Not Extinct · " + (d.n || 1) + (d.n > 1 ? ' partidas' : ' partida') + (d.w ? ' · ' + d.w + (d.w > 1 ? ' vitórias' : ' vitória') : '') + (d.best ? ' · melhor tempo ' + mm(d.best) : '');
  return d.lv >= 2 ? { lv: 2, label: '🦖 Não Extinto', tip } : { lv: 1, label: '🦕 Sobrevivente', tip };
}
function openGame() {
  if (document.querySelector('.game-ov')) return;
  const fr = el('iframe', { src: 'jogos/naoextinto.html', title: "I'm Not Extinct", allow: 'fullscreen; autoplay; gamepad' });
  const close = () => { ov.remove(); removeEventListener('message', onMsg); };
  const md = medalOf(st.me);
  const ov = el('div', { class: 'game-ov', role: 'dialog', 'aria-label': "I'm Not Extinct" },
    el('div', { class: 'game-head' }, el('b', { text: "🦖 I'm Not Extinct" }),
      el('span', { class: 'game-hint', text: md ? 'Sua medalha: ' + md.label : 'Termine uma partida e ganhe uma medalha no perfil' }),
      el('button', { class: 'icon-btn', 'aria-label': 'Fechar o jogo', title: 'Fechar', onclick: close }, icon('i-x'))), fr);
  const onMsg = e => { if (e.source === fr.contentWindow && e.origin === location.origin && e.data && e.data.xodos === 'jogo' && e.data.ev === 'end') gameReward(e.data).then(() => { const m = medalOf(st.me); if (m) ov.querySelector('.game-hint').textContent = 'Sua medalha: ' + m.label; }); };
  addEventListener('message', onMsg);
  document.body.append(ov); fr.focus();
}
async function gameReward(r) {
  const old = (st.me.medals && st.me.medals.dino) || {}, win = !!r.win;
  const d = { lv: Math.max(old.lv || 0, win ? 2 : 1), n: Math.min((old.n || 0) + 1, 1e6), w: Math.min((old.w || 0) + (win ? 1 : 0), 1e6), best: Math.max(old.best || 0, Math.min(Math.floor(+r.t) || 0, 86400)) };
  const medals = { ...(st.me.medals || {}), dino: d };
  try { await updateMe({ medals }); st.profiles.set(st.uid, Object.assign(st.profiles.get(st.uid) || {}, { medals })); }
  catch (e) { console.warn('medalha', e); return toast('Não consegui salvar sua medalha agora.'); }
  if (!old.lv) { toast("Você ganhou a medalha 🦕 Sobrevivente! Ela já aparece no seu perfil."); chime([523, 659, 784]); }
  else if (old.lv < 2 && d.lv === 2) { toast('Medalha nova: 🦖 Não Extinto! Você venceu uma partida!'); chime([523, 659, 784, 1046]); }
}

/* GIFs (GIPHY) */
function gifPicker(anchor, onPick) {
  const old = anchor.querySelector('.gif-pop'); if (old) return old.remove();
  if (!st.giphyKey) return toast(isAdmin() ? 'Coloque a chave do GIPHY no painel de administração (aba GIFs).' : 'A busca de GIFs ainda não foi ativada pela administração.');
  const q = el('input', { class: 'input', placeholder: 'Buscar GIFs', 'aria-label': 'Buscar GIFs' });
  const grid = el('div', { class: 'gif-grid' });
  const pop = el('div', { class: 'gif-pop' }, el('div', { class: 'head' }, q, el('button', { class: 'icon-btn', 'aria-label': 'Fechar', onclick: () => pop.remove() }, icon('i-x'))), grid, el('div', { class: 'foot', text: 'GIFs do GIPHY' }));
  let timer, seq = 0;
  const load = async () => {
    const my = ++seq, term = q.value.trim();
    const url = `https://api.giphy.com/v1/gifs/${term ? 'search' : 'trending'}?api_key=${encodeURIComponent(st.giphyKey)}&limit=30&rating=pg-13&lang=pt${term ? '&q=' + encodeURIComponent(term) : ''}`;
    try {
      const r = await fetch(url, { referrerPolicy: 'no-referrer' }); const j = await r.json(); if (my !== seq) return;
      const items = (j.data || []).map(g => { const send = g.images && g.images.fixed_height && g.images.fixed_height.url, pv = g.images && (g.images.fixed_width_downsampled || g.images.fixed_width); return send && pv ? { send, pv: pv.url, title: g.title } : null; }).filter(Boolean);
      grid.replaceChildren(...items.map(g => el('button', { title: g.title, onclick: () => { pop.remove(); onPick(g.send.split('?')[0]); } }, el('img', { src: g.pv, alt: g.title || 'GIF', loading: 'lazy' }))));
      if (!items.length) grid.replaceChildren(el('p', { class: 'muted', text: 'Nenhum GIF encontrado.' }));
    } catch { grid.replaceChildren(el('p', { class: 'muted', text: 'Não deu para buscar GIFs agora.' })); }
  };
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(load, 350); };
  anchor.append(pop); q.focus(); load();
}



/* ---------------- celular: folha de ações, gestos ---------------- */
const lbl = t => el('span', { class: 'lbl', text: t });
const isTouch = () => matchMedia('(hover: none)').matches;
function actionSheet(preview, actions, onClose) {
  const close = () => { ov.remove(); onClose && onClose(); };
  const ov = el('div', { class: 'overlay sheet-ov', onclick: e => { if (e.target === ov) close(); } },
    el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
      preview ? el('div', { class: 'preview', text: preview }) : null,
      ...actions.map(a => el('button', { class: 'sheet-btn' + (a.danger ? ' danger' : ''), onclick: () => { close(); a.run(); } }, a.icon ? icon(a.icon) : null, a.label)),
      el('button', { class: 'sheet-btn cancel', text: 'Cancelar', onclick: close })));
  document.body.append(ov);
}
function msgSheet(m, row, uid, canDelete) {
  actionSheet(row._text ? '“' + row._text.slice(0, 80) + '”' : null, msgActs(m, row, uid, canDelete), () => row.classList.remove('pressed'));
}
function msgActs(m, row, uid, canDelete) {
  const acts = [];
  acts.push({ label: 'Responder', icon: 'i-reply', run: () => startReply(m) });
  if (row._text) acts.push({ label: 'Copiar texto', icon: 'i-chat', run: () => copyText(row._text) });
  if (uid !== 'kaka') acts.push({ label: 'Ver perfil de ' + nameOf(uid), icon: 'i-users', run: () => openProfile(uid) });
  if (canDelete) acts.push({ label: 'Apagar mensagem', icon: 'i-trash', danger: true, run: () =>
    actionSheet('Apagar para todo mundo? Não dá para desfazer.', [{ label: 'Sim, apagar', icon: 'i-trash', danger: true, run: () => deleteMessage(m) }]) });
  return acts;
}
/* menu do botão direito (igual ao Discord): em pessoas e mensagens */
function ctxMenu(x, y, title, acts) {
  closeCtx();
  const box = el('div', { class: 'ctx-menu', role: 'menu' }, title ? el('div', { class: 'ctx-title', text: title }) : null,
    ...acts.map(a => a === '-' ? el('div', { class: 'ctx-sep' }) : el('button', { class: 'ctx-item' + (a.danger ? ' danger' : ''), role: 'menuitem', onclick: () => { closeCtx(); a.run(); } }, a.icon ? icon(a.icon) : null, el('span', { text: a.label }))));
  document.body.append(box);
  const r = box.getBoundingClientRect();
  box.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px';
  box.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
  const first = box.querySelector('.ctx-item'); if (first) first.focus({ preventScroll: true });
}
function closeCtx() { document.querySelectorAll('.ctx-menu').forEach(b => b.remove()); }
document.addEventListener('pointerdown', e => { if (!e.target.closest('.ctx-menu')) closeCtx(); }, true);
document.addEventListener('keydown', e => {
  const box = document.querySelector('.ctx-menu'); if (!box) return;
  if (e.key === 'Escape') { e.preventDefault(); closeCtx(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const it = [...box.querySelectorAll('.ctx-item')], i = it.indexOf(document.activeElement); it[(i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length].focus(); }
});
addEventListener('resize', closeCtx); addEventListener('blur', closeCtx);
document.addEventListener('scroll', closeCtx, true);
function mentionUser(uid) {
  const p = st.profiles.get(uid), ta = document.querySelector('.composer textarea'); if (!p || !ta) return;
  const add = (ta.value && !/\s$/.test(ta.value) ? ' ' : '') + '@' + p.username + ' ';
  ta.value += add; ta.dispatchEvent(new Event('input')); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
}
function userActs(uid) {
  const p = st.profiles.get(uid); if (!p) return [];
  const acts = [{ label: 'Perfil', icon: 'i-users', run: () => openProfile(uid) }];
  if (uid === st.uid) acts.push({ label: 'Editar perfil', icon: 'i-gear', run: () => openSettings('perfil') });
  else {
    const t = st.threads.find(x => otherOf(x) === uid), inDm = st.view && st.view.kind === 'dm' && t && st.view.id === t.id;
    if (!inDm) acts.push({ label: 'Mandar mensagem', icon: 'i-chat', run: () => startDm(uid) });
    acts.push(V.room && t && V.room === 'dm:' + t.id
      ? { label: 'Abrir a ligação', icon: 'i-phone', run: () => setView({ kind: 'dm', id: t.id }) }
      : { label: 'Ligar', icon: 'i-phone', run: async () => { const id = await startDm(uid); if (id) callDm(id); } });
    if (V.room && st.presence[uid] && st.presence[uid].room === V.room) acts.push({ label: 'Volume de ' + p.display_name, icon: 'i-speaker', run: () => volumeSheet(uid, 'user') });
    acts.push(...friendActs(uid));
  }
  if (document.querySelector('.composer textarea')) acts.push({ label: 'Mencionar', icon: 'i-reply', run: () => mentionUser(uid) });
  acts.push('-', { label: 'Copiar nome de usuário', icon: 'i-chat', run: () => copyText('@' + p.username) });
  return acts;
}
document.addEventListener('contextmenu', e => {
  if (e.target.closest('input, textarea, [contenteditable], a[href], video, .ctx-menu')) return;
  const u = e.target.closest('[data-cu], [data-speak-tile]');
  const uid = u && (u.dataset.cu || u.dataset.speakTile);
  if (uid && uid !== 'kaka' && st.profiles.get(uid)) { e.preventDefault(); return ctxMenu(e.clientX, e.clientY, nameOf(uid), userActs(uid)); }
  const row = e.target.closest('.msg');
  if (row && row._ctx && !matchMedia('(hover: none)').matches) { if (getSelection && String(getSelection()).trim()) return; e.preventDefault(); ctxMenu(e.clientX, e.clientY, null, row._ctx()); }
});
function setupSwipe() {
  let x0 = null, y0 = 0, t0 = 0;
  document.addEventListener('touchstart', e => {
    if (innerWidth > 1100 || e.touches.length > 1 || e.target.closest('.gif-pop, .overlay, .lightbox, video, textarea')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (x0 == null) return;
    const t = e.changedTouches[0]; if (!t) { x0 = null; return; } const dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * .6 || Date.now() - t0 > 700) return;
    const app = $('#app'); if (!app) return;
    if (dx > 0) { if (app.classList.contains('show-members')) app.classList.remove('show-members'); else if (innerWidth <= 760) app.classList.add('show-nav'); }
    else { if (app.classList.contains('show-nav')) app.classList.remove('show-nav'); else app.classList.add('show-members'); }
  }, { passive: true });
}

/* ---------------- Kaká, a bot de boas-vindas ---------------- */
function renderKaka() {
  const accepted = !!st.me.welcomed;
  const when = st.me.created_at || new Date().toISOString();
  const head = () => el('div', { class: 'meta' }, el('b', { text: 'Kaká', style: 'color:var(--lilac)', onclick: () => openProfile('kaka') }),
    el('span', { class: 'bot-tag', text: 'BOT' }), el('time', { text: fmtTime(when) }));
  const nome = (st.me.display_name || '').split(' ')[0];
  const rule = (emoji, title, text) => el('li', {}, el('span', { class: 'rule-emoji', 'aria-hidden': 'true', text: emoji }), el('div', {}, el('b', { text: title }), text ? el('span', { text: text }) : null));
  const card = el('article', { class: 'welcome' },
    el('div', { class: 'welcome-top' }, el('span', { class: 'sparkle', 'aria-hidden': 'true', text: '✦ ♡ ✦' }),
      el('h2', { text: 'Oie, seja bem-vinde, xodozin! 💖' }), el('p', { class: 'welcome-sub', text: 'Esse é o meu aplicativo, feito com muito carinho.' })),
    el('p', { text: 'Eu criei ele porque queria um lugar onde as pessoas que eu gosto se sentissem acolhidas e livres ' },
      el('i', { text: '(nem tanto, cuidado 👀)' }), '.'),
    el('p', { class: 'welcome-love', text: 'Então, se você tá aqui, é porque eu gosto muito de você. 🥹' }),
    el('h3', { text: 'Regrinhas da casa' }),
    el('ol', { class: 'rules' },
      rule('🤫', 'O que acontece no Xodó\'S fica no Xodó\'S.', 'Nada de vazar conversa.'),
      rule('🚫', 'NÃO USE ESSE SITE PARA O MAL, PELO AMOR.', ''),
      rule('🤝', 'Respeite todo mundo.', 'Brincar com os amigos pode, desrespeitar não.')),
    el('p', { class: 'welcome-sign' }, 'Com carinho, ', el('b', { text: 'Mafer' }), ' 💌'));
  const kids = [
    el('div', { class: 'msg first' }, el('div', { onclick: () => openProfile('kaka') }, avatarEl(KAKA, 42)), head(),
      el('div', { class: 'body', text: `Oie${nome ? ', ' + nome : ''}! Eu sou a Kaká 🌸 Sou a assistente aqui do Xodó'S e vim te entregar um recadinho da dona da casa:` }),
      el('div', { class: 'media' }, card))
  ];
  if (accepted) {
    const main = mainServer();
    kids.push(el('div', { class: 'msg' }, el('div', { class: 'body', text: 'Agora fica à vontade, a casa é sua. Quer começar por onde?' }),
      el('div', { class: 'media kaka-actions' },
        el('button', { class: 'btn', onclick: () => openSettings('perfil') }, 'Montar meu perfil'),
        main ? el('button', { class: 'btn', onclick: () => setView(firstChannel(main.id)) }, 'Ir para o #geral') : el('button', { class: 'btn', onclick: () => setView({ kind: 'friends', id: 'add' }) }, 'Adicionar amigos'),
        el('button', { class: 'btn', onclick: installApp }, 'Instalar o app'))));
  }
  const bottom = accepted
    ? el('div', { class: 'composer' }, el('div', { class: 'cbox kaka-note', text: 'A Kaká só entrega recados, não dá para responder aqui.' }))
    : el('div', { class: 'composer' }, el('div', { class: 'accept-box' },
        el('p', { text: 'Para entrar na casa, confirme que leu as regrinhas:' }),
        el('button', { class: 'btn primary accept-btn', onclick: acceptRules }, 'Li e concordo com as regras')));
  $('#main').replaceChildren(
    topBar(el('h1', {}, avatarEl(KAKA, 24), 'Kaká', el('span', { class: 'bot-tag', text: 'BOT' })), el('div', { class: 'topic', text: 'Recadinhos com carinho 🌸' })),
    el('div', { class: 'feed', id: 'kakaFeed' }, ...kids), bottom);
  if (accepted) { const f = $('#kakaFeed'); f.scrollTop = f.scrollHeight; }
}
async function acceptRules(e) {
  const b = e.currentTarget; busy(b, true, 'Entrando…');
  const { error } = await sb.rpc('mark_welcomed');
  if (error) { busy(b, false, 'Li e concordo com as regras'); return toast('Não deu para confirmar. Tente de novo.'); }
  st.me.welcomed = true;
  heartBurst(); chime([784, 988, 1319]);
  renderKaka();
}
function heartBurst() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = el('div', { class: 'burst', 'aria-hidden': 'true' });
  const H = ['💗', '💖', '💕', '🩷', '💞'];
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 220;
    box.append(el('span', { text: H[i % H.length], style: `--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d - 60}px;--r:${(Math.random() * 80 - 40) | 0}deg;animation-delay:${(Math.random() * 120) | 0}ms` }));
  }
  document.body.append(box); setTimeout(() => box.remove(), 1600);
}

/* ---------------- modais ---------------- */
function modal(title, body, opts = {}) {
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); opts.onClose && opts.onClose(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const ov = el('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } },
    el('div', { class: 'modal' + (opts.wide ? ' wide' : '') + (opts.bare ? ' bare' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      el('div', { class: 'modal-head' }, el('h2', { text: title }), el('button', { class: 'icon-btn', 'aria-label': 'Fechar', onclick: close }, icon('i-x'))),
      el('div', { class: 'modal-body' }, body)));
  document.addEventListener('keydown', onKey); document.body.append(ov);
  return close;
}
function profileCard(p, opts = {}) {
  const sty = styleOf(p), themed = !!(sty.p && sty.a);
  const banner = el('div', { class: 'pc-banner' });
  if (p.banner_path) signedUrl('profiles', p.banner_path).then(u => { if (u) banner.append(el('img', { src: u, alt: '' })); });
  else if (themed) banner.style.background = `linear-gradient(135deg, ${sty.p}, color-mix(in srgb, ${sty.p} 70%, ${sty.a}))`;
  const section = (title, ...kids) => el('div', { class: 'pc-sec' }, el('h4', { text: title }), ...kids);
  const badges = [];
  if (p.role === 'admin') badges.push(el('span', { class: 'pc-badge', title: 'Administração do Xodó\'S', text: '♛ Admin' }));
  if (p.bot) badges.push(el('span', { class: 'bot-tag', text: 'BOT' }));
  const md = medalOf(p); if (md) badges.push(el('span', { class: 'pc-medal lv' + md.lv, title: md.tip, text: md.label }));
  // perfil com cores: o texto fica escuro em cores clarinhas e branco em cores escuras (como no Discord)
  const lum = h => { const n = parseInt(h.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const lightCard = themed && (lum(sty.p) + lum(sty.a)) / 2 > .32;
  // botão na cor do perfil: a cor de destaque, ajustada para aparecer bem em cima do cartão
  const mix = (h, to, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(h.substr(i, 2), 16) * (1 - t) + parseInt(to.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
  let btn = themed ? sty.a : null;
  if (btn && lightCard && lum(btn) > .3) btn = mix(btn, '#000000', .38);
  if (btn && !lightCard && lum(btn) < .06) btn = mix(btn, '#ffffff', .3);
  const btnFg = btn && lum(btn) > .42 ? '#1c0d1c' : '#ffffff';
  return el('div', { class: 'pcard2' + (themed ? ' themed ' + (lightCard ? 'tone-light' : 'tone-dark') : ''), style: themed ? `--tp:${sty.p};--ta:${sty.a};--btn:${btn};--btn-fg:${btnFg}` : null },
    banner,
    el('div', { class: 'pc-top' }, el('div', { class: 'pc-av' }, avatarEl(p, 92, { dot: true })),
      p.status ? el('div', { class: 'pc-bubble', title: 'Status' }, el('span', { text: p.status })) : null,
      badges.length ? el('div', { class: 'pc-badges' }, ...badges) : null),
    el('div', { class: 'pc-body' },
      el('div', { class: 'pc-name' }, el('span', { class: 'pname', text: p.display_name || '—', style: nameStyle(p, p.bot || !p.id ? null : userColor(p.id, st.mode === 'server' && curServer() ? curServer().id : null)) })),
      el('div', { class: 'pc-user' }, el('span', { text: '@' + (p.username || '') }), p.pronouns ? el('span', { class: 'pc-pron', text: p.pronouns }) : null),
      p.song_path ? el('div', { class: 'pc-song' + (opts.song ? '' : ' idle') }, opts.song ? opts.song.btn : el('span', { class: 'pc-song-ic', text: '🎵' }), el('span', { class: 'pc-song-t', text: p.song_title || 'Música do perfil' }), el('span', { class: 'pc-eq', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'))) : null,
      opts.acts || null,
      p.bio ? section('Sobre mim', el('div', { class: 'pc-bio', text: p.bio })) : null,
      p.created_at ? section('Membro desde', el('div', { class: 'pc-since', text: '🎀 ' + new Date(p.created_at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }) })) : null,
      ...(opts.extra || [])),
    fxLayer(sty.fx));
}
function openProfile(uid) {
  const ap = $('#app'); if (ap) ap.classList.remove('show-members');
  const p = profileOf(uid); if (!p) return;
  let close;
  // botões no jeitinho do Discord: logo abaixo do nome, compactos
  const main = p.bot
    ? el('button', { class: 'btn primary', onclick: () => { close(); setView({ kind: 'kaka', id: 'kaka' }); } }, icon('i-chat'), 'Ler o recado')
    : uid === st.uid
    ? el('button', { class: 'btn primary', onclick: () => { close(); openSettings(); } }, icon('i-gear'), 'Editar perfil')
    : el('button', { class: 'btn primary', onclick: async () => { close(); startDm(uid); } }, icon('i-chat'), 'Mensagem');
  const more = [];
  if (!p.bot) more.push({ label: 'Copiar nome de usuário', icon: 'i-reply', run: () => copyText('@' + p.username) });
  if (!p.bot && uid !== st.uid) more.push(...friendActs(uid).map(a => ({ ...a, run: () => { close(); a.run(); } })));
  if (!p.bot && uid !== st.uid && V.room && st.presence[uid] && st.presence[uid].room === V.room) more.push({ label: 'Volume de ' + p.display_name, icon: 'i-speaker', run: () => { close(); volumeSheet(uid, 'user'); } });
  const acts = el('div', { class: 'pc-acts2' }, main,
    !p.bot ? el('button', { class: 'pc-ibtn', title: 'Copiar @' + p.username, 'aria-label': 'Copiar nome de usuário', onclick: () => copyText('@' + p.username) }, el('b', { text: '@' })) : null,
    !p.bot && uid !== st.uid ? friendChip(uid) : null,
    more.length > 1 ? el('button', { class: 'pc-ibtn', title: 'Mais opções', 'aria-label': 'Mais opções', onclick: () => actionSheet(p.display_name, more) }, el('b', { text: '⋯' })) : null);
  const sv = st.mode === 'server' ? curServer() : null;
  let rolesBox = null;
  if (sv && !p.bot && serverMembers(sv).some(x => x.id === uid)) {
    const editable = canManage(sv);
    const draw = () => {
      const list = editable ? serverRoles(sv.id) : rolesOf(uid, sv.id);
      rolesBox.replaceChildren(el('h4', { text: 'Cargos em ' + sv.name }),
        el('div', { class: 'role-chips' }, list.length ? list.map(r => {
          const has = rolesOf(uid, sv.id).some(x => x.id === r.id);
          return el(editable ? 'button' : 'span', { class: 'role-chip' + (has ? ' on' : ''), style: `--rc:${r.color}`, title: editable ? (has ? 'Tirar cargo' : 'Dar cargo') : null,
            onclick: editable ? async () => { const { error } = await sb.rpc('set_member_role', { role: r.id, uid, give: !has }); if (error) return toast(sv.is_main ? 'Destrave o painel da administração pelo email antes (no escudo).' : 'Não deu para mudar o cargo.'); await loadRoles(); draw(); renderMembers(); } : null },
            el('span', { class: 'role-dot' }), r.name, r.can_manage ? ' 🛡️' : '');
        }) : el('span', { class: 'muted', style: 'font-size:13px', text: editable ? 'Nenhum cargo criado ainda. Crie em Configurações do servidor → Cargos.' : 'Sem cargos.' })),
        editable && list.length ? el('small', { class: 'muted', text: 'Toque num cargo para dar ou tirar.' }) : null);
    };
    rolesBox = el('div', { class: 'pc-sec' }); draw();
  }
  const song = p.song_path ? profileSong(p) : null;
  const card = profileCard(p, { acts, extra: [rolesBox], song });
  if (song) song.attach(card.querySelector('.pc-song'));
  close = modal(p.display_name, card, { bare: true, onClose: () => song && song.stop() });
}
// YouTube: link → id e tempo de início
function ytParse(v) {
  const t = String(v || '').trim(); let u; try { u = new URL(/^https?:/i.test(t) ? t : 'https://' + t); } catch { return null; }
  const h = u.hostname.replace(/^(www|m|music)\./, ''); let id = null;
  if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/) || [])[1];
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const tt = u.searchParams.get('t') || u.searchParams.get('start') || ''; let start = 0;
  const m = String(tt).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/); if (m) start = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return { id, start: Math.min(start, 3600) };
}
const YT_ORIGIN = 'https://www.youtube-nocookie.com';
function ytPlayer(id, start, { auto = false, vol = 35, onState, onError, onTitle } = {}) {
  const src = `${YT_ORIGIN}/embed/${id}?enablejsapi=1&controls=0&playsinline=1&rel=0&modestbranding=1&loop=1&playlist=${id}&mute=1${auto ? '&autoplay=1' : ''}${start ? '&start=' + start : ''}&origin=${encodeURIComponent(location.origin)}`;
  const fr = el('iframe', { class: 'yt-frame', src, title: 'Música do YouTube', allow: 'autoplay; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin' });
  let ready = false, want = auto ? 'play' : null, dead = false;
  const cmd = (func, args = []) => { try { fr.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), YT_ORIGIN); } catch {} };
  const go = () => { if (want === 'play') { cmd('unMute'); cmd('setVolume', [vol]); cmd('playVideo'); } else if (want === 'pause') cmd('pauseVideo'); };
  const onMsg = e => {
    if (e.origin !== YT_ORIGIN || e.source !== fr.contentWindow) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (d.event === 'onReady') { ready = true; go(); }
    else if (d.event === 'onStateChange') onState && onState(d.info === 1);
    else if (d.event === 'onError') onError && onError(d.info);
    else if (d.event === 'infoDelivery' && d.info) { if (d.info.playerState != null) onState && onState(d.info.playerState === 1); if (d.info.videoData && d.info.videoData.title) onTitle && onTitle(d.info.videoData.title); }
  };
  addEventListener('message', onMsg);
  fr.addEventListener('load', () => { const hi = () => { try { fr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT_ORIGIN); } catch {} }; hi(); setTimeout(hi, 400); setTimeout(hi, 1200); });
  return {
    el: fr,
    play() { want = 'play'; if (ready) go(); },
    pause() { want = 'pause'; if (ready) go(); },
    destroy() { if (dead) return; dead = true; removeEventListener('message', onMsg); cmd('pauseVideo'); fr.remove(); }
  };
}
// Spotify: link → "sp:track/ID" (também álbum, playlist e episódio de podcast)
const songIsLink = v => /^(yt|sp):/.test(String(v || ''));
function spParse(v) {
  const t = String(v || '').trim();
  let m = t.match(/^spotify:(track|album|playlist|episode):([A-Za-z0-9]{22})$/);
  if (!m) { let u; try { u = new URL(/^https?:/i.test(t) ? t : 'https://' + t); } catch { return null; } if (u.hostname !== 'open.spotify.com') return null; m = u.pathname.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode)\/([A-Za-z0-9]{22})/); }
  return m ? { kind: m[1], id: m[2] } : null;
}
const SP_ORIGIN = 'https://open.spotify.com';
function spPlayer(path, start, { auto = false, onState } = {}) {
  const [kind, id] = String(path).split('/'), big = kind === 'album' || kind === 'playlist';
  const fr = el('iframe', { class: 'sp-frame' + (big ? ' big' : ''), src: `${SP_ORIGIN}/embed/${kind}/${id}?utm_source=generator`, title: 'Música do Spotify', allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin' });
  let dead = false, seeked = !start;
  const cmd = o => { try { fr.contentWindow.postMessage(o, SP_ORIGIN); } catch {} };
  const onMsg = e => {
    if (e.origin !== SP_ORIGIN || e.source !== fr.contentWindow) return;
    const d = e.data || {};
    if (d.type === 'ready' && auto) cmd({ command: 'play' });
    else if (d.type === 'playback_update' && d.payload) {
      const playing = !d.payload.isPaused; onState && onState(playing);
      if (playing && !seeked && kind === 'track') { seeked = true; cmd({ command: 'seek', timestamp: start }); }
    }
  };
  addEventListener('message', onMsg);
  return { el: fr, destroy() { if (dead) return; dead = true; removeEventListener('message', onMsg); cmd({ command: 'pause' }); fr.remove(); } };
}
function profileSp(p) {
  let box = null, sp = null;
  return {
    btn: null,
    attach(el_) { box = el_; if (!box) return; sp = spPlayer(String(p.song_path).slice(3), +p.song_start || 0, { auto: songAuto(), onState: v => box.classList.toggle('playing', v) }); box.classList.add('sp'); box.replaceChildren(sp.el); },
    stop() { sp && sp.destroy(); }
  };
}
// música do perfil: começa baixinho quando alguém abre o cartão e para ao fechar
const songAuto = () => { try { return localStorage.getItem('xodos-song-auto') !== 'off'; } catch { return true; } };
function profileSong(p) {
  if (String(p.song_path).startsWith('yt:')) return profileYt(p);
  if (String(p.song_path).startsWith('sp:')) return profileSp(p);
  let a = null, box = null, fadeT = null, dead = false;
  const target = () => V.room ? .12 : .35; // em chamada fica bem baixinho pra não atrapalhar a conversa
  const btn = el('button', { class: 'pc-song-btn', 'aria-label': 'Tocar música', title: 'Tocar / pausar', onclick: () => a && !a.paused ? pause() : play() }, el('span', { text: '▶' }));
  const mark = on => { if (box) box.classList.toggle('playing', on); btn.firstChild.textContent = on ? '❚❚' : '▶'; btn.setAttribute('aria-label', on ? 'Pausar música' : 'Tocar música'); };
  const fade = (to, ms, done) => { clearInterval(fadeT); const from = a.volume, t0 = performance.now(); fadeT = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / ms); a.volume = from + (to - from) * k; if (k >= 1) { clearInterval(fadeT); done && done(); } }, 40); };
  const load = async () => {
    if (a) return a;
    const u = await signedUrl('profiles', p.song_path); if (!u || dead) return null;
    a = new Audio(u); a.preload = 'auto'; a.loop = true; a.volume = 0;
    a.addEventListener('loadedmetadata', () => { const s0 = +p.song_start || 0; if (s0 && s0 < a.duration) a.currentTime = s0; }, { once: true });
    a.addEventListener('pause', () => mark(false)); a.addEventListener('playing', () => mark(true));
    return a;
  };
  async function play() { const x = await load(); if (!x || dead) return; x.play().then(() => fade(target(), 1200)).catch(() => mark(false)); }
  function pause() { if (a) fade(0, 300, () => a.pause()); }
  return {
    btn,
    attach(el_) { box = el_; if (songAuto()) play(); },
    stop() { dead = true; if (a) fade(0, 350, () => { a.pause(); a.removeAttribute('src'); a.load(); }); }
  };
}
function profileYt(p) {
  const id = String(p.song_path).slice(3); let box = null, on = false, yt = null;
  const btn = el('button', { class: 'pc-song-btn', 'aria-label': 'Tocar música', title: 'Tocar / pausar', onclick: () => on ? yt.pause() : yt.play() }, el('span', { text: '▶' }));
  const mark = v => { on = v; if (box) box.classList.toggle('playing', v); btn.firstChild.textContent = v ? '❚❚' : '▶'; btn.setAttribute('aria-label', v ? 'Pausar música' : 'Tocar música'); };
  return {
    btn,
    attach(el_) {
      box = el_; if (!box) return;
      yt = ytPlayer(id, +p.song_start || 0, { auto: songAuto(), vol: V.room ? 12 : 35, onState: mark, onError: () => { mark(false); box.classList.add('yt-err'); box.querySelector('.pc-song-t').textContent = 'Esse vídeo não deixa tocar fora do YouTube.'; } });
      box.classList.add('yt'); box.prepend(el('div', { class: 'yt-mini' }, yt.el));
    },
    stop() { yt && yt.destroy(); }
  };
}
const AUDIO_EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm', 'audio/flac': 'flac' };
const audioType = f => AUDIO_EXT[f.type] ? f.type : ({ mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm', flac: 'audio/flac' })[(f.name.split('.').pop() || '').toLowerCase()] || '';
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const parseMmss = v => { const m = String(v || '').trim().match(/^(\d{1,2})(?::(\d{1,2}))?$/); if (!m) return 0; return m[2] != null ? (+m[1]) * 60 + Math.min(59, +m[2]) : +m[1]; };

/* ---------------- amigos (igual ao Discord) ---------------- */
const friendRow = uid => st.friends.find(f => (f.user_a === uid && f.user_b === st.uid) || (f.user_b === uid && f.user_a === st.uid));
const friendState = uid => { const f = friendRow(uid); return !f ? 'none' : f.status === 'accepted' ? 'friend' : f.requester === st.uid ? 'sent' : 'incoming'; };
const friendOther = f => f.user_a === st.uid ? f.user_b : f.user_a;
const friendsIncoming = () => st.friends.filter(f => f.status === 'pending' && f.requester !== st.uid && st.profiles.get(friendOther(f)));
async function friendRequest(uid) {
  const { data, error } = await sb.rpc('friend_request', { other: uid });
  if (error) return toast('Não deu para mandar o pedido.');
  await loadFriends(); renderFriendsAll();
  toast(data === 'accepted' ? 'Agora vocês são amigos 💖' : 'Pedido de amizade enviado para ' + nameOf(uid));
}
async function friendRemove(uid, msg) {
  const { error } = await sb.rpc('friend_remove', { other: uid });
  if (error) return toast('Não deu, tente de novo.');
  await loadFriends(); renderFriendsAll(); if (msg) toast(msg);
}
function friendActs(uid) {
  const s = friendState(uid), n = nameOf(uid);
  if (s === 'none') return [{ label: 'Adicionar amigo', icon: 'i-plus', run: () => friendRequest(uid) }];
  if (s === 'incoming') return [{ label: 'Aceitar pedido de amizade', icon: 'i-plus', run: () => friendRequest(uid) }, { label: 'Recusar pedido', icon: 'i-x', run: () => friendRemove(uid, 'Pedido recusado') }];
  if (s === 'sent') return [{ label: 'Cancelar pedido de amizade', icon: 'i-x', run: () => friendRemove(uid, 'Pedido cancelado') }];
  return [{ label: 'Remover amizade', icon: 'i-x', danger: true, run: () => actionSheet('Remover ' + n + ' dos amigos?', [{ label: 'Sim, remover', icon: 'i-x', danger: true, run: () => friendRemove(uid, n + ' saiu da sua lista de amigos') }]) }];
}
function friendChip(uid) {
  const s = friendState(uid);
  const lab = { none: '+ Amigo', sent: 'Pedido enviado', incoming: 'Aceitar amizade', friend: '💖 Amigos' }[s];
  return el('button', { class: 'pc-fbtn fr-' + s, title: s === 'friend' ? 'Vocês são amigos' : lab, onclick: e => { e.stopPropagation(); if (s === 'none' || s === 'incoming') friendRequest(uid); else actionSheet(nameOf(uid), friendActs(uid)); } }, lab);
}
function renderFriendsAll() { renderRail(); renderSide(); if (st.view && st.view.kind === 'friends') renderFriends(); }
let frLastToast = 0;
async function onFriendChange(p) {
  const row = p.new && p.new.user_a ? p.new : null;
  const before = row ? friendState(friendOther(row)) : null;
  await Promise.all([loadFriends(), loadProfiles().catch(() => {})]);
  if (row && row.requester !== st.uid) {
    const other = friendOther(row), now = friendState(other);
    if (now === 'incoming' && before !== 'incoming' && Date.now() - frLastToast > 1500) { frLastToast = Date.now(); toast(nameOf(other) + ' quer ser sua amiga(o)! Veja em Amigos'); msgPing('dm'); }
  }
  if (row && row.requester === st.uid && row.status === 'accepted' && before === 'sent') toast(nameOf(friendOther(row)) + ' aceitou seu pedido de amizade!');
  renderFriendsAll();
}
function renderFriends() {
  const tab = st.view.id || 'online';
  const mk = f => st.profiles.get(friendOther(f));
  const accepted = st.friends.filter(f => f.status === 'accepted').map(mk).filter(Boolean).sort((a, b) => a.display_name.localeCompare(b.display_name, 'pt-BR'));
  const incoming = friendsIncoming().map(mk), sent = st.friends.filter(f => f.status === 'pending' && f.requester === st.uid).map(mk).filter(Boolean);
  const tabs = [['online', 'Online'], ['all', 'Todos'], ['pending', 'Pendentes' + (incoming.length ? ' ' + incoming.length : '')], ['add', innerWidth <= 760 ? 'Adicionar' : 'Adicionar amigo']];
  const tabBar = el('div', { class: 'fr-tabs', role: 'tablist' }, ...tabs.map(([k, l]) => el('button', { class: 'fr-tab' + (tab === k ? ' on' : '') + (k === 'add' ? ' add' : ''), role: 'tab', 'aria-selected': String(tab === k), onclick: () => setView({ kind: 'friends', id: k }) }, l)));
  const ib = (ic, title, run, cls = '') => el('button', { class: 'icon-btn fr-act ' + cls, title, 'aria-label': title, onclick: e => { e.stopPropagation(); run(); } }, typeof ic === 'string' && ic.startsWith('i-') ? icon(ic) : ic);
  const row = (p, sub, acts) => el('div', { class: 'fr-row', 'data-cu': p.id, role: 'button', tabindex: '0', onclick: () => openProfile(p.id) },
    avatarEl(p, 36, { dot: true }), el('div', { class: 't' }, el('b', {}, nameNode(p, p.display_name)), el('small', { text: sub })), el('div', { class: 'fr-acts' }, ...acts));
  const friendActsRow = p => [ib('i-chat', 'Mandar mensagem', () => startDm(p.id)), ib('i-phone', 'Ligar', async () => { const id = await startDm(p.id); if (id) callDm(id); }), ib(el('b', { text: '⋯' }), 'Mais opções', () => actionSheet(p.display_name, friendActs(p.id)))];
  const status = p => st.online.has(p.id) ? (p.status || 'Online') : 'Offline';
  const body = el('div', { class: 'fr-body' });
  if (!st.servers.length) body.append(el('div', { class: 'fr-hello' }, el('b', { text: 'Bem-vinde ao Xodó\'S!' }), el('span', { text: 'Você ainda não está em nenhum servidor. Quando alguém te adicionar, ele aparece na barrinha da esquerda. Enquanto isso, dá pra adicionar amigos pelo nome de usuário e conversar no privado.' })));
  const empty = (emoji, txt) => el('div', { class: 'empty fr-empty' }, el('div', { class: 'fr-emoji', text: emoji }), el('span', { text: txt }));
  if (tab === 'online' || tab === 'all') {
    const list = tab === 'online' ? accepted.filter(p => st.online.has(p.id)) : accepted;
    body.append(el('div', { class: 'cat' }, (tab === 'online' ? 'Online — ' : 'Todos os amigos — ') + list.length));
    if (list.length) list.forEach(p => body.append(row(p, status(p), friendActsRow(p))));
    else body.append(empty(tab === 'online' ? '🌙' : '🫂', tab === 'online' ? 'Nenhum amigo online agora.' : 'Você ainda não adicionou ninguém. Vá em "Adicionar amigo".'));
  } else if (tab === 'pending') {
    body.append(el('div', { class: 'cat' }, 'Pedidos recebidos — ' + incoming.length));
    incoming.forEach(p => body.append(row(p, 'Quer ser sua amiga(o)', [ib('✓', 'Aceitar', () => friendRequest(p.id), 'ok'), ib('i-x', 'Recusar', () => friendRemove(p.id, 'Pedido recusado'), 'no')])));
    body.append(el('div', { class: 'cat' }, 'Pedidos enviados — ' + sent.length));
    sent.forEach(p => body.append(row(p, 'Esperando resposta', [ib('i-x', 'Cancelar pedido', () => friendRemove(p.id, 'Pedido cancelado'), 'no')])));
    if (!incoming.length && !sent.length) body.append(empty('📭', 'Nenhum pedido pendente.'));
  } else {
    const inp = el('input', { type: 'text', placeholder: 'Digite o nome de usuário, ex.: @bia', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Nome de usuário' });
    const go = async () => {
      const q = inp.value.trim().replace(/^@/, '').toLowerCase(); if (!q) return;
      const { data, error } = await sb.rpc('friend_request_username', { uname: q });
      if (error) return toast('Não deu para mandar o pedido.');
      const msg = { not_found: 'Não achei ninguém com esse nome de usuário.', self: 'Essa é você!', friend: 'Vocês já são amigos.', sent: 'Você já mandou pedido para @' + q, pending: 'Pedido de amizade enviado para @' + q, accepted: 'Agora vocês são amigos 💖' }[data];
      toast(msg || 'Pronto!');
      if (data === 'pending' || data === 'accepted') { inp.value = ''; await Promise.all([loadFriends(), loadProfiles().catch(() => {})]); renderFriendsAll(); }
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    body.append(el('div', { class: 'fr-add' }, el('b', { text: 'Adicionar amigo' }), el('small', { class: 'muted', text: 'Digite o nome de usuário exato da pessoa (o que vem depois do @).' }),
      el('div', { class: 'fr-add-box' }, inp, el('button', { class: 'btn primary', onclick: go }, 'Enviar pedido'))));
    const sug = members().filter(p => p.id !== st.uid && friendState(p.id) === 'none').sort((a, b) => a.display_name.localeCompare(b.display_name, 'pt-BR'));
    if (sug.length) { body.append(el('div', { class: 'cat' }, 'Pessoas dos seus servidores — ' + sug.length)); sug.forEach(p => body.append(row(p, '@' + p.username, [el('button', { class: 'btn small primary', onclick: e => { e.stopPropagation(); friendRequest(p.id); } }, '+ Adicionar')]))); }
  }
  $('#main').replaceChildren(topBar(el('div', { class: 'frd-head' }, icon('i-users'), el('h1', { text: 'Amigos' })), tabBar), body);
}
async function startDm(uid) {
  const { data, error } = await sb.rpc('open_dm', { other: uid });
  if (error) return toast('Não deu para abrir a conversa.');
  if (!st.threads.some(t => t.id === data)) await loadThreads();
  setView({ kind: 'dm', id: data });
  return data;
}
function pickDmPerson() {
  let close;
  const list = members().filter(p => p.id !== st.uid).map(p => el('button', { class: 'mem', onclick: () => { close(); startDm(p.id); } }, avatarEl(p, 32, { dot: true }), el('div', { class: 't' }, el('b', { text: p.display_name }), el('small', { text: '@' + p.username }))));
  close = modal('Nova conversa', el('div', {}, list.length ? list : el('p', { class: 'muted', text: 'Ainda não tem mais ninguém por aqui.' })));
}

function openSettings(tab = 'perfil') {
  const body = el('div', { class: 'field', style: 'gap:16px' });
  const tabs = el('div', { class: 'tabs' });
  const show = t => { tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.t === t)); if (body.firstChild && body.firstChild._cleanup) body.firstChild._cleanup(); body.replaceChildren(t === 'perfil' ? profileEditor() : t === 'aparencia' ? themePanel() : t === 'voz' ? voicePanel() : t === 'novidades' ? newsPanel() : accountPanel()); };
  tabs.append(el('button', { 'data-t': 'perfil', text: 'Meu perfil', onclick: () => show('perfil') }), el('button', { 'data-t': 'aparencia', text: 'Aparência', onclick: () => show('aparencia') }), el('button', { 'data-t': 'voz', text: 'Voz e áudio', onclick: () => show('voz') }), el('button', { 'data-t': 'conta', text: 'Conta e segurança', onclick: () => show('conta') }), el('button', { 'data-t': 'novidades', class: newsUnseen() ? 'has-news' : '', text: 'Novidades', onclick: () => show('novidades') }));
  modal('Configurações', el('div', { class: 'field', style: 'gap:16px' }, tabs, body), { wide: true, onClose: () => { if (body.firstChild && body.firstChild._cleanup) body.firstChild._cleanup(); } });
  show(tab);
}
/* ---------------- novidades (patch notes) ---------------- */
// a mais nova fica em cima; ao publicar algo novo, é só acrescentar um bloco no começo da lista
const NEWS = [
  { id: 39, date: '15/12/2026', title: 'Efeitos do Olimpo', items: [
    ['🏛️', 'Efeitos de perfil dos 12 deuses e de Hades: raios de Zeus, penas de pavão de Hera, bolhas de Poseidon, chamas de Hefesto, almas azuis de Hades e muito mais'],
    ['✨', 'Cada efeito tem uma aura neon pulsando na cor do deus (e o de Zeus solta relâmpagos!)']] },
  { id: 38, date: '15/12/2026', title: 'Coleção Olimpo', items: [
    ['⚡', 'Molduras e enfeites neon dos 12 deuses do Olimpo e de Hades: Zeus, Hera, Poseidon, Deméter, Atena, Apolo, Ártemis, Ares, Afrodite, Hefesto, Hermes, Dionísio e Hades'],
    ['✨', 'Cada moldura tem coroa de folhas, medalhão com o símbolo do deus e brilhinhos que piscam no seu perfil'],
    ['🏛️', 'Escolha em Meu perfil → Coleção Olimpo, e combine a moldura com o enfeite do mesmo deus']] },
  { id: 37, date: '13/12/2026', title: 'Legenda e YouTube Premium no Assistir junto', items: [
    ['💬', 'Botão CC no player pra ligar ou desligar a legenda (cada um escolhe a sua)'],
    ['⭐', 'Tem YouTube Premium? No app do Windows, entre na sua conta do YouTube pelo Assistir junto e os vídeos vêm sem anúncios'],
    ['🌐', 'No navegador, se você já estiver logada(o) no YouTube, também vem sem anúncios']] },
  { id: 36, date: '13/12/2026', title: 'Assistir junto', items: [
    ['📺', 'Novo botão "Assistir junto" nas salas de voz e ligações: cole um link do YouTube e o vídeo toca sincronizado pra todo mundo'],
    ['🎬', 'Cada um assiste no próprio aparelho, com qualidade cheia, e não trava quando quem começou troca de janela'],
    ['⏯️', 'Qualquer um pode dar play, pausar, pular ou trocar o vídeo; o volume é só seu'],
    ['🪟', 'Saiu da sala pra outro canal? O vídeo continua numa janelinha no canto']] },
  { id: 35, date: '13/12/2026', title: 'Aviso de imagem parada', items: [
    ['🎮', 'Se a imagem da sua transmissão parar pra quem assiste (o jogo minimizou ao vir pro Xodó\'S), aparece um aviso explicando como resolver']] },
  { id: 34, date: '13/12/2026', title: 'Tela cheia que não fecha sozinha', items: [
    ['🖥️', 'Quem assiste uma transmissão em tela cheia não sai mais dela quando alguém entra na sala, muta ou quando quem transmite volta pro Xodó\'S']] },
  { id: 33, date: '13/12/2026', title: 'Spotify no perfil', items: [
    ['🎧', 'Agora dá pra colocar uma música do Spotify no perfil: vá em Meu perfil → Música do perfil → Spotify e cole o link'],
    ['💿', 'Também vale álbum, playlist ou episódio de podcast'],
    ['⏱️', 'Dá pra escolher em que parte a música começa'],
    ['🔓', 'Quem está logado no Spotify ouve a música inteira; quem não está ouve um trechinho de 30 segundos']] },
  { id: 32, date: '12/12/2026', title: 'App do Windows na bandeja', items: [
    ['🪟', 'Apertar o X não fecha mais o app: ele continua rodando do lado do relógio'],
    ['🖱️', 'Clique no ícone pra abrir de novo, ou com o botão direito pra sair de vez'],
    ['⚙️', 'Dá pra escolher abrir junto com o Windows e desligar a bandeja no menu do ícone'],
    ['🔔', 'Chegou mensagem privada ou menção com o app escondido? Aparece um aviso do Windows'],
  ] },
  { id: 31, date: '07/12/2026', title: 'Mais bonitinho no celular', items: [
    ['📱', 'Abas de amigos cabem certinho na tela'],
    ['✍️', 'Campo de adicionar amigo mais confortável de digitar'],
    ['✨', 'Aviso de novidades ocupa uma linha só, sem apertar o texto'],
  ] },
  { id: 30, date: '07/12/2026', title: 'Cada grupo no seu cantinho', items: [
    ['🏠', 'Quem chega no Xodó\'S começa sem servidor e entra quando alguém adiciona'],
    ['👀', 'Você só vê quem está nos mesmos servidores que você, seus amigos e quem já conversa com você no privado'],
    ['📨', 'Pra adicionar alguém de fora, use "Adicionar amigo" com o nome de usuário exato']] },
  { id: 29, date: '07/12/2026', title: 'Ligação no privado de cara nova', items: [
    ['📞', 'A ligação no privado ficou no estilo do Discord: fotos grandes no meio, tempo de ligação e botões redondos centralizados'],
    ['🔊', 'Dá pra aumentar ou baixar o volume da outra pessoa direto na ligação (até 200%), ou silenciar só pra você']] },
  { id: 28, date: '07/12/2026', title: 'Amigos 🫂', items: [
    ['🫂', 'Agora tem lista de amigos! Em Mensagens, toque em "Amigos" lá em cima'],
    ['📨', 'Adicione pelo nome de usuário, pela lista de pessoas, pelo perfil ou clicando com o botão direito em alguém'],
    ['🔔', 'Pedidos recebidos aparecem em "Pendentes", com aviso e o numerozinho vermelho'],
    ['💬', 'Na lista dá pra mandar mensagem ou ligar pro amigo com um clique']] },
  { id: 27, date: '07/12/2026', title: 'Apito e fotos de mensagem 🔔', items: [
    ['🔔', 'Novo som de mensagem: apita quando alguém te manda mensagem no privado ou te marca, mesmo com o app minimizado'],
    ['🖼️', 'Quem te mandou mensagem no privado aparece com a foto lá em cima, na barra dos servidores, com o número de mensagens (igual ao Discord)'],
    ['🎚️', 'Escolha quais sons quer em Configurações → Voz e áudio → Sons de notificação'],
    ['🎙️', 'Trocar de microfone no meio da call não deixa mais o som picotado']] },
  { id: 26, date: '07/12/2026', title: 'Botão direito 🖱️', items: [
    ['🖱️', 'Clique com o botão direito em alguém (lista de membros, nome ou foto no chat, conversas, ligação) pra ver o perfil, mandar mensagem, ligar, mencionar, ajustar o volume e copiar o nome'],
    ['💬', 'Botão direito numa mensagem: responder, copiar o texto ou apagar'],
    ['🎙️', 'Escolha o microfone pela setinha ▾ no painel "Voz conectada" ou clicando com o botão direito no microfone']] },
  { id: 25, date: '07/12/2026', title: 'Barras laterais ajustáveis ↔️', items: [
    ['↔️', 'Arraste a borda da lista de canais ou da lista de membros pra deixar mais larga ou mais estreita, igual ao Discord'],
    ['💾', 'O tamanho fica salvo'],
    ['🖱️', 'Dois cliques na borda voltam ao tamanho normal']] },
  { id: 24, date: '07/12/2026', title: 'Ligação no privado completa 🎥', items: [
    ['🎥', 'Agora dá pra ligar a câmera e compartilhar a tela nas ligações do privado'],
    ['🎙️', 'Os mesmos controles da sala de voz: escolher o microfone, apertar pra falar, som, qualidade da tela e configurações de áudio'],
    ['🔒', 'Continua só entre vocês dois']] },
  { id: 23, date: '07/12/2026', title: 'Qualidade da transmissão e cargos 📺', items: [
    ['📺', 'Ao transmitir a tela, escolha a resolução (480p, 720p, 1080p ou Original) e os FPS (15, 30 ou 60), igual ao Discord'],
    ['⚙️', 'Dá pra trocar a qualidade no meio da transmissão pelo botão HD'],
    ['👑', 'Na lista de membros, quem tem cargo aparece embaixo do cargo, e não mais em "Online"'],
    ['💖', 'Quem entra no Xodó\'S já cai no servidor principal com o cargo Xodó']] },
  { id: 22, date: '07/12/2026', title: 'Ligação no privado 📞', items: [
    ['📞', 'Agora dá pra ligar no privado! Toque no telefone lá em cima da conversa'],
    ['🔔', 'Quem recebe vê um aviso com Atender e Recusar, com sominho de chamada'],
    ['🔒', 'Só vocês dois entram na ligação']] },
  { id: 21, date: '07/12/2026', title: 'Volume mais forte 🔊', items: [
    ['🔊', 'Aumentar o volume de alguém acima de 100% agora funciona de verdade: em 200% fica bem mais alto (e sem estourar)'],
    ['🎚️', '"Volume das pessoas" em Voz e áudio agora vai até 200%']] },
  { id: 20, date: '07/12/2026', title: 'Tema Idol 💜', items: [
    ['💜', 'Tema novo "Idol": roxo, magenta e dourado, no estilo K/DA, com os 4 emblemas delas no fundo'],
    ['🎀', 'Decoração da foto: os 4 emblemas (espada, coração, flecha e cristal)']] },
  { id: 19, date: '07/12/2026', title: 'Tema salvo na conta 🎨', items: [
    ['🎨', 'O tema escolhido agora fica salvo na sua conta: não volta mais pro padrão quando você fecha o app'],
    ['💻', 'E vale em todo aparelho: escolheu no PC, aparece igual no celular']] },
  { id: 18, date: '07/12/2026', title: 'Privado mais reservado 🤫', items: [
    ['💬', 'Nas conversas privadas não aparece mais a lista de quem está online']] },
  { id: 17, date: '07/12/2026', title: 'Atalho agora é Ctrl+R ⌨️', items: [
    ['🔄', 'Pra recarregar o Xodó\'S agora é Ctrl+R (no Mac, Cmd+R), e ele volta pra sala de voz sozinho']] },
  { id: 16, date: '07/12/2026', title: 'Zoom na foto 🔍', items: [
    ['🔍', 'Ao trocar a foto de perfil, dá pra dar zoom e arrastar pra escolher a parte que aparece'],
    ['🖼️', 'Também tem o botão "Ajustar zoom" pra arrumar a foto que você já usa'],
    ['🎞️', 'Funciona com GIF também, sem perder a animação']] },
  { id: 15, date: '07/12/2026', title: 'Música no perfil 🎵', items: [
    ['🎶', 'Agora dá pra colocar uma música no seu perfil: ela toca baixinho quando alguém abre o seu cartão'],
    ['⏱️', 'Dá pra escolher em que parte a música começa (o refrão, por exemplo)'],
    ['🔕', 'Não quer ouvir as músicas dos outros? Desmarque "Tocar sozinho" em Meu perfil'],
    ['▶️', 'Também dá pra usar um link do YouTube: procure a música e cole o link']] },
  { id: 14, date: '06/12/2026', title: "Joguinho I'm Not Extinct 🦖", items: [
    ['🎮', "Tem um joguinho no Xodó'S! Toque no 🦖 na barra da esquerda pra jogar I'm Not Extinct"],
    ['🦕', 'Terminou uma partida? Ganha a medalha Sobrevivente no perfil'],
    ['🏆', 'Venceu uma partida? A medalha vira Não Extinto'],
    ['🛑', 'Os dinossaurinhos da moldura agora ficam paradinhos']] },
  { id: 13, date: '06/12/2026', title: 'Dinossaurinhos 🦕', items: [
    ['🖼️', 'Moldura nova "Dinossaurinhos" com os desenhinhos de aquarela: pescoçudo, pterossauro, estego e rex'],
    ['✨', 'Efeito do perfil "Dinos" com os dinossaurinhos passeando pelo cartão'],
    ['🎀', 'Decoração da foto: 7 dinossaurinhos pra escolher, até a mamãe com os ovinhos 🥚']] },
  { id: 12, date: '06/12/2026', title: 'Atalho Ctrl+R ⌨️', items: [
    ['🔄', 'Aperte Ctrl+R para recarregar o Xodó\'S, igual no Discord'],
    ['🎙️', 'Se você estava numa sala de voz, ele volta pra sala sozinho depois de recarregar']] },
  { id: 11, date: '06/12/2026', title: 'Lavanda & Mirtilo 🪻', items: [
    ['🖼️', 'Moldura nova "Lavanda & Mirtilo": raminho de lavanda, abelhinha e um gatinho-mirtilo espiando'],
    ['✨', 'Efeito do perfil "Lavanda" com florzinhas, abelhinhas e mirtilos flutuando'],
    ['🎀', 'Decoração da foto: abelhinha 🐝, mirtilo 🫐 e lavanda 🪻']] },
  { id: 10, date: '06/12/2026', title: 'Enfeites das estações 🎃', items: [
    ['🦋', 'Decoração da foto ganhou enfeites das 4 estações: borboleta e tulipa (primavera), sol e hibisco (verão), folhinha e abóbora (outono), floco e boneco de neve (inverno)']] },
  { id: 9, date: '06/12/2026', title: 'Fotos mais rápidas ⚡', items: [
    ['🖼️', 'As fotos de perfil aparecem bem mais rápido ao abrir o app'],
    ['📦', 'Foto nova fica levinha antes de enviar: sobe rapidinho e todo mundo vê na hora'],
    ['✅', 'Ao salvar o perfil, o botão mostra "Enviando a foto…" e depois "✓ Salvo!"']] },
  { id: 8, date: '06/12/2026', title: 'As 4 estações 🌸☀️🍂❄️', items: [
    ['🎨', 'Temas novos: Primavera, Verão, Outono e Inverno (em Configurações → Aparência)'],
    ['🖼️', 'Molduras da foto: coroa de flores com borboletas, sol e hibisco, folhas de outono com bolotinha, e gorro com cachecol'],
    ['✨', 'Efeitos no perfil: borboletas e pétalas, brilho de sol, folhas caindo e neve de inverno']] },
  { id: 7, date: '06/12/2026', title: 'Escolher o microfone 🎙️', items: [
    ['▾', 'Setinha ao lado do botão Microfone, na sala: escolha qual microfone usar sem sair da call'],
    ['🔊', 'Dali também dá para escolher por onde sai o som (fone ou caixinha)'],
    ['🔌', 'Se o microfone escolhido for desconectado, o app troca sozinho para o padrão']] },
  { id: 6, date: '06/12/2026', title: 'Perfil no estilo Discord', items: [
    ['🪪', 'Cartão de perfil novo: sem a caixa no meio, com o texto se ajustando às cores do perfil'],
    ['💬', 'Botões compactos logo abaixo do nome (Mensagem, @ e ⋯), na cor do perfil de cada um'],
    ['🖼️', 'Molduras da foto: neon, RGB gamer, arco-íris, corações, florzinhas, estrelas, oceano, neve, natal, gatinho, anjinho e diabinho'],
    ['✨', 'Efeitos animados no perfil: neve, corações, brilhos, pétalas, bolhas e estrelas'],
    ['🎨', 'O nome no perfil agora aparece com a mesma cor da lista de membros'],
    ['🔍', 'Sumiu o fiozinho colorido que aparecia em volta de algumas fotos'],
    ['📌', 'A mini-tela da transmissão pode ser arrastada para qualquer canto e mudar de tamanho'],
    ['📰', 'Esta aba de Novidades!']] },
  { id: 5, date: '06/12/2026', title: 'Temas novos 🎨', items: [
    ['🌊', 'Aqua Splash, Oceano, Lavanda, Menta, Pôr do sol e Meia-noite'],
    ['🎄', 'Natalino (de noite) e Natal de dia ☃️, com neve caindo, luzinhas e gorrinho do Papai Noel em todo mundo'],
    ['❄️', 'Dá para desligar a neve em Aparência, se preferir']] },
  { id: 4, date: '06/12/2026', title: 'Salas de voz melhores', items: [
    ['🔎', 'Modo destaque: clique numa pessoa ou numa tela para ela ficar grande no meio'],
    ['📺', 'Com transmissão, tudo cabe na janela: sem barrinha de rolagem e com a tela no formato certinho'],
    ['❌', 'Dá para fechar uma transmissão e abrir de novo depois, por uma faixinha com "Assistir"'],
    ['↕️', 'Quem administra o servidor pode trocar canais e salas de lugar (arrastando ou pelo ⇅)'],
    ['🔁', 'Se uma tela chegar preta, o app tenta de novo sozinho']] },
  { id: 3, date: '06/12/2026', title: 'App do Xodó\'S para Windows 💻', items: [
    ['🎮', 'Transmite só o som do jogo, sem as vozes da call nem do Discord'],
    ['🪶', 'Transmitir pesa menos no computador'],
    ['⬆️', 'O app se atualiza sozinho']] },
  { id: 2, date: '05/12/2026', title: 'Calls mais firmes', items: [
    ['📞', 'Entrar nas salas ficou bem mais confiável, e dá para ver quem está em call certinho'],
    ['📷', 'Câmera, chat da sala e "segure para falar"'],
    ['🔄', 'A voz reconecta sozinha se a internet piscar']] }
];
const newsSeen = () => { try { return +localStorage.getItem('xodos-news') || 0; } catch { return 0; } };
const newsUnseen = () => NEWS[0].id > newsSeen();
function markNewsSeen() { try { localStorage.setItem('xodos-news', String(NEWS[0].id)); } catch {} document.querySelectorAll('.has-news').forEach(x => x.classList.remove('has-news')); const b = document.querySelector('.news-bar'); if (b) b.remove(); }
function newsPanel() {
  const seen = newsSeen(); markNewsSeen();
  return el('div', { class: 'news' }, el('h3', { class: 'section-title', text: 'Novidades do Xodó\'S' }),
    ...NEWS.map(n => el('article', { class: 'news-item' + (n.id > seen ? ' new' : '') },
      el('div', { class: 'news-head' }, el('b', { text: n.title }), n.id > seen ? el('span', { class: 'news-new', text: 'NOVO' }) : null, el('time', { text: n.date })),
      el('ul', {}, ...n.items.map(([e, t]) => el('li', {}, el('span', { class: 'news-e', text: e }), el('span', { text: t })))))));
}
function newsNudge() {
  if (!newsUnseen() || (typeof kakaOpen !== 'undefined' && kakaOpen) || document.querySelector('.news-bar, .update-bar')) { if (newsUnseen()) setTimeout(newsNudge, 20000); return; }
  const bar = el('div', { class: 'update-bar news-bar', role: 'status' }, el('span', { text: 'Tem novidades no Xodó\'S!' }),
    el('button', { class: 'btn primary', text: 'Ver', onclick: () => { bar.remove(); openSettings('novidades'); } }),
    el('button', { class: 'icon-btn', 'aria-label': 'Depois', onclick: () => { bar.remove(); markNewsSeen(); } }, icon('i-x')));
  document.body.append(bar);
}
// deixa a foto leve antes de enviar (GIF animado fica como está): sobe rapidinho e todo mundo vê mais rápido
async function shrinkImage(file, max) {
  if (!file || file.type === 'image/gif' || !/^image\//.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 400e3) { bmp.close && bmp.close(); return file; }
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close && bmp.close();
    const blob = await new Promise(r => cv.toBlob(r, 'image/webp', .88)) || await new Promise(r => cv.toBlob(r, 'image/jpeg', .9));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.jpg'), { type: blob.type });
  } catch { return file; }
}
function profileEditor() {
  const me = st.profiles.get(st.uid);
  const draft = { ...me, style: { ...styleOf(me) } }; const files = { avatar: null, banner: null, song: null };
  const custom = el('div', { class: 'field', style: 'gap:14px' });
  const preview = el('div');
  const drawCard = () => {
    const p = { ...draft };
    const card = profileCard({ ...p, song_path: files.song ? 'novo' : p.song_path, avatar_path: files.avatar ? null : p.avatar_path, banner_path: files.banner ? null : p.banner_path });
    if (files.avatar) { const av = card.querySelector('.pc-av .av > span:first-child, .pc-av .av > .av-crop'); if (av) av.replaceWith(avImg(URL.createObjectURL(files.avatar), files.avatar.type === 'image/gif' ? cropOk(draft.style.ac) : null)); }
    if (files.banner) { const bn = card.querySelector('.pc-banner'); bn.style.background = ''; bn.append(el('img', { src: URL.createObjectURL(files.banner), alt: '' })); }
    preview.replaceChildren(card);
  };
  const refresh = () => { drawCard(); drawCustom(); };
  const mkMini = () => {
    const nm = draft.display_name || 'Seu nome';
    const fake = { ...me, ...draft, avatar_path: files.avatar ? null : draft.avatar_path, style: { ...draft.style } };
    return el('div', { class: 'mini-prev' }, avatarEl(fake, 38), el('div', { class: 't' }, el('div', {}, el('b', { text: nm, style: nameStyle(fake, colorFor(st.uid)) }), el('time', { text: ' Hoje' })), el('span', { text: 'É assim que eu apareço no chat' })));
  };
  const setS = (k, v) => { draft.style[k] = v; refresh(); };
  const colorIn = (k, label) => {
    const i = el('input', { type: 'color', value: draft.style[k] || '#FF3E96', 'aria-label': label, title: label });
    let raf = 0;
    i.oninput = () => { draft.style[k] = i.value; if (raf) return; raf = requestAnimationFrame(() => { raf = 0; drawCard(); const mp = custom.querySelector('.mini-prev'); if (mp) mp.replaceWith(mkMini()); }); };
    i.onchange = () => setS(k, i.value);
    return i;
  };
  const drawCustom = () => {
    const st_ = draft.style, nm = draft.display_name || 'Seu nome';
    const fake = { ...me, ...draft, avatar_path: files.avatar ? null : draft.avatar_path, style: { ...draft.style } };
    custom.replaceChildren(
      mkMini(),
      el('h3', { class: 'section-title', text: 'Cores do perfil' }),
      el('div', { class: 'swatches' }, ...PALETTES.map(([a, b]) => el('button', { type: 'button', class: 'pal' + (st_.p === a && st_.a === b ? ' on' : ''), style: `background:linear-gradient(135deg,${a},${b})`, 'aria-label': 'Paleta', onclick: () => { draft.style.p = a; draft.style.a = b; refresh(); } })),
        el('label', { class: 'pal-custom' }, 'Livre:', colorIn('p', 'Cor principal'), colorIn('a', 'Cor de destaque')),
        el('button', { type: 'button', class: 'btn small ghost', text: 'Sem cores', onclick: () => { draft.style.p = null; draft.style.a = null; refresh(); } })),
      el('h3', { class: 'section-title', text: 'Fonte do nome' }),
      el('div', { class: 'font-grid' }, ...Object.entries(FONTS).map(([k, f]) => { if (f.g) loadFont(k);
        return el('button', { type: 'button', class: 'font-opt' + (st_.font === k ? ' on' : ''), onclick: () => setS('font', k) },
          el('span', { class: 'fo-name', text: nm, style: f.fam ? `font-family:${f.fam};${f.size ? 'font-size:' + f.size + 'em;' : ''}${f.italic ? 'font-style:italic' : ''}` : '' }), el('small', { text: f.label })); })),
      el('h3', { class: 'section-title', text: 'Efeito do nome' }),
      el('div', { class: 'tabs' }, ...[['', 'Normal'], ['solid', 'Cor'], ['gradient', 'Degradê'], ['glow', 'Brilho neon']].map(([k, l]) => el('button', { type: 'button', class: st_.eff === k ? 'active' : '', text: l, onclick: () => setS('eff', k) }))),
      st_.eff ? el('div', { class: 'swatches' }, el('label', { class: 'pal-custom' }, st_.eff === 'gradient' ? 'Cores:' : 'Cor:', colorIn('c1', 'Cor 1'), st_.eff === 'gradient' ? colorIn('c2', 'Cor 2') : null),
        ...PALETTES.slice(0, 6).map(([a, b]) => el('button', { type: 'button', class: 'pal small', style: `background:${st_.eff === 'gradient' ? `linear-gradient(90deg,${a},${b})` : a}`, 'aria-label': 'Cores do nome', onclick: () => { draft.style.c1 = a; draft.style.c2 = b; refresh(); } }))) : null,
      el('h3', { class: 'section-title', text: 'Decoração da foto' }),
      el('div', { class: 'deco-grid' }, ...Object.entries(DECOS).filter(([, d]) => !d.g).map(([k, d]) => el('button', { type: 'button', class: 'deco-opt' + (st_.deco === k ? ' on' : ''), title: DECO_SEASON[k] || null, onclick: () => setS('deco', k) }, el('span', { class: 'deco-e' + (d.img ? ' deco-img dimg-' + d.img : ''), text: d.img ? '' : (d.e || '∅') }), el('small', { text: d.label }), DECO_SEASON[k] ? el('i', { class: 'deco-season', text: DECO_SEASON[k] }) : null))),
      el('h3', { class: 'section-title olimpo-title', text: 'Coleção Olimpo · enfeites' }),
      el('div', { class: 'deco-grid olimpo-grid' }, ...Object.entries(DECOS).filter(([, d]) => d.g).map(([k, d]) => el('button', { type: 'button', class: 'deco-opt' + (st_.deco === k ? ' on' : ''), title: DECO_SEASON[k] || null, onclick: () => setS('deco', k) }, el('span', { class: 'deco-e' + (d.img ? ' deco-img dimg-' + d.img : ''), text: d.img ? '' : (d.e || '∅') }), el('small', { text: d.label }), DECO_SEASON[k] ? el('i', { class: 'deco-season', text: DECO_SEASON[k] }) : null))),
      el('h3', { class: 'section-title', text: 'Moldura da foto' }),
      el('p', { class: 'muted', style: 'margin:-4px 0 0;font-size:12px', text: 'Aparece em volta da sua foto em todo lugar: chat, salas, lista de membros.' }),
      el('div', { class: 'frame-grid' }, ...Object.entries(FRAMES).filter(([, f]) => !f.g).map(([k, f]) => el('button', { type: 'button', class: 'frame-opt' + (st_.frame === k ? ' on' : ''), onclick: () => setS('frame', k) },
        avatarEl({ ...fake, style: { ...fake.style, frame: k, deco: '' } }, 46), el('small', { text: f.label })))),
      el('h3', { class: 'section-title olimpo-title', text: 'Coleção Olimpo · molduras' }),
      el('p', { class: 'muted', style: 'margin:-4px 0 0;font-size:12px', text: 'Os 12 deuses do Olimpo e Hades, com neon e brilhinhos. Combine a moldura com o enfeite do mesmo deus!' }),
      el('div', { class: 'frame-grid olimpo-grid' }, ...Object.entries(FRAMES).filter(([, f]) => f.g).map(([k, f]) => el('button', { type: 'button', class: 'frame-opt' + (st_.frame === k ? ' on' : ''), onclick: () => setS('frame', k) },
        avatarEl({ ...fake, style: { ...fake.style, frame: k, deco: '' } }, 52), el('small', { text: f.label })))),
      el('h3', { class: 'section-title', text: 'Efeito do perfil' }),
      el('p', { class: 'muted', style: 'margin:-4px 0 0;font-size:12px', text: 'Uma animação no seu cartão, quando alguém abre o seu perfil.' }),
      el('div', { class: 'frame-grid' }, ...Object.entries(EFFECTS).filter(([, f]) => !f.g).map(([k, f]) => el('button', { type: 'button', class: 'frame-opt' + (st_.fx === k ? ' on' : ''), onclick: () => setS('fx', k) },
        el('div', { class: 'fx-box', style: st_.p && st_.a ? `background:linear-gradient(135deg,${st_.p},${st_.a})` : null }, k ? fxLayer(k) : el('span', { text: '∅' })), el('small', { text: f.e + ' ' + f.label })))),
      el('h3', { class: 'section-title olimpo-title', text: 'Coleção Olimpo · efeitos' }),
      el('div', { class: 'frame-grid olimpo-grid' }, ...Object.entries(EFFECTS).filter(([, f]) => f.g).map(([k, f]) => el('button', { type: 'button', class: 'frame-opt' + (st_.fx === k ? ' on' : ''), onclick: () => setS('fx', k) },
        el('div', { class: 'fx-box fx-olimpo' }, fxLayer(k)), el('small', { text: f.label })))));
  };
  const inp = (key, max, ta) => { const i = el(ta ? 'textarea' : 'input', { class: 'input', value: draft[key] || '', maxlength: String(max), rows: ta ? '3' : null }); i.oninput = () => { draft[key] = i.value; refresh(); }; return i; };
  let avatarOrig = null, origRemote = false; // origRemote: GIF que já está salvo (só muda o enquadramento, sem reenviar)
  const cropAvatar = async (x, fresh) => {
    const gif = x.type === 'image/gif', out = await photoCropper(x, { gif, ac: gif ? cropOk(draft.style.ac) : null });
    if (gif) { if (out) { draft.style.ac = out.ac; if (!origRemote) files.avatar = x; } else if (fresh) { files.avatar = x; draft.style.ac = null; } refresh(); }
    else if (out) { files.avatar = out; draft.style.ac = null; refresh(); }
  };
  const pick = kind => { const f = el('input', { type: 'file', accept: IMG_TYPES.join(',') }); f.onchange = () => { const x = f.files[0]; if (!x || !checkImage(x, 8)) return;
    if (kind === 'avatar') { avatarOrig = x; origRemote = false; if (x.type === 'image/gif') draft.style.ac = null; cropAvatar(x, true); } else { files[kind] = x; refresh(); } }; f.click(); };
  // 🎵 música do perfil (fica fora do "custom" para os campos não perderem o foco enquanto digita)
  const songBox = el('div', { class: 'field song-box', style: 'gap:10px' });
  let testA = null, testYt = null, songMode = null;
  const stopTest = () => { if (testA) { testA.pause(); testA = null; } if (testYt) { testYt.destroy(); testYt = null; } };
  const drawSong = () => {
    const has = files.song || draft.song_path, isYt = String(draft.song_path || '').startsWith('yt:') && !files.song, isSp = String(draft.song_path || '').startsWith('sp:') && !files.song;
    if (songMode == null) songMode = isYt ? 'yt' : isSp ? 'sp' : 'file';
    const title = el('input', { class: 'input', maxlength: '80', placeholder: 'Nome da música (ex.: Cantora - Música)', value: draft.song_title || '' });
    title.oninput = () => { draft.song_title = title.value; drawCard(); };
    const start = el('input', { class: 'input', style: 'max-width:110px', placeholder: '0:00', value: mmss(+draft.song_start || 0), 'aria-label': 'Começar em' });
    start.onchange = () => { draft.song_start = Math.min(3600, parseMmss(start.value)); start.value = mmss(draft.song_start); };
    const pickSong = () => { const f = el('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.ogg,.wav,.aac,.flac,.webm' }); f.onchange = () => { const x = f.files[0]; if (!x) return; if (!audioType(x)) return toast('Esse arquivo não parece uma música (use mp3, m4a, ogg ou wav).'); if (x.size > 8 * 1024 * 1024) return toast('A música pode ter até 8 MB. Tente um trecho menor ou um mp3.'); stopTest(); files.song = x; if (!draft.song_title) draft.song_title = x.name.replace(/\.[^.]+$/, '').slice(0, 80); draft.song_start = 0; drawSong(); drawCard(); }; f.click(); };
    const test = async () => { if (testA) return stopTest(), drawSong(); if (isYt || isSp) return; const u = files.song ? URL.createObjectURL(files.song) : await signedUrl('profiles', draft.song_path); if (!u) return; testA = new Audio(u); testA.volume = .35; testA.addEventListener('loadedmetadata', () => { testA && (testA.currentTime = Math.min(+draft.song_start || 0, Math.max(0, testA.duration - 1))); }, { once: true }); testA.play().catch(() => {}); testA.onended = () => { testA = null; drawSong(); }; drawSong(); };
    const auto = el('input', { type: 'checkbox', checked: songAuto() }); auto.onchange = () => { try { localStorage.setItem('xodos-song-auto', auto.checked ? 'on' : 'off'); } catch {} };
    const modeTabs = el('div', { class: 'tabs' }, ...[['sp', 'Spotify'], ['yt', 'YouTube'], ['file', 'Arquivo de música']].map(([k, l]) => el('button', { type: 'button', class: songMode === k ? 'active' : '', text: l, onclick: () => { songMode = k; stopTest(); drawSong(); } })));
    if (songMode === 'sp') {
      const link = el('input', { class: 'input', placeholder: 'Cole aqui o link do Spotify', value: isSp ? 'https://open.spotify.com/' + draft.song_path.slice(3) : '' });
      const q = el('input', { class: 'input', placeholder: 'Nome da música ou da cantora', value: '' });
      const msg = el('small', { class: 'muted' });
      const searchA = el('a', { class: 'btn small', target: '_blank', rel: 'noopener noreferrer', href: SP_ORIGIN + '/search' }, 'Procurar no Spotify');
      const upd = () => { const t = q.value.trim() || draft.song_title || ''; searchA.href = SP_ORIGIN + '/search' + (t ? '/' + encodeURIComponent(t) : ''); };
      q.oninput = upd; upd();
      const apply = () => {
        if (!link.value.trim()) { msg.textContent = ''; return; }
        if (/spotify\.link|spoti\.fi/i.test(link.value)) { msg.textContent = 'Esse é um link curtinho. Abra ele no navegador e copie o endereço que aparecer (começa com open.spotify.com).'; return; }
        const r = spParse(link.value);
        if (!r) { msg.textContent = 'Esse link não parece do Spotify. Na música, toque em ⋯ → Compartilhar → Copiar link.'; return; }
        stopTest(); files.song = null; const np = 'sp:' + r.kind + '/' + r.id, changed = draft.song_path !== np; draft.song_path = np;
        if (changed) { draft.song_start = 0; if (!draft.song_title || /\.(mp3|m4a|ogg|wav)$/i.test(draft.song_title)) draft.song_title = ''; }
        msg.textContent = 'Link certinho!'; drawSong(); drawCard();
      };
      link.onchange = apply; link.onpaste = () => setTimeout(apply, 0);
      const prev = el('div', { class: 'sp-prev' });
      if (isSp) { stopTest(); testYt = spPlayer(draft.song_path.slice(3), 0); prev.replaceChildren(testYt.el); }
      songBox.replaceChildren(
        el('h3', { class: 'section-title', text: 'Música do perfil' }),
        el('p', { class: 'muted', style: 'margin:-4px 0 0;font-size:12px', text: 'Aparece no seu perfil com o player do Spotify. Quem não estiver logado no Spotify ouve um trechinho de 30 segundos.' }),
        modeTabs,
        el('div', { class: 'upload-row' }, q, searchA),
        el('small', { class: 'muted', text: 'Achou? Na música toque em ⋯ → Compartilhar → Copiar link e cole aqui embaixo. Também vale álbum ou playlist.' }),
        field('Link do Spotify', link), msg,
        prev,
        isSp ? el('div', { class: 'upload-row' }, el('button', { type: 'button', class: 'btn small ghost', text: 'Tirar música', onclick: () => { stopTest(); draft.song_path = null; draft.song_title = null; draft.song_start = 0; drawSong(); drawCard(); } })) : null,
        isSp && draft.song_path.startsWith('sp:track/') ? field('Começar em (minuto:segundo)', start) : null,
        el('label', { class: 'check-row' }, auto, el('span', { text: 'Tocar sozinho quando eu abrir o perfil de alguém' })));
      return;
    }
    if (songMode === 'yt') {
      const link = el('input', { class: 'input', placeholder: 'Cole aqui o link do YouTube', value: isYt ? 'https://youtu.be/' + draft.song_path.slice(3) + (draft.song_start ? '?t=' + draft.song_start : '') : '' });
      const q = el('input', { class: 'input', placeholder: 'Nome da música ou da cantora', value: '' });
      const msg = el('small', { class: 'muted' });
      const searchA = el('a', { class: 'btn small', target: '_blank', rel: 'noopener noreferrer', href: 'https://www.youtube.com/results?search_query=' }, 'Procurar no YouTube');
      const upd = () => { searchA.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q.value.trim() || draft.song_title || 'música'); };
      q.oninput = upd; upd();
      const prev = el('div', { class: 'yt-prev' });
      const apply = () => {
        const r = ytParse(link.value); if (!link.value.trim()) { msg.textContent = ''; return; }
        if (!r) { msg.textContent = '⚠️ Esse link não parece do YouTube. Copie o link do vídeo (botão Compartilhar → Copiar).'; return; }
        stopTest(); files.song = null; const changed = draft.song_path !== 'yt:' + r.id; draft.song_path = 'yt:' + r.id; if (r.start || changed) draft.song_start = r.start;
        if (changed && (!draft.song_title || /\.(mp3|m4a|ogg|wav)$/i.test(draft.song_title))) draft.song_title = '';
        msg.textContent = '✓ Link certinho! Dá pra testar com ▶ Ouvir.'; drawSong(); drawCard();
      };
      link.onchange = apply; link.onpaste = () => setTimeout(apply, 0);
      songBox.replaceChildren(
        el('h3', { class: 'section-title', text: 'Música do perfil' }),
        el('p', { class: 'muted', style: 'margin:-4px 0 0;font-size:12px', text: 'Toca baixinho quando alguém abre o seu perfil, e para quando fecha.' }),
        modeTabs,
        el('div', { class: 'upload-row' }, q, searchA),
        el('small', { class: 'muted', text: 'Achou? No YouTube toque em Compartilhar → Copiar link e cole aqui embaixo.' }),
        field('Link do YouTube', link), msg,
        isYt ? el('div', { class: 'upload-row' },
          el('button', { type: 'button', class: 'btn small ghost', text: testYt ? '⏹ Parar' : '▶ Ouvir', onclick: () => { if (testYt) { stopTest(); return drawSong(); } stopTest(); testYt = ytPlayer(draft.song_path.slice(3), +draft.song_start || 0, { auto: true, onError: () => { msg.textContent = 'Esse vídeo não deixa tocar fora do YouTube. Tente outro (vídeos com "lyrics" ou "áudio" costumam funcionar).'; }, onTitle: tt => { if (!draft.song_title) { draft.song_title = tt.slice(0, 80); title.value = draft.song_title; drawCard(); } } }); prev.replaceChildren(testYt.el); drawSong(); } }),
          el('button', { type: 'button', class: 'btn small ghost', text: 'Tirar música', onclick: () => { stopTest(); draft.song_path = null; draft.song_title = null; draft.song_start = 0; drawSong(); drawCard(); } })) : null,
        prev,
        isYt ? field('Nome que aparece no perfil', title) : null,
        isYt ? field('Começar em (minuto:segundo)', start) : null,
        el('label', { class: 'check-row' }, auto, el('span', { text: 'Tocar sozinho quando eu abrir o perfil de alguém' })));
      if (testYt) prev.replaceChildren(testYt.el);
      return;
    }
    songBox.replaceChildren(
      el('h3', { class: 'section-title', text: 'Música do perfil' }),
      el('p', { class: 'muted', style: 'margin:-4px 0 0;font-size:12px', text: 'Toca baixinho quando alguém abre o seu perfil, e para quando fecha. Arquivo de áudio (mp3, m4a, ogg…) até 8 MB.' }),
      modeTabs,
      el('div', { class: 'upload-row' },
        el('button', { type: 'button', class: 'btn small', text: has ? 'Trocar música' : 'Escolher música', onclick: pickSong }),
        has ? el('button', { type: 'button', class: 'btn small ghost', text: testA ? '⏹ Parar' : '▶ Ouvir', onclick: test }) : null,
        has ? el('button', { type: 'button', class: 'btn small ghost', text: 'Tirar música', onclick: () => { stopTest(); files.song = null; draft.song_path = null; draft.song_title = null; draft.song_start = 0; drawSong(); drawCard(); } }) : null),
      has ? field('Nome que aparece no perfil', title) : null,
      has ? field('Começar em (minuto:segundo)', start) : null,
      el('label', { class: 'check-row' }, auto, el('span', { text: 'Tocar sozinho quando eu abrir o perfil de alguém' })));
  };
  drawSong();
  const err = el('div', { class: 'err' });
  const save = el('button', { class: 'btn primary', text: 'Salvar perfil' });
  save.onclick = async () => {
    err.textContent = '';
    const u = String(draft.username || '').trim().toLowerCase();
    if (!/^[a-z0-9_.]{2,24}$/.test(u)) return err.textContent = 'Nome de usuário: só letras minúsculas, números, ponto e _ (2 a 24).';
    if (!String(draft.display_name || '').trim()) return err.textContent = 'Escreva um nome de exibição.';
    busy(save, true, 'Salvando…'); let saved = false;
    try {
      const sty = styleOf({ style: draft.style }), cleanStyle = { font: sty.font, eff: sty.eff, c1: sty.c1, c2: sty.c2, deco: sty.deco, frame: sty.frame, fx: sty.fx }; const st0 = st.me.style || {}; if (THEME_KEYS.includes(st0.th)) cleanStyle.th = st0.th; if (st0.sn === 0 || st0.sn === 1) cleanStyle.sn = st0.sn; if (sty.ac && (files.avatar ? files.avatar.type === 'image/gif' : draft.avatar_path)) cleanStyle.ac = sty.ac; if (draft.style.p && draft.style.a) { cleanStyle.p = sty.p; cleanStyle.a = sty.a; }
      const upd = { display_name: draft.display_name.trim(), username: u, status: (draft.status || '').trim(), bio: (draft.bio || '').trim(), pronouns: (draft.pronouns || '').trim().slice(0, 40), style: cleanStyle }, old = [];
      for (const kind of ['avatar', 'banner']) {
        const col = kind + '_path';
        if (files[kind]) {
          busy(save, true, kind === 'avatar' ? 'Enviando a foto…' : 'Enviando o banner…');
          const f = await shrinkImage(files[kind], kind === 'avatar' ? 512 : 1600);
          const path = `${st.uid}/${kind}-${uuid()}.${extOf(f)}`; const { error } = await sb.storage.from('profiles').upload(path, f, { contentType: f.type, cacheControl: '31536000' }); if (error) throw error;
          urlCache.set('profiles/' + path, { p: Promise.resolve(URL.createObjectURL(f)), exp: Date.now() + 50 * 60e3 }); // a sua foto nova aparece na hora, sem esperar baixar
          upd[col] = path; if (me[col]) old.push(me[col]);
        }
        else if (draft[col] === null && me[col]) { upd[col] = null; old.push(me[col]); }
      }
      if (files.song) {
        busy(save, true, 'Enviando a música…'); const ty = audioType(files.song);
        const path = `${st.uid}/song-${uuid()}.${AUDIO_EXT[ty] || 'mp3'}`; const { error } = await sb.storage.from('profiles').upload(path, files.song, { contentType: ty, cacheControl: '31536000' }); if (error) throw error;
        upd.song_path = path; if (me.song_path && !songIsLink(me.song_path)) old.push(me.song_path);
      } else if (draft.song_path !== me.song_path) { upd.song_path = draft.song_path || null; if (me.song_path && !songIsLink(me.song_path)) old.push(me.song_path); }
      const hasSong = files.song || draft.song_path;
      upd.song_title = hasSong ? (String(draft.song_title || '').trim().slice(0, 80) || null) : null; upd.song_start = hasSong ? Math.max(0, Math.min(3600, +draft.song_start || 0)) : 0;
      stopTest();
      busy(save, true, 'Salvando…');
      const { error } = await sb.from('profiles').update(upd).eq('id', st.uid);
      if (error) throw error;
      if (old.length) sb.storage.from('profiles').remove(old);
      Object.assign(me, upd); Object.assign(st.me, upd); renderAll(); toast('Perfil salvo! Todo mundo já vê a novidade.');
      files.avatar = files.banner = files.song = null; drawSong();
      save.classList.add('saved'); busy(save, true, '✓ Salvo!'); setTimeout(() => { save.classList.remove('saved'); busy(save, false, 'Salvar perfil'); }, 2200); saved = true;
    } catch (e) { err.textContent = /duplicate|unique/i.test(e.message || '') ? 'Esse nome de usuário já existe.' : 'Não deu para salvar: ' + (e.message || e); }
    if (!saved) busy(save, false, 'Salvar perfil');
  };
  refresh();
  return el('div', { class: 'pe-grid' }, el('aside', { class: 'pe-preview' }, el('div', { class: 'label', text: 'Prévia' }), preview), el('div', { class: 'field pe-form', style: 'gap:14px' },
    el('div', { class: 'upload-row' },
      el('button', { class: 'btn small', text: 'Trocar foto', onclick: () => pick('avatar') }),
      el('button', { class: 'btn small ghost', text: 'Ajustar zoom', onclick: async () => { if (avatarOrig) return cropAvatar(avatarOrig); if (!draft.avatar_path) return toast('Escolha uma foto primeiro.'); const u = await signedUrl('profiles', draft.avatar_path); if (!u) return; try { const bl = await (await fetch(u)).blob(); avatarOrig = new File([bl], 'foto', { type: bl.type || 'image/png' }); origRemote = bl.type === 'image/gif'; cropAvatar(avatarOrig); } catch { toast('Não consegui abrir a foto agora.'); } } }),
      el('button', { class: 'btn small ghost', text: 'Tirar foto', onclick: () => { files.avatar = null; avatarOrig = null; origRemote = false; draft.avatar_path = null; draft.style.ac = null; refresh(); } }),
      el('button', { class: 'btn small', text: 'Trocar banner', onclick: () => pick('banner') }),
      el('button', { class: 'btn small ghost', text: 'Tirar banner', onclick: () => { files.banner = null; draft.banner_path = null; refresh(); } })),
    el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Foto e banner aceitam GIF animado (até 8 MB).' }),
    field('Nome de exibição', inp('display_name', 32)), field('Nome de usuário', inp('username', 24)),
    field('Pronomes', inp('pronouns', 40)), field('Status', inp('status', 80)), field('Sobre mim', inp('bio', 300, true)), songBox, custom, err, save));
}
// zoom e posição da foto de perfil: arrasta para mover, controle (ou rodinha do mouse / pinça) para aproximar
function photoCropper(file, { gif = false, ac = null } = {}) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file), img = new Image(), S = 280;
    const cv = el('canvas', { class: 'crop-cv', width: String(S * 2), height: String(S * 2), 'aria-label': 'Arraste para posicionar a foto' }), g = cv.getContext('2d');
    const zoom = el('input', { type: 'range', min: '1', max: '4', step: '0.01', value: '1', 'aria-label': 'Zoom', class: 'crop-zoom' });
    let z = 1, x = 0, y = 0, base = 1, done = false; // x,y = deslocamento do centro (px da imagem)
    const clamp = () => { const half = S / 2 / (base * z); const mx = Math.max(0, img.width / 2 - half), my = Math.max(0, img.height / 2 - half); x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); };
    const draw = (ctx, size) => { const k = size / S, sc = base * z * k; ctx.clearRect(0, 0, size, size); ctx.save(); ctx.translate(size / 2, size / 2); ctx.scale(sc, sc); ctx.translate(-img.width / 2 - x, -img.height / 2 - y); ctx.drawImage(img, 0, 0); ctx.restore(); };
    let paintHook = null;
    const paint0 = () => { clamp(); draw(g, S * 2); };
    const paint = () => paintHook ? paintHook() : paint0();
    const setZ = (nz, cx = 0, cy = 0) => { nz = Math.max(1, Math.min(4, nz)); const s0 = base * z, s1 = base * nz; x += cx / s0 - cx / s1; y += cy / s0 - cy / s1; z = nz; zoom.value = String(z); paint(); };
    zoom.oninput = () => setZ(+zoom.value);
    const pts = new Map(); let pinch = 0;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
    cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; const [px, py] = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [[ax, ay], [bx, by]] = [...pts.values()], d = Math.hypot(ax - bx, ay - by); if (pinch) setZ(z * d / pinch); pinch = d; return; }
      const r = cv.getBoundingClientRect(), k = S / r.width; x -= (e.clientX - px) * k / (base * z); y -= (e.clientY - py) * k / (base * z); paint(); });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(), k = S / r.width; setZ(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08), (e.clientX - r.left - r.width / 2) * k, (e.clientY - r.top - r.height / 2) * k); }, { passive: false });
    const finish = out => { if (done) return; done = true; URL.revokeObjectURL(url); close(); resolve(out); };
    const ok = el('button', { class: 'btn primary', text: 'Usar esta foto', onclick: () => {
      if (gif) { clamp(); const side = S / (base * z), cx = img.width / 2 + x, cy = img.height / 2 + y; return finish({ ac: cropOk([img.width / side * 100, img.height / side * 100, -(cx - side / 2) / side * 100, -(cy - side / 2) / side * 100]) }); }
      const o = el('canvas', { width: '512', height: '512' }); draw(o.getContext('2d'), 512);
      const save = b => finish(b ? new File([b], 'foto.' + (b.type === 'image/webp' ? 'webp' : 'png'), { type: b.type }) : null);
      o.toBlob(b => b && b.type === 'image/webp' ? save(b) : o.toBlob(save, 'image/png'), 'image/webp', .9); } });
    const body = el('div', { class: 'crop-box' },
      el('div', { class: 'crop-stage' }, cv, el('div', { class: 'crop-ring', 'aria-hidden': 'true' })),
      el('div', { class: 'crop-row' }, el('span', { text: '➖' }), zoom, el('span', { text: '➕' })),
      el('p', { class: 'muted', style: 'margin:0;font-size:12px;text-align:center', text: 'Arraste a foto para posicionar. Use o controle, a rodinha do mouse ou dois dedos para dar zoom.' }),
      el('div', { class: 'crop-acts' }, el('button', { class: 'btn ghost', text: 'Cancelar', onclick: () => finish(null) }), ok));
    const close = modal('Ajustar foto', body, { onClose: () => finish(null) });
    img.onload = () => {
      base = S / Math.min(img.width, img.height);
      if (ac) { const side = img.width * 100 / ac[0]; z = Math.max(1, Math.min(4, S / (base * side))); x = -ac[2] / 100 * side + side / 2 - img.width / 2; y = -ac[3] / 100 * side + side / 2 - img.height / 2; zoom.value = String(z); }
      paint();
      if (gif) { // mostra o GIF animado de verdade por baixo, alinhado com o quadro
        const live = el('img', { src: url, alt: '', class: 'crop-live' }); cv.before(live); g.globalAlpha = 0;
        const sync = () => { const sc = base * z, w = img.width * sc, h = img.height * sc; live.style.cssText = `width:${w / S * 100}%;height:${h / S * 100}%;left:${(S / 2 - (img.width / 2 + x) * sc) / S * 100}%;top:${(S / 2 - (img.height / 2 + y) * sc) / S * 100}%`; };
        paintHook = () => { paint0(); sync(); }; sync();
      }
    };
    img.onerror = () => { toast('Não consegui abrir essa imagem.'); finish(null); };
    img.src = url;
  });
}
function accountPanel() {
  const cur = el('input', { class: 'input', type: 'password', autocomplete: 'current-password' });
  const n1 = el('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const n2 = el('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const err = el('div', { class: 'err' }), out = el('div');
  const chg = el('button', { class: 'btn primary', text: 'Trocar senha' });
  chg.onclick = async () => {
    err.textContent = '';
    if (n1.value.length < 8) return err.textContent = 'A senha nova precisa ter pelo menos 8 caracteres.';
    if (n1.value !== n2.value) return err.textContent = 'As senhas novas não são iguais.';
    let priv; try { priv = await privFromPassword(cur.value); } catch { return err.textContent = 'Senha atual errada.'; }
    busy(chg, true, 'Trocando…');
    const { error } = await sb.auth.updateUser({ password: n1.value });
    if (error) { busy(chg, false, 'Trocar senha'); return err.textContent = 'Não deu: ' + error.message; }
    await rewrapPassword(priv, n1.value); busy(chg, false, 'Trocar senha'); cur.value = n1.value = n2.value = ''; toast('Senha trocada!');
  };
  const rc = el('button', { class: 'btn', text: 'Gerar novo código de recuperação' });
  rc.onclick = async () => {
    err.textContent = '';
    let priv; try { priv = await privFromPassword(cur.value); } catch { return err.textContent = 'Digite sua senha atual no primeiro campo para gerar o código.'; }
    const code = await rewrapCode(priv);
    out.replaceChildren(el('p', { class: 'muted', text: 'Seu código novo (o antigo deixou de valer). Guarde num lugar seguro:' }), el('div', { class: 'code-box', text: code }), el('button', { class: 'btn small ghost', text: 'Copiar', onclick: () => copyText(code) }));
  };
  const delIn = el('input', { class: 'input', placeholder: 'Digite EXCLUIR' });
  const del = el('button', { class: 'btn danger', text: 'Excluir minha conta' });
  del.onclick = async () => {
    if (delIn.value.trim() !== 'EXCLUIR') return toast('Digite EXCLUIR para confirmar.');
    const { error } = await sb.rpc('delete_my_account');
    if (error) return toast(/ADMIN/.test(error.message) ? 'A conta da administração não pode ser excluída por aqui.' : 'Não deu para excluir.');
    await idbDel('priv:' + st.uid); await sb.auth.signOut(); location.href = location.pathname;
  };
  return el('div', { class: 'field', style: 'gap:14px' },
    el('p', { class: 'muted', style: 'margin:0' }, 'Conectado como ', el('b', { text: st.email })),
    el('p', { class: 'muted', style: 'margin:0;font-size:12px' }, 'Versão do Xodó\'S: ', el('b', { text: (document.querySelector('script[src^="app.js"]') || { getAttribute: () => '' }).getAttribute('src').split('v=')[1] || 'local' })),
    el('h3', { class: 'section-title', text: 'Senha' }),
    field('Senha atual', cur), field('Senha nova', n1), field('Repita a senha nova', n2), err,
    el('div', { class: 'upload-row' }, chg, rc), out,
    el('h3', { class: 'section-title', text: 'Usar como aplicativo' }),
    el('div', { class: 'install-tip' }, el('b', { text: 'iPhone: ' }), 'abra no Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".', el('br'),
      el('b', { text: 'Android: ' }), 'abra no Chrome, toque nos três pontinhos e depois em "Instalar app" ou "Adicionar à tela inicial".', el('br'),
      el('b', { text: 'Computador: ' }), 'no Chrome ou no Edge, clique no ícone de instalar no canto direito da barra de endereço (ou nos três pontinhos → "Instalar Xodó\'S").'),
    installEvt ? el('button', { class: 'btn primary', onclick: installApp }, icon('i-download'), 'Instalar agora') : null,
    el('h3', { class: 'section-title', text: 'Privacidade' }),
    el('p', { class: 'muted', style: 'margin:0;font-size:14px', text: 'Conversas privadas são cifradas no seu aparelho. Mensagens apagadas somem do servidor na hora, junto com as imagens.' }),
    el('button', { class: 'btn ghost', text: 'Sair desta conta', onclick: logout }),
    el('h3', { class: 'section-title', text: 'Zona de perigo' }),
    el('p', { class: 'muted', style: 'margin:0;font-size:14px', text: 'Excluir a conta apaga seu perfil, suas mensagens e suas conversas privadas. Não dá para desfazer.' }),
    delIn, del);
}



/* ---------------- voz e áudio: configurações ---------------- */
const IS_PHONE = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 900);
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const VOICE_DEFAULT = { ptt: false, pttKey: 'KeyV', pttLabel: 'V', pttSound: true, bgSafe: false, autoPip: true, input: '', output: '', mode: 'voice', ai: true, aiIn: true, noise: true, echo: true, agc: true, gateAuto: true, gate: -55, inVol: 1, outVol: 1 };
function voiceCfg() { try { return Object.assign({}, VOICE_DEFAULT, JSON.parse(localStorage.getItem('xodos-voice') || '{}'), { bgSafe: false }); } catch { return { ...VOICE_DEFAULT }; } }
function saveVoiceCfg(c) { try { localStorage.setItem('xodos-voice', JSON.stringify(c)); } catch {} }
const canPickOutput = () => 'setSinkId' in HTMLMediaElement.prototype;
function micConstraints(c) {
  const hq = c.mode === 'hq';
  return { deviceId: c.input ? { exact: c.input } : undefined, echoCancellation: hq ? false : c.echo, noiseSuppression: c.noise, autoGainControl: hq ? false : c.agc,
    channelCount: hq ? { ideal: 2 } : { ideal: 1 }, sampleRate: { ideal: 48000 }, sampleSize: { ideal: 16 } };
}
// microfone → volume → (portão de sensibilidade) → saída processada que vai para a chamada
/* supressão de ruído forte com IA (RNNoise), rodando no próprio aparelho */
let nsBin = null; const nsReady = new WeakMap();
async function ensureNs(ctx) {
  try {
    if (!ctx || !ctx.audioWorklet || typeof AudioWorkletNode === 'undefined' || typeof WebAssembly === 'undefined' || ctx.state !== 'running') return null;
    if (!nsBin) {
      const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
      nsBin = fetch(simd ? 'vendor/ns/rnnoise_simd.wasm' : 'vendor/ns/rnnoise.wasm').then(r => { if (!r.ok) throw new Error('wasm'); return r.arrayBuffer(); });
    }
    if (!nsReady.has(ctx)) nsReady.set(ctx, ctx.audioWorklet.addModule('vendor/ns/rnnoise-worklet.js'));
    const [bin] = await Promise.all([nsBin, nsReady.get(ctx)]);
    return bin;
  } catch (e) { console.warn('rnnoise indisponível', e); nsBin = null; nsReady.delete(ctx); return null; }
}
function rnnoiseNode(ctx, bin) {
  const n = new AudioWorkletNode(ctx, '@sapphi-red/web-noise-suppressor/rnnoise', { processorOptions: { maxChannels: 2, wasmBinary: bin.slice(0) } });
  n.destroy = () => { try { n.port.postMessage('destroy'); n.disconnect(); } catch {} };
  return n;
}
async function getMicRaw(c) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const e = new Error('sem suporte'); e.name = 'NoSupport'; throw e; }
  try { return await navigator.mediaDevices.getUserMedia({ audio: micConstraints(c) }); }
  catch (e) {
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError') throw e;
    if (c.input) { // o microfone escolhido não está ligado agora: usa o padrão, mas com as mesmas configurações
      toast('Não achei o microfone escolhido, usando o padrão do aparelho.');
      try { return await navigator.mediaDevices.getUserMedia({ audio: micConstraints({ ...c, input: '' }) }); } catch {}
    }
    return await navigator.mediaDevices.getUserMedia({ audio: true }); // tenta o microfone padrão, sem exigências
  }
}
// desliga um microfone montado: primeiro tira a entrada do limpador de ruído, depois destrói (evita som picotado/chiado)
function dropChain(ch) {
  if (!ch) return;
  for (const k of ['src', 'gain', 'gate']) { try { ch[k] && ch[k].disconnect(); } catch {} }
  try { ch.raw && ch.raw.getTracks().forEach(t => t.stop()); } catch {}
  if (ch.ns) { const ns = ch.ns; ch.ns = null; setTimeout(() => ns.destroy(), 60); }
}
const rawChain = raw => ({ raw, stream: raw, gain: null, gate: null, an: null, open: true, bypass: true });
async function buildMic() {
  const c = voiceCfg();
  const raw = await getMicRaw(c);
  if (c.bgSafe) return rawChain(raw); // modo segundo plano: nada passa pelo processador do celular
  const a = ac();
  if (!a) return rawChain(raw);
  // no celular o "processador de áudio" pode estar dormindo: tenta acordar; se não der, manda a voz direto
  try { if (a.state !== 'running') await Promise.race([a.resume(), new Promise(r => setTimeout(r, 800))]); } catch {}
  if (a.state !== 'running') return rawChain(raw);
  try {
    const src = a.createMediaStreamSource(raw), gain = a.createGain(), gate = a.createGain(), an = a.createAnalyser(), dest = a.createMediaStreamDestination();
    an.fftSize = 1024; gain.gain.value = c.inVol;
    let ns = null;
    if (c.ai) { const bin = await Promise.race([ensureNs(a), new Promise(r => setTimeout(() => r(null), 4000))]); if (bin) { try { ns = rnnoiseNode(a, bin); } catch { ns = null; } } }
    if (ns) { src.connect(ns); ns.connect(gain); } else src.connect(gain);
    gain.connect(an); gain.connect(gate); gate.connect(dest);
    if (!dest.stream.getAudioTracks().length) return rawChain(raw);
    return { raw, stream: dest.stream, gain, gate, an, ns, src, buf: new Float32Array(1024), open: true, last: 0 };
  } catch { return rawChain(raw); }
}
function micErrorText(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'O navegador bloqueou o microfone. Toque no cadeado (ou "aA") ao lado do endereço → Permissões → Microfone → Permitir, e entre na sala de novo.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Nenhum microfone encontrado. Confira se o fone está conectado ou escolha outro em Configurações → Voz e áudio.';
  if (n === 'NotReadableError' || n === 'AbortError') return 'Outro app está usando o microfone (ligação, WhatsApp, gravador…). Feche ele e tente de novo.';
  if (n === 'NoSupport') return 'Este navegador não deixa usar o microfone. No iPhone use o Safari; no Android, o Chrome.';
  return 'Não consegui usar o microfone. Tente de novo, ou escolha outro em Configurações → Voz e áudio.';
}
function dbOf(node) { node.an.getFloatTimeDomainData(node.buf); let s = 0; for (const v of node.buf) s += v * v; return 20 * Math.log10(Math.sqrt(s / node.buf.length) + 1e-9); }
setInterval(() => {
  const n = V.chain; if (!n || n.bypass) return;
  if (n.gate.context.state !== 'running') {
    n.gate.context.resume().catch(() => {});
    n.sleepSince = n.sleepSince || performance.now();
    if (performance.now() - n.sleepSince > 2000 && !n.switching) { n.switching = true; useRawMic(); }
    return;
  }
  n.sleepSince = 0;
  const c = V.cfg || voiceCfg(), db = dbOf(n), thr = c.gateAuto ? -52 : c.gate, now = performance.now();
  n.level = db;
  if (document.hidden) { if (!n.open) { n.open = true; n.gate.gain.setTargetAtTime(1, n.gate.context.currentTime, .01); } return; }
  if (db > thr) { n.last = now; if (!n.open) { n.open = true; n.gate.gain.setTargetAtTime(1, n.gate.context.currentTime, .005); } }
  else if (n.open && now - n.last > 300) { n.open = false; n.gate.gain.setTargetAtTime(0, n.gate.context.currentTime, .03); }
}, 25);
// som da chamada com mais qualidade (Opus)
function opusSdp(sdp) {
  const hq = (V.cfg || voiceCfg()).mode === 'hq';
  const m = sdp.match(/a=rtpmap:(\d+) opus\/48000/i); if (!m) return sdp;
  const pt = m[1], extra = hq ? 'maxaveragebitrate=128000;stereo=1;sprop-stereo=1;useinbandfec=1;usedtx=0' : 'maxaveragebitrate=64000;useinbandfec=1';
  const re = new RegExp('a=fmtp:' + pt + ' ([^\\r\\n]*)');
  return re.test(sdp) ? sdp.replace(re, (all, params) => 'a=fmtp:' + pt + ' ' + params.split(';').filter(x => !/^(maxaveragebitrate|stereo|sprop-stereo|useinbandfec|usedtx)=/.test(x.trim())).concat(extra).join(';'))
    : sdp.replace(m[0], m[0] + '\r\na=fmtp:' + pt + ' ' + extra);
}
/* volume de cada pessoa e de cada transmissão (só para mim) */
const UV_KEY = 'xodos-uservol', SV_KEY = 'xodos-streamvol';
function volMap(k) { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } }
function volOf(kind, uid) { const m = volMap(kind === 'stream' ? SV_KEY : UV_KEY)[uid]; return { v: m && typeof m.v === 'number' ? m.v : 1, mute: !!(m && m.mute) }; }
function setVol(kind, uid, val) { const k = kind === 'stream' ? SV_KEY : UV_KEY, m = volMap(k); m[uid] = val; if (val.v === 1 && !val.mute) delete m[uid]; try { localStorage.setItem(k, JSON.stringify(m)); } catch {} applyOutput(); }
// acima de 100% o volume sobe bem mais (200% = 4x, uns +12 dB), com um limitador para não estourar/distorcer
const gainFor = v => v <= 1 ? v : 1 + (v - 1) * 3;
function limiter(ctx) { const l = ctx.createDynamicsCompressor(); l.threshold.value = -6; l.knee.value = 6; l.ratio.value = 12; l.attack.value = .003; l.release.value = .25; return l; }
function effVol(kind, uid) { const c = V.cfg || voiceCfg(), u = volOf(kind, uid); return u.mute ? 0 : u.v * c.outVol; }
function applyOutput() {
  const c = V.cfg || voiceCfg(), sink = el => { if (c.output && canPickOutput()) el.setSinkId(c.output).catch(() => {}); };
  const procByUid = new Map(); for (const call of V.calls.values()) if (call._kind === 'voice' && call._proc) procByUid.set(call._uid, call._proc);
  for (const [uid, a] of V.audios) {
    const vol = effVol('user', uid), pr = procByUid.get(uid);
    if (pr) { pr.gain.gain.value = gainFor(vol); a.volume = 1; } else {
      a.volume = Math.min(1, vol);
      // pediu mais que 100% mas o som está vindo direto (sem amplificador): monta o caminho com amplificação
      const call = [...V.calls.values()].find(x => x._kind === 'voice' && x._uid === uid && x._remote);
      if (vol > 1 && call && !c.bgSafe && !call._boostTried) { call._boostTried = true; const ctx = ac(); if (ctx) (ctx.state === 'running' ? Promise.resolve() : ctx.resume()).then(() => filterIncoming(call)).catch(() => {}); }
    }
    sink(a);
  }
  for (const [uid, sa] of V.screenAudio) { const vol = effVol('stream', uid); if (sa.gain) { sa.gain.gain.value = gainFor(vol); sa.el.volume = 1; } else sa.el.volume = Math.min(1, vol); sa.el.muted = V.deaf; sink(sa.el); }
  document.querySelectorAll('video[data-uid]').forEach(v => { v.muted = true; });
}
function setupScreenAudio(call) {
  cleanupScreenAudio(call._uid);
  const s = call._remote, tracks = s.getAudioTracks();
  if (!tracks.length) { V.screenNoAudio.add(call._uid); return; }
  V.screenNoAudio.delete(call._uid);
  const a = el('audio', { autoplay: true }); $('#audios').append(a);
  const entry = { el: a, gain: null, src: null, keep: null };
  const ctx = ac();
  if (ctx && ctx.state === 'running') {
    try {
      const keep = new Audio(); keep.muted = true; keep.srcObject = s; keep.play().catch(() => {});
      const src = ctx.createMediaStreamSource(new MediaStream(tracks)), gain = ctx.createGain(), lim = limiter(ctx), dest = ctx.createMediaStreamDestination();
      src.connect(gain); gain.connect(lim); lim.connect(dest);
      Object.assign(entry, { keep, src, gain }); a.srcObject = dest.stream;
    } catch (e) { console.warn(e); a.srcObject = new MediaStream(tracks); }
  } else a.srcObject = new MediaStream(tracks); // som direto, igual às vozes
  V.screenAudio.set(call._uid, entry);
  a.play().catch(() => toast('Toque em qualquer lugar para ouvir o som da transmissão.'));
  applyOutput();
}
function cleanupScreenAudio(uid) { V.screenNoAudio.delete(uid); const sa = V.screenAudio.get(uid); if (!sa) return; try { sa.src && sa.src.disconnect(); } catch {} if (sa.keep) sa.keep.srcObject = null; sa.el.srcObject = null; sa.el.remove(); V.screenAudio.delete(uid); }
function volumeSheet(uid, kind) {
  const p = st.profiles.get(uid), name = p ? p.display_name : 'alguém';
  let cur = volOf(kind, uid);
  const pct = el('b', { class: 'vol-pct' });
  const range = el('input', { type: 'range', min: '0', max: '200', step: '5', value: String(Math.round(cur.v * 100)), class: 'vrange', 'aria-label': 'Volume' });
  const mute = el('input', { type: 'checkbox', checked: cur.mute });
  const draw = () => { pct.textContent = cur.mute ? 'Silenciado' : Math.round(cur.v * 100) + '%'; range.disabled = cur.mute; };
  range.oninput = () => { const ctx = ac(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); for (const cl of V.calls.values()) if (cl._uid === uid) cl._boostTried = false; cur = { ...cur, v: +range.value / 100 }; setVol(kind, uid, cur); draw(); };
  mute.onchange = () => { cur = { ...cur, mute: mute.checked }; setVol(kind, uid, cur); draw(); };
  const close = () => { ov.remove(); refreshRoomView(); renderSide(); };
  const ov = el('div', { class: 'overlay sheet-ov', onclick: e => { if (e.target === ov) close(); } },
    el('div', { class: 'sheet vol-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Volume' },
      el('div', { class: 'vol-head' }, avatarEl(p, 40), el('div', {}, el('b', { text: kind === 'stream' ? 'Transmissão de ' + name : name }), el('small', { class: 'muted', text: (kind === 'stream' ? 'Volume da tela compartilhada, só para você' : 'Volume da voz, só para você') + ((V.cfg || voiceCfg()).bgSafe && kind !== 'stream' ? '. Com "som em segundo plano" ligado, não passa de 100%.' : '') })), pct),
      el('div', { class: 'vrange-row' }, el('span', { 'aria-hidden': 'true', text: '🔈' }), range, el('span', { 'aria-hidden': 'true', text: '🔊' })),
      el('label', { class: 'check' }, mute, el('span', {}, el('b', { text: 'Silenciar para mim' }), el('br'), el('small', { class: 'muted', text: kind === 'stream' ? 'Você para de ouvir o som desta tela. A imagem continua.' : name + ' não fica sabendo.' }))),
      el('div', { class: 'upload-row' }, el('button', { class: 'btn small ghost', text: 'Voltar para 100%', onclick: () => { cur = { v: 1, mute: false }; range.value = '100'; mute.checked = false; setVol(kind, uid, cur); draw(); } }),
        el('button', { class: 'btn small primary', text: 'Pronto', onclick: close }))));
  draw(); document.body.append(ov);
}
function volBadge(kind, uid) { const u = volOf(kind, uid); return u.mute ? el('span', { class: 'vol-badge', title: 'Silenciado para você', text: '🔇' }) : u.v !== 1 ? el('span', { class: 'vol-badge', text: Math.round(u.v * 100) + '%' }) : null; }
async function useRawMic() {
  const n = V.chain; if (!n || n.bypass) return;
  const raw = rawChain(n.raw);
  V.chain = raw; V.mic = raw.stream;
  for (const call of V.calls.values()) {
    if (call._kind !== 'voice' || !call.peerConnection) continue;
    const out = V.mic.clone(); out.getTracks().forEach(t => t.enabled = call._ok ? !V.muted : false);
    const sender = call.peerConnection.getSenders().find(x => x.track && x.track.kind === 'audio');
    if (sender) { await sender.replaceTrack(out.getAudioTracks()[0]).catch(() => {}); call._out = out; }
  }
  delete meters[st.uid]; watch(V.mic, st.uid); applyMic();
}
let swapping = null, swapAgain = false;
async function swapMic() {
  if (!V.room) return;
  if (swapping) { swapAgain = true; return swapping; } // uma troca por vez
  swapping = swapMicNow().finally(() => { swapping = null; if (swapAgain) { swapAgain = false; swapMic(); } });
  return swapping;
}
async function swapMicNow() {
  let next; try { next = await buildMic(); } catch (e) { return toast(micErrorText(e)); }
  if (!V.room) return dropChain(next);
  const old = V.chain;
  V.chain = next; V.mic = next.stream; V.cfg = voiceCfg();
  for (const call of V.calls.values()) {
    if (call._kind !== 'voice' || !call.peerConnection) continue;
    const out = V.mic.clone(); out.getTracks().forEach(t => t.enabled = call._ok ? !V.muted : false);
    const sender = call.peerConnection.getSenders().find(x => x.track && x.track.kind === 'audio');
    if (sender) { await sender.replaceTrack(out.getAudioTracks()[0]).catch(() => {}); if (call._out) call._out.getTracks().forEach(t => t.stop()); call._out = out; }
  }
  delete meters[st.uid]; watch(V.mic, st.uid); applyMic();
  if (old && old.raw !== next.raw) dropChain(old);
}
// escolher o microfone (e a saída de som) rapidinho, pela setinha ao lado do botão Microfone
async function listDevices(kind) {
  let list = []; try { list = await navigator.mediaDevices.enumerateDevices(); } catch {}
  // sem permissão o navegador esconde os aparelhos: pede o microfone rapidinho e lista de novo
  if (!list.some(d => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.label) && kind !== 'videoinput') {
    try { const t = await navigator.mediaDevices.getUserMedia({ audio: true }); t.getTracks().forEach(x => x.stop()); list = await navigator.mediaDevices.enumerateDevices(); } catch {}
  }
  return list.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d, i) => ({ id: d.deviceId, name: (d.label || (kind === 'audioinput' ? 'Microfone ' : 'Saída ') + (i + 1)).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '') }));
}
// app do Windows antigo (até 1.0.2) não mostrava a lista de microfones: oferece atualizar
const deskOld = () => DESKTOP() && !(window.xodosDesktop.version >= 2);
function askDeskUpdate() {
  actionSheet('Pra escolher o microfone, o app do Windows precisa da atualização nova.', [{ label: 'Atualizar agora (o app reinicia)', icon: 'i-download', run: async () => {
    let ready = false; try { ready = window.xodosDesktop.onUpdateReady && await new Promise(r => { window.xodosDesktop.onUpdateReady(() => r(true)); setTimeout(() => r(false), 1500); }); } catch {}
    if (ready) { if (V.room) leaveRoom(true); window.xodosDesktop.installUpdate(); }
    else toast('A atualização ainda está baixando. Feche o app no X e abra de novo daqui a 1 minutinho.');
  } }]);
}
async function devDiag(where, list) {
  try { const v = DESKTOP() && window.xodosDesktop.appVersion ? await window.xodosDesktop.appVersion() : DESKTOP() ? 'antigo' : 'web';
    window.__xodosReport && window.__xodosReport('diag mics: ' + where + ' app=' + v + ' n=' + list.length + ' ids=' + list.filter(d => d.deviceId && d.deviceId !== 'default').length + ' nomes=' + list.filter(d => d.label).length); } catch {}
}
async function micPicker() {
  const c = voiceCfg(), mics = await listDevices('audioinput');
  if (!mics.length) { try { devDiag('setinha', (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput')); } catch {} if (deskOld()) return askDeskUpdate(); }
  const cur = mics.some(m => m.id === c.input) ? c.input : '';
  const pick = (id, name) => { const n = voiceCfg(); n.input = id; saveVoiceCfg(n); V.cfg = n; if (V.room) swapMic(); toast('Microfone: ' + name); };
  const acts = [{ label: (cur === '' ? '✓ ' : '') + 'Padrão do aparelho', icon: 'i-mic', run: () => pick('', 'padrão do aparelho') },
    ...mics.map(m => ({ label: (cur === m.id ? '✓ ' : '') + m.name, icon: 'i-mic', run: () => pick(m.id, m.name) }))];
  if (canPickOutput()) acts.push({ label: 'Saída de som (fone/caixinha)…', icon: 'i-speaker', run: outputPicker });
  acts.push({ label: 'Mais ajustes de voz…', icon: 'i-gear', run: openVoiceSettings });
  actionSheet(mics.length ? 'Qual microfone usar?' : 'Qual microfone usar? (os nomes aparecem depois que você permite o microfone)', acts);
}
async function outputPicker() {
  const c = voiceCfg(), outs = await listDevices('audiooutput');
  const cur = outs.some(m => m.id === c.output) ? c.output : '';
  const pick = (id, name) => { const n = voiceCfg(); n.output = id; saveVoiceCfg(n); V.cfg = n; applyOutput(); toast('Som saindo em: ' + name); };
  actionSheet('Por onde sair o som da call?', [{ label: (cur === '' ? '✓ ' : '') + 'Padrão do aparelho', icon: 'i-speaker', run: () => pick('', 'padrão do aparelho') },
    ...outs.map(m => ({ label: (cur === m.id ? '✓ ' : '') + m.name, icon: 'i-speaker', run: () => pick(m.id, m.name) }))]);
}
// tirou o microfone escolhido (ex.: desconectou o fone) no meio da call: troca para o padrão sozinho
let devTimer = 0, devLast = 0;
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(devTimer); devTimer = setTimeout(onDeviceChange, 800); });
async function onDeviceChange() {
  const c = voiceCfg(); if (!V.room || !c.input || swapping || performance.now() - devLast < 5000) return;
  devLast = performance.now();
  const mics = await listDevices('audioinput');
  if (!mics.some(m => m.id === c.input) && V.mic && V.mic.getAudioTracks().every(t => t.readyState === 'ended')) swapMic();
  else if (mics.some(m => m.id === c.input) && V.chain && V.chain.raw && V.chain.raw.getAudioTracks().some(t => t.getSettings && t.getSettings().deviceId !== c.input)) swapMic(); // o escolhido voltou
}
function voicePanel() {
  let c = voiceCfg(), test = null, raf = 0;
  const box = el('div', { class: 'field', style: 'gap:14px' });
  const set = (k, v, rebuild) => { c[k] = v; saveVoiceCfg(c); V.cfg = c;
    if (k === 'inVol') { if (V.chain && V.chain.gain) V.chain.gain.gain.value = v; if (test && test.gain) test.gain.gain.value = v; }
    if (k === 'outVol' || k === 'output') applyOutput();
    if (rebuild) { if (V.room) swapMic(); if (test) startTest(); }
    draw(); };
  const selIn = el('select', { class: 'input', 'aria-label': 'Microfone' }), selOut = el('select', { class: 'input', 'aria-label': 'Saída de som' });
  const meterFill = el('i'), meterThr = el('b');
  const meter = el('div', { class: 'vmeter', 'aria-hidden': 'true' }, meterFill, meterThr);
  const testBtn = el('button', { class: 'btn small' });
  const hearBtn = el('button', { class: 'btn small ghost', text: 'Ouvir minha voz' }); let hearEl = null;
  hearBtn.onclick = () => { if (!test) return toast('Toque em "Testar microfone" primeiro.'); if (hearEl) { hearEl.srcObject = null; hearEl = null; hearBtn.textContent = 'Ouvir minha voz'; return; } hearEl = new Audio(); hearEl.srcObject = test.stream; hearEl.play().catch(() => {}); hearBtn.textContent = 'Parar de ouvir'; };
  const fillDevices = async () => {
    let list = []; try { list = await navigator.mediaDevices.enumerateDevices(); } catch {}
    const ins = list.filter(d => d.kind === 'audioinput'), outs = list.filter(d => d.kind === 'audiooutput');
    const label = (d, i, w) => d.label || `${w} ${i + 1}`;
    selIn.replaceChildren(el('option', { value: '', text: 'Padrão do aparelho' }), ...ins.filter(d => d.deviceId && d.deviceId !== 'default').map((d, i) => el('option', { value: d.deviceId, text: label(d, i, 'Microfone') })));
    selIn.value = ins.some(d => d.deviceId === c.input) ? c.input : '';
    selOut.replaceChildren(el('option', { value: '', text: 'Padrão do aparelho' }), ...outs.filter(d => d.deviceId && d.deviceId !== 'default').map((d, i) => el('option', { value: d.deviceId, text: label(d, i, 'Saída') })));
    selOut.value = outs.some(d => d.deviceId === c.output) ? c.output : '';
    if (!ins.some(d => d.deviceId && d.deviceId !== 'default')) { devDiag('config', ins); if (deskOld() && !box.querySelector('.desk-old')) selIn.after(el('div', { class: 'vnote desk-old' }, 'O app do Windows precisa atualizar pra mostrar os microfones. ', el('button', { class: 'btn small primary', onclick: askDeskUpdate }, 'Atualizar'))); }
    return ins.some(d => d.label);
  };
  selIn.onchange = () => set('input', selIn.value, true);
  selOut.onchange = () => set('output', selOut.value);
  const stopTest = () => { cancelAnimationFrame(raf); if (hearEl) { hearEl.srcObject = null; hearEl = null; hearBtn.textContent = 'Ouvir minha voz'; } if (test) dropChain(test); test = null; testBtn.textContent = 'Testar microfone'; meterFill.style.width = '0%'; };
  const startTest = async () => {
    if (test) dropChain(test);
    try { test = await buildMic(); } catch (e) { return toast(micErrorText(e)); }
    if (test.bypass) { const a = ac(); if (a) { const an = a.createAnalyser(); an.fftSize = 1024; try { a.createMediaStreamSource(test.raw).connect(an); } catch {} test.an = an; test.buf = new Float32Array(1024); } }
    await fillDevices(); testBtn.textContent = '⏹️ Parar teste';
    const loop = () => { if (!test) return; const db = test.an ? dbOf(test) : -90; const pct = Math.max(0, Math.min(100, (db + 90) / 90 * 100)); meterFill.style.width = pct + '%';
      const thr = c.gateAuto ? -52 : c.gate; meterFill.classList.toggle('open', db > thr); raf = requestAnimationFrame(loop); };
    loop();
  };
  testBtn.onclick = () => test ? stopTest() : startTest();
  const toggleBg = () => { const cb = el('input', { type: 'checkbox', checked: !!c.bgSafe });
    cb.onchange = () => { c.bgSafe = cb.checked; saveVoiceCfg(c); V.cfg = c;
      if (V.room) { swapMic(); refreshIncoming(); for (const call of V.calls.values()) if (call._key && call._key.endsWith('screen-in') && call._remote) setupScreenAudio(call); refreshRoomView(); }
      if (test) startTest(); draw(); };
    return el('label', { class: 'check' }, cb, el('span', {}, el('b', { text: 'Modo segundo plano' }), el('br'),
      el('small', { class: 'muted', text: 'Deixa a call funcionando quando você sai do app. Desliga a IA de ruído e o volume acima de 100%, porque o celular corta esses recursos fora do app.' }))); };
  const toggleIn = () => { const cb = el('input', { type: 'checkbox', checked: !!c.aiIn }); cb.onchange = () => { c.aiIn = cb.checked; saveVoiceCfg(c); V.cfg = c; refreshIncoming(); };
    return el('label', { class: 'check' }, cb, el('span', {}, el('b', { text: 'Filtrar ruído de quem fala comigo' }), el('br'), el('small', { class: 'muted', text: 'Limpa o barulho do lado das outras pessoas antes de chegar em você, mesmo que elas não tenham ligado nada.' }))); };
  const toggle = (k, title, desc, disabled) => { const cb = el('input', { type: 'checkbox', checked: !!c[k] && !disabled, disabled: !!disabled }); cb.onchange = () => set(k, cb.checked, true);
    return el('label', { class: 'check' + (disabled ? ' dim' : '') }, cb, el('span', {}, el('b', { text: title }), el('br'), el('small', { class: 'muted', text: desc }))); };
  const range = (min, max, step, val, fmt, on) => { const r = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(val), class: 'vrange' }); const out = el('span', { class: 'muted', text: fmt(val) }); r.oninput = () => { out.textContent = fmt(+r.value); on(+r.value); }; return el('div', { class: 'vrange-row' }, r, out); };
  const draw = () => {
    const hq = c.mode === 'hq', thr = c.gateAuto ? -52 : c.gate;
    meterThr.style.left = Math.max(0, Math.min(100, (thr + 90) / 90 * 100)) + '%';
    const modeOpt = (k, title, desc) => el('button', { type: 'button', class: 'theme-opt' + (c.mode === k ? ' active' : ''), role: 'radio', 'aria-checked': String(c.mode === k), onclick: () => set('mode', k, true) }, el('b', { text: title }), el('small', { text: desc }));
    box.replaceChildren(
      el('h3', { class: 'section-title', text: 'Aparelhos' }),
      field('Microfone', selIn),
      canPickOutput() ? field('Saída de som (fone, caixinha…)', selOut) : el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Neste navegador a saída de som é escolhida pelo próprio aparelho (por exemplo, conectando o fone).' }),
      el('div', { class: 'field' }, el('span', { class: 'label', text: 'Teste' }), meter, el('div', { class: 'upload-row' }, testBtn, hearBtn),
        el('small', { class: 'muted', text: 'A barra fica rosa quando o seu som passa para a chamada. O tracinho é a sensibilidade. Com fone, "Ouvir minha voz" mostra como os outros te ouvem, já com a limpeza.' })),
      el('h3', { class: 'section-title', text: 'Sons de notificação' }),
      ...[['dm', 'Mensagem no privado', 'Apita quando alguém te manda mensagem no privado.'], ['mention', 'Quando me marcam', 'Apita quando alguém te menciona ou responde você num servidor.'], ['all', 'Toda mensagem nos servidores', 'Apita a cada mensagem nova nos canais (pode ficar barulhento).']].map(([k, title, desc]) => {
        const cb = el('input', { type: 'checkbox', checked: !!soundCfg()[k] });
        cb.onchange = () => { const n = soundCfg(); n[k] = cb.checked; try { localStorage.setItem('xodos-sounds', JSON.stringify(n)); } catch {} if (cb.checked) msgPing(k); };
        return el('label', { class: 'check' }, cb, el('span', {}, el('b', { text: title }), el('br'), el('small', { class: 'muted', text: desc })));
      }),
      el('h3', { class: 'section-title', text: 'Modo de áudio' }),
      el('div', { class: 'theme-grid', role: 'radiogroup', 'aria-label': 'Modo de áudio' },
        modeOpt('voice', 'Voz', 'Melhor sem fone. Tira eco e ruído, mas no celular o som fica com cara de ligação.'),
        modeOpt('hq', 'Alta qualidade', 'Use com fone. Som estéreo e mais nítido, sem o "modo ligação" do celular.')),
      hq ? el('p', { class: 'vnote', text: 'No modo alta qualidade o cancelamento de eco fica desligado. Sem fone, as pessoas podem ouvir o próprio eco. No iPhone o sistema ainda trata o microfone ligado como chamada, mas o som que você manda fica melhor.' }) : null,
      el('h3', { class: 'section-title', text: 'Processamento de voz' }),
      toggle('ai', 'Supressão de ruído forte (IA)', 'Limpa o barulho em volta o tempo todo, até enquanto você fala: rua, TV, ventilador, cachorro, teclado.', c.bgSafe),
      c.bgSafe ? null : toggleIn(),
      toggle('noise', 'Supressão de ruído do navegador', 'Uma limpeza mais leve, que soma com a de cima.'),
      toggle('echo', 'Cancelamento de eco', hq ? 'Desligado no modo alta qualidade.' : 'Evita que as pessoas se ouçam pelo seu alto-falante.', hq),
      toggle('agc', 'Ganho automático', hq ? 'Desligado no modo alta qualidade.' : 'Ajusta o volume da sua voz sozinho.', hq),
      el('h3', { class: 'section-title', text: 'Sensibilidade do microfone' }),
      toggle('gateAuto', 'Automática', 'O microfone só manda som quando você fala.'),
      c.gateAuto ? null : range(-90, -10, 1, c.gate, v => v + ' dB', v => { c.gate = v; saveVoiceCfg(c); V.cfg = c; meterThr.style.left = ((v + 90) / 90 * 100) + '%'; }),
      el('h3', { class: 'section-title', text: 'Modo do microfone' }),
      el('div', { class: 'theme-grid', role: 'radiogroup', 'aria-label': 'Modo do microfone' },
        el('button', { type: 'button', class: 'theme-opt' + (!c.ptt ? ' active' : ''), role: 'radio', 'aria-checked': String(!c.ptt), onclick: () => { c.ptt = false; saveVoiceCfg(c); V.cfg = c; applyMic(); draw(); refreshRoomView(); } }, el('b', { text: 'Detecção de voz' }), el('small', { text: 'O microfone manda som quando você fala.' })),
        el('button', { type: 'button', class: 'theme-opt' + (c.ptt ? ' active' : ''), role: 'radio', 'aria-checked': String(!!c.ptt), onclick: () => { c.ptt = true; saveVoiceCfg(c); V.cfg = c; applyMic(); draw(); refreshRoomView(); } }, el('b', { text: 'Apertar para falar' }), el('small', { text: 'O microfone só liga enquanto você segura uma tecla ou o botão.' }))),
      c.ptt ? el('div', { class: 'ptt-key-row' }, el('span', { text: 'Tecla:' }), el('kbd', { text: c.pttLabel || 'V' }),
        el('button', { type: 'button', class: 'btn small', text: 'Trocar tecla', onclick: e => { const b = e.currentTarget; b.textContent = 'Aperte a tecla…'; window.__pttCapture = true;
          const h = ev => { ev.preventDefault(); window.__pttCapture = false; document.removeEventListener('keydown', h, true); if (ev.code !== 'Escape') { c.pttKey = ev.code; c.pttLabel = ev.key === ' ' ? 'Espaço' : (ev.key.length === 1 ? ev.key.toUpperCase() : ev.key); saveVoiceCfg(c); V.cfg = c; } draw(); };
          document.addEventListener('keydown', h, true); } })) : null,
      c.ptt ? el('p', { class: 'vnote', text: 'No celular, segure o botão "Segure para falar" na sala. No computador, a tecla só funciona com a janela do Xodó\'S selecionada: o navegador não deixa sites ouvirem o teclado enquanto você está em outro programa, como um jogo. Para jogar e falar ao mesmo tempo, use a detecção de voz.' }) : null,
      el('h3', { class: 'section-title', text: 'Transmissão' }),
      toggle('autoPip', 'Janelinha ao sair do app', 'Quando você sai do Xodó\'S assistindo uma tela, ela continua numa janelinha flutuante (se o celular permitir).'),
      el('h3', { class: 'section-title', text: 'Volume' }),
      el('div', { class: 'field' }, el('span', { class: 'label', text: 'Volume do meu microfone' }), range(0, 2, .05, c.inVol, v => Math.round(v * 100) + '%', v => { c.inVol = v; saveVoiceCfg(c); V.cfg = c; if (V.chain && V.chain.gain) V.chain.gain.gain.value = v; if (test && test.gain) test.gain.gain.value = v; })),
      el('div', { class: 'field' }, el('span', { class: 'label', text: 'Volume das pessoas' }), range(0, 2, .05, c.outVol, v => Math.round(v * 100) + '%', v => { const ctx = ac(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); for (const cl of V.calls.values()) cl._boostTried = false; c.outVol = v; saveVoiceCfg(c); V.cfg = c; applyOutput(); })),
      el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'As configurações ficam salvas neste aparelho e valem na hora, mesmo no meio da chamada.' }));
    if (!test) testBtn.textContent = 'Testar microfone';
  };
  fillDevices().then(draw); draw();
  box._cleanup = stopTest;
  return box;
}
function openVoiceSettings() { openSettings('voz'); }

/* ---------------- aparência (claro / escuro) ---------------- */
function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('xodos-theme', t); } catch {}
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#17111a');
  syncSnow();
}
const snowOn = () => { try { return localStorage.getItem('xodos-snow') !== 'off'; } catch { return true; } };
function syncSnow() {
  const want = /^natal/.test(currentTheme()) && snowOn(), cur = document.querySelector('.snowfall');
  if (want && !cur && document.body) document.body.append(el('div', { class: 'snowfall', 'aria-hidden': 'true' }, el('i', { class: 's1' }), el('i', { class: 's2' })));
  else if (!want && cur) cur.remove();
}
// o tema também fica guardado na conta (style.th / style.sn): se o aparelho esquecer ao fechar, ele volta sozinho
const THEME_KEYS = ['light', 'dark', 'aqua', 'oceano', 'lavanda', 'menta', 'primavera', 'verao', 'outono', 'inverno', 'pordosol', 'meianoite', 'idol', 'natal', 'natal-dia', 'auto'];
let lookT = null;
function saveLook() {
  clearTimeout(lookT);
  lookT = setTimeout(async () => {
    if (!st.me) return;
    const style = { ...(st.me.style || {}), th: currentTheme(), sn: snowOn() ? 1 : 0 };
    try { await updateMe({ style }); const p = st.profiles.get(st.uid); if (p) p.style = style; } catch (e) { console.warn('tema', e); }
  }, 600);
}
function restoreLook() {
  const s0 = (st.me && st.me.style) || {};
  if (s0.sn === 0 || s0.sn === 1) { try { localStorage.setItem('xodos-snow', s0.sn ? 'on' : 'off'); } catch {} }
  if (THEME_KEYS.includes(s0.th) && s0.th !== currentTheme()) applyTheme(s0.th); else syncSnow();
}
function themePanel() {
  const opts = [['light', 'Rosinha 🎀', 'Clarinho, com corações e lacinhos'], ['dark', 'Noite rosa 🌙', 'Escurinho e aconchegante'],
    ['aqua', 'Aqua Splash 🌊', 'Água fresquinha, azul e turquesa'], ['oceano', 'Oceano 🐚', 'Fundo do mar à noite'], ['lavanda', 'Lavanda 💜', 'Lilás clarinho e florzinhas'],
    ['menta', 'Menta 🌿', 'Verdinho calmo, com folhinhas'], ['primavera', 'Primavera 🌸', 'Florzinhas, verde e rosinha'], ['verao', 'Verão ☀️', 'Sol, mar e um degradê quentinho'], ['outono', 'Outono 🍂', 'Folhas caindo, laranja e caramelo'], ['inverno', 'Inverno ❄️', 'Azul-gelo, branquinho e floquinhos'], ['pordosol', 'Pôr do sol 🌅', 'Laranja, coral e dourado'], ['idol', 'Idol 💜', 'Roxo, dourado e brilho de palco (estilo K/DA)'], ['meianoite', 'Meia-noite 🌌', 'Azul profundo e estrelinhas'], ['natal', 'Natalino 🎄', 'Neve, luzinhas e gorrinho do Papai Noel'], ['natal-dia', 'Natal de dia ☃️', 'Azul-gelo e vermelho, com neve e gorrinho'], ['auto', 'Automático', 'Segue o seu aparelho']];
  const grid = el('div', { class: 'theme-grid', role: 'radiogroup', 'aria-label': 'Tema' });
  const snow = el('input', { type: 'checkbox' }); snow.checked = snowOn();
  snow.onchange = () => { try { localStorage.setItem('xodos-snow', snow.checked ? 'on' : 'off'); } catch {} syncSnow(); saveLook(); };
  const snowRow = el('label', { class: 'snow-toggle' }, snow, 'Neve caindo na tela');
  const draw = () => { snowRow.hidden = !/^natal/.test(currentTheme()); grid.replaceChildren(...opts.map(([k, name, desc]) => el('button', { class: 'theme-opt' + (currentTheme() === k ? ' active' : ''), role: 'radio', 'aria-checked': String(currentTheme() === k), onclick: () => { applyTheme(k); draw(); saveLook(); } },
    el('div', { class: 'theme-prev ' + k, 'aria-hidden': 'true' }, el('i', { class: 'r' }), el('i', { class: 's' }), el('div', { class: 'c' }, el('span'), el('span'), el('span'))),
    el('b', { text: name }), el('small', { text: desc })))); };
  draw();
  return el('div', { class: 'field', style: 'gap:14px' }, el('h3', { class: 'section-title', text: 'Tema' }), grid, snowRow,
    el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'A escolha fica salva na sua conta: continua igual quando você fechar e abrir o app.' }));
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (currentTheme() === 'auto') applyTheme('auto'); });
applyTheme(currentTheme());

/* ---------------- administração ---------------- */
async function openAdmin(tab) {
  if (!isAdmin()) return;
  const { data: unlocked } = await sb.rpc('admin_unlocked'); st.adminUnlocked = !!unlocked;
  if (!st.adminUnlocked) {
    const btn = el('button', { class: 'btn primary', text: 'Mandar link para o meu email' }), info = el('p', { class: 'muted', style: 'margin:0' });
    const check = el('button', { class: 'btn', text: 'Já confirmei pelo email', hidden: true });
    let close, poll;
    const tryClaim = async (manual) => {
      const nonce = (() => { try { return localStorage.getItem('xodos-unlock'); } catch { return null; } })();
      if (!nonce) return;
      const { data } = await sb.rpc('admin_claim_unlock', { nonce });
      if (data) { try { localStorage.removeItem('xodos-unlock'); } catch {} clearInterval(poll); close(); toast('Painel liberado por 30 dias neste aparelho'); openAdmin(); }
      else if (manual) info.textContent = 'Ainda não chegou a confirmação. Abra o link do email e toque em "Sim, fui eu".';
    };
    btn.onclick = async () => {
      busy(btn, true, 'Enviando…');
      const nonce = b64(rand(24)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      try { localStorage.setItem('xodos-unlock', nonce); } catch {}
      // cliente separado, sem guardar sessão: o link funciona em qualquer navegador ou aparelho
      const otp = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'xodos-otp' } });
      const { error } = await otp.auth.signInWithOtp({ email: st.email, options: { shouldCreateUser: false, emailRedirectTo: BASE + '?liberar=' + nonce } });
      if (error) { busy(btn, false, 'Mandar link para o meu email'); info.textContent = /rate|seconds/i.test(error.message) ? 'Espere um pouco antes de pedir outro link.' : 'Não deu para enviar: ' + error.message; return; }
      btn.textContent = 'Link enviado'; check.hidden = false;
      info.textContent = 'Abra o email em qualquer aparelho ou navegador, toque no link e confirme "Sim, fui eu". O painel abre aqui sozinho.';
      clearInterval(poll); let n = 0; poll = setInterval(() => { if (++n > 200 || !document.body.contains(btn)) return clearInterval(poll); tryClaim(false); }, 3000);
    };
    check.onclick = () => tryClaim(true);
    close = modal('Painel da administração', el('div', { class: 'field', style: 'gap:14px' },
      el('p', { style: 'margin:0', text: 'Por segurança, o painel só abre com uma confirmação pelo seu email. Mesmo que alguém descubra sua senha, não consegue aprovar pessoas nem mexer no Xodó\'S sem acesso ao seu email.' }), btn, check, info),
      { onClose: () => clearInterval(poll) });
    tryClaim(false);
    return;
  }
  const body = el('div', { class: 'field', style: 'gap:12px' }), tabs = el('div', { class: 'tabs' });
  const T = { pedidos: 'Pedidos', convites: 'Convites', membros: 'Membros', canais: 'Canais', gifs: 'GIFs' };
  const show = async t => { tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.t === t)); body.replaceChildren(el('p', { class: 'muted', text: 'Carregando…' })); body.replaceChildren(await adminTab(t, () => show(t))); };
  for (const [k, v] of Object.entries(T)) tabs.append(el('button', { 'data-t': k, text: v + (k === 'pedidos' && pending().length ? ` (${pending().length})` : ''), onclick: () => show(k) }));
  const { data: until } = await sb.rpc('admin_unlock_until');
  let closeAdmin;
  const lockBtn = el('button', { class: 'btn small ghost', onclick: async () => {
    await sb.rpc('admin_lock'); st.adminUnlocked = false; closeAdmin(); renderAll(); toast('Painel trancado');
  } }, icon('i-lock'), 'Trancar o painel agora');
  const status = el('div', { class: 'unlock-status' },
    el('span', { text: until ? 'Liberado neste aparelho até ' + new Date(until).toLocaleDateString('pt-BR') : 'Liberado por enquanto (até 1 hora)' }), lockBtn);
  closeAdmin = modal('Painel da administração', el('div', { class: 'field', style: 'gap:16px' }, status, tabs, body), { wide: true });
  show(typeof tab === 'string' && T[tab] ? tab : (pending().length ? 'pedidos' : 'convites'));
}
async function rpc(name, args) { const r = await sb.rpc(name, args); if (r.error) { toast(/ADMIN_BLOQUEADO/.test(r.error.message) ? 'O painel trancou de novo. Peça um novo link por email.' : 'Erro: ' + r.error.message); throw r.error; } return r.data; }
function tempPassword() { const A = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...rand(14)].map(n => A[n % A.length]).join(''); }
async function adminTab(t, reload) {
  const row = (p, ...acts) => el('div', { class: 'list-row' }, avatarEl(p, 32), el('div', { class: 't' }, el('b', { text: p.display_name }), el('small', { text: '@' + p.username })), el('div', { class: 'acts' }, ...acts));
  if (t === 'pedidos') {
    const list = pending();
    if (!list.length) return el('p', { class: 'muted', text: 'Nenhum pedido esperando. Quando alguém criar conta com um convite, aparece aqui.' });
    return el('div', { class: 'field', style: 'gap:8px' }, list.map(p => row(p,
      el('button', { class: 'btn small primary', text: 'Aprovar', onclick: async () => { await rpc('admin_set_approved', { uid: p.id, ok: true }); p.approved = true; renderAll(); toast(p.display_name + ' entrou no Xodó\'S'); reload(); } }),
      el('button', { class: 'btn small danger', text: 'Recusar', onclick: async () => { await rpc('admin_remove_user', { uid: p.id }); st.profiles.delete(p.id); renderAll(); reload(); } }))));
  }
  if (t === 'convites') {
    const [{ data }, { data: usesData }] = await Promise.all([sb.from('invites').select('*').order('created_at', { ascending: false }), sb.from('invite_uses').select('*').order('used_at')]);
    const usesBy = new Map(); for (const u of usesData || []) { if (!usesBy.has(u.code)) usesBy.set(u.code, []); usesBy.get(u.code).push(u.user_id); }
    const out = el('div');
    let qty = 1;
    const qtyRow = el('div', { class: 'qty-row', role: 'radiogroup', 'aria-label': 'Para quantas pessoas' });
    const drawQty = () => qtyRow.replaceChildren(...[1, 2, 3, 4, 5].map(n => el('button', { type: 'button', class: 'qty' + (qty === n ? ' on' : ''), role: 'radio', 'aria-checked': String(qty === n), onclick: () => { qty = n; drawQty(); mk.textContent = n === 1 ? 'Criar convite para 1 pessoa' : `Criar convite para até ${n} pessoas`; } }, n === 1 ? '1 pessoa' : n + ' pessoas')));
    const mk = el('button', { class: 'btn primary', text: 'Criar convite para 1 pessoa' });
    drawQty();
    mk.onclick = async () => {
      const n = qty, code = await rpc('admin_create_invite', { max_uses: n }); const link = BASE + '?convite=' + code;
      out.replaceChildren(el('p', { class: 'muted', style: 'margin:0', text: n === 1
        ? 'Mande este link só para a pessoa convidada. Ele vale para uma conta e vence em 7 dias. Mesmo usando o convite, a pessoa só entra depois que você aprovar.'
        : `Este link vale para até ${n} pessoas e vence em 7 dias. Quando ${n} pessoas usarem, ele acaba. Cada uma só entra depois que você aprovar.` }),
        el('div', { class: 'code-box', style: 'font-size:14px', text: link }), el('button', { class: 'btn small', text: 'Copiar link', onclick: () => copyText(link) }));
      setTimeout(reload, 50000);
    };
    const rows = (data || []).map(i => {
      const max = i.max_uses || 1, used = i.uses || (i.used_by ? 1 : 0), full = used >= max, expired = new Date(i.expires_at) < new Date();
      const who = (usesBy.get(i.code) || (i.used_by ? [i.used_by] : [])).map(id => (st.profiles.get(id) || {}).display_name || 'alguém');
      const dead = full || expired;
      const status = full ? `Esgotado (${used} de ${max}) · não funciona mais`
        : expired ? `⌛ Vencido${used ? ` (${used} de ${max} usados)` : ''} · não funciona mais`
        : `Valendo · ${max === 1 ? 'para 1 pessoa' : `${used} de ${max} vagas usadas`} · vence em ${new Date(i.expires_at).toLocaleDateString('pt-BR')}`;
      return el('div', { class: 'list-row' }, el('div', { class: 't' },
          el('b', {}, el('span', { text: i.code, style: 'font-family:ui-monospace,monospace;letter-spacing:.08em' }), max > 1 ? el('span', { class: 'inv-badge', text: `até ${max}` }) : null),
          el('small', { class: dead ? 'inv-dead' : 'inv-ok', text: status }),
          who.length ? el('small', { class: 'muted', text: 'Usado por: ' + who.join(', ') }) : null,
          max > 1 && !dead ? el('div', { class: 'inv-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.round(used / max * 100)}%` })) : null),
        el('div', { class: 'acts' }, !dead ? el('button', { class: 'btn small', text: 'Copiar link', onclick: () => copyText(BASE + '?convite=' + i.code) }) : null,
          el('button', { class: 'btn small ghost', text: 'Apagar', onclick: async () => { await sb.from('invites').delete().eq('code', i.code); reload(); } })));
    });
    return el('div', { class: 'field', style: 'gap:10px' }, el('span', { class: 'label', text: 'Para quantas pessoas?' }), qtyRow, mk, out, el('h3', { class: 'section-title', text: 'Convites criados' }), ...(rows.length ? rows : [el('p', { class: 'muted', text: 'Nenhum convite ainda.' })]));
  }
  if (t === 'membros') {
    const list = members().filter(p => p.id !== st.uid);
    if (!list.length) return el('p', { class: 'muted', text: 'Ainda não tem outros membros.' });
    return el('div', { class: 'field', style: 'gap:8px' },
      el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Senha temporária: para quem perdeu a senha. A pessoa entra com ela, cria uma nova e usa o código de recuperação dela para recuperar as conversas privadas. Você nunca consegue ler essas conversas.' }),
      list.map(p => { const out = el('div', { style: 'width:100%' });
        const r = row(p,
          el('button', { class: 'btn small', text: 'Senha temporária', onclick: async () => { const pw = tempPassword(); await rpc('admin_reset_password', { uid: p.id, temp_password: pw });
            out.replaceChildren(el('div', { class: 'code-box', style: 'font-size:15px;margin-top:6px', text: pw }), el('small', { class: 'muted', text: 'Passe para ' + p.display_name + ' por um meio seguro. Ela vai precisar criar uma senha nova ao entrar.' })); } }),
          el('button', { class: 'btn small danger', text: 'Remover', onclick: async e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Remover mesmo?'; return; }
            await rpc('admin_remove_user', { uid: p.id }); st.profiles.delete(p.id); renderAll(); reload(); } }));
        r.append(out); return r; }));
  }
  if (t === 'canais') {
    const name = el('input', { class: 'input', placeholder: 'Nome do canal', maxlength: '40' });
    const topic = el('input', { class: 'input', placeholder: 'Assunto (opcional)', maxlength: '120' });
    const kind = el('select', { class: 'input' }, el('option', { value: 'text', text: 'Canal de texto' }), el('option', { value: 'voice', text: 'Sala de voz' }));
    const add = el('button', { class: 'btn primary', text: 'Criar' });
    add.onclick = async () => {
      let n = name.value.trim(); if (!n) return toast('Dê um nome ao canal.');
      if (kind.value === 'text') n = n.toLowerCase().replace(/\s+/g, '-');
      const { error } = await sb.from('channels').insert({ server_id: mainServer().id, name: n, kind: kind.value, topic: topic.value.trim(), position: st.channels.length });
      if (error) return toast('Não deu para criar o canal.');
      await loadChannels(); renderAll(); reload();
    };
    const rows = serverChannels(mainServer().id).map(c => el('div', { class: 'list-row' }, icon(c.kind === 'voice' ? 'i-speaker' : 'i-hash'), el('div', { class: 't' }, el('b', { text: c.name }), c.topic ? el('small', { text: c.topic }) : null),
      el('div', { class: 'acts' }, el('button', { class: 'btn small danger', text: 'Apagar', onclick: async e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Apaga tudo do canal?'; return; }
        const { error } = await sb.from('channels').delete().eq('id', c.id); if (error) return toast('Não deu para apagar.'); await loadChannels(); renderAll(); if (st.view && st.view.id === c.id) setView(firstChannel()); reload(); } }))));
    return el('div', { class: 'field', style: 'gap:10px' }, el('h3', { class: 'section-title', text: 'Novo canal' }), kind, name, topic, add, el('h3', { class: 'section-title', text: 'Canais' }), ...rows,
      el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Apagar um canal de texto apaga todas as mensagens dele. As imagens enviadas nele são apagadas pelas próprias pessoas ao apagar as mensagens.' }));
  }
  if (t === 'gifs') {
    const k = el('input', { class: 'input', value: st.giphyKey, placeholder: 'Cole a chave do GIPHY aqui', autocomplete: 'off' });
    const save = el('button', { class: 'btn primary', text: 'Salvar chave' });
    save.onclick = async () => { const { error } = await sb.from('settings').update({ value: k.value.trim() }).eq('key', 'giphy_key'); if (error) return toast('Não deu para salvar.'); st.giphyKey = k.value.trim(); toast('Busca de GIFs ativada!'); };
    return el('div', { class: 'field', style: 'gap:12px' },
      el('p', { style: 'margin:0', text: 'Para a busca de GIFs funcionar, crie uma chave grátis no GIPHY:' }),
      el('ol', { style: 'margin:0;padding-left:20px;display:grid;gap:4px' }, el('li', {}, 'Entre em ', el('a', { href: 'https://developers.giphy.com/dashboard/', target: '_blank', rel: 'noopener noreferrer', text: 'developers.giphy.com' }), ' e crie uma conta.'),
        el('li', { text: 'Clique em "Create an API Key", escolha "API" e dê o nome Xodó\'S.' }), el('li', { text: 'Copie a chave e cole aqui.' })),
      el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Essa chave só serve para buscar GIFs. Ela fica visível para os membros do Xodó\'S (é assim que a busca funciona no navegador), mas não dá acesso a nada seu.' }),
      k, save);
  }
}


/* ---------------- servidores ---------------- */
let refreshTimer, rolesTimer;
function refreshRoles() { clearTimeout(rolesTimer); rolesTimer = setTimeout(async () => { await loadRoles(); renderAll(); refreshFeedColors(); }, 250); }
function refreshServers() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    await Promise.all([loadServers(), loadChannels(), loadProfiles().catch(() => {})]);
    renderAll();
    if (st.view && st.view.kind !== 'dm' && st.view.kind !== 'kaka' && st.view.kind !== 'friends' && !st.channels.some(c => c.id === st.view.id)) { toast('Você não está mais nesse servidor.'); setView(firstChannel(st.server)); }
  }, 250);
}
function iconPicker(current, onPick) {
  const prev = el('div', { class: 'srv-prev' });
  const show = (url, txt) => prev.replaceChildren(url ? el('img', { src: url, alt: '' }) : el('span', { text: txt || '?' }));
  show(null, current.initials);
  if (current.path) signedUrl('media', current.path).then(u => u && show(u));
  const btn = el('button', { class: 'btn small', type: 'button', text: 'Escolher ícone (pode ser GIF)' });
  btn.onclick = () => { const f = el('input', { type: 'file', accept: IMG_TYPES.join(',') }); f.onchange = () => { const x = f.files[0]; if (x && checkImage(x, 8)) { show(URL.createObjectURL(x)); onPick(x); } }; f.click(); };
  return { el: el('div', { class: 'srv-icon-row' }, prev, btn), setText: t => { if (!prev.querySelector('img')) show(null, t); } };
}
async function uploadServerIcon(file) {
  const path = `${st.uid}/server-${uuid()}.${extOf(file)}`;
  const { error } = await sb.storage.from('media').upload(path, file, { contentType: file.type });
  if (error) throw error; return path;
}
function openCreateServer() {
  let file = null, close;
  const name = el('input', { class: 'input', maxlength: '40', placeholder: 'Ex.: Turma do vôlei' });
  const pick = iconPicker({ initials: '?' }, f => file = f);
  name.oninput = () => pick.setText(name.value.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?');
  const err = el('div', { class: 'err' }), btn = el('button', { class: 'btn primary', text: 'Criar servidor' });
  btn.onclick = async () => {
    const n = name.value.trim(); if (!n) return err.textContent = 'Dê um nome ao servidor.';
    busy(btn, true, 'Criando…');
    const { data: sid, error } = await sb.rpc('create_server', { server_name: n });
    if (error) { busy(btn, false, 'Criar servidor'); return err.textContent = /LIMITE/.test(error.message) ? 'Você já é dono de 10 servidores.' : 'Não deu para criar: ' + error.message; }
    if (file) { try { const path = await uploadServerIcon(file); await sb.from('servers').update({ icon_path: path }).eq('id', sid); } catch { toast('O servidor foi criado, mas o ícone não subiu.'); } }
    await Promise.all([loadServers(), loadChannels()]);
    close(); openServer(sid);
    toast('Servidor criado! Chame o pessoal nas configurações.');
  };
  close = modal('Criar servidor', el('div', { class: 'field', style: 'gap:14px' },
    el('p', { class: 'muted', style: 'margin:0', text: 'Um cantinho separado, com canais e salas de voz só seus. Você escolhe quem entra, entre as pessoas do Xodó\'S.' }),
    pick.el, field('Nome do servidor', name), err, btn));
  name.focus();
}
function openChannelCreate(sv, kind = 'text') {
  let close;
  const name = el('input', { class: 'input', placeholder: kind === 'voice' ? 'Ex.: Cinema' : 'Ex.: memes', maxlength: '40' });
  const topic = el('input', { class: 'input', placeholder: 'Assunto (opcional)', maxlength: '120' });
  const type = el('select', { class: 'input' }, el('option', { value: 'text', text: 'Canal de texto' }), el('option', { value: 'voice', text: 'Sala de voz' }));
  type.value = kind;
  const btn = el('button', { class: 'btn primary', text: 'Criar canal' });
  btn.onclick = async () => {
    let n = name.value.trim(); if (!n) return toast('Dê um nome ao canal.');
    if (type.value === 'text') n = n.toLowerCase().replace(/\s+/g, '-');
    busy(btn, true, 'Criando…');
    const { data, error } = await sb.from('channels').insert({ server_id: sv.id, name: n, kind: type.value, topic: topic.value.trim(), position: serverChannels(sv.id).length }).select().single();
    if (error) { busy(btn, false, 'Criar canal'); return toast(sv.is_main ? 'Destrave o painel da administração pelo email antes (no escudo).' : 'Não deu para criar o canal.'); }
    await loadChannels(); close(); setView({ kind: data.kind === 'voice' ? 'room' : 'channel', id: data.id });
  };
  close = modal('Novo canal em ' + sv.name, el('div', { class: 'field', style: 'gap:12px' }, field('Tipo', type), field('Nome', name), field('Assunto', topic), btn));
  name.focus();
}
// volta para o servidor principal (se a pessoa estiver nele) ou para Amigos
function goHome() { const m = mainServer() || st.servers[0]; if (m) openServer(m.id); else setView({ kind: 'friends', id: 'all' }); }
async function leaveServer(sv) {
  actionSheet('Sair de ' + sv.name + '? Para voltar, o dono precisa te adicionar de novo.', [{ label: 'Sim, sair', icon: 'i-x', danger: true, run: async () => {
    if (V.room && serverChannels(sv.id).some(c => c.id === V.room)) leaveRoom();
    const { error } = await sb.from('server_members').delete().eq('server_id', sv.id).eq('user_id', st.uid);
    if (error) return toast('Não deu para sair.');
    await Promise.all([loadServers(), loadChannels()]); goHome(); toast('Você saiu de ' + sv.name + '.');
  } }]);
}
function openServerSettings(sv, startTab) {
  const body = el('div'), tabs = el('div', { class: 'tabs' });
  const T = sv.is_main ? { geral: 'Geral', membros: 'Membros', cargos: 'Cargos', canais: 'Canais' } : { geral: 'Geral', membros: 'Membros', cargos: 'Cargos', canais: 'Canais' };
  let close;
  const show = t => { tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.t === t)); body.replaceChildren(srvTab(t, () => show(t))); };
  for (const [k, v] of Object.entries(T)) tabs.append(el('button', { 'data-t': k, text: v, onclick: () => show(k) }));
  const srvTab = (t, reload) => {
    const cur = st.servers.find(x => x.id === sv.id) || sv;
    if (t === 'geral') {
      let file = null;
      const name = el('input', { class: 'input', maxlength: '40', value: cur.name });
      const pick = iconPicker({ path: cur.icon_path, initials: serverInitials(cur) }, f => file = f);
      const save = el('button', { class: 'btn primary', text: 'Salvar' });
      save.onclick = async () => {
        const n = name.value.trim(); if (!n) return toast('Dê um nome ao servidor.');
        busy(save, true, 'Salvando…');
        try {
          const upd = { name: n };
          if (file) upd.icon_path = await uploadServerIcon(file);
          const { error } = await sb.from('servers').update(upd).eq('id', cur.id); if (error) throw error;
          if (file && cur.icon_path) sb.storage.from('media').remove([cur.icon_path]);
          await loadServers(); renderAll(); toast('Servidor salvo!');
        } catch { toast(cur.is_main ? 'Destrave o painel da administração pelo email antes (no escudo).' : 'Não deu para salvar.'); }
        busy(save, false, 'Salvar');
      };
      const kids = [pick.el, field('Nome do servidor', name), save];
      if (!cur.is_main) {
        const del = el('button', { class: 'btn danger', text: 'Apagar servidor' });
        del.onclick = async () => {
          if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Apagar tudo mesmo? Canais e mensagens somem.'; return; }
          if (V.room && serverChannels(cur.id).some(c => c.id === V.room)) leaveRoom();
          const { error } = await sb.from('servers').delete().eq('id', cur.id);
          if (error) return toast('Não deu para apagar.');
          if (cur.icon_path) sb.storage.from('media').remove([cur.icon_path]);
          await Promise.all([loadServers(), loadChannels()]); close(); goHome(); toast('Servidor apagado.');
        };
        kids.push(el('h3', { class: 'section-title', text: 'Zona de perigo' }), el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Apagar o servidor apaga todos os canais e mensagens dele. Não dá para desfazer.' }), del);
      }
      return el('div', { class: 'field', style: 'gap:14px' }, ...kids);
    }
    if (t === 'membros') {
      const owner = serverOwner(cur);
      const inside = serverMembers(cur), ids = new Set(inside.map(p => p.id));
      const outside = members().filter(p => !ids.has(p.id));
      const row = (p, act) => el('div', { class: 'list-row' }, avatarEl(p, 32), el('div', { class: 't' }, el('b', {}, p.display_name, p.id === owner ? el('span', { class: 'crown', text: ' ♛ dono' }) : null), el('small', { text: '@' + p.username })), el('div', { class: 'acts' }, act));
      return el('div', { class: 'field', style: 'gap:8px' },
        el('h3', { class: 'section-title', text: `No servidor — ${inside.length}` }),
        ...inside.map(p => row(p, p.id === owner ? null : el('button', { class: 'btn small ghost', text: 'Remover', onclick: async () => {
          const { error } = await sb.from('server_members').delete().eq('server_id', cur.id).eq('user_id', p.id); if (error) return toast(cur.is_main ? 'Destrave o painel da administração pelo email antes (no escudo).' : 'Não deu para remover.');
          await loadServers(); renderAll(); reload(); } }))),
        el('h3', { class: 'section-title', text: 'Adicionar pessoas' }),
        ...(outside.length ? outside.map(p => row(p, el('button', { class: 'btn small primary', text: 'Adicionar', onclick: async () => {
          const { error } = await sb.rpc('add_server_member', { s: cur.id, uid: p.id }); if (error) return toast(cur.is_main ? 'Destrave o painel da administração pelo email antes (no escudo).' : 'Não deu para adicionar.');
          await loadServers(); renderAll(); toast(p.display_name + ' entrou em ' + cur.name); reload(); } })))
          : [el('p', { class: 'muted', style: 'margin:0', text: 'Todo mundo do Xodó\'S já está aqui.' })]));
    }
    if (t === 'cargos') return rolesTab(cur, reload);
    const chans = serverChannels(cur.id);
    return el('div', { class: 'field', style: 'gap:8px' },
      el('button', { class: 'btn primary', onclick: () => { close(); openChannelCreate(cur); } }, icon('i-plus'), 'Novo canal'),
      ...chans.map(c => el('div', { class: 'list-row' }, icon(c.kind === 'voice' ? 'i-speaker' : 'i-hash'), el('div', { class: 't' }, el('b', { text: c.name }), c.topic ? el('small', { text: c.topic }) : null),
        el('div', { class: 'acts' }, el('button', { class: 'btn small danger', text: 'Apagar', onclick: async e => {
          const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Apaga tudo do canal?'; return; }
          const { error } = await sb.from('channels').delete().eq('id', c.id); if (error) return toast(cur.is_main ? 'Destrave o painel da administração pelo email antes.' : 'Não deu para apagar.');
          await loadChannels(); renderAll(); if (st.view && st.view.id === c.id) setView(firstChannel(cur.id)); reload(); } })))),
      el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Apagar um canal apaga todas as mensagens dele.' }));
  };
  close = modal(sv.name, el('div', { class: 'field', style: 'gap:16px' }, tabs, body), { wide: true });
  show(startTab && T[startTab] ? startTab : 'geral');
}


/* ---------------- cargos (configurações do servidor) ---------------- */
const ROLE_COLORS = ['#FF3E96', '#EE6AA7', '#FF83FA', '#B865F0', '#6C8CFF', '#3FB8C4', '#3FC27A', '#F2B33D', '#FF7A45', '#E5484D'];
function rolesTab(sv, reload) {
  const err = sv.is_main ? 'Destrave o painel da administração pelo email antes (no escudo).' : 'Não deu para salvar.';
  const roles = serverRoles(sv.id);
  const editor = el('div');
  const openEditor = (role) => {
    const r = role || { name: '', color: ROLE_COLORS[roles.length % ROLE_COLORS.length], can_manage: false };
    let color = r.color;
    const name = el('input', { class: 'input', maxlength: '30', value: r.name, placeholder: 'Ex.: Melhores amigas' });
    const sw = el('div', { class: 'swatches' });
    const custom = el('input', { type: 'color', value: color, 'aria-label': 'Outra cor', title: 'Outra cor' });
    const drawSw = () => sw.replaceChildren(...ROLE_COLORS.map(c => el('button', { type: 'button', class: 'swatch' + (c.toLowerCase() === color.toLowerCase() ? ' on' : ''), style: `--rc:${c}`, 'aria-label': 'Cor ' + c, onclick: () => { color = c; custom.value = c; drawSw(); prevName(); } })), custom);
    custom.oninput = () => { color = custom.value; drawSw(); prevName(); };
    const mod = el('input', { type: 'checkbox', checked: !!r.can_manage });
    const preview = el('span', { class: 'role-chip on', style: `--rc:${color}` });
    const prevName = () => { preview.style.setProperty('--rc', color); preview.replaceChildren(el('span', { class: 'role-dot' }), name.value.trim() || 'Nome do cargo'); };
    name.oninput = prevName; drawSw(); prevName();
    const save = el('button', { class: 'btn primary', text: role ? 'Salvar cargo' : 'Criar cargo' });
    save.onclick = async () => {
      const n = name.value.trim(); if (!n) return toast('Dê um nome ao cargo.');
      if (slug(n) === 'todos') return toast('"todos" já é usado para marcar todo mundo. Escolha outro nome.');
      busy(save, true, 'Salvando…');
      const row = { name: n, color, can_manage: mod.checked };
      const q = role ? sb.from('roles').update(row).eq('id', role.id) : sb.from('roles').insert({ ...row, server_id: sv.id, position: roles.length ? Math.max(...roles.map(x => x.position)) + 1 : 0 });
      const { error } = await q;
      if (error) { busy(save, false, role ? 'Salvar cargo' : 'Criar cargo'); return toast(err); }
      await loadRoles(); renderAll(); refreshFeedColors(); toast(role ? 'Cargo salvo!' : 'Cargo criado! Agora toque no perfil de alguém para dar o cargo.'); reload();
    };
    const people = role ? el('div', { class: 'field', style: 'gap:6px' }, el('div', { class: 'label', text: 'Quem tem esse cargo' }),
      ...serverMembers(sv).map(p => { const has = st.mroles.some(m => m.role_id === role.id && m.user_id === p.id);
        const cb = el('input', { type: 'checkbox', checked: has });
        cb.onchange = async () => { const { error } = await sb.rpc('set_member_role', { role: role.id, uid: p.id, give: cb.checked }); if (error) { cb.checked = !cb.checked; return toast(err); } await loadRoles(); renderMembers(); refreshFeedColors(); };
        return el('label', { class: 'check person' }, cb, avatarEl(p, 26), p.display_name); })) : null;
    editor.replaceChildren(el('div', { class: 'role-editor' },
      el('h3', { class: 'section-title', text: role ? 'Editar cargo' : 'Novo cargo' }), preview,
      field('Nome', name), el('div', { class: 'field' }, el('span', { class: 'label', text: 'Cor' }), sw),
      el('label', { class: 'check' }, mod, el('span', {}, el('b', { text: 'Moderação' }), el('br'), el('small', { class: 'muted', text: 'Pode criar e apagar canais e apagar mensagens de qualquer pessoa neste servidor.' }))),
      save, people));
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const move = async (r, dir) => {
    const i = roles.indexOf(r), j = i + dir; if (j < 0 || j >= roles.length) return;
    const o = roles[j];
    const a = await sb.from('roles').update({ position: o.position }).eq('id', r.id);
    const b = await sb.from('roles').update({ position: r.position === o.position ? r.position + dir * -1 : r.position }).eq('id', o.id);
    if (a.error || b.error) return toast(err);
    await loadRoles(); renderAll(); refreshFeedColors(); reload();
  };
  return el('div', { class: 'field', style: 'gap:8px' },
    el('p', { class: 'muted', style: 'margin:0;font-size:13px', text: 'Cargos dão cor ao nome, separam a lista de membros e podem ser marcados com @. O cargo mais alto da lista define a cor da pessoa.' }),
    el('button', { class: 'btn primary', onclick: () => openEditor(null) }, icon('i-plus'), 'Novo cargo'),
    ...roles.map((r, i) => el('div', { class: 'list-row' }, el('span', { class: 'role-dot big', style: `--rc:${r.color}` }),
      el('div', { class: 't' }, el('b', { text: r.name + (r.can_manage ? ' 🛡️' : '') }), el('small', { text: st.mroles.filter(m => m.role_id === r.id).length + ' pessoa(s) · marcar com @' + slug(r.name) })),
      el('div', { class: 'acts' },
        el('button', { class: 'btn small ghost', 'aria-label': 'Subir', disabled: i === 0, onclick: () => move(r, -1) }, '↑'),
        el('button', { class: 'btn small ghost', 'aria-label': 'Descer', disabled: i === roles.length - 1, onclick: () => move(r, 1) }, '↓'),
        el('button', { class: 'btn small', text: 'Editar', onclick: () => openEditor(r) }),
        el('button', { class: 'btn small danger', text: 'Apagar', onclick: async e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Apagar mesmo?'; return; }
          const { error } = await sb.from('roles').delete().eq('id', r.id); if (error) return toast(err); await loadRoles(); renderAll(); refreshFeedColors(); reload(); } })))),
    roles.length ? null : el('p', { class: 'muted', style: 'margin:0', text: 'Nenhum cargo ainda.' }),
    editor);
}
function refreshFeedColors() { if (st.view && st.view.kind === 'channel') renderFeed(false); }

/* ---------------- marcação: sugestões ao digitar @ ---------------- */
function mentionPicker(ta, wrap, v) {
  const pop = el('div', { class: 'mention-pop', role: 'listbox', hidden: true });
  wrap.append(pop);
  let items = [], idx = 0, range = null;
  const norm = x => String(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const close = () => { pop.hidden = true; items = []; ta.dataset.mpOpen = ''; };
  const pick = it => {
    if (!range) return;
    const before = ta.value.slice(0, range.start), after = ta.value.slice(range.end);
    const ins = '@' + it.token + ' ';
    ta.value = before + ins + after;
    const pos = before.length + ins.length; ta.setSelectionRange(pos, pos); ta.focus(); close();
  };
  const update = () => {
    if (v.kind === 'dm') return close();
    const caret = ta.selectionStart, upto = ta.value.slice(0, caret);
    const m = upto.match(/(^|\s)@([\p{L}0-9_.\-]{0,30})$/u);
    if (!m) return close();
    const q = norm(m[2]); range = { start: caret - m[2].length - 1, end: caret };
    const sv = serverOf(v.id);
    const people = serverMembers(sv).filter(p => p.id !== st.uid && (norm(p.username).startsWith(q) || norm(p.display_name).includes(q)))
      .slice(0, 6).map(p => ({ token: p.username, node: [avatarEl(p, 24), el('b', { text: p.display_name }), el('small', { text: '@' + p.username })] }));
    const roles = sv ? serverRoles(sv.id).filter(r => slug(r.name).includes(q) || norm(r.name).includes(q)).slice(0, 4)
      .map(r => ({ token: slug(r.name), node: [el('span', { class: 'role-dot', style: `--rc:${r.color}` }), el('b', { text: r.name }), el('small', { text: 'marca todo mundo do cargo' })] })) : [];
    const all = canModerate(sv) && 'todos'.startsWith(q) ? [{ token: 'todos', node: [el('span', { class: 'mp-ico', text: '📣' }), el('b', { text: '@todos' }), el('small', { text: 'avisa todo mundo do servidor' })] }] : [];
    items = [...people, ...roles, ...all]; idx = 0;
    if (!items.length) return close();
    pop.replaceChildren(...items.map((it, i) => el('button', { type: 'button', class: 'mp-item' + (i === idx ? ' on' : ''), role: 'option', onmousedown: e => e.preventDefault(), onclick: () => pick(it) }, ...it.node)));
    pop.hidden = false; ta.dataset.mpOpen = '1';
  };
  const highlight = () => [...pop.children].forEach((c, i) => c.classList.toggle('on', i === idx));
  ta.addEventListener('input', update);
  ta.addEventListener('click', update);
  ta.addEventListener('blur', () => setTimeout(close, 150));
  ta.addEventListener('keydown', e => {
    if (pop.hidden || !items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); idx = (idx + 1) % items.length; highlight(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); idx = (idx - 1 + items.length) % items.length; highlight(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); pick(items[idx]); }
    else if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); }
  });
}


/* ---------------- janelinha da transmissão (Picture-in-Picture) e mini-tela ---------------- */
// transmissão ao vivo nunca fica pausada: o iPhone pausa o vídeo ao sair da tela cheia/janelinha ou do app
// prévia da sua própria tela: leve (15 quadros), reaproveitada, e desligada enquanto você está no jogo
function selfPreview() {
  if (!V.screen) return el('div');
  if (!V.preview || V.preview._of !== V.screen) {
    dropSelfPreview();
    const t = V.screen.getVideoTracks()[0];
    let track = t;
    try { track = t.clone(); track.applyConstraints({ frameRate: { max: 15 } }).catch(() => {}); } catch { track = t; }
    const v = el('video', { autoplay: true, playsinline: '' }); v.muted = true;
    v._of = V.screen; v._track = track; v._stream = new MediaStream([track]);
    V.preview = v;
  }
  const v = V.preview;
  if (!previewAway() && v.srcObject !== v._stream) { v.srcObject = v._stream; v.play().catch(() => {}); }
  return v;
}
function dropSelfPreview() { const v = V.preview; V.preview = null; if (!v) return; v.srcObject = null; if (v._track && v._of && v._track !== v._of.getVideoTracks()[0]) v._track.stop(); v.remove(); }
const previewAway = () => document.hidden || !document.hasFocus();
function syncPreview() {
  const v = V.preview; if (!v) return;
  if (previewAway()) { if (v.srcObject) v.srcObject = null; }
  else if (v._stream && v.srcObject !== v._stream) { v.srcObject = v._stream; v.play().catch(() => {}); }
}
document.addEventListener('visibilitychange', syncPreview);
window.addEventListener('blur', () => setTimeout(syncPreview, 50)); // foi para o jogo
window.addEventListener('focus', syncPreview);
function keepLive(v) {
  if (v._live) return v; v._live = true;
  const resume = () => { if (v.srcObject && v.isConnected) setTimeout(() => v.play().catch(() => {}), 60); };
  ['pause', 'webkitendfullscreen', 'leavepictureinpicture', 'webkitpresentationmodechanged', 'stalled', 'suspend'].forEach(ev => v.addEventListener(ev, resume));
  return v;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) document.querySelectorAll('video').forEach(v => { if (v.srcObject && v.paused) v.play().catch(() => {}); }); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.querySelectorAll('video').forEach(v => { if (v.srcObject && v.paused) v.play().catch(() => {}); }); });
function screenVideo(uid, stream) {
  let v = V.screenVideos.get(uid);
  if (!v) {
    v = el('video', { autoplay: true, playsinline: '', autopictureinpicture: '' });
    v.dataset.uid = uid; keepLive(v);
    try { v.autoPictureInPicture = true; } catch {}
    v.addEventListener('leavepictureinpicture', () => { refreshRoomView(); renderMini(); trackWatch(); });
    v.addEventListener('enterpictureinpicture', () => setTimeout(trackWatch, 100));
    V.screenVideos.set(uid, v);
  }
  if (v.srcObject !== stream) v.srcObject = stream;
  v.muted = true;
  v.play().catch(() => {});
  return v;
}
function dropScreenVideo(uid) {
  const v = V.screenVideos.get(uid); if (!v) return;
  if (document.pictureInPictureElement === v) document.exitPictureInPicture().catch(() => {});
  v.srcObject = null; v.remove(); V.screenVideos.delete(uid);
}
const canPip = v => !!(v && ((document.pictureInPictureEnabled && v.requestPictureInPicture) || v.webkitSupportsPresentationMode && v.webkitSupportsPresentationMode('picture-in-picture')));
async function openPip(v) {
  try {
    if (document.pictureInPictureElement === v) return document.exitPictureInPicture();
    if (v.requestPictureInPicture) await v.requestPictureInPicture();
    else if (v.webkitSetPresentationMode) v.webkitSetPresentationMode('picture-in-picture');
  } catch { toast('Este aparelho não deixou abrir a janelinha. Tente pela tela cheia e depois saia do app.'); }
}
function firstScreenVideo() { for (const [uid] of V.screens) { const v = V.screenVideos.get(uid); if (v) return v; } return null; }
// ao sair do app: tenta abrir a janelinha sozinha (o celular decide se deixa)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !(V.cfg || voiceCfg()).autoPip || document.pictureInPictureElement) return;
  const v = firstScreenVideo(); if (!v) return;
  if (v.requestPictureInPicture) v.requestPictureInPicture().catch(() => {});
  else if (v.webkitSetPresentationMode) { try { v.webkitSetPresentationMode('picture-in-picture'); } catch {} }
});
try { navigator.mediaSession && navigator.mediaSession.setActionHandler('enterpictureinpicture', async () => { const v = firstScreenVideo(); if (v && (V.cfg || voiceCfg()).autoPip) await v.requestPictureInPicture(); }); } catch {}
// mini-tela dentro do Xodó'S quando você sai da sala para outro canal
function renderMini() {
  let box = $('#mini');
  const watching = V.room && V.screens.size && !(st.view && st.view.kind === 'room') && !inDmCallView() && !V.miniClosed;
  const uid = watching ? [...V.screens.keys()][0] : null, v = uid && V.screenVideos.get(uid);
  if (!v || document.pictureInPictureElement === v) { if (box) box.remove(); setTimeout(trackWatch, 50); return; }
  if (!box) {
    box = el('div', { id: 'mini', class: 'mini-player', role: 'region', 'aria-label': 'Mini-tela da transmissão', title: 'Arraste para mudar de lugar' });
    document.body.append(box); miniDrag(box);
  }
  box.replaceChildren(v,
    el('span', { class: 'tag', text: 'Tela de ' + nameOf(uid) }),
    el('div', { class: 'mini-acts' },
      canPip(v) ? el('button', { class: 'icon-btn', 'aria-label': 'Janelinha flutuante', title: 'Janelinha flutuante', onclick: () => openPip(v) }, icon('i-pip')) : null,
      el('button', { class: 'icon-btn', 'aria-label': 'Voltar para a sala', title: 'Voltar para a sala', onclick: () => openRoom(V.room) }, icon('i-full')),
      el('button', { class: 'icon-btn', 'aria-label': 'Fechar mini-tela', title: 'Fechar', onclick: () => { V.miniClosed = true; renderMini(); } }, icon('i-x'))),
    el('span', { class: 'mini-resize', title: 'Puxe para mudar o tamanho', 'aria-hidden': 'true' }));
  v.play().catch(() => {});
  setTimeout(trackWatch, 50);
}

// a mini-tela pode ser arrastada para qualquer canto e redimensionada pelo cantinho; o lugar fica salvo
function miniDrag(box) {
  const KEY = 'xodos-mini';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };
  const place = (x, y, w) => {
    const W = innerWidth, H = innerHeight;
    w = Math.max(180, Math.min(w || box.offsetWidth, W - 16, 900)); box.style.width = w + 'px';
    const h = box.offsetHeight;
    x = Math.max(8, Math.min(x, W - w - 8)); y = Math.max(8, Math.min(y, H - h - 8));
    Object.assign(box.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
    return { x, y, w };
  };
  const saved = load();
  if (saved) requestAnimationFrame(() => place(saved.fx * innerWidth, saved.fy * innerHeight, saved.w));
  const remember = () => { const r = box.getBoundingClientRect(); save({ fx: r.left / innerWidth, fy: r.top / innerHeight, w: r.width }); };
  let mode = null, sx = 0, sy = 0, r0 = null;
  box.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    mode = e.target.closest('.mini-resize') ? 'size' : 'move';
    sx = e.clientX; sy = e.clientY; r0 = box.getBoundingClientRect();
    box.setPointerCapture(e.pointerId); box.classList.add(mode === 'size' ? 'resizing' : 'dragging'); e.preventDefault();
  });
  box.addEventListener('pointermove', e => {
    if (!mode) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (mode === 'move') place(r0.left + dx, r0.top + dy, r0.width);
    else place(r0.left, r0.top, r0.width + Math.max(dx, dy * 16 / 9));
  });
  const end = () => { if (!mode) return; mode = null; box.classList.remove('dragging', 'resizing'); remember(); };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  addEventListener('resize', () => { if (document.contains(box) && box.style.left) { const r = box.getBoundingClientRect(); place(r.left, r.top, r.width); } });
}

/* ---------------- recadinhos da Kaká (só a própria pessoa vê) ---------------- */
const kakaQueue = []; let kakaOpen = false;
async function loadKakaNotes() {
  const { data } = await sb.from('kaka_notes').select('id, content, created_at').is('seen_at', null).order('created_at');
  (data || []).forEach(showKakaNote);
}
function showKakaNote(n) {
  if (!n || n.seen_at || kakaQueue.some(x => x.id === n.id)) return;
  kakaQueue.push(n); if (!kakaOpen) nextKakaNote();
}
function nextKakaNote() {
  const n = kakaQueue[0]; if (!n) { kakaOpen = false; return; }
  kakaOpen = true; chime([659, 784, 988]);
  const done = () => { sb.rpc('kaka_seen', { note: n.id }).then(() => {}, () => {}); kakaQueue.shift(); setTimeout(nextKakaNote, 300); };
  let closeFn = null;
  const body = el('div', { class: 'kaka-note' },
    el('div', { class: 'kaka-note-head' }, avatarEl(KAKA, 56), el('div', {}, el('b', {}, 'Kaká ', el('span', { class: 'bot-tag', text: 'BOT' })), el('small', { class: 'muted', text: 'mandou um recadinho só para você 💌' }))),
    el('p', { class: 'kaka-note-text', text: n.content }),
    el('button', { class: 'btn primary', text: 'Recebido', onclick: () => closeFn && closeFn() }));
  closeFn = modal('Recadinho da Kaká', body, { onClose: done });
}

/* ---------------- tempo real ---------------- */
function subscribeDb() {
  st.db = sb.channel('db')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, p => addIncoming(p.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'kaka_notes', filter: 'user_id=eq.' + st.uid }, p => showKakaNote(p.new))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, p => removeMessage(p.old.id))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages' }, async p => { if (!st.threads.some(t => t.id === p.new.thread_id)) { await loadThreads(); renderSide(); } addIncoming(p.new); })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'dm_messages' }, p => removeMessage(p.old.id))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'channels' }, async () => { await loadChannels(); renderSide(); if (st.view && st.view.kind !== 'dm' && !st.channels.some(c => c.id === st.view.id)) setView(firstChannel()); })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_threads' }, async () => { await loadThreads(); renderSide(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, p => onFriendChange(p))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'servers' }, () => refreshServers())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'server_members' }, () => refreshServers())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'roles' }, () => refreshRoles())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'member_roles' }, () => refreshRoles())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, p => {
      if (p.eventType === 'DELETE') { st.profiles.delete(p.old.id); if (p.old.id === st.uid) location.reload(); renderAll(); return; }
      const n = p.new;
      if (n.id === st.uid && !n.approved) return location.reload();
      const cur = st.profiles.get(n.id) || {};
      ['avatar_path', 'banner_path'].forEach(k => { if (cur[k] !== n[k]) urlCache.delete('profiles/' + cur[k]); });
      st.profiles.set(n.id, Object.assign(cur, { id: n.id, username: n.username, display_name: n.display_name, status: n.status, bio: n.bio, avatar_path: n.avatar_path, banner_path: n.banner_path, role: n.role, approved: n.approved, current_key_id: n.current_key_id, created_at: n.created_at, pronouns: n.pronouns, style: n.style, medals: n.medals, song_path: n.song_path, song_title: n.song_title, song_start: n.song_start }));
      if (n.id === st.uid) Object.assign(st.me, st.profiles.get(n.id));
      renderAll();
    })
    .subscribe();
}

/* presença (online + quem está em cada sala) */
function joinLobby() {
  st.lobby = sb.channel('lobby', { config: { private: true, presence: { key: st.uid }, broadcast: { self: false } } });
  st.lobby
    .on('presence', { event: 'sync' }, () => { refreshPresence(); if (presenceRaf) return; presenceRaf = setTimeout(() => { presenceRaf = 0; onPresenceSync(); }, 60); })
    .on('broadcast', { event: 'fp' }, ({ payload }) => onFp(payload))
    .on('broadcast', { event: 'sig' }, ({ payload }) => { if (V.peer && V.peer.handle) V.peer.handle(payload); })
    .on('broadcast', { event: 'ring' }, ({ payload }) => onRing(payload))
    .on('broadcast', { event: 'wt' }, ({ payload }) => onWt(payload))
    .subscribe(status => { if (status === 'SUBSCRIBED') track(); });
}
const oldWarned = new Set();
let presenceRaf = 0, presenceShown = {}, lobbyBad = 0, lobbyFixing = false;
// se a conexão em tempo real cair e não voltar sozinha, refaz; e confere se eu continuo aparecendo para os outros
async function healLobby(now) {
  if (!st.lobby || !st.uid || lobbyFixing) return;
  if (st.lobby.state === 'joined') {
    lobbyBad = 0;
    const mine = st.lobby.presenceState()[st.uid] || [];
    if (V.room ? !mine.some(m => m.room === V.room && m.peer === V.peerId) : !mine.length) track();
    return;
  }
  if (!now && ++lobbyBad < 3) return;
  lobbyBad = 0; lobbyFixing = true;
  try { await sb.removeChannel(st.lobby); } catch {}
  try { joinLobby(); } finally { lobbyFixing = false; }
}
setInterval(() => healLobby(false), 8000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => healLobby(false), 1500); });
window.addEventListener('online', () => setTimeout(() => healLobby(true), 1500));
function refreshPresence() {
  if (!st.lobby || st.lobby.state !== 'joined') return; // antes de conectar, fica com a última lista boa
  const s = st.lobby.presenceState(), next = {};
  // a mesma pessoa pode estar em vários aparelhos: vale o que está numa sala (senão, o mais recente)
  for (const [uid, metas] of Object.entries(s)) if (metas.length) next[uid] = [...metas].reverse().find(m => m.room && m.peer) || metas[metas.length - 1];
  if (V.room && st.uid) next[st.uid] = { ...(next[st.uid] || {}), room: V.room, peer: V.peerId, muted: V.muted, deaf: V.deaf, sharing: !!V.screen, cam: !!V.cam }; // eu sempre me vejo na sala
  // quem está conectado comigo na voz continua aparecendo, mesmo se a internet dela piscar
  if (V.room) for (const [key, call] of V.calls) {
    if (!key.endsWith(':voice') || !call.peerConnection || call.peerConnection.connectionState !== 'connected') continue;
    const uid = key.split(':')[0];
    if (!next[uid] || next[uid].room !== V.room) { const prev = st.presence[uid] && st.presence[uid].room === V.room ? st.presence[uid] : {}; next[uid] = { ...prev, ...(next[uid] || {}), room: V.room, peer: call.peer, v: 2 }; }
  }
  st.presence = next; st.online = new Set(Object.keys(next));
}
function onPresenceSync() {
      refreshPresence();
      const before = V.room ? new Set(Object.entries(presenceShown).filter(([u, p]) => p.room === V.room && u !== st.uid).map(([u]) => u)) : null;
      presenceShown = { ...st.presence };
      for (const u of [...hiddenScreens]) if (!(st.presence[u] && st.presence[u].sharing)) hiddenScreens.delete(u);
      if (V.room) for (const [u, p] of Object.entries(st.presence)) { // versão antiga não conversa com a nova: avisa
        if (u === st.uid || p.room !== V.room || !p.peer || p.v || oldWarned.has(u)) continue;
        oldWarned.add(u); toast(nameOf(u) + ' está com o Xodó\'S desatualizado e não vai te ver nem ouvir. Peça para fechar o app de vez e abrir de novo.');
      }
      if (before && V.room) {
        const now = new Set(Object.entries(st.presence).filter(([u, p]) => p.room === V.room && u !== st.uid).map(([u]) => u));
        if ([...now].some(u => !before.has(u))) chime([523, 784]);
        const gone = [...before].filter(u => !now.has(u));
        if (gone.length) setTimeout(() => { if (V.room && gone.some(u => !(st.presence[u] && st.presence[u].room === V.room))) chime([784, 523]); }, 10500); // só avisa se saiu de verdade
      }
      renderSide(); renderMembers(); renderMeBar(); renderVoicePanel();
      refreshRoomView();
      drawDmCall();
      syncCalls();
}
// transmissões que a pessoa fechou: ela para de receber o vídeo (alivia a internet dela e de quem transmite)
const hiddenScreens = new Set();
function closeScreenView(uid) {
  hiddenScreens.add(uid);
  if (document.pictureInPictureElement && document.pictureInPictureElement.dataset.uid === uid) document.exitPictureInPicture().catch(() => {});
  closeVCall(uid + ':screen-in');
  track(); renderMini(); refreshRoomView();
}
function openScreenView(uid) { hiddenScreens.delete(uid); track(); refreshRoomView(); toast('Abrindo a tela de ' + nameOf(uid) + '…'); }
function watchingList() {
  if (!V.room || !V.screens.size) return [];
  if ((st.view && st.view.kind === 'room' && st.view.id === V.room) || inDmCallView()) return [...V.screens.keys()].filter(u => !hiddenScreens.has(u));
  const pip = document.pictureInPictureElement; if (pip && pip.dataset && pip.dataset.uid) return [pip.dataset.uid];
  const mini = document.querySelector('#mini video[data-uid]'); if (mini) return [mini.dataset.uid];
  return [];
}
function track() { if (!st.lobby) return; const watch = watchingList(); V.lastWatch = watch.join(','); st.lobby.track({ v: 2, room: V.room, peer: V.room ? V.peerId : null, muted: V.muted, deaf: V.deaf, sharing: !!V.screen, cam: !!V.cam, watch, hide: [...hiddenScreens] }); }
function trackWatch() { if (V.room && watchingList().join(',') !== V.lastWatch) track(); }
const viewersOf = uid => Object.entries(st.presence).filter(([u, p]) => u !== uid && p.room === V.room && (p.watch || []).includes(uid)).map(([u]) => u);

/* ---------------- salas de voz e tela ---------------- */
function openRoom(id) { setView({ kind: 'room', id }); }
function toggleFocus(key) {
  V.focus = key && !(V.focus && V.focus.key === key) ? { key, room: st.view && st.view.id } : null;
  refreshRoomView();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && V.focus && !document.querySelector('.sheet, .modal, dialog[open]') && st.view && st.view.kind === 'room') toggleFocus(null); });
function callControls(opts = {}) {
  return [
        (V.cfg || voiceCfg()).ptt ? el('button', { class: 'btn ptt-btn' + (V.pttDown ? ' on' : ''), 'aria-label': 'Segure para falar', onpointerdown: e => { e.preventDefault(); setPtt(true); }, onpointerup: () => setPtt(false), onpointerleave: () => setPtt(false), onpointercancel: () => setPtt(false), oncontextmenu: e => e.preventDefault() }, icon('i-mic'), lbl(V.pttDown ? 'Falando…' : 'Segure para falar')) : null,
        el('div', { class: 'btn-split' }, el('button', { class: 'btn' + (V.muted ? ' on' : ''), onclick: toggleMute, oncontextmenu: e => { e.preventDefault(); micPicker(); } }, icon(V.muted ? 'i-mic-off' : 'i-mic'), lbl(V.muted ? 'Microfone mudo' : 'Microfone')),
          el('button', { class: 'btn caret' + (V.muted ? ' on' : ''), 'aria-label': 'Escolher microfone', title: 'Escolher microfone', onclick: micPicker }, '▾')),
        el('button', { class: 'btn' + (V.deaf ? ' on' : ''), onclick: toggleDeaf }, icon(V.deaf ? 'i-head-off' : 'i-head'), lbl(V.deaf ? 'Som desligado' : 'Som')),
        el('button', { class: 'btn' + (V.cam ? ' on' : ''), 'aria-label': V.cam ? 'Desligar câmera' : 'Ligar câmera', onclick: toggleCam }, icon(V.cam ? 'i-cam-off' : 'i-cam'), lbl(V.cam ? 'Desligar câmera' : 'Câmera')),
        V.cam && /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ? el('button', { class: 'btn', 'aria-label': 'Trocar câmera', onclick: flipCam }, icon('i-swap'), lbl('Virar câmera')) : null,
        el('button', { class: 'btn' + (V.screen ? ' on' : ''), onclick: toggleScreen }, icon('i-screen'), lbl(V.screen ? 'Parar tela' : 'Compartilhar tela')),
        V.screen ? el('button', { class: 'btn', 'aria-label': 'Trocar tela', onclick: switchScreen }, icon('i-swap'), lbl('Trocar tela')) : null,
        el('button', { class: 'btn' + (V.wt ? ' on' : ''), 'aria-label': 'Assistir junto', onclick: openWatchTogether }, icon('i-tv'), lbl(V.wt ? 'Trocar vídeo' : 'Assistir junto')),
        V.screen ? el('button', { class: 'btn q-btn', 'aria-label': 'Qualidade da transmissão', onclick: openShareQuality }, el('b', { class: 'q-hd', text: 'HD' }), lbl('Qualidade')) : null,
        opts.chat ? el('button', { class: 'btn chat-toggle' + (V.chatOpen ? ' on' : ''), 'aria-label': 'Chat da sala', onclick: () => toggleRoomChat() }, icon('i-chat'), lbl('Chat'), el('span', { class: 'cbadge', hidden: !V.chatUnread, text: V.chatUnread })) : null,
        el('button', { class: 'btn', 'aria-label': 'Configurar voz', onclick: openVoiceSettings }, icon('i-gear'), lbl('Áudio')),
        el('button', { class: 'btn danger', 'aria-label': opts.dm ? 'Desligar' : 'Sair da sala', onclick: () => leaveRoom() }, icon('i-hang'), lbl(opts.dm ? 'Desligar' : 'Sair'))];
}
// redesenha a sala aberta (canal de voz) ou a ligação do privado
const inDmCallView = () => !!(V.room && st.view && st.view.kind === 'dm' && 'dm:' + st.view.id === V.room);
// quem está vendo uma transmissão em tela cheia não pode ser tirado dela quando a sala muda
// (alguém entrou, mutou, quem transmite voltou pro Xodó'S…): segura o redesenho até sair da tela cheia
function holdFullscreen() {
  const f = document.fullscreenElement; if (!f || !f.isConnected || !f.matches('.screen, .dmc-v')) return false;
  const v = f.querySelector('video'), uid = v && v.dataset.uid;
  if (uid && V.screens.has(uid)) { const s = V.screens.get(uid); if (v.srcObject !== s) { v.srcObject = s; v.play().catch(() => {}); } }
  const s = v && v.srcObject, gone = uid ? !V.screens.has(uid) : v === V.preview ? !V.screen : false;
  const live = !!V.room && !gone && !!s && s.getVideoTracks().some(t => t.readyState === 'live');
  if (!live) { document.exitFullscreen().catch(() => {}); return false; }
  V.fsPending = true; return true;
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && V.fsPending) { V.fsPending = false; refreshRoomView(); renderMini(); } });
function refreshRoomView() { if (st.view && st.view.kind === 'room') renderRoom(); else if (st.view && st.view.kind === 'dm') drawDmCall(); }
function renderRoom() {
  if (holdFullscreen()) return;
  const main = $('#main'), c = st.channels.find(x => x.id === st.view.id);
  if (!c) return setView(firstChannel());
  const here = V.room === c.id;
  const people = Object.entries(st.presence).filter(([, p]) => p.room === c.id);
  const screens = el('div', { class: 'screens' });
  const addScreen = (stream, label, muted, uid) => {
    let v;
    if (uid) v = screenVideo(uid, stream);
    else if (stream === V.screen) v = selfPreview();
    else { v = keepLive(el('video', { autoplay: true, playsinline: '' })); v.muted = muted; v.srcObject = stream; v.play().catch(() => {}); }
    const box = el('div', { class: 'screen' }, v, el('span', { class: 'tag', text: label }));
    if (uid) box.append(V.screenNoAudio.has(uid)
      ? el('span', { class: 'sound-chip off', title: 'Quem transmite não mandou o som. No computador: compartilhar a "Tela inteira" e marcar "Compartilhar áudio do sistema".', text: '🔇 sem som' })
      : el('span', { class: 'sound-chip', text: '🔊 com som' }));
    else if (V.screen) box.append(el('span', { class: 'sound-chip' + (V.screen.getAudioTracks().length ? '' : ' off'), text: V.screen.getAudioTracks().length ? '🔊 mandando som' : '🔇 sem som' }));
    if (uid) { const vw = viewersOf(uid); if (vw.length) box.append(el('span', { class: 'watch-chip', title: 'Assistindo: ' + vw.map(nameOf).join(', '), text: '👀 ' + vw.length })); }
    if (uid) box.append(el('button', { class: 'icon-btn screen-close', 'aria-label': 'Fechar esta transmissão', title: 'Fechar esta transmissão (dá para abrir de novo)', onclick: () => closeScreenView(uid) }, icon('i-x')));
    if (uid && canPip(v)) box.append(el('button', { class: 'icon-btn pip-btn', 'aria-label': 'Janelinha flutuante', title: 'Janelinha flutuante (continua ao sair do app)', onclick: () => openPip(v) }, icon('i-pip')));
    if (uid) { const u = volOf('stream', uid);
      box.append(el('button', { class: 'screen-vol', 'aria-label': 'Volume da transmissão', title: 'Volume da transmissão', onclick: () => volumeSheet(uid, 'stream') },
        icon(u.mute ? 'i-mute' : 'i-speaker'), el('span', { text: u.mute ? 'Silenciado' : Math.round(u.v * 100) + '%' }))); }
    const fk = 's:' + (uid || st.uid); box.dataset.focus = fk; box.classList.add('focusable');
    box.addEventListener('click', e => { if (e.target === box || e.target === v) toggleFocus(fk); });
    box.append(el('button', { class: 'icon-btn full', 'aria-label': 'Tela cheia', onclick: () => { if (box.requestFullscreen && document.fullscreenEnabled) box.requestFullscreen().catch(() => v.webkitEnterFullscreen && v.webkitEnterFullscreen()); else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); } }, icon('i-full')));
    screens.append(box);
  };
  if (here && V.screen) { addScreen(V.screen, 'Sua tela', true); const vw = viewersOf(st.uid); screens.lastChild.append(el('span', { class: 'watch-chip', title: vw.length ? 'Assistindo: ' + vw.map(nameOf).join(', ') : 'Ninguém assistindo ainda', text: '👀 ' + vw.length + (vw.length === 1 ? ' assistindo' : ' assistindo') })); }
  if (here) for (const [uid, s] of V.screens) if (!hiddenScreens.has(uid)) addScreen(s, 'Tela de ' + nameOf(uid), V.deaf, uid);
  if (here && V.wt) screens.prepend(el('div', { class: 'screen wt-slot', 'data-focus': 's:wt' }));
  const closed = here ? people.filter(([uid, p]) => uid !== st.uid && p.sharing && hiddenScreens.has(uid)) : [];
  const closedRow = closed.length ? el('div', { class: 'closed-screens', 'aria-label': 'Transmissões fechadas' }, ...closed.map(([uid]) =>
    el('button', { class: 'closed-pill', title: 'Assistir a tela de ' + nameOf(uid), onclick: () => openScreenView(uid) },
      avatarEl(st.profiles.get(uid), 26), el('span', { class: 'cp-name', text: nameOf(uid) }), el('span', { class: 'live', text: 'AO VIVO' }),
      el('span', { class: 'cp-go' }, icon('i-screen'), 'Assistir')))) : null;
  // modo foco: quem (ou qual tela) você clicou fica grande no meio; o resto vira uma fileirinha embaixo
  if (V.focus && !(V.focus.room === c.id && (V.focus.key[0] === 'u' ? people.some(([u]) => 'u:' + u === V.focus.key) : screens.querySelector('[data-focus="' + V.focus.key + '"]')))) V.focus = null;
  const fkey = V.focus ? V.focus.key : null;
  const tiles = el('div', { class: 'tiles' }, people.map(([uid, p]) => {
    const other = here && uid !== st.uid, fk = 'u:' + uid, big = fkey === fk;
    const camStream = here ? (uid === st.uid ? V.cam : V.cams.get(uid)) : null;
    const camEl = camStream ? camVideo(uid, camStream) : null; if (camEl) camEl.classList.toggle('mirror', uid === st.uid && V.camFacing === 'user');
    return el('div', { class: 'tile clickable focusable' + (camEl ? ' has-cam' : ''), role: 'button', tabindex: '0', 'data-speak-tile': uid, 'data-focus': fk,
        title: big ? 'Voltar para todo mundo' : 'Ver ' + nameOf(uid) + ' em destaque',
        onclick: e => { if (!e.target.closest('.tile-vol')) toggleFocus(fk); }, onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); toggleFocus(fk); } } },
      camEl ? el('div', { class: 'cam-box' }, camEl) : avatarEl(st.profiles.get(uid), big ? 160 : 64, { speak: true }), el('b', {}, nameNode(st.profiles.get(uid), nameOf(uid))),
      el('div', { class: 'flags' }, p.sharing ? el('span', { class: 'live', text: 'AO VIVO' }) : null, p.cam ? el('span', { class: 'cam-flag', title: 'Câmera ligada', text: '📷' }) : null, p.deaf ? icon('i-head-off') : p.muted ? icon('i-mic-off') : null, other ? volBadge('user', uid) : null),
      other ? el('button', { class: 'icon-btn tile-vol', 'aria-label': 'Volume de ' + nameOf(uid), title: 'Volume de ' + nameOf(uid), onclick: () => volumeSheet(uid, 'user') }, icon(volOf('user', uid).mute ? 'i-mute' : 'i-speaker')) : null);
  }));
  let focusView = null;
  if (fkey) {
    const pick = (fkey[0] === 'u' ? tiles : screens).querySelector('[data-focus="' + fkey + '"]');
    const strip = el('div', { class: 'focus-strip' }, ...[...screens.children, ...tiles.children].filter(n => n !== pick));
    pick.classList.add('focused');
    focusView = el('div', { class: 'focus-view' },
      el('div', { class: 'spotlight' }, pick, el('button', { class: 'icon-btn focus-close', 'aria-label': 'Voltar para todo mundo', title: 'Voltar para todo mundo (Esc)', onclick: () => toggleFocus(null) }, icon('i-x'))),
      strip.childElementCount ? strip : null);
  }
  const bar = here
    ? el('div', { class: 'room-bar' }, ...callControls({ chat: true }))
    : el('div', { class: 'room-bar' }, el('button', { class: 'btn primary', disabled: V.joining === c.id, onclick: () => joinRoom(c.id) }, icon('i-speaker'), lbl(V.joining === c.id ? 'Entrando…' : 'Entrar na sala')),
        el('button', { class: 'btn chat-toggle' + (V.chatOpen ? ' on' : ''), 'aria-label': 'Chat da sala', onclick: () => toggleRoomChat() }, icon('i-chat'), lbl('Chat'), el('span', { class: 'cbadge', hidden: !V.chatUnread, text: V.chatUnread })));
  const topic = here ? 'Use fone de ouvido para não fazer eco.' : people.length ? people.length + ' na sala' : 'A sala está vazia';
  const stage = el('div', { class: 'room-stage' },
    el('div', { class: 'room' + (focusView ? ' focus-mode' : screens.childElementCount ? ' stage-mode' : ''), style: screens.childElementCount ? '--n:' + screens.childElementCount : null }, focusView, !focusView && screens.childElementCount ? screens : null, closedRow,
      focusView ? null : people.length ? tiles : el('div', { class: 'empty' }, el('b', { text: 'Sala vazia' }), 'Entre e chame o pessoal.'),
      here && !focusView && !screens.childElementCount ? el('p', { class: 'muted', style: 'text-align:center;font-size:13px;margin:0', text: DESKTOP() ? 'Som do jogo: em Compartilhar tela, escolha a janela do jogo — vai só o som dele, ninguém se ouve.' : 'Som do jogo: compartilhe a JANELA do jogo com "Compartilhar áudio" marcado — vai só o som dele, sem eco da call (Chrome ou Edge no Windows).' }) : null),
    bar);
  const lay = main.querySelector('.room-layout');
  if (lay && lay.dataset.room === c.id) { // só atualiza o palco: o chat (e o que você está digitando) fica intacto
    lay.querySelector('.room-stage').replaceWith(stage);
    const tp = main.querySelector('.top .topic'); if (tp) tp.textContent = topic;
    return;
  }
  if (!lay || lay.dataset.room !== c.id) { V.chatUnread = 0; }
  main.replaceChildren(topBar(el('h1', {}, icon('i-speaker'), c.name), el('div', { class: 'topic', text: topic })),
    el('div', { class: 'room-layout' + (V.chatOpen ? ' chat-open' : ''), 'data-room': c.id }, stage, roomChatPanel(c)));
}
/* ---------------- conexão das calls pelo próprio Supabase (sem depender do servidor público do PeerJS) ----------------
   Os navegadores combinam a ligação trocando mensagens pelo canal privado e autenticado "lobby".
   A imagem e a voz continuam indo direto de um aparelho para o outro (WebRTC), como antes. */
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478', 'turn:eu-0.turn.peerjs.com:3478?transport=tcp', 'turn:us-0.turn.peerjs.com:3478?transport=tcp'], username: 'peerjs', credential: 'peerjsp' }];
class Emitter {
  constructor() { this._h = {}; }
  on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
  once(ev, fn) { const w = (...a) => { this.off(ev, w); fn(...a); }; return this.on(ev, w); }
  off(ev, fn) { this._h[ev] = (this._h[ev] || []).filter(f => f !== fn); }
  emit(ev, ...a) { (this._h[ev] || []).slice().forEach(f => { try { f(...a); } catch (e) { console.warn(e); } }); }
}
function gathered(pc, max = 2500) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(res => { const t = setTimeout(res, max); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
}
class MiniCall extends Emitter {
  constructor(owner, peer, cid, metadata) {
    super(); this.owner = owner; this.peer = peer; this.connectionId = cid; this.metadata = metadata || {}; this.open = false; this._cands = []; this._closed = false;
    this.peerConnection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    // os caminhos de conexão vão todos juntos dentro da oferta/resposta (2 mensagens por ligação, sem estourar o limite do Supabase)
    this.peerConnection.ontrack = e => { this.remoteStream = e.streams[0] || this.remoteStream || new MediaStream([e.track]); if (!e.streams[0]) this.remoteStream.addTrack(e.track); this.emit('stream', this.remoteStream); };
    this.peerConnection.onconnectionstatechange = () => { if (this.peerConnection.connectionState === 'connected') this.open = true; };
  }
  async _remoteCand(c) { if (!this.peerConnection.remoteDescription) { this._cands.push(c); return; } try { await this.peerConnection.addIceCandidate(c); } catch {} }
  async _flush() { const q = this._cands; this._cands = []; for (const c of q) { try { await this.peerConnection.addIceCandidate(c); } catch {} } }
  async answer(stream, opts = {}) {
    try {
      if (stream) stream.getTracks().forEach(t => this.peerConnection.addTrack(t, stream));
      await this.peerConnection.setRemoteDescription(this._offer); await this._flush();
      const ans = await this.peerConnection.createAnswer();
      if (opts.sdpTransform) ans.sdp = opts.sdpTransform(ans.sdp);
      await this.peerConnection.setLocalDescription(ans);
      await gathered(this.peerConnection);
      if (this._closed) return;
      this.owner._send(this.peer, { type: 'answer', cid: this.connectionId, sdp: this.peerConnection.localDescription.sdp });
    } catch (e) { console.warn('answer', e); this.close(); }
  }
  close(silent) {
    if (this._closed) return; this._closed = true;
    try { this.peerConnection.close(); } catch {}
    if (!silent) this.owner._send(this.peer, { type: 'bye', cid: this.connectionId });
    delete this.owner.calls[this.connectionId];
    this.emit('close');
  }
}
class MiniPeer extends Emitter {
  constructor(id) {
    super(); this.id = id; this.calls = {}; this.destroyed = false; this.disconnected = false;
    setTimeout(() => this._checkOpen(), 0);
    this._timer = setInterval(() => this._checkOpen(), 1000);
  }
  get open() { return !this.destroyed && !!st.lobby && st.lobby.state === 'joined'; }
  _checkOpen() { if (this.open && !this._wasOpen) { this._wasOpen = true; this.emit('open', this.id); } else if (!this.open && this._wasOpen) { this._wasOpen = false; this.emit('disconnected'); } }
  _send(to, msg) { if (st.lobby) st.lobby.send({ type: 'broadcast', event: 'sig', payload: { ...msg, to, from: this.id } }); }
  call(to, stream, opts = {}) {
    const cid = 'c' + [...rand(8)].map(n => n.toString(16).padStart(2, '0')).join('');
    const c = new MiniCall(this, to, cid, opts.metadata); this.calls[cid] = c;
    (async () => {
      try {
        if (stream) stream.getTracks().forEach(t => c.peerConnection.addTrack(t, stream));
        const offer = await c.peerConnection.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
        if (opts.sdpTransform) offer.sdp = opts.sdpTransform(offer.sdp);
        await c.peerConnection.setLocalDescription(offer);
        await gathered(c.peerConnection);
        if (c._closed) return;
        this._send(to, { type: 'offer', cid, sdp: c.peerConnection.localDescription.sdp, metadata: opts.metadata || {} });
      } catch (e) { console.warn('call', e); c.close(); }
    })();
    return c;
  }
  async handle(m) {
    if (this.destroyed || !m || m.to !== this.id || typeof m.cid !== 'string') return;
    let c = this.calls[m.cid];
    if (m.type === 'offer' && !c && typeof m.sdp === 'string') {
      c = new MiniCall(this, m.from, m.cid, m.metadata); c._offer = { type: 'offer', sdp: m.sdp }; this.calls[m.cid] = c;
      this.emit('call', c);
    } else if (m.type === 'answer' && c && typeof m.sdp === 'string') {
      try { await c.peerConnection.setRemoteDescription({ type: 'answer', sdp: m.sdp }); await c._flush(); } catch (e) { console.warn(e); }
    } else if (m.type === 'cand' && c && m.cand) c._remoteCand(m.cand);
    else if (m.type === 'bye' && c) c.close(true);
  }
  reconnect() { this._checkOpen(); }
  destroy() { this.destroyed = true; clearInterval(this._timer); Object.values(this.calls).forEach(c => c.close()); }
}
async function joinRoom(id) {
  if (V.room === id) return isDmRoom(id) ? setView({ kind: 'dm', id: id.slice(3) }) : openRoom(id);
  if (V.joining) return toast('Calma, já estou entrando na sala…');
  V.joining = id; refreshRoomView();
  const slow = setTimeout(() => { if (V.joining === id) toast('Se aparecer um aviso pedindo o microfone, toque em Permitir.'); }, 6000);
  try { await joinRoomNow(id); }
  catch (e) { console.warn('joinRoom', e); toast('Não consegui entrar na sala (' + ((e && (e.name || e.message)) || 'erro') + '). Feche e abra o app e tente de novo.'); }
  finally { clearTimeout(slow); V.joining = null; refreshRoomView(); }
}
async function joinRoomNow(id) {
  if (V.room) leaveRoom(true);
  const a0 = ac(); if (a0 && a0.state !== 'running') a0.resume().catch(() => {});
  try { V.cfg = voiceCfg(); V.chain = await buildMic(); V.mic = V.chain.stream; }
  catch (e) { V.chain = null; return actionSheet(micErrorText(e), [{ label: 'Tentar de novo', icon: 'i-mic', run: () => joinRoom(id) }, { label: 'Configurar voz', icon: 'i-gear', run: openVoiceSettings }]); }
  if (!V.peer || V.peer.destroyed || V.peer.disconnected) {
    const hex = [...rand(12)].map(n => n.toString(16).padStart(2, '0')).join('');
    V.peerId = 'xodos-' + hex;
    V.peer = new MiniPeer(V.peerId);
    V.peer.on('call', onIncomingCall);
    V.peer.on('error', e => { console.warn('peer', e.type); if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed') reconnectPeer(); });
    V.peer.on('disconnected', () => reconnectPeer());
    if (!V.peer.open) await new Promise((res, rej) => { V.peer.once('open', res); setTimeout(() => rej(new Error('timeout')), 15000); }).catch(() => null);
    if (!V.peer.open) { V.chain.raw.getTracks().forEach(t => t.stop()); V.chain = null; V.mic = null; return toast('Não deu para conectar a voz agora. Confira a internet e tente de novo.'); }
  }
  V.room = id; V.muted = false; if (V.deaf) V.deaf = false;
  setTimeout(() => { if (V.room === id && !V.wt) wtSend('ask'); }, 2500);
  watch(V.mic, st.uid);
  track(); chime([440, 660]); renderVoicePanel(); if (isDmRoom(id)) { if (!(st.view && st.view.kind === 'dm' && st.view.id === id.slice(3))) setView({ kind: 'dm', id: id.slice(3) }); else drawDmCall(); } else openRoom(id);
}
function leaveRoom(quiet) {
  if (V.wt) wtEnd();
  hiddenScreens.clear(); V.focus = null;
  for (const key of [...V.calls.keys()]) closeVCall(key);
  for (const uid of [...V.screenAudio.keys()]) cleanupScreenAudio(uid);
  for (const uid of [...V.screenVideos.keys()]) dropScreenVideo(uid);
  if (V.cam) { V.cam.getTracks().forEach(t => t.stop()); V.cam = null; }
  for (const uid of [...V.camVideos.keys()]) dropCamVideo(uid); V.cams.clear(); V.chatOpen = false; V.chatUnread = 0;
  if (V.mic) V.mic.getTracks().forEach(t => t.stop());
  if (V.chain) dropChain(V.chain);
  if (V.screen) V.screen.getTracks().forEach(t => t.stop());
  V.chain = null; V.mic = null; V.screen = null; V.room = null; V.screens.clear(); delete meters[st.uid];
  track(); if (!quiet) chime([660, 440]);
  renderVoicePanel(); renderSide(); drawDmCall(); refreshRoomView();
}
/* ---------------- assistir junto: vídeo do YouTube tocando sincronizado pra todo mundo da sala ----------------
   Cada um assiste no próprio aparelho (qualidade cheia, sem gastar a internet de quem começou).
   Play, pausa, pular e trocar de vídeo vão pelo canal "lobby" só para quem está na mesma sala. */
// youtube.com (e não o -nocookie): assim quem está logado no YouTube (Premium) assiste sem anúncios
const WT_ORIGIN = 'https://www.youtube.com';
const wtCc = () => { try { return localStorage.getItem('xodos-wt-cc') === 'on'; } catch { return false; } };
const wtNow = s => s.t + (s.playing ? (performance.now() - s.at) / 1000 : 0);
const wtVol = () => { try { const x = localStorage.getItem('xodos-wt-vol'); return x != null && +x >= 0 && +x <= 100 ? +x : 70; } catch { return 70; } };
const roomPeople = () => Object.entries(st.presence).filter(([u, p]) => u !== st.uid && p.room === V.room && roomAllows(u)).map(([u]) => u);
function wtSend(a, extra = {}, to) {
  if (!st.lobby || !V.room) return;
  const rcpt = to || roomPeople(); if (!rcpt.length) return;
  st.lobby.send({ type: 'broadcast', event: 'wt', payload: { a, room: V.room, from: st.uid, to: rcpt, ...extra } });
}
const wtPayload = () => ({ vid: V.wt.vid, playing: V.wt.playing, t: Math.round(wtNow(V.wt) * 10) / 10, by: V.wt.by });
function wtLeader() { if (!V.wt) return null; const here = [st.uid, ...roomPeople()]; return V.wt.by && here.includes(V.wt.by) ? V.wt.by : here.sort()[0]; }
// eu mexi: aplica aqui e manda pra sala
function wtAct(ch) {
  const s = V.wt || {}; const cur = V.wt ? wtNow(V.wt) : 0;
  const n = { vid: ch.vid || s.vid, playing: ch.playing != null ? ch.playing : !!s.playing, t: ch.t != null ? ch.t : (ch.vid && ch.vid !== s.vid ? 0 : cur), at: performance.now(), by: st.uid };
  wtApply(n); wtSend('set', wtPayload());
}
function wtNote(txt) { const p = V.wtp; if (!p) return; p.note.textContent = txt; p.note.hidden = false; clearTimeout(p.noteT); p.noteT = setTimeout(() => { p.note.hidden = true; }, 2600); }
function onWt(pl) {
  if (!pl || !V.room || pl.room !== V.room || !Array.isArray(pl.to) || !pl.to.includes(st.uid) || pl.from === st.uid) return;
  if (!(st.presence[pl.from] && st.presence[pl.from].room === V.room) || !roomAllows(pl.from)) return;
  if (pl.a === 'ask') { if (V.wt) wtSend('set', { ...wtPayload(), sync: 1 }, [pl.from]); return; }
  if (pl.a === 'stop') { if (V.wt) { wtEnd(); toast(nameOf(pl.from) + ' encerrou o Assistir junto'); } return; }
  if (pl.a !== 'set' || typeof pl.vid !== 'string' || !/^[\w-]{11}$/.test(pl.vid)) return;
  const t = Math.max(0, Math.min(86400, +pl.t || 0)), playing = !!pl.playing, old = V.wt;
  if ((pl.hb || pl.sync) && old && old.vid === pl.vid && old.playing === playing && Math.abs(wtNow(old) - t) < 2) return; // já está em sincronia
  wtApply({ vid: pl.vid, playing, t, at: performance.now(), by: typeof pl.by === 'string' ? pl.by : pl.from });
  if (pl.hb || pl.sync) return;
  const who = nameOf(pl.from);
  if (!old) toast(who + ' começou um vídeo no Assistir junto');
  else if (old.vid !== pl.vid) wtNote(who + ' trocou o vídeo');
  else if (old.playing !== playing) wtNote(who + (playing ? ' deu play' : ' pausou'));
  else wtNote(who + ' pulou pra ' + mmss(t));
}
function wtApply(s) {
  const fresh = !V.wt;
  V.wt = s;
  const p = wtPlayer();
  if (p.ready) wtSync(true);
  if (fresh) { refreshRoomView(); wtLoop(); }
  wtDraw();
}
// toca/pausa/pula o player para ficar igual ao combinado
function wtSync(force) {
  const p = V.wtp, s = V.wt; if (!p || !s || !p.ready) return;
  const want = wtNow(s), have = p.cur + (p.ps === 1 ? (performance.now() - p.curAt) / 1000 : 0);
  if (force ? Math.abs(have - want) > 1 : (Math.abs(have - want) > 2 && performance.now() - p.lastSeek > 6000)) { p.cmd('seekTo', [want, true]); p.cur = want; p.curAt = performance.now(); p.lastSeek = performance.now(); }
  if (s.playing && p.ps !== 1 && p.ps !== 3) p.cmd('playVideo');
  if (!s.playing && (p.ps === 1 || p.ps === 3)) p.cmd('pauseVideo');
  if (force && s.playing) { clearTimeout(p.blockT); p.blockT = setTimeout(() => { if (V.wtp === p && V.wt && V.wt.playing && p.ps !== 1 && p.ps !== 3 && !p.muted) { p.muted = true; p.cmd('mute'); p.cmd('playVideo'); wtDraw(); } }, 3500); }
}
function wtPlayer() {
  const s = V.wt; let p = V.wtp;
  if (p && p.vid === s.vid) return p;
  const host = p ? p.host : null;
  if (p) p.kill();
  const src = `${WT_ORIGIN}/embed/${s.vid}?enablejsapi=1&controls=0&cc_load_policy=${wtCc() ? 1 : 0}&hl=pt-BR&cc_lang_pref=pt&disablekb=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&fs=0&autoplay=${s.playing ? 1 : 0}&start=${Math.floor(wtNow(s))}&origin=${encodeURIComponent(location.origin)}`;
  const fr = el('iframe', { class: 'wt-frame', src, title: 'Assistir junto', allow: 'autoplay; encrypted-media; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin' });
  p = { vid: s.vid, fr, ready: false, cur: wtNow(s), curAt: performance.now(), dur: 0, ps: -1, lastSeek: 0, title: '', muted: false, err: '' };
  p.cmd = (func, args = []) => { try { fr.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), WT_ORIGIN); } catch {} };
  p.onMsg = e => {
    if (e.origin !== WT_ORIGIN || e.source !== fr.contentWindow) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (d.event === 'onReady') { p.ready = true; p.cmd('unMute'); p.cmd('setVolume', [wtVol()]); wtSync(true); wtApplyCc(p); }
    else if (d.event === 'onApiChange') wtApplyCc(p);
    else if (d.event === 'onError') { p.err = 'Esse vídeo não deixa tocar fora do YouTube. Escolha outro em "Trocar vídeo".'; wtDraw(); }
    else if (d.event === 'onStateChange' || d.event === 'infoDelivery') {
      const i = d.event === 'onStateChange' ? { playerState: d.info } : (d.info || {});
      if (i.currentTime != null) { p.cur = +i.currentTime; p.curAt = performance.now(); }
      if (i.duration) p.dur = +i.duration;
      if (i.videoData && i.videoData.title) p.title = i.videoData.title;
      if (i.playerState != null) {
        p.ps = i.playerState;
        if (p.ps === 0 && V.wt && V.wt.playing) { V.wt = { ...V.wt, playing: false, t: p.dur || p.cur, at: performance.now() }; } // acabou: fica parado no fim pra todo mundo
        if (p.ps === 1 && !p.started) { p.started = true; wtSync(true); }
      }
    }
  };
  addEventListener('message', p.onMsg);
  fr.addEventListener('load', () => { const hi = () => { try { fr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), WT_ORIGIN); } catch {} }; hi(); setTimeout(hi, 400); setTimeout(hi, 1200); setTimeout(hi, 3000); });
  p.kill = () => { removeEventListener('message', p.onMsg); clearTimeout(p.blockT); clearTimeout(p.noteT); p.cmd('pauseVideo'); fr.remove(); };
  V.wtp = p;
  wtBuildHost(p, host);
  return p;
}
function wtBuildHost(p, oldHost) {
  const host = oldHost || el('div', { class: 'wt-host', role: 'region', 'aria-label': 'Assistir junto' });
  const shield = el('button', { class: 'wt-shield', 'aria-label': 'Play ou pausa', onclick: () => { if (V.wtp && V.wtp.muted) { V.wtp.muted = false; V.wtp.cmd('unMute'); V.wtp.cmd('setVolume', [wtVol()]); wtDraw(); return; } V.wt && wtAct({ playing: !V.wt.playing }); }, ondblclick: () => wtFull() });
  p.note = el('div', { class: 'wt-note', hidden: true });
  p.msg = el('div', { class: 'wt-msg', hidden: true });
  p.unmute = el('button', { class: 'wt-unmute', hidden: true, onclick: e => { e.stopPropagation(); p.muted = false; p.cmd('unMute'); p.cmd('setVolume', [wtVol()]); wtDraw(); } }, icon('i-speaker'), 'Clique pra ligar o som');
  p.playBtn = el('button', { class: 'wt-btn wt-play', 'aria-label': 'Play ou pausa', onclick: () => V.wt && wtAct({ playing: !V.wt.playing }) });
  p.time = el('span', { class: 'wt-time', text: '0:00' });
  p.seek = el('input', { type: 'range', class: 'wt-seek', min: '0', max: '1', step: '1', value: '0', 'aria-label': 'Posição do vídeo' });
  p.seek.oninput = () => { p.dragging = true; p.time.textContent = mmss(+p.seek.value) + ' / ' + mmss(p.dur || 0); };
  p.seek.onchange = () => { p.dragging = false; wtAct({ t: +p.seek.value }); };
  const vol = el('input', { type: 'range', class: 'wt-vol', min: '0', max: '100', step: '1', value: String(wtVol()), 'aria-label': 'Volume (só pra você)', title: 'Volume (só pra você)' });
  vol.oninput = () => { try { localStorage.setItem('xodos-wt-vol', vol.value); } catch {} V.wtp && V.wtp.cmd('setVolume', [+vol.value]); if (V.wtp && V.wtp.muted && +vol.value > 0) { V.wtp.muted = false; V.wtp.cmd('unMute'); } };
  p.title_ = el('button', { class: 'wt-title', title: 'Ir para a sala', onclick: () => V.room && joinRoom(V.room) });
  host.replaceChildren(
    el('div', { class: 'wt-video' }, p.fr, shield, p.note, p.msg, p.unmute),
    el('div', { class: 'wt-bar' },
      p.playBtn, p.time, p.seek,
      el('span', { class: 'wt-volbox' }, icon('i-speaker'), vol),
      p.ccBtn = el('button', { class: 'wt-btn wt-cc', 'aria-label': 'Legenda', title: 'Legenda (só pra você)', onclick: wtToggleCc }, 'CC'),
      el('button', { class: 'wt-btn', 'aria-label': 'Trocar vídeo', title: 'Trocar vídeo', onclick: openWatchTogether }, icon('i-swap')),
      el('button', { class: 'wt-btn', 'aria-label': 'Tela cheia', title: 'Tela cheia', onclick: wtFull }, icon('i-full')),
      el('button', { class: 'wt-btn danger', 'aria-label': 'Encerrar pra todo mundo', title: 'Encerrar pra todo mundo', onclick: () => { wtSend('stop'); wtEnd(); } }, icon('i-x'))),
    p.title_);
  if (!host.isConnected) document.body.append(host);
  p.host = host;
}
// legenda: cada um escolhe a sua (fica guardado)
function wtApplyCc(p) {
  if (!p || !p.ready) return;
  if (wtCc()) { p.cmd('loadModule', ['captions']); p.cmd('setOption', ['captions', 'track', { languageCode: 'pt' }]); }
  else { p.cmd('unloadModule', ['captions']); p.cmd('unloadModule', ['cc']); }
}
function wtToggleCc() { const on = !wtCc(); try { localStorage.setItem('xodos-wt-cc', on ? 'on' : 'off'); } catch {} wtApplyCc(V.wtp); wtDraw(); toast(on ? 'Legenda ligada (se o vídeo tiver)' : 'Legenda desligada'); }
function wtFull() { const p = V.wtp; if (!p) return; if (document.fullscreenElement === p.host) document.exitFullscreen().catch(() => {}); else if (p.host.requestFullscreen) p.host.requestFullscreen().catch(() => {}); }
function wtDraw() {
  const p = V.wtp, s = V.wt; if (!p || !s) return;
  const now = Math.min(wtNow(s), p.dur || Infinity);
  p.playBtn.textContent = s.playing ? '❚❚' : '▶'; p.playBtn.setAttribute('aria-label', s.playing ? 'Pausar pra todo mundo' : 'Dar play pra todo mundo');
  if (!p.dragging) { p.seek.max = String(Math.max(1, Math.floor(p.dur || 0))); p.seek.value = String(Math.floor(now)); p.time.textContent = mmss(now) + (p.dur ? ' / ' + mmss(p.dur) : ''); }
  p.title_.textContent = p.title || 'Assistir junto';
  p.msg.hidden = !p.err; p.msg.textContent = p.err;
  p.unmute.hidden = !p.muted;
  p.ccBtn.classList.toggle('on', wtCc()); p.ccBtn.setAttribute('aria-pressed', String(wtCc()));
  p.host.classList.toggle('paused', !s.playing);
}
// o player fica fora da sala (pra não recarregar a cada redesenho) e se encaixa no espaço reservado nela
function wtLoop() {
  if (V.wtLoopOn) return; V.wtLoopOn = true;
  let last = 0;
  const tick = ts => {
    const p = V.wtp; if (!p || !V.wt) { V.wtLoopOn = false; return; }
    const h = p.host, slot = document.querySelector('.wt-slot');
    if (document.fullscreenElement === h) { h.className = 'wt-host full'; h.style.cssText = ''; }
    else if (slot && slot.getClientRects().length) {
      const r = slot.getBoundingClientRect();
      h.className = 'wt-host docked'; h.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    } else {
      const mini = document.querySelector('#mini');
      h.className = 'wt-host float'; h.style.cssText = mini ? `bottom:calc(${mini.getBoundingClientRect().height + 108}px + env(safe-area-inset-bottom, 0px))` : '';
    }
    h.classList.toggle('paused', !V.wt.playing);
    if (ts - last > 250) { last = ts; wtDraw(); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function wtEnd() {
  const p = V.wtp; V.wt = null; V.wtp = null;
  if (p) { if (document.fullscreenElement === p.host) document.exitFullscreen().catch(() => {}); p.kill(); p.host.remove(); }
  refreshRoomView();
}
// de tempos em tempos quem comanda manda a posição, e cada um corrige se escorregou
setInterval(() => {
  if (!V.wt || !V.room) return;
  wtSync(false);
  if (V.wt.playing && wtLeader() === st.uid && V.wtp && V.wtp.ready) wtSend('set', { ...wtPayload(), hb: 1 });
}, 4000);
function openWatchTogether() {
  if (!V.room) return toast('Entre numa sala de voz ou ligação primeiro.');
  const link = el('input', { class: 'input', placeholder: 'Cole aqui o link do YouTube' });
  const q = el('input', { class: 'input', placeholder: 'Ou procure: nome do vídeo' });
  const searchA = el('a', { class: 'btn small', target: '_blank', rel: 'noopener noreferrer', href: 'https://www.youtube.com/' }, 'Procurar no YouTube');
  q.oninput = () => { searchA.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q.value.trim()); };
  const msg = el('small', { class: 'muted' });
  let close = null;
  const go = () => {
    const r = ytParse(link.value);
    if (!r) { msg.textContent = 'Esse link não parece do YouTube. No vídeo, toque em Compartilhar → Copiar link.'; return; }
    wtAct({ vid: r.id, t: r.start, playing: true });
    close && close(); if (st.view && !(st.view.kind === 'room' && st.view.id === V.room) && !inDmCallView()) joinRoom(V.room);
  };
  link.onkeydown = e => { if (e.key === 'Enter') go(); };
  close = modal(V.wt ? 'Trocar vídeo' : 'Assistir junto', el('div', { class: 'field', style: 'gap:12px' },
    el('p', { class: 'muted', style: 'margin:0', text: 'O vídeo toca ao mesmo tempo pra todo mundo da sala, cada um no seu aparelho, com qualidade cheia. Qualquer um pode dar play, pausar e pular.' }),
    el('div', { class: 'upload-row' }, q, searchA),
    field('Link do YouTube', link), msg,
    el('button', { class: 'btn primary', onclick: go }, icon('i-tv'), V.wt ? 'Trocar pra todo mundo' : 'Assistir com a sala'),
    window.xodosDesktop && typeof window.xodosDesktop.ytLogin === 'function'
      ? el('button', { type: 'button', class: 'btn small ghost', onclick: () => window.xodosDesktop.ytLogin() }, 'Tem YouTube Premium? Entre na sua conta do YouTube aqui no app pra assistir sem anúncios')
      : el('small', { class: 'muted', text: DESKTOP() ? 'Tem YouTube Premium? Atualize o app do Xodó\'S pra poder entrar na sua conta do YouTube.' : 'Tem YouTube Premium? Se você estiver logada(o) no YouTube neste navegador, os vídeos vêm sem anúncios.' })));
  setTimeout(() => link.focus(), 50);
}
/* ---------------- ligação no privado: uma "sala" só das duas pessoas da conversa ---------------- */
const isDmRoom = r => typeof r === 'string' && r.startsWith('dm:');
const dmThreadOf = r => isDmRoom(r) ? st.threads.find(t => t.id === r.slice(3)) : null;
const dmPartner = r => { const t = dmThreadOf(r); return t ? otherOf(t) : null; };
// numa ligação do privado só a outra pessoa da conversa pode conectar
const roomAllows = uid => !isDmRoom(V.room) || uid === dmPartner(V.room);
let ringing = null; // ligação que eu fiz e está chamando
function callDm(tid) {
  const t = st.threads.find(x => x.id === tid); if (!t) return;
  const r = 'dm:' + tid, other = otherOf(t);
  if (V.room === r) return;
  if (V.room && !isDmRoom(V.room) && !confirm('Sair da sala de voz para ligar?')) return;
  joinRoom(r).then(() => {
    if (V.room !== r) return;
    clearInterval(ringing && ringing.t);
    const send = () => st.lobby && st.lobby.send({ type: 'broadcast', event: 'ring', payload: { to: other, from: st.uid, tid } });
    const t0 = Date.now(); send();
    ringing = { tid, t: setInterval(() => { const p = st.presence[other]; if (V.room !== r || (p && p.room === r) || Date.now() - t0 > 40000) { clearInterval(ringing.t); if (V.room === r && !(p && p.room === r)) toast(nameOf(other) + ' não atendeu'); ringing = null; drawDmCall(); return; } send(); }, 3500) };
    drawDmCall();
  });
}
let ringBox = null;
function onRing(pl) {
  if (!pl || pl.to !== st.uid || !pl.tid) return;
  if (pl.action === 'no') { if (ringing && ringing.tid === pl.tid) { clearInterval(ringing.t); ringing = null; toast(nameOf(pl.from) + ' não pode atender agora'); if (V.room === 'dm:' + pl.tid) leaveRoom(); } return; }
  const t = st.threads.find(x => x.id === pl.tid); if (!t || otherOf(t) !== pl.from) return; // só quem é da conversa
  if (V.room === 'dm:' + pl.tid) return;
  if (ringBox) { ringBox._seen = Date.now(); return; }
  const who = st.profiles.get(pl.from);
  const stop = () => { clearInterval(tone); clearInterval(watchT); if (ringBox) { ringBox.remove(); ringBox = null; } };
  const answer = () => { stop(); setView({ kind: 'dm', id: pl.tid }); callDm(pl.tid); };
  const decline = () => { stop(); st.lobby && st.lobby.send({ type: 'broadcast', event: 'ring', payload: { to: pl.from, from: st.uid, tid: pl.tid, action: 'no' } }); };
  ringBox = el('div', { class: 'ring-box', role: 'alertdialog', 'aria-label': 'Ligação' },
    avatarEl(who, 64), el('div', { class: 'ring-t' }, el('b', { text: who ? who.display_name : 'Alguém' }), el('small', { text: 'está te ligando 📞' })),
    el('div', { class: 'ring-acts' }, el('button', { class: 'ring-no', title: 'Recusar', 'aria-label': 'Recusar', onclick: decline }, icon('i-hang')),
      el('button', { class: 'ring-yes', title: 'Atender', 'aria-label': 'Atender', onclick: answer }, icon('i-mic'))));
  ringBox._seen = Date.now(); document.body.append(ringBox);
  chime([659, 784, 988]);
  const tone = setInterval(() => chime([659, 784, 988]), 2600);
  // para de tocar se a pessoa desistir (saiu da ligação ou parou de chamar)
  const watchT = setInterval(() => { const p = st.presence[pl.from]; if (!(p && p.room === 'dm:' + pl.tid) || Date.now() - ringBox._seen > 9000) stop(); }, 1000);
}
// volume de quem está na ligação do privado (só para você), direto na barra
function dmVolume(uid) {
  let cur = volOf('user', uid);
  const pct = el('span', { class: 'dmv-pct' });
  const range = el('input', { type: 'range', min: '0', max: '200', step: '5', value: String(Math.round(cur.v * 100)), class: 'vrange', 'aria-label': 'Volume de ' + nameOf(uid) });
  const muteBtn = el('button', { class: 'icon-btn dmv-mute', type: 'button' });
  const draw = () => { pct.textContent = cur.mute ? 'Mudo' : Math.round(cur.v * 100) + '%'; range.disabled = cur.mute; muteBtn.replaceChildren(icon(cur.mute ? 'i-mute' : 'i-speaker')); muteBtn.title = cur.mute ? 'Voltar a ouvir' : 'Silenciar para mim'; muteBtn.setAttribute('aria-label', muteBtn.title); muteBtn.classList.toggle('on', cur.mute); };
  range.oninput = () => { const ctx = ac(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); for (const cl of V.calls.values()) if (cl._uid === uid) cl._boostTried = false; cur = { ...cur, v: +range.value / 100 }; setVol('user', uid, cur); draw(); };
  const start = () => { V.dmVolDrag = true; }, end = () => { if (!V.dmVolDrag) return; V.dmVolDrag = false; if (V.dmVolRedraw) { V.dmVolRedraw = false; setTimeout(drawDmCall, 0); } };
  range.addEventListener('pointerdown', start); range.addEventListener('pointerup', end); range.addEventListener('pointercancel', end); range.addEventListener('blur', end);
  range.ondblclick = () => { range.value = '100'; range.oninput(); };
  muteBtn.onclick = () => { cur = { ...cur, mute: !cur.mute }; setVol('user', uid, cur); draw(); };
  draw();
  return el('div', { class: 'dmc-vol', title: 'Volume de ' + nameOf(uid) + ' (só para você). Dois cliques volta para 100%.' }, muteBtn, range, pct);
}
function dmControls() {
  const rb = (cls, title, ic, onclick, extra = {}) => el('button', { class: 'dmc-btn ' + cls, title, 'aria-label': title, onclick, ...extra }, typeof ic === 'string' ? icon(ic) : ic);
  const cfg = V.cfg || voiceCfg();
  return el('div', { class: 'dmc-ctrls' },
    cfg.ptt ? rb('ptt' + (V.pttDown ? ' on' : ''), 'Segure para falar', 'i-mic', null, { onpointerdown: e => { e.preventDefault(); setPtt(true); }, onpointerup: () => setPtt(false), onpointerleave: () => setPtt(false), onpointercancel: () => setPtt(false), oncontextmenu: e => e.preventDefault() }) : null,
    el('div', { class: 'dmc-split' + (V.muted ? ' on' : '') },
      rb(V.muted ? 'on' : '', V.muted ? 'Ligar microfone' : 'Desligar microfone', V.muted ? 'i-mic-off' : 'i-mic', toggleMute, { oncontextmenu: e => { e.preventDefault(); micPicker(); } }),
      el('button', { class: 'dmc-caret', title: 'Escolher microfone', 'aria-label': 'Escolher microfone', onclick: micPicker }, '▾')),
    rb(V.deaf ? 'on' : '', V.deaf ? 'Ligar som' : 'Desligar som', V.deaf ? 'i-head-off' : 'i-head', toggleDeaf, { oncontextmenu: e => { if (canPickOutput()) { e.preventDefault(); outputPicker(); } } }),
    rb(V.cam ? 'act' : '', V.cam ? 'Desligar câmera' : 'Ligar câmera', V.cam ? 'i-cam-off' : 'i-cam', toggleCam),
    V.cam && /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ? rb('', 'Virar câmera', 'i-swap', flipCam) : null,
    rb(V.screen ? 'act' : '', V.screen ? 'Parar de compartilhar' : 'Compartilhar tela', 'i-screen', toggleScreen),
    V.screen ? rb('', 'Trocar tela', 'i-swap', switchScreen) : null,
    V.screen ? rb('hd', 'Qualidade da transmissão', el('b', { text: 'HD' }), openShareQuality) : null,
    rb('', 'Configurações de voz', 'i-gear', openVoiceSettings),
    rb('hang', 'Desligar', 'i-hang', () => leaveRoom()));
}
const fmtCallTime = ms => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sx = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sx).padStart(2, '0'); };
setInterval(() => { const tEl = document.querySelector('#dmCall .dmc-timer'); if (tEl && V.dmSince) tEl.textContent = fmtCallTime(Date.now() - V.dmSince); }, 1000);
function drawDmCall() {
  const box = $('#dmCall'); if (!box) return;
  if (V.dmVolDrag) { V.dmVolRedraw = true; return; } // não redesenha enquanto arrasta o volume
  if (holdFullscreen()) return;
  const t = st.threads.find(x => x.id === box.dataset.tid); if (!t) return box.replaceChildren();
  const r = 'dm:' + t.id, other = otherOf(t), op = st.profiles.get(other), pp = st.presence[other];
  const mine = V.room === r, theirs = !!(pp && pp.room === r);
  if (!mine && !theirs) { box.hidden = true; V.dmSince = 0; return box.replaceChildren(); }
  box.hidden = false;
  const me = st.profiles.get(st.uid) || st.me;
  const person = (p, uid, here) => el('div', { class: 'dmc-p' + (here ? '' : ' away'), 'data-cu': uid }, avatarEl(p, 96, { speak: true }), el('span', { class: 'dmc-name', text: p ? p.display_name : '' }));
  if (!mine) {
    return box.replaceChildren(el('div', { class: 'dmc-stage' }, person(op, other, true)),
      el('div', { class: 'dmc-status' }, el('b', { text: (op ? op.display_name : 'Alguém') + ' está na ligação' }), el('small', { text: 'Entre pra conversar' })),
      el('div', { class: 'dmc-ctrls' }, el('button', { class: 'dmc-join', onclick: () => callDm(t.id) }, icon('i-phone'), 'Entrar na ligação')));
  }
  if (theirs && !V.dmSince) V.dmSince = Date.now();
  if (!theirs) V.dmSince = 0;
  const full = (box2, v) => el('button', { class: 'icon-btn full', 'aria-label': 'Tela cheia', title: 'Tela cheia', onclick: () => { if (box2.requestFullscreen && document.fullscreenEnabled) box2.requestFullscreen().catch(() => v.webkitEnterFullscreen && v.webkitEnterFullscreen()); else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); } }, icon('i-full'));
  const tile = (v, label, cls, extra = [], uid) => { const b = el('div', { class: 'dmc-v ' + cls, 'data-cu': uid || null }, v, el('span', { class: 'tag', text: label }), ...extra); b.append(full(b, v)); return b; };
  const stage = el('div', { class: 'dmc-stage' });
  // telas compartilhadas primeiro (grandes), depois as pessoas: câmera ou foto
  if (V.screen) stage.append(tile(selfPreview(), 'Sua tela', 'scr'));
  const os = V.screens.get(other);
  if (os && !hiddenScreens.has(other)) { const u = volOf('stream', other); stage.append(tile(screenVideo(other, os), 'Tela de ' + nameOf(other), 'scr', [
    el('button', { class: 'screen-vol', 'aria-label': 'Volume da transmissão', title: 'Volume da transmissão', onclick: () => volumeSheet(other, 'stream') }, icon(u.mute ? 'i-mute' : 'i-speaker'), el('span', { text: u.mute ? 'Silenciado' : Math.round(u.v * 100) + '%' })),
    el('button', { class: 'icon-btn screen-close', 'aria-label': 'Fechar esta transmissão', title: 'Fechar esta transmissão (dá para abrir de novo)', onclick: () => closeScreenView(other) }, icon('i-x'))])); }
  const people = el('div', { class: 'dmc-people' });
  if (V.cam) { const mv = camVideo(st.uid, V.cam); mv.classList.toggle('mirror', V.camFacing === 'user'); people.append(tile(mv, 'Você', 'cam', [], st.uid)); }
  else people.append(person(me, st.uid, true));
  const oc = V.cams.get(other);
  if (oc && theirs) people.append(tile(camVideo(other, oc), nameOf(other), 'cam', [], other));
  else people.append(person(op, other, theirs));
  stage.append(people);
  if (mine && V.wt) stage.prepend(el('div', { class: 'dmc-v scr wt-slot' }));
  stage.classList.toggle('has-scr', !!stage.querySelector('.dmc-v.scr'));
  const reopen = pp && pp.room === r && pp.sharing && hiddenScreens.has(other)
    ? el('button', { class: 'closed-pill', onclick: () => openScreenView(other) }, avatarEl(op, 26), el('span', { class: 'cp-name', text: nameOf(other) }), el('span', { class: 'live', text: 'AO VIVO' }), el('span', { class: 'cp-go' }, icon('i-screen'), 'Assistir')) : null;
  box.replaceChildren(stage, reopen,
    el('div', { class: 'dmc-status' },
      theirs ? el('b', {}, 'Em ligação · ', el('span', { class: 'dmc-timer', text: fmtCallTime(Date.now() - V.dmSince) })) : el('b', { class: 'dmc-calling', text: 'Chamando ' + (op ? op.display_name : '') + '…' }),
      theirs ? dmVolume(other) : el('small', { text: 'Esperando atender' })),
    dmControls());
}
function syncCalls() {
  if (!V.room || !V.peer || !V.peer.open) return;
  refreshPresence();
  const others = Object.entries(st.presence).filter(([uid, p]) => uid !== st.uid && p.room === V.room && p.peer && roomAllows(uid));
  const ids = new Map(others);
  const now = Date.now(); V.missing = V.missing || new Map();
  for (const [key, call] of [...V.calls]) {
    const uid = key.split(':')[0], p = ids.get(uid);
    if (p && (p.peer !== call.peer || (key.endsWith('screen-in') && !p.sharing) || (key.endsWith('cam-in') && !p.cam))) { V.missing.delete(key); closeVCall(key); continue; } // trocou de conexão ou parou de transmitir de verdade
    if (!p) { // sumiu da lista: pode ser só a página dela "cochilando" em segundo plano
      const since = V.missing.get(key);
      if (!since) { V.missing.set(key, now); setTimeout(syncCalls, 10500); }
      else if (now - since >= 10000) { V.missing.delete(key); closeVCall(key); }
      continue;
    }
    V.missing.delete(key);
  }
  for (const [uid, p] of others) {
    if (V.peerId < p.peer && !V.calls.has(uid + ':voice')) startCall(uid, p.peer, 'voice', V.mic);
    const hidMe = Array.isArray(p.hide) && p.hide.includes(st.uid);
    if (V.screen && hidMe && V.calls.has(uid + ':screen-out')) closeVCall(uid + ':screen-out');
    if (V.screen && !hidMe && !V.calls.has(uid + ':screen-out')) startCall(uid, p.peer, 'screen', V.screen);
    if (V.cam && !V.calls.has(uid + ':cam-out')) startCall(uid, p.peer, 'cam', V.cam);
  }
  watchScreenMissing(others);
}
let reconnTimer = null, reconnTries = 0;
function reconnectPeer() {
  if (!V.peer || V.peer.destroyed || !V.room || reconnTimer) return;
  reconnTimer = setTimeout(() => {
    reconnTimer = null;
    if (!V.peer || V.peer.destroyed || !V.room || V.peer.open) { reconnTries = 0; return; }
    reconnTries++;
    try { V.peer.reconnect(); } catch {}
    if (reconnTries === 3) toast('Reconectando a voz… se demorar, saia e entre de novo na sala.');
    setTimeout(() => { if (V.peer && !V.peer.open && V.room) reconnectPeer(); else { reconnTries = 0; syncCalls(); } }, 4000);
  }, Math.min(1000 * 2 ** reconnTries, 15000));
}
// 2) se a conexão de alguém falhar (troca de Wi-Fi/4G, internet piscou), refaz sozinha
function watchPc(call) {
  const pc = call.peerConnection; if (!pc || pc._watched) return; pc._watched = true;
  let t = null;
  const check = () => {
    const s = pc.connectionState || pc.iceConnectionState;
    if (s === 'failed') { clearTimeout(t); diagConn(call, 'falhou'); if (V.calls.get(call._key) === call) { closeVCall(call._key); setTimeout(syncCalls, 1200); } }
    else if (s === 'disconnected') { clearTimeout(t); t = setTimeout(() => { const s2 = pc.connectionState || pc.iceConnectionState; if ((s2 === 'disconnected' || s2 === 'failed') && V.calls.get(call._key) === call) { closeVCall(call._key); setTimeout(syncCalls, 1200); } }, 7000); }
    else if (s === 'connected') clearTimeout(t);
  };
  pc.addEventListener('connectionstatechange', check);
  pc.addEventListener('iceconnectionstatechange', check);
}
// diagnóstico (só dados técnicos da conexão, nada pessoal) para descobrir por que alguém não recebe uma tela/voz
function iceTypes(sdp) { const n = { host: 0, srflx: 0, relay: 0, prflx: 0 }; (String(sdp || '').match(/ typ (host|srflx|relay|prflx)/g) || []).forEach(x => n[x.slice(5)]++); return 'h' + n.host + '/s' + n.srflx + '/r' + n.relay; }
async function diagConn(call, why, extra) {
  if (call._diag && call._diag[why]) return; (call._diag = call._diag || {})[why] = 1;
  const pc = call.peerConnection; let pair = '-', bytes = 0;
  try {
    const r = await pc.getStats(), all = new Map(); r.forEach(x => all.set(x.id, x));
    for (const x of all.values()) {
      if (x.type === 'candidate-pair' && (x.selected || x.nominated) && x.state === 'succeeded') { const l = all.get(x.localCandidateId), m = all.get(x.remoteCandidateId); pair = (l && l.candidateType) + '>' + (m && m.candidateType) + (l && l.protocol ? ':' + l.protocol : '') + (l && l.relayProtocol ? '/' + l.relayProtocol : ''); }
      if (x.type === 'inbound-rtp' && x.kind === 'video') bytes = x.bytesReceived || 0;
    }
  } catch {}
  let ld = '', rd = ''; try { ld = pc.localDescription && pc.localDescription.sdp; rd = pc.remoteDescription && pc.remoteDescription.sdp; } catch {}
  if (window.__xodosReport) window.__xodosReport('diag conn: ' + why + ' tipo=' + call._key.split(':')[1] + ' outro=' + String(call._uid || '').slice(0, 6) +
    ' estado=' + (pc.connectionState || '?') + '/' + (pc.iceConnectionState || '?') + ' par=' + pair + ' eu=' + iceTypes(ld) + ' outro=' + iceTypes(rd) + ' bytesVideo=' + bytes + (extra ? ' ' + extra : '') + ' app=' + (DESKTOP() ? 'desktop' : 'web'));
}
// a tela chegou mas ficou preta/travada: avisa e tenta de novo sozinho (até 2 vezes)
V.screenRetry = new Map();
function watchScreenIn(call) {
  setTimeout(() => {
    if (V.calls.get(call._key) !== call) return;
    if (document.visibilityState !== 'visible') { call._watchIn = 0; return; } // app escondido: confere de novo quando a tela voltar a ser mostrada
    const v = V.screenVideos && V.screenVideos.get(call._uid);
    if (v && v.videoWidth) { V.screenRetry.delete(call._uid); return; }
    const n = (V.screenRetry.get(call._uid) || 0) + 1; V.screenRetry.set(call._uid, n);
    diagConn(call, 'sem-imagem', 'tentativa=' + n + ' video=' + (v ? 'sim' : 'nao'));
    if (n <= 2) closeVCall(call._key); // refaz a ligação da tela em silêncio
    else toast('A tela de ' + nameOf(call._uid) + ' ainda não chegou. Se a janela que ela transmite estiver minimizada, não aparece nada; se não estiver, peça para ela transmitir de novo 💕');
  }, 14000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const c of V.calls.values()) if (c._key.endsWith('screen-in') && c._ok && c._remote && !c._watchIn) { c._watchIn = 1; watchScreenIn(c); } });
// a pessoa está transmitindo, mas a ligação da tela nunca chegou até mim
function watchScreenMissing(others) {
  V.waitScreen = V.waitScreen || new Map(); const now = Date.now();
  for (const [uid, p] of others) {
    const want = p.sharing && !hiddenScreens.has(uid) && !V.calls.has(uid + ':screen-in');
    if (!want) { V.waitScreen.delete(uid); continue; }
    const since = V.waitScreen.get(uid); if (!since) { V.waitScreen.set(uid, now); continue; }
    if (now - since > 25000 && !V.waitScreen.get(uid + ':told')) { V.waitScreen.set(uid + ':told', 1);
      if (window.__xodosReport) window.__xodosReport('diag conn: tela-nunca-chegou outro=' + uid.slice(0, 6) + ' voz=' + (V.calls.get(uid + ':voice') ? (V.calls.get(uid + ':voice').peerConnection.connectionState) : 'nao') + ' app=' + (DESKTOP() ? 'desktop' : 'web')); }
  }
}
setInterval(() => { if (V.room && V.peer && V.peer.open) syncCalls(); }, 6000); // confere a sala de tempos em tempos e refaz o que caiu
function startCall(uid, peerId, kind, stream) {
  const out = stream.clone(); out.getTracks().forEach(t => t.enabled = false);
  const call = V.peer.call(peerId, out, { metadata: { kind, uid: st.uid }, sdpTransform: kind === 'voice' ? opusSdp : kind === 'cam' ? preferH264 : screenSdp }); if (!call) return;
  const key = uid + (kind === 'voice' ? ':voice' : kind === 'cam' ? ':cam-out' : ':screen-out');
  Object.assign(call, { _out: out, _uid: uid, _kind: kind, _key: key });
  V.calls.set(key, call);
  if (kind === 'voice') call.on('stream', s => { call._remote = s; showCall(call); });
  call.on('close', () => callClosed(call)); call.on('error', () => callClosed(call));
  watchPc(call);
  guard(call, uid, () => { call._ok = true; enableOut(call); showCall(call); if (kind === 'screen') retuneScreens(); if (kind === 'cam') tuneCamSender(call); });
}
function onIncomingCall(call) {
  refreshPresence();
  const meta = call.metadata || {}, uid = meta.uid, p = st.presence[uid];
  if (!V.room || !p || uid === st.uid || p.room !== V.room || p.peer !== call.peer || !roomAllows(uid) || !['voice', 'screen', 'cam'].includes(meta.kind)) { try { call.close(); } catch {} return; }
  if (meta.kind === 'screen' && hiddenScreens.has(uid)) { try { call.close(); } catch {} return; }
  const key = uid + (meta.kind === 'voice' ? ':voice' : meta.kind === 'cam' ? ':cam-in' : ':screen-in');
  if (V.calls.has(key)) closeVCall(key);
  Object.assign(call, { _uid: uid, _kind: meta.kind, _key: key });
  if (meta.kind === 'voice') { const out = V.mic.clone(); out.getTracks().forEach(t => t.enabled = false); call._out = out; call.answer(out, { sdpTransform: opusSdp }); }
  else call.answer(undefined, { sdpTransform: meta.kind === 'cam' ? preferH264 : screenSdp });
  setTimeout(() => watchPc(call), 0);
  V.calls.set(key, call);
  call.on('stream', s => { call._remote = s; showCall(call); });
  call.on('close', () => callClosed(call)); call.on('error', () => callClosed(call));
  guard(call, uid, () => { call._ok = true; enableOut(call); showCall(call); });
}
function enableOut(call) { if (call._out) call._out.getTracks().forEach(t => t.enabled = call._kind === 'voice' ? !micMuted() : true); }
function showCall(call) {
  if (!call._ok || !call._remote) return;
  if (call._kind === 'voice') {
    let a = V.audios.get(call._uid); if (!a) { a = el('audio', { autoplay: true }); $('#audios').append(a); V.audios.set(call._uid, a); }
    a.srcObject = call._remote; a.muted = V.deaf; applyOutput(); a.play().catch(() => toast('Toque em qualquer lugar para ouvir a sala.'));
    watch(call._remote, call._uid);
    filterIncoming(call);
  } else if (call._key.endsWith('cam-in')) { V.cams.set(call._uid, call._remote); camVideo(call._uid, call._remote); refreshRoomView();
  } else if (call._key.endsWith('screen-in')) { V.screens.set(call._uid, call._remote); setupScreenAudio(call); screenVideo(call._uid, call._remote); V.miniClosed = false; if (!call._watchIn) { call._watchIn = 1; watchScreenIn(call); } refreshRoomView(); renderMini(); }
}
async function filterIncoming(call) {
  if (call._proc) { if (call._proc.ns) call._proc.ns.destroy(); try { call._proc.src.disconnect(); } catch {} call._proc.keep.srcObject = null; call._proc = null; }
  const a = V.audios.get(call._uid); if (!a || !call._remote) return;
  const c = V.cfg || voiceCfg();
  if (c.bgSafe) { a.srcObject = call._remote; a.play().catch(() => {}); applyOutput(); return; }
  const ctx = ac();
  if (!ctx || ctx.state !== 'running') { a.srcObject = call._remote; applyOutput(); return; }
  const busyPhone = IS_PHONE && [...V.calls.values()].filter(x => x._kind === 'voice' && x._proc && x._proc.ns && x !== call).length >= 3;
  const bin = c.aiIn && !busyPhone && !V.screen ? await ensureNs(ctx) : null;
  if (V.calls.get(call._key) !== call) return;
  try {
    const keep = new Audio(); keep.muted = true; keep.srcObject = call._remote; keep.play().catch(() => {}); // o Chrome só libera o som remoto se ele estiver tocando num elemento
    const src = ctx.createMediaStreamSource(call._remote), gain = ctx.createGain(), dest = ctx.createMediaStreamDestination();
    let ns = null; if (bin) { ns = rnnoiseNode(ctx, bin); src.connect(ns); ns.connect(gain); } else src.connect(gain);
    const lim = limiter(ctx); gain.connect(lim); lim.connect(dest);
    call._proc = { keep, src, ns, gain, dest };
    a.srcObject = dest.stream; a.play().catch(() => {}); applyOutput();
  } catch (e) { console.warn(e); a.srcObject = call._remote; applyOutput(); }
}
function refreshIncoming() { for (const c of V.calls.values()) if (c._kind === 'voice' && c._ok && c._remote) filterIncoming(c); }
function callClosed(call) {
  if (V.calls.get(call._key) !== call) return;
  V.calls.delete(call._key); delete V.checks[call.connectionId];
  if (call._key.endsWith('screen-out')) setTimeout(retuneScreens, 0);
  if (call._out) call._out.getTracks().forEach(t => t.stop());
  if (call._proc) { if (call._proc.ns) call._proc.ns.destroy(); try { call._proc.src.disconnect(); } catch {} call._proc.keep.srcObject = null; call._proc = null; }
  if (call._kind === 'voice') { const a = V.audios.get(call._uid); if (a) { a.srcObject = null; a.remove(); V.audios.delete(call._uid); } delete meters[call._uid]; }
  if (call._key.endsWith('screen-in')) { V.screens.delete(call._uid); cleanupScreenAudio(call._uid); dropScreenVideo(call._uid); refreshRoomView(); renderMini(); trackWatch(); }
  if (call._key.endsWith('cam-in')) { V.cams.delete(call._uid); dropCamVideo(call._uid); refreshRoomView(); }
}
function closeVCall(key) { const c = V.calls.get(key); if (!c) return; try { c.close(); } catch {} callClosed(c); }


/* ---------------- câmera na call ---------------- */
function camVideo(uid, stream) {
  let v = V.camVideos.get(uid);
  if (!v) { v = keepLive(el('video', { autoplay: true, playsinline: '', class: 'cam-video' })); v.muted = true; V.camVideos.set(uid, v); }
  if (v.srcObject !== stream) v.srcObject = stream;
  v.play().catch(() => {}); return v;
}
function dropCamVideo(uid) { const v = V.camVideos.get(uid); if (!v) return; v.srcObject = null; v.remove(); V.camVideos.delete(uid); }
async function getCam(facing) {
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } });
}
async function toggleCam() {
  if (!V.room) return;
  if (V.cam) return stopCam();
  try { V.cam = await getCam(V.camFacing); } catch (e) { return toast(e && e.name === 'NotAllowedError' ? 'O navegador bloqueou a câmera. Toque no cadeado (ou "aA") → Permissões → Câmera → Permitir.' : 'Não consegui usar a câmera. Ela pode estar sendo usada por outro app.'); }
  const vt = V.cam.getVideoTracks()[0]; try { vt.contentHint = 'motion'; } catch {}
  vt.addEventListener('ended', stopCam);
  camVideo(st.uid, V.cam);
  track(); syncCalls(); renderVoicePanel(); refreshRoomView();
}
function stopCam() {
  if (!V.cam) return;
  V.cam.getTracks().forEach(t => t.stop()); V.cam = null; dropCamVideo(st.uid);
  for (const key of [...V.calls.keys()]) if (key.endsWith('cam-out')) closeVCall(key);
  track(); renderVoicePanel(); refreshRoomView();
}
async function flipCam() {
  if (!V.cam) return;
  const facing = V.camFacing === 'user' ? 'environment' : 'user';
  let next; try { next = await getCam(facing); } catch { return toast('Não deu para trocar de câmera.'); }
  V.camFacing = facing;
  const old = V.cam; old.getVideoTracks().forEach(t => t.removeEventListener('ended', stopCam));
  V.cam = next; next.getVideoTracks()[0].addEventListener('ended', stopCam);
  for (const [key, call] of V.calls) {
    if (!key.endsWith('cam-out') || !call.peerConnection) continue;
    const out = next.clone(); const sender = call.peerConnection.getSenders().find(x => x.track && x.track.kind === 'video');
    if (sender) { await sender.replaceTrack(out.getVideoTracks()[0]).catch(() => {}); if (call._out) call._out.getTracks().forEach(t => t.stop()); call._out = out; }
  }
  old.getTracks().forEach(t => t.stop());
  camVideo(st.uid, V.cam); refreshRoomView();
}
async function tuneCamSender(call) {
  const pc = call.peerConnection; if (!pc) return;
  for (const sender of pc.getSenders()) {
    if (!sender.track || sender.track.kind !== 'video') continue;
    try { const p = sender.getParameters(); if (!p.encodings || !p.encodings.length) p.encodings = [{}]; p.encodings[0].maxBitrate = 900000; p.encodings[0].maxFramerate = 24; p.degradationPreference = 'balanced'; await sender.setParameters(p); } catch {}
  }
}

/* ---------------- chat dentro da sala de voz ---------------- */
function updateChatBadge() {
  document.querySelectorAll('.chat-toggle .cbadge').forEach(b => { b.textContent = V.chatUnread > 9 ? '9+' : V.chatUnread; b.hidden = !V.chatUnread; });
}
function toggleRoomChat(force) {
  V.chatOpen = typeof force === 'boolean' ? force : !V.chatOpen;
  const lay = $('.room-layout'); if (lay) lay.classList.toggle('chat-open', V.chatOpen);
  if (V.chatOpen) { V.chatUnread = 0; updateChatBadge(); st.unread.delete(vkey(st.view)); updateTitle(); const f = $('#feed'); if (f) f.scrollTop = f.scrollHeight; const ta = $('.room-chat textarea'); if (ta && innerWidth > 760) ta.focus(); }
  document.querySelectorAll('.chat-toggle').forEach(b => b.classList.toggle('on', V.chatOpen));
}
function roomChatPanel(c) {
  const v = st.view;
  const feed = el('div', { class: 'feed', id: 'feed' }, el('div', { class: 'empty', text: 'Carregando…' }));
  const panel = el('aside', { class: 'room-chat', 'aria-label': 'Chat da sala' },
    el('div', { class: 'room-chat-head' }, el('b', {}, icon('i-chat'), ' Chat da sala'), el('button', { class: 'icon-btn', 'aria-label': 'Fechar chat', onclick: () => toggleRoomChat(false) }, icon('i-x'))),
    feed, composer(v, 'Conversar em ' + c.name));
  ensureMessages(v).then(() => { if (st.view === v) renderFeed(true); });
  return panel;
}

/* confere cada conexão de voz/tela pelo canal autenticado do Supabase */
function fpOf(sdp) { const m = sdp && sdp.match(/a=fingerprint:\S+ ([0-9A-Fa-f:]+)/); return m ? m[1].toUpperCase() : null; }
function guard(call, uid, onOk) {
  const id = call.connectionId; V.checks[id] = Object.assign(V.checks[id] || {}, { call, uid, onOk });
  let n = 0;
  const t = setInterval(() => {
    const pc = call.peerConnection;
    let local = null, remote = null;
    try { // no Firefox, ler uma conexão já fechada dá erro: aí é só parar de conferir
      if (pc && pc.signalingState === 'closed') throw new Error('fechada');
      local = fpOf(pc && pc.localDescription && pc.localDescription.sdp); remote = fpOf(pc && pc.remoteDescription && pc.remoteDescription.sdp);
    } catch { clearInterval(t); if (V.calls.get(call._key) === call) closeVCall(call._key); return; }
    if (!V.checks[id]) { clearInterval(t); return; } // a ligação já foi encerrada
    if (local && remote) { clearInterval(t); V.checks[id].mine = remote; st.lobby.send({ type: 'broadcast', event: 'fp', payload: { to: uid, from: st.uid, id, fp: local } }); checkFp(id); }
    else if (++n > 150 || !V.calls.has(call._key)) { clearInterval(t); if (V.calls.get(call._key) === call) closeVCall(call._key); }
  }, 200);
}
function onFp(p) {
  if (!p || p.to !== st.uid || typeof p.id !== 'string') return;
  V.checks[p.id] = Object.assign(V.checks[p.id] || {}, { theirs: String(p.fp || '').toUpperCase(), from: p.from });
  checkFp(p.id);
}
function checkFp(id) {
  const c = V.checks[id]; if (!c || c.ok || !c.mine || !c.theirs || !c.call) return;
  if (c.theirs === c.mine && c.from === c.uid) { c.ok = true; c.onOk(); }
  else { toast('Bloqueei uma conexão de voz suspeita.'); closeVCall(c.call._key); }
}

function toggleMute() {
  if (!V.room) return;
  V.muted = !V.muted; if (!V.muted && V.deaf) { V.deaf = false; applyDeaf(); }
  applyMic(); chime(V.muted ? [500] : [700]); track(); renderVoicePanel(); refreshRoomView();
}
function toggleDeaf() {
  if (!V.room) return;
  V.deaf = !V.deaf; V.muted = V.deaf; applyMic(); applyDeaf(); track(); renderVoicePanel(); refreshRoomView();
}
const micMuted = () => V.muted || ((V.cfg || voiceCfg()).ptt && !V.pttDown);
function applyMic() {
  const off = micMuted();
  if (V.mic) V.mic.getAudioTracks().forEach(t => t.enabled = !off);
  for (const c of V.calls.values()) if (c._kind === 'voice' && c._ok && c._out) c._out.getAudioTracks().forEach(t => t.enabled = !off);
  document.querySelectorAll('.ptt-btn').forEach(b => b.classList.toggle('on', V.pttDown));
}
function setPtt(down) { if (V.pttDown === down) return; V.pttDown = down; applyMic(); if ((V.cfg || voiceCfg()).pttSound) chime(down ? [660] : [440]); }
const typingTarget = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
document.addEventListener('keydown', e => { const c = V.cfg || voiceCfg(); if (!V.room || !c.ptt || e.code !== c.pttKey || typingTarget(e) || window.__pttCapture) return; e.preventDefault(); if (!e.repeat) setPtt(true); });
document.addEventListener('keyup', e => { const c = V.cfg || voiceCfg(); if (!V.room || !c.ptt || e.code !== c.pttKey || window.__pttCapture) return; setPtt(false); });
window.addEventListener('blur', () => setPtt(false));
document.addEventListener('visibilitychange', () => { if (document.hidden) setPtt(false); });
function applyDeaf() { for (const a of V.audios.values()) a.muted = V.deaf; for (const sa of V.screenAudio.values()) sa.el.muted = V.deaf; document.querySelectorAll('video[data-uid]').forEach(v => { v.muted = true; }); }
/* transmissão no estilo "Go Live": escolhe o tipo e ajusta qualidade, fluidez e som */
const SHARE_PRESETS = {
  game: { label: '🎮 Jogo', desc: 'Fluido, 60 quadros por segundo. Ideal para jogos e coisas que mexem rápido.', fps: 60, w: 1280, h: 720, hint: 'motion', bitrate: 4500000, keep: 'maintain-framerate' },
  movie: { label: '🎬 Filme ou vídeo', desc: 'Mais nítido, 30 quadros por segundo. Para filmes, séries e vídeos.', fps: 30, w: 1920, h: 1080, hint: 'motion', bitrate: 5000000, keep: 'balanced' },
  text: { label: '📄 Tela parada', desc: 'Máxima nitidez para ler texto, sites e documentos.', fps: 15, w: 1920, h: 1080, hint: 'detail', bitrate: 2500000, keep: 'maintain-resolution' }
};
// qualidade da transmissão escolhida pela pessoa (igual ao Discord): resolução e quadros por segundo
const SHARE_RES = new Map([['auto', ['Auto']], ['480', ['480p', 854, 480]], ['720', ['720p', 1280, 720]], ['1080', ['1080p', 1920, 1080]], ['src', ['Original', 2560, 1440]]]);
const SHARE_FPS = new Map([['auto', 'Auto'], ['15', '15'], ['30', '30'], ['60', '60']]);
const shareQ = () => { try { const q = JSON.parse(localStorage.getItem('xodos-share-q') || '{}') || {}; return { r: SHARE_RES.has(String(q.r)) ? String(q.r) : 'auto', f: SHARE_FPS.has(String(q.f)) ? String(q.f) : 'auto' }; } catch { return { r: 'auto', f: 'auto' }; } };
function sharePreset(kind) {
  const pr = { ...(SHARE_PRESETS[kind] || SHARE_PRESETS.game) }, q = shareQ();
  if (q.r !== 'auto') { const d = SHARE_RES.get(q.r); pr.w = d[1]; pr.h = d[2]; }
  if (q.f !== 'auto') pr.fps = +q.f;
  if (q.r !== 'auto' || q.f !== 'auto') pr.bitrate = Math.min(9000000, Math.max(1200000, Math.round(pr.w * pr.h * pr.fps * .075)));
  return pr;
}
function shareQualityPicker(onChange) {
  const box = el('div', { class: 'share-q' });
  const draw = () => {
    const q = shareQ();
    const set = (k, v) => { try { localStorage.setItem('xodos-share-q', JSON.stringify({ ...q, [k]: v })); } catch {} draw(); onChange && onChange(); };
    const row = (title, k, opts) => el('div', { class: 'share-audio', role: 'radiogroup', 'aria-label': title },
      ...[...opts].map(([v, lab]) => el('button', { type: 'button', class: 'chip' + (q[k] === v ? ' on' : ''), role: 'radio', 'aria-checked': String(q[k] === v), onclick: () => set(k, v) }, Array.isArray(lab) ? lab[0] : lab)));
    box.replaceChildren(el('div', { class: 'preview', text: 'Resolução' }), row('Resolução', 'r', SHARE_RES), el('div', { class: 'preview', text: 'Quadros por segundo (FPS)' }), row('Quadros por segundo', 'f', SHARE_FPS),
      el('p', { class: 'vnote', text: q.r === 'src' || (q.r === '1080' && q.f === '60') ? 'Qualidade alta pesa mais na internet de quem transmite e de quem assiste. Se travar, diminua.' : 'No Auto, a qualidade se ajusta ao tipo de transmissão.' }));
  };
  draw(); return box;
}
async function applyShareQuality() {
  if (!V.screen) return;
  const pr = sharePreset(V.screenPreset), vt = V.screen.getVideoTracks()[0];
  try { await vt.applyConstraints({ frameRate: { ideal: pr.fps, max: pr.fps }, width: { ideal: pr.w, max: pr.w }, height: { ideal: pr.h, max: pr.h } }); } catch {}
  for (const c of V.calls.values()) if (c._key && c._key.endsWith('screen-out')) {
    const pc = c.peerConnection; if (!pc) continue;
    for (const sender of pc.getSenders()) if (sender.track && sender.track.kind === 'video') { try { await sender.track.applyConstraints({ frameRate: { ideal: pr.fps, max: pr.fps }, width: { ideal: pr.w, max: pr.w }, height: { ideal: pr.h, max: pr.h } }); } catch {} }
  }
  retuneScreens();
}
function openShareQuality() {
  const ov = el('div', { class: 'overlay sheet-ov', onclick: e => { if (e.target === ov) ov.remove(); } },
    el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Qualidade da transmissão' },
      el('div', { class: 'preview', text: 'Qualidade da transmissão' }), shareQualityPicker(applyShareQuality),
      el('button', { class: 'sheet-btn cancel', text: 'Pronto', onclick: () => ov.remove() })));
  document.body.append(ov);
}
async function toggleScreen() {
  if (!V.room) return;
  if (V.screen) return stopScreen();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return toast('Este aparelho não deixa compartilhar a tela pelo navegador. Use o computador (Chrome ou Edge).');
  const isWin = /Windows/.test(navigator.userAgent), isMac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2;
  let mode = shareAudioMode();
  const desk = DESKTOP();
  if (desk && mode === 'tab') mode = 'window';
  const tips = desk ? {
    window: 'Escolha a janela do jogo (ou do programa) na próxima tela: vai só o som dele. Discord e as vozes da call ficam de fora ✨',
    system: 'Vai o som do computador todo, menos a call do Xodó\'S (ninguém se ouve). O Discord vai junto, se estiver aberto.',
    none: 'Só a imagem vai. Nenhum som do seu computador é transmitido.'
  } : {
    window: isMac ? 'No Mac, só vai som de uma aba do Chrome (escolha a aba e marque "Compartilhar áudio da aba"). Som de jogos e apps não vai.'
      : 'Na próxima tela escolha a aba "Janela", clique no jogo e deixe "Compartilhar áudio" marcado. Vai só o som do jogo: ninguém se ouve.',
    tab: 'Para filmes, YouTube e streaming: na próxima tela escolha a aba "Guia/Aba do Chrome", clique na aba do vídeo e marque "Compartilhar áudio da guia". Vai só o som dela: ninguém se ouve.',
    system: 'Atenção: vai TODO o som do computador: Discord e ' + (ownAudioSafe() ? 'tudo menos a call do Xodó\'S (essa é tirada sozinha).' : 'as vozes da call também — quem fala vai se ouvir, mesmo com fone.') + ' Na próxima tela escolha "Tela inteira" e marque "Compartilhar áudio do sistema".',
    none: 'Só a imagem vai. Nenhum som do seu computador é transmitido.'
  };
  const tipEl = el('p', { class: 'vnote' });
  const modes = el('div', { class: 'share-audio', role: 'radiogroup', 'aria-label': 'Som da transmissão' });
  const drawModes = () => {
    modes.replaceChildren(...(desk ? [['window', 'Só o programa'], ['system', 'Computador'], ['none', 'Sem som']] : [['window', 'Só o jogo'], ['tab', 'Aba do navegador'], ['system', 'Computador todo'], ['none', 'Sem som']]).map(([k, label]) =>
      el('button', { type: 'button', class: 'chip' + (mode === k ? ' on' : ''), role: 'radio', 'aria-checked': String(mode === k), onclick: () => { mode = k; try { localStorage.setItem('xodos-share-audio', k); } catch {} drawModes(); } }, label)));
    tipEl.textContent = tips[mode];
  };
  drawModes();
  const ov = el('div', { class: 'overlay sheet-ov', onclick: e => { if (e.target === ov) ov.remove(); } },
    el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Compartilhar tela' },
      el('div', { class: 'preview', text: 'Som da transmissão' }), modes, tipEl,
      !desk && isWin ? el('p', { class: 'vnote desk-tip' }, 'Quer mandar só o som do jogo, sem ninguém se ouvir? ', el('a', { href: DESKTOP_DOWNLOAD, target: '_blank', rel: 'noopener noreferrer', text: 'Baixe o Xodó\'S para Windows' }), '.') : null,
      shareQualityPicker(),
      el('div', { class: 'preview', text: 'O que você vai transmitir?' }),
      ...Object.entries(SHARE_PRESETS).map(([k, pr]) => el('button', { class: 'sheet-btn share-opt', onclick: () => { ov.remove(); startScreen(k); } }, el('span', {}, el('b', { text: pr.label }), el('br'), el('small', { class: 'muted', text: pr.desc })))),
      el('button', { class: 'sheet-btn cancel', text: 'Cancelar', onclick: () => ov.remove() })));
  document.body.append(ov);
}
// Chrome, Edge, Brave e Opera mandam o som junto; Firefox e Safari só a imagem (e recusam o pedido de som)
const shareAudioMode = () => { try { const m = localStorage.getItem('xodos-share-audio'); return ['window', 'tab', 'system', 'none'].includes(m) ? m : 'window'; } catch { return 'window'; } };
const ownAudioSafe = () => { try { return !!navigator.mediaDevices.getSupportedConstraints().restrictOwnAudio; } catch { return false; } };
const DESKTOP = () => !!(window.xodosDesktop && window.xodosDesktop.version >= 1);
const DESKTOP_DOWNLOAD = 'https://github.com/mariitcastro/xodos/releases/latest/download/Xodos-Setup.exe';
function desktopPick() {
  return new Promise(async resolve => {
    let list = [];
    try { list = await window.xodosDesktop.sources(); } catch {}
    if (!list.length) { toast('Não achei nenhuma janela para transmitir.'); return resolve(null); }
    let done = false;
    const finish = v => { if (done) return; done = true; ov.remove(); resolve(v); };
    const card = s => el('button', { class: 'desk-src', title: s.name, onclick: () => finish(s) },
      s.thumb ? el('img', { src: s.thumb, alt: '' }) : el('div', { class: 'desk-thumb' }),
      el('span', { class: 'desk-name' }, s.icon ? el('img', { src: s.icon, alt: '', class: 'desk-icon' }) : null, el('span', { text: s.name })));
    const wins = list.filter(s => !s.screen), screens = list.filter(s => s.screen);
    const ov = el('div', { class: 'overlay sheet-ov', onclick: e => { if (e.target === ov) finish(null); } },
      el('div', { class: 'sheet desk-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Escolher o que transmitir' },
        el('div', { class: 'preview', text: 'Janelas (vai só o som do programa escolhido)' }), el('div', { class: 'desk-grid' }, ...wins.map(card)),
        screens.length ? el('div', { class: 'preview', text: 'Tela inteira' }) : null, screens.length ? el('div', { class: 'desk-grid' }, ...screens.map(card)) : null,
        el('button', { class: 'sheet-btn cancel', text: 'Cancelar', onclick: () => finish(null) })));
    document.body.append(ov);
  });
}
function stopDesktopAudio() {
  const d = V.deskAudio; V.deskAudio = null;
  if (!d) return;
  try { window.xodosDesktop.onPcm(null); window.xodosDesktop.onAudioEnded(null); window.xodosDesktop.stopAudio(); } catch {}
  try { d.node.disconnect(); } catch {}
  try { d.ctx.close(); } catch {}
}
async function desktopGrab(pr) {
  const src = await desktopPick();
  if (!src) { const e = new Error('cancelado'); e.name = 'AbortError'; throw e; }
  await window.xodosDesktop.choose(src.id);
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: pr.fps, max: pr.fps }, width: { ideal: pr.w, max: pr.w }, height: { ideal: pr.h, max: pr.h } }, audio: false });
  stream._win = src.screen ? '' : String(src.name || 'janela');
  const mode = shareAudioMode();
  stopDesktopAudio();
  if (mode === 'none') return stream;
  const hwnd = !src.screen && mode !== 'system' ? (src.id.match(/^window:(\d+)/) || [])[1] : null;
  try {
    const ctx = new AudioContext({ sampleRate: 48000 });
    await ctx.audioWorklet.addModule('vendor/pcm-worklet.js');
    const node = new AudioWorkletNode(ctx, 'xodos-pcm', { numberOfInputs: 0, outputChannelCount: [2] });
    const dest = ctx.createMediaStreamDestination(); node.connect(dest);
    window.xodosDesktop.onPcm(chunk => { const c = new Uint8Array(chunk.byteLength - (chunk.byteLength & 1)); c.set(chunk.subarray ? chunk.subarray(0, c.length) : new Uint8Array(chunk, 0, c.length)); node.port.postMessage(c.buffer, [c.buffer]); });
    window.xodosDesktop.onAudioEnded(why => { if (V.deskAudio && V.deskAudio.node === node && why) toast(why === 'programa-fechou' ? 'O programa transmitido fechou: o som parou.' : 'O som da transmissão parou (' + why + ').'); });
    V.deskAudio = { ctx, node };
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const r = await window.xodosDesktop.startAudio({ hwnd });
    if (!r || !r.ok) {
      stopDesktopAudio();
      toast(r && /windows-antigo/.test(r.error || '') ? 'Para mandar o som, o Windows precisa estar atualizado (Windows 10 versão 2004 ou mais novo). Foi só a imagem.' : 'Não consegui pegar o som (' + ((r && r.error) || 'erro') + '). Foi só a imagem.');
      return stream;
    }
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    if (!src.screen && mode === 'window') toast('Indo só o som de "' + src.name.slice(0, 40) + '" — ninguém se ouve');
  } catch (e) { console.warn('som do app', e); stopDesktopAudio(); toast('Não consegui pegar o som. Foi só a imagem.'); }
  return stream;
}
async function grabScreen(pr) {
  if (DESKTOP()) return desktopGrab(pr);
  const mode = shareAudioMode();
  const video = { frameRate: { ideal: pr.fps, max: pr.fps }, width: { ideal: pr.w, max: pr.w }, height: { ideal: pr.h, max: pr.h } };
  if (mode === 'tab') video.displaySurface = 'browser';
  if (!window.chrome || mode === 'none') return navigator.mediaDevices.getDisplayMedia({ video, audio: false });
  try {
    return await navigator.mediaDevices.getDisplayMedia({ video,
      // restrictOwnAudio: tira do som transmitido as vozes que o próprio Xodó'S está tocando (a call)
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 }, suppressLocalAudioPlayback: false, restrictOwnAudio: true },
      systemAudio: mode === 'system' ? 'include' : 'exclude', windowAudio: mode === 'system' ? 'system' : mode === 'tab' ? 'exclude' : 'window', preferCurrentTab: false,
      surfaceSwitching: 'include', selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'include' });
  } catch (e) {
    if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) throw e;
    return navigator.mediaDevices.getDisplayMedia({ video: true });
  }
}
function screenError(e) {
  const n = e && e.name;
  if (n === 'NotAllowedError' && /system|permission denied by system/i.test(e.message || '')) return toast('O computador bloqueou a captura de tela. No Mac: Ajustes do Sistema → Privacidade → Gravação de Tela → ative o navegador.');
  if (n === 'NotAllowedError' || n === 'AbortError') return; // a pessoa cancelou
  toast('Não consegui transmitir a tela (' + (n || 'erro') + '). Tente de novo ou use o Chrome/Edge.');
}
async function switchScreen() {
  if (!V.screen) return;
  const pr = sharePreset(V.screenPreset);
  let next;
  try {
    next = await grabScreen(pr);
  } catch (e) { screenError(e); return; }
  const vt = next.getVideoTracks()[0]; try { vt.contentHint = pr.hint; } catch {}
  const at = next.getAudioTracks()[0]; if (at) { try { at.contentHint = 'music'; } catch {} }
  const old = V.screen, hadAudio = !!old.getAudioTracks().length;
  old.getVideoTracks().forEach(t => t.removeEventListener('ended', stopScreen));
  V.screen = next; vt.addEventListener('ended', stopScreen);
  for (const [key, call] of [...V.calls]) {
    if (!key.endsWith('screen-out')) continue;
    const pc = call.peerConnection;
    if (!pc || hadAudio !== !!at) { closeVCall(key); continue; } // mudou de "com som" para "sem som": reconecta rapidinho
    const out = next.clone(); out.getTracks().forEach(t => t.enabled = !!call._ok);
    for (const sender of pc.getSenders()) {
      if (!sender.track) continue;
      const nt = out.getTracks().find(t => t.kind === sender.track.kind);
      if (nt) await sender.replaceTrack(nt).catch(() => {});
    }
    if (call._out) call._out.getTracks().forEach(t => t.stop());
    call._out = out; tuneScreenSender(call);
  }
  old.getTracks().forEach(t => t.stop());
  if (!at && shareAudioMode() !== 'none') toast('A tela nova foi sem som. Para o som ir, deixe "Compartilhar áudio" marcado na tela de escolha.');
  syncCalls(); track(); refreshRoomView();
  toast('Tela trocada sem cortar a transmissão');
}
async function startScreen(kind) {
  const pr = sharePreset(kind);
  try {
    V.screen = await grabScreen(pr);
  } catch (e) { screenError(e); return; }
  V.screenPreset = kind;
  const vt = V.screen.getVideoTracks()[0];
  try { vt.contentHint = pr.hint; } catch {}
  const at = V.screen.getAudioTracks()[0]; if (at) { try { at.contentHint = 'music'; } catch {} }
  const surf = (vt.getSettings && vt.getSettings().displaySurface) || '';
  if (DESKTOP()) {} // o app de Windows já avisou como ficou o som
  else if (!at && shareAudioMode() !== 'none') toast(surf === 'monitor' && shareAudioMode() === 'window' ? 'Foi sem som: para mandar só o som do jogo, compartilhe a JANELA do jogo (não a tela inteira).' : 'A transmissão foi sem som. Para o som ir, deixe "Compartilhar áudio" marcado na tela de escolha.');
  else if (at && surf === 'monitor' && !ownAudioSafe()) toast('Atenção: está indo todo o som do computador, com as vozes da call. Para ninguém se ouvir, use "Só o jogo" ou "Aba do navegador".');
  try { const as = at && at.getSettings ? at.getSettings() : {}; window.__xodosReport && window.__xodosReport('diag share: modo=' + shareAudioMode() + ' superficie=' + surf + ' som=' + !!at + ' tiraCall=' + ownAudioSafe() + ' restrictOwnAudio=' + as.restrictOwnAudio); } catch {}
  vt.addEventListener('ended', stopScreen);
  refreshIncoming();
  track(); syncCalls(); renderVoicePanel(); refreshRoomView();
}
// vídeo: prefere H.264 (codificado pela placa de vídeo, mais leve para quem joga e para o iPhone de quem assiste)
function preferH264(sdp) {
  const lines = sdp.split(/\r\n/), mi = lines.findIndex(l => l.startsWith('m=video')); if (mi < 0) return sdp;
  const parts = lines[mi].split(' '), pts = parts.slice(3);
  const h264 = pts.filter(pt => lines.some(l => new RegExp('^a=rtpmap:' + pt + ' H264/90000', 'i').test(l)));
  if (!h264.length) return sdp;
  const rtx = pts.filter(pt => lines.some(l => h264.some(h => l === 'a=fmtp:' + pt + ' apt=' + h)));
  const first = [...h264, ...rtx], rest = pts.filter(pt => !first.includes(pt));
  lines[mi] = parts.slice(0, 3).concat(first, rest).join(' ');
  return lines.join('\r\n');
}
function opusMusic(sdp) {
  const m = sdp.match(/a=rtpmap:(\d+) opus\/48000/i); if (!m) return sdp;
  const pt = m[1], extra = 'maxaveragebitrate=192000;stereo=1;sprop-stereo=1;useinbandfec=1;usedtx=0';
  const re = new RegExp('a=fmtp:' + pt + ' ([^\\r\\n]*)');
  return re.test(sdp) ? sdp.replace(re, (all, params) => 'a=fmtp:' + pt + ' ' + params.split(';').filter(x => !/^(maxaveragebitrate|stereo|sprop-stereo|useinbandfec|usedtx)=/.test(x.trim())).concat(extra).join(';'))
    : sdp.replace(m[0], m[0] + '\r\na=fmtp:' + pt + ' ' + extra);
}
// a conexão começa "devagar" e vai acelerando; aqui ela já começa rápida para a tela não ficar borrada no início
function fastStart(sdp) {
  const lines = sdp.split(/\r\n/), mi = lines.findIndex(l => l.startsWith('m=video')); if (mi < 0) return sdp;
  const pts = lines[mi].split(' ').slice(3);
  const vids = pts.filter(pt => lines.some(l => new RegExp('^a=rtpmap:' + pt + ' (H264|VP8|VP9|AV1)/90000', 'i').test(l)));
  const extra = 'x-google-start-bitrate=2500;x-google-min-bitrate=600';
  for (const pt of vids) {
    const fi = lines.findIndex(l => l.startsWith('a=fmtp:' + pt + ' '));
    if (fi >= 0) { if (!/x-google-start-bitrate/.test(lines[fi])) lines[fi] += ';' + extra; }
    else { const ri = lines.findIndex(l => l.startsWith('a=rtpmap:' + pt + ' ')); lines.splice(ri + 1, 0, 'a=fmtp:' + pt + ' ' + extra); }
  }
  return lines.join('\r\n');
}
const screenSdp = sdp => fastStart(preferH264(opusMusic(sdp)));
// quando muda quantas pessoas assistem, reajusta todas as transmissões
const retuneScreens = () => { for (const c of V.calls.values()) if (c._key && c._key.endsWith('screen-out') && c._ok) tuneScreenSender(c); };
async function tuneScreenSender(call) {
  const pc = call.peerConnection; if (!pc) return;
  const pr = sharePreset(V.screenPreset);
  const viewers = [...V.calls.keys()].filter(k => k.endsWith('screen-out')).length || 1;
  for (const sender of pc.getSenders()) {
    if (!sender.track || sender.track.kind !== 'video') continue;
    try {
      const p = sender.getParameters(); if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      p.encodings[0].maxBitrate = Math.max(1500000, Math.round(pr.bitrate / Math.max(1, viewers * .75)));
      p.encodings[0].maxFramerate = pr.fps;
      p.encodings[0].scaleResolutionDownBy = viewers >= 4 && V.screenPreset !== 'text' && shareQ().r === 'auto' ? 1.5 : 1;
      p.degradationPreference = pr.keep;
      await sender.setParameters(p);
    } catch (e) { console.warn('ajuste da transmissão', e); }
  }
}
// a imagem parou de sair (o jogo minimizou ao vir pro Xodó'S, por exemplo) mas o som continua: avisa quem transmite
const stall = { frames: -1, since: 0, warned: null };
setInterval(async () => {
  const scr = V.screen; if (!scr) { stall.frames = -1; stall.warned = null; return; }
  const vt = scr.getVideoTracks()[0]; if (!vt) return;
  const isWin = scr._win != null ? !!scr._win : (vt.getSettings && vt.getSettings().displaySurface === 'window');
  if (!isWin) return;
  let total = 0, any = false;
  for (const c of V.calls.values()) {
    if (!c._key || !c._key.endsWith('screen-out') || !c._ok || !c.peerConnection) continue;
    try { (await c.peerConnection.getStats()).forEach(r => { if (r.type === 'outbound-rtp' && r.kind === 'video') { total += r.framesEncoded || 0; any = true; } }); } catch {}
  }
  if (!any || V.screen !== scr) { stall.frames = -1; return; }
  const now = Date.now();
  if (total !== stall.frames) { stall.frames = total; stall.since = now; return; }
  if (now - stall.since < 5000 || stall.warned === scr) return;
  stall.warned = scr;
  const name = scr._win && scr._win !== 'janela' ? '"' + scr._win + '"' : 'a janela que você está transmitindo';
  const browser = /chrome|edge|firefox|opera|brave|navegador|youtube|netflix|prime video|disney|max\b/i.test(scr._win || '');
  toast(browser
    ? 'A imagem parou pra quem está assistindo: o navegador para de desenhar o vídeo quando fica todo coberto pelo Xodó\'S (o som continua). Deixe um pedacinho do navegador aparecendo (Xodó\'S sem maximizar, um ao lado do outro) ou transmita a Tela inteira.'
    : 'A imagem parou pra quem está assistindo: ' + name + ' parece ter minimizado ou parado de desenhar (o som continua). Nos jogos, use o modo "Janela sem bordas" (Borderless) em vez de "Tela cheia", ou transmita a Tela inteira.', 14000);
  window.__xodosReport && window.__xodosReport('diag stall win focus=' + document.hasFocus());
}, 2000);
function stopScreen() {
  if (!V.screen) return;
  V.screen.getTracks().forEach(t => t.stop()); V.screen = null; stopDesktopAudio(); dropSelfPreview(); refreshIncoming();
  for (const key of [...V.calls.keys()]) if (key.endsWith('screen-out')) closeVCall(key);
  track(); renderVoicePanel(); refreshRoomView();
}

/* quem está falando (bolinha verde) */
const meters = {};
function watch(stream, key) {
  const a = ac(); if (!a) return;
  try { const an = a.createAnalyser(); an.fftSize = 512; a.createMediaStreamSource(stream).connect(an); meters[key] = { an, buf: new Uint8Array(512), last: 0 }; ensureTick(); } catch {}
}
function tick() {
  const now = performance.now();
  for (const k in meters) {
    const m = meters[k]; m.an.getByteTimeDomainData(m.buf);
    let s = 0; for (const v of m.buf) { const x = (v - 128) / 128; s += x * x; }
    if (Math.sqrt(s / m.buf.length) > .035) m.last = now;
    let sp = now - m.last < 300;
    if (k === st.uid && micMuted()) sp = false;
    const p = st.presence[k]; if (k !== st.uid && p && p.muted) sp = false;
    if (sp !== !!V.speaking[k]) {
      V.speaking[k] = sp;
      document.querySelectorAll(`[data-speak="${k}"]`).forEach(e => e.classList.toggle('speaking', sp));
      document.querySelectorAll(`[data-speak-tile="${k}"]`).forEach(e => e.classList.toggle('speaking', sp));
    }
  }
}
let tickTimer = null;
function ensureTick() { if (Object.keys(meters).length) { if (!tickTimer) tickTimer = setInterval(tick, 80); } else if (tickTimer) { clearInterval(tickTimer); tickTimer = null; } }
setInterval(ensureTick, 1000);

/* ---------------- início ---------------- */
async function startApp() {
  renderShell();
  await Promise.all([loadProfiles(), loadServers(), loadChannels(), loadThreads(), loadSettings(), loadRoles(), loadFriends().catch(() => {})]);
  if (isAdmin()) { const { data } = await sb.rpc('admin_unlocked'); st.adminUnlocked = !!data; }
  subscribeDb(); joinLobby(); restoreLook();
  renderAll();
  const firstTime = !st.me.welcomed;
  if (firstTime) { setView({ kind: 'kaka', id: 'kaka' }); chime([523, 659, 784]); }
  else if (!restoreAfterReload()) setView(firstChannel() || { kind: 'channel', id: '' });
  if (!firstTime) setTimeout(loadKakaNotes, 1200);
  if (firstTime) markNewsSeen(); else setTimeout(newsNudge, 5000); // quem acabou de chegar não precisa do aviso de novidades
  if (params.get('admin') === '1') { history.replaceState(null, '', location.pathname); openAdmin(); }
  else if (params.has('convite') || params.has('code')) history.replaceState(null, '', location.pathname);
  document.addEventListener('click', () => { for (const a of V.audios.values()) if (a.paused) a.play().catch(() => {}); });
  setupSwipe();
  if (innerWidth <= 760 && !firstTime && !params.has('admin')) $('#app').classList.add('show-nav');
}
window.addEventListener('beforeunload', () => { if (V.peer) try { V.peer.destroy(); } catch {} });
// Ctrl+R recarrega o app (igual ao Discord) e volta para onde a pessoa estava, inclusive na sala de voz
function quickReload() {
  try { sessionStorage.setItem('xodos-reload', JSON.stringify({ t: Date.now(), view: st.view || null, room: V.room || null })); } catch {}
  toast('Recarregando…'); setTimeout(() => location.reload(), 120);
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyR' && !e.repeat && st.uid) { e.preventDefault(); quickReload(); } }, true);
function restoreAfterReload() {
  let r = null; try { r = JSON.parse(sessionStorage.getItem('xodos-reload') || 'null'); sessionStorage.removeItem('xodos-reload'); } catch {}
  if (!r || Date.now() - r.t > 60000) return false;
  const has = id => st.channels.some(c => c.id === id);
  const ok = v => v && (((v.kind === 'channel' || v.kind === 'room') && has(v.id)) || v.kind === 'dm' || v.kind === 'kaka');
  if (ok(r.view)) setView(r.view);
  if (r.room && has(r.room)) setTimeout(() => joinRoom(r.room), 400);
  return ok(r.view);
}
boot().catch(fatal);

/* ---------------- atualização automática ----------------
   O app instalado costuma ficar aberto por dias e continuaria com a versão velha.
   De tempos em tempos ele confere se saiu versão nova: fora de call, atualiza sozinho; em call, pergunta. */
const MY_VER = (() => { try { return new URL(document.currentScript.src).searchParams.get('v'); } catch { return null; } })();
let updAsked = false;
async function checkUpdate() {
  if (!MY_VER || updAsked || !navigator.onLine) return;
  try {
    const html = await (await fetch('./?u=' + Date.now(), { cache: 'no-store' })).text();
    const m = html.match(/app\.js\?v=([0-9a-f]+)/); if (!m || m[1] === MY_VER) return;
    const busy = V.room || V.screen || [...document.querySelectorAll('textarea, input[type="text"]')].some(x => x.value && x.value.trim());
    if (!busy) return location.reload();
    updAsked = true;
    const bar = el('div', { class: 'update-bar', role: 'status' }, el('span', { text: 'Saiu uma versão nova do Xodó\'S' }),
      el('button', { class: 'btn primary', text: 'Atualizar', onclick: () => { if (V.room) leaveRoom(true); location.reload(); } }),
      el('button', { class: 'icon-btn', 'aria-label': 'Depois', onclick: () => bar.remove() }, icon('i-x')));
    document.body.append(bar);
  } catch {}
}
setInterval(checkUpdate, 5 * 60 * 1000);
setTimeout(checkUpdate, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkUpdate, 2000); });

/* app de Windows: a "casca" do app se atualiza sozinha; quando a nova estiver baixada, oferece reiniciar */
if (DESKTOP() && typeof window.xodosDesktop.onYtLogin === 'function') window.xodosDesktop.onYtLogin(() => { toast('Pronto, conta do YouTube conectada!'); if (V.wt && V.wtp) { const s = V.wt; V.wtp.vid = ''; wtApply({ ...s, t: wtNow(s), at: performance.now() }); } });
if (DESKTOP() && typeof window.xodosDesktop.onNotifyClick === 'function') window.xodosDesktop.onNotifyClick(v => { if (v && (v.kind === 'dm' || v.kind === 'channel') && v.id) { try { setView({ kind: v.kind, id: v.id }); } catch {} } });
if (DESKTOP() && typeof window.xodosDesktop.onUpdateError === 'function') window.xodosDesktop.onUpdateError(m => { window.__xodosReport && window.__xodosReport('diag update: ' + m); });
if (DESKTOP() && typeof window.xodosDesktop.onUpdateReady === 'function') {
  let shown = false;
  window.xodosDesktop.onUpdateReady(() => {
    if (shown) return; shown = true;
    const bar = el('div', { class: 'update-bar', role: 'status' }, el('span', { text: 'Atualização do app pronta' }),
      el('button', { class: 'btn primary', text: 'Reiniciar', onclick: () => { if (V.room) leaveRoom(true); window.xodosDesktop.installUpdate(); } }),
      el('button', { class: 'icon-btn', 'aria-label': 'Depois (instala ao fechar o app)', title: 'Depois: instala sozinha quando você fechar o app', onclick: () => bar.remove() }, icon('i-x')));
    document.body.append(bar);
  });
}
