#!/usr/bin/env node
// Turn kotoshi-data.json (+ optional narrative.json) into a single story-style HTML file.
//
//   node render.mjs <data.json> [--narrative narrative.json] [--out kotoshi.html]

import { readFileSync, writeFileSync } from 'node:fs';
import { WEEKDAYS_JA } from './analyze.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Number(n || 0).toLocaleString('ja-JP');
const pct = (r) => `${Math.round(r * 100)}`;
const num = (n, cls = '') => `<span class="num ${cls}" data-to="${Number(n) || 0}">${fmt(n)}</span>`;
const jaDate = (iso) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${WEEKDAYS_JA[d.getUTCDay()]}）`;
};
const argmax = (a) => a.reduce((bi, v, i) => (v > a[bi] ? i : bi), 0);
/** Font size (cqw) that keeps a one-line display headline inside the card. */
const fit = (text, max, min = 6, width = 86) => {
  const units = [...String(text)].reduce((w, ch) => w + (/[\x00-\x7f]/.test(ch) ? 0.72 : 1.05), 0);
  return Math.max(min, Math.min(max, width / Math.max(units, 1))).toFixed(2);
};
const personaHtml = (title) => esc(title).replace(/(エンジニア|クリエイター)$/, '<wbr>$1');
const avatar = (p, cls = '') => (p.avatarUrl
  ? `<img class="avatar ${cls}" src="${esc(p.avatarUrl)}" alt="" />`
  : `<div class="avatar ${cls} initial">${esc((p.login || '?')[0].toUpperCase())}</div>`);
const shortRepo = (name) => (name.includes('/') ? name.split('/')[1] : name);

/** Pick black or white text for a background colour. */
function onColor(hex) {
  const h = (hex || '#888888').replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? '#111111' : '#ffffff';
}

// ---------- slide builders ----------

function intro(d) {
  const p = d.profile;
  const asOf = d.meta.inProgress ? `<p class="tiny">${esc(jaDate(d.meta.through))}時点</p>` : '';
  const squares = Array.from({ length: 48 }, (_, i) => `<i style="--i:${i}"></i>`).join('');
  return {
    id: 'intro', theme: 't-intro',
    html: `
      <div class="grass" aria-hidden="true">${squares}</div>
      <div class="center">
        ${avatar(p)}
        <p class="kicker">@${esc(p.login)}</p>
        <h1 class="display xl">${d.meta.year}</h1>
        <p class="lead">あなたの一年を<br />振り返ろう</p>
        ${asOf}
      </div>
      <p class="hint">タップして進む →</p>`,
  };
}

function total(d, n) {
  const t = d.github.totals;
  const g = t.growth;
  const growthLine = g == null ? '' : `<p class="chip">${g >= 0 ? '前年比 +' : '前年比 '}${pct(g)}%</p>`;
  const perDay = d.github.days ? (t.contributions / d.github.days).toFixed(1) : 0;
  return {
    id: 'total', theme: 't-green',
    html: `
      <p class="kicker">今年のコントリビューション</p>
      <div class="hero">${num(t.contributions, 'mega')}</div>
      ${growthLine}
      <p class="sub">${esc(n.total || `1日あたり ${perDay} 回。コミット ${fmt(t.commits)}、PR ${fmt(t.pullRequests)}、レビュー ${fmt(t.reviews)}。`)}</p>
      ${t.privateContributions ? `<p class="tiny">うち ${fmt(t.privateContributions)} 件はプライベートでの活動</p>` : ''}`,
  };
}

function heatmap(d, n) {
  const byDate = new Map(d.github.calendar.map((c) => [c.date, c.count]));
  const max = Math.max(1, ...d.github.calendar.map((c) => c.count));
  const level = (c) => (c <= 0 ? 0 : Math.min(4, Math.ceil((c / max) * 4)));
  const best = d.github.bestDay;
  const months = Array.from({ length: 12 }, (_, m) => {
    const first = new Date(Date.UTC(d.meta.year, m, 1));
    const daysIn = new Date(Date.UTC(d.meta.year, m + 1, 0)).getUTCDate();
    const cells = [];
    for (let i = 0; i < first.getUTCDay(); i++) cells.push('<b class="pad"></b>');
    for (let day = 1; day <= daysIn; day++) {
      const iso = `${d.meta.year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const c = byDate.get(iso) ?? -1;
      const isBest = best && best.date === iso;
      cells.push(`<b class="l${c < 0 ? 'x' : level(c)}${isBest ? ' best' : ''}"></b>`);
    }
    return `<div class="mon"><span>${m + 1}月</span><div class="days">${cells.join('')}</div></div>`;
  }).join('');
  return {
    id: 'heatmap', theme: 't-dark',
    html: `
      <p class="kicker">草の生え方</p>
      <h2 class="display md">一番熱かった日は<br /><em>${best ? esc(jaDate(best.date)) : '—'}</em></h2>
      <div class="cal">${months}</div>
      <p class="sub">${esc(n.heatmap || (best ? `この日だけで ${best.count} 件。何があったか覚えてる？` : ''))}</p>`,
  };
}

