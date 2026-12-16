import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aiSummary, bestDay, detectAi, growth, languageShares, localParts, longestStreak, maskRepo,
  monthTotals, persona, PRIVATE_LABEL, weekdayTotals, zennSummary,
} from '../skills/kotoshi/scripts/analyze.mjs';

const cal = (counts, start = '2026-01-01') => counts.map((count, i) => {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i);
  return { date: d.toISOString().slice(0, 10), count };
});

test('longestStreak finds the longest run and its range', () => {
  const s = longestStreak(cal([1, 1, 0, 3, 2, 5, 0, 1]));
  assert.deepEqual(s, { length: 3, start: '2026-01-04', end: '2026-01-06' });
});

test('longestStreak of an empty year is zero', () => {
  assert.equal(longestStreak(cal([0, 0, 0])).length, 0);
});

test('bestDay returns null when nothing happened', () => {
  assert.equal(bestDay(cal([0, 0])), null);
  assert.equal(bestDay(cal([1, 9, 3])).date, '2026-01-02');
});

test('monthTotals and weekdayTotals bucket by calendar date', () => {
  const c = [{ date: '2026-01-31', count: 2 }, { date: '2026-02-01', count: 5 }];
  assert.equal(monthTotals(c)[0], 2);
  assert.equal(monthTotals(c)[1], 5);
  // 2026-02-01 is a Sunday, 2026-01-31 a Saturday
  const w = weekdayTotals(c);
  assert.equal(w[0], 5);
  assert.equal(w[6], 2);
});

test('localParts converts to the requested time zone', () => {
  const p = localParts('2026-03-01T15:30:00Z', 'Asia/Tokyo');
  assert.deepEqual(p, { hour: 0, weekday: 1, date: '2026-03-02' });
  assert.equal(localParts('2026-03-01T15:30:00Z', 'UTC').hour, 15);
});

test('detectAi recognises co-author trailers', () => {
  assert.equal(detectAi('fix\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'), 'Claude');
  assert.equal(detectAi('feat\n\nCo-authored-by: Copilot <175728472+Copilot@users.noreply.github.com>'), 'Copilot');
  assert.equal(detectAi('🤖 Generated with [Claude Code](https://claude.com/claude-code)'), 'Claude');
  assert.equal(detectAi('Co-authored-by: Alice <a@example.com>'), null);
  assert.equal(detectAi('mention claude in passing'), null);
  assert.equal(detectAi(null), null);
});

test('aiSummary computes ratio, per-tool counts and monthly ratio', () => {
  const s = aiSummary([
    { date: '2026-01-10T03:00:00Z', ai: 'Claude' },
    { date: '2026-01-11T03:00:00Z', ai: null },
    { date: '2026-02-10T03:00:00Z', ai: 'Copilot' },
  ], 'UTC');
  assert.equal(s.coauthored, 2);
  assert.equal(s.ratio, 2 / 3);
  assert.deepEqual(s.byTool, { Claude: 1, Copilot: 1 });
  assert.equal(s.byMonth[0], 0.5);
  assert.equal(s.byMonth[1], 1);
  assert.equal(s.byMonth[2], null);
});

test('persona names the peak weekday and time of day', () => {
  const w = [0, 1, 1, 1, 9, 1, 0];
  const h = new Array(24).fill(0);
  h[22] = 5;
  assert.equal(persona(w, h).title, '木曜の夜型エンジニア');
  h[22] = 0; h[7] = 5;
  assert.equal(persona(w, h).title, '木曜の朝型エンジニア');
  assert.equal(persona([5, 1, 1, 1, 1, 1, 5], h).title, '週末朝型クリエイター');
  assert.equal(persona(w, new Array(24).fill(0)).title, '木曜のエンジニア');
});

test('languageShares weights languages by commits and skips unknown', () => {
  const l = languageShares([
    { commits: 30, language: { name: 'Go', color: '#0' } },
    { commits: 10, language: { name: 'Rust', color: '#1' } },
    { commits: 10, language: { name: 'Go', color: '#0' } },
    { commits: 99, language: null },
  ]);
  assert.deepEqual(l.map((x) => [x.name, x.share]), [['Go', 0.8], ['Rust', 0.2]]);
});

test('maskRepo hides private names unless opted in', () => {
  const r = { name: 'me/secret', private: true, url: 'u', description: 'd' };
  assert.equal(maskRepo(r, false).name, PRIVATE_LABEL);
  assert.equal(maskRepo(r, false).url, null);
  assert.equal(maskRepo(r, true).name, 'me/secret');
  assert.equal(maskRepo({ ...r, private: false }, false).name, 'me/secret');
});

test('zennSummary keeps only the target year', () => {
  const z = zennSummary([
    { title: 'a', publishedAt: '2026-06-01T00:00:00+09:00', likes: 10, letters: 50000 },
    { title: 'b', publishedAt: '2026-01-01T00:00:00+09:00', likes: 30, letters: 50000 },
    { title: 'old', publishedAt: '2025-12-31T00:00:00+09:00', likes: 999, letters: 1 },
  ], 2026);
  assert.equal(z.totals.articles, 2);
  assert.equal(z.totals.likes, 40);
  assert.equal(z.topArticle.title, 'b');
  assert.equal(z.paperbacks, 1);
  assert.equal(z.articles[0].title, 'b');
  assert.equal(z.months[5], 1);
});

test('growth is null without a previous year', () => {
  assert.equal(growth(10, 0), null);
  assert.equal(growth(15, 10), 0.5);
});
