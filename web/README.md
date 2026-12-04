# Jotto

The classic word deduction game. Solo, vs CPU, pass-and-play, and online.
Two themes: **Workshop** (Vienna Secession, brass typewriter keys, needle dials)
and **Modern** (flat, newspaper-game style). Both have light and dark modes.

## Stack

- Vite + TypeScript, no framework. About 59 KB gzipped, mostly the word list.
- One Vercel Function, `api/room.ts`, for online rooms.
- Upstash Redis holds online games. Nothing else needs a server.

```
index.html
src/
  main.ts            mounts views, keyboard input, theme
  state/store.ts     the single state object + render batching
  state/game.ts      every game action (typing, scoring, CPU turns, online)
  core/solver.ts     CPU opponent
  core/audio.ts      Web Audio effects (replaces Howler)
  core/storage.ts    stats/settings in localStorage
  net/online.ts      API client + 2s polling
  ui/*.ts            board, keyboard, gauges, panels, screens, confetti
  styles/            base.css (layout), workshop.css, modern.css
shared/              dictionary + rules, used by browser and API
api/room.ts          online rooms (create, join, lock word, guess, state)
tests/               rules, CPU, and a full online game against the API
```

## Local development

```
npm install
npm run dev:api   # local API on :8787, in-memory rooms
npm run dev       # site on :5173, proxies /api to the local API
npm test
```

## Deploy to Vercel

1. Import this folder as a Vercel project (framework: Vite). Or run `npx vercel` here.
2. Connect Upstash Redis to the project: Vercel dashboard → Storage → Upstash Redis →
   Connect to project. That sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
   Until it's connected, solo / CPU / pass-and-play work and online play shows a
   "needs Upstash Redis" error.
3. Redeploy so the function picks up the new env vars.
4. When happy, point jotto.fun at the project (Domains tab) and retire the EC2 box.

## Online rules

Each player picks a word for the other. The server keeps both words and scores
every guess, so nobody can read the answer from devtools. Each side plays at its
own pace, live or over days. Fewer guesses wins; if neither solves it, the
closest best guess wins. Rooms expire after two weeks.
