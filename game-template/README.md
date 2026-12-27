# Game template for Dan's Launcher

This folder is the starting point for a new game.

1. Copy it to a new GitHub repo under `onmysignal`.
2. Edit `game.json` (`id`, `title`, `description`, `version`, art paths).
3. Put the playable files in this folder. HTML5 games use `"type": "web"` and `"entryPoint": "index.html"`.
4. Add the `CATALOG_TOKEN` secret to the game repo.
5. Push a version bump in `game.json` to `main`.

The reusable workflow packs the game, creates a GitHub Release, and asks Dan's Launcher to update `catalog.json`. The launcher picks the new game up automatically.
