// Shared by the page (app.js) and the embed endpoint (worker/index.js): link format, style cleaning,
// and the custom-motion builder.
import { encode, toSVG, verify, EFFECTS, EFFECT_NAMES } from './qrmotion.js';

export const b64 = {
  enc: (o) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => JSON.parse(new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))),
};

const TAU = Math.PI * 2;
export const WAVES = ['diagonal', 'rows', 'columns', 'center', 'random', 'sync'];
const PHASE = {
  diagonal: (k) => (r, c) => -(r + c) * k,
  rows: (k) => (r) => r * k,
  columns: (k) => (_r, c) => c * k,
  center: (k) => (_r, _c, d) => -d * k * 1.5,
  random: () => (_r, _c, _d, rand) => rand,
  sync: () => () => 0,
};

/** Turn the motion designer's settings into a library Effect. verify() decides if it still scans. */
function motion(m) {
  return {
    name: 'custom', description: 'Your own motion.', size: 0.9, radius: 0.2,
    phase: PHASE[m.wave](m.spread),
    pose: (u) => {
      const s = Math.sin(TAU * u), p = 1 - m.pulse * (0.5 + 0.5 * s);
      return {
        dx: m.dx * s, dy: m.dy * Math.cos(TAU * u), sx: p, sy: p,
        rot: m.spin ? 360 * u : m.tilt * s, hue: m.hue ? 360 * u : 0,
      };
    },
  };
}

// Whitelist everything: styles arrive in URLs anyone can craft.
const pick = (v, ok, d) => (ok.includes(v) ? v : d);
const num = (v, lo, hi, d) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);

export function clean(s = {}) {
  const o = {
    effect: pick(s.effect, [...EFFECT_NAMES, 'custom']), ink: hex(s.ink), paper: hex(s.paper),
    inkTo: hex(s.inkTo), eyeColor: hex(s.eyeColor),
    gradient: pick(s.gradient, ['linear', 'radial']), angle: num(s.angle, 0, 360),
    eyeShape: pick(s.eyeShape, ['rounded', 'square']), ecc: pick(s.ecc, ['L', 'M', 'Q', 'H']),
    duration: num(s.duration, 0.4, 20),
  };
  if (o.effect === 'custom') {
    const m = s.motion ?? {};
    o.motion = {
      wave: pick(m.wave, WAVES, 'diagonal'), spread: num(m.spread, 0, 0.2, 0.05),
      dx: num(m.dx, 0, 0.5, 0), dy: num(m.dy, 0, 0.5, 0), tilt: num(m.tilt, 0, 90, 0),
      pulse: num(m.pulse, 0, 0.6, 0), spin: !!m.spin, hue: !!m.hue,
    };
  }
  if (s.shape) o.shape = { size: num(s.shape.size, 0.5, 1, 0.9), radius: num(s.shape.radius, 0, 0.5, 0.2) };
  for (const k in o) if (o[k] === undefined) delete o[k];
  return o;
}

/** Library render options for a cleaned style. */
export function options(style) {
  const { ecc = 'Q', motion: m, shape, ...opts } = style;
  let effect = opts.effect === 'custom' ? motion(m) : EFFECTS[opts.effect ?? 'slide'];
  if (shape) effect = { ...effect, ...shape };
  // Keyframe class names hash the effect name, so give every design its own.
  if (m || shape) effect = { ...effect, name: `${effect.name}-${b64.enc([m, shape])}` };
  return { ecc, opts: { ...opts, effect } };
}

export function build(uri, style, check = true) {
  const { ecc, opts } = options(style);
  const qr = encode(uri, ecc);
  return { qr, svg: toSVG(qr, opts), check: check ? verify(qr, opts) : null };
}

export function readLink(search) {
  const p = new URLSearchParams(search);
  let style = {};
  try { if (p.get('style')) style = b64.dec(p.get('style')); } catch { /* bad style: defaults */ }
  return { uri: p.get('uri'), style: clean(style) };
}

export const linkQuery = (uri, style) => new URLSearchParams({ uri, style: b64.enc(style) }).toString();
