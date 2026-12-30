// BRO VS BRO — Main Controller, Lobby Sync, WarioWare Splash, Rollback Runner & Audio/Juice Loop

import './style.css';
import { InputManager, LOGICAL_W, LOGICAL_H } from './engine/input.js';
import { NetworkManager } from './engine/network.js';
import { RollbackRunner } from './engine/rollback.js';
import { sound } from './engine/audio.js';
import { JuiceEngine } from './engine/juice.js';
import { GAMES, GAME_BY_ID, GAME_ICONS } from './games/registry.js';

const $ = (id) => document.getElementById(id);

const ui = {
  screenHome: $('screen-home'),
  screenLobby: $('screen-lobby'),
  screenGame: $('screen-game'),
  btnHomeLogo: $('btn-home-logo'),
  btnMute: $('btn-mute'),
  btnLeaveMatch: $('btn-leave-match'),
  hudGamePill: $('hud-game-pill'),
  hudNetPill: $('hud-net-pill'),

  inputName: $('input-name'),
  inputRoomCode: $('input-room-code'),
  btnCreateLobby: $('btn-create-lobby'),
  btnJoinLobby: $('btn-join-lobby'),
  btnPlayBot: $('btn-play-bot'),
  btnPlayLocal: $('btn-play-local'),
  homeError: $('home-error'),
  homeCatStrip: $('home-catalogue-strip'),

  lobbyRoomBox: $('lobby-room-box'),
  lobbyCodeText: $('lobby-code-text'),
  lobbyStatusText: $('lobby-status-text'),
  btnCopyCode: $('btn-copy-code'),
  btnCopyLink: $('btn-copy-link'),
  btnLeaveLobby: $('btn-leave-lobby'),
  p1Name: $('p1-name'),
  p1Role: $('p1-role'),
  p1SeriesScore: $('p1-series-score'),
  p1ReadyTag: $('p1-ready-tag'),
  p1Emote: $('p1-emote'),
  p2Name: $('p2-name'),
  p2Role: $('p2-role'),
  p2SeriesScore: $('p2-series-score'),
  p2ReadyTag: $('p2-ready-tag'),
  p2Emote: $('p2-emote'),
  emoteBar: $('emote-bar'),
  seriesPicker: $('series-picker'),
  delayPicker: $('delay-picker'),
  selectDelay: $('select-delay'),
  lobbyGameGrid: $('lobby-game-grid'),
  lobbyHint: $('lobby-hint'),
  btnResetScores: $('btn-reset-scores'),
  btnReadyToggle: $('btn-ready-toggle'),
  btnStartMatch: $('btn-start-match'),

  canvas: $('game-canvas'),
  splashOverlay: $('splash-overlay'),
  slashLeft: $('slash-left'),
  slashRight: $('slash-right'),
  splashIcon: $('splash-icon'),
  splashTitle: $('splash-title'),
  splashRoundTag: $('splash-round-tag'),
  splashCommand: $('splash-command'),
  splashTagline: $('splash-tagline'),
  splashControls: $('splash-controls'),
  splashP1Status: $('splash-p1-status'),
  splashP2Status: $('splash-p2-status'),
  btnSplashReady: $('btn-splash-ready'),
  splashCountdown: $('splash-countdown'),
  syncOverlay: $('sync-overlay'),

  resultOverlay: $('result-overlay'),
  resultCrown: $('result-crown'),
  resultHeadline: $('result-headline'),
  resultReason: $('result-reason'),
  rsP1Name: $('rs-p1-name'),
  rsP1Score: $('rs-p1-score'),
  rsP2Name: $('rs-p2-name'),
  rsP2Score: $('rs-p2-score'),
  resultNextMsg: $('result-next-msg'),
  btnResultNext: $('btn-result-next'),
  btnResultRematch: $('btn-result-rematch'),
  btnResultLobby: $('btn-result-lobby')
};

const ctx = ui.canvas.getContext('2d');
const inputMgr = new InputManager();
inputMgr.attachCanvas(ui.canvas);
const juice = new JuiceEngine();

function safeGetStorage(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch (_) { return fallback; }
}
function safeSetStorage(key, val) {
  try { localStorage.setItem(key, val); } catch (_) {}
}

// Application State
const app = {
  screen: 'home', // home | lobby | game
  sessionMode: 'online', // online | bot | local
  isHost: true,
  myName: safeGetStorage('bvb_name', 'BRO').toUpperCase().slice(0, 12),
  names: ['BRO 1', 'WAITING...'],
  ready: [true, false],
  seriesScores: [0, 0],
  playMode: 'mix', // mix | pick
  seriesTarget: 5, // 3 | 5 | 7 | 0 (endless)
  selectedGameId: GAMES[0].id,
  mixPool: GAMES.map((g) => g.id),
  mixDeck: [],
  gamesPlayed: 0,
  delayPref: -1, // -1 = AUTO
  activeDelay: 0,

  // Active Match
  currentGame: null,
  runner: null,
  splashActive: false,
  splashCfg: null,
  splashReady: [false, false],
  splashCountdownStarted: false,
  splashTimer: null,
  botReadyTimer: null,
  autoNextTimer: null,
  pendingLaunch: null,
  emoteTimers: [null, null],
  muted: false
};

