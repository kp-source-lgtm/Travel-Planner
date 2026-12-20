// Smoke test for the running containers (after `docker compose up`). It checks what breaks when
// an image or the nginx config is wrong, not the app's features (the e2e suite covers those).
//
//   node scripts/smoke-test.mjs                  read-only checks against http://localhost:8080
//   node scripts/smoke-test.mjs --with-signup    also creates a throwaway account (CI does this
//                                                on an empty volume; it would add an account to
//                                                your local data, so it is off by default)
//   SMOKE_URL=http://localhost:9090 node scripts/smoke-test.mjs
//
// Uses only Node built-ins, so it runs on any Node 20+ without npm install.
import { randomBytes } from 'node:crypto';
import http from 'node:http';

const base = new URL(process.env['SMOKE_URL'] ?? 'http://localhost:8080');
const withSignup = process.argv.includes('--with-signup');

/** node:http rather than fetch, because the guard checks need to send a forged Host header. */
function request(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(path, base), { method, headers, timeout: 10_000 }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('timeout', () => req.destroy(new Error('timed out after 10 s')));
    req.on('error', reject);
    req.end(body);
  });
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const json = { 'content-type': 'application/json', origin: base.origin };
const state = { cookie: '', username: '' };

const checks = [
  [
    'nginx answers its health check',
    async () => {
      const res = await request('/healthz');
      expect(res.status === 200 && res.body.trim() === 'ok', `got ${res.status}`);
    },
  ],
  [
    'app shell is served, never cached, with security headers',
    async () => {
      const res = await request('/');
      expect(res.status === 200, `got ${res.status}`);
      expect(res.body.includes('<app-root'), 'index.html has no <app-root>');
      expect(res.headers['cache-control'] === 'no-cache', 'index.html must be no-cache');
      expect(res.headers['x-content-type-options'] === 'nosniff', 'missing nosniff header');
      expect(res.headers['x-frame-options'] === 'DENY', 'missing X-Frame-Options');
      state.index = res.body;
    },
  ],
  [
    'client-side routes fall back to the app shell',
    async () => {
      const res = await request('/trips/new');
      expect(res.status === 200 && res.body.includes('<app-root'), `got ${res.status}`);
    },
  ],
  [
    'hashed bundles are cached for a year',
    async () => {
      const main = /src="(main-[A-Za-z0-9_-]{8}\.js)"/.exec(state.index ?? '')?.[1];
      expect(main, 'no hashed main bundle referenced by index.html');
      const res = await request('/' + main);
      expect(res.status === 200, `${main}: got ${res.status}`);
      expect(String(res.headers['cache-control']).includes('immutable'), 'not cached as immutable');
    },
  ],
  [
    'a missing bundle is a 404 that is not cached',
    async () => {
      const res = await request('/chunk-ZZZZZZZZ.js');
      expect(res.status === 404, `got ${res.status}`);
      expect(!String(res.headers['cache-control']).includes('immutable'), '404 marked immutable');
    },
  ],
  [
    'maps config is generated at start-up and never cached',
    async () => {
      const res = await request('/maps-config.local.json');
      expect(res.status === 200, `got ${res.status}`);
      expect(typeof JSON.parse(res.body).apiKey === 'string', 'no apiKey field');
      expect(res.headers['cache-control'] === 'no-store', 'maps config must be no-store');
    },
  ],
  [
    'API is reachable through nginx',
    async () => {
      const res = await request('/api/health');
      expect(res.status === 200 && JSON.parse(res.body).ok === true, `got ${res.status}`);
    },
  ],
  [
    "API's loopback guard still refuses a forged Host",
    async () => {
      const res = await request('/api/health', { headers: { host: 'evil.example' } });
      expect(res.status === 403, `got ${res.status}, expected 403`);
    },
  ],
  [
    "API's loopback guard still refuses a foreign Origin",
    async () => {
      const res = await request('/api/auth/logout', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      });
      expect(res.status === 403, `got ${res.status}, expected 403`);
    },
  ],
];

if (withSignup)
  checks.push(
    [
      'sign-up through nginx returns a session cookie',
      async () => {
        state.username = 'smoke-' + randomBytes(4).toString('hex');
        const res = await request('/api/auth/register', {
          method: 'POST',
          headers: json,
          body: JSON.stringify({
            username: state.username,
            password: randomBytes(12).toString('hex'),
          }),
        });
        expect(res.status === 201, `got ${res.status}: ${res.body}`);
        const cookie = [res.headers['set-cookie'] ?? []]
          .flat()
          .find((c) => c.startsWith('tp_session='));
        expect(cookie, 'no tp_session cookie');
        state.cookie = cookie.split(';')[0];
      },
    ],
    [
      'the session works on the next request (database writes and reads)',
      async () => {
        const res = await request('/api/auth/me', { headers: { cookie: state.cookie } });
        expect(res.status === 200, `got ${res.status}`);
        expect(JSON.parse(res.body).user?.username === state.username, 'wrong user returned');
      },
    ],
  );

let failed = 0;
console.log(`Smoke test against ${base.origin}`);
for (const [name, run] of checks) {
  try {
    await run();
    console.log(`  ok    ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL  ${name}: ${error instanceof Error ? error.message : error}`);
  }
}
console.log(
  failed ? `${failed} of ${checks.length} checks failed.` : `All ${checks.length} checks passed.`,
);
process.exit(failed ? 1 : 0);
