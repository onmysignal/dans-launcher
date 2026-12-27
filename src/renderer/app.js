'use strict';

const els = {
  heroBg: document.getElementById('heroBg'),
  thumbStrip: document.getElementById('thumbStrip'),
  playView: document.getElementById('playView'),
  allView: document.getElementById('allView'),
  tabPlay: document.getElementById('tabPlay'),
  tabAll: document.getElementById('tabAll'),
  gameTitle: document.getElementById('gameTitle'),
  gameDescription: document.getElementById('gameDescription'),
  playBtn: document.getElementById('playBtn'),
  playMore: document.getElementById('playMore'),
  playMenu: document.getElementById('playMenu'),
  playPreviousBtn: document.getElementById('playPreviousBtn'),
  rollbackBtn: document.getElementById('rollbackBtn'),
  folderBtn: document.getElementById('folderBtn'),
  statusLine: document.getElementById('statusLine'),
  statusSub: document.getElementById('statusSub'),
  notesTitle: document.getElementById('notesTitle'),
  notesList: document.getElementById('notesList'),
  fullNotesBtn: document.getElementById('fullNotesBtn'),
  buildsList: document.getElementById('buildsList'),
  allGrid: document.getElementById('allGrid'),
  updatePillText: document.getElementById('updatePillText'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsOverlay: document.getElementById('settingsOverlay'),
  settingsList: document.getElementById('settingsList'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  refreshBtn: document.getElementById('refreshBtn'),
  notesOverlay: document.getElementById('notesOverlay'),
  fullNotesTitle: document.getElementById('fullNotesTitle'),
  fullNotesBody: document.getElementById('fullNotesBody'),
  closeNotesBtn: document.getElementById('closeNotesBtn'),
};

let state = null;
let tab = 'play';

function selectedGame() {
  if (!state) return null;
  return state.games.find((game) => game.id === state.selectedGameId) || state.games[0] || null;
}

function noteLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*]\s*/, '').trim())
    .filter(Boolean);
}

function playLabel(game) {
  if (!game) return 'Play';
  if (game.running) return 'Playing';
  if (game.status === 'downloading') {
    const progress = game.progress || {};
    if (progress.total) {
      const pct = Math.max(1, Math.round((progress.received / progress.total) * 100));
      return `Downloading ${pct}%`;
    }
    return 'Downloading';
  }
  if (game.status === 'pending') return 'Play';
  if (game.status === 'error') return 'Retry';
  if (game.status === 'missing') return 'Preparing';
  return 'Play';
}

function renderThumbs() {
  els.thumbStrip.innerHTML = '';
  for (const game of state.games) {
    const button = document.createElement('button');
    button.className = `thumb${game.id === state.selectedGameId ? ' active' : ''}`;
    button.title = game.title;
    const img = document.createElement('img');
    img.src = game.thumbnail;
    img.alt = game.title;
    button.appendChild(img);
    button.addEventListener('click', () => window.dansLauncher.selectGame(game.id));
    els.thumbStrip.appendChild(button);
  }
}

function renderPlay() {
  const game = selectedGame();
  if (!game) {
    els.gameTitle.textContent = 'No games yet';
    els.gameDescription.textContent = state.catalogError || 'Publish a game to the catalog and it will appear here.';
    els.playBtn.disabled = true;
    return;
  }

  els.heroBg.style.backgroundImage = `url("${game.hero}")`;
  els.gameTitle.textContent = game.title;
  els.gameDescription.textContent = game.description;
  els.playBtn.textContent = playLabel(game);
  els.playBtn.disabled = game.status === 'downloading' || game.status === 'missing';
  els.playMore.disabled = els.playBtn.disabled;
  els.playPreviousBtn.disabled = !game.previousVersion;
  els.rollbackBtn.disabled = !game.previousVersion || game.running;
  els.statusLine.textContent = game.versionLine;
  els.statusLine.classList.toggle('error', game.status === 'error');

  if (game.status === 'pending') {
    els.statusSub.textContent = `Version ${game.pendingVersion} is ready and will install after this game closes.`;
  } else if (game.status === 'error') {
    els.statusSub.textContent = game.error;
  } else if (game.status === 'downloading') {
    els.statusSub.textContent = 'The launcher is downloading and verifying this game in the background.';
  } else if (state.catalogError) {
    els.statusSub.textContent = state.catalogError;
  } else {
    els.statusSub.textContent = game.installedVersion
      ? `The latest build is ${game.latestVersion}.`
      : 'This game will install automatically.';
  }

  els.notesTitle.textContent = `What's new in ${game.latestVersion}`;
  els.notesList.innerHTML = '';
  for (const line of noteLines(game.patchNotes).slice(0, 4)) {
    const item = document.createElement('li');
    item.textContent = line;
    els.notesList.appendChild(item);
  }
}