// Network Manager
const net = new NetworkManager({
  onStatus(statusText, transport, connected) {
    ui.lobbyStatusText.textContent = statusText;
    updateNetPill();
    if (app.sessionMode === 'online' && !connected) {
      updateLobbyUI();
    }
  },
  onPeerConnected(transport) {
    sound.playEmote();
    if (app.isHost) {
      app.ready[1] = false;
      syncLobbyToGuest();
    } else {
      net.sendReliable({ t: 'hello_profile', name: app.myName });
    }
    updateLobbyUI();
    updateNetPill();
  },
  onPeerDisconnected() {
    app.names[1] = 'DISCONNECTED';
    app.ready[1] = false;
    stopMatchLoop();
    if (app.screen === 'game') {
      showScreen('lobby');
    }
    updateLobbyUI();
    updateNetPill();
  },
  onRoomFull() {
    ui.homeError.textContent = 'That 1v1 lobby is already full!';
    net.leave();
    showScreen('home');
  },
  onPing() {
    updateNetPill();
  },
  onMessage(msg) {
    handleNetMessage(msg);
  }
});

// ======================== INITIALIZATION ========================

function init() {
  ui.inputName.value = app.myName;
  buildHomeCatalogueStrip();
  buildLobbyGameGrid();
  bindEvents();
  setupCanvasDpr();
  window.addEventListener('resize', setupCanvasDpr);

  // Check URL for ?room=CODE or #join=CODE
  const params = new URLSearchParams(window.location.search);
  const hashMatch = window.location.hash.match(/join=([A-Za-z0-9]{3,6})/i);
  const inviteCode = params.get('room') || (hashMatch && hashMatch[1]);
  if (inviteCode) {
    ui.inputRoomCode.value = inviteCode.toUpperCase();
  }

  requestAnimationFrame(mainLoop);
}

function setupCanvasDpr() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ui.canvas.width = LOGICAL_W * dpr;
  ui.canvas.height = LOGICAL_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function buildHomeCatalogueStrip() {
  ui.homeCatStrip.innerHTML = GAMES.map(
    (g) => `<span class="cat-chip">${GAME_ICONS[g.id] || '🎮'} ${g.name}</span>`
  ).join('');
}

function buildLobbyGameGrid() {
  ui.lobbyGameGrid.innerHTML = GAMES.map(
    (g) => `
      <button class="game-tile" data-gid="${g.id}">
        <div class="gt-top">
          <span class="gt-name">${GAME_ICONS[g.id] || '🎮'} ${g.name}</span>
          <span class="gt-check">✓</span>
        </div>
        <div class="gt-cmd">${g.command}</div>
      </button>
    `
  ).join('');

  ui.lobbyGameGrid.querySelectorAll('.game-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (app.sessionMode === 'online' && !app.isHost) return;
      sound.playClick();
      const gid = btn.dataset.gid;
      if (app.playMode === 'pick') {
        app.selectedGameId = gid;
      } else {
        // Toggle game in/out of Chaos Mix pool (keep at least 1 active!)
        const idx = app.mixPool.indexOf(gid);
        if (idx >= 0) {
          if (app.mixPool.length > 1) app.mixPool.splice(idx, 1);
        } else {
          app.mixPool.push(gid);
        }
        app.mixDeck = [];
      }
      if (app.sessionMode === 'online' && app.isHost) syncLobbyToGuest();
      updateLobbyUI();
    });
  });
}

