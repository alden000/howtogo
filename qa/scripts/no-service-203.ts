/**
 * QA 2.0.3: boundary checks for the night "no service" decision, on the shipped code (no network, no live OneMap).
 *   node qa/scripts/run-ts.mjs qa/scripts/no-service-203.ts
 * Covers: the pure decision (src/shared/src/noService.ts) and the Worker mapping noServiceOr (src/worker/src/api.ts)
 * with stubbed upstream failures (OneMap 400/404/500/503 status, timeout/network) at the window edges.
 * Privacy (owner rules): no personal email, no owner domains/URLs/IPs/hostnames.
 */
import { isNoServiceNow, inNoServiceWindow, minuteOfDay, sgMinuteOfDay } from '../../src/shared/src/noService';
import { noServiceOr } from '../../src/worker/src/api';
import { upstreamStatus, upstreamTimeout, HttpError } from '../../src/worker/src/http';

let pass = 0, fail = 0;
const ok = (cond: boolean, msg: string) => { if (cond) pass++; else { fail++; console.log('FAIL ' + msg); } };

// 1. pure decision at the edges (end exclusive)
const cases: [string, boolean][] = [
  ['00:00:00', false], ['00:29:00', false], ['00:29:59', false], ['00:30:00', true], ['00:30', true], ['02:30:00', true],
  ['05:29:00', true], ['05:29:59', true], ['05:30:00', false], ['05:31:00', false], ['10:00:00', false], ['23:59:00', false],
  ['24:00:00', false], ['2:45', true], ['', false], ['bad', false], ['12:60:00', false],
];
for (const [t, want] of cases) {
  for (const f of ['4xx', '5xx'] as const) ok(isNoServiceNow({ minute: minuteOfDay(t), failure: f }) === want, `decision ${t} ${f} → ${!want}`);
  ok(isNoServiceNow({ minute: minuteOfDay(t), failure: 'timeout' }) === false, `decision ${t} timeout must be false`);
}
ok(!inNoServiceWindow(NaN), 'NaN minute outside window');
// SGT conversion: 2026-11-30 02:30 SGT = 2026-11-29 18:30Z; 05:30 SGT = 21:30Z
ok(sgMinuteOfDay(Date.UTC(2026, 10, 29, 18, 30)) === 150, 'sgMinute 18:30Z = 02:30 SGT');
ok(sgMinuteOfDay(Date.UTC(2026, 10, 29, 16, 29)) === 29, 'sgMinute 16:29Z = 00:29 SGT');
ok(sgMinuteOfDay(Date.UTC(2026, 10, 29, 21, 30)) === 330, 'sgMinute 21:30Z = 05:30 SGT');

// 2. Worker mapping: stubbed upstream answers
const code = (e: unknown) => (e instanceof HttpError ? `${(e as any).status} ${(e as any).code}` : 'other');
for (const [t, night] of [['00:29:00', false], ['00:30:00', true], ['02:30:00', true], ['05:29:00', true], ['05:30:00', false], ['10:00:00', false]] as [string, boolean][]) {
  for (const s of [400, 404, 500, 503]) {
    const got = code(noServiceOr(upstreamStatus(s), { time: t }));
    ok(got === (night ? '404 no_service_now' : '502 upstream_unavailable'), `worker ${t} OneMap ${s} → ${got}`);
  }
  const to = code(noServiceOr(upstreamTimeout(), { time: t }));
  ok(to === '502 upstream_unavailable', `worker ${t} timeout → ${to}`);
}
// A non-upstream error (e.g. a 400 bad_request from our own validation) is never turned into no_service_now.
const own = new HttpError(400, 'bad_request', 'x');
ok(noServiceOr(own, { time: '02:30:00' }) === own, 'own 400 at 02:30 passes through');

console.log(`no-service-203: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