function renderBuilds() {
  els.buildsList.innerHTML = '';
  for (const build of state.newestBuilds) {
    const row = document.createElement('div');
    row.className = 'build-row';
    const img = document.createElement('img');
    img.src = build.thumbnail;
    img.alt = '';
    const meta = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = build.title;
    const sub = document.createElement('span');
    sub.textContent = `${build.version}, ${relativeDay(build.releaseDate)}`;
    meta.appendChild(title);
    meta.appendChild(sub);
    row.appendChild(img);
    row.appendChild(meta);
    row.addEventListener('click', () => {
      window.dansLauncher.selectGame(build.gameId);
      setTab('play');
    });
    els.buildsList.appendChild(row);
  }
}

function renderAll() {
  els.allGrid.innerHTML = '';
  for (const game of state.games) {
    const card = document.createElement('button');
    card.className = 'all-card';
    card.innerHTML = `<img alt=""><div><strong></strong><span></span></div>`;
    card.querySelector('img').src = game.hero;
    card.querySelector('strong').textContent = game.title;
    card.querySelector('span').textContent = game.description;
    card.addEventListener('click', () => {
      window.dansLauncher.selectGame(game.id);
      setTab('play');
    });
    els.allGrid.appendChild(card);
  }
}

function relativeDay(value) {
  if (!value) return 'unknown';
  const date = new Date(`${value}T00:00:00`);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const then = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((start - then) / 86400000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  return value;
}

function setTab(next) {
  tab = next;
  els.tabPlay.classList.toggle('active', tab === 'play');
  els.tabAll.classList.toggle('active', tab === 'all');
  els.playView.classList.toggle('hidden', tab !== 'play');
  els.allView.classList.toggle('hidden', tab !== 'all');
}

function render(nextState) {
  state = nextState;
  els.updatePillText.textContent =
    (state.launcherUpdate && state.launcherUpdate.message) ||
    `Launcher ${state.launcherVersion}, latest version`;
  renderThumbs();
  renderPlay();
  renderBuilds();
  renderAll();
}

async function openSettings() {
  const settings = await window.dansLauncher.getSettings();
  els.settingsList.innerHTML = `
    <dt>Catalog</dt><dd>${settings.catalogUrl}</dd>
    <dt>Library</dt><dd>${settings.dataRoot}</dd>
    <dt>Refresh</dt><dd>Every ${Math.round(settings.pollIntervalMs / 60000)} minutes</dd>
    <dt>Mode</dt><dd>${settings.localMode ? 'Local demo' : 'GitHub catalog'}</dd>
  `;
  els.settingsOverlay.classList.remove('hidden');
}

els.tabPlay.addEventListener('click', () => setTab('play'));
els.tabAll.addEventListener('click', () => setTab('all'));
els.playBtn.addEventListener('click', async () => {
  const game = selectedGame();
  if (!game) return;
  if (game.status === 'error') {
    await window.dansLauncher.refreshCatalog();
    return;
  }
  await window.dansLauncher.play(game.id);
});
els.playMore.addEventListener('click', () => els.playMenu.classList.toggle('hidden'));
els.playMenu.addEventListener('click', async (event) => {
  const action = event.target.dataset.action;
  const game = selectedGame();
  els.playMenu.classList.add('hidden');
  if (!game || !action) return;
  if (action === 'play') await window.dansLauncher.play(game.id);
  if (action === 'previous' && game.previousVersion) {
    await window.dansLauncher.play(game.id, { version: game.previousVersion });
  }
  if (action === 'rollback') await window.dansLauncher.rollback(game.id);
});
els.folderBtn.addEventListener('click', () => {
  const game = selectedGame();
  if (game) window.dansLauncher.openFolder(game.id);
});
els.fullNotesBtn.addEventListener('click', () => {
  const game = selectedGame();
  if (!game) return;
  if (game.fullNotesUrl) {
    window.dansLauncher.openExternal(game.fullNotesUrl);
    return;
  }
  els.fullNotesTitle.textContent = `What's new in ${game.latestVersion}`;
  els.fullNotesBody.textContent = game.patchNotes;
  els.notesOverlay.classList.remove('hidden');
});
els.settingsBtn.addEventListener('click', openSettings);
els.closeSettingsBtn.addEventListener('click', () => els.settingsOverlay.classList.add('hidden'));
els.refreshBtn.addEventListener('click', () => window.dansLauncher.refreshCatalog());
els.closeNotesBtn.addEventListener('click', () => els.notesOverlay.classList.add('hidden'));
document.getElementById('minBtn').addEventListener('click', () => window.dansLauncher.windowMin());
document.getElementById('maxBtn').addEventListener('click', () => window.dansLauncher.windowMax());
document.getElementById('closeBtn').addEventListener('click', () => window.dansLauncher.windowClose());
document.addEventListener('click', (event) => {
  if (!els.playMenu.contains(event.target) && event.target !== els.playMore) {
    els.playMenu.classList.add('hidden');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    els.settingsOverlay.classList.add('hidden');
    els.notesOverlay.classList.add('hidden');
    els.playMenu.classList.add('hidden');
  }
});

window.dansLauncher.onState(render);
window.dansLauncher.getState().then(render);