function monthsSlide(d, n) {
  const m = d.github.months;
  const max = Math.max(1, ...m);
  const peak = argmax(m);
  const bars = m.map((v, i) => `
    <div class="col${i === peak ? ' peak' : ''}">
      <span class="v">${v || ''}</span>
      <div class="bar" style="--v:${v / max}"></div>
      <span class="k">${i + 1}</span>
    </div>`).join('');
  return {
    id: 'months', theme: 't-orange',
    html: `
      <p class="kicker">いちばん燃えた月</p>
      <h2 class="display xl">${peak + 1}<small>月</small></h2>
      <div class="bars">${bars}</div>
      <p class="sub">${esc(n.months || `${peak + 1}月だけで ${fmt(m[peak])} 件。年間の ${pct(m[peak] / Math.max(1, m.reduce((a, b) => a + b, 0)))}% がこの月に集中。`)}</p>`,
  };
}

function rhythm(d, n) {
  const g = d.github;
  const p = g.persona;
  const hMax = Math.max(1, ...g.hours);
  const cx = 50; const cy = 50;
  const spokes = g.hours.map((v, h) => {
    const a = ((h / 24) * 360 - 90) * (Math.PI / 180);
    const r0 = 14; const r1 = 14 + (v / hMax) * 32;
    const peak = h === p.peakHour;
    return `<line x1="${(cx + r0 * Math.cos(a)).toFixed(2)}" y1="${(cy + r0 * Math.sin(a)).toFixed(2)}" x2="${(cx + r1 * Math.cos(a)).toFixed(2)}" y2="${(cy + r1 * Math.sin(a)).toFixed(2)}" class="${peak ? 'pk' : ''}" style="--d:${h * 25}ms" />`;
  }).join('');
  const labels = [0, 6, 12, 18].map((h) => {
    const a = ((h / 24) * 360 - 90) * (Math.PI / 180);
    return `<text x="${(cx + 49 * Math.cos(a)).toFixed(1)}" y="${(cy + 49 * Math.sin(a) + 1.5).toFixed(1)}">${h}</text>`;
  }).join('');
  const wMax = Math.max(1, ...g.weekdays);
  const week = g.weekdays.map((v, i) => `<div class="wd${i === p.peakDay ? ' peak' : ''}"><div class="bar" style="--v:${v / wMax}"></div><span>${WEEKDAYS_JA[i]}</span></div>`).join('');
  const hourText = p.peakHour == null ? '' : `ピークは ${p.peakHour}時台。`;
  return {
    id: 'rhythm', theme: 't-indigo',
    html: `
      <p class="kicker">あなたのタイプは</p>
      <h2 class="display md keep">${personaHtml(p.title)}</h2>
      <svg class="clock" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="12" />${spokes}${labels}</svg>
      <div class="week">${week}</div>
      <p class="sub">${esc(n.rhythm || `${hourText}いちばん手が動くのは${WEEKDAYS_JA[p.peakDay]}曜日。`)}</p>`,
  };
}

function streak(d, n) {
  const s = d.github.longestStreak;
  const range = s.start ? `${jaDate(s.start)} 〜 ${jaDate(s.end)}` : '';
  const shown = Math.min(s.length, 49);
  const chain = Array.from({ length: shown }, (_, i) => `<i style="--i:${i}"></i>`).join('');
  return {
    id: 'streak', theme: 't-yellow',
    html: `
      <p class="kicker">最長連続記録</p>
      <div class="chain" aria-hidden="true">${chain}${s.length > shown ? `<span>+${s.length - shown}</span>` : ''}</div>
      <div class="hero">${num(s.length, 'mega')}<span class="unit">日</span></div>
      <p class="chip dark">${esc(range)}</p>
      <p class="sub">${esc(n.streak || `草が生えた日は ${d.github.activeDays} / ${d.github.days} 日。`)}</p>`,
  };
}

