# Dan's Launcher

Dan's Launcher is a Windows x64 desktop app that keeps a library of games up to date. When a game is published to the catalog, the launcher adds it automatically, downloads it in the background, and installs updates without an Update button.

Owner: Den Chew (GitHub [onmysignal](https://github.com/onmysignal)).

The catalog and release URLs live in one file, [`launcher.config.json`](launcher.config.json):

- Catalog: `https://raw.githubusercontent.com/onmysignal/dans-launcher/main/catalog.json`
- Launcher releases: `https://github.com/onmysignal/dans-launcher/releases`

Change those URLs in that file if the repo ever moves.

## What you get

- A launcher window with **Play** and **All games**, a launcher-update pill, and Settings.
- Automatic game installs and updates: download, SHA-256 check, versioned folder, atomic swap, previous version kept for rollback.
- Updates wait until a running game exits.
- Save data lives outside install folders.
- HTML5 games run offline in a launcher window. Windows `.exe` games launch from their install folder.
- GitHub Actions builds the Windows installer and publishes launcher releases.
- A game template, a reusable publish workflow, and `scripts/publish-game.js` for bots.

## Try it on this machine before GitHub is set up

You need Node.js 22.

```bash
npm install
npm test
npm start
```

`npm start` packs the sample game **Star Catcher**, opens Dan's Launcher in local mode, and installs the sample from disk. GitHub is not required for this demo.

## Install and run on Windows

After this repo is on GitHub and a launcher release exists:

1. Open [the latest release](https://github.com/onmysignal/dans-launcher/releases/latest).
2. Download `DansLauncher-Setup-0.1.0.exe` (the version number changes with each release).
3. Run the installer. Windows may say it protected your PC because the app is not code-signed. If you trust the build, choose **More info**, then **Run anyway**.
4. Start **Dan's Launcher**. Games from the catalog appear and install on their own. Press **Play**.

Games and saves go to `%LOCALAPPDATA%\Dans Launcher\`:

- `library\<game-id>\versions\<version>\` — installed builds
- `saves\<game-id>\` — save data, kept when a game updates

The launcher checks the catalog on start and every three minutes.

## Move this repo to GitHub `onmysignal/dans-launcher`

The public GitHub repo already exists and currently holds only a short README. After this code is ready:

1. On the machine that has this project, add the GitHub remote and push `main`:

   ```bash
   git remote add github https://github.com/onmysignal/dans-launcher.git
   git push github main
   ```

   If GitHub already has the placeholder README, pull or replace that first commit so `main` contains this project.

2. Confirm these files are on `main`:
   - `catalog.json`
   - `launcher.config.json`
   - `.github/workflows/release-launcher.yml`
   - `.github/workflows/catalog-update.yml`
   - `.github/workflows/publish-game.yml`

3. Confirm the catalog URL opens in a browser:
   `https://raw.githubusercontent.com/onmysignal/dans-launcher/main/catalog.json`

## One-time GitHub setup

### 1. Allow GitHub Actions to publish launcher releases

In `onmysignal/dans-launcher`:

1. Open **Settings → Actions → General**.
2. Under **Workflow permissions**, choose **Read and write permissions**.
3. Save.

The release workflow uses the built-in `GITHUB_TOKEN` to attach the Windows installer to a GitHub Release. No extra secret is required for launcher builds.

### 2. Create the first launcher release

From a clone of `onmysignal/dans-launcher`:

```bash
git tag v0.1.0
git push github v0.1.0
```

GitHub Actions builds `DansLauncher-Setup-0.1.0.exe` on `windows-latest` and publishes it. Later launcher versions use the same pattern: bump `version` in `package.json`, commit, tag `vX.Y.Z`, and push the tag. Installed launchers download the new release from GitHub.

### 3. Create `CATALOG_TOKEN`

Game repos need a token that can tell `onmysignal/dans-launcher` to update `catalog.json`.

Create a **fine-grained personal access token**:

1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Resource owner: `onmysignal`.
3. Repository access: **Only select repositories** → `onmysignal/dans-launcher`.
4. Permissions:
   - **Contents: Read and write** — required to create a `repository_dispatch` event on `dans-launcher`. GitHub documents this endpoint as needing Contents write for fine-grained tokens.
   - **Metadata: Read-only** — added automatically.
5. Create the token and copy it once.

If you use a classic token instead, give it the `repo` scope (`public_repo` is enough while `dans-launcher` is public). Fine-grained is preferred.

Do **not** put this token in source code.

### 4. Add `CATALOG_TOKEN` to each game repo

For every game repo under `onmysignal`:

1. Open **Settings → Secrets and variables → Actions**.
2. Create a repository secret named `CATALOG_TOKEN`.
3. Paste the token.

The game workflow uses:

- `GITHUB_TOKEN` (automatic) with **Contents: write** to create the game's GitHub Release and upload the zip.
- `CATALOG_TOKEN` to send `repository_dispatch` to `onmysignal/dans-launcher`.

`dans-launcher` then runs `.github/workflows/catalog-update.yml`, which commits the new catalog entry with its own `GITHUB_TOKEN`. That is why launcher **Workflow permissions** must be read and write.

## How new games get added

1. Create a public repo under `onmysignal`, for example `onmysignal/my-game`.
2. Copy `game-template/` into that repo.
3. Edit `game.json`. Keep `"type": "web"` for new bot-made HTML5 games.
4. Add thumbnail and hero art.
5. Add the `CATALOG_TOKEN` secret.
6. Push to `main` with a new `version` in `game.json`.

The reusable workflow packs the game, creates release `vX.Y.Z`, and asks Dan's Launcher to update the catalog. The launcher sees the new game on its next catalog check.

To publish from a bot without waiting for Actions:

```bash
node scripts/publish-game.js publish --game-dir path/to/game --local
```

That packs the game and updates the local `catalog.json`. After GitHub is set up:

```bash
set GITHUB_TOKEN=...
set CATALOG_TOKEN=...
set GITHUB_REPOSITORY=onmysignal/my-game
node scripts/publish-game.js publish --game-dir path/to/game
```

On macOS or Linux use `export` instead of `set`.

## Update a game

Change the game files, bump `version` in `game.json`, and push to `main`. The launcher downloads the new zip, checks the hash, and swaps versions after the game is closed. The previous version stays on disk so **Play → Roll back to previous version** can restore it.

## Project layout

| Path | Purpose |
| --- | --- |
| `launcher.config.json` | Catalog and GitHub Release URLs |
| `catalog.json` | Public list of games |
| `src/main` | Electron main process |
| `src/core` | Catalog, versions, download, install, rollback |
| `src/renderer` | Launcher UI |
| `games/star-catcher` | Sample HTML5 game |
| `game-template` | Starting files for a new game repo |
| `scripts/publish-game.js` | Pack and publish CLI |
| `.github/workflows` | Tests, launcher releases, catalog updates, reusable game publish |

## Tests

```bash
npm test
```

The tests cover catalog parsing, version comparison, and download / verify / install / rollback, including the case where a game is still running.

## Limitations

- The Windows installer is unsigned, so SmartScreen may warn on first run.
- Until `onmysignal/dans-launcher` contains this code and a release, the packaged app cannot fetch the public catalog or self-update. Use `npm start` for the local demo.
- Game self-updates need each game repo to publish GitHub Releases and hold `CATALOG_TOKEN`.
- HTML5 games run in a launcher window. `.exe` games must be Windows x64 builds.
- The launcher keeps the current version and one previous version of each game.
