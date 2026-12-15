# Holotable Wiki

Unofficial community wiki for Star Wars: Galaxy of Heroes. A static site with no build framework and no server.

Live site: https://actiari.github.io/holotable-wiki/

## Run locally

    python -m http.server 8000

Then open http://localhost:8000.

## Game data updates

A GitHub Actions workflow, [update-data.yml](.github/workflows/update-data.yml), runs twice a day. It compares the latest commit of
[swgoh-utils/gamedata](https://github.com/swgoh-utils/gamedata) with the commit recorded in `data/index.json`. When they differ it rebuilds
`data/` with `scripts/build.js`, checks the result with `scripts/check-data.js` and commits it to `main`. GitHub Pages then publishes the commit.
The check stops the update, and nothing is committed, when the build has far fewer units than before or when a file listed in the index is missing.
The commit message says which units were added or removed.

To run it yourself, open the Actions tab, choose "Update game data" and select Run workflow. "Dry run" builds and checks without committing,
and "Force" rebuilds even when the game data has not changed.

GitHub turns off scheduled workflows in a public repository after 60 days without activity. If that happens, enable the workflow again from the Actions tab.

### Icons

The workflow does not download icons. A unit that is new in an update shows a plain placeholder until its icons are added:

1. Start [swgoh-ae2](https://github.com/swgoh-utils/swgoh-ae2) locally.
2. Run `python scripts/fetch_icons.py <assetVersion> http://127.0.0.1:8123`. The `assetVersion` is in gamedata's `meta.json`.
   It needs Pillow, downloads only the icons that are new and updates `data/missing-icons.json`.
3. Commit `img/` and `data/missing-icons.json`.

### Building by hand

1. Clone https://github.com/swgoh-utils/gamedata next to this folder.
2. Run `node --max-old-space-size=8192 scripts/build.js ../gamedata`. The build replaces `data/`, and it lists the icons without an image in `data/missing-icons.json`.
3. Run `node scripts/check-data.js`.
4. Commit `data/`.

## Edit articles

Guides are in `content/`, unit notes in `content/units/<ID>.md`. See `content/contributing.md`.

## Legal

Fan project, not affiliated with Electronic Arts, Capital Games or Lucasfilm. Game text and images belong to their owners.