function topRepos(d, n) {
  const list = d.github.topRepos;
  const max = Math.max(1, ...list.map((r) => r.commits));
  const rows = list.map((r, i) => `
    <li style="--i:${i}">
      <span class="rank">${i + 1}</span>
      <span class="name">${r.private && !d.meta.showPrivate ? '🔒 ' : ''}${esc(shortRepo(r.name))}</span>
      <span class="meter"><i style="--v:${r.commits / max};--c:${esc(r.language?.color || '#ff7ac6')}"></i></span>
      <span class="cnt">${fmt(r.commits)}</span>
    </li>`).join('');
  const top = list[0];
  return {
    id: 'repos', theme: 't-black',
    html: `
      <p class="kicker">一番通ったリポジトリ</p>
      <h2 class="display nowrap" style="font-size:${fit(top ? shortRepo(top.name) : '—', 11)}cqw">${top ? esc(shortRepo(top.name)) : '—'}</h2>
      <ol class="ranking">${rows}</ol>
      <p class="sub">${esc(n.repos || `今年コミットしたリポジトリは全部で ${d.github.totals.reposContributed} 個。`)}</p>`,
  };
}

function languages(d, n) {
  const langs = d.github.languages;
  const blocks = langs.map((l, i) => `
    <div class="lang" style="--w:${Math.max(l.share, 0.06)};background:${esc(l.color || '#999')};color:${onColor(l.color)};--i:${i}">
      <span class="lname">${esc(l.name)}</span><span class="lpct">${pct(l.share)}%</span>
    </div>`).join('');
  const top = langs[0];
  return {
    id: 'languages', theme: 't-paper',
    html: `
      <p class="kicker">今年の相棒言語</p>
      <h2 class="display nowrap" style="font-size:${fit(top ? top.name : '—', 16)}cqw">${top ? esc(top.name) : '—'}</h2>
      <div class="langs">${blocks}</div>
      <p class="sub">${esc(n.languages || (top ? `コミットの ${pct(top.share)}% が ${top.name} のリポジトリ。` : ''))}</p>`,
  };
}

function collab(d, n) {
  const t = d.github.totals;
  const cell = (label, v) => `<div class="stat"><div class="sv">${num(v)}</div><div class="sl">${label}</div></div>`;
  return {
    id: 'collab', theme: 't-purple',
    html: `
      <p class="kicker">コードの外の仕事</p>
      <h2 class="display md">プルリクエスト<br />${num(t.pullRequests, 'big')}<small> 本</small></h2>
      <div class="dots" aria-hidden="true">${Array.from({ length: Math.min(t.pullRequests, 240) }, (_, k) => `<i style="--i:${k}"></i>`).join('')}</div>
      <div class="stats">
        ${cell('マージ', t.mergedPullRequests)}
        ${cell('レビュー', t.reviews)}
        ${cell('Issue', t.issues)}
      </div>
      <p class="sub">${esc(n.collab || 'コミットだけが仕事じゃない。')}</p>`,
  };
}

function newRepos(d, n) {
  const list = d.github.newRepos;
  const pub = list.filter((r) => !r.private || d.meta.showPrivate);
  const priv = list.length - pub.length;
  const tags = pub.slice(0, 12).map((r, i) => `<li style="--i:${i}">${esc(shortRepo(r.name))}${r.stars ? `<em>★${r.stars}</em>` : ''}</li>`).join('');
  return {
    id: 'newrepos', theme: 't-teal',
    html: `
      <p class="kicker">今年生まれたリポジトリ</p>
      <div class="hero">${num(list.length, 'mega')}<span class="unit">個</span></div>
      <ul class="tags">${tags}${pub.length > 12 ? `<li class="more">+${pub.length - 12}</li>` : ''}${priv ? `<li class="more">🔒 ×${priv}</li>` : ''}</ul>
      <p class="sub">${esc(n.newrepos || `月に ${(list.length / 12).toFixed(1)} 個のペースで何かを始めていた。`)}</p>`,
  };
}

function ai(d, n) {
  const a = d.github.ai;
  const r = a.ratio;
  const C = 2 * Math.PI * 40;
  const tools = Object.entries(a.byTool).sort((x, y) => y[1] - x[1])
    .map(([k, v]) => `<li>${esc(k)}<em>${fmt(v)}</em></li>`).join('');
  const pts = a.byMonth.map((v, i) => (v == null ? null : [8 + i * (84 / 11), 92 - v * 84])).filter(Boolean);
  const line = pts.length > 1 ? `<polyline points="${pts.map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' ')}" />` : '';
  const dots = pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" />`).join('');
  return {
    id: 'ai', theme: 't-clay',
    html: `
      <p class="kicker">AI と書いたコミット</p>
      <div class="donut-wrap">
        <svg class="donut" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="40" class="track" />
          <circle cx="50" cy="50" r="40" class="arc" style="--len:${(C * r).toFixed(1)};--C:${C.toFixed(1)}" />
        </svg>
        <div class="donut-num">${num(Math.round(r * 100), 'big')}<small>%</small></div>
      </div>
      <ul class="tools">${tools}</ul>
      <svg class="trend" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${line}${dots}</svg>
      <p class="sub">${esc(n.ai || `調べた ${fmt(a.sampled)} コミットのうち ${fmt(a.coauthored)} 件に AI の共作者がいた。`)}</p>
      <p class="tiny">Co-Authored-By トレーラーで判定。上位 ${d.github.sample.repos} リポジトリのデフォルトブランチが対象。</p>`,
  };
}