function bindEvents() {
  const saveName = () => {
    const clean = (ui.inputName.value || 'BRO').toUpperCase().replace(/[^A-Z0-9 _-]/g, '').trim().slice(0, 12) || 'BRO';
    app.myName = clean;
    safeSetStorage('bvb_name', clean);
  };
  ui.inputName.addEventListener('input', saveName);

  ui.btnMute.addEventListener('click', () => {
    app.muted = !app.muted;
    sound.setMuted(app.muted);
    ui.btnMute.textContent = app.muted ? '🔇' : '🔊';
  });

  ui.btnHomeLogo.addEventListener('click', () => {
    sound.playClick();
    exitToHome();
  });

  ui.btnLeaveLobby.addEventListener('click', () => {
    sound.playClick();
    exitToHome();
  });

  ui.btnLeaveMatch.addEventListener('click', () => {
    sound.playClick();
    if (app.sessionMode === 'online') {
      net.sendReliable({ t: 'back_lobby' });
    }
    returnToLobby();
  });

  // CREATE ONLINE LOBBY
  ui.btnCreateLobby.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    saveName();
    ui.homeError.textContent = '';
    app.sessionMode = 'online';
    app.isHost = true;
    app.names = [app.myName, 'WAITING...'];
    app.ready = [true, false];
    app.seriesScores = [0, 0];
    app.gamesPlayed = 0;
    app.mixDeck = [];
    const code = net.createRoom();
    ui.lobbyCodeText.textContent = code;
    showScreen('lobby');
    updateLobbyUI();
  });

  // JOIN ONLINE LOBBY
  const doJoin = () => {
    sound.unlock();
    sound.playClick();
    saveName();
    const raw = ui.inputRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
    if (raw.length < 3) {
      ui.homeError.textContent = 'Enter a valid 4-letter room code!';
      return;
    }
    ui.homeError.textContent = '';
    app.sessionMode = 'online';
    app.isHost = false;
    app.names = ['HOST...', app.myName];
    app.ready = [true, false];
    app.seriesScores = [0, 0];
    app.gamesPlayed = 0;
    ui.lobbyCodeText.textContent = raw;
    net.joinRoom(raw);
    showScreen('lobby');
    updateLobbyUI();
  };
  ui.btnJoinLobby.addEventListener('click', doJoin);
  ui.inputRoomCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doJoin();
  });

  // VS CPU BOT
  ui.btnPlayBot.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    saveName();
    net.leave();
    app.sessionMode = 'bot';
    app.isHost = true;
    app.names = [app.myName, 'BRO-BOT'];
    app.ready = [true, true];
    app.seriesScores = [0, 0];
    app.gamesPlayed = 0;
    app.mixDeck = [];
    showScreen('lobby');
    updateLobbyUI();
  });

  // LOCAL 2P
  ui.btnPlayLocal.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    saveName();
    net.leave();
    app.sessionMode = 'local';
    app.isHost = true;
    app.names = [app.myName, 'BRO 2'];
    app.ready = [true, true];
    app.seriesScores = [0, 0];
    app.gamesPlayed = 0;
    app.mixDeck = [];
    showScreen('lobby');
    updateLobbyUI();
  });

  // Copy code & link
  ui.btnCopyCode.addEventListener('click', () => {
    sound.playClick();
    copyText(net.roomCode, ui.btnCopyCode, 'COPIED!');
  });
  ui.btnCopyLink.addEventListener('click', () => {
    sound.playClick();
    const base = window.location.href.split('#')[0].split('?')[0];
    copyText(`${base}?room=${net.roomCode}`, ui.btnCopyLink, 'LINK COPIED!');
  });

  // Emotes
  ui.emoteBar.querySelectorAll('.emote-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const text = btn.dataset.emote;
      const mySlot = app.sessionMode === 'online' && !app.isHost ? 1 : 0;
      showEmote(mySlot, text);
      if (app.sessionMode === 'online' && net.connected) {
        net.sendReliable({ t: 'emote', slot: mySlot, text });
      }
    });
  });

  // Play mode tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (app.sessionMode === 'online' && !app.isHost) return;
      sound.playClick();
      app.playMode = btn.dataset.playmode;
      if (app.sessionMode === 'online') syncLobbyToGuest();
      updateLobbyUI();
    });
  });

  // Win target chips
  ui.seriesPicker.querySelectorAll('.chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (app.sessionMode === 'online' && !app.isHost) return;
      sound.playClick();
      app.seriesTarget = Number(btn.dataset.target);
      if (app.sessionMode === 'online') syncLobbyToGuest();
      updateLobbyUI();
    });
  });

  ui.selectDelay.addEventListener('change', () => {
    app.delayPref = Number(ui.selectDelay.value);
    if (app.sessionMode === 'online' && app.isHost) syncLobbyToGuest();
  });

  ui.btnResetScores.addEventListener('click', () => {
    if (app.sessionMode === 'online' && !app.isHost) return;
    sound.playClick();
    app.seriesScores = [0, 0];
    app.gamesPlayed = 0;
    if (app.sessionMode === 'online') syncLobbyToGuest();
    updateLobbyUI();
  });

  ui.btnReadyToggle.addEventListener('click', () => {
    sound.playClick();
    app.ready[1] = !app.ready[1];
    net.sendReliable({ t: 'guest_ready', ready: app.ready[1] });
    updateLobbyUI();
  });

  ui.btnStartMatch.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    if (app.sessionMode === 'online' && (!app.isHost || !net.connected)) return;
    hostStartNextGame(false);
  });

  // Post-game actions
  ui.btnResultNext.addEventListener('click', () => {
    sound.playClick();
    clearAutoNext();
    if (app.sessionMode === 'online' && !app.isHost) return;
    const isSeriesOver = app.seriesTarget > 0 && (app.seriesScores[0] >= app.seriesTarget || app.seriesScores[1] >= app.seriesTarget);
    if (isSeriesOver) {
      app.seriesScores = [0, 0];
      app.gamesPlayed = 0;
      app.mixDeck = [];
    }
    hostStartNextGame(false);
  });

  ui.btnResultRematch.addEventListener('click', () => {
    sound.playClick();
    clearAutoNext();
    if (app.sessionMode === 'online' && !app.isHost) return;
    const isSeriesOver = app.seriesTarget > 0 && (app.seriesScores[0] >= app.seriesTarget || app.seriesScores[1] >= app.seriesTarget);
    if (isSeriesOver) {
      app.seriesScores = [0, 0];
      app.gamesPlayed = 0;
    }
    hostStartNextGame(true);
  });

  ui.btnResultLobby.addEventListener('click', () => {
    sound.playClick();
    clearAutoNext();
    if (app.sessionMode === 'online') {
      net.sendReliable({ t: 'back_lobby' });
    }
    returnToLobby();
  });

  // Pre-Game Rules Dual-Ready Button & Keyboard Shortcuts
  ui.btnSplashReady.addEventListener('click', () => {
    if (!app.splashActive) return;
    sound.unlock();
    const slot = app.sessionMode === 'online' && !app.isHost ? 1 : 0;
    triggerSplashReady(slot);
  });

  window.addEventListener('keydown', (e) => {
    if (!app.splashActive || app.splashCountdownStarted) return;
    if (e.repeat) return;
    if (app.sessionMode === 'local') {
      if (e.code === 'Space' || e.code === 'KeyF') {
        e.preventDefault();
        sound.unlock();
        triggerSplashReady(0);
      } else if (e.code === 'Enter' || e.code === 'KeyJ' || e.code === 'Numpad1') {
        e.preventDefault();
        sound.unlock();
        triggerSplashReady(1);
      }
    } else {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        sound.unlock();
        const slot = app.sessionMode === 'online' && !app.isHost ? 1 : 0;
        triggerSplashReady(slot);
      }
    }
  });
}

