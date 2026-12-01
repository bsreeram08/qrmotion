import { encode, toSVG, EFFECTS, EFFECT_NAMES } from './qrmotion.js';
import { b64, clean, build, readLink, linkQuery } from './core.js';
import { FORMATS, PRIVATE } from './formats.js';

// Links: ?uri=<text>&style=<base64url JSON>. Personal content (Wi-Fi, contacts…) uses
// #view&uri=…&style=… instead, because nothing after "#" is ever sent to the server.
// The editor keeps its own state in #s=…, minus the Wi-Fi password.

const $ = (id) => document.getElementById(id);
const fromQuery = location.search ? readLink(location.search) : {};
const fromHash = location.hash.startsWith('#view&') ? readLink(location.hash.slice(6)) : {};
const shared = fromQuery.uri ? fromQuery : fromHash.uri ? fromHash : null;

if (shared) showOnly(shared);
else editor();

// "#view&…" and "#s=…" are both read once at load, and a link that only changes the fragment
// (Edit on a private view, or pasting a view link into an open editor) doesn't reload the page.
// The editor's own replaceState() calls don't fire hashchange.
addEventListener('hashchange', () => location.reload());

function showOnly({ uri, style }) {
  document.body.className = 'view';
  try {
    const { svg, check } = build(uri, style);
    $('view').innerHTML = svg;
    $('view').style.background = style.paper ?? '#f5f2ea';
    if (!check.ok) $('viewNote').textContent = 'This design may not scan on every frame.';
  } catch (e) {
    $('viewNote').textContent = e.message;
  }
  $('viewEdit').href = '/#s=' + b64.enc({ kind: 'text', fields: { 'text.text': uri }, style });
}

