// What goes inside the QR for each content type. These are the de-facto formats phone cameras
// understand (iOS Camera, Google Lens): WIFI:, vCard 3.0, mailto:, tel:, SMSTO:.

// Wi-Fi (ZXing convention): \ ; , : " are backslash-escaped.
const wifiEsc = (s) => s.replace(/([\\;,:"])/g, '\\$1');
// vCard text values: \ , ; are backslash-escaped, newlines become \n.
const vEsc = (s) => s.replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

export const FORMATS = {
  text: {
    label: 'Link / text',
    build: (f) => f.text,
  },
  wifi: {
    label: 'Wi-Fi',
    build: (f) => {
      const open = f.security === 'nopass';
      // A WPA/WEP code with an empty password can't join anything; treat it as unfinished.
      if (!f.ssid || (!open && !f.password)) return '';
      return `WIFI:T:${open ? 'nopass' : f.security};S:${wifiEsc(f.ssid)};`
        + (open ? '' : `P:${wifiEsc(f.password)};`) + (f.hidden ? 'H:true;' : '') + ';';
    },
  },
  contact: {
    label: 'Contact',
    build: (f) => {
      if (!f.first && !f.last && !f.org) return '';
      const line = (k, v) => (v ? `${k}:${vEsc(v)}\n` : '');
      return 'BEGIN:VCARD\nVERSION:3.0\n'
        + `N:${vEsc(f.last)};${vEsc(f.first)};;;\n`
        + line('FN', [f.first, f.last].filter(Boolean).join(' ') || f.org)
        + line('ORG', f.org) + line('TITLE', f.title) + line('TEL', f.phone)
        + line('EMAIL', f.email) + line('URL', f.url)
        + 'END:VCARD';
    },
  },
  email: {
    label: 'Email',
    build: (f) => {
      const to = (f.to ?? '').trim();
      if (!to) return '';
      const q = new URLSearchParams();
      if (f.subject) q.set('subject', f.subject);
      if (f.body) q.set('body', f.body);
      // URLSearchParams writes spaces as "+", which mail apps show literally; mailto wants %20.
      const qs = q.toString().replace(/\+/g, '%20');
      return `mailto:${to}${qs ? '?' + qs : ''}`;
    },
  },
  // Check the number after stripping, so "call me" doesn't become a bare "tel:".
  phone: {
    label: 'Phone',
    build: (f) => {
      const n = (f.number ?? '').replace(/[^\d+*#]/g, '');
      return /\d/.test(n) ? `tel:${n}` : '';
    },
  },
  sms: {
    label: 'SMS',
    build: (f) => {
      const n = (f.number ?? '').replace(/[^\d+]/g, '');
      return /\d/.test(n) ? `SMSTO:${n}:${f.message ?? ''}` : '';
    },
  },
};

// Formats that usually carry personal data. Their share links keep everything after "#",
// which browsers never send to the server.
export const PRIVATE = new Set(['wifi', 'contact', 'email', 'phone', 'sms']);
