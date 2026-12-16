// Pure functions that turn raw GitHub / Zenn data into highlight stats.
// No I/O here so everything is unit-testable.

export const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'];

/** Longest run of consecutive days with at least one contribution. */
export function longestStreak(calendar) {
  let best = { length: 0, start: null, end: null };
  let cur = 0;
  let curStart = null;
  for (const d of calendar) {
    if (d.count > 0) {
      if (cur === 0) curStart = d.date;
      cur += 1;
      if (cur > best.length) best = { length: cur, start: curStart, end: d.date };
    } else {
      cur = 0;
    }
  }
  return best;
}

export function bestDay(calendar) {
  let best = null;
  for (const d of calendar) if (!best || d.count > best.count) best = d;
  return best && best.count > 0 ? best : null;
}

export function monthTotals(calendar) {
  const m = new Array(12).fill(0);
  for (const d of calendar) m[Number(d.date.slice(5, 7)) - 1] += d.count;
  return m;
}

export function weekdayTotals(calendar) {
  const w = new Array(7).fill(0);
  for (const d of calendar) w[new Date(`${d.date}T00:00:00Z`).getUTCDay()] += d.count;
  return w;
}

/** Hour (0-23) and weekday (0-6) of an ISO timestamp in the given IANA time zone. */
export function localParts(iso, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    hourCycle: 'h23',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return {
    hour: Number(get('hour')) % 24,
    weekday: wd,
    date: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

export function hourTotals(commits, timeZone) {
  const h = new Array(24).fill(0);
  for (const c of commits) h[localParts(c.date, timeZone).hour] += 1;
  return h;
}

const AI_PATTERNS = [
  ['Claude', /co-authored-by:[^\n]*claude|generated with \[claude code\]/i],
  ['Copilot', /co-authored-by:[^\n]*copilot/i],
  ['Codex', /co-authored-by:[^\n]*codex/i],
  ['Cursor', /co-authored-by:[^\n]*cursor/i],
  ['Gemini', /co-authored-by:[^\n]*gemini/i],
  ['Devin', /co-authored-by:[^\n]*devin/i],
];

/** Which AI tool (if any) is credited in a commit message. */
export function detectAi(message) {
  if (!message) return null;
  for (const [name, re] of AI_PATTERNS) if (re.test(message)) return name;
  return null;
}

export function aiSummary(commits, timeZone) {
  const byTool = {};
  const total = new Array(12).fill(0);
  const ai = new Array(12).fill(0);
  let coauthored = 0;
  for (const c of commits) {
    const month = Number(localParts(c.date, timeZone).date.slice(5, 7)) - 1;
    total[month] += 1;
    if (c.ai) {
      coauthored += 1;
      ai[month] += 1;
      byTool[c.ai] = (byTool[c.ai] || 0) + 1;
    }
  }
  return {
    sampled: commits.length,
    coauthored,
    ratio: commits.length ? coauthored / commits.length : 0,
    byTool,
    byMonth: total.map((t, i) => (t ? ai[i] / t : null)),
  };
}

function timeType(hour) {
  if (hour >= 5 && hour <= 10) return { key: 'morning', label: '朝型' };
  if (hour >= 11 && hour <= 16) return { key: 'day', label: '昼型' };
  if (hour >= 17 && hour <= 20) return { key: 'evening', label: '夕方型' };
  if (hour >= 21 || hour <= 1) return { key: 'night', label: '夜型' };
  return { key: 'midnight', label: '深夜型' };
}

const argmax = (arr) => arr.reduce((bi, v, i) => (v > arr[bi] ? i : bi), 0);

/** A playful "developer type" from when someone commits. */
export function persona(weekdays, hours) {
  const total = weekdays.reduce((a, b) => a + b, 0);
  const weekend = weekdays[0] + weekdays[6];
  const peakDay = argmax(weekdays);
  const hasHours = hours.some((v) => v > 0);
  const peakHour = hasHours ? argmax(hours) : null;
  const tt = hasHours ? timeType(peakHour) : null;
  const weekendWarrior = total > 0 && weekend / total >= 0.4;
  const title = weekendWarrior
    ? `週末${tt ? tt.label : ''}クリエイター`
    : `${WEEKDAYS_JA[peakDay]}曜の${tt ? tt.label : ''}エンジニア`;
  return {
    title,
    peakDay,
    peakHour,
    timeType: tt?.key ?? null,
    weekendShare: total ? weekend / total : 0,
  };
}

/** Commit-weighted share of primary languages. */
export function languageShares(repos) {
  const by = new Map();
  let total = 0;
  for (const r of repos) {
    if (!r.language) continue;
    const cur = by.get(r.language.name) || { name: r.language.name, color: r.language.color, commits: 0 };
    cur.commits += r.commits;
    by.set(r.language.name, cur);
    total += r.commits;
  }
  return [...by.values()]
    .sort((a, b) => b.commits - a.commits)
    .map((l) => ({ ...l, share: total ? l.commits / total : 0 }));
}

export const PRIVATE_LABEL = 'Private repository';

/** Hide private repository names unless the user explicitly opts in. */
export function maskRepo(repo, showPrivate) {
  if (!repo.private || showPrivate) return repo;
  return { ...repo, name: PRIVATE_LABEL, url: null, description: null };
}

export function zennSummary(articles, year) {
  const inYear = articles.filter((a) => a.publishedAt && a.publishedAt.startsWith(String(year)));
  const months = new Array(12).fill(0);
  for (const a of inYear) months[Number(a.publishedAt.slice(5, 7)) - 1] += 1;
  const likes = inYear.reduce((s, a) => s + (a.likes || 0), 0);
  const letters = inYear.reduce((s, a) => s + (a.letters || 0), 0);
  const top = [...inYear].sort((a, b) => b.likes - a.likes)[0] || null;
  return {
    articles: inYear.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt)),
    totals: { articles: inYear.length, likes, letters },
    topArticle: top,
    months,
    // A Japanese paperback is roughly 100,000 characters.
    paperbacks: letters / 100000,
  };
}

/** Percent change vs last year, or null when last year had nothing to compare. */
export function growth(current, previous) {
  if (!previous) return null;
  return (current - previous) / previous;
}
