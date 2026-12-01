// The qr.sreerams.in page: content formats, link cleaning, custom motion. Needs `bun run site` first.
import { test, expect } from 'bun:test';
import jsQR from 'jsqr';
import { FORMATS } from '../site/formats.js';
import { clean, build, options, readLink, linkQuery } from '../site/core.js';
import { rasterize } from '../src/index.ts';

test('wifi escapes special characters and drops the password for open networks', () => {
  expect(FORMATS.wifi.build({ ssid: 'Café;1', password: 'p:a"s\\s', security: 'WPA', hidden: true }))
    .toBe('WIFI:T:WPA;S:Café\\;1;P:p\\:a\\"s\\\\s;H:true;;');
  expect(FORMATS.wifi.build({ ssid: 'Guest', password: 'x', security: 'nopass', hidden: false })).toBe('WIFI:T:nopass;S:Guest;;');
  expect(FORMATS.wifi.build({ ssid: '' })).toBe('');
});

test('contact, email, phone and sms payloads', () => {
  const v = FORMATS.contact.build({ first: 'Ada', last: 'Lovelace', org: 'Engines, Ltd', title: '', phone: '+44 1', email: 'a@b.c', url: '' });
  expect(v).toBe('BEGIN:VCARD\nVERSION:3.0\nN:Lovelace;Ada;;;\nFN:Ada Lovelace\nORG:Engines\\, Ltd\nTEL:+44 1\nEMAIL:a@b.c\nEND:VCARD');
  expect(FORMATS.email.build({ to: 'a@b.c', subject: 'Hi there', body: '' })).toBe('mailto:a@b.c?subject=Hi%20there');
  expect(FORMATS.phone.build({ number: '+91 98765-43210' })).toBe('tel:+919876543210');
  expect(FORMATS.sms.build({ number: '+1 (555) 010', message: 'on my way' })).toBe('SMSTO:+1555010:on my way');
});

test('clean() whitelists styles from untrusted links', () => {
  expect(clean({ effect: '<script>', ink: '"><x', duration: '1;}', gradient: 'x', angle: 1e9 })).toEqual({ angle: 360 });
  expect(readLink('?uri=hi&style=%%%')).toEqual({ uri: 'hi', style: {} });
  const style = clean({ effect: 'custom', motion: { wave: 'rows', dx: 0.1 }, shape: { size: 0.8, radius: 0.5 } });
  expect(readLink('?' + linkQuery('hi', style))).toEqual({ uri: 'hi', style });
});

test('a gentle custom design scans and decodes; an extreme one is caught', () => {
  const gentle = clean({ effect: 'custom', motion: { wave: 'center', spread: 0.05, dx: 0.12, pulse: 0.15, tilt: 10 } });
  const text = FORMATS.wifi.build({ ssid: 'Home', password: 'secret', security: 'WPA' });
  const { qr, check } = build(text, gentle);
  expect(check.ok).toBe(true);
  const { opts } = options(gentle);
  for (const t of [0, 0.6, 1.2, 1.8]) {
    const img = rasterize(qr, opts, t, 6);
    expect(jsQR(img.data, img.width, img.height)?.data).toBe(text);
  }
  expect(build('hello', clean({ effect: 'custom', motion: { dx: 0.5, tilt: 90 } })).check.ok).toBe(false);
});
