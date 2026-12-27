# Instructions for coding agents

This repo is Dan's Launcher. Future agents will usually be asked to **create a new game** or **publish an update** so it appears in the launcher. Follow this file exactly.

## Defaults

- Launcher repo: `onmysignal/dans-launcher`
- Catalog URL: `https://raw.githubusercontent.com/onmysignal/dans-launcher/main/catalog.json`
- URL config: `launcher.config.json` only. Do not hard-code catalog or release URLs anywhere else.
- New bot-made games default to HTML5: `"type": "web"`, `"entryPoint": "index.html"`.
- Each game lives in its **own** GitHub repo under `onmysignal`.
- Game id: lowercase letters, numbers, and hyphens, for example `star-catcher`.

## Create a new game

1. Copy `game-template/` into a new repo named after the game, for example `onmysignal/comet-dash`.
2. Edit `game.json`:
   - `id`, `title`, `description`
   - `type`: `web` unless the game is a Windows `.exe`
   - `entryPoint`: `index.html` for web games, or the `.exe` path for native games
   - `version`: start at `0.1.0`
   - `releaseDate`: `YYYY-MM-DD`
   - `patchNotes`: short player-facing notes, one item per line
   - `thumbnail` and `hero`: paths to PNG art
   - `repo`: `onmysignal/<game-repo>`
3. Build the game so it runs **offline**. Do not load scripts, fonts, or images from the network.
4. Keep saves in `localStorage` or `window.DansLauncher.writeSave(name, text)`. The launcher stores those outside the install folder.
5. Add `art/thumbnail.png` (about 256×256) and `art/hero.png` (about 1600×900).
6. Keep `.github/workflows/publish.yml` from the template. It calls the reusable workflow in `onmysignal/dans-launcher`.
7. Make sure the game repo has the Actions secret `CATALOG_TOKEN`. If you cannot create secrets, stop and tell Den that `CATALOG_TOKEN` is missing. Do not invent a token.
8. Commit and push to `main`.

A version that has never been released is published when `game.json` is on `main`. The workflow:

1. Packs the game folder into `<id>-<version>.zip`
2. Creates GitHub Release `v<version>`
3. Sends `repository_dispatch` (`catalog-update`) to `onmysignal/dans-launcher`
4. The launcher repo commits the new `catalog.json`

Dan's Launcher fetches that catalog on start and every few minutes. The new game appears automatically. There is no Update button.

## Publish an update

1. Change the game files.
2. Bump `version` in `game.json`. The workflow skips a version that already has a GitHub Release, so the version **must** change.
3. Update `releaseDate` and `patchNotes`.
4. Push to `main`.

You can bump from the launcher repo with:

```bash
node scripts/publish-game.js bump --game-dir path/to/game patch
```

## Publish from a bot without GitHub Actions

Local catalog update, no GitHub:

```bash
node scripts/publish-game.js publish --game-dir path/to/game --local --out dist/local-cdn
```

Real GitHub publish, after `CATALOG_TOKEN` exists:

```bash
export GITHUB_TOKEN=...
export CATALOG_TOKEN=...
export GITHUB_REPOSITORY=onmysignal/<game-repo>
node scripts/publish-game.js publish --game-dir path/to/game
```

Required `game.json` fields for the catalog entry: `id`, `title`, `description`, `thumbnail`, `hero`, `latestVersion` (from `version`), `downloadUrl`, `sha256`, `size`, `entryPoint`, `type`, `releaseDate`, `patchNotes`.

## Token permissions

`CATALOG_TOKEN` is a fine-grained PAT owned by `onmysignal`:

- Repository access: `onmysignal/dans-launcher`
- **Contents: Read and write** (needed for `repository_dispatch`)
- **Metadata: Read-only**

The game repo's automatic `GITHUB_TOKEN` needs **Contents: write** so the workflow can create the game release. The reusable workflow already sets that.

`dans-launcher` Actions must be allowed to write repository contents so `catalog-update.yml` can commit `catalog.json`.

## Launcher rules you must not break

- Do not add an Update button for games. Downloads and installs stay automatic.
- Verify `sha256` before install.
- Install into `library/<id>/versions/<version>/` and swap by rewriting `current.json`.
- Keep the previous version for rollback.
- If the game is running, download and stage the update, then apply it after the game exits.
- Keep saves in `saves/<id>/`, never inside a version folder.
- Fetch the catalog on start and every few minutes (`catalogPollIntervalMs` in `launcher.config.json`).

## Launcher release

Bump `version` in `package.json`, commit, tag `vX.Y.Z`, and push the tag. `.github/workflows/release-launcher.yml` builds the Windows x64 installer on GitHub Actions.

## Tests

Run `npm test` after catalog, version, or install changes. Those tests must pass.
