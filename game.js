(() => {
  "use strict";

  // --- DOM Elements ---
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hud = document.getElementById("hud");
  const hudHint = document.getElementById("hud-hint");
  const scoreVal = document.getElementById("score-val");
  const seasonVal = document.getElementById("season-val");
  const seasonPill = document.getElementById("season-pill");
  const patternVal = document.getElementById("pattern-val");
  const windVal = document.getElementById("wind-val");
  const harmonyWrap = document.getElementById("harmony-wrap");
  const harmonyFill = document.getElementById("harmony-fill");
  const threadWrap = document.getElementById("thread-wrap");
  const threadFill = document.getElementById("thread-fill");
  const muteBtn = document.getElementById("mute-btn");
  const pauseBtn = document.getElementById("pause-btn");

  const titleOverlay = document.getElementById("title-overlay");
  const pauseOverlay = document.getElementById("pause-overlay");
  const levelCompleteOverlay = document.getElementById("level-complete-overlay");
  const gameoverOverlay = document.getElementById("gameover-overlay");

  const startArcadeBtn = document.getElementById("start-arcade-btn");
  const startZenBtn = document.getElementById("start-zen-btn");
  const levelPills = document.querySelectorAll(".level-pill");
  const levelOneScoreEl = document.getElementById("level-one-score");
  const nextLevelBtn = document.getElementById("next-level-btn");
  const replayLevelBtn = document.getElementById("replay-level-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const restartBtn = document.getElementById("restart-btn");
  const pauseMuteBtn = document.getElementById("pause-mute-btn");
  const menuBtn = document.getElementById("menu-btn");
  const playAgainBtn = document.getElementById("play-again-btn");
  const gameoverMenuBtn = document.getElementById("gameover-menu-btn");

  const bestScoreDisplay = document.getElementById("best-score-display");
  const finalScoreEl = document.getElementById("final-score");
  const finalBestEl = document.getElementById("final-best");
  const finalBloomsEl = document.getElementById("final-blooms");
  const gameoverTitleEl = document.getElementById("gameover-title");
  const gameoverReasonEl = document.getElementById("gameover-reason");

  // --- Safe Storage ---
  const STORAGE_KEY = "bonsai_bobbin_best_v1";
  function loadBestScore() {
    try {
      return parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10) || 0;
    } catch {
      return 0;
    }
  }
  function saveBestScore(val) {
    try {
      localStorage.setItem(STORAGE_KEY, String(val));
    } catch {
      // Ignore storage errors in restricted file:// contexts
    }
  }

  // --- Web Audio Synthesizer (No external audio files) ---
  const AudioEngine = {
    ctx: null,
    muted: false,
    pentatonic: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    },
    playChime(combo = 1) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = Math.min(combo, 4);
      for (let i = 0; i < notes; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const freq = this.pentatonic[(combo + i) % this.pentatonic.length];
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.055);
        gain.gain.setValueAtTime(0.001, now + i * 0.055);
        gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.055 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.055 + 0.45);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + i * 0.055);
        osc.stop(now + i * 0.055 + 0.48);
      }
    },
    playSnip() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.09);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    },
  };

  // --- Seasons Palette ---
  const SEASONS = [
    { name: "Spring", foliage: "#73a87b", blossom: "#f48fb1", blossomCore: "#fce4ec", silk: "#e56b6f" },
    { name: "Summer", foliage: "#4e8c63", blossom: "#ffd166", blossomCore: "#fff8e1", silk: "#4ea8de" },
    { name: "Autumn", foliage: "#c86d44", blossom: "#f77f00", blossomCore: "#ffe8cc", silk: "#d95d67" },
    { name: "Winter", foliage: "#7a939e", blossom: "#e0fbfc", blossomCore: "#ffffff", silk: "#9b72cf" },
  ];

  // --- Game State ---
  let width = 0;
  let height = 0;
  let dpr = 1;

  let mode = "arcade"; // "arcade" | "zen"
  let state = "title"; // "title" | "playing" | "paused" | "levelcomplete" | "gameover"
  let score = 0;
  let bestScore = loadBestScore();
  let totalBlooms = 0;
  let harmony = 100;
  let thread = 100;
  let elapsed = 0;
  let seasonIndex = 0;
  let selectedStartSeason = 0;

  // --- Entities ---
  const bobbin = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    spinPhase: 0,
    scalePulse: 0,
    dashTimer: 0,
    dashCooldown: 0,
  };

  let trail = []; // {x, y}
  const wind = { x: 18, y: -4, angle: 0, strength: 18, targetAngle: 0, targetStrength: 18, timer: 4 };
  let windStreaks = []; // {x, y, len, alpha}
  let buds = []; // {x, y, r, pulse, type: 'bud'|'dew', age}
  let blights = []; // {x, y, r, pulse, age}
  let particles = []; // {x, y, vx, vy, r, color, life, maxLife, rot, vrot}
  let floatingTexts = []; // {x, y, text, color, life}
  let branchTips = []; // Anchor points on the bonsai canopy
  let bumpers = []; // {x1, y1, x2, y2, hitTimer}

  // --- Seam Patterns ---
  const SEAM_TEMPLATES = [
    { name: "Running Stitch", pts: [[-0.22, -0.05], [0, -0.14], [0.22, -0.05]] },
    { name: "Sakura Triangle", pts: [[0, -0.22], [-0.2, 0.04], [0.2, 0.04]] },
    { name: "Bonsai Diamond", pts: [[0, -0.24], [0.22, -0.06], [0, 0.1], [-0.22, -0.06]] },
    { name: "Zen Crown", pts: [[-0.24, 0.02], [-0.12, -0.18], [0.12, -0.18], [0.24, 0.02], [0, 0.12]] },
    { name: "Lotus Star", pts: [[0, -0.26], [0.22, -0.12], [0.16, 0.1], [-0.16, 0.1], [-0.22, -0.12], [0, -0.02]] },
    { name: "Terrace Weave", pts: [[-0.26, -0.14], [-0.12, 0.08], [0, -0.2], [0.12, 0.08], [0.26, -0.14], [0.18, 0.14], [-0.18, 0.14]] },
  ];
  let patternIndex = 0;
  let patternsCompletedInLevel = 0;
  let seamCombo = 0;
  let seamNodes = []; // {x, y, stitched}

  // --- Input ---
  const pointer = { x: 0, y: 0, active: false };
  const keys = new Set();

  // --- Resize & Bonsai Layout ---
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    computeBranchTips();
    computeBumpers();
    if (seamNodes.length > 0) buildSeamPattern(patternIndex, true);
  }

  function buildSeamPattern(idx, preserveProgress = false) {
    const tpl = SEAM_TEMPLATES[idx % SEAM_TEMPLATES.length];
    const cx = width * 0.5;
    const cy = height * 0.46;
    const prevStitched = preserveProgress ? seamNodes.map((n) => n.stitched) : [];
    seamNodes = tpl.pts.map(([ox, oy], i) => ({
      x: cx + ox * Math.min(width, 900),
      y: cy + oy * Math.min(height, 700),
      stitched: prevStitched[i] || false,
    }));
  }

  function computeBumpers() {
    const cx = width * 0.5;
    const cy = height * 0.48;
    const w = Math.min(width, 900) * 0.36;
    const h = Math.min(height, 700) * 0.28;
    bumpers = [
      { x1: cx - w, y1: cy - h * 0.4, x2: cx - w * 0.65, y2: cy - h * 0.95, hitTimer: 0 },
      { x1: cx + w * 0.65, y1: cy - h * 0.95, x2: cx + w, y2: cy - h * 0.4, hitTimer: 0 },
    ];
    if (seasonIndex > 0) {
      bumpers.push(
        { x1: cx - w * 1.05, y1: cy + h * 0.35, x2: cx - w * 0.7, y2: cy + h * 0.85, hitTimer: 0 },
        { x1: cx + w * 0.7, y1: cy + h * 0.85, x2: cx + w * 1.05, y2: cy + h * 0.35, hitTimer: 0 }
      );
    }
    if (seasonIndex >= 2) {
      bumpers.push(
        { x1: cx - w * 0.35, y1: cy - h * 0.25, x2: cx - w * 0.1, y2: cy - h * 0.55, hitTimer: 0 },
        { x1: cx + w * 0.1, y1: cy - h * 0.55, x2: cx + w * 0.35, y2: cy - h * 0.25, hitTimer: 0 }
      );
    }
  }

  function computeBranchTips() {
    const cx = width * 0.5;
    const baseY = height * 0.82;
    const scale = Math.min(width, height) * 0.0012;
    branchTips = [
      { x: cx - 190 * scale, y: baseY - 250 * scale, r: 78 * scale },
      { x: cx - 95 * scale, y: baseY - 350 * scale, r: 88 * scale },
      { x: cx + 15 * scale, y: baseY - 390 * scale, r: 95 * scale },
      { x: cx + 135 * scale, y: baseY - 320 * scale, r: 84 * scale },
      { x: cx + 210 * scale, y: baseY - 230 * scale, r: 72 * scale },
    ];
  }

  // --- Spawning ---
  function randomCanopyPoint() {
    const pad = branchTips[Math.floor(Math.random() * branchTips.length)];
    const a = Math.random() * Math.PI * 2;
    const dist = Math.sqrt(Math.random()) * pad.r * 0.95;
    return {
      x: Math.max(40, Math.min(width - 40, pad.x + Math.cos(a) * dist)),
      y: Math.max(80, Math.min(height - 90, pad.y + Math.sin(a) * dist * 0.72)),
    };
  }

  function spawnBud() {
    const pt = randomCanopyPoint();
    const isDew = Math.random() < 0.15;
    buds.push({
      x: pt.x,
      y: pt.y,
      r: isDew ? 10 : 12,
      pulse: Math.random() * Math.PI * 2,
      type: isDew ? "dew" : "bud",
      age: 0,
    });
  }

  function spawnBlight() {
    const pt = randomCanopyPoint();
    blights.push({
      x: pt.x,
      y: pt.y,
      r: 14,
      pulse: Math.random() * Math.PI * 2,
      age: 0,
    });
  }

  function spawnParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 110;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        r: 3 + Math.random() * 4,
        color,
        life: 0,
        maxLife: 0.6 + Math.random() * 0.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 6,
      });
    }
  }

  function addFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 0.9 });
  }

  // --- Geometry Helpers for Silk Loop ---
  function segmentsIntersect(a, b, c, d) {
    const ccw = (p1, p2, p3) => (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
    return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
  }

  function pointInPolygon(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function checkSilkLoop() {
    if (trail.length < 12) return;
    const n = trail.length;
    const p1 = trail[n - 2];
    const p2 = trail[n - 1];

    // Check against older segments (skip last 8 to avoid adjacent false positives)
    for (let i = 0; i < n - 10; i++) {
      if (segmentsIntersect(p1, p2, trail[i], trail[i + 1])) {
        const poly = trail.slice(i + 1);
        harvestLoop(poly);
        trail = trail.slice(-4);
        return;
      }
    }
  }

  function harvestLoop(poly) {
    const season = SEASONS[seasonIndex];
    const caught = [];
    for (let i = buds.length - 1; i >= 0; i--) {
      if (pointInPolygon(buds[i], poly)) {
        caught.push(buds[i]);
        buds.splice(i, 1);
      }
    }

    if (caught.length === 0) return;

    const combo = caught.length;
    const pts = combo * combo * 15;
    score += pts;
    totalBlooms += combo;
    if (mode === "arcade") {
      harmony = Math.min(100, harmony + combo * 4.5);
      const threadGain = caught.reduce((sum, b) => sum + (b.type === "dew" ? 16 : 8), 0);
      thread = Math.min(100, thread + threadGain);
    }

    AudioEngine.playChime(combo);

    let cx = 0, cy = 0;
    for (const b of caught) {
      cx += b.x;
      cy += b.y;
      spawnParticles(b.x, b.y, b.type === "dew" ? "#ffd166" : season.blossom, 10);
    }
    cx /= combo;
    cy /= combo;

    addFloatingText(cx, cy - 10, combo > 1 ? `+${pts} (${combo}x Bloom!)` : `+${pts}`, "#d95d67");
    updateHUD();
  }

  function triggerSnipDash() {
    if (state !== "playing" || bobbin.dashCooldown > 0) return;
    bobbin.dashTimer = 0.18;
    bobbin.dashCooldown = 0.45;
    if (mode === "arcade") {
      thread = Math.max(0, thread - 4);
      updateHUD();
      if (thread <= 0) {
        endGame("Your silk thread spool ran out.");
        return;
      }
    }
    AudioEngine.playSnip();

    // Cut nearby blights
    const cutRadius = 72;
    let cutCount = 0;
    for (let i = blights.length - 1; i >= 0; i--) {
      const bl = blights[i];
      const dx = bl.x - bobbin.x;
      const dy = bl.y - bobbin.y;
      if (dx * dx + dy * dy <= cutRadius * cutRadius) {
        blights.splice(i, 1);
        spawnParticles(bl.x, bl.y, "#4a3f3b", 12);
        cutCount++;
      }
    }

    if (cutCount > 0) {
      const pts = cutCount * 25;
      score += pts;
      addFloatingText(bobbin.x, bobbin.y - 16, `Snip! +${pts}`, "#5a8f69");
      updateHUD();
    }
  }

  // --- Lifecycle ---
  function startGame(selectedMode) {
    AudioEngine.init();
    mode = selectedMode;
    state = "playing";
    score = 0;
    totalBlooms = 0;
    harmony = 100;
    thread = 100;
    elapsed = 0;
    seasonIndex = selectedStartSeason;
    computeBumpers();

    bobbin.x = width * 0.5;
    bobbin.y = height * 0.52;
    bobbin.vx = 0;
    bobbin.vy = 0;
    bobbin.dashTimer = 0;
    bobbin.dashCooldown = 0;

    pointer.x = bobbin.x;
    pointer.y = bobbin.y;

    trail = [{ x: bobbin.x, y: bobbin.y }];
    windStreaks = Array.from({ length: 10 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height * 0.78,
      len: 28 + Math.random() * 36,
      alpha: 0.12 + Math.random() * 0.16,
    }));
    buds = [];
    blights = [];
    particles = [];
    floatingTexts = [];

    for (let i = 0; i < 7; i++) spawnBud();
    if (mode === "arcade" && seasonIndex >= 2) {
      for (let i = 0; i < 2; i++) spawnBlight();
    }
    patternIndex = seasonIndex >= 2 ? 4 : 0;
    patternsCompletedInLevel = 0;
    seamCombo = 0;
    buildSeamPattern(patternIndex);

    titleOverlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    levelCompleteOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    hudHint.classList.remove("hidden");

    harmonyWrap.style.display = mode === "zen" ? "none" : "flex";
    threadWrap.style.display = mode === "zen" ? "none" : "flex";
    seasonPill.style.display = mode === "zen" ? "none" : "flex";
    updateHUD();
  }

  function endGame(reason, isVictory = false) {
    state = "gameover";
    if (score > bestScore) {
      bestScore = score;
      saveBestScore(bestScore);
    }
    gameoverTitleEl.textContent = isVictory ? "Terrace Mastered!" : "Winter Rest";
    finalScoreEl.textContent = String(score);
    finalBestEl.textContent = String(bestScore);
    finalBloomsEl.textContent = String(totalBlooms);
    gameoverReasonEl.textContent = reason;
    bestScoreDisplay.textContent = `Best Score: ${bestScore}`;

    hud.classList.add("hidden");
    hudHint.classList.add("hidden");
    gameoverOverlay.classList.remove("hidden");
  }

  function updateHUD() {
    scoreVal.textContent = String(score);
    seasonVal.textContent = SEASONS[seasonIndex].name;
    const tpl = SEAM_TEMPLATES[patternIndex % SEAM_TEMPLATES.length];
    const doneCount = seamNodes.filter((n) => n.stitched).length;
    const levelTarget = seasonIndex >= 2 ? 6 : 4;
    patternVal.textContent = `${tpl.name} ${doneCount}/${seamNodes.length} (${patternsCompletedInLevel}/${levelTarget})`;
    const arrows = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];
    const dirIdx = Math.round(((wind.angle % (Math.PI * 2)) + Math.PI * 2) / (Math.PI / 4)) % 8;
    const label = wind.strength < 20 ? "Calm" : wind.strength < 30 ? "Breeze" : "Gust";
    windVal.textContent = `${arrows[dirIdx]} ${label}`;
    harmonyFill.style.width = `${Math.max(0, Math.min(100, harmony))}%`;
    threadFill.style.width = `${Math.max(0, Math.min(100, thread))}%`;
  }

  // --- Update Loop ---
  let budSpawnTimer = 0;
  let blightSpawnTimer = 0;

  function update(dt) {
    if (state !== "playing") return;

    elapsed += dt;
    if (mode === "arcade") {
      const nextSeason = (selectedStartSeason + Math.floor(elapsed / 25)) % SEASONS.length;
      if (nextSeason !== seasonIndex) {
        seasonIndex = nextSeason;
        computeBumpers();
        addFloatingText(width * 0.5, height * 0.18, `${SEASONS[seasonIndex].name} Arrives!`, "#5a8f69");
        updateHUD();
      }
    }

    // Movement
    let kx = 0, ky = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) kx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) kx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) ky -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) ky += 1;

    const speed = bobbin.dashTimer > 0 ? 640 : 340;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      bobbin.vx = (kx / len) * speed;
      bobbin.vy = (ky / len) * speed;
      pointer.active = false;
    } else if (pointer.active) {
      const dx = pointer.x - bobbin.x;
      const dy = pointer.y - bobbin.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        const move = Math.min(dist * 10, speed);
        bobbin.vx = (dx / dist) * move;
        bobbin.vy = (dy / dist) * move;
      } else {
        bobbin.vx *= 0.7;
        bobbin.vy *= 0.7;
      }
    } else {
      bobbin.vx *= 0.85;
      bobbin.vy *= 0.85;
    }

    bobbin.x = Math.max(24, Math.min(width - 24, bobbin.x + bobbin.vx * dt));
    bobbin.y = Math.max(60, Math.min(height - 24, bobbin.y + bobbin.vy * dt));

    // Rebound bobbin & thread off angled bumper walls
    for (const b of bumpers) {
      if (b.hitTimer > 0) b.hitTimer = Math.max(0, b.hitTimer - dt);
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) continue;

      // Bobbin vs bumper
      const t = Math.max(0, Math.min(1, ((bobbin.x - b.x1) * dx + (bobbin.y - b.y1) * dy) / lenSq));
      const px = b.x1 + t * dx;
      const py = b.y1 + t * dy;
      const distX = bobbin.x - px;
      const distY = bobbin.y - py;
      const dist = Math.hypot(distX, distY);
      if (dist < 16 && dist > 0.001) {
        const nx = distX / dist;
        const ny = distY / dist;
        bobbin.x = px + nx * 16;
        bobbin.y = py + ny * 16;
        const dot = bobbin.vx * nx + bobbin.vy * ny;
        if (dot < 0) {
          bobbin.vx -= 2 * dot * nx;
          bobbin.vy -= 2 * dot * ny;
          b.hitTimer = 0.25;
        }
      }

      // Thread points vs bumper
      for (let i = 0; i < trail.length - 1; i++) {
        const pt = trail[i];
        const tt = Math.max(0, Math.min(1, ((pt.x - b.x1) * dx + (pt.y - b.y1) * dy) / lenSq));
        const qx = b.x1 + tt * dx;
        const qy = b.y1 + tt * dy;
        const tx = pt.x - qx;
        const ty = pt.y - qy;
        const tDist = Math.hypot(tx, ty);
        if (tDist < 7 && tDist > 0.001) {
          pt.x = qx + (tx / tDist) * 7;
          pt.y = qy + (ty / tDist) * 7;
        }
      }
    }

    // Bobbin vs environmental objects (main pot/stand & companion pots)
    const scale = Math.min(width, height) * 0.0012;
    const deckY = height * 0.84;
    const envCircles = [
      { x: width * 0.5, y: height * 0.82 + 24 * scale, r: 95 * scale }, // Main pot & stand
      { x: width * 0.16, y: deckY + 12 * scale, r: 38 * scale },        // Left celadon pot
      { x: width * 0.84, y: deckY + 14 * scale, r: 30 * scale },        // Right terracotta pot
    ];
    for (const c of envCircles) {
      const dx = bobbin.x - c.x;
      const dy = bobbin.y - c.y;
      const dist = Math.hypot(dx, dy);
      const minDist = c.r + 14;
      if (dist < minDist && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        bobbin.x = c.x + nx * minDist;
        bobbin.y = c.y + ny * minDist;
        const dot = bobbin.vx * nx + bobbin.vy * ny;
        if (dot < 0) {
          bobbin.vx -= 1.6 * dot * nx;
          bobbin.vy -= 1.6 * dot * ny;
        }
      }
    }
    const speedMag = Math.hypot(bobbin.vx, bobbin.vy);
    if (speedMag > 15) {
      const targetAngle = Math.atan2(bobbin.vy, bobbin.vx);
      let diff = targetAngle - bobbin.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bobbin.angle += diff * Math.min(1, dt * 14);
      bobbin.spinPhase += speedMag * dt * 0.08;
      if (mode === "arcade") {
        thread = Math.max(0, thread - speedMag * dt * 0.008);
        updateHUD();
        if (thread <= 0) {
          endGame("Your silk thread spool ran out.");
          return;
        }
      }
    }
    bobbin.scalePulse += dt * 4;

    if (bobbin.dashTimer > 0) bobbin.dashTimer -= dt;
    if (bobbin.dashCooldown > 0) bobbin.dashCooldown -= dt;

    // Wind-driven silk thread with changing direction & strength
    wind.timer -= dt;
    if (wind.timer <= 0) {
      wind.timer = 4 + Math.random() * 4;
      wind.targetAngle = (Math.random() - 0.5) * Math.PI * 1.4;
      wind.targetStrength = 12 + Math.random() * 28;
    }
    wind.angle += (wind.targetAngle - wind.angle) * Math.min(1, dt * 1.2);
    wind.strength += (wind.targetStrength - wind.strength) * Math.min(1, dt * 1.2);
    wind.x = Math.cos(wind.angle) * wind.strength;
    wind.y = Math.sin(wind.angle) * wind.strength * 0.55;

    for (const ws of windStreaks) {
      ws.x += wind.x * 2.4 * dt;
      ws.y += wind.y * 2.4 * dt;
      if (ws.x > width + 60) ws.x = -60;
      if (ws.x < -60) ws.x = width + 60;
      if (ws.y > height * 0.8) ws.y = 20;
      if (ws.y < 10) ws.y = height * 0.78;
    }

    for (let i = 0; i < trail.length - 1; i++) {
      const ageFactor = 1 - i / trail.length;
      trail[i].x += wind.x * ageFactor * dt;
      trail[i].y += wind.y * ageFactor * dt;
    }

    // Trail
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(bobbin.x - last.x, bobbin.y - last.y) >= 10) {
      trail.push({ x: bobbin.x, y: bobbin.y });
      if (trail.length > 75) trail.shift();
      checkSilkLoop();
    }

    // Check seam pattern progress
    const nextNode = seamNodes.find((n) => !n.stitched);
    if (nextNode && Math.hypot(bobbin.x - nextNode.x, bobbin.y - nextNode.y) < 34) {
      nextNode.stitched = true;
      AudioEngine.playChime(2);
      spawnParticles(nextNode.x, nextNode.y, "#ffd166", 8);
      if (seamNodes.every((n) => n.stitched)) {
        const tpl = SEAM_TEMPLATES[patternIndex % SEAM_TEMPLATES.length];
        seamCombo += 1;
        patternsCompletedInLevel += 1;
        const seamBonus = 100 * seamCombo;
        score += seamBonus;
        thread = Math.min(100, thread + 30);
        if (mode === "arcade") harmony = Math.min(100, harmony + 15);
        AudioEngine.playChime(Math.min(4, seamCombo + 1));
        spawnParticles(width * 0.5, height * 0.35, "#ffd166", 18);
        addFloatingText(
          width * 0.5,
          height * 0.25,
          seamCombo > 1 ? `${tpl.name} Complete! +${seamBonus} (${seamCombo}x Combo!)` : `${tpl.name} Complete! +${seamBonus}`,
          "#d49b38"
        );
        const achievements = { 2: "Silk Apprentice", 4: "Master Weaver", 6: "Bonsai Artisan" };
        if (achievements[seamCombo]) {
          addFloatingText(width * 0.5, height * 0.19, `Achievement: ${achievements[seamCombo]}!`, "#d95d67");
        }
        if (mode === "arcade" && seasonIndex < 2 && patternsCompletedInLevel >= 4) {
          state = "levelcomplete";
          levelOneScoreEl.textContent = String(score);
          hud.classList.add("hidden");
          hudHint.classList.add("hidden");
          levelCompleteOverlay.classList.remove("hidden");
          return;
        }
        if (mode === "arcade" && seasonIndex >= 2 && patternsCompletedInLevel >= 6) {
          endGame("All 6 patterns in Level 2 mastered before your spool ran dry!", true);
          return;
        }
        patternIndex = (patternIndex + 1) % SEAM_TEMPLATES.length;
        buildSeamPattern(patternIndex);
      }
      updateHUD();
    }

    // Spawning
    budSpawnTimer += dt;
    if (budSpawnTimer >= 1.35 && buds.length < 12) {
      budSpawnTimer = 0;
      spawnBud();
    }

    if (mode === "arcade") {
      blightSpawnTimer += dt;
      const blightInterval = Math.max(2.2, 5.0 - elapsed * 0.02);
      const maxBlights = seasonIndex >= 2 ? 5 : 3;
      if (blightSpawnTimer >= blightInterval && blights.length < maxBlights) {
        blightSpawnTimer = 0;
        spawnBlight();
      }

      // Blight drains harmony
      if (blights.length > 0) {
        harmony -= blights.length * 1.1 * dt;
        updateHUD();
        if (harmony <= 0) {
          harmony = 0;
          endGame("Blight knots overwhelmed the bonsai's harmony.");
        }
      }
    }

    // Pulse entities
    for (const b of buds) {
      b.pulse += dt * 3;
      b.age += dt;
    }
    for (const bl of blights) {
      bl.pulse += dt * 4.5;
      bl.age += dt;
      // Overgrow slowly up to max radius
      bl.r = Math.min(26, 14 + bl.age * 0.8);

      // Interfere with bobbin movement (unless snip-dashing)
      if (bobbin.dashTimer <= 0) {
        const dx = bobbin.x - bl.x;
        const dy = bobbin.y - bl.y;
        const dist = Math.hypot(dx, dy);
        const minDist = bl.r + 12;
        if (dist < minDist && dist > 0.001) {
          const nx = dx / dist;
          const ny = dy / dist;
          bobbin.x = bl.x + nx * minDist;
          bobbin.y = bl.y + ny * minDist;
          bobbin.vx = nx * 180;
          bobbin.vy = ny * 180;
        }
      }

      // Interfere with thread path: snag and sever older tail
      for (let i = trail.length - 2; i >= 0; i--) {
        const pt = trail[i];
        if (Math.hypot(pt.x - bl.x, pt.y - bl.y) < bl.r + 4) {
          trail = trail.slice(i + 1);
          break;
        }
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 45 * dt;
      p.rot += p.vrot * dt;
    }

    // Floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life -= dt;
      ft.y -= 28 * dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  // --- Rendering ---
  function drawTerraceBackground() {
    const skyColors = [
      ["#f8f1e7", "#eadfd0"], // Spring
      ["#eef5f0", "#dce8df"], // Summer
      ["#f7ead9", "#e8d2bc"], // Autumn
      ["#edf2f7", "#d8e2eb"], // Winter
    ][seasonIndex];

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, skyColors[0]);
    grad.addColorStop(1, skyColors[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Distant misty hills
    ctx.save();
    ctx.fillStyle = "rgba(110, 125, 118, 0.14)";
    ctx.beginPath();
    ctx.moveTo(0, height * 0.72);
    ctx.quadraticCurveTo(width * 0.22, height * 0.54, width * 0.48, height * 0.66);
    ctx.quadraticCurveTo(width * 0.75, height * 0.52, width, height * 0.68);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(90, 108, 98, 0.12)";
    ctx.beginPath();
    ctx.moveTo(0, height * 0.78);
    ctx.quadraticCurveTo(width * 0.35, height * 0.64, width * 0.65, height * 0.74);
    ctx.quadraticCurveTo(width * 0.85, height * 0.66, width, height * 0.76);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    // Wooden Terrace Deck
    const deckY = height * 0.84;
    const deckGrad = ctx.createLinearGradient(0, deckY, 0, height);
    deckGrad.addColorStop(0, "#b98d64");
    deckGrad.addColorStop(0.25, "#a3764f");
    deckGrad.addColorStop(1, "#7d5536");
    ctx.fillStyle = deckGrad;
    ctx.fillRect(0, deckY, width, height - deckY);

    // Terrace edge beam & plank lines
    ctx.fillStyle = "#8c613e";
    ctx.fillRect(0, deckY, width, 6);
    ctx.strokeStyle = "rgba(54, 34, 18, 0.18)";
    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) {
      const py = deckY + ((height - deckY) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCompanionTrees() {
    const deckY = height * 0.84;
    const scale = Math.min(width, height) * 0.0012;
    const season = SEASONS[seasonIndex];

    // Left small bonsai in celadon round pot
    const lx = width * 0.16;
    const ly = deckY + 12 * scale;
    ctx.save();
    ctx.fillStyle = "#6c9a8b";
    ctx.beginPath();
    ctx.ellipse(lx, ly, 36 * scale, 16 * scale, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = "#557d70";
    ctx.fillRect(lx - 38 * scale, ly - 5 * scale, 76 * scale, 6 * scale);

    ctx.strokeStyle = "#3b2f2a";
    ctx.lineWidth = 8 * scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lx, ly - 4 * scale);
    ctx.quadraticCurveTo(lx - 14 * scale, ly - 40 * scale, lx + 6 * scale, ly - 75 * scale);
    ctx.stroke();

    ctx.fillStyle = season.foliage;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(lx + 6 * scale, ly - 80 * scale, 34 * scale, 22 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Right small moss/pine accent in terracotta pot + stone lantern
    const rx = width * 0.84;
    const ry = deckY + 14 * scale;
    ctx.save();
    ctx.fillStyle = "#b5654b";
    ctx.beginPath();
    ctx.moveTo(rx - 28 * scale, ry - 4 * scale);
    ctx.lineTo(rx + 28 * scale, ry - 4 * scale);
    ctx.lineTo(rx + 20 * scale, ry + 20 * scale);
    ctx.lineTo(rx - 20 * scale, ry + 20 * scale);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = season.foliage;
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.ellipse(rx, ry - 12 * scale, 26 * scale, 16 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBonsai() {
    const cx = width * 0.5;
    const baseY = height * 0.82;
    const scale = Math.min(width, height) * 0.0012;
    const season = SEASONS[seasonIndex];

    // Wooden Display Stand
    ctx.save();
    ctx.fillStyle = "#5c3d28";
    ctx.fillRect(cx - 128 * scale, baseY + 50 * scale, 256 * scale, 10 * scale);
    ctx.fillRect(cx - 108 * scale, baseY + 60 * scale, 16 * scale, 12 * scale);
    ctx.fillRect(cx + 92 * scale, baseY + 60 * scale, 16 * scale, 12 * scale);

    // Ceramic Pot
    ctx.fillStyle = "#4b3e37";
    ctx.beginPath();
    ctx.moveTo(cx - 105 * scale, baseY);
    ctx.lineTo(cx + 105 * scale, baseY);
    ctx.lineTo(cx + 80 * scale, baseY + 52 * scale);
    ctx.lineTo(cx - 80 * scale, baseY + 52 * scale);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#362c27";
    ctx.fillRect(cx - 114 * scale, baseY - 10 * scale, 228 * scale, 14 * scale);

    // Trunk & Branches (ink-wash style)
    ctx.strokeStyle = "#3b2f2a";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.lineWidth = 26 * scale;
    ctx.beginPath();
    ctx.moveTo(cx, baseY - 6 * scale);
    ctx.bezierCurveTo(cx - 25 * scale, baseY - 90 * scale, cx + 35 * scale, baseY - 170 * scale, cx, baseY - 260 * scale);
    ctx.stroke();

    // Left & Right main limbs
    const limbs = [
      [cx - 8 * scale, baseY - 170 * scale, cx - 190 * scale, baseY - 250 * scale, 12 * scale],
      [cx - 4 * scale, baseY - 220 * scale, cx - 95 * scale, baseY - 350 * scale, 10 * scale],
      [cx, baseY - 250 * scale, cx + 15 * scale, baseY - 390 * scale, 10 * scale],
      [cx + 10 * scale, baseY - 200 * scale, cx + 135 * scale, baseY - 320 * scale, 11 * scale],
      [cx + 15 * scale, baseY - 150 * scale, cx + 210 * scale, baseY - 230 * scale, 9 * scale],
    ];
    for (const [x1, y1, x2, y2, lw] of limbs) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) * 0.5, y1 - 35 * scale, x2, y2);
      ctx.stroke();
    }

    // Foliage pads
    for (const pad of branchTips) {
      ctx.fillStyle = season.foliage;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y, pad.r, pad.r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawEntities() {
    const season = SEASONS[seasonIndex];

    // Buds & Dewdrops
    for (const b of buds) {
      const s = 1 + Math.sin(b.pulse) * 0.1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(s, s);
      if (b.type === "dew") {
        ctx.fillStyle = "#ffd166";
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(-3, -3, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = season.blossom;
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = season.blossomCore;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Blights
    for (const bl of blights) {
      const s = 1 + Math.sin(bl.pulse) * 0.12;
      ctx.save();
      ctx.translate(bl.x, bl.y);
      ctx.scale(s, s);
      ctx.strokeStyle = "#3b2f2f";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + bl.age * 1.5;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * bl.r, Math.sin(a) * bl.r);
      }
      ctx.stroke();
      ctx.fillStyle = "#2b2121";
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawSilkAndBobbin() {
    const season = SEASONS[seasonIndex];

    // Silk trail (wind-driven smooth curve)
    if (trail.length > 1) {
      ctx.save();
      ctx.strokeStyle = season.silk;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(trail[0].x, trail[0].y);
      for (let i = 1; i < trail.length - 1; i++) {
        const xc = (trail[i].x + trail[i + 1].x) * 0.5;
        const yc = (trail[i].y + trail[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(trail[i].x, trail[i].y, xc, yc);
      }
      const lastPt = trail[trail.length - 1];
      ctx.lineTo(lastPt.x, lastPt.y);
      ctx.stroke();
      ctx.restore();
    }

    // Snip-dash aura
    if (bobbin.dashTimer > 0) {
      ctx.save();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 3;
      ctx.globalAlpha = bobbin.dashTimer / 0.18;
      ctx.beginPath();
      ctx.arc(bobbin.x, bobbin.y, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Wooden Bobbin
    const breathe = 1 + Math.sin(bobbin.scalePulse) * 0.04 + (bobbin.dashTimer > 0 ? 0.14 : 0);
    ctx.save();
    ctx.translate(bobbin.x, bobbin.y);

    // Soft shadow
    ctx.fillStyle = "rgba(44, 38, 35, 0.18)";
    ctx.beginPath();
    ctx.ellipse(2, 6, 13 * breathe, 9 * breathe, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(bobbin.angle);
    ctx.scale(breathe, breathe);

    // Silk core with animated wound thread lines
    ctx.fillStyle = season.silk;
    ctx.fillRect(-8, -7, 16, 14);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1.2;
    const offset = bobbin.spinPhase % 4;
    for (let sx = -6 + offset; sx <= 6; sx += 4) {
      ctx.beginPath();
      ctx.moveTo(sx, -7);
      ctx.lineTo(sx, 7);
      ctx.stroke();
    }

    // Wooden flanges
    ctx.fillStyle = "#8d5b3e";
    ctx.fillRect(-11, -10, 4, 20);
    ctx.fillRect(7, -10, 4, 20);
    ctx.fillStyle = "#b57c59";
    ctx.fillRect(-11, -10, 2, 20);
    ctx.fillRect(7, -10, 2, 20);

    // Brass pruning tip
    ctx.fillStyle = "#d49b38";
    ctx.beginPath();
    ctx.moveTo(11, -3);
    ctx.lineTo(17, 0);
    ctx.lineTo(11, 3);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawParticlesAndText() {
    for (const p of particles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = 1 - p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r, p.r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  function drawBumpers() {
    ctx.save();
    ctx.lineCap = "round";
    for (const b of bumpers) {
      ctx.strokeStyle = b.hitTimer > 0 ? "#ffd166" : "#6f4e37";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.strokeStyle = b.hitTimer > 0 ? "#fff3b0" : "#9c7352";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSeamPattern() {
    if (seamNodes.length === 0) return;
    ctx.save();
    // Guide dashed line
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = "rgba(212, 155, 56, 0.75)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    seamNodes.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x, n.y) : ctx.lineTo(n.x, n.y)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Stitched solid gold line
    const stitchedPts = seamNodes.filter((n) => n.stitched);
    if (stitchedPts.length > 1) {
      ctx.strokeStyle = "#d49b38";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      stitchedPts.forEach((n, i) => (i === 0 ? ctx.moveTo(n.x, n.y) : ctx.lineTo(n.x, n.y)));
      ctx.stroke();
    }

    // Stitch nodes
    const nextIdx = seamNodes.findIndex((n) => !n.stitched);
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    seamNodes.forEach((n, i) => {
      if (i === nextIdx) {
        ctx.fillStyle = "rgba(217, 93, 103, 0.22)";
        ctx.beginPath();
        ctx.arc(n.x, n.y, 17, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = n.stitched ? "#d49b38" : i === nextIdx ? "#d95d67" : "rgba(255,255,255,0.9)";
      ctx.strokeStyle = "#3b2f2a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, i === nextIdx ? 11 : 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = n.stitched || i === nextIdx ? "#fff" : "#3b2f2a";
      ctx.fillText(String(i + 1), n.x, n.y + 0.5);
    });
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, width, height);
    drawTerraceBackground();
    // Visual wind streaks
    ctx.save();
    ctx.lineCap = "round";
    for (const ws of windStreaks) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${ws.alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ws.x, ws.y);
      ctx.lineTo(ws.x + Math.cos(wind.angle) * ws.len, ws.y + Math.sin(wind.angle) * ws.len * 0.55);
      ctx.stroke();
    }
    ctx.restore();
    drawCompanionTrees();
    drawBonsai();
    drawBumpers();
    if (state === "playing" || state === "paused") drawSeamPattern();
    drawEntities();
    if (state === "playing" || state === "paused") {
      drawSilkAndBobbin();
    }
    drawParticlesAndText();
  }

  // --- Main Loop ---
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // --- Event Listeners ---
  window.addEventListener("resize", resize);

  canvas.addEventListener("pointermove", (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  });

  canvas.addEventListener("pointerdown", (e) => {
    AudioEngine.init();
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
    triggerSnipDash();
  });

  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    if (e.code === "Space") {
      e.preventDefault();
      AudioEngine.init();
      triggerSnipDash();
    } else if (e.code === "Escape" && (state === "playing" || state === "paused")) {
      togglePause();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      pauseOverlay.classList.remove("hidden");
    } else if (state === "paused") {
      state = "playing";
      pauseOverlay.classList.add("hidden");
    }
  }

  function toggleMute() {
    AudioEngine.muted = !AudioEngine.muted;
    muteBtn.textContent = AudioEngine.muted ? "🔇" : "🔊";
    pauseMuteBtn.textContent = AudioEngine.muted ? "Sound: Off" : "Sound: On";
  }

  muteBtn.addEventListener("click", toggleMute);
  pauseMuteBtn.addEventListener("click", toggleMute);

  pauseBtn.addEventListener("click", togglePause);
  levelPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      levelPills.forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      selectedStartSeason = parseInt(pill.dataset.season || "0", 10) || 0;
      seasonIndex = selectedStartSeason;
    });
  });
  startArcadeBtn.addEventListener("click", () => startGame("arcade"));
  startZenBtn.addEventListener("click", () => startGame("zen"));
  nextLevelBtn.addEventListener("click", () => {
    seasonIndex = 2;
    elapsed = (2 - selectedStartSeason + SEASONS.length) % SEASONS.length * 25;
    patternsCompletedInLevel = 0;
    patternIndex = 0;
    computeBumpers();
    buildSeamPattern(patternIndex);
    thread = Math.min(100, thread + 35);
    harmony = Math.min(100, harmony + 25);
    addFloatingText(width * 0.5, height * 0.18, "Level 2: Autumn Arrives!", "#5a8f69");
    levelCompleteOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    hudHint.classList.remove("hidden");
    state = "playing";
    updateHUD();
  });
  replayLevelBtn.addEventListener("click", () => {
    selectedStartSeason = 0;
    levelPills.forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.season === "0");
    });
    startGame("arcade");
  });
  resumeBtn.addEventListener("click", togglePause);
  restartBtn.addEventListener("click", () => startGame(mode));
  playAgainBtn.addEventListener("click", () => startGame(mode));

  function showMenu() {
    state = "title";
    hud.classList.add("hidden");
    hudHint.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    levelCompleteOverlay.classList.add("hidden");
    gameoverOverlay.classList.add("hidden");
    titleOverlay.classList.remove("hidden");
  }

  menuBtn.addEventListener("click", showMenu);
  gameoverMenuBtn.addEventListener("click", showMenu);

  // --- Init ---
  bestScoreDisplay.textContent = `Best Score: ${bestScore}`;
  resize();
  requestAnimationFrame(loop);
})();
