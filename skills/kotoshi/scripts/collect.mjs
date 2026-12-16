#!/usr/bin/env node
// Collect one year of GitHub (and optionally Zenn) activity into a JSON file.
//
//   node collect.mjs --github <login> [--zenn <username>] [--year 2026]
//                    [--tz Asia/Tokyo] [--out kotoshi-data.json]
//                    [--sample-repos 10] [--show-private]
//
// Token: GITHUB_TOKEN / GH_TOKEN, otherwise `gh auth token`.
// Nothing is sent anywhere except api.github.com and zenn.dev.

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import {
  aiSummary, bestDay, detectAi, growth, hourTotals, languageShares, longestStreak,
  maskRepo, monthTotals, persona, weekdayTotals, zennSummary,
} from './analyze.mjs';

function parseArgs(argv) {
  const args = { year: new Date().getFullYear(), sampleRepos: 10, out: 'kotoshi-data.json' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--github') args.github = next();
    else if (a === '--zenn') args.zenn = next();
    else if (a === '--year') args.year = Number(next());
    else if (a === '--tz') args.tz = next();
    else if (a === '--out') args.out = next();
    else if (a === '--sample-repos') args.sampleRepos = Number(next());
    else if (a === '--show-private') args.showPrivate = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  args.tz ||= Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return args;
}

function getToken() {
  const env = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (env) return env.trim();
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    throw new Error('No GitHub token. Set GITHUB_TOKEN or run `gh auth login`.');
  }
}

async function graphql(token, query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'kotoshi' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`GitHub API error: ${JSON.stringify(body.errors || body.message)}`);
  }
  return body.data;
}

const YEAR_QUERY = `
query($login:String!,$from:DateTime!,$to:DateTime!,$pfrom:DateTime!,$pto:DateTime!,$prs:String!,$merged:String!){
  viewer { login }
  user(login:$login){
    id login name avatarUrl url createdAt
    cur: contributionsCollection(from:$from, to:$to){
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      totalPullRequestReviewContributions totalRepositoryContributions restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      commitContributionsByRepository(maxRepositories:100){
        repository { nameWithOwner isPrivate url stargazerCount primaryLanguage { name color } }
        contributions { totalCount }
      }
    }
    prev: contributionsCollection(from:$pfrom, to:$pto){ contributionCalendar { totalContributions } }
    repositories(first:100, ownerAffiliations:OWNER, orderBy:{field:CREATED_AT, direction:DESC}){
      nodes { nameWithOwner isPrivate isFork createdAt stargazerCount description url primaryLanguage { name color } }
    }
  }
  prs: search(query:$prs, type:ISSUE){ issueCount }
  merged: search(query:$merged, type:ISSUE){ issueCount }
}`;

const HISTORY_QUERY = `
query($owner:String!,$name:String!,$uid:ID!,$since:GitTimestamp!,$until:GitTimestamp!,$after:String){
  repository(owner:$owner, name:$name){
    defaultBranchRef { target { ... on Commit {
      history(first:100, after:$after, author:{id:$uid}, since:$since, until:$until){
        pageInfo { hasNextPage endCursor }
        nodes { authoredDate message additions deletions }
      }
    } } }
  }
}`;

/** Commit timestamps (+ AI co-author flag) for the most active repos. Messages are not kept. */
async function sampleCommits(token, uid, repos, since, until, maxPagesPerRepo = 10) {
  const commits = [];
  for (const r of repos) {
    const [owner, name] = r.name.split('/');
    let after = null;
    for (let page = 0; page < maxPagesPerRepo; page++) {
      const data = await graphql(token, HISTORY_QUERY, { owner, name, uid, since, until, after });
      const h = data.repository?.defaultBranchRef?.target?.history;
      if (!h) break;
      for (const n of h.nodes) {
        commits.push({ date: n.authoredDate, ai: detectAi(n.message), additions: n.additions, deletions: n.deletions });
      }
      if (!h.pageInfo.hasNextPage) break;
      after = h.pageInfo.endCursor;
    }
  }
  return commits;
}

async function fetchZenn(username, year) {
  const headers = { 'User-Agent': 'kotoshi' };
  const userRes = await fetch(`https://zenn.dev/api/users/${encodeURIComponent(username)}`, { headers });
  if (!userRes.ok) throw new Error(`Zenn user not found: ${username}`);
  const { user } = await userRes.json();
  const articles = [];
  for (let page = 1; page <= 20; page++) {
    const res = await fetch(
      `https://zenn.dev/api/articles?username=${encodeURIComponent(username)}&order=latest&page=${page}`,
      { headers },
    );
    if (!res.ok) break;
    const body = await res.json();
    for (const a of body.articles) {
      articles.push({
        title: a.title, emoji: a.emoji, url: `https://zenn.dev${a.path}`, publishedAt: a.published_at,
        likes: a.liked_count, bookmarks: a.bookmarked_count ?? null, letters: a.body_letters_count, type: a.article_type,
      });
    }
    const oldest = body.articles.at(-1)?.published_at;
    if (!body.next_page || (oldest && oldest < `${year}-01-01`)) break;
  }
  return {
    username: user.username, name: user.name, avatarUrl: user.avatar_small_url, url: `https://zenn.dev/${user.username}`,
    followers: user.follower_count, ...zennSummary(articles, year),
  };
}