function copyText(text, btn, doneLabel) {
  const orig = btn.textContent;
  const finish = () => {
    btn.textContent = doneLabel;
    setTimeout(() => { btn.textContent = orig; }, 1400);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(finish).catch(() => {
      fallbackCopy(text);
      finish();
    });
  } else {
    fallbackCopy(text);
    finish();
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  document.body.removeChild(ta);
}

// ======================== SCREEN & LOBBY SYNC ========================

function showScreen(name) {
  app.screen = name;
  ui.screenHome.classList.toggle('active', name === 'home');
  ui.screenLobby.classList.toggle('active', name === 'lobby');
  ui.screenGame.classList.toggle('active', name === 'game');
  ui.btnLeaveMatch.classList.toggle('hidden', name !== 'game');
  ui.hudGamePill.classList.toggle('hidden', name !== 'game');
  inputMgr.setCaptureGameplay(name === 'game');
  updateNetPill();
}

function exitToHome() {
  stopMatchLoop();
  net.leave();
  showScreen('home');
}

function returnToLobby() {
  stopMatchLoop();
  showScreen('lobby');
  if (app.sessionMode === 'online' && app.isHost) syncLobbyToGuest();
  updateLobbyUI();
}

function showEmote(slot, text) {
  sound.playEmote();
  const el = slot === 0 ? ui.p1Emote : ui.p2Emote;
  el.textContent = text;
  el.classList.remove('hidden');
  if (app.emoteTimers[slot]) clearTimeout(app.emoteTimers[slot]);
  app.emoteTimers[slot] = setTimeout(() => el.classList.add('hidden'), 2000);
}

function syncLobbyToGuest() {
  if (app.sessionMode !== 'online' || !app.isHost || !net.connected) return;
  net.sendReliable({
    t: 'lobby_sync',
    names: app.names,
    ready: app.ready,
    seriesScores: app.seriesScores,
    playMode: app.playMode,
    seriesTarget: app.seriesTarget,
    selectedGameId: app.selectedGameId,
    mixPool: app.mixPool,
    delayPref: app.delayPref,
    gamesPlayed: app.gamesPlayed
  });
}

function updateLobbyUI() {
  const isOnline = app.sessionMode === 'online';
  ui.lobbyRoomBox.classList.toggle('hidden', !isOnline);
  ui.delayPicker.classList.toggle('hidden', !isOnline);
  ui.emoteBar.classList.toggle('hidden', !isOnline);

  if (!isOnline) {
    ui.lobbyStatusText.textContent = app.sessionMode === 'bot' ? 'SOLO PRACTICE VS BRO-BOT' : 'LOCAL 2P (SAME KEYBOARD)';
  }

  ui.p1Name.textContent = app.names[0];
  ui.p2Name.textContent = isOnline && !net.connected ? 'WAITING...' : app.names[1];
  ui.p1Role.textContent = app.sessionMode === 'local' ? 'WASD + SPACE / SHIFT / E' : isOnline ? 'HOST (P1)' : 'PLAYER 1';
  ui.p2Role.textContent = app.sessionMode === 'local' ? 'ARROWS + J / K / L' : app.sessionMode === 'bot' ? 'AI OPPONENT' : 'CHALLENGER (P2)';
  ui.p1SeriesScore.textContent = String(app.seriesScores[0]);
  ui.p2SeriesScore.textContent = String(app.seriesScores[1]);

  ui.p1ReadyTag.textContent = 'READY';
  ui.p1ReadyTag.classList.remove('waiting');

  if (isOnline && !net.connected) {
    ui.p2ReadyTag.textContent = 'OPEN SLOT';
    ui.p2ReadyTag.classList.add('waiting');
  } else if (app.ready[1]) {
    ui.p2ReadyTag.textContent = 'READY ✓';
    ui.p2ReadyTag.classList.remove('waiting');
  } else {
    ui.p2ReadyTag.textContent = 'JOINED';
    ui.p2ReadyTag.classList.add('waiting');
  }

  // Mode tabs & target chips
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.playmode === app.playMode);
    b.disabled = isOnline && !app.isHost;
  });
  ui.seriesPicker.querySelectorAll('.chip-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.target) === app.seriesTarget);
    b.disabled = isOnline && !app.isHost;
  });
  ui.selectDelay.value = String(app.delayPref);
  ui.selectDelay.disabled = isOnline && !app.isHost;

  // Game grid tiles
  ui.lobbyGameGrid.querySelectorAll('.game-tile').forEach((tile) => {
    const gid = tile.dataset.gid;
    const chk = tile.querySelector('.gt-check');
    if (app.playMode === 'pick') {
      const sel = app.selectedGameId === gid;
      tile.classList.toggle('selected', sel);
      tile.classList.remove('excluded');
      chk.textContent = sel ? '★' : '';
    } else {
      const inPool = app.mixPool.includes(gid);
      tile.classList.remove('selected');
      tile.classList.toggle('excluded', !inPool);
      chk.textContent = inPool ? '✓' : '✕';
    }
  });

  // Footer controls
  ui.btnResetScores.classList.toggle('hidden', isOnline && !app.isHost);
  ui.btnReadyToggle.classList.toggle('hidden', !isOnline || app.isHost || !net.connected);
  ui.btnStartMatch.classList.toggle('hidden', isOnline && !app.isHost);

  if (isOnline && !app.isHost) {
    ui.btnReadyToggle.textContent = app.ready[1] ? 'READY! ✓' : 'READY UP! ✓';
    ui.lobbyHint.textContent = net.connected ? 'Waiting for Host to launch the showdown!' : `Connecting to room ${net.roomCode}...`;
  } else {
    const canStart = !isOnline || net.connected;
    ui.btnStartMatch.disabled = !canStart;
    ui.btnStartMatch.textContent = app.playMode === 'mix' ? 'START CHAOS MIX! ⚡' : `PLAY ${GAME_BY_ID[app.selectedGameId].name}! ⚡`;
    ui.lobbyHint.textContent = !canStart
      ? 'Share your room code with 1 rival — START unlocks the moment they join!'
      : app.playMode === 'mix'
        ? `Chaos Mix active (${app.mixPool.length} games in pool) — click tiles to toggle!`
        : 'Pick any mini-game above and hit START!';
  }
}

