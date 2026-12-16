---
name: kotoshi
description: >
  Build a Spotify-Wrapped-style "year in review" for a GitHub account (optionally
  with the person's Zenn articles): collects the year's contributions, streaks,
  busiest month and hour, top repos, languages, new repos, AI co-authored commit
  ratio and Zenn stats, then renders a story-style HTML slideshow with short
  captions. Trigger on: 今年のハイライト, 今年の振り返り, GitHub 振り返り, GitHub Wrapped,
  year in review, "<user> の今年をまとめて", "make my GitHub wrapped", kotoshi.
---

# kotoshi — your year on GitHub (and Zenn)

You turn one year of someone's GitHub activity (plus their Zenn articles, if they
have any) into a single HTML file of story slides, then open it for them.

Paths below are relative to this skill's directory (the folder holding this file).

## 1. Ask for the inputs (only what is missing)

- **GitHub username** — if the person says "me / 自分", use
  `gh api user --jq .login`.
- **Zenn username** — optional. Ask once: "Zenn のアカウントがあれば一緒に入れますか？"
  Skip the Zenn slides if they have none.
- **Year** — default: the current year. A year still in progress is fine; the
  slides say "as of <date>".

## 2. Collect

```bash
node scripts/collect.mjs --github <login> [--zenn <username>] [--year <YYYY>] --out kotoshi-<login>-<year>.json
```

- Needs Node 20+ and a GitHub token: `GITHUB_TOKEN`/`GH_TOKEN`, otherwise
  `gh auth token`. If neither works, ask the person to run `gh auth login`
  themselves; never ask them to paste a token into the chat.
- Private contributions only show up in full when the token belongs to the same
  account. If `meta.isSelf` is false, mention that the numbers are public-only.
- If the person has several `gh` accounts, `GH_TOKEN=$(gh auth token --user <login>)`
  picks the right one without switching.
- Private repository names are masked as "Private repository". Pass
  `--show-private` only when the person explicitly asks for real names.
- If `zenn.error` is set, tell them Zenn was skipped (its API is unofficial) and
  carry on.

## 3. Write the captions (this is your part)

Read the JSON and write `narrative.json` next to it: one short caption per
slide, in Japanese unless the person writes in another language.

Keys (omit any you have nothing good for; the renderer falls back to a plain
default): `total`, `heatmap`, `months`, `rhythm`, `streak`, `repos`,
`languages`, `collab`, `newrepos`, `ai`, `zenn`, `zenntop`, `crossover`, `summary`.

Rules:

- **Only state what the data shows.** Every number you mention must be in the
  JSON. Do not guess what a repo or article was about beyond its name/title.
- 1–2 sentences, at most about 45 characters in Japanese. Warm, a little
  playful, like a friend looking at their year with them. No emoji spam.
- Look for the story across slides, e.g. the busiest month on GitHub vs the
  busiest month on Zenn, a streak that sits inside the peak month, AI ratio
  rising over the year (`github.ai.byMonth`), weekend share
  (`github.persona.weekendShare`).
- `summary` is the closing line: a short send-off for next year.
- Never put private repo names or anything not in the JSON into captions.

## 4. Render and open

```bash
node scripts/render.mjs kotoshi-<login>-<year>.json --narrative narrative.json --out kotoshi-<login>-<year>.html
```

Open the file (`start` on Windows, `open` on macOS, `xdg-open` on Linux) and
tell the person:

- tap / → / Space to go forward, ← to go back;
- add `?all` to the URL to see every slide side by side (handy for screenshots);
- the file is self-contained and stays on their machine until they share it.

Finish with 3–4 highlights in chat (persona, total, best day, top language),
using the same numbers as the slides.

## Data notes (for answering questions)

- Contributions, calendar, streaks, months and weekdays come from GitHub's
  contribution calendar (the same data as the profile graph).
- Commit hours and the AI ratio come from commits on the default branch of the
  top 10 repositories (`github.sample`); AI is detected from `Co-Authored-By`
  trailers (Claude, Copilot, Codex, Cursor, Gemini, Devin) and the
  "Generated with Claude Code" footer. Commit messages are not saved.
- Languages are the primary language of each repo, weighted by commits.
- Zenn data comes from `zenn.dev/api` (unofficial): published date, likes,
  character count and emoji for each article.
