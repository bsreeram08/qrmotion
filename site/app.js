import { encode, toSVG, verify, EFFECTS, EFFECT_NAMES } from './qrmotion.js';

// Link format: ?uri=<text>&style=<base64url JSON of the options>. The editor keeps the same pair in
// the #hash instead, which never reaches the server.
const b64 = {
  enc: (o) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => JSON.parse(new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))),
};

// Whitelist the style object: it comes from a URL anyone can craft.
const pick = (v, ok) => (ok.includes(v) ? v : undefined);
const num = (v, lo, hi) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : undefined);
function clean(s = {}) {
  const o = {
    effect: pick(s.effect, EFFECT_NAMES), ink: s.ink, paper: s.paper, inkTo: s.inkTo, eyeColor: s.eyeColor,
    gradient: pick(s.gradient, ['linear', 'radial']), angle: num(s.angle, -360, 360),
    eyeShape: pick(s.eyeShape, ['rounded', 'square']), ecc: pick(s.ecc, ['L', 'M', 'Q', 'H']),
    duration: num(s.duration, 0.4, 20),
  };
  for (const k in o) if (o[k] === undefined || o[k] === null || o[k] === '') delete o[k];
  return o;
}

function readLink(search) {
  const p = new URLSearchParams(search);
  let style = {};
  try { if (p.get('style')) style = b64.dec(p.get('style')); } catch { /* bad style: fall back to defaults */ }
  return { uri: p.get('uri'), style: clean(style) };
}
const linkFor = (uri, style) => '?' + new URLSearchParams({ uri, style: b64.enc(style) });

function build(uri, style) {
  const { ecc = 'Q', ...opts } = style;
  const qr = encode(uri, ecc);
  return { qr, svg: toSVG(qr, opts), check: verify(qr, opts) };
}

const $ = (id) => document.getElementById(id);
const fromQuery = readLink(location.search);

if (fromQuery.uri) {
  // View mode: just the code, full screen.
  document.body.className = 'view';
  const edit = `/#${linkFor(fromQuery.uri, fromQuery.style).slice(1)}`;
  try {
    const { svg, check } = build(fromQuery.uri, fromQuery.style);
    $('view').innerHTML = svg;
    $('view').style.background = fromQuery.style.paper ?? '#f5f2ea';
    if (!check.ok) $('viewNote').textContent = 'Warning: this style may not scan on every frame.';
  } catch (e) {
    $('viewNote').textContent = e.message;
  }
  $('viewEdit').href = edit;
} else {
  editor();
}

function editor() {
  const form = $('f');
  // Each effect is shown as a small live specimen.
  const sample = encode('qrmotion', 'L');
  $('effects').innerHTML = EFFECT_NAMES.map((n, i) =>
    `<label><input type="radio" name="effect" value="${n}"${i ? '' : ' checked'}><span class="tile">${toSVG(sample, { effect: n, quiet: 1 })}</span><span class="name">${n}</span></label>`).join('');

  // Restore from #uri=..&style=..
  const saved = readLink(location.hash.slice(1));
  if (saved.uri) {
    const s = saved.style, el = form.elements;
    el.text.value = saved.uri;
    for (const k of ['effect', 'ink', 'paper', 'gradient', 'angle', 'eyeShape', 'ecc', 'duration']) if (k in s) el[k].value = s[k];
    if (s.inkTo) { el.gradOn.checked = true; el.inkTo.value = s.inkTo; }
    if (s.eyeColor) { el.eyeOn.checked = true; el.eyeColor.value = s.eyeColor; }
  }

  let svg = '', link = '', timer;
  function render() {
    const gradOn = $('gradOn').checked, eyeOn = $('eyeOn').checked;
    $('inkTo').disabled = $('gradient').disabled = $('angle').disabled = !gradOn;
    $('eyeColor').disabled = !eyeOn;
    const d = new FormData(form);
    $('durOut').value = d.get('duration');
    $('effDesc').textContent = EFFECTS[d.get('effect')].description;
    for (const o of form.querySelectorAll('.swatch output')) o.value = o.previousElementSibling.value;
    const uri = d.get('text');
    const style = clean({
      effect: d.get('effect'), ink: d.get('ink'), paper: d.get('paper'), duration: d.get('duration'),
      eyeShape: d.get('eyeShape'), ecc: d.get('ecc'),
      ...(gradOn && { inkTo: d.get('inkTo'), gradient: d.get('gradient'), angle: d.get('angle') }),
      ...(eyeOn && { eyeColor: d.get('eyeColor') }),
    });
    const st = $('status');
    try {
      if (!uri) throw new Error('Type something to encode.');
      const { qr, svg: out, check } = build(uri, style);
      svg = out;
      $('code').innerHTML = svg;
      $('code').style.background = style.paper;
      st.className = 'status ' + (check.ok ? 'ok' : 'bad');
      st.textContent = check.ok ? `Reads on ${check.frames}/${check.frames} frames`
        : `${check.worst} modules unreadable at ${check.worstAt.toFixed(2)}s`;
      $('dims').textContent = `${qr.size}×${qr.size} · ${(new Blob([svg]).size / 1024).toFixed(0)} KB`;
    } catch (e) {
      svg = '';
      st.className = 'status bad';
      st.textContent = e.message;
      $('dims').textContent = '';
    }
    $('dl').disabled = $('copy').disabled = $('share').disabled = !svg;
    link = uri ? linkFor(uri, style) : '';
    history.replaceState(null, '', '#' + link.slice(1));
  }
  form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 120); });
  form.addEventListener('submit', (e) => e.preventDefault());
  render();

  const flash = (btn, msg) => { const t = btn.textContent; btn.textContent = msg; setTimeout(() => btn.textContent = t, 1200); };
  $('dl').onclick = () => {
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), download: 'qrmotion.svg' });
    a.click(); URL.revokeObjectURL(a.href);
  };
  $('copy').onclick = async () => { await navigator.clipboard.writeText(svg); flash($('copy'), 'Copied'); };
  $('share').onclick = async () => { await navigator.clipboard.writeText(location.origin + '/' + link); flash($('share'), 'Link copied'); };
}