function updateNetPill() {
  if (app.sessionMode !== 'online' || app.screen === 'home') {
    ui.hudNetPill.classList.add('hidden');
    return;
  }
  ui.hudNetPill.classList.remove('hidden');
  ui.hudNetPill.classList.remove('good', 'warn', 'bad');

  if (!net.connected) {
    ui.hudNetPill.textContent = `ROOM ${net.roomCode} · WAITING`;
    ui.hudNetPill.classList.add('warn');
    return;
  }
  const via = net.transport === 'LOCAL_TAB' ? 'LOCAL' : net.transport;
  const rtt = net.rtt;
  const delayTxt = app.screen === 'game' ? ` · ${app.activeDelay}f` : '';
  ui.hudNetPill.textContent = `${rtt}ms · ${via}${delayTxt}`;
  if (rtt <= 60) ui.hudNetPill.classList.add('good');
  else if (rtt <= 130) ui.hudNetPill.classList.add('warn');
  else ui.hudNetPill.classList.add('bad');
}

// ======================== MATCH LAUNCH & FLOW ========================

function pickNextGameId(rematchSame) {
  if (rematchSame && app.currentGame) return app.currentGame.id;
  if (app.playMode === 'pick') return app.selectedGameId;

  // Shuffle bag without consecutive repeats!
  if (app.mixDeck.length === 0) {
    const pool = [...app.mixPool];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    if (pool.length > 1 && app.currentGame && pool[0] === app.currentGame.id) {
      [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]];
    }
    app.mixDeck = pool;
  }
  return app.mixDeck.shift();
}

