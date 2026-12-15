# Holotable Wiki

Unofficial community wiki for Star Wars: Galaxy of Heroes. A static site with no build framework and no server.

Live site: https://actiari.github.io/holotable-wiki/

## Run locally

    python -m http.server 8000

Then open http://localhost:8000.

## Update after a game patch

1. Clone https://github.com/swgoh-utils/gamedata next to this folder.
2. `node --max-old-space-size=8192 scripts/build.js ../gamedata`
3. Start [swgoh-ae2](https://github.com/swgoh-utils/swgoh-ae2) locally, then run
   `python scripts/fetch_icons.py <assetVersion> http://127.0.0.1:8123`
   (`assetVersion` is in gamedata's `meta.json`). Needs Pillow. Only new icons are downloaded.
4. Commit `data/` and `img/`.

The build replaces `data/`, so run step 3 again to recreate `data/missing-icons.json`.

## Edit articles

Guides are in `content/`, unit notes in `content/units/<ID>.md`. See `content/contributing.md`.

## Legal

Fan project, not affiliated with Electronic Arts, Capital Games or Lucasfilm. Game text and images belong to their owners.
