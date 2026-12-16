// Build docs/index.html from the fictional fixture user, for the README and GitHub Pages.
import { mkdirSync, writeFileSync } from 'node:fs';
import { renderHtml } from '../skills/kotoshi/scripts/render.mjs';
import { makeFixture } from '../test/fixture.mjs';

mkdirSync('docs', { recursive: true });
writeFileSync('docs/index.html', renderHtml(makeFixture(), {
  summary: 'これはサンプルです。あなたの一年は Claude Code で。',
}));
console.log('Saved docs/index.html');