function hostStartNextGame(rematchSame) {
  const gameId = pickNextGameId(rematchSame);
  const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1337;
  const delay = app.sessionMode === 'online'
    ? (app.delayPref >= 0 ? app.delayPref : net.recommendedInputDelay())
    : 0;
  app.gamesPlayed++;

  const payload = {
    t: 'launch',
    gameId,
    seed,
    delay,
    gamesPlayed: app.gamesPlayed,
    seriesScores: [...app.seriesScores],
    seriesTarget: app.seriesTarget,
    playMode: app.playMode
  };

  if (app.sessionMode === 'online') {
    app.pendingLaunch = payload;
    net.sendReliable(payload);
    // Start immediately once guest ACKs (or after brief 450ms safety cap so it never hangs)
    setTimeout(() => {
      if (app.pendingLaunch && app.pendingLaunch.seed === seed) {
        const p = app.pendingLaunch;
        app.pendingLaunch = null;
        beginSplashAndGame(p);
      }
    }, 450);
  } else {
    beginSplashAndGame(payload);
  }
}

function beginSplashAndGame(cfg) {
  stopMatchLoop();
  clearAutoNext();
  const game = GAME_BY_ID[cfg.gameId] || GAMES[0];
  app.currentGame = game;
  app.activeDelay = cfg.delay || 0;
  app.gamesPlayed = cfg.gamesPlayed || app.gamesPlayed;
  if (cfg.seriesScores) app.seriesScores = [...cfg.seriesScores];

  juice.reset();
  showScreen('game');
  ui.hudGamePill.textContent = `${GAME_ICONS[game.id] || ''} ${game.name}`;
  ui.resultOverlay.classList.add('hidden');
  ui.syncOverlay.classList.add('hidden');
  updateNetPill();

  // Populate Precision Rules & Dual-Slash Ready Splash!
  app.splashActive = true;
  app.splashCfg = cfg;
  app.splashReady = [false, false];
  app.splashCountdownStarted = false;

  ui.slashLeft.classList.remove('active');
  ui.slashRight.classList.remove('active');
  ui.slashLeft.querySelector('.slash-tag').textContent = `${app.names[0].slice(0, 8)} READY`;
  ui.slashRight.querySelector('.slash-tag').textContent = `${app.names[1].slice(0, 8)} READY`;

  ui.splashIcon.textContent = GAME_ICONS[game.id] || '🎮';
  ui.splashTitle.textContent = game.name;
  ui.splashRoundTag.textContent = `GAME #${app.gamesPlayed}`;
  ui.splashCommand.textContent = game.command;
  ui.splashTagline.textContent = game.tagline;

  let controlsHtml = game.controls.map(
    (c) => `<div class="ctrl-pill"><span class="keycap">${c.keys}</span><span class="ctrl-lbl">${c.label}</span></div>`
  ).join('');
  if (app.sessionMode === 'local') {
    controlsHtml += `<div class="ctrl-pill"><span class="keycap">P1: SPACE / F</span><span class="ctrl-lbl">READY</span><span class="keycap">P2: ENTER / J</span></div>`;
  }
  ui.splashControls.innerHTML = controlsHtml;
  ui.splashCountdown.classList.add('hidden');
  ui.splashOverlay.classList.remove('hidden');
  updateSplashReadyUI();

  // Render preview frame 0 behind rules splash
  const previewState = game.init(cfg.seed);
  renderGameFrame(game, previewState);
  sound.playJingleStart();

  // In VS Bot mode, Bro-Bot slashes ready shortly after rules open!
  if (app.sessionMode === 'bot') {
    app.botReadyTimer = setTimeout(() => {
      if (app.splashActive && !app.splashReady[1]) {
        applySplashReady(1);
      }
    }, 550);
  }
}

function triggerSplashReady(slot) {
  if (!app.splashActive || app.splashReady[slot]) return;
  applySplashReady(slot);
  if (app.sessionMode === 'online' && net.connected) {
    net.sendReliable({ t: 'splash_ready', slot });
  }
}

