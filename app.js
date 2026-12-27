// Aika-Alias — Core Game Engine, SVG Board Renderer, Web Audio & Theme Manager
(() => {
  'use strict';

  const WORD_BANK_EASY = Array.isArray(window.WORD_BANK) ? window.WORD_BANK : [];
  const WORD_BANK_HARD = Array.isArray(window.WORD_BANK_HARD) ? window.WORD_BANK_HARD : [];
  const STORAGE_KEY = 'aika_alias_config_v1';
  const THEME_KEY = 'aika_alias_theme_v1';

  // ============================================================
  // 1. SOUND ENGINE (Web Audio API)
  // ============================================================
  const Sound = (() => {
    let ctx = null;
    let enabled = true;

    function ensureCtx() {
      if (!enabled) return null;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ctx = new AudioCtx();
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function tone(freq, duration, type = 'sine', gainVal = 0.12, delay = 0) {
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime + delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      isEnabled: () => enabled,
      toggle: () => {
        enabled = !enabled;
        if (enabled) tone(660, 0.08, 'sine', 0.08);
        return enabled;
      },
      correct: () => {
        tone(587.33, 0.09, 'triangle', 0.13, 0);
        tone(880, 0.14, 'triangle', 0.13, 0.07);
      },
      skip: () => {
        tone(330, 0.08, 'sine', 0.08, 0);
        tone(277, 0.09, 'sine', 0.07, 0.05);
      },
      tick: () => {
        tone(920, 0.04, 'sine', 0.05, 0);
      },
      timeout: () => {
        tone(310, 0.18, 'sawtooth', 0.11, 0);
        tone(233, 0.28, 'sawtooth', 0.11, 0.16);
      },
      stepForward: (stepIdx = 0) => {
        tone(420 + stepIdx * 35, 0.07, 'triangle', 0.09, 0);
      },
      stepBack: (stepIdx = 0) => {
        tone(360 - stepIdx * 24, 0.08, 'sine', 0.09, 0);
      },
      timeAdvance: () => {
        tone(392, 0.11, 'triangle', 0.1, 0);
        tone(311.13, 0.15, 'triangle', 0.1, 0.09);
      },
      turnComplete: () => {
        tone(523.25, 0.1, 'triangle', 0.12, 0);
        tone(659.25, 0.1, 'triangle', 0.12, 0.08);
        tone(783.99, 0.18, 'triangle', 0.13, 0.16);
      },
      win: () => {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          tone(f, 0.28, 'triangle', 0.14, i * 0.11);
        });
      },
      lose: () => {
        [330, 293.66, 261.63, 196].forEach((f, i) => {
          tone(f, 0.32, 'sawtooth', 0.09, i * 0.14);
        });
      }
    };
  })();

  // ============================================================
  // 2. CONFIGURATION & STATE
  // ============================================================
  const PRESETS = {
    standard: { team4: 6, team6: 6, team8: 6, time1: 4, time2: 4, time3: 4, time5: 3, turnSeconds: 60 },
    quick:    { team4: 4, team6: 4, team8: 4, time1: 3, time2: 3, time3: 3, time5: 2, turnSeconds: 60 },
    marathon: { team4: 8, team6: 8, team8: 8, time1: 5, time2: 5, time3: 5, time5: 4, turnSeconds: 60 }
  };

  let config = {
    ...PRESETS.standard,
    wordMode: 'easy', // 'easy' | 'hard'
    carryTimer: false,
    customWords: [],
    players: []
  };

  function loadSavedConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        config = {
          ...config,
          ...parsed,
          wordMode: parsed.wordMode === 'hard' ? 'hard' : 'easy',
          customWords: Array.isArray(parsed.customWords) ? parsed.customWords : [],
          players: Array.isArray(parsed.players) ? parsed.players : []
        };
      }
    } catch (_) {
      // Ignore storage errors (private browsing etc.)
    }
  }

  function persistConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch (_) {
      // Ignore storage errors
    }
  }

  const state = {
    phase: 'idle', // 'idle' | 'playing' | 'paused' | 'resolving' | 'won' | 'lost'
    teamTrack: [],
    timeTrack: [],
    teamPos: 0,
    timePos: 0,
    visualTeamPos: 0,
    visualTimePos: 0,
    turnNumber: 1,
    playerIndex: 0,
    targetWords: 4,
    turnWordsDone: [],
    turnTimeouts: 0,
    currentWord: null,
    remainingMs: 60000,
    carriedRemainingMs: null,
    lastTickTime: null,
    lastSecondTicked: null,
    timerRafId: null,
    resolveTimeoutIds: [],
    resolveData: null,
    deck: [],
    history: [],
    totalWordsExplained: 0,
    totalTimeouts: 0,
    totalActiveMs: 0,
    pendingWordMode: 'easy'
  };

  // ============================================================
  // 3. TRACK BUILDERS & DECK MANAGEMENT
  // ============================================================
  function buildTracks(cfg) {
    const teamTrack = [];
    const addTeam = (count, words, tier) => {
      for (let i = 0; i < count; i++) {
        teamTrack.push({ index: teamTrack.length, words, tier, isGoal: false });
      }
    };
    addTeam(cfg.team4, 4, 1);
    addTeam(cfg.team6, 6, 2);
    addTeam(cfg.team8, 8, 3);
    if (teamTrack.length === 0) addTeam(6, 4, 1);
    teamTrack.push({ index: teamTrack.length, words: 0, tier: 4, isGoal: true });

    const timeTrack = [];
    const addTime = (count, penalty, tier) => {
      for (let i = 0; i < count; i++) {
        timeTrack.push({ index: timeTrack.length, penalty, tier, isLose: false });
      }
    };
    addTime(cfg.time1, 1, 1);
    addTime(cfg.time2, 2, 2);
    addTime(cfg.time3, 3, 3);
    addTime(cfg.time5, 5, 4);
    if (timeTrack.length === 0) addTime(4, 1, 1);
    timeTrack.push({ index: timeTrack.length, penalty: 0, tier: 5, isLose: true });

    return { teamTrack, timeTrack };
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function activeWordBank() {
    return config.wordMode === 'hard' ? WORD_BANK_HARD : WORD_BANK_EASY;
  }

  function totalWordPoolCount() {
    return activeWordBank().length + config.customWords.length;
  }

  function initDeck() {
    const customEntries = config.customWords.map((w) => ({ w, c: 'Oma sana' }));
    state.deck = shuffle([...activeWordBank(), ...customEntries]);
  }

  function drawWord() {
    const usedThisTurn = new Set(state.turnWordsDone.map((x) => x.w));
    if (state.currentWord) usedThisTurn.add(state.currentWord.w);

    if (!state.deck || state.deck.length === 0) {
      initDeck();
    }

    const idx = state.deck.findIndex((item) => !usedThisTurn.has(item.w));
    if (idx >= 0) {
      const [picked] = state.deck.splice(idx, 1);
      return picked;
    }
    return state.deck.shift();
  }

  function returnWordToDeck(wordObj) {
    if (!wordObj) return;
    state.deck.push(wordObj);
  }

  // ============================================================
  // 4. DOM REFERENCES
  // ============================================================
  const $ = (id) => document.getElementById(id);

  const els = {
    wordbankSubtitle: $('wordbank-subtitle'),
    btnModeEasy: $('btn-mode-easy'),
    btnModeHard: $('btn-mode-hard'),
    cfgModeEasy: $('cfg-mode-easy'),
    cfgModeHard: $('cfg-mode-hard'),
    headerTurnBadge: $('header-turn-badge'),
    btnTheme: $('btn-theme'),
    iconSun: $('icon-sun'),
    iconMoon: $('icon-moon'),
    btnSound: $('btn-sound'),
    iconSoundOn: $('icon-sound-on'),
    iconSoundOff: $('icon-sound-off'),
    btnRules: $('btn-rules'),
    btnSettings: $('btn-settings'),
    btnReset: $('btn-reset'),
    alertBanner: $('alert-banner'),
    alertIcon: $('alert-icon'),
    alertText: $('alert-text'),
    btnCloseAlert: $('btn-close-alert'),
    teamPosLabel: $('team-pos-label'),
    timePosLabel: $('time-pos-label'),
    teamLegend: $('team-legend'),
    timeLegend: $('time-legend'),
    teamBoardWrap: $('team-board-wrap'),
    timeBoardWrap: $('time-board-wrap'),
    teamTrackSvg: $('team-track-svg'),
    timeTrackSvg: $('time-track-svg'),
    phaseIdle: $('phase-idle'),
    phasePlaying: $('phase-playing'),
    phaseResolving: $('phase-resolving'),
    phaseGameover: $('phase-gameover'),
    idleExplainerTitle: $('idle-explainer-title'),
    idleZonePill: $('idle-zone-pill'),
    idleTargetWords: $('idle-target-words'),
    idleTimerPreview: $('idle-timer-preview'),
    idlePenaltyPreview: $('idle-penalty-preview'),
    idleRuleCount: $('idle-rule-count'),
    btnStartTurn: $('btn-start-turn'),
    btnEditPlayersQuick: $('btn-edit-players-quick'),
    timerRing: $('timer-ring'),
    timerDisplay: $('timer-display'),
    playingExplainer: $('playing-explainer'),
    playingTimeoutPill: $('playing-timeout-pill'),
    playingPenaltyLive: $('playing-penalty-live'),
    playingRemainingBalls: $('playing-remaining-balls'),
    btnUndoWord: $('btn-undo-word'),
    btnPause: $('btn-pause'),
    pauseIcon: $('pause-icon'),
    pauseLabel: $('pause-label'),
    wordProgressText: $('word-progress-text'),
    wordProgressDots: $('word-progress-dots'),
    wordCardContent: $('word-card-content'),
    wordCategoryBadge: $('word-category-badge'),
    currentWord: $('current-word'),
    pauseOverlay: $('pause-overlay'),
    btnResume: $('btn-resume'),
    btnCorrect: $('btn-correct'),
    btnSkip: $('btn-skip'),
    resolveTitle: $('resolve-title'),
    resolveStatusTag: $('resolve-status-tag'),
    resBoxForward: $('res-box-forward'),
    resBoxBack: $('res-box-back'),
    resBoxNet: $('res-box-net'),
    resForwardVal: $('res-forward-val'),
    resBackVal: $('res-back-val'),
    resNetVal: $('res-net-val'),
    resPosSummary: $('res-pos-summary'),
    resWordsChips: $('res-words-chips'),
    btnNextTurn: $('btn-next-turn'),
    gameoverEmblem: $('gameover-emblem'),
    gameoverTitle: $('gameover-title'),
    gameoverSubtitle: $('gameover-subtitle'),
    statTurns: $('stat-turns'),
    statWords: $('stat-words'),
    statTimeouts: $('stat-timeouts'),
    statDuration: $('stat-duration'),
    btnPlayAgain: $('btn-play-again'),
    btnGameoverSettings: $('btn-gameover-settings'),
    totalWordsBadge: $('total-words-badge'),
    playersPills: $('players-pills'),
    btnManagePlayers: $('btn-manage-players'),
    turnLogList: $('turn-log-list'),
    modalRules: $('modal-rules'),
    btnCloseRules: $('btn-close-rules'),
    modalSettings: $('modal-settings'),
    btnCloseSettings: $('btn-close-settings'),
    inputPlayerName: $('input-player-name'),
    btnAddPlayer: $('btn-add-player'),
    settingsPlayersList: $('settings-players-list'),
    cfgTeam4: $('cfg-team-4'),
    cfgTeam6: $('cfg-team-6'),
    cfgTeam8: $('cfg-team-8'),
    cfgTime1: $('cfg-time-1'),
    cfgTime2: $('cfg-time-2'),
    cfgTime3: $('cfg-time-3'),
    cfgTime5: $('cfg-time-5'),
    cfgTurnSeconds: $('cfg-turn-seconds'),
    cfgCarryTimer: $('cfg-carry-timer'),
    cfgCustomWords: $('cfg-custom-words'),
    btnSavePlayersOnly: $('btn-save-players-only'),
    btnApplySettings: $('btn-apply-settings'),
    confettiCanvas: $('confetti-canvas')
  };

  // ============================================================
  // 5. THEME MANAGER (Light / Dark)
  // ============================================================
  function applyTheme(mode) {
    const isDark = mode === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    els.iconSun.classList.toggle('hidden', !isDark);
    els.iconMoon.classList.toggle('hidden', isDark);
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch (_) {}
    renderBoards();
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch (_) {}
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  }

  // ============================================================
  // 6. HELPERS & COLORS
  // ============================================================
  const TEAM_TIER_COLORS = {
    1: '#10b981',
    2: '#f59e0b',
    3: '#f43f5e',
    4: '#eab308'
  };

  const TIME_TIER_COLORS = {
    1: '#0ea5e9',
    2: '#f59e0b',
    3: '#f97316',
    4: '#ef4444',
    5: '#991b1b'
  };

  function formatClock(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function currentExplainerName() {
    if (config.players.length === 0) return null;
    return config.players[state.playerIndex % config.players.length];
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let alertTimerId = null;
  function showAlert(icon, text, variant = 'info', autoHideMs = 5500) {
    if (alertTimerId) clearTimeout(alertTimerId);
    els.alertIcon.textContent = icon;
    els.alertText.textContent = text;
    els.alertBanner.classList.remove('hidden');

    if (variant === 'danger') {
      els.alertBanner.style.backgroundColor = 'color-mix(in srgb, var(--error) 14%, var(--card))';
      els.alertBanner.style.borderColor = 'color-mix(in srgb, var(--error) 45%, var(--border))';
    } else if (variant === 'success') {
      els.alertBanner.style.backgroundColor = 'color-mix(in srgb, var(--success) 14%, var(--card))';
      els.alertBanner.style.borderColor = 'color-mix(in srgb, var(--success) 45%, var(--border))';
    } else if (variant === 'warning') {
      els.alertBanner.style.backgroundColor = 'color-mix(in srgb, var(--warning) 15%, var(--card))';
      els.alertBanner.style.borderColor = 'color-mix(in srgb, var(--warning) 45%, var(--border))';
    } else {
      els.alertBanner.style.backgroundColor = 'var(--card)';
      els.alertBanner.style.borderColor = 'var(--border)';
    }

    if (autoHideMs > 0) {
      alertTimerId = setTimeout(() => els.alertBanner.classList.add('hidden'), autoHideMs);
    }
  }

  function hideAlert() {
    if (alertTimerId) clearTimeout(alertTimerId);
    els.alertBanner.classList.add('hidden');
  }

  // ============================================================
  // 7. RESPONSIVE SERPENTINE SVG BOARD RENDERER
  // ============================================================
  function computeSerpentineCoords(count, containerWidth, maxPerRowDesktop = 10) {
    const w = Math.max(300, containerWidth || 680);
    const perRow = w < 440 ? 5 : w < 620 ? 7 : maxPerRowDesktop;
    const rows = Math.ceil(count / perRow);
    const padX = w < 440 ? 28 : 40;
    const padTop = 54;
    const padBottom = 42;
    const rowGap = rows > 1 ? 84 : 0;
    const usableW = Math.max(200, w - padX * 2);
    const colsInGrid = Math.min(count, perRow);
    const stepX = colsInGrid > 1 ? usableW / (colsInGrid - 1) : 0;
    const radius = w < 440 ? 17 : 20;

    const pts = [];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / perRow);
      const colInRow = i % perRow;
      const isReversed = r % 2 === 1;
      const c = isReversed ? (perRow - 1 - colInRow) : colInRow;
      const x = padX + c * stepX;
      const y = padTop + r * rowGap;
      pts.push({ x, y, r, c, isReversed });
    }

    const height = padTop + (rows - 1) * rowGap + padBottom;
    return { pts, width: w, height, radius, perRow, rowGap, padX };
  }

  function buildSerpentinePath(pts, rowGap, padX = 38) {
    if (pts.length === 0) return '';
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      if (prev.r === curr.r) {
        d += ` L ${curr.x} ${curr.y}`;
      } else {
        const turnDir = prev.isReversed ? -1 : 1;
        const ctrlOffset = Math.min(Math.max(16, padX - 4), rowGap * 0.45);
        const cx = prev.x + turnDir * ctrlOffset;
        d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
      }
    }
    return d;
  }

  function renderTrackSvg(type) {
    const isTeam = type === 'team';
    const svg = isTeam ? els.teamTrackSvg : els.timeTrackSvg;
    const wrap = isTeam ? els.teamBoardWrap : els.timeBoardWrap;
    const track = isTeam ? state.teamTrack : state.timeTrack;
    const activePos = isTeam ? state.visualTeamPos : state.visualTimePos;
    const tierColors = isTeam ? TEAM_TIER_COLORS : TIME_TIER_COLORS;

    if (!track.length) return;
    const width = wrap.clientWidth - 16;
    const layout = computeSerpentineCoords(track.length, width, isTeam ? 10 : 9);

    svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    svg.setAttribute('height', layout.height);

    const pathD = buildSerpentinePath(layout.pts, layout.rowGap, layout.padX);
    const passedPts = layout.pts.slice(0, activePos + 1);
    const passedD = buildSerpentinePath(passedPts, layout.rowGap, layout.padX);

    let html = `<path d="${pathD}" fill="none" stroke="var(--border)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity="0.75"></path>`;

    if (passedPts.length > 1) {
      const activeStroke = isTeam ? 'var(--primary)' : 'var(--error)';
      html += `<path d="${passedD}" fill="none" stroke="${activeStroke}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"></path>`;
    }

    track.forEach((node, idx) => {
      const p = layout.pts[idx];
      const color = tierColors[node.tier];
      const isCurrent = idx === activePos;
      const isPassed = idx < activePos;
      const isEnd = isTeam ? node.isGoal : node.isLose;
      const r = isEnd ? layout.radius + 2 : layout.radius;

      const fill = isCurrent || isEnd
        ? color
        : isPassed
          ? `color-mix(in srgb, ${color} 28%, var(--card))`
          : `color-mix(in srgb, ${color} 15%, var(--card))`;

      const strokeW = isCurrent ? 3 : isEnd ? 2.5 : 2;
      const textColor = isCurrent || isEnd ? '#ffffff' : 'var(--foreground)';
      const label = isTeam
        ? (node.isGoal ? '★' : String(node.words))
        : (node.isLose ? '✕' : `-${node.penalty}`);

      html += `<g>`;
      if (isCurrent) {
        html += `<circle cx="${p.x}" cy="${p.y}" r="${r + 6}" fill="${color}" opacity="0.2"></circle>`;
      }
      html += `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${fill}" stroke="${color}" stroke-width="${strokeW}"></circle>`;
      html += `<text x="${p.x}" y="${p.y + 4.5}" text-anchor="middle" font-size="${isEnd ? 15 : 13}" font-weight="800" fill="${textColor}">${label}</text>`;

      if (idx === 0) {
        html += `<text x="${p.x}" y="${p.y + r + 14}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--muted-foreground)">Alku</text>`;
      } else if (isEnd) {
        html += `<text x="${p.x}" y="${p.y + r + 14}" text-anchor="middle" font-size="12" font-weight="700" fill="${color}">${isTeam ? 'MAALI' : 'LOPPU'}</text>`;
      }
      html += `</g>`;
    });

    const pawnPt = layout.pts[activePos] || layout.pts[0];
    if (pawnPt) {
      const pawnId = isTeam ? 'team-pawn' : 'time-pawn';
      const badgeBg = isTeam ? 'var(--primary)' : 'var(--error)';
      const pawnLabel = isTeam ? 'TIIMI' : 'AIKA';
      const py = pawnPt.y - layout.radius - 13;

      html += `
        <g id="${pawnId}" class="pawn-group" transform="translate(${pawnPt.x}, ${py})">
          <rect x="-24" y="-12" width="48" height="20" rx="10" fill="${badgeBg}" stroke="var(--card)" stroke-width="2"></rect>
          <polygon points="-5,7 5,7 0,13" fill="${badgeBg}"></polygon>
          <text x="0" y="2" text-anchor="middle" font-size="12" font-weight="800" fill="#ffffff">${pawnLabel}</text>
        </g>
      `;
    }

    svg.innerHTML = html;
  }

  function renderLegends() {
    const teamParts = [];
    if (config.team4 > 0) teamParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${TEAM_TIER_COLORS[1]}"></span>4 sanaa (${config.team4})</span>`);
    if (config.team6 > 0) teamParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${TEAM_TIER_COLORS[2]}"></span>6 sanaa (${config.team6})</span>`);
    if (config.team8 > 0) teamParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${TEAM_TIER_COLORS[3]}"></span>8 sanaa (${config.team8})</span>`);
    els.teamLegend.innerHTML = teamParts.join('');

    const timeParts = [];
    if (config.time1 > 0) timeParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${TIME_TIER_COLORS[1]}"></span>−1 (${config.time1})</span>`);
    if (config.time2 > 0) timeParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${TIME_TIER_COLORS[2]}"></span>−2 (${config.time2})</span>`);
    if (config.time3 > 0) timeParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${TIME_TIER_COLORS[3]}"></span>−3 (${config.time3})</span>`);
    if (config.time5 > 0) timeParts.push(`<span class="legend-item"><span class="legend-swatch" style="background:${TIME_TIER_COLORS[4]}"></span>−5 (${config.time5})</span>`);
    els.timeLegend.innerHTML = timeParts.join('');
  }

  function renderBoards() {
    if (!state.teamTrack.length) return;
    renderTrackSvg('team');
    renderTrackSvg('time');

    const teamTotal = state.teamTrack.length;
    const teamNode = state.teamTrack[state.visualTeamPos];
    els.teamPosLabel.textContent = teamNode.isGoal
      ? `MAALI! (${teamTotal} / ${teamTotal})`
      : `Pallo ${state.visualTeamPos + 1} / ${teamTotal} · ${teamNode.words} sanaa`;

    const timeTotal = state.timeTrack.length;
    const timeNode = state.timeTrack[state.visualTimePos];
    els.timePosLabel.textContent = timeNode.isLose
      ? `AIKA LOPPUI! (${timeTotal} / ${timeTotal})`
      : `Pallo ${state.visualTimePos + 1} / ${timeTotal} · Rangaistus −${timeNode.penalty}`;
  }

  function pulsePawn(type, animClass = 'animate-hop') {
    const el = $(type === 'team' ? 'team-pawn' : 'time-pawn');
    if (!el) return;
    const inner = el.querySelector('rect');
    if (inner) {
      inner.classList.remove(animClass);
      void inner.offsetWidth;
      inner.classList.add(animClass);
    }
  }

  // ============================================================
  // 8. UI RENDERING
  // ============================================================
  function renderPlayersSidebar() {
    if (config.players.length === 0) {
      els.playersPills.innerHTML = '<span class="muted-text" style="margin:0;">Vapaa vuorojärjestys (lisää halutessasi nimet)</span>';
      return;
    }
    const activeIdx = state.playerIndex % config.players.length;
    els.playersPills.innerHTML = config.players.map((name, i) => {
      const isCurrent = i === activeIdx;
      return `<span class="chip" style="${isCurrent ? 'background-color: var(--primary); color: #ffffff;' : 'border: 1px solid var(--border); color: var(--muted-foreground);'}">${isCurrent ? '▶ ' : ''}${escapeHtml(name)}</span>`;
    }).join('');
  }

  function renderSettingsPlayers() {
    if (config.players.length === 0) {
      els.settingsPlayersList.innerHTML = '<span class="muted-text" style="margin:0;">Ei nimettyjä pelaajia vielä.</span>';
      return;
    }
    els.settingsPlayersList.innerHTML = config.players.map((name, idx) => `
      <span class="chip surface-subtle" style="display:inline-flex; align-items:center; gap:6px;">
        ${escapeHtml(name)}
        <button type="button" data-rm-player="${idx}" style="background:none; border:none; cursor:pointer; font-weight:700; opacity:0.7; padding:0;" aria-label="Poista ${escapeHtml(name)}">✕</button>
      </span>
    `).join('');
  }

  function renderTurnLog() {
    els.totalWordsBadge.textContent = `${state.totalWordsExplained} sanaa`;
    if (state.history.length === 0) {
      els.turnLogList.innerHTML = '<div class="surface-subtle turn-log-empty">Pelatut vuorot ilmestyvät tähän.</div>';
      return;
    }
    els.turnLogList.innerHTML = state.history.slice().reverse().map((item) => {
      const netSign = item.net > 0 ? `+${item.net}` : String(item.net);
      const netColor = item.net > 0 ? 'var(--success)' : item.net < 0 ? 'var(--error)' : 'var(--muted-foreground)';
      const timeoutTag = item.timeouts > 0
        ? `<span class="timeout-pill">${item.timeouts}× aika täyteen</span>`
        : `<span style="color:var(--muted-foreground);">Ajassa</span>`;
      const outcomeNote = item.outcome === 'lost'
        ? `<div style="font-weight:700; margin-top:4px; color: var(--error);">Tiimalasi saavutti viimeisen pallon!</div>`
        : item.outcome === 'won'
          ? `<div style="font-weight:700; margin-top:4px; color: var(--success);">MAALI! Tiimi voitti!</div>`
          : `<div class="tabular-nums" style="color:var(--muted-foreground); margin-top:4px;">+${item.words} sanaa − ${item.penalty} tiimalasi = <strong style="color:${netColor}">${netSign}</strong> (Pallo ${item.fromPos + 1} → ${item.toPos + 1})</div>`;

      return `
        <div class="surface-subtle turn-log-item">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <span style="font-weight:700;">Vuoro ${item.turn}${item.explainer ? ` · ${escapeHtml(item.explainer)}` : ''}</span>
            ${timeoutTag}
          </div>
          ${outcomeNote}
        </div>
      `;
    }).join('');
  }

  function renderModeUi() {
    const isHard = config.wordMode === 'hard';
    if (els.btnModeEasy && els.btnModeHard) {
      els.btnModeEasy.classList.toggle('active-easy', !isHard);
      els.btnModeHard.classList.toggle('active-hard', isHard);
      els.btnModeEasy.setAttribute('aria-pressed', String(!isHard));
      els.btnModeHard.setAttribute('aria-pressed', String(isHard));
    }
    const modeLabel = isHard ? 'Vaikea versio' : 'Helppo versio';
    const wordSuffix = isHard ? 'haastavaa sanaa' : 'arkista sanaa';
    els.wordbankSubtitle.textContent = `${modeLabel} · ${totalWordPoolCount().toLocaleString('fi-FI')} ${wordSuffix}`;
  }

  function renderSettingsModeCards(mode) {
    const isHard = mode === 'hard';
    if (els.cfgModeEasy && els.cfgModeHard) {
      els.cfgModeEasy.classList.toggle('selected-easy', !isHard);
      els.cfgModeHard.classList.toggle('selected-hard', isHard);
    }
  }

  function switchWordMode(nextMode) {
    const normalized = nextMode === 'hard' ? 'hard' : 'easy';
    if (config.wordMode === normalized) return;

    config.wordMode = normalized;
    state.pendingWordMode = normalized;
    persistConfig();

    const inProgress = state.phase !== 'idle' || state.history.length > 0 || state.turnNumber > 1;
    if (inProgress) {
      resetGame();
      const label = normalized === 'hard'
        ? `Vaikea versio valittu (${totalWordPoolCount().toLocaleString('fi-FI')} haastavaa sanaa) — uusi peli aloitettu!`
        : `Helppo versio valittu (${totalWordPoolCount().toLocaleString('fi-FI')} arkista sanaa) — uusi peli aloitettu!`;
      showAlert(normalized === 'hard' ? '🔥' : '✓', label, normalized === 'hard' ? 'warning' : 'success', 4000);
    } else {
      initDeck();
      renderPhase();
      const label = normalized === 'hard'
        ? `Vaikea versio käytössä — pelkästään haastavia sanoja (${totalWordPoolCount().toLocaleString('fi-FI')} sanaa).`
        : `Helppo versio käytössä — arkiset sanat (${totalWordPoolCount().toLocaleString('fi-FI')} sanaa).`;
      showAlert(normalized === 'hard' ? '🔥' : '✓', label, normalized === 'hard' ? 'warning' : 'success', 3500);
    }
  }

  function renderPhase() {
    renderModeUi();
    els.headerTurnBadge.textContent = `Vuoro ${state.turnNumber}`;
    els.phaseIdle.classList.toggle('hidden', state.phase !== 'idle');
    els.phasePlaying.classList.toggle('hidden', state.phase !== 'playing' && state.phase !== 'paused');
    els.phaseResolving.classList.toggle('hidden', state.phase !== 'resolving');
    els.phaseGameover.classList.toggle('hidden', state.phase !== 'won' && state.phase !== 'lost');

    const teamNode = state.teamTrack[state.teamPos];
    const timeNode = state.timeTrack[state.timePos];

    if (state.phase === 'idle') {
      const name = currentExplainerName();
      els.idleExplainerTitle.textContent = name ? `Selittäjä: ${name}` : 'Valmiina vuoroon!';
      els.idleTargetWords.textContent = String(teamNode.words);
      els.idleRuleCount.textContent = String(teamNode.words);

      const previewMs = config.carryTimer && state.carriedRemainingMs !== null
        ? state.carriedRemainingMs
        : config.turnSeconds * 1000;
      els.idleTimerPreview.textContent = formatClock(previewMs);
      els.idlePenaltyPreview.textContent = `−${timeNode.penalty}`;

      const zColor = TEAM_TIER_COLORS[teamNode.tier];
      els.idleZonePill.textContent = `${teamNode.words} sanaa / vuoro`;
      els.idleZonePill.style.backgroundColor = `color-mix(in srgb, ${zColor} 16%, transparent)`;
      els.idleZonePill.style.borderColor = `color-mix(in srgb, ${zColor} 45%, var(--border))`;
      els.idleZonePill.style.color = zColor;
    }

    if (state.phase === 'playing' || state.phase === 'paused') {
      const name = currentExplainerName();
      els.playingExplainer.textContent = name ? `Selittää: ${name}` : `Vuoro ${state.turnNumber}`;
      els.playingPenaltyLive.textContent = `−${timeNode.penalty}`;
      els.playingRemainingBalls.textContent = String(state.timeTrack.length - 1 - state.timePos);

      if (state.turnTimeouts > 0) {
        els.playingTimeoutPill.classList.remove('hidden');
        els.playingTimeoutPill.textContent = `+${state.turnTimeouts} aikalisä${state.turnTimeouts > 1 ? 'ä' : ''}`;
      } else {
        els.playingTimeoutPill.classList.add('hidden');
      }

      els.btnUndoWord.disabled = state.turnWordsDone.length === 0 || state.phase === 'paused';
      els.pauseOverlay.classList.toggle('hidden', state.phase !== 'paused');
      els.pauseIcon.textContent = state.phase === 'paused' ? '▶' : '⏸';
      els.pauseLabel.textContent = state.phase === 'paused' ? 'Jatka' : 'Tauko';

      renderWordProgress();
      renderTimerUi();
    }

    if (state.phase === 'won' || state.phase === 'lost') {
      const won = state.phase === 'won';
      els.gameoverEmblem.textContent = won ? '🏆' : '⌛';
      els.gameoverTitle.textContent = won ? 'Tiimi voitti!' : 'Aika voitti!';
      els.gameoverSubtitle.textContent = won
        ? 'Loistavaa tiimityötä! Selititte tienne maaliin ennen kuin tiimalasi ehti reittinsä loppuun.'
        : state.resolveData && state.resolveData.lostByTurnEnd
          ? `Vuoron päättyessä tiimalasi siirtyi Ajan reitin viimeiselle pallolle. Tiimi pääsi pallolle ${state.teamPos + 1} / ${state.teamTrack.length}.`
          : `Tiimalasi saavutti Ajan reitin viimeisen pallon kesken vuoron. Tiimi pääsi pallolle ${state.teamPos + 1} / ${state.teamTrack.length}.`;
      els.statTurns.textContent = String(state.history.length);
      els.statWords.textContent = String(state.totalWordsExplained);
      els.statTimeouts.textContent = String(state.totalTimeouts);
      els.statDuration.textContent = formatClock(state.totalActiveMs);
    }

    renderPlayersSidebar();
    renderTurnLog();
  }

  function renderWordProgress() {
    const done = state.turnWordsDone.length;
    const total = state.targetWords;
    els.wordProgressText.textContent = `${done} / ${total} sanaa selitetty`;

    let dotsHtml = '';
    for (let i = 0; i < total; i++) {
      const filled = i < done;
      dotsHtml += `<div class="progress-bar-seg" style="background-color: ${filled ? 'var(--success)' : 'var(--border)'};"></div>`;
    }
    els.wordProgressDots.innerHTML = dotsHtml;
  }

  function renderCurrentWord() {
    if (!state.currentWord) return;
    els.wordCategoryBadge.textContent = state.currentWord.c;
    els.currentWord.textContent = state.currentWord.w;
    els.wordCardContent.classList.remove('word-enter');
    void els.wordCardContent.offsetWidth;
    els.wordCardContent.classList.add('word-enter');
  }

  function renderTimerUi() {
    const totalMs = config.turnSeconds * 1000;
    const ratio = Math.max(0, Math.min(1, state.remainingMs / totalMs));
    const circumference = 2 * Math.PI * 27;
    els.timerRing.style.strokeDashoffset = String(circumference * (1 - ratio));
    els.timerDisplay.textContent = formatClock(state.remainingMs);

    const secsLeft = Math.ceil(state.remainingMs / 1000);
    if (secsLeft <= 5) {
      els.timerRing.style.stroke = 'var(--error)';
      els.timerDisplay.style.color = 'var(--error)';
      els.timerDisplay.classList.add('timer-urgent');
    } else if (secsLeft <= 15) {
      els.timerRing.style.stroke = 'var(--warning)';
      els.timerDisplay.style.color = 'var(--warning)';
      els.timerDisplay.classList.remove('timer-urgent');
    } else {
      els.timerRing.style.stroke = 'var(--primary)';
      els.timerDisplay.style.color = 'var(--foreground)';
      els.timerDisplay.classList.remove('timer-urgent');
    }
  }

  // ============================================================
  // 9. CORE GAMEPLAY LOOP
  // ============================================================
  function resetGame() {
    stopTimer();
    clearResolveAnimations();
    stopConfetti();
    hideAlert();

    const { teamTrack, timeTrack } = buildTracks(config);
    state.teamTrack = teamTrack;
    state.timeTrack = timeTrack;
    state.teamPos = 0;
    state.timePos = 0;
    state.visualTeamPos = 0;
    state.visualTimePos = 0;
    state.turnNumber = 1;
    state.playerIndex = 0;
    state.phase = 'idle';
    state.turnWordsDone = [];
    state.turnTimeouts = 0;
    state.currentWord = null;
    state.remainingMs = config.turnSeconds * 1000;
    state.carriedRemainingMs = null;
    state.resolveData = null;
    state.history = [];
    state.totalWordsExplained = 0;
    state.totalTimeouts = 0;
    state.totalActiveMs = 0;

    initDeck();
    renderLegends();
    renderBoards();
    renderPhase();
  }

  function startTurn() {
    if (state.phase !== 'idle') return;
    hideAlert();
    const teamNode = state.teamTrack[state.teamPos];
    state.targetWords = teamNode.words;
    state.turnWordsDone = [];
    state.turnTimeouts = 0;
    state.resolveData = null;
    state.remainingMs = (config.carryTimer && state.carriedRemainingMs !== null)
      ? state.carriedRemainingMs
      : config.turnSeconds * 1000;
    state.carriedRemainingMs = null;
    state.lastSecondTicked = null;
    state.phase = 'playing';

    state.currentWord = drawWord();
    renderPhase();
    renderCurrentWord();
    startTimer();
  }

  function startTimer() {
    stopTimer();
    state.lastTickTime = performance.now();
    const loop = (now) => {
      if (state.phase !== 'playing') return;
      const dt = now - state.lastTickTime;
      state.lastTickTime = now;
      state.remainingMs -= dt;
      state.totalActiveMs += dt;

      const secLeft = Math.ceil(state.remainingMs / 1000);
      if (secLeft <= 5 && secLeft >= 1 && secLeft !== state.lastSecondTicked) {
        state.lastSecondTicked = secLeft;
        Sound.tick();
      }

      if (state.remainingMs <= 0) {
        handleMinuteExpired();
        if (state.phase !== 'playing') return;
      }

      renderTimerUi();
      state.timerRafId = requestAnimationFrame(loop);
    };
    state.timerRafId = requestAnimationFrame(loop);
  }

  function stopTimer() {
    if (state.timerRafId !== null) {
      cancelAnimationFrame(state.timerRafId);
      state.timerRafId = null;
    }
  }

  function handleMinuteExpired() {
    state.turnTimeouts += 1;
    state.totalTimeouts += 1;
    state.timePos += 1;
    state.visualTimePos = state.timePos;
    Sound.timeout();
    renderBoards();
    pulsePawn('time', 'animate-sand-shake');

    const timeNode = state.timeTrack[state.timePos];
    if (timeNode.isLose) {
      stopTimer();
      state.phase = 'lost';
      state.history.push({
        turn: state.turnNumber,
        explainer: currentExplainerName(),
        words: state.turnWordsDone.length,
        penalty: 0,
        net: 0,
        fromPos: state.teamPos,
        toPos: state.teamPos,
        timeouts: state.turnTimeouts,
        outcome: 'lost'
      });
      Sound.lose();
      showAlert('⌛', 'Aika pääsi reittinsä viimeiseen palloon — peli päättyi!', 'danger', 0);
      renderPhase();
      return;
    }

    state.remainingMs = config.turnSeconds * 1000;
    state.lastSecondTicked = null;
    showAlert(
      '⌛',
      `Minuutti täynnä! Tiimalasi liikkui eteenpäin (rangaistus nyt −${timeNode.penalty}) ja uusi ${formatClock(config.turnSeconds * 1000)} alkoi!`,
      'warning',
      6000
    );
    renderPhase();
  }

  function markCorrect() {
    if (state.phase !== 'playing' || !state.currentWord) return;
    state.turnWordsDone.push(state.currentWord);
    state.totalWordsExplained += 1;

    if (state.turnWordsDone.length >= state.targetWords) {
      Sound.turnComplete();
      finishTurn();
    } else {
      Sound.correct();
      state.currentWord = drawWord();
      renderPhase();
      renderCurrentWord();
    }
  }

  function skipWord() {
    if (state.phase !== 'playing' || !state.currentWord) return;
    Sound.skip();
    returnWordToDeck(state.currentWord);
    state.currentWord = drawWord();
    renderCurrentWord();
  }

  function undoLastWord() {
    if (state.phase !== 'playing' || state.turnWordsDone.length === 0) return;
    if (state.currentWord) {
      returnWordToDeck(state.currentWord);
    }
    state.currentWord = state.turnWordsDone.pop();
    state.totalWordsExplained = Math.max(0, state.totalWordsExplained - 1);
    Sound.skip();
    renderPhase();
    renderCurrentWord();
  }

  function togglePause() {
    if (state.phase === 'playing') {
      stopTimer();
      state.phase = 'paused';
      renderPhase();
    } else if (state.phase === 'paused') {
      state.phase = 'playing';
      renderPhase();
      startTimer();
    }
  }

  function clearResolveAnimations() {
    state.resolveTimeoutIds.forEach((id) => clearTimeout(id));
    state.resolveTimeoutIds = [];
  }

  function finishTurn() {
    stopTimer();
    if (config.carryTimer) {
      state.carriedRemainingMs = Math.max(1000, state.remainingMs);
    }

    const fromPos = state.teamPos;
    const wordsExplained = state.turnWordsDone.length;
    const penalty = state.timeTrack[state.timePos].penalty;
    const goalIndex = state.teamTrack.length - 1;

    const rawAfterForward = fromPos + wordsExplained;
    const rawFinal = rawAfterForward - penalty;
    const won = rawFinal >= goalIndex;
    const toPos = won ? goalIndex : Math.max(0, rawFinal);
    const net = rawFinal - fromPos;

    // Aika liikkuu aina +1 pallon eteenpäin myös vuoron päättyessä (ellei tiimi jo voittanut)
    let newTimePos = state.timePos;
    let lostByTurnEnd = false;
    let nextPenalty = penalty;

    if (!won && state.timePos < state.timeTrack.length - 1) {
      newTimePos = state.timePos + 1;
      state.timePos = newTimePos;
      state.totalTimeouts += 1;
      const nextTimeNode = state.timeTrack[newTimePos];
      lostByTurnEnd = nextTimeNode.isLose;
      nextPenalty = nextTimeNode.penalty;
    }

    state.teamPos = toPos;
    state.phase = 'resolving';
    state.resolveData = {
      fromPos,
      toPos,
      wordsExplained,
      penalty,
      net,
      won,
      goalIndex,
      newTimePos,
      nextPenalty,
      lostByTurnEnd
    };

    state.history.push({
      turn: state.turnNumber,
      explainer: currentExplainerName(),
      words: wordsExplained,
      penalty,
      net,
      fromPos,
      toPos,
      timeouts: state.turnTimeouts,
      outcome: won ? 'won' : lostByTurnEnd ? 'lost' : 'continue'
    });

    els.resolveTitle.textContent = won
      ? 'Kaikki sanat selitetty — matkalla maaliin!'
      : 'Kaikki sanat selitetty!';
    els.resolveStatusTag.textContent = 'Liikutaan eteenpäin...';
    els.resForwardVal.textContent = `+${wordsExplained}`;
    els.resBackVal.textContent = `−${penalty}`;
    els.resNetVal.textContent = net > 0 ? `+${net}` : String(net);
    els.resNetVal.style.color = net > 0 ? 'var(--success)' : net < 0 ? 'var(--error)' : 'var(--foreground)';
    els.resPosSummary.textContent = won
      ? `Pallo ${fromPos + 1} → MAALI!`
      : `Pallo ${fromPos + 1} → ${toPos + 1}`;
    els.resWordsChips.innerHTML = state.turnWordsDone
      .map((item) => `<span class="chip surface-subtle">${escapeHtml(item.w)}</span>`)
      .join('');

    const timeNoteEl = $('res-time-advance-note');
    if (timeNoteEl) {
      if (won) {
        timeNoteEl.classList.add('hidden');
      } else {
        timeNoteEl.classList.remove('hidden');
        timeNoteEl.textContent = lostByTurnEnd
          ? '⌛ Vuoron päättyessä tiimalasi siirtyy +1 pallon eteenpäin — viimeiselle pallolle (LOPPU)!'
          : `⌛ Vuoron päättyessä tiimalasi siirtyy +1 pallon eteenpäin (seuraavan vuoron rangaistus −${nextPenalty}).`;
      }
    }

    els.btnNextTurn.textContent = won
      ? 'Näytä voitto! 🏆'
      : lostByTurnEnd
        ? 'Näytä lopputulos ⌛'
        : 'Seuraava vuoro →';

    renderPhase();
    runMovementAnimation(state.resolveData);
  }

  function runMovementAnimation(data) {
    clearResolveAnimations();
    const { fromPos, toPos, wordsExplained, penalty, won, goalIndex, newTimePos, nextPenalty, lostByTurnEnd } = data;
    let delay = 220;
    const stepMs = 230;

    els.resBoxForward.style.borderColor = 'var(--success)';
    els.resBoxBack.style.borderColor = 'var(--border)';

    const forwardTargetVisual = Math.min(goalIndex, fromPos + wordsExplained);
    const forwardHops = forwardTargetVisual - fromPos;

    for (let i = 1; i <= forwardHops; i++) {
      const nextPos = fromPos + i;
      const id = setTimeout(() => {
        state.visualTeamPos = nextPos;
        renderBoards();
        pulsePawn('team', 'animate-hop');
        Sound.stepForward(i);
      }, delay);
      state.resolveTimeoutIds.push(id);
      delay += stepMs;
    }

    const current = forwardTargetVisual;

    if (!won) {
      delay += 340;
      const idHighlightBack = setTimeout(() => {
        els.resBoxForward.style.borderColor = 'var(--border)';
        els.resBoxBack.style.borderColor = 'var(--error)';
        els.resolveStatusTag.textContent = `Tiimalasi vetää −${penalty} askelta...`;
        pulsePawn('time', 'animate-sand-shake');
      }, delay);
      state.resolveTimeoutIds.push(idHighlightBack);
      delay += 320;

      const backHops = Math.max(0, current - toPos);
      for (let i = 1; i <= backHops; i++) {
        const nextPos = current - i;
        const id = setTimeout(() => {
          state.visualTeamPos = nextPos;
          renderBoards();
          pulsePawn('team', 'animate-hop');
          Sound.stepBack(i);
        }, delay);
        state.resolveTimeoutIds.push(id);
        delay += stepMs;
      }

      // Vuoron lopun pakollinen +1 askel ajalle (tiimalasille)
      delay += 360;
      const idTimeStep = setTimeout(() => {
        els.resBoxBack.style.borderColor = 'var(--border)';
        state.visualTimePos = newTimePos;
        renderBoards();
        pulsePawn('time', 'animate-sand-shake');
        Sound.timeAdvance();
        els.resolveStatusTag.textContent = lostByTurnEnd
          ? 'Tiimalasi saavutti viimeisen pallon!'
          : `Tiimalasi eteni +1 (nyt −${nextPenalty})`;
      }, delay);
      state.resolveTimeoutIds.push(idTimeStep);
      delay += 320;
    }

    const idDone = setTimeout(() => {
      els.resBoxForward.style.borderColor = 'var(--border)';
      els.resBoxBack.style.borderColor = 'var(--border)';
      state.visualTeamPos = toPos;
      state.visualTimePos = state.timePos;
      renderBoards();

      if (won) {
        els.resolveStatusTag.textContent = 'MAALI SAAVUTETTU!';
        Sound.win();
        state.phase = 'won';
        renderPhase();
        launchConfetti();
      } else if (lostByTurnEnd) {
        Sound.lose();
        state.phase = 'lost';
        showAlert('⌛', 'Vuoron päättyessä tiimalasi siirtyi viimeiselle pallolle — aika voitti!', 'danger', 0);
        renderPhase();
      } else {
        els.resolveStatusTag.textContent = 'Siirto valmis';
      }
    }, delay + 180);
    state.resolveTimeoutIds.push(idDone);
  }

  function proceedToNextTurn() {
    if (state.phase !== 'resolving') return;
    clearResolveAnimations();
    els.resBoxForward.style.borderColor = 'var(--border)';
    els.resBoxBack.style.borderColor = 'var(--border)';

    state.visualTeamPos = state.teamPos;
    state.visualTimePos = state.timePos;
    renderBoards();

    if (state.resolveData && state.resolveData.won) {
      state.phase = 'won';
      Sound.win();
      renderPhase();
      launchConfetti();
      return;
    }

    if (state.resolveData && state.resolveData.lostByTurnEnd) {
      state.phase = 'lost';
      Sound.lose();
      showAlert('⌛', 'Vuoron päättyessä tiimalasi siirtyi viimeiselle pallolle — aika voitti!', 'danger', 0);
      renderPhase();
      return;
    }

    state.turnNumber += 1;
    state.playerIndex += 1;
    state.phase = 'idle';
    renderPhase();
  }

  // ============================================================
  // 10. VICTORY CONFETTI
  // ============================================================
  let confettiRaf = null;
  function launchConfetti() {
    const canvas = els.confettiCanvas;
    canvas.classList.remove('hidden');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext('2d');
    const colors = ['#10b981', '#f59e0b', '#0ea5e9', '#f43f5e', '#eab308'];
    const pieces = Array.from({ length: 110 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.4,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      vx: (Math.random() - 0.5) * 4,
      vy: 2.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    const start = performance.now();
    function draw(now) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06;
        p.rot += p.vrot;
        if (p.y < canvas.height + 30) alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (alive && now - start < 4500) {
        confettiRaf = requestAnimationFrame(draw);
      } else {
        stopConfetti();
      }
    }
    confettiRaf = requestAnimationFrame(draw);
  }

  function stopConfetti() {
    if (confettiRaf) {
      cancelAnimationFrame(confettiRaf);
      confettiRaf = null;
    }
    els.confettiCanvas.classList.add('hidden');
  }

  // ============================================================
  // 11. SETTINGS & MODALS
  // ============================================================
  function openSettings() {
    state.pendingWordMode = config.wordMode;
    renderSettingsModeCards(state.pendingWordMode);
    els.cfgTeam4.value = config.team4;
    els.cfgTeam6.value = config.team6;
    els.cfgTeam8.value = config.team8;
    els.cfgTime1.value = config.time1;
    els.cfgTime2.value = config.time2;
    els.cfgTime3.value = config.time3;
    els.cfgTime5.value = config.time5;
    els.cfgTurnSeconds.value = config.turnSeconds;
    els.cfgCarryTimer.checked = config.carryTimer;
    els.cfgCustomWords.value = config.customWords.join(', ');
    renderSettingsPlayers();
    els.modalSettings.classList.remove('hidden');
  }

  function closeSettings() {
    els.modalSettings.classList.add('hidden');
  }

  function addPlayerFromInput() {
    const name = els.inputPlayerName.value.trim();
    if (!name) return;
    config.players.push(name);
    els.inputPlayerName.value = '';
    persistConfig();
    renderSettingsPlayers();
    renderPlayersSidebar();
    if (state.phase === 'idle') renderPhase();
  }

  function clampInt(val, min, max, fallback) {
    const n = parseInt(val, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function applySettingsAndRestart() {
    const t4 = clampInt(els.cfgTeam4.value, 0, 15, 6);
    const t6 = clampInt(els.cfgTeam6.value, 0, 15, 6);
    const t8 = clampInt(els.cfgTeam8.value, 0, 15, 6);
    const m1 = clampInt(els.cfgTime1.value, 0, 12, 4);
    const m2 = clampInt(els.cfgTime2.value, 0, 12, 4);
    const m3 = clampInt(els.cfgTime3.value, 0, 12, 4);
    const m5 = clampInt(els.cfgTime5.value, 0, 12, 3);

    if (t4 + t6 + t8 < 1) {
      showAlert('⚠️', 'Tiimin reitillä täytyy olla vähintään 1 pallo.', 'warning');
      return;
    }
    if (m1 + m2 + m3 + m5 < 1) {
      showAlert('⚠️', 'Ajan reitillä täytyy olla vähintään 1 pallo.', 'warning');
      return;
    }

    config.wordMode = state.pendingWordMode === 'hard' ? 'hard' : 'easy';
    config.team4 = t4;
    config.team6 = t6;
    config.team8 = t8;
    config.time1 = m1;
    config.time2 = m2;
    config.time3 = m3;
    config.time5 = m5;
    config.turnSeconds = clampInt(els.cfgTurnSeconds.value, 15, 180, 60);
    config.carryTimer = els.cfgCarryTimer.checked;
    config.customWords = els.cfgCustomWords.value
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    persistConfig();
    closeSettings();
    resetGame();
    const versionText = config.wordMode === 'hard' ? 'Vaikea versio' : 'Helppo versio';
    showAlert('✓', `Asetukset tallennettu (${versionText}) ja uusi peli aloitettu!`, 'success', 3500);
  }

  // ============================================================
  // 12. EVENT LISTENERS & BOOT
  // ============================================================
  els.btnModeEasy.addEventListener('click', () => switchWordMode('easy'));
  els.btnModeHard.addEventListener('click', () => switchWordMode('hard'));

  els.cfgModeEasy.addEventListener('click', () => {
    state.pendingWordMode = 'easy';
    renderSettingsModeCards('easy');
  });
  els.cfgModeHard.addEventListener('click', () => {
    state.pendingWordMode = 'hard';
    renderSettingsModeCards('hard');
  });

  els.btnTheme.addEventListener('click', () => {
    const curr = document.documentElement.getAttribute('data-theme');
    applyTheme(curr === 'dark' ? 'light' : 'dark');
  });

  els.btnSound.addEventListener('click', () => {
    const on = Sound.toggle();
    els.iconSoundOn.classList.toggle('hidden', !on);
    els.iconSoundOff.classList.toggle('hidden', on);
  });

  els.btnRules.addEventListener('click', () => els.modalRules.classList.remove('hidden'));
  els.btnCloseRules.addEventListener('click', () => els.modalRules.classList.add('hidden'));
  els.modalRules.addEventListener('click', (e) => {
    if (e.target === els.modalRules) els.modalRules.classList.add('hidden');
  });

  els.btnSettings.addEventListener('click', openSettings);
  els.btnGameoverSettings.addEventListener('click', openSettings);
  els.btnManagePlayers.addEventListener('click', openSettings);
  els.btnEditPlayersQuick.addEventListener('click', openSettings);
  els.btnCloseSettings.addEventListener('click', closeSettings);
  els.modalSettings.addEventListener('click', (e) => {
    if (e.target === els.modalSettings) closeSettings();
  });

  els.btnAddPlayer.addEventListener('click', addPlayerFromInput);
  els.inputPlayerName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addPlayerFromInput();
    }
  });

  els.settingsPlayersList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rm-player]');
    if (!btn) return;
    const idx = parseInt(btn.getAttribute('data-rm-player'), 10);
    if (!Number.isNaN(idx)) {
      config.players.splice(idx, 1);
      persistConfig();
      renderSettingsPlayers();
      renderPlayersSidebar();
      if (state.phase === 'idle') renderPhase();
    }
  });

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      els.cfgTeam4.value = p.team4;
      els.cfgTeam6.value = p.team6;
      els.cfgTeam8.value = p.team8;
      els.cfgTime1.value = p.time1;
      els.cfgTime2.value = p.time2;
      els.cfgTime3.value = p.time3;
      els.cfgTime5.value = p.time5;
      els.cfgTurnSeconds.value = p.turnSeconds;
    });
  });

  els.btnSavePlayersOnly.addEventListener('click', () => {
    persistConfig();
    renderPlayersSidebar();
    if (state.phase === 'idle' || state.phase === 'playing' || state.phase === 'paused') {
      renderPhase();
    }
    closeSettings();
  });

  els.btnApplySettings.addEventListener('click', applySettingsAndRestart);

  els.btnReset.addEventListener('click', () => {
    const hadProgress = state.history.length > 0 || state.phase === 'playing';
    resetGame();
    if (hadProgress) showAlert('↻', 'Uusi peli aloitettu!', 'info', 2500);
  });

  els.btnCloseAlert.addEventListener('click', hideAlert);
  els.btnStartTurn.addEventListener('click', startTurn);
  els.btnCorrect.addEventListener('click', markCorrect);
  els.btnSkip.addEventListener('click', skipWord);
  els.btnUndoWord.addEventListener('click', undoLastWord);
  els.btnPause.addEventListener('click', togglePause);
  els.btnResume.addEventListener('click', togglePause);
  els.btnNextTurn.addEventListener('click', proceedToNextTurn);
  els.btnPlayAgain.addEventListener('click', resetGame);

  window.addEventListener('keydown', (e) => {
    if (!els.modalSettings.classList.contains('hidden') || !els.modalRules.classList.contains('hidden')) {
      if (e.key === 'Escape') {
        els.modalSettings.classList.add('hidden');
        els.modalRules.classList.add('hidden');
      }
      return;
    }
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (state.phase === 'playing') {
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        markCorrect();
      } else if (e.key.toLowerCase() === 's' || e.key === 'ArrowRight') {
        e.preventDefault();
        skipWord();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePause();
      }
    } else if (state.phase === 'paused' && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      togglePause();
    }
  });

  let resizeRaf = null;
  const onResize = () => {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => renderBoards());
  };
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(onResize);
    ro.observe(els.teamBoardWrap);
  } else {
    window.addEventListener('resize', onResize);
  }

  loadSavedConfig();
  initTheme();
  resetGame();
})();
