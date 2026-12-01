// Embed endpoint: GET /qr.svg?uri=<text>&style=<base64url JSON> returns the animated SVG, so other
// sites can use <img src="https://qr.sreerams.in/qr.svg?…">. Everything else is the static site.
import { build, readLink } from '../site/core.js';

const HEADERS = {
  'content-type': 'image/svg+xml; charset=utf-8',
  'cache-control': 'public, max-age=86400',
  'access-control-allow-origin': '*',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== '/qr.svg') return env.ASSETS.fetch(req);
    const { uri, style } = readLink(url.search);
    const TEXT = { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' };
    if (!uri) return new Response('missing ?uri=', { status: 400, headers: TEXT });
    try {
      // ponytail: no verify() here (~45ms CPU per request); the editor only hands out embed links
      // for designs that passed it. Verify here too if hand-made links become a problem.
      return new Response(build(uri, style, false).svg, { headers: HEADERS });
    } catch (e) {
      return new Response(String(e.message), { status: 400, headers: TEXT });
    }
  },
};