function applySplashReady(slot) {
  if (!app.splashActive || app.splashReady[slot]) return;
  app.splashReady[slot] = true;
  sound.playClang();

  // Trigger dramatic blue (left) or red (right) slash animation!
  const slashEl = slot === 0 ? ui.slashLeft : ui.slashRight;
  slashEl.classList.remove('active');
  void slashEl.offsetWidth; // force crisp animation restart
  slashEl.classList.add('active');

  updateSplashReadyUI();

  if (app.splashReady[0] && app.splashReady[1] && !app.splashCountdownStarted) {
    if (app.sessionMode === 'online') {
      if (app.isHost) {
        net.sendReliable({ t: 'splash_go', seed: app.splashCfg.seed });
        startPostReadyCountdown();
      }
    } else {
      startPostReadyCountdown();
    }
  }
}

function updateSplashReadyUI() {
  const r0 = app.splashReady[0];
  const r1 = app.splashReady[1];
  ui.splashP1Status.textContent = `${app.names[0].slice(0, 9)} · ${r0 ? 'READY ✓' : 'WAITING'}`;
  ui.splashP2Status.textContent = `${app.names[1].slice(0, 9)} · ${r1 ? 'READY ✓' : 'WAITING'}`;
  ui.splashP1Status.classList.toggle('is-ready', r0);
  ui.splashP2Status.classList.toggle('is-ready', r1);

  const mySlot = app.sessionMode === 'online' && !app.isHost ? 1 : 0;
  const mineReady = app.splashReady[mySlot];
  ui.btnSplashReady.classList.toggle('is-ready', mineReady);
  if (app.sessionMode === 'local') {
    ui.btnSplashReady.textContent = r0 && r1 ? 'LOCKED IN!' : 'P1: SPACE · P2: ENTER';
  } else {
    ui.btnSplashReady.textContent = mineReady ? 'READY! ✓' : 'PRESS SPACE TO READY';
  }
}

function startPostReadyCountdown() {
  if (!app.splashActive || app.splashCountdownStarted) return;
  app.splashCountdownStarted = true;
  const cfg = app.splashCfg;
  const game = app.currentGame;

  ui.splashCountdown.classList.remove('hidden');
  let step = 0;
  const beats = ['3', '2', '1', 'GO!!'];
  ui.splashCountdown.textContent = beats[0];
  sound.playBeep(false);

  app.splashTimer = setInterval(() => {
    step++;
    if (step < beats.length) {
      ui.splashCountdown.textContent = beats[step];
      if (step === 3) sound.playGo();
      else sound.playBeep(false);
    } else {
      clearInterval(app.splashTimer);
      app.splashTimer = null;
      app.splashActive = false;
      ui.splashOverlay.classList.add('hidden');
      startRollbackMatch(game, cfg.seed, cfg.delay || 0);
    }
  }, 360);
}

function startRollbackMatch(game, seed, delay) {
  const localSlot = app.sessionMode === 'online' && !app.isHost ? 1 : 0;
  app.runner = new RollbackRunner({
    game,
    seed,
    mode: app.sessionMode,
    localSlot,
    net,
    inputDelay: delay,
    onEvents(events) {
      sound.handleGameEvents(events);
      juice.handleGameEvents(events);
    },
    onSyncState(isSyncing) {
      ui.syncOverlay.classList.toggle('hidden', !isSyncing);
    },
    onComplete(winnerSlot, reason) {
      onGameFinished(winnerSlot, reason);
    }
  });
}

function onGameFinished(winnerSlot, reason) {
  // winnerSlot: 1 (P1) or 2 (P2)
  const idx = winnerSlot - 1;
  app.seriesScores[idx]++;
  const winnerName = app.names[idx];
  const isSeriesOver = app.seriesTarget > 0 && app.seriesScores[idx] >= app.seriesTarget;

  ui.resultCrown.textContent = isSeriesOver ? '👑' : '🏆';
  ui.resultHeadline.textContent = isSeriesOver ? `${winnerName} WINS THE SERIES!!` : `${winnerName} WINS!`;
  ui.resultHeadline.style.color = idx === 0 ? 'var(--cyan)' : 'var(--coral)';
  ui.resultReason.textContent = reason || 'CLEAN VICTORY!';
  ui.rsP1Name.textContent = app.names[0];
  ui.rsP1Score.textContent = String(app.seriesScores[0]);
  ui.rsP2Name.textContent = app.names[1];
  ui.rsP2Score.textContent = String(app.seriesScores[1]);

  const isGuest = app.sessionMode === 'online' && !app.isHost;
  ui.btnResultNext.classList.toggle('hidden', isGuest);
  ui.btnResultRematch.classList.toggle('hidden', isGuest);
  ui.btnResultNext.textContent = isSeriesOver ? 'NEW SERIES ⚡' : app.playMode === 'mix' ? 'NEXT RANDOM ⚡' : 'NEXT GAME ⚡';

  ui.resultOverlay.classList.remove('hidden');

  if (app.playMode === 'mix' && !isSeriesOver) {
    let sec = 3;
    ui.resultNextMsg.textContent = isGuest ? 'Host loading next micro-game...' : `Next random game in ${sec}...`;
    if (!isGuest) {
      app.autoNextTimer = setInterval(() => {
        sec--;
        if (sec > 0) {
          ui.resultNextMsg.textContent = `Next random game in ${sec}...`;
        } else {
          clearAutoNext();
          hostStartNextGame(false);
        }
      }, 1000);
    }
  } else {
    ui.resultNextMsg.textContent = isGuest ? 'Waiting for Host...' : isSeriesOver ? 'CHAMPION CROWNED! Play again?' : '';
  }
}

