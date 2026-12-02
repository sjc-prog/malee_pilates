import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { mapTimetableDay } from '../site/_worker.js';

const env = { ASSETS: { fetch: async () => new Response('page') } };
const get = path => worker.fetch(new Request(`https://maleepilates.com${path}`), env);
const todayKS = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

test('sessions become [time, class, teacher, price, minutes, classId] in Koh Samui wall-clock time', () => {
  const rows = mapTimetableDay([
    { timestamp: Date.UTC(2026, 11, 4, 18, 0), className: 'Jump board', instructors: [{ name: 'Nex' }], price: 650, duration: 60, classId: '68819921' },
    { timestamp: Date.UTC(2026, 11, 4, 7, 0), className: 'Celes Beachfront · Mat Pilates', instructors: [{ name: 'Eye' }], price: 500, duration: 60, classId: '33898461' },
    { timestamp: Date.UTC(2026, 11, 4, 9, 0), className: 'Hidden', private: true, price: 1, classId: 'x' },
  ]);
  assert.deepEqual(rows, [
    ['07:00', 'Celes beachfront Mat Pilates', 'Eye', 500, 60, '33898461'],
    ['18:00', 'Jumpboard', 'Nex', 650, 60, '68819921'],
  ]);
});

test('a week is built from the live list, a day with nothing is empty, and bad dates are refused', async () => {
  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async url => {
    asked.push(String(url));
    const ts = Number(new URL(url).searchParams.get('date'));
    return new Response(JSON.stringify(asked.length === 2 ? [{ timestamp: ts + 10 * 3600e3, className: 'Beginner', instructors: [{ name: 'Liew' }], price: 900, duration: 60, classId: '00892166' }] : []), { status: 200 });
  };
  try {
    const res = await get(`/api/timetable?from=${todayKS()}&days=7`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(Object.keys(body.days).length, 7);
    assert.equal(body.partial, false);
    assert.equal(asked.length, 7);
    assert.ok(asked.every(u => u.includes('venueId=90305524')));
    assert.deepEqual(Object.values(body.days).filter(r => r.length)[0][0].slice(1, 3), ['Beginner', 'Liew']);
    assert.equal((await get('/api/timetable?from=nope')).status, 400);
    assert.equal((await get('/api/timetable')).status, 400);
    assert.equal((await get('/api/timetable?from=2040-01-01')).status, 400);
  } finally { globalThis.fetch = realFetch; }
});

test('a day that cannot be read is left out, never shown as "no classes"', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const day = new Date(Number(new URL(url).searchParams.get('date'))).getTime();
    const second = new Date(Date.parse(todayKS() + 'T00:00:00Z') + 864e5).getTime();
    if (day === second) throw new Error('down');
    return new Response('[]', { status: 200 });
  };
  try {
    const body = await (await get(`/api/timetable?from=${todayKS()}&days=3`)).json();
    assert.equal(body.partial, true);
    assert.equal(Object.keys(body.days).length, 2);
  } finally { globalThis.fetch = realFetch; }
});

test('when the booking system cannot be reached the route says so', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('down'); };
  try { assert.equal((await get(`/api/timetable?from=${todayKS()}&days=3`)).status, 502); } finally { globalThis.fetch = realFetch; }
});
