# Pocket Market Rush

An original mobile-first HTML5 arcade game prepared for a future YouTube Playables submission.

## Run locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run package:playable
```

The playable ZIP is generated as `pocket-market-rush-playable.zip`.

## Public hosting

The `docs/` folder contains the built playable for GitHub Pages. In GitHub, set Pages to deploy from the `main` branch and `/docs` folder.

## YouTube Playables readiness notes

- Original code and procedural art only. No copied characters, brands, music, or third-party game assets.
- No external links or off-platform prompts inside gameplay.
- No personal data collection, tracking, account login, or analytics.
- Includes the official YouTube Playables SDK script before game code in `index.html`.
- Calls `ytgame.game.firstFrameReady()` before `ytgame.game.gameReady()`.
- Uses `ytgame.game.loadData()` / `saveData()` when available and falls back to `localStorage` locally.
- Uses `ytgame.engagement.sendScore()` for the single high score dimension.

Before public submission, validate with the YouTube Playables Test Suite after you have developer access.