function clearAutoNext() {
  if (app.autoNextTimer) {
    clearInterval(app.autoNextTimer);
    app.autoNextTimer = null;
  }
}

function stopMatchLoop() {
  if (app.splashTimer) { clearInterval(app.splashTimer); app.splashTimer = null; }
  if (app.botReadyTimer) { clearTimeout(app.botReadyTimer); app.botReadyTimer = null; }
  clearAutoNext();
  app.splashActive = false;
  app.splashCfg = null;
  app.splashCountdownStarted = false;
  app.runner = null;
  app.pendingLaunch = null;
  ui.splashOverlay.classList.add('hidden');
  ui.resultOverlay.classList.add('hidden');
  ui.syncOverlay.classList.add('hidden');
}

// ======================== NETWORK MESSAGES ========================

function handleNetMessage(msg) {
  // Fast GGPO rollback packets go straight to active runner!
  if (msg.t === 'in' || msg.t === 'chk' || msg.t === 'req_sync' || msg.t === 'resync') {
    if (app.runner) app.runner.handleNetMessage(msg);
    return;
  }

  if (msg.t === 'hello_profile' && app.isHost) {
    app.names[1] = (msg.name || 'BRO 2').toUpperCase().slice(0, 12);
    syncLobbyToGuest();
    updateLobbyUI();
    return;
  }

  if (msg.t === 'lobby_sync' && !app.isHost) {
    app.names = msg.names || app.names;
    app.names[1] = app.myName;
    app.ready = msg.ready || app.ready;
    app.seriesScores = msg.seriesScores || app.seriesScores;
    app.playMode = msg.playMode || app.playMode;
    app.seriesTarget = msg.seriesTarget ?? app.seriesTarget;
    app.selectedGameId = msg.selectedGameId || app.selectedGameId;
    app.mixPool = msg.mixPool || app.mixPool;
    app.delayPref = msg.delayPref ?? app.delayPref;
    app.gamesPlayed = msg.gamesPlayed ?? app.gamesPlayed;
    updateLobbyUI();
    return;
  }

  if (msg.t === 'guest_ready' && app.isHost) {
    app.ready[1] = Boolean(msg.ready);
    sound.playClick();
    syncLobbyToGuest();
    updateLobbyUI();
    return;
  }

  if (msg.t === 'emote') {
    showEmote(msg.slot === 0 ? 0 : 1, String(msg.text || '').slice(0, 18));
    return;
  }

  if (msg.t === 'launch' && !app.isHost) {
    net.sendReliable({ t: 'launch_ack', seed: msg.seed });
    beginSplashAndGame(msg);
    return;
  }

  if (msg.t === 'launch_ack' && app.isHost) {
    if (app.pendingLaunch && app.pendingLaunch.seed === msg.seed) {
      const p = app.pendingLaunch;
      app.pendingLaunch = null;
      beginSplashAndGame(p);
    }
    return;
  }

  if (msg.t === 'splash_ready') {
    applySplashReady(msg.slot === 0 ? 0 : 1);
    return;
  }

  if (msg.t === 'splash_go' && !app.isHost) {
    if (app.splashActive) {
      app.splashReady = [true, true];
      ui.slashLeft.classList.add('active');
      ui.slashRight.classList.add('active');
      updateSplashReadyUI();
      startPostReadyCountdown();
    }
    return;
  }

  if (msg.t === 'back_lobby') {
    returnToLobby();
  }
}

// ======================== MAIN RENDER LOOP ========================

function renderGameFrame(game, state) {
  ctx.save();
  juice.applyShake(ctx);
  game.render(ctx, state, app.sessionMode === 'online' && !app.isHost ? 1 : 0, app.names, app.sessionMode);
  juice.renderOverlay(ctx);
  ctx.restore();
}

function mainLoop(nowTs) {
  if (app.screen === 'game' && app.runner && app.currentGame) {
    app.runner.update(nowTs, inputMgr);
    juice.tick();
    renderGameFrame(app.currentGame, app.runner.state);
  }
  requestAnimationFrame(mainLoop);
}

init();
