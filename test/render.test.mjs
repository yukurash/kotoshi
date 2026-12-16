import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSlides, renderHtml } from '../skills/kotoshi/scripts/render.mjs';
import { makeFixture } from './fixture.mjs';

test('full data produces every slide in order', () => {
  const ids = buildSlides(makeFixture()).map((s) => s.id);
  assert.deepEqual(ids, [
    'intro', 'total', 'heatmap', 'months', 'rhythm', 'streak', 'repos', 'languages',
    'collab', 'newrepos', 'ai', 'zenn', 'zenntop', 'crossover', 'summary',
  ]);
});

test('Zenn slides are skipped without Zenn data or when Zenn failed', () => {
  const none = buildSlides(makeFixture({ zenn: false })).map((s) => s.id);
  assert.ok(!none.includes('zenn') && !none.includes('crossover'));
  const failed = makeFixture();
  failed.zenn = { error: 'boom' };
  assert.ok(!buildSlides(failed).some((s) => s.id.startsWith('zenn')));
});

test('AI slide is skipped when no commit was co-authored', () => {
  const d = makeFixture();
  d.github.ai = { ...d.github.ai, coauthored: 0, ratio: 0, byTool: {} };
  assert.ok(!buildSlides(d).some((s) => s.id === 'ai'));
});

test('user text is escaped', () => {
  const d = makeFixture();
  d.zenn.topArticle = { ...d.zenn.topArticle, title: '<img src=x onerror=alert(1)> を書いた' };
  const html = renderHtml(d, { summary: '<b>bold</b>' });
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;b&gt;bold&lt;/b&gt;'));
});

test('private repository names never reach the page', () => {
  const html = renderHtml(makeFixture());
  assert.ok(!html.includes('secret-plans'));
  assert.ok(!html.includes('top secret'));
});

test('narrative overrides the default caption', () => {
  const html = renderHtml(makeFixture(), { total: '今年はよく走った！' });
  assert.ok(html.includes('今年はよく走った！'));
});

test('output is a standalone HTML document', () => {
  const html = renderHtml(makeFixture());
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.equal((html.match(/<section class="slide/g) || []).length, 15);
});