function zennIntro(d, n) {
  const z = d.zenn;
  return {
    id: 'zenn', theme: 't-zenn',
    html: `
      <p class="kicker">Zenn で書いた記事</p>
      <div class="hero">${num(z.totals.articles, 'mega')}<span class="unit">本</span></div>
      <div class="stats light">
        <div class="stat"><div class="sv">${num(z.totals.likes)}</div><div class="sl">いいね</div></div>
        <div class="stat"><div class="sv">${num(z.totals.letters)}</div><div class="sl">文字</div></div>
      </div>
      <p class="sub">${esc(n.zenn || `文庫本にすると約 ${z.paperbacks.toFixed(1)} 冊ぶん。`)}</p>`,
  };
}

function zennTop(d, n) {
  const a = d.zenn.topArticle;
  return {
    id: 'zenntop', theme: 't-white',
    html: `
      <p class="kicker">いちばんいいねされた記事</p>
      <div class="emoji">${esc(a.emoji || '📝')}</div>
      <h2 class="display sm">${esc(a.title)}</h2>
      <p class="chip blue">♥ ${fmt(a.likes)}</p>
      <p class="sub">${esc(n.zenntop || `${jaDate(a.publishedAt)}に公開。`)}</p>`,
  };
}

function crossover(d, n) {
  const m = d.github.months;
  const max = Math.max(1, ...m);
  const byMonth = Array.from({ length: 12 }, () => []);
  for (const a of d.zenn.articles) byMonth[Number(a.publishedAt.slice(5, 7)) - 1].push(a.emoji || '📝');
  const cols = m.map((v, i) => `
    <div class="xcol">
      <div class="emojis">${byMonth[i].slice(0, 6).map((e) => `<span>${esc(e)}</span>`).join('')}${byMonth[i].length > 6 ? `<span class="plus">+${byMonth[i].length - 6}</span>` : ''}</div>
      <div class="bar" style="--v:${v / max}"></div>
      <span class="k">${i + 1}</span>
    </div>`).join('');
  const pc = argmax(m) + 1;
  const pz = argmax(d.zenn.months) + 1;
  return {
    id: 'crossover', theme: 't-dark',
    html: `
      <p class="kicker">コードと言葉の一年</p>
      <h2 class="display md">書いて、<br />書いた。</h2>
      <div class="xchart">${cols}</div>
      <p class="legend"><i class="g"></i>コントリビューション <span>📝 Zenn の記事</span></p>
      <p class="sub">${esc(n.crossover || `${pc}月に一番コードを書き、${pz}月に一番記事を書いた。`)}</p>`,
  };
}

