// A fictional user's year, built deterministically for tests and the demo page.
import {
  aiSummary, bestDay, hourTotals, languageShares, longestStreak, maskRepo, monthTotals, persona, weekdayTotals, zennSummary,
} from '../skills/kotoshi/scripts/analyze.mjs';

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

export function makeFixture({ zenn = true, year = 2026 } = {}) {
  const r = rng(42);
  const calendar = [];
  for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d.setUTCDate(d.getUTCDate() + 1)) {
    const m = d.getUTCMonth();
    const busy = [0.2, 0.3, 0.5, 0.6, 0.7, 0.9, 0.8, 0.4, 0.6, 0.7, 0.5, 0.6][m];
    const count = r() < busy ? Math.floor(r() * 12 * busy) + 1 : 0;
    calendar.push({ date: d.toISOString().slice(0, 10), count });
  }
  const commits = Array.from({ length: 300 }, (_, i) => {
    const day = calendar[Math.floor(r() * calendar.length)].date;
    const hour = [10, 14, 21, 22, 23, 1][i % 6];
    return {
      date: new Date(`${day}T${String(hour).padStart(2, '0')}:15:00+09:00`).toISOString(),
      ai: i % 3 === 0 ? 'Claude' : i % 7 === 0 ? 'Copilot' : null,
      additions: 10 + i, deletions: i % 9,
    };
  });
  const lang = (name, color) => ({ name, color });
  const repos = [
    { name: 'octo-sample/pixel-garden', private: false, url: 'https://github.com/octo-sample/pixel-garden', stars: 128, language: lang('TypeScript', '#3178c6'), commits: 220 },
    { name: 'octo-sample/secret-plans', private: true, url: 'https://github.com/octo-sample/secret-plans', stars: 0, language: lang('Go', '#00ADD8'), commits: 140 },
    { name: 'octo-sample/dotfiles', private: false, url: 'https://github.com/octo-sample/dotfiles', stars: 12, language: lang('Shell', '#89e051'), commits: 90 },
    { name: 'octo-sample/rust-ray', private: false, url: 'https://github.com/octo-sample/rust-ray', stars: 40, language: lang('Rust', '#dea584'), commits: 70 },
    { name: 'octo-sample/notes', private: false, url: 'https://github.com/octo-sample/notes', stars: 3, language: null, commits: 30 },
  ];
  const tz = 'Asia/Tokyo';
  const hours = hourTotals(commits, tz);
  const weekdays = weekdayTotals(calendar);
  const total = calendar.reduce((s, d) => s + d.count, 0);
  const articles = [
    ['個人開発で <script> を書かずにアニメーションする', '🎨', `${year}-03-10`, 120, 8000],
    ['Rust でレイトレーサーを一から書いた', '🦀', `${year}-06-02`, 340, 15000],
    ['dotfiles を 10 年育てて分かったこと', '🛠️', `${year}-06-20`, 45, 6000],
    ['TypeScript の型パズル入門', '🧩', `${year}-09-14`, 88, 9000],
    ['去年の記事', '📦', `${year - 1}-12-01`, 999, 1000],
  ].map(([title, emoji, d, likes, letters]) => ({
    title, emoji, url: 'https://zenn.dev/octo_sample/articles/x', publishedAt: `${d}T09:00:00.000+09:00`, likes, letters, type: 'tech',
  }));
  return {
    meta: { tool: 'kotoshi', version: 1, year, tz, generatedAt: `${year}-12-31T00:00:00Z`, through: `${year}-12-31`, inProgress: false, isSelf: true, showPrivate: false },
    profile: { login: 'octo-sample', name: 'Octo Sample', avatarUrl: null, url: 'https://github.com/octo-sample', createdAt: '2019-04-01T00:00:00Z' },
    github: {
      totals: {
        contributions: total, previousYear: Math.round(total * 0.7), growth: 0.43, commits: Math.round(total * 0.6),
        pullRequests: 64, mergedPullRequests: 58, issues: 12, reviews: 31, reposContributed: repos.length, newRepos: 3, privateContributions: 40,
      },
      calendar,
      bestDay: bestDay(calendar),
      longestStreak: longestStreak(calendar),
      activeDays: calendar.filter((d) => d.count > 0).length,
      days: calendar.length,
      months: monthTotals(calendar),
      weekdays,
      hours,
      persona: persona(weekdays, hours),
      topRepos: repos.map((x) => maskRepo(x, false)),
      languages: languageShares(repos),
      newRepos: [
        { name: 'octo-sample/rust-ray', private: false, createdAt: `${year}-05-01T00:00:00Z`, stars: 40, description: null, url: null, language: null },
        { name: 'octo-sample/pixel-garden', private: false, createdAt: `${year}-02-01T00:00:00Z`, stars: 128, description: null, url: null, language: null },
        maskRepo({ name: 'octo-sample/secret-plans', private: true, createdAt: `${year}-08-01T00:00:00Z`, stars: 0, description: 'top secret', url: 'x', language: null }, false),
      ],
      biggestCommit: { date: commits[0].date, additions: 1200, deletions: 30 },
      ai: aiSummary(commits, tz),
      sample: { repos: 5, commits: commits.length },
    },
    zenn: zenn
      ? { username: 'octo_sample', name: 'Octo', avatarUrl: null, url: 'https://zenn.dev/octo_sample', followers: 10, ...zennSummary(articles, year) }
      : null,
  };
}