export async function collect(args) {
  const token = getToken();
  const { year, tz } = args;
  const now = new Date();
  const yearEnd = new Date(`${year}-12-31T23:59:59Z`);
  const to = (now < yearEnd ? now : yearEnd).toISOString();
  const from = `${year}-01-01T00:00:00Z`;
  const data = await graphql(token, YEAR_QUERY, {
    login: args.github, from, to,
    pfrom: `${year - 1}-01-01T00:00:00Z`, pto: `${year - 1}-12-31T23:59:59Z`,
    // PR totals both come from search so that merged <= opened always holds.
    prs: `author:${args.github} is:pr created:${year}-01-01..${year}-12-31`,
    merged: `author:${args.github} is:pr is:merged created:${year}-01-01..${year}-12-31`,
  });
  const u = data.user;
  if (!u) throw new Error(`GitHub user not found: ${args.github}`);
  const c = u.cur;

  const calendar = c.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount }))
    .filter((d) => d.date.startsWith(String(year)));

  const repos = c.commitContributionsByRepository
    .map((r) => ({
      name: r.repository.nameWithOwner, private: r.repository.isPrivate, url: r.repository.url,
      stars: r.repository.stargazerCount, language: r.repository.primaryLanguage, commits: r.contributions.totalCount,
    }))
    .sort((a, b) => b.commits - a.commits);

  const commits = await sampleCommits(token, u.id, repos.slice(0, args.sampleRepos), from, to);
  const weekdays = weekdayTotals(calendar);
  const hours = hourTotals(commits, tz);

  const newRepos = u.repositories.nodes
    .filter((r) => r.createdAt.startsWith(String(year)) && !r.isFork)
    .map((r) => ({
      name: r.nameWithOwner, private: r.isPrivate, createdAt: r.createdAt, stars: r.stargazerCount,
      description: r.description, url: r.url, language: r.primaryLanguage,
    }));

  const biggest = commits.reduce((b, x) => (!b || x.additions + x.deletions > b.additions + b.deletions ? x : b), null);

  const result = {
    meta: {
      tool: 'kotoshi', version: 1, year, tz, generatedAt: now.toISOString(), through: to.slice(0, 10),
      inProgress: now < yearEnd, isSelf: data.viewer.login.toLowerCase() === u.login.toLowerCase(),
      showPrivate: Boolean(args.showPrivate),
    },
    profile: { login: u.login, name: u.name, avatarUrl: u.avatarUrl, url: u.url, createdAt: u.createdAt },
    github: {
      totals: {
        contributions: c.contributionCalendar.totalContributions,
        previousYear: u.prev.contributionCalendar.totalContributions,
        growth: growth(c.contributionCalendar.totalContributions, u.prev.contributionCalendar.totalContributions),
        commits: c.totalCommitContributions,
        pullRequests: data.prs.issueCount,
        mergedPullRequests: data.merged.issueCount,
        issues: c.totalIssueContributions,
        reviews: c.totalPullRequestReviewContributions,
        reposContributed: repos.length,
        newRepos: newRepos.length,
        privateContributions: c.restrictedContributionsCount,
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
      topRepos: repos.slice(0, 5).map((r) => maskRepo(r, args.showPrivate)),
      languages: languageShares(repos).slice(0, 6),
      newRepos: newRepos.map((r) => maskRepo(r, args.showPrivate)),
      biggestCommit: biggest && { date: biggest.date, additions: biggest.additions, deletions: biggest.deletions },
      ai: aiSummary(commits, tz),
      sample: { repos: Math.min(args.sampleRepos, repos.length), commits: commits.length },
    },
    zenn: null,
  };

  if (args.zenn) {
    try {
      result.zenn = await fetchZenn(args.zenn, year);
    } catch (e) {
      // Zenn's API is unofficial; never let it break the GitHub highlight.
      result.zenn = { error: String(e.message || e) };
    }
  }
  return result;
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.github) {
    console.log('Usage: node collect.mjs --github <login> [--zenn <username>] [--year YYYY] [--tz Zone] [--out file] [--show-private]');
    process.exit(args.help ? 0 : 1);
  }
  collect(args)
    .then((r) => {
      writeFileSync(args.out, JSON.stringify(r, null, 2));
      const t = r.github.totals;
      console.log(`Saved ${args.out}: ${t.contributions} contributions, ${r.github.sample.commits} commits sampled` +
        (r.zenn ? (r.zenn.error ? `, Zenn skipped (${r.zenn.error})` : `, ${r.zenn.totals.articles} Zenn articles`) : ''));
    })
    .catch((e) => {
      console.error(e.message || e);
      process.exit(1);
    });
}