function summary(d, n) {
  const g = d.github;
  const t = g.totals;
  const z = d.zenn && !d.zenn.error ? d.zenn : null;
  const items = [
    ['コントリビューション', fmt(t.contributions)],
    ['最長連続', `${g.longestStreak.length}日`],
    ['相棒言語', g.languages[0]?.name || '—'],
    ['新しいリポジトリ', `${t.newRepos}個`],
    g.ai.coauthored ? ['AI 共作率', `${pct(g.ai.ratio)}%`] : ['プルリクエスト', fmt(t.pullRequests)],
    z ? ['Zenn の記事', `${z.totals.articles}本`] : ['レビュー', fmt(t.reviews)],
  ];
  const shareText = [
    `${d.meta.year}年の @${d.profile.login}`,
    `${g.persona.title}`,
    ...items.map(([k, v]) => `${k}: ${v}`),
    '#kotoshi',
  ].join('\n');
  return {
    id: 'summary', theme: 't-summary',
    html: `
      <div class="card-top">
        ${avatar(d.profile, 'sm')}
        <div><p class="who">@${esc(d.profile.login)}</p><p class="yr">${d.meta.year} highlights</p></div>
      </div>
      <h2 class="display md keep">${personaHtml(g.persona.title)}</h2>
      <dl class="grid">${items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd style="font-size:${fit(v, 6.4, 3.6, 34)}cqw">${esc(v)}</dd></div>`).join('')}</dl>
      <p class="sub">${esc(n.summary || 'おつかれさま。来年も草を生やそう。')}</p>
      <div class="actions">
        <a class="btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}">X でシェア</a>
        <button class="btn ghost" data-action="restart">最初から</button>
      </div>
      <p class="brand">kotoshi</p>`,
  };
}

export function buildSlides(data, narrative = {}) {
  const n = narrative || {};
  const g = data.github;
  const z = data.zenn && !data.zenn.error ? data.zenn : null;
  const s = [intro(data, n), total(data, n), heatmap(data, n), monthsSlide(data, n), rhythm(data, n)];
  if (g.longestStreak.length > 1) s.push(streak(data, n));
  if (g.topRepos.length) s.push(topRepos(data, n));
  if (g.languages.length) s.push(languages(data, n));
  if (g.totals.pullRequests || g.totals.reviews) s.push(collab(data, n));
  if (g.newRepos.length) s.push(newRepos(data, n));
  if (g.ai.coauthored > 0) s.push(ai(data, n));
  if (z && z.totals.articles > 0) {
    s.push(zennIntro(data, n));
    if (z.topArticle) s.push(zennTop(data, n));
    s.push(crossover(data, n));
  }
  s.push(summary(data, n));
  return s;
}

export function renderHtml(data, narrative = {}) {
  const slides = buildSlides(data, narrative);
  const title = `@${data.profile.login} の ${data.meta.year}年 — kotoshi`;
  const body = slides.map((s, i) => `<section class="slide ${s.theme}${i === 0 ? ' active' : ''}" data-id="${s.id}" aria-label="${i + 1} / ${slides.length}">${s.html}</section>`).join('\n');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Zen+Kaku+Gothic+New:wght@500;700;900&display=swap" rel="stylesheet" />
<style>${CSS}</style>
</head>
<body>
<main class="stage">
  <div class="card">
    <div class="progress">${slides.map(() => '<span><i></i></span>').join('')}</div>
    ${body}
    <button class="nav prev" aria-label="前へ"></button>
    <button class="nav next" aria-label="次へ"></button>
  </div>
</main>
<script>${JS}</script>
</body>
</html>
`;
}

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:#050608;color:#fff;font-family:"Zen Kaku Gothic New","Hiragino Sans","Yu Gothic UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.stage{min-height:100%;display:grid;place-items:center}
.card{position:relative;width:min(100vw,calc(100vh * 9 / 16));height:min(100vh,calc(100vw * 16 / 9));overflow:hidden;container-type:size;border-radius:min(2.4vh,18px);box-shadow:0 30px 80px rgba(0,0,0,.6)}
@media (max-width:600px){.card{border-radius:0}}
.progress{position:absolute;z-index:5;top:3cqw;left:4cqw;right:4cqw;display:flex;gap:1cqw}
.progress span{flex:1;height:.7cqw;border-radius:1cqw;background:rgba(127,127,127,.35);overflow:hidden}
.progress i{display:block;height:100%;width:0;background:currentColor}
.progress span.done i{width:100%}
.progress span.now i{width:100%;transition:width .5s ease}
.nav{position:absolute;top:0;bottom:0;z-index:4;background:none;border:0;cursor:pointer}
.nav.prev{left:0;width:30%}.nav.next{right:0;width:70%}
.slide{position:absolute;inset:0;padding:11cqw 7cqw 8cqw;display:flex;flex-direction:column;gap:3.2cqw;visibility:hidden;pointer-events:none}
.slide.active{visibility:visible;pointer-events:auto;animation:enter .35s ease both}
@keyframes enter{from{opacity:0;transform:scale(1.03)}}
.slide > *{position:relative;z-index:1}
.kicker{font-weight:900;font-size:4.2cqw;letter-spacing:.04em;opacity:.85}
.display{font-family:"Dela Gothic One","Zen Kaku Gothic New",sans-serif;font-weight:400;line-height:1.12;letter-spacing:.01em}
.display.xl{font-size:25cqw;line-height:1}
.display.lg{font-size:15cqw}
.display.md{font-size:9.6cqw}
.display.sm{font-size:7.4cqw}
.display small{font-size:.42em}
.display em{font-style:normal}
.break{word-break:break-all}
.hero{font-family:"Dela Gothic One",sans-serif;line-height:.95;display:flex;align-items:baseline;gap:2cqw;margin-top:auto}
.mega{font-size:31cqw;letter-spacing:-.02em}
.big{font-size:1.5em}
.unit{font-size:10cqw;font-family:"Zen Kaku Gothic New",sans-serif;font-weight:900}
.keep{word-break:keep-all;overflow-wrap:anywhere}
.nowrap{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dots{display:grid;grid-template-columns:repeat(15,1fr);gap:1.2cqw;align-content:start}
.dots i{aspect-ratio:1;border-radius:50%;background:rgba(255,255,255,.85)}
.slide.active .dots i{animation:fadein .3s both;animation-delay:calc(var(--i) * 6ms)}
.lead{font-weight:900;font-size:7cqw;line-height:1.35}
.sub{font-weight:700;font-size:4.6cqw;line-height:1.6;margin-top:auto}
.hero + .sub,.hero + .chip + .sub{margin-top:0}
.tiny{font-size:3cqw;opacity:.7;line-height:1.5}
.chip{align-self:flex-start;font-weight:900;font-size:4.2cqw;padding:1.4cqw 3.4cqw;border-radius:10cqw;background:rgba(0,0,0,.18)}
.chip.dark{background:rgba(0,0,0,.12)}
.chip.blue{background:#3ea8ff;color:#fff}
.hint{position:absolute;bottom:7cqw;right:7cqw;font-size:3.4cqw;opacity:.6;animation:nudge 1.6s ease-in-out infinite}
@keyframes nudge{50%{transform:translateX(1.5cqw)}}
.center{margin:auto 0;display:flex;flex-direction:column;gap:2.4cqw}
.avatar{width:22cqw;height:22cqw;border-radius:50%;border:1cqw solid #39d353}
.avatar.initial{display:grid;place-items:center;background:#161b22;font-family:"Dela Gothic One";font-size:9cqw;color:#39d353}
.avatar.sm.initial{font-size:6cqw}
.avatar.sm{width:13cqw;height:13cqw;border-width:.7cqw}

/* themes */
.t-intro{background:#0b0f14;color:#fff}
.t-green{background:#39d353;color:#04220d}
.t-dark{background:#0b0f14;color:#e6edf3}
.t-orange{background:#ff5a36;color:#1f0700}
.t-indigo{background:#2f2bd8;color:#fff}
.t-yellow{background:#ffd23f;color:#251a00}
.t-black{background:#111;color:#fff}
.t-paper{background:#f4efe6;color:#141414}
.t-purple{background:#7b2ff7;color:#fff}
.t-teal{background:#00b4a6;color:#00201d}
.t-clay{background:#e8794a;color:#1e0c04}
.t-zenn{background:#3ea8ff;color:#fff}
.t-white{background:#fff;color:#111}
.t-summary{background:radial-gradient(120% 80% at 0% 0%,#39d353 0%,transparent 55%),radial-gradient(120% 90% at 100% 100%,#3ea8ff 0%,transparent 55%),#0b0f14;color:#fff}

/* intro grass */
.grass{position:absolute;inset:0;display:grid;grid-template-columns:repeat(6,1fr);gap:3cqw;padding:6cqw;opacity:.22;z-index:0}
.grass i{border-radius:2cqw;background:#39d353;opacity:0;animation:pop 3.2s ease-in-out infinite;animation-delay:calc(var(--i) * 97ms % 3000ms)}
@keyframes pop{0%,100%{opacity:.05}50%{opacity:1}}

/* animated numbers + bars */
.bar{transform-origin:bottom;transform:scaleY(var(--v))}
.slide.active .bar{animation:grow .9s cubic-bezier(.2,.8,.2,1) both}
@keyframes grow{from{transform:scaleY(0)}}

/* heatmap */
.cal{display:grid;grid-template-columns:repeat(3,1fr);gap:3.2cqw 3.6cqw}
.mon span{display:block;font-size:2.8cqw;font-weight:700;opacity:.7;margin-bottom:.8cqw}
.days{display:grid;grid-template-columns:repeat(7,1fr);gap:.55cqw}
.days b{aspect-ratio:1;border-radius:.6cqw;background:#161b22}
.days b.pad{background:none}
.days b.lx{background:#0f1318}
.days b.l1{background:#0e4429}.days b.l2{background:#006d32}.days b.l3{background:#26a641}.days b.l4{background:#39d353}
.days b.best{outline:.5cqw solid #fff;outline-offset:.2cqw}
.slide.active .days b{animation:fadein .5s both}
.t-dark em{color:#39d353}
@keyframes fadein{from{opacity:0;transform:scale(.4)}}

/* months */
.bars{display:flex;align-items:flex-end;gap:1.4cqw;height:58cqw}
.bars .col{flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:1cqw}
.bars .bar{width:100%;height:46cqw;border-radius:1.2cqw 1.2cqw .4cqw .4cqw;background:rgba(0,0,0,.28)}
.bars .peak .bar{background:#1f0700}
.bars .v{font-size:2.6cqw;font-weight:900;opacity:.8}
.bars .k{font-size:3cqw;font-weight:900}

/* rhythm */
.clock{width:72cqw;align-self:center;overflow:visible}
.clock circle{fill:rgba(255,255,255,.08)}
.clock line{stroke:rgba(255,255,255,.55);stroke-width:2.6;stroke-linecap:round}
.clock line.pk{stroke:#ffd23f}
.slide.active .clock line{animation:fadein .6s both;animation-delay:var(--d)}
.clock text{fill:currentColor;font-size:4px;text-anchor:middle;opacity:.6;font-weight:700}
.week{display:flex;gap:2cqw;height:16cqw;align-items:flex-end}
.wd{flex:1;display:flex;flex-direction:column;align-items:center;gap:1cqw;height:100%;justify-content:flex-end}
.wd .bar{width:100%;height:11cqw;border-radius:1cqw;background:rgba(255,255,255,.35)}
.wd.peak .bar{background:#ffd23f}
.wd span{font-size:3cqw;font-weight:900}

/* streak */
.chain{display:grid;grid-template-columns:repeat(7,1fr);gap:2cqw;margin-top:4cqw;width:72cqw}
.chain i{aspect-ratio:1;border-radius:1.6cqw;background:#251a00}
.chain span{grid-column:span 2;font-weight:900;font-size:4cqw;align-self:center}
.slide.active .chain i{animation:fadein .35s both;animation-delay:calc(var(--i) * 40ms)}

/* ranking */
.ranking{list-style:none;display:flex;flex-direction:column;gap:3.4cqw;margin-top:2cqw}
.ranking li{display:grid;grid-template-columns:7cqw 1fr 11cqw;grid-template-rows:auto auto;column-gap:2cqw;row-gap:1cqw;align-items:center}
.slide.active .ranking li{animation:slidein .5s both;animation-delay:calc(var(--i) * 90ms)}
@keyframes slidein{from{opacity:0;transform:translateX(-6cqw)}}
.rank{grid-column:1;grid-row:1 / 3;font-family:"Dela Gothic One";font-size:8cqw;color:#ff7ac6}
.ranking .name{grid-column:2;grid-row:1;font-weight:900;font-size:4.4cqw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ranking .cnt{grid-column:3;grid-row:1 / 3;text-align:right;font-weight:900;font-size:4.4cqw}
.meter{grid-column:2;grid-row:2;height:1.6cqw;background:rgba(255,255,255,.12);border-radius:2cqw;overflow:hidden}
.meter i{display:block;height:100%;width:calc(var(--v) * 100%);background:var(--c);border-radius:2cqw}

/* languages */
.langs{display:flex;flex-direction:column;gap:1.4cqw;flex:1;min-height:0}
.lang{flex:var(--w) 1 0;min-height:7cqw;border-radius:2.4cqw;padding:0 4cqw;display:flex;align-items:center;justify-content:space-between;font-weight:900;font-size:4.6cqw}
.slide.active .lang{animation:slidein .5s both;animation-delay:calc(var(--i) * 80ms)}
.lpct{font-family:"Dela Gothic One"}

/* stats */
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:2.4cqw;margin-top:auto}
.stats.light{grid-template-columns:repeat(2,1fr)}
.stat{background:rgba(255,255,255,.14);border-radius:3cqw;padding:4cqw 3cqw}
.sv{font-family:"Dela Gothic One";font-size:8cqw}
.sl{font-weight:700;font-size:3.4cqw;opacity:.85}
.stats + .sub{margin-top:0}

/* tags */
.tags{list-style:none;display:flex;flex-wrap:wrap;gap:1.6cqw}
.tags li{background:rgba(0,0,0,.14);border-radius:10cqw;padding:1.2cqw 3cqw;font-weight:900;font-size:3.4cqw}
.tags li em{font-style:normal;margin-left:1cqw;opacity:.7}
.tags li.more{background:rgba(0,0,0,.28);color:#fff}
.slide.active .tags li{animation:fadein .4s both;animation-delay:calc(var(--i) * 50ms)}

/* ai */
.donut-wrap{position:relative;width:62cqw;align-self:center;margin-top:2cqw}
.donut{width:100%;transform:rotate(-90deg)}
.donut circle{fill:none;stroke-width:13}
.donut .track{stroke:rgba(0,0,0,.14)}
.donut .arc{stroke:#1e0c04;stroke-linecap:round;stroke-dasharray:var(--len) var(--C)}
.slide.active .donut .arc{animation:draw 1.2s cubic-bezier(.2,.8,.2,1) both}
@keyframes draw{from{stroke-dasharray:0 var(--C)}}
.donut-num{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:"Dela Gothic One";font-size:11cqw}
.donut-num small{font-size:.5em}
.tools{list-style:none;display:flex;gap:2cqw;justify-content:center;flex-wrap:wrap}
.tools li{background:#1e0c04;color:#ffd9c7;border-radius:10cqw;padding:1.2cqw 3.4cqw;font-weight:900;font-size:3.6cqw}
.tools em{font-style:normal;margin-left:1.4cqw;opacity:.7}
.trend{height:16cqw;width:100%}
.trend polyline{fill:none;stroke:#1e0c04;stroke-width:1.4;vector-effect:non-scaling-stroke}
.trend circle{fill:#1e0c04}

/* zenn */
.emoji{font-size:30cqw;line-height:1;margin-top:auto}
.t-white .sub{opacity:.75}

/* crossover */
.xchart{display:flex;align-items:flex-end;gap:1.2cqw;height:70cqw}
.xcol{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:1cqw}
.emojis{display:flex;flex-direction:column-reverse;align-items:center;gap:.4cqw;font-size:4.6cqw;line-height:1}
.emojis .plus{font-size:2.6cqw;font-weight:900;opacity:.8}
.slide.active .emojis span{animation:fadein .5s both;animation-delay:.6s}
.xcol .bar{width:100%;height:38cqw;background:#26a641;border-radius:1cqw}
.xcol .k{font-size:3cqw;font-weight:900;opacity:.7}
.legend{font-size:3.2cqw;font-weight:700;opacity:.8;display:flex;gap:2cqw;align-items:center}
.legend i.g{width:3cqw;height:3cqw;border-radius:.6cqw;background:#26a641;display:inline-block}
.legend span{margin-left:2cqw}

/* summary */
.card-top{display:flex;gap:3cqw;align-items:center}
.who{font-weight:900;font-size:5cqw}
.yr{font-size:3.4cqw;opacity:.75;letter-spacing:.08em;text-transform:uppercase}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2.4cqw}
.grid div{background:rgba(255,255,255,.1);backdrop-filter:blur(6px);border-radius:3cqw;padding:3.4cqw}
.grid dt{font-size:3.2cqw;font-weight:700;opacity:.75}
.grid dd{font-family:"Dela Gothic One";font-size:6.4cqw;margin-top:.6cqw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.grid dt{white-space:nowrap}
.actions{display:flex;gap:2cqw;position:relative;z-index:6}
.btn{flex:1;text-align:center;font:inherit;font-weight:900;font-size:3.8cqw;padding:3cqw;border-radius:10cqw;background:#fff;color:#0b0f14;text-decoration:none;border:0;cursor:pointer}
.btn.ghost{background:transparent;color:#fff;border:.4cqw solid rgba(255,255,255,.5)}
.brand{font-family:"Dela Gothic One";font-size:3.4cqw;opacity:.6;text-align:right}
.t-summary .sub{margin-top:0}

/* overview mode: ?all — every slide side by side, handy for screenshots */
body.all .stage{display:flex;flex-wrap:wrap;gap:24px;padding:24px;justify-content:center}
body.all .card{display:contents}
body.all .progress,body.all .nav{display:none}
body.all .frame{position:relative;width:360px;height:640px;container-type:size;border-radius:16px;overflow:hidden}
body.all .slide{visibility:visible;animation:none}
body.all .slide *{animation:none!important}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const JS = `
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const bars = [...document.querySelectorAll('.progress span')];
  const card = document.querySelector('.card');
  let i = 0;
  const countUp = (root) => root.querySelectorAll('.num').forEach((el) => {
    const to = Number(el.dataset.to) || 0;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 900);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))).toLocaleString('ja-JP');
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const show = (n) => {
    i = Math.max(0, Math.min(slides.length - 1, n));
    slides.forEach((s, k) => s.classList.toggle('active', k === i));
    bars.forEach((b, k) => { b.classList.toggle('done', k < i); b.classList.toggle('now', k === i); });
    card.style.color = getComputedStyle(slides[i]).color;
    countUp(slides[i]);
    history.replaceState(null, '', '#' + slides[i].dataset.id);
  };
  if (new URLSearchParams(location.search).has('all')) {
    document.body.classList.add('all');
    const stage = document.querySelector('.stage');
    slides.forEach((s) => { const f = document.createElement('div'); f.className = 'frame'; f.appendChild(s); stage.appendChild(f); });
    return;
  }
  document.querySelector('.nav.prev').onclick = () => show(i - 1);
  document.querySelector('.nav.next').onclick = () => show(i + 1);
  document.addEventListener('keydown', (e) => {
    if (['ArrowRight', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); show(i + 1); }
    if (e.key === 'ArrowLeft') show(i - 1);
  });
  document.querySelector('[data-action=restart]')?.addEventListener('click', () => show(0));
  const start = slides.findIndex((s) => '#' + s.dataset.id === location.hash);
  show(start > 0 ? start : 0);
})();
`;

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const argv = process.argv.slice(2);
  const file = argv.find((a) => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--narrative' && argv[argv.indexOf(a) - 1] !== '--out');
  const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
  if (!file) {
    console.log('Usage: node render.mjs <data.json> [--narrative narrative.json] [--out kotoshi.html]');
    process.exit(1);
  }
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const narrative = opt('--narrative') ? JSON.parse(readFileSync(opt('--narrative'), 'utf8')) : {};
  const out = opt('--out') || 'kotoshi.html';
  writeFileSync(out, renderHtml(data, narrative));
  console.log(`Saved ${out} (${buildSlides(data, narrative).length} slides)`);
}