function editor() {
  const form = $('f'), el = form.elements;

  $('kinds').innerHTML = Object.entries(FORMATS).map(([k, f], i) =>
    `<label><input type="radio" name="kind" value="${k}"${i ? '' : ' checked'}>${f.label}</label>`).join('');

  // Effects as small live specimens, plus Custom.
  const sample = encode('qrmotion', 'L');
  const customDemo = build('qrmotion', clean({ effect: 'custom', motion: { wave: 'center', spread: 0.05, dx: 0.12, pulse: 0.15, tilt: 10 } }), false);
  const tile = (n, svg, checked) =>
    `<label><input type="radio" name="effect" value="${n}"${checked ? ' checked' : ''}><span class="tile">${svg}</span>${n}</label>`;
  $('effects').innerHTML = EFFECT_NAMES.map((n, i) => tile(n, toSVG(sample, { effect: n, quiet: 1 }), !i)).join('')
    + tile('custom', customDemo.svg.replace(/viewBox="0 0 (\d+) \1"/, (_, n) => `viewBox="3 3 ${n - 6} ${n - 6}"`), false);

  // Tabs: one tab stop for the whole list, arrow keys / Home / End move between tabs.
  const tabs = [...form.querySelectorAll('[role=tab]')];
  const selectTab = (t) => {
    for (const u of tabs) {
      u.setAttribute('aria-selected', String(u === t));
      u.tabIndex = u === t ? 0 : -1;
      $(u.getAttribute('aria-controls')).hidden = u !== t;
    }
  };
  for (const t of tabs) t.onclick = () => selectTab(t);
  form.querySelector('[role=tablist]').onkeydown = (e) => {
    const i = tabs.indexOf(document.activeElement);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault();
    const t = tabs[(j + tabs.length) % tabs.length];
    selectTab(t);
    t.focus();
  };

  // Restore the editor state.
  try {
    const s = location.hash.startsWith('#s=') ? b64.dec(location.hash.slice(3)) : null;
    if (s) {
      if (FORMATS[s.kind]) el.kind.value = s.kind;
      for (const [k, v] of Object.entries(s.fields ?? {})) if (el[k] && typeof v === 'string') el[k].value = v;
      for (const [k, v] of Object.entries(s.checks ?? {})) if (el[k]) el[k].checked = !!v;
      fillStyle(clean(s.style));
    }
  } catch { /* ignore a broken hash */ }

  function fillStyle(st) {
    const set = (name, v) => { if (v !== undefined && el[name]) el[name].value = String(v); };
    for (const k of ['effect', 'ink', 'paper', 'gradient', 'angle', 'eyeShape', 'ecc', 'duration']) set(k, st[k]);
    if (st.inkTo) { el.gradOn.checked = true; set('inkTo', st.inkTo); }
    if (st.eyeColor) { el.eyeOn.checked = true; set('eyeColor', st.eyeColor); }
    if (st.motion) {
      for (const k of ['wave', 'spread', 'dx', 'dy', 'tilt', 'pulse']) set('x.' + k, st.motion[k]);
      el['x.spin'].checked = st.motion.spin; el['x.hue'].checked = st.motion.hue;
    }
    if (st.shape) { el.shapeOn.checked = true; set('s.size', st.shape.size); set('s.radius', st.shape.radius); }
  }

  const val = (name) => el[name].value;
  const on = (name) => el[name].checked;

  function readStyle() {
    const effect = val('effect');
    return clean({
      effect, ink: val('ink'), paper: val('paper'), duration: val('duration'), eyeShape: val('eyeShape'), ecc: val('ecc'),
      ...(on('gradOn') && { inkTo: val('inkTo'), gradient: val('gradient'), angle: val('angle') }),
      ...(on('eyeOn') && { eyeColor: val('eyeColor') }),
      ...(effect === 'custom' && { motion: {
        wave: val('x.wave'), spread: val('x.spread'), dx: val('x.dx'), dy: val('x.dy'), tilt: val('x.tilt'),
        pulse: val('x.pulse'), spin: on('x.spin'), hue: on('x.hue') } }),
      ...(on('shapeOn') && { shape: { size: val('s.size'), radius: val('s.radius') } }),
    });
  }

  function readContent(kind) {
    const fields = {};
    for (const c of form.querySelectorAll(`[name^="${kind}."]`)) {
      fields[c.name.slice(kind.length + 1)] = c.type === 'checkbox' ? c.checked : c.value;
    }
    return FORMATS[kind].build(fields);
  }

  function saveState(kind, style) {
    const fields = {}, checks = {};
    for (const c of form.querySelectorAll(`[name^="${kind}."]`)) {
      if (c.name === 'wifi.password') continue; // never in the address bar or history
      if (c.type === 'checkbox') checks[c.name] = c.checked; else fields[c.name] = c.value;
    }
    history.replaceState(null, '', '#s=' + b64.enc({ kind, fields, checks, style }));
  }

  let svg = '', current = null, timer;
  function render() {
    const kind = val('kind'), style = readStyle(), effect = style.effect;
    for (const fs of form.querySelectorAll('fieldset[data-kind]')) fs.hidden = fs.dataset.kind !== kind;
    $('designer').hidden = effect !== 'custom';
    $('effDesc').textContent = effect === 'custom' ? 'Design your own motion below.' : EFFECTS[effect].description;
    $('inkTo').disabled = !on('gradOn');
    $('eyeColor').disabled = !on('eyeOn');
    $('gradRow').hidden = !on('gradOn');
    $('angleRow').hidden = !on('gradOn') || val('gradient') !== 'linear';
    $('gradNote').hidden = !(on('gradOn') && (effect === 'spectrum' || effect === 'flip' || style.motion?.hue));
    $('x-size').disabled = $('x-radius').disabled = !on('shapeOn');
    // Controls the custom motion ignores: Spin replaces Tilt; Random and All together have no wave.
    $('x-tilt').disabled = on('x.spin');
    $('x-spread').disabled = val('x.wave') === 'random' || val('x.wave') === 'sync';
    for (const o of form.querySelectorAll('.slider output')) o.value = o.previousElementSibling.value;
    for (const o of form.querySelectorAll('.swatch output')) o.value = o.previousElementSibling.value;
    $('durOut').value = val('duration') + 's';
    $('angle').nextElementSibling.value = val('angle') + '°';
    $('x-tilt').nextElementSibling.value = val('x.tilt') + '°';

    const uri = readContent(kind), st = $('status');
    let ok = false;
    try {
      if (!uri) throw new Error(kind === 'text' ? 'Type a link or some text.' : 'Fill in the fields to make a code.');
      const r = build(uri, style);
      svg = r.svg;
      ok = r.check.ok;
      $('code').innerHTML = svg;
      st.className = ok ? 'ok' : 'bad';
      st.textContent = ok ? `Scans on all ${r.check.frames} frames`
        : `Won't scan: ${r.check.worst} boxes unreadable at ${r.check.worstAt.toFixed(1)}s`;
      $('dims').textContent = `${r.qr.size} × ${r.qr.size} · ${Math.ceil(svg.length / 1024)} KB`;
    } catch (e) {
      svg = '';
      $('code').innerHTML = '';
      st.className = 'bad';
      st.textContent = e.message === 'Data too long'
        ? 'Too much content for one code. Shorten it or lower Error correction (Shape tab).' : e.message;
      $('dims').textContent = '';
    }
    $('code').style.background = style.paper;
    current = ok ? { kind, uri, style } : null;
    $('dl').disabled = !ok;
    $('share').disabled = $('embed').disabled = !ok || kind === 'wifi';
    $('share').title = $('embed').title = kind === 'wifi' ? 'Wi-Fi codes are not shared as links, so the password stays private.' : '';
    saveState(kind, style);
  }
  form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 90); });
  form.addEventListener('submit', (e) => e.preventDefault());
  render();

  // Remember the real label once, so a second click during the flash doesn't make "Copied" stick.
  const flash = (btn, msg) => {
    btn.dataset.label ??= btn.textContent;
    btn.textContent = msg;
    clearTimeout(btn.flashTimer);
    btn.flashTimer = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1200);
  };
  $('dl').onclick = () => {
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), download: 'qrmotion.svg' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  // Copy with the async clipboard API, then the legacy execCommand path, and if both are blocked
  // (some browsers refuse silently) show the text in a dialog so it can be copied by hand.
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
    const t = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
    t.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* blocked */ }
    t.remove();
    return ok;
  }
  function showText(title, note, text) {
    $('dlgTitle').textContent = title;
    $('dlgNote').textContent = note;
    $('embedCode').value = text;
    if (!$('embedDlg').open) $('embedDlg').showModal();
    $('embedCode').select();
  }
  // Phones get the system share sheet, which also has Copy.
  const touch = !!navigator.share && matchMedia('(pointer: coarse)').matches;
  if (touch) $('share').textContent = 'Share';

  $('share').onclick = async () => {
    const { kind, uri, style } = current;
    const link = location.origin + (PRIVATE.has(kind) ? '/#view&' : '/?') + linkQuery(uri, style);
    if (touch) {
      try { await navigator.share({ url: link }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    if (await copy(link)) flash($('share'), 'Copied');
    else showText('Copy this link', 'Your browser blocked copying. Select the link and copy it.', link);
  };
  $('embed').onclick = () => {
    const { uri, style } = current;
    showText('Embed this code', 'Paste this into any web page. The image is drawn by qr.sreerams.in and keeps animating.',
      `<img src="${location.origin}/qr.svg?${linkQuery(uri, style).replace(/&/g, '&amp;')}" width="240" height="240" alt="QR code">`);
  };
  $('embedCopy').onclick = async () => {
    if (await copy($('embedCode').value)) flash($('embedCopy'), 'Copied');
    else { $('embedCode').select(); flash($('embedCopy'), 'Copy blocked, select and copy'); }
  };
  $('embedClose').onclick = () => $('embedDlg').close();
}
