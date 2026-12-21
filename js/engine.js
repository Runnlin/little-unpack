// 暖居拆箱 — 完整互动版引擎
// 3 房跨场景搬运 + 实时昼夜光线（跟随本地时间/点时钟切换）+ 物品彩蛋互动
// + 3 条可选心愿 + 6 组隐藏羁绊 + 随身搬运托盘 + 撤销 + 分享参观链接
const {
  BOX_SPRITES,
  ITEM_CATALOG,
  LEVELS,
  STACK_BASES,
  STACK_TOPS,
  getRoomById,
  getLevelById,
} = require('./rooms');
const { CozyAudio } = require('./audio');
const { AD_CONFIG, RewardedAdManager } = require('./ad');
const {
  ITEM_NOTES,
  ITEM_NOTES_L2,
  TIME_MODES,
  resolveTimePhase,
  getTimeMeta,
  detectSurface,
  checkItemRule,
  isShadowSoft,
  isShadowLedge,
  evaluateLevel,
} = require('./rules');

const STORAGE_KEY = 'cozy_unpacking_save_v3';
const STICKER_SET = ['♥', '★', '✿', '☀', '🐾'];
const FONT_FAMILY = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';
const TILT_STEPS = [0, -0.16, 0.16, -0.32, 0.32];
const MAX_TRAY = 5;
const MAX_UNDO = 16;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function inRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function b64EncodeUtf8(str) {
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch (e) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    return '';
  }
}

function b64DecodeUtf8(b64) {
  try {
    const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm + '='.repeat((4 - (norm.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch (e) {
    if (typeof Buffer !== 'undefined') {
      const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
      return Buffer.from(norm, 'base64').toString('utf8');
    }
    return '';
  }
}

class CozyUnpackingGame {
  constructor(platform) {
    this.platform = platform;
    this.audio = new CozyAudio(platform);
    this.ad = new RewardedAdManager(platform);
    this.ctx = platform.ctx;
    this.images = {};
    this.shadowCache = {};
    this.lightCanvas = platform.createOffscreenCanvas(180, 320);
    this.loadedCount = 0;
    this.totalAssets = 0;
    this.ready = false;

    this.mode = 'splash'; // 'splash' | 'playing' | 'postcard' | 'wishes' | 'album' | 'menu'
    this.visiting = false;
    this.levelId = 'lv1';
    this.roomId = 'bedroom';
    this.assistFreeMode = false; // 致敬原版 Unpacking 的无障碍自由摆放开关
    this.zoomWide = false;
    this.timeMode = 'auto';
    this.roomStates = {};
    this.tray = [];
    this.trayOpen = false;
    this.openDrawerId = null; // 当前打开的抽屉/柜门
    this.stackTargetId = null; // 拖拽时靠近的可叠放底座
    this.album = []; // 搬家相册（多关卡记录 + 贴纸盖章）
    this.albumIdx = 0;
    this.activeSticker = STICKER_SET[0];
    this.undoStack = [];
    this.unlockedCombos = {};
    this.seenNotes = {};
    this.selectedId = null;
    this.drag = null;
    this.hoveredLedge = null;
    this.hintAlpha = 1;
    this.hasPlacedOnce = false;
    this.showEmptyBoxes = true;
    this.levelCleared = false;
    this.clearedLevels = {};
    this.jumpCharges = 0; // 看激励视频解锁的「一键定位跳转」次数
    this.adModal = null;  // { phase: 'prompt' | 'playing', remainSec, summary }
    this.activeButtons = [];
    this.particles = [];
    this.fx = []; // 爱心、音符、热气、风纹、拍立得照片
    this.motes = [];
    this.toast = null;
    this.time = 0;
    this.lastTs = 0;
    this.lastTap = { id: null, t: 0 };
    this.boxAnims = {};
    this.itemAnims = {}; // itemId -> { bounceT }
    this.drawerAnims = {}; // drawerId -> 0..1 smooth open/close progress
    this.flashAlpha = 0; // 胶片相机快门闪光
    this.steamAcc = 0;
    this.noteAcc = 0;
    this.windAcc = 0;
    this.postcardCanvas = null;
    this.postcardEval = null;
    this.bgRect = { x: 0, y: 0, w: platform.width, h: platform.height, cam: { y0: 0.21, y1: 0.985 } };
    this.zCounter = 10;
    this.evalCache = null;

    this._initMotes();
    this._loadSave();
    this._checkVisitParam();
    this._allRooms().forEach((r) => this._ensureRoomState(r.id));
    this._refreshEval(true);
    this._updateBgRect();

    platform.setupShare('暖居拆箱 · 来参观我布置的三房暖居！', () => {
      const code = this._encodeShareCode();
      return code ? `visit=${encodeURIComponent(code)}` : '';
    });
    platform.onResize((w, h, dpr) => {
      this.platform.width = w;
      this.platform.height = h;
      this.platform.dpr = dpr;
      this._updateBgRect();
    });
    platform.bindInput({
      down: (x, y) => this._onDown(x, y),
      move: (x, y) => this._onMove(x, y),
      up: (x, y) => this._onUp(x, y),
      hover: (x, y) => this._onHover(x, y),
    });

    this._preloadAssets();
    this._startLoop();
  }

  _currentPhase() {
    return resolveTimePhase(this.timeMode, new Date());
  }

  _currentTimeMeta() {
    return getTimeMeta(this._currentPhase());
  }

  _formatClockLabel() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const meta = this._currentTimeMeta();
    return this.timeMode === 'auto' ? `实时 ${hh}:${mm} · ${meta.label}` : `手动 · ${meta.label}`;
  }

  _cycleTimeMode(sourceLabel = '') {
    const idx = TIME_MODES.indexOf(this.timeMode);
    this.timeMode = TIME_MODES[(idx + 1) % TIME_MODES.length];
    this.audio.playClockTick();
    this._spawnBurst(0.5, 0.25, '#FFE8B0', 8);
    this._showToast(`${sourceLabel ? sourceLabel + ' → ' : '切换光线：'}${this._formatClockLabel()}`, 2.0);
    if (!this.visiting) this._save();
  }

  _initMotes() {
    this.motes = [];
    for (let i = 0; i < 20; i++) {
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1.4 + Math.random() * 2.2,
        vx: 0.008 + Math.random() * 0.012,
        vy: 0.005 + Math.random() * 0.009,
        phase: Math.random() * Math.PI * 2,
        a: 0.25 + Math.random() * 0.4,
      });
    }
  }

  _updateBgRect() {
    const W = this.platform.width;
    const H = this.platform.height;
    const room = this._room();
    const cam = this.zoomWide ? { y0: 0, y1: 1 } : (room.cam || { y0: 0.16, y1: 0.99 });
    const visFrac = Math.max(0.55, cam.y1 - cam.y0);
    const fullW = 720;
    const fullH = 1280;
    const visRatio = fullW / (fullH * visFrac);
    const viewRatio = W / Math.max(1, H);

    let bw, visH;
    if (viewRatio > visRatio) {
      visH = H;
      bw = visH * visRatio;
      if (bw > W * 0.86) {
        bw = W;
        visH = bw / visRatio;
      }
    } else {
      bw = W;
      visH = bw / visRatio;
      if (visH < H) {
        const fullBh = (W / fullW) * fullH;
        const neededFrac = Math.min(1, H / fullBh);
        const nextY1 = Math.min(1, Math.max(cam.y1, 0.985));
        const nextY0 = Math.max(0, nextY1 - neededFrac);
        const adjVisFrac = nextY1 - nextY0;
        const by = (H - adjVisFrac * fullBh) / 2 - nextY0 * fullBh;
        this.bgRect = { x: 0, y: by, w: W, h: fullBh, cam: { y0: nextY0, y1: nextY1 } };
        return;
      }
    }

    const bh = visH / visFrac;
    const bx = (W - bw) / 2;
    const visTop = (H - visH) / 2;
    const by = visTop - cam.y0 * bh;
    this.bgRect = { x: bx, y: by, w: bw, h: bh, cam };
  }

  _level() {
    return getLevelById(this.levelId);
  }

  _levelRooms() {
    return this._level().rooms;
  }

  _allRooms() {
    return LEVELS.reduce((acc, lv) => acc.concat(lv.rooms), []);
  }

  _switchLevel(nextLevelId) {
    if (this.levelId === nextLevelId) return;
    this.levelId = nextLevelId;
    const lv = this._level();
    this.roomId = lv.rooms[0].id;
    this.selectedId = null;
    this.openDrawerId = null;
    this.trayOpen = false;
    this.levelCleared = !!this.clearedLevels[nextLevelId];
    this._updateBgRect();
    this._refreshEval(true);
    this._save();
    this._showToast(`切换至「${lv.year} · ${lv.title}」`, 1.8);
  }

  _loadSave() {
    const data = this.platform.getStorage(STORAGE_KEY) || this.platform.getStorage('cozy_unpacking_save_v2');
    if (!data || typeof data !== 'object') return;
    if (data.levelId && LEVELS.some((l) => l.id === data.levelId)) this.levelId = data.levelId;
    if (data.roomId && this._allRooms().some((r) => r.id === data.roomId)) this.roomId = data.roomId;
    if (typeof data.assistFreeMode === 'boolean') this.assistFreeMode = data.assistFreeMode;
    if (data.roomStates && typeof data.roomStates === 'object') this.roomStates = data.roomStates;
    if (Array.isArray(data.tray)) this.tray = data.tray.slice(0, MAX_TRAY);
    if (Array.isArray(data.album)) this.album = data.album;
    if (data.clearedLevels && typeof data.clearedLevels === 'object') this.clearedLevels = data.clearedLevels;
    if (data.timeMode && TIME_MODES.includes(data.timeMode)) this.timeMode = data.timeMode;
    if (data.unlockedCombos && typeof data.unlockedCombos === 'object') this.unlockedCombos = data.unlockedCombos;
    if (data.seenNotes && typeof data.seenNotes === 'object') this.seenNotes = data.seenNotes;
    if (data.hasPlacedOnce) {
      this.hasPlacedOnce = true;
      this.hintAlpha = 0;
    }
    if (typeof data.showEmptyBoxes === 'boolean') this.showEmptyBoxes = data.showEmptyBoxes;
    if (data.zCounter) this.zCounter = Math.max(10, data.zCounter);
    if (data.levelCleared) this.levelCleared = true;
    if (typeof data.jumpCharges === 'number' && data.jumpCharges >= 0) this.jumpCharges = Math.floor(data.jumpCharges);
  }

  _encodeShareCode() {
    const keys = Object.keys(ITEM_CATALOG);
    const payload = { l: this.levelId, m: this.timeMode, p: {} };
    for (const r of this._levelRooms()) {
      const st = this._ensureRoomState(r.id);
      payload.p[r.id] = st.placed.map((it) => [
        keys.indexOf(it.itemKey),
        Math.round(it.x * 1000),
        Math.round(it.y * 1000),
        Math.round((it.scale || 1) * 100),
        (it.flip ? 1 : 0) | (it.lampOn === false ? 2 : 0),
        it.rotIdx || 0,
      ]);
    }
    return b64EncodeUtf8(JSON.stringify(payload));
  }

  _checkVisitParam() {
    const code = this.platform.getVisitParam && this.platform.getVisitParam();
    if (!code) return;
    try {
      const json = b64DecodeUtf8(code);
      const data = JSON.parse(json);
      if (!data || !data.p) return;
      const keys = Object.keys(ITEM_CATALOG);
      const vLevelId = data.l && LEVELS.some((l) => l.id === data.l) ? data.l : 'lv1';
      const vRooms = getLevelById(vLevelId).rooms;
      const vStates = {};
      for (const r of vRooms) {
        const boxes = {};
        r.boxes.forEach((b) => { boxes[b.id] = { opened: true, remaining: [] }; });
        const arr = Array.isArray(data.p[r.id]) ? data.p[r.id] : [];
        const placed = arr.map((row, idx) => {
          const itemKey = keys[row[0]];
          if (!itemKey || !ITEM_CATALOG[itemKey]) return null;
          const flags = row[4] || 0;
          return {
            id: `v_${r.id}_${idx}`,
            itemKey,
            boxId: r.boxes[0].id,
            originRoomId: r.id,
            x: clamp((row[1] || 500) / 1000, 0.04, 0.96),
            y: clamp((row[2] || 600) / 1000, 0.14, 0.965),
            scale: clamp((row[3] || 100) / 100, 0.65, 1.6),
            flip: !!(flags & 1),
            lampOn: (flags & 2) ? false : true,
            rotIdx: clamp(row[5] || 0, 0, TILT_STEPS.length - 1),
            z: idx + 1,
            shadowT: 1,
          };
        }).filter(Boolean);
        vStates[r.id] = { boxes, placed, drawers: {} };
      }
      this.backupSave = {
        levelId: this.levelId,
        roomId: this.roomId,
        roomStates: this.roomStates,
        tray: this.tray,
        timeMode: this.timeMode,
        levelCleared: this.levelCleared,
      };
      this.levelId = vLevelId;
      this.roomId = vRooms[0].id;
      this.roomStates = vStates;
      this.tray = [];
      if (data.m && TIME_MODES.includes(data.m)) this.timeMode = data.m;
      this.visiting = true;
      this.mode = 'playing';
      this.hintAlpha = 0;
      this.showEmptyBoxes = false;
      this._showToast('正在参观好友布置的小窝（只读浏览）', 3.0);
    } catch (e) {}
  }

  _exitVisitMode() {
    if (!this.visiting) return;
    this.visiting = false;
    if (this.backupSave) {
      this.levelId = this.backupSave.levelId || 'lv1';
      this.roomId = this.backupSave.roomId || 'bedroom';
      this.roomStates = this.backupSave.roomStates || {};
      this.tray = this.backupSave.tray || [];
      this.timeMode = this.backupSave.timeMode || 'auto';
      this.levelCleared = !!this.backupSave.levelCleared;
      this.backupSave = null;
    }
    this._allRooms().forEach((r) => this._ensureRoomState(r.id));
    this.showEmptyBoxes = true;
    this.selectedId = null;
    this._refreshEval(true);
    this._updateBgRect();
    this._showToast('已回到你自己的新家啦', 1.8);
  }

  _pushUndo() {
    if (this.visiting) return;
    try {
      const snap = JSON.stringify({
        roomId: this.roomId,
        roomStates: this.roomStates,
        tray: this.tray,
        zCounter: this.zCounter,
      });
      this.undoStack.push(snap);
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    } catch (e) {}
  }

  _undo() {
    if (this.visiting || this.undoStack.length === 0) {
      this._showToast('暂时没有可撤销的步骤', 1.2);
      return;
    }
    try {
      const snap = JSON.parse(this.undoStack.pop());
      this.roomId = snap.roomId || this.roomId;
      this.roomStates = snap.roomStates;
      this.tray = snap.tray || [];
      this.zCounter = snap.zCounter || this.zCounter;
      this.selectedId = null;
      this._updateBgRect();
      this._save();
      this.audio.playReturnBox();
      this._showToast('已撤销上一步', 1.1);
    } catch (e) {}
  }

  _save() {
    if (this.visiting) {
      this._refreshEval(true);
      return;
    }
    this._refreshEval(false);
    this.platform.setStorage(STORAGE_KEY, {
      levelId: this.levelId,
      roomId: this.roomId,
      assistFreeMode: this.assistFreeMode,
      roomStates: this.roomStates,
      tray: this.tray,
      album: this.album,
      clearedLevels: this.clearedLevels,
      timeMode: this.timeMode,
      unlockedCombos: this.unlockedCombos,
      seenNotes: this.seenNotes,
      hasPlacedOnce: this.hasPlacedOnce,
      showEmptyBoxes: this.showEmptyBoxes,
      zCounter: this.zCounter,
      levelCleared: this.levelCleared,
      jumpCharges: this.jumpCharges,
    });
  }

  _refreshEval(silent = false) {
    const ev = evaluateLevel(this.roomStates, {
      levelId: this.levelId,
      timePhase: this._currentPhase(),
      assistFreeMode: this.assistFreeMode,
    });
    this.evalCache = ev;
    if (!silent && !this.visiting) {
      for (const cb of ev.combos) {
        if (cb.done && !this.unlockedCombos[cb.id]) {
          this.unlockedCombos[cb.id] = true;
          this.audio.playCombo();
          this._spawnBurst(0.5, 0.42, '#FFE082', 18);
          this._showToast(`✨ 解锁隐藏羁绊「${cb.title}」+2分`, 2.8);
        }
      }
    }
    return ev;
  }

  _ensureRoomState(roomId) {
    const room = getRoomById(roomId);
    if (!this.roomStates[roomId]) {
      const boxes = {};
      room.boxes.forEach((b) => {
        boxes[b.id] = { opened: false, remaining: b.items.slice() };
      });
      this.roomStates[roomId] = { boxes, placed: [], drawers: {} };
    } else {
      const st = this.roomStates[roomId];
      if (!st.boxes) st.boxes = {};
      if (!Array.isArray(st.placed)) st.placed = [];
      if (!st.drawers || typeof st.drawers !== 'object') st.drawers = {};
      room.boxes.forEach((b) => {
        if (!st.boxes[b.id]) st.boxes[b.id] = { opened: false, remaining: b.items.slice() };
      });
    }
    return this.roomStates[roomId];
  }

  _resetAllRooms() {
    this._pushUndo();
    this._levelRooms().forEach((r) => { delete this.roomStates[r.id]; });
    this.tray = this.tray.filter((t) => !this._levelRooms().some((r) => r.id === t.originRoomId));
    this.levelCleared = false;
    delete this.clearedLevels[this.levelId];
    this._levelRooms().forEach((r) => this._ensureRoomState(r.id));
    this.selectedId = null;
    this.openDrawerId = null;
    this.showEmptyBoxes = true;
    this._save();
    this.audio.playReturnBox();
    this._showToast(`已把「${this._level().title}」的物品全部收进纸箱啦`);
  }

  _preloadAssets() {
    const srcs = new Set();
    this._allRooms().forEach((r) => {
      srcs.add(r.bg);
      (r.drawers || []).forEach((d) => { if (d.openImg) srcs.add(d.openImg); });
    });
    Object.values(BOX_SPRITES).forEach((s) => srcs.add(s));
    Object.values(ITEM_CATALOG).forEach((it) => srcs.add(it.src));

    const list = Array.from(srcs);
    this.totalAssets = list.length;
    this.loadedCount = 0;

    list.forEach((src) => {
      const img = this.platform.createImage();
      img.onload = () => {
        this.images[src] = img;
        this.loadedCount++;
        if (this.loadedCount >= this.totalAssets) this.ready = true;
      };
      img.onerror = () => {
        this.loadedCount++;
        if (this.loadedCount >= this.totalAssets) this.ready = true;
      };
      img.src = src;
    });
  }

  _startLoop() {
    this.lastTs = this.platform.now();
    const tick = () => {
      const now = this.platform.now();
      const dt = clamp((now - this.lastTs) / 1000, 0.001, 0.05);
      this.lastTs = now;
      this._update(dt);
      this._render();
      this.platform.requestFrame(tick);
    };
    this.platform.requestFrame(tick);
  }

  _showToast(text, dur = 2.2) {
    this.toast = { text, t: 0, dur };
  }

  _spawnBurst(nx, ny, color = '#F4D49C', count = 10) {
    const px = this.bgRect.x + nx * this.bgRect.w;
    const py = this.bgRect.y + ny * this.bgRect.h;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 28 + Math.random() * 58;
      this.particles.push({
        x: px,
        y: py,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 24,
        r: 2.5 + Math.random() * 3.5,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        color: i % 3 === 0 ? '#FFF6E0' : (i % 2 === 0 ? color : '#B9C8A6'),
      });
    }
  }

  _spawnFx(kind, nx, ny, opts = {}) {
    this.fx.push({
      kind,
      x: this.bgRect.x + nx * this.bgRect.w,
      y: this.bgRect.y + ny * this.bgRect.h,
      vx: opts.vx || (Math.random() - 0.5) * 18,
      vy: opts.vy || -30,
      life: 0,
      maxLife: opts.maxLife || 1.4,
      size: opts.size || 12,
      text: opts.text || '',
    });
  }

  _room() {
    return getRoomById(this.roomId);
  }

  _state() {
    return this._ensureRoomState(this.roomId);
  }

  _getItemPixelSize(item) {
    const def = ITEM_CATALOG[item.itemKey];
    const img = def ? this.images[def.src] : null;
    const w = this.bgRect.w * (def ? def.w : 0.11) * (item.scale || 1);
    const ratio = img && img.width > 0 ? img.height / img.width : 1;
    return { w, h: w * ratio };
  }

  _getItemScreenPos(item) {
    return { x: this.bgRect.x + item.x * this.bgRect.w, y: this.bgRect.y + item.y * this.bgRect.h };
  }

  _getBoxScreenRect(box) {
    const st = this._state().boxes[box.id];
    const imgKey = !st.opened
      ? (box.spriteType === 'parcel' ? 'parcel' : 'closed')
      : (box.spriteType === 'openWide' ? 'openWide' : 'open');
    const img = this.images[BOX_SPRITES[imgKey]];
    const w = this.bgRect.w * box.w;
    const ratio = img && img.width > 0 ? img.height / img.width : 0.85;
    const h = w * ratio;
    const cx = this.bgRect.x + box.x * this.bgRect.w;
    const cy = this.bgRect.y + box.y * this.bgRect.h;
    return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, img, imgKey };
  }

  _findNearestLedge(item) {
    const def = ITEM_CATALOG[item.itemKey];
    if (def && def.isWall) return null;
    const room = this._room();
    const snapPx = 15;
    let best = null;
    for (const ledge of room.ledges) {
      if (item.x < ledge.x0 - 0.015 || item.x > ledge.x1 + 0.015) continue;
      const ledgePy = this.bgRect.y + ledge.y * this.bgRect.h;
      const itemPy = this.bgRect.y + item.y * this.bgRect.h;
      const dist = Math.abs(itemPy - ledgePy);
      if (dist <= snapPx && (!best || dist < best.dist)) best = { ledge, dist };
    }
    return best ? best.ledge : null;
  }

  _findStackBase(item) {
    if (!STACK_TOPS.has(item.itemKey)) return null;
    const st = this._state();
    let best = null;
    for (const cand of st.placed) {
      if (cand.id === item.id || !STACK_BASES.has(cand.itemKey)) continue;
      const baseSz = this._getItemPixelSize(cand);
      const baseTopY = cand.y - (baseSz.h / this.bgRect.h) * 0.56;
      const dx = Math.abs(item.x - cand.x);
      const dy = Math.abs(item.y - baseTopY);
      if (dx <= 0.068 && dy <= 0.065) {
        const d = Math.hypot(dx, dy);
        if (!best || d < best.d) best = { base: cand, topY: baseTopY, d };
      }
    }
    return best;
  }

  _storeItemInDrawer(item, drawerDef) {
    const st = this._state();
    if (!st.drawers[drawerDef.id]) st.drawers[drawerDef.id] = [];
    const list = st.drawers[drawerDef.id];
    if (list.length >= (drawerDef.max || 3)) {
      this._showToast(`「${drawerDef.label}」已经放满啦（最多 ${drawerDef.max || 3} 件）`, 1.8);
      return;
    }
    this._pushUndo();
    const idx = st.placed.findIndex((p) => p.id === item.id);
    if (idx === -1) return;
    st.placed.splice(idx, 1);
    // 解除原本叠在上面的子物品绑定
    st.placed.forEach((p) => { if (p.stackedOnId === item.id) p.stackedOnId = null; });
    // 抽屉里的物品直接通过「拖拽进打开的柜门」或「收柜」按钮收纳（无假格子面板！）
    list.push({
      id: item.id,
      itemKey: item.itemKey,
      boxId: item.boxId,
      originRoomId: item.originRoomId || this.roomId,
      scale: item.scale || 1,
      flip: !!item.flip,
      rotIdx: item.rotIdx || 0,
      lampOn: item.lampOn,
      fanOn: item.fanOn,
    });
    this.selectedId = null;
    this.openDrawerId = drawerDef.id;
    this.audio.playDrawer(true);
    this._showToast(`已放进${drawerDef.label}`, 1.2);
    this._save();
    this._checkLevelClear(false);
  }

  _getDrawerPixelRect(dr) {
    return {
      x: this.bgRect.x + dr.x0 * this.bgRect.w,
      y: this.bgRect.y + dr.y0 * this.bgRect.h,
      w: (dr.x1 - dr.x0) * this.bgRect.w,
      h: (dr.y1 - dr.y0) * this.bgRect.h,
    };
  }

  _findOpenDrawerAt(x, y) {
    if (!this.openDrawerId) return null;
    const dr = (this._room().drawers || []).find((d) => d.id === this.openDrawerId);
    if (!dr) return null;
    const r = this._getDrawerPixelRect(dr);
    const pad = 12;
    if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) {
      return dr;
    }
    return null;
  }

  _takeFromDrawer(drawerDef, idx) {
    const st = this._state();
    const list = st.drawers[drawerDef.id] || [];
    const entry = list[idx];
    if (!entry) return;
    this._pushUndo();
    list.splice(idx, 1);
    const x = clamp((drawerDef.x0 + drawerDef.x1) / 2, 0.16, 0.84);
    const y = clamp(drawerDef.y0 - 0.01, 0.28, 0.80);
    const placed = { ...entry, x, y, z: ++this.zCounter, popT: 1, shadowT: 0.05, arc: null, stackedOnId: null };
    st.placed.push(placed);
    this.selectedId = placed.id;
    if (list.length === 0) this.openDrawerId = null;
    this.audio.playDrawer(false);
    this._spawnBurst(x, y - 0.02, '#E6D6BC', 8);
    this._save();
  }

  _saveToAlbum(ev) {
    const lv = this._level();
    const d = new Date();
    const dateStr = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    const snapRooms = {};
    lv.rooms.forEach((r) => {
      const st = this._ensureRoomState(r.id);
      snapRooms[r.id] = st.placed.map((p) => ({
        itemKey: p.itemKey, x: p.x, y: p.y, scale: p.scale || 1, flip: !!p.flip, rotIdx: p.rotIdx || 0, lampOn: p.lampOn, z: p.z,
      }));
    });
    const entry = {
      levelId: lv.id,
      year: lv.year,
      title: lv.title,
      date: dateStr,
      score: ev.score.total,
      stars: ev.score.stars,
      rankTitle: ev.score.title,
      tags: ev.tags.slice(),
      rooms: snapRooms,
      stickers: [],
    };
    const existIdx = this.album.findIndex((a) => a.levelId === lv.id);
    if (existIdx >= 0) {
      entry.stickers = this.album[existIdx].stickers || [];
      this.album[existIdx] = entry;
      this.albumIdx = existIdx;
    } else {
      this.album.push(entry);
      this.albumIdx = this.album.length - 1;
    }
    this._save();
  }

  _getShadowSilhouette(src, img) {
    if (!img || !img.width || !img.height) return null;
    if (Object.prototype.hasOwnProperty.call(this.shadowCache, src)) return this.shadowCache[src];
    const maxDim = 104;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const sw = Math.max(1, Math.round(img.width * scale));
    const sh = Math.max(1, Math.round(img.height * scale));
    const off = this.platform.createOffscreenCanvas(sw, sh);
    if (!off) {
      this.shadowCache[src] = null;
      return null;
    }
    const sctx = off.getContext('2d');
    sctx.clearRect(0, 0, sw, sh);
    sctx.drawImage(img, 0, 0, sw, sh);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = '#4A301B';
    sctx.fillRect(0, 0, sw, sh);
    sctx.globalCompositeOperation = 'source-over';
    this.shadowCache[src] = off;
    return off;
  }

  _renderPlacedShadow(ctx, item, def, img, dw, dh, pos, isDragging, room) {
    if (isDragging) {
      ctx.save();
      ctx.translate(pos.x + 4, pos.y + 8);
      ctx.fillStyle = 'rgba(65, 42, 22, 0.13)';
      ctx.beginPath();
      ctx.ellipse(0, 0, dw * 0.34, Math.max(4, dh * 0.07), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const settle = item.shadowT !== undefined ? clamp(item.shadowT, 0, 1) : 1;
    const ease = 1 - Math.pow(1 - settle, 3);
    if (ease <= 0.02) return;

    const meta = this._currentTimeMeta();
    const surf = detectSurface(room, item);
    const kind = surf.kind;
    const baseSun = room.sunOrigin || { x: 0.30, y: 0.42 };
    const sunX = baseSun.x + meta.sunShiftX;
    const lx = clamp((item.x - sunX) * 2.2, -0.95, 1.05);
    const dirX = Math.abs(lx) < 0.22 ? 0.36 + meta.sunShiftX : lx * 0.85 + 0.2;
    const isLitLamp = def && def.glow && item.lampOn !== false;
    const lampSoft = isLitLamp ? 0.68 : 1.0;
    const sil = this._getShadowSilhouette(def.src, img);

    if (kind === 'wall') {
      const ox = dirX * (def.isWall ? 8 : 6);
      const oy = def.isWall ? 7 : 5;
      ctx.save();
      ctx.globalAlpha = 0.20 * ease * lampSoft * meta.shadowAlpha;
      ctx.translate(pos.x + ox, pos.y - dh / 2 + oy);
      if (item.rotIdx) ctx.rotate(TILT_STEPS[item.rotIdx] || 0);
      if (item.flip) ctx.scale(-1, 1);
      if (sil) ctx.drawImage(sil, -dw / 2, -dh / 2, dw, dh);
      else {
        ctx.fillStyle = '#4A301B';
        roundRectPath(ctx, -dw * 0.46, -dh * 0.46, dw * 0.92, dh * 0.92, 6);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    let castSkew = dirX * (0.62 + Math.abs(meta.sunShiftX) * 1.4);
    let castSquash = 0.24;
    let castAlpha = 0.16 * meta.shadowAlpha;
    let contactAlpha = 0.24 * Math.max(0.75, meta.shadowAlpha);
    let contactRx = dw * 0.41;
    let contactRy = Math.max(4, dh * 0.075);

    if (kind === 'shelf_bay') {
      castSkew = dirX * 0.32; castSquash = 0.18; castAlpha = 0.18; contactAlpha = 0.34; contactRx = dw * 0.44;
    } else if (isShadowLedge(kind)) {
      castSkew = dirX * (0.56 + Math.abs(meta.sunShiftX) * 0.9); castSquash = 0.22; castAlpha = 0.17 * meta.shadowAlpha; contactAlpha = 0.28; contactRx = dw * 0.42;
    } else if (isShadowSoft(kind)) {
      castSkew = dirX * 0.38; castSquash = 0.28; castAlpha = 0.12; contactAlpha = 0.20; contactRx = dw * 0.46; contactRy = Math.max(6, dh * 0.11);
    } else if (kind === 'sunlit_floor') {
      castSkew = dirX * (0.95 + Math.abs(meta.sunShiftX) * 1.6); castSquash = 0.32; castAlpha = 0.22 * meta.shadowAlpha; contactAlpha = 0.26; contactRx = dw * 0.42;
    }

    if (sil) {
      ctx.save();
      ctx.globalAlpha = clamp(castAlpha * ease * lampSoft, 0, 0.36);
      ctx.translate(pos.x, pos.y - 1);
      ctx.transform(1, 0, castSkew, castSquash, 0, 0);
      if (item.rotIdx) ctx.rotate((TILT_STEPS[item.rotIdx] || 0) * 0.4);
      if (item.flip) ctx.scale(-1, 1);
      ctx.drawImage(sil, -dw * 0.5, -dh * 0.96, dw, dh);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = castAlpha * ease * lampSoft;
      ctx.fillStyle = '#4A301B';
      ctx.beginPath();
      ctx.ellipse(pos.x + dirX * dw * 0.26, pos.y, dw * 0.46, Math.max(5, dh * 0.11), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = contactAlpha * ease * lampSoft;
    ctx.fillStyle = '#462E19';
    ctx.beginPath();
    ctx.ellipse(pos.x + dirX * 2, pos.y - 1, contactRx, contactRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _update(dt) {
    this.time += dt;
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.4);

    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x > 1.05) m.x = -0.05;
      if (m.y > 0.92) m.y = 0.25;
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.kind === 'polaroid') f.vy += 40 * dt;
      if (f.kind === 'steam') f.x += Math.sin(this.time * 2.8 + i) * 10 * dt;
      if (f.life >= f.maxLife) this.fx.splice(i, 1);
    }
    for (const k of Object.keys(this.boxAnims)) {
      const a = this.boxAnims[k];
      if (a.shakeT > 0) a.shakeT = Math.max(0, a.shakeT - dt * 3.8);
      if (a.popT > 0) a.popT = Math.max(0, a.popT - dt * 3.2);
    }
    for (const k of Object.keys(this.itemAnims)) {
      const a = this.itemAnims[k];
      if (a.bounceT > 0) a.bounceT = Math.max(0, a.bounceT - dt * 3.0);
    }

    // Smooth open/close animation for wooden doors & drawers
    const curDrawers = this._room().drawers || [];
    for (const dr of curDrawers) {
      const target = this.openDrawerId === dr.id ? 1 : 0;
      const cur = this.drawerAnims[dr.id] || 0;
      if (Math.abs(target - cur) > 0.005) {
        this.drawerAnims[dr.id] = cur + (target - cur) * Math.min(1, dt * 11);
      } else {
        this.drawerAnims[dr.id] = target;
      }
    }

    const st = this._state();
    for (const it of st.placed) {
      if (it.popT && it.popT > 0) it.popT = Math.max(0, it.popT - dt * 3.0);
      if (it.shadowT !== undefined && it.shadowT < 1 && !(this.drag && this.drag.kind === 'item' && this.drag.item.id === it.id)) {
        it.shadowT = Math.min(1, it.shadowT + dt * 5.2);
      }
      if (it.arc) {
        it.arc.t = Math.min(1, it.arc.t + dt * 3.4);
        const e = 1 - Math.pow(1 - it.arc.t, 3);
        const lift = Math.sin(it.arc.t * Math.PI) * 0.11;
        it.x = it.arc.sx + (it.arc.tx - it.arc.sx) * e;
        it.y = it.arc.sy + (it.arc.ty - it.arc.sy) * e - lift;
        it.shadowT = 0;
        if (it.arc.t >= 1) {
          it.x = it.arc.tx;
          it.y = it.arc.ty;
          it.arc = null;
          it.shadowT = 0.05;
        }
      }
    }

    // 持续环境小彩蛋：茶杯/茶壶热气、音乐音符、风扇微风
    if (this.mode === 'playing') {
      this.steamAcc += dt;
      if (this.steamAcc >= 0.72) {
        this.steamAcc = 0;
        for (const it of st.placed) {
          if (it.itemKey === 'coffee_mug' || it.itemKey === 'teapot' || it.itemKey === 'teacup_saucer') {
            this._spawnFx('steam', it.x + (Math.random() - 0.5) * 0.015, it.y - 0.048, { vy: -22, maxLife: 1.8, size: 7 });
          }
        }
      }
      this.noteAcc += dt;
      if (this.audio.musicPlaying && this.noteAcc >= 0.9) {
        this.noteAcc = 0;
        for (const it of st.placed) {
          if (it.itemKey === 'vinyl_player' || it.itemKey === 'retro_radio' || it.itemKey === 'mini_speaker') {
            this._spawnFx('note', it.x + (Math.random() - 0.5) * 0.03, it.y - 0.055, {
              vx: (Math.random() - 0.5) * 26,
              vy: -36,
              maxLife: 1.5,
              text: Math.random() > 0.5 ? '♪' : '♫',
            });
          }
        }
      }
      this.windAcc += dt;
      if (this.windAcc >= 0.48) {
        this.windAcc = 0;
        for (const it of st.placed) {
          if (it.itemKey === 'mint_fan' && it.fanOn) {
            const dir = it.flip ? -1 : 1;
            this._spawnFx('wind', it.x + dir * 0.03, it.y - 0.04 + (Math.random() - 0.5) * 0.025, {
              vx: dir * 68,
              vy: -4,
              maxLife: 0.9,
            });
          }
        }
      }
    }

    if (this.hasPlacedOnce && this.hintAlpha > 0) this.hintAlpha = Math.max(0, this.hintAlpha - dt * 1.4);
    if (this.toast) {
      this.toast.t += dt;
      if (this.toast.t >= this.toast.dur) this.toast = null;
    }

    // 浏览器预览/未配 adUnitId 时的模拟激励视频倒计时
    if (this.adModal && this.adModal.phase === 'playing') {
      this.adModal.remainSec = Math.max(0, this.adModal.remainSec - dt);
      if (this.adModal.remainSec <= 0) {
        this._grantAdJumpReward(AD_CONFIG.rewardChargesPerAd, true);
      }
    }
  }

  // -------------------- Interactive Item Tap Easter Eggs --------------------
  _triggerItemInteraction(item) {
    const k = item.itemKey;
    const def = ITEM_CATALOG[k];
    if (!def) return;

    if (k === 'wall_clock' || k === 'alarm_clock') {
      this.itemAnims[item.id] = { bounceT: 1 };
      this._cycleTimeMode(`拨动${def.name}`);
      return;
    }
    if (k === 'sleeping_cat') {
      this.itemAnims[item.id] = { bounceT: 1 };
      this.audio.playPurr();
      this._spawnFx('heart', item.x - 0.02, item.y - 0.055, { vx: -12, vy: -34, maxLife: 1.3 });
      this._spawnFx('heart', item.x + 0.02, item.y - 0.06, { vx: 12, vy: -40, maxLife: 1.45 });
      this._spawnFx('heart', item.x, item.y - 0.07, { vx: 0, vy: -48, maxLife: 1.6 });
      this._showToast('小橘猫：呼噜呼噜～好舒服呀', 1.6);
      return;
    }
    if (k === 'vinyl_player' || k === 'retro_radio' || k === 'mini_speaker') {
      this.itemAnims[item.id] = { bounceT: 1 };
      const on = this.audio.toggleMusic();
      this._showToast(on ? `♪ ${def.name}正在播放治愈八音盒旋律` : `已暂停${def.name}音乐`, 1.8);
      if (on) {
        this._spawnFx('note', item.x, item.y - 0.06, { vy: -40, maxLife: 1.4, text: '♫' });
      }
      return;
    }
    if (k === 'film_camera') {
      this.itemAnims[item.id] = { bounceT: 1 };
      this.audio.playShutter();
      this.flashAlpha = 0.72;
      this._spawnFx('polaroid', item.x, item.y - 0.08, { vx: (Math.random() - 0.5) * 18, vy: -24, maxLife: 1.9 });
      this._showToast('咔嚓！定格一张新家记忆', 1.6);
      return;
    }
    if (k === 'mint_fan') {
      item.fanOn = !item.fanOn;
      this.itemAnims[item.id] = { bounceT: 1 };
      this.audio.playWindClick(item.fanOn);
      this._showToast(item.fanOn ? '微风轻轻吹起～' : '已关掉小风扇', 1.3);
      if (!this.visiting) this._save();
      return;
    }
    if (def.glow) {
      item.lampOn = item.lampOn === false ? true : false;
      this.itemAnims[item.id] = { bounceT: 1 };
      this.audio.playLampToggle(item.lampOn);
      this._spawnBurst(item.x, item.y - 0.05, '#FFE6A0', 8);
      if (!this.visiting) this._save();
    }
  }

  // -------------------- Input --------------------
  _onHover(x, y) {
    if (this.platform.isWx) return;
    const hitBtn = this.activeButtons.some((b) => inRect(x, y, b));
    this.platform.canvas.style.cursor = hitBtn ? 'pointer' : 'default';
  }

  _onDown(x, y) {
    this.audio.unlock();
    if (!this.ready) return;

    for (let i = this.activeButtons.length - 1; i >= 0; i--) {
      const btn = this.activeButtons[i];
      if (inRect(x, y, btn)) {
        this.audio.playClick();
        btn.onClick();
        return;
      }
    }
    if (this.mode !== 'playing') return;

    const st = this._state();
    const room = this._room();
    const sorted = st.placed.slice().sort((a, b) => b.z - a.z);
    for (const item of sorted) {
      const pos = this._getItemScreenPos(item);
      const sz = this._getItemPixelSize(item);
      const pad = 6;
      const hitRect = { x: pos.x - sz.w / 2 - pad, y: pos.y - sz.h - pad, w: sz.w + pad * 2, h: sz.h + pad * 2 };
      if (inRect(x, y, hitRect)) {
        // 参观模式：仅支持轻点互动彩蛋（摸猫/开关灯/拨时钟/听音乐/拍照）
        if (this.visiting) {
          this._triggerItemInteraction(item);
          return;
        }
        item.arc = null;
        this.selectedId = item.id;
        item.z = ++this.zCounter;
        this.audio.playPickup();
        this.platform.vibrate('light');
        this.drag = { kind: 'item', item, offX: pos.x - x, offY: pos.y - y, moved: false, startX: x, startY: y, pushedUndo: false };
        return;
      }
    }

    if (!this.visiting) {
      // 1) 若抽屉/柜门已打开，优先判定点击里面收纳的真实物品直接取出！
      if (this.openDrawerId) {
        const dr = (room.drawers || []).find((d) => d.id === this.openDrawerId);
        if (dr) {
          const list = (st.drawers && st.drawers[dr.id]) || [];
          const rect = this._getDrawerPixelRect(dr);
          if (list.length > 0 && inRect(x, y, { x: rect.x, y: rect.y + 4, w: rect.w, h: rect.h - 4 })) {
            // Check which peeking item inside the cabinet was tapped
            for (let i = list.length - 1; i >= 0; i--) {
              const slotW = rect.w / list.length;
              const ix0 = rect.x + i * slotW;
              if (x >= ix0 && x <= ix0 + slotW) {
                this._takeFromDrawer(dr, i);
                return;
              }
            }
          }
        }
      }

      // 2) 点击柜门/抽屉本体（开关门，融入背景的真实滑动/推拉动画）
      const drawers = room.drawers || [];
      for (const dr of drawers) {
        const drRect = this._getDrawerPixelRect(dr);
        if (inRect(x, y, drRect)) {
          this.openDrawerId = this.openDrawerId === dr.id ? null : dr.id;
          this.selectedId = null;
          this.audio.playDrawer(!!this.openDrawerId);
          return;
        }
      }

      for (let i = room.boxes.length - 1; i >= 0; i--) {
        const box = room.boxes[i];
        const bs = st.boxes[box.id];
        if (!this.showEmptyBoxes && bs.remaining.length === 0) continue;
        const rect = this._getBoxScreenRect(box);
        if (inRect(x, y, rect)) {
          this.selectedId = null;
          this.openDrawerId = null;
          this.drag = { kind: 'box-pending', box, startX: x, startY: y };
          return;
        }
      }
    }
    this.selectedId = null;
    this.trayOpen = false;
    this.openDrawerId = null;
  }

  _onMove(x, y) {
    if (!this.drag || this.mode !== 'playing') return;

    if (this.drag.kind === 'box-pending') {
      if (Math.hypot(x - this.drag.startX, y - this.drag.startY) > 10) {
        const box = this.drag.box;
        const bs = this._state().boxes[box.id];
        if (!bs.opened) {
          this._openBox(box);
          this.drag = null;
          return;
        }
        if (bs.remaining.length > 0) {
          this._pushUndo();
          const item = this._pullItemFromBox(box, x, y);
          this.drag = item ? { kind: 'item', item, offX: 0, offY: 22, moved: true, startX: x, startY: y, pushedUndo: true } : null;
        } else {
          this.drag = null;
        }
      }
      return;
    }

    if (this.drag.kind === 'item') {
      const item = this.drag.item;
      if (Math.hypot(x - this.drag.startX, y - this.drag.startY) > 5) {
        if (!this.drag.pushedUndo) {
          this._pushUndo();
          this.drag.pushedUndo = true;
        }
        this.drag.moved = true;
      }
      if (!this.drag.moved) return;
      const nx = (x + this.drag.offX - this.bgRect.x) / this.bgRect.w;
      const ny = (y + this.drag.offY - this.bgRect.y) / this.bgRect.h;
      const camTop = (this.bgRect.cam && this.bgRect.cam.y0) || 0;
      const prevX = item.x;
      const prevY = item.y;
      item.x = clamp(nx, 0.04, 0.96);
      item.y = clamp(ny, Math.max(0.14, camTop + 0.08), 0.965);
      item.stackedOnId = null;
      item.shadowT = 0;

      // 拖动底座物品（书摞/毛衣/盖毯/抱枕）时，连带移动叠在上面的小物品！
      const dx = item.x - prevX;
      const dy = item.y - prevY;
      this._state().placed.forEach((child) => {
        if (child.stackedOnId === item.id) {
          child.x = clamp(child.x + dx, 0.04, 0.96);
          child.y = clamp(child.y + dy, Math.max(0.14, camTop + 0.08), 0.965);
          child.z = item.z + 1;
        }
      });

      const stackMatch = this._findStackBase(item);
      this.stackTargetId = stackMatch ? stackMatch.base.id : null;
      this.hoveredLedge = stackMatch ? null : this._findNearestLedge(item);
    }
  }

  _onUp() {
    if (!this.drag) return;
    if (this.drag.kind === 'box-pending') {
      const box = this.drag.box;
      const bs = this._state().boxes[box.id];
      if (!bs.opened) this._openBox(box);
      else if (bs.remaining.length > 0) this._popItemFromBox(box);
      else {
        this.boxAnims[box.id] = { shakeT: 1, popT: 0 };
        this._showToast(`「${box.label}」空啦，点上方可收起空箱`, 1.8);
        this.audio.playClick();
      }
      this.drag = null;
      return;
    }

    if (this.drag.kind === 'item') {
      const item = this.drag.item;
      const def = ITEM_CATALOG[item.itemKey];
      // 若直接拖进已打开的柜门/抽屉，直接收纳进去（无假格子面板！）
      const dropPos = this._getItemScreenPos(item);
      const dropDrawer = this.drag.moved ? this._findOpenDrawerAt(dropPos.x, dropPos.y - 16) : null;
      if (dropDrawer) {
        this.stackTargetId = null;
        this.hoveredLedge = null;
        this.drag = null;
        this._storeItemInDrawer(item, dropDrawer);
        return;
      }
      const stackMatch = this.drag.moved ? this._findStackBase(item) : null;
      if (stackMatch) {
        item.x = clamp(item.x, stackMatch.base.x - 0.04, stackMatch.base.x + 0.04);
        item.y = stackMatch.topY;
        item.stackedOnId = stackMatch.base.id;
        item.z = Math.max(item.z, stackMatch.base.z + 1);
      } else if (this.hoveredLedge) {
        item.y = this.hoveredLedge.y;
      }
      this.stackTargetId = null;
      if (this.drag.moved) {
        this.hasPlacedOnce = true;
        item.shadowT = 0.05;
        const surf = detectSurface(this._room(), item);
        if (stackMatch) {
          this.audio.playStack();
          this._spawnBurst(item.x, item.y - 0.02, '#FFE8A8', 9);
          this._showToast(`✨ 稳稳叠放在「${ITEM_CATALOG[stackMatch.base.itemKey].name}」上！`, 1.5);
        } else {
          this.audio.playPlace(def ? def.material : 'wood', surf.kind);
        }
        this.platform.vibrate('light');
        const ruleRes = checkItemRule(this._room(), item, surf, this.assistFreeMode);
        if (!ruleRes.ok) {
          this._showToast(`⚠ ${ruleRes.reason}`, 2.6);
        } else if (!stackMatch) {
          this._spawnBurst(item.x, item.y - 0.02, '#FFF1CF', 7);
        }
        this._save();
        this._checkLevelClear(false);
      } else {
        item.shadowT = 1;
        this._triggerItemInteraction(item);
      }
      this.hoveredLedge = null;
      this.drag = null;
    }
  }

  _openBox(box) {
    this._pushUndo();
    const bs = this._state().boxes[box.id];
    bs.opened = true;
    this.boxAnims[box.id] = { shakeT: 1, popT: 1 };
    this.audio.playBoxOpen();
    this.platform.vibrate('medium');
    this._spawnBurst(box.x, box.y - 0.05, '#F5D59B', 14);
    this._showToast(`拆开「${box.label}」· 可拖出或塞入右下随身托盘`, 2.2);
    this._save();
  }

  _createPlacedItem(itemKey, boxId, originRoomId, x, y) {
    const id = `${itemKey}_${this.platform.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
    const def = ITEM_CATALOG[itemKey];
    return {
      id,
      itemKey,
      boxId,
      originRoomId,
      x,
      y,
      scale: 1,
      flip: false,
      rotIdx: 0,
      z: ++this.zCounter,
      lampOn: def && def.glow ? true : undefined,
      fanOn: itemKey === 'mint_fan' ? true : undefined,
      popT: 1,
      shadowT: 0,
      arc: null,
    };
  }

  _maybeShowDiaryNote(itemKey) {
    const notes = this.levelId === 'lv2' ? { ...ITEM_NOTES, ...ITEM_NOTES_L2 } : ITEM_NOTES;
    const noteKey = `${this.levelId}:${itemKey}`;
    const note = notes[itemKey];
    if (note && !this.seenNotes[noteKey]) {
      this.seenNotes[noteKey] = true;
      this._showToast(`📖 ${note}`, 3.2);
      return true;
    }
    return false;
  }

  _pullItemFromBox(box, screenX, screenY) {
    const bs = this._state().boxes[box.id];
    if (bs.remaining.length === 0) return null;
    const itemKey = bs.remaining.shift();
    const nx = clamp((screenX - this.bgRect.x) / this.bgRect.w, 0.06, 0.94);
    const ny = clamp((screenY - this.bgRect.y) / this.bgRect.h, 0.22, 0.94);
    const item = this._createPlacedItem(itemKey, box.id, this.roomId, nx, ny);
    this._state().placed.push(item);
    this.selectedId = item.id;
    this.boxAnims[box.id] = { shakeT: 0.6, popT: 0.8 };
    this.audio.playPopOut();
    this.platform.vibrate('light');
    this._spawnBurst(box.x, box.y - 0.06, '#FFEEC9', 7);
    this._maybeShowDiaryNote(itemKey);
    return item;
  }

  _popItemFromBox(box) {
    const bs = this._state().boxes[box.id];
    if (bs.remaining.length === 0) return;
    this._pushUndo();
    const itemKey = bs.remaining.shift();
    const count = this._state().placed.length;
    const tx = clamp(0.24 + ((count * 0.17) % 0.56) + (Math.random() - 0.5) * 0.04, 0.16, 0.84);
    const ty = clamp(0.75 + (count % 3) * 0.032, 0.72, 0.81);
    const item = this._createPlacedItem(itemKey, box.id, this.roomId, box.x, box.y - 0.03);
    item.arc = { sx: box.x, sy: box.y - 0.03, tx, ty, t: 0 };
    this._state().placed.push(item);
    this.selectedId = item.id;
    this.hasPlacedOnce = true;
    this.boxAnims[box.id] = { shakeT: 0.7, popT: 0.9 };
    this.audio.playPopOut();
    this.platform.vibrate('light');
    this._spawnBurst(box.x, box.y - 0.06, '#FFEEC9', 10);
    if (!this._maybeShowDiaryNote(itemKey)) {
      const def = ITEM_CATALOG[itemKey];
      if (def) this._showToast(`取出：${def.name}`, 1.2);
    }
    this._save();
  }

  _putItemInTray(item) {
    if (this.tray.length >= MAX_TRAY) {
      this._showToast(`随身托盘最多暂存 ${MAX_TRAY} 件哦`, 1.6);
      return;
    }
    this._pushUndo();
    const curState = this._state();
    const idx = curState.placed.findIndex((p) => p.id === item.id);
    if (idx === -1) return;
    curState.placed.splice(idx, 1);
    this.tray.push({
      id: item.id,
      itemKey: item.itemKey,
      boxId: item.boxId,
      originRoomId: item.originRoomId || this.roomId,
      scale: item.scale || 1,
      flip: !!item.flip,
      rotIdx: item.rotIdx || 0,
      lampOn: item.lampOn,
      fanOn: item.fanOn,
    });
    this.trayOpen = true;
    this.selectedId = null;
    this.audio.playPopOut();
    this._showToast(`已放入随身托盘（${this.tray.length}/${MAX_TRAY}），切房间后点击取出`, 1.8);
    this._save();
  }

  _takeFromTray(idx) {
    const entry = this.tray[idx];
    if (!entry) return;
    this._pushUndo();
    this.tray.splice(idx, 1);
    const room = this._room();
    const def = ITEM_CATALOG[entry.itemKey];
    const x = 0.50 + (Math.random() - 0.5) * 0.14;
    const y = def && def.isWall
      ? 0.42
      : (def && def.ruleGroup === 'shoe' ? 0.76 : (room.id === 'kitchen' ? 0.592 : (room.id === 'living' ? 0.650 : 0.600)));
    const placedItem = {
      ...entry,
      x,
      y,
      z: ++this.zCounter,
      popT: 1,
      shadowT: 0.05,
      arc: null,
    };
    this._state().placed.push(placedItem);
    this.selectedId = placedItem.id;
    if (this.tray.length === 0) this.trayOpen = false;
    this.audio.playPlace(def ? def.material : 'wood');
    this._spawnBurst(x, y - 0.02, '#D7E8C9', 8);
    this._save();
    this._checkLevelClear(false);
  }

  _moveItemToRoom(item, targetRoomId) {
    if (targetRoomId === this.roomId) return;
    this._pushUndo();
    const curState = this._state();
    const idx = curState.placed.findIndex((p) => p.id === item.id);
    if (idx === -1) return;
    curState.placed.splice(idx, 1);

    const targetState = this._ensureRoomState(targetRoomId);
    const targetRoom = getRoomById(targetRoomId);
    const def = ITEM_CATALOG[item.itemKey];
    item.x = 0.50 + (Math.random() - 0.5) * 0.14;
    if (def && def.isWall) item.y = 0.42;
    else if (def && def.ruleGroup === 'shoe') item.y = 0.76;
    else item.y = targetRoomId === 'kitchen' ? 0.592 : (targetRoomId === 'living' ? 0.650 : 0.600);
    item.z = ++this.zCounter;
    item.popT = 1;
    item.shadowT = 0.05;
    item.arc = null;
    targetState.placed.push(item);

    this.roomId = targetRoomId;
    this.selectedId = item.id;
    this._updateBgRect();
    this.audio.playPopOut();
    this._spawnBurst(item.x, item.y - 0.03, '#D7E8C9', 10);
    this._showToast(`已搬至${targetRoom.shortName}`, 1.4);
    this._save();
    this._checkLevelClear(false);
  }

  _returnItemToBox(item) {
    this._pushUndo();
    const curState = this._state();
    const idx = curState.placed.findIndex((p) => p.id === item.id);
    if (idx === -1) return;
    curState.placed.splice(idx, 1);

    const homeRoomId = item.originRoomId || this.roomId;
    const homeState = this._ensureRoomState(homeRoomId);
    const bs = homeState.boxes[item.boxId];
    if (bs) {
      bs.opened = true;
      bs.remaining.unshift(item.itemKey);
    }
    this.selectedId = null;
    this.audio.playReturnBox();
    this.boxAnims[item.boxId] = { shakeT: 0.6, popT: 0.7 };
    this._spawnBurst(item.x, item.y - 0.03, '#E8DAC2', 6);
    const homeName = getRoomById(homeRoomId).shortName;
    this._showToast(homeRoomId === this.roomId ? '已放回纸箱' : `已放回${homeName}的纸箱`, 1.4);
    this._save();
  }

  _requestJumpToNextIssue() {
    const ev = this._refreshEval(true);
    if (ev.violations.length === 0 && this.tray.length === 0 && ev.remainingBoxes.length === 0) {
      this._buildPostcard();
      return;
    }
    if (this.jumpCharges > 0) {
      this.jumpCharges -= 1;
      this._save();
      this._performJumpToNextIssue(true);
      return;
    }
    const parts = [];
    if (ev.violations.length > 0) parts.push(`${ev.violations.length} 件待调整位置`);
    if (this.tray.length > 0) parts.push(`随身托盘 ${this.tray.length} 件`);
    if (ev.remainingCount > 0) parts.push(`箱内待拆 ${ev.remainingCount} 件`);
    this.adModal = {
      phase: 'prompt',
      remainSec: AD_CONFIG.previewCountdownSec,
      summary: parts.join(' · ') || '查看下一处位置',
    };
    this.selectedId = null;
  }

  _startRewardedAd() {
    const res = this.ad.show((done) => {
      if (done && done.ok) {
        this._grantAdJumpReward(done.charges || AD_CONFIG.rewardChargesPerAd, false);
      } else {
        this.adModal = null;
        this._showToast((done && done.reason) || '未获得定位次数', 2.0);
      }
    });
    if (res && res.simulated) {
      this.adModal = {
        phase: 'playing',
        remainSec: AD_CONFIG.previewCountdownSec,
        summary: (this.adModal && this.adModal.summary) || '',
      };
    } else {
      this.adModal = null;
    }
  }

  _grantAdJumpReward(charges, simulated) {
    this.adModal = null;
    this.jumpCharges += Math.max(0, charges - 1); // 立即执行本次跳转，剩余 charges-1 次保存
    this.audio.playCombo();
    this._save();
    this._performJumpToNextIssue(true);
    const prefix = simulated ? '【预览模拟完成】' : '感谢观看！';
    this._showToast(`${prefix}已为你跳转（额外剩余 ${this.jumpCharges} 次）`, 2.6);
  }

  _performJumpToNextIssue(showChargeToast = false) {
    const ev = this._refreshEval(true);
    const leftTip = showChargeToast ? `（剩余 ${this.jumpCharges} 次）` : '';
    if (ev.violations.length > 0) {
      const v = ev.violations[0];
      this.roomId = v.roomId;
      this.selectedId = v.itemId;
      this._updateBgRect();
      this._showToast(`⚠ ${v.reason}${leftTip}`, 2.8);
      return;
    }
    if (this.tray.length > 0) {
      this.trayOpen = true;
      this._showToast(`随身托盘还有 ${this.tray.length} 件未放下${leftTip}`, 2.2);
      return;
    }
    if (ev.remainingBoxes.length > 0) {
      const rb = ev.remainingBoxes[0];
      this.roomId = rb.roomId;
      this.selectedId = null;
      this._updateBgRect();
      this.boxAnims[rb.boxId] = { shakeT: 1, popT: 0.8 };
      this._showToast(`已定位到${rb.roomName}「${rb.label}」（剩 ${rb.rem} 件）${leftTip}`, 2.4);
      return;
    }
    this._buildPostcard();
  }

  _checkLevelClear(openModal = false) {
    const ev = this._refreshEval(false);
    if (ev.canPass && this.tray.length === 0 && !this.levelCleared) {
      this.levelCleared = true;
      this.clearedLevels[this.levelId] = true;
      this._saveToAlbum(ev);
      this.audio.playComplete();
      this._spawnBurst(0.32, 0.48, '#FFE49E', 18);
      this._spawnBurst(0.68, 0.48, '#B9C8A6', 18);
      this._spawnBurst(0.50, 0.36, '#E9B49C', 18);
      this._showToast(`全屋过关！已收录进搬家相册 · ${ev.score.total} 分`, 3.4);
      this._save();
      if (openModal) this._buildPostcard();
    } else if (!ev.canPass) {
      this.levelCleared = false;
    }
  }

  // -------------------- 3-Room Collage Score Postcard --------------------
  _buildPostcard() {
    const ev = this._refreshEval(true);
    this.postcardEval = ev;

    const pw = 660;
    const ph = 824;
    const off = this.platform.createOffscreenCanvas(pw, ph);
    if (!off) return;
    const c = off.getContext('2d');

    c.fillStyle = '#FBF5E8';
    c.fillRect(0, 0, pw, ph);
    c.strokeStyle = '#DFCDB2';
    c.lineWidth = 4;
    c.strokeRect(14, 14, pw - 28, ph - 28);

    const meta = this._currentTimeMeta();
    c.fillStyle = '#4B3625';
    c.font = `700 30px ${FONT_FAMILY}`;
    c.textAlign = 'center';
    c.fillText(ev.canPass ? '暖居拆箱 · 全屋过关！' : `暖居拆箱 · ${meta.label}快照`, pw / 2, 62);

    const starStr = ev.canPass
      ? `${'★'.repeat(ev.score.stars)}${'☆'.repeat(3 - ev.score.stars)}   ${ev.score.total} 分 · ${ev.score.title}`
      : `当前进度 ${ev.placedCount}/${ev.totalCount} 件 · 心愿 ${ev.wishesDone}/3 · 羁绊 ${ev.combosDone}/6`;
    c.fillStyle = ev.canPass ? '#C97B3A' : '#8A6F56';
    c.font = `600 19px ${FONT_FAMILY}`;
    c.fillText(starStr, pw / 2, 98);

    const gap = 14;
    const padX = 32;
    const thumbW = Math.floor((pw - padX * 2 - gap * 2) / 3);
    const thumbH = Math.round(thumbW * 1.42);
    const thumbY = 124;

    this._levelRooms().forEach((room, idx) => {
      const tx = padX + idx * (thumbW + gap);
      c.save();
      roundRectPath(c, tx, thumbY, thumbW, thumbH, 12);
      c.clip();

      const camY0 = room.cam ? room.cam.y0 : 0.16;
      const srcW = 720;
      const srcH = 1280;
      const snapScale = thumbW / srcW;
      const ox = tx;
      const oy = thumbY - camY0 * srcH * snapScale;
      const ow = thumbW;
      const oh = srcH * snapScale;

      const bgImg = this.images[room.bg];
      if (bgImg) c.drawImage(bgImg, ox, oy, ow, oh);

      const st = this._ensureRoomState(room.id);
      const items = st.placed.slice().sort((a, b) => a.z - b.z);
      for (const item of items) {
        const def = ITEM_CATALOG[item.itemKey];
        const img = def ? this.images[def.src] : null;
        if (!img) continue;
        const w = ow * def.w * (item.scale || 1);
        const h = w * (img.height / img.width);
        const ix = ox + item.x * ow;
        const iy = oy + item.y * oh;
        this._renderPlacedShadow(c, item, def, img, w, h, { x: ix, y: iy }, false, room);
        c.save();
        c.translate(ix, iy - h / 2);
        if (item.rotIdx) c.rotate(TILT_STEPS[item.rotIdx] || 0);
        if (item.flip) c.scale(-1, 1);
        c.drawImage(img, -w / 2, -h / 2, w, h);
        c.restore();
      }
      // Subtle tint matching current time of day
      c.fillStyle = meta.tint;
      c.fillRect(tx, thumbY, thumbW, thumbH);
      for (const item of items) {
        const def = ITEM_CATALOG[item.itemKey];
        if (!def || !def.glow || item.lampOn === false) continue;
        const w = ow * def.w * (item.scale || 1);
        const img = this.images[def.src];
        const h = img ? w * (img.height / img.width) : w;
        const ix = ox + item.x * ow;
        const iy = oy + item.y * oh;
        const gx = ix + def.glow.ox * w * (item.flip ? -1 : 1);
        const gy = iy + def.glow.oy * h;
        const gr = ow * def.glow.r * (meta.id === 'night' ? 1.4 : 1.0);
        const grad = c.createRadialGradient(gx, gy, gr * 0.08, gx, gy, gr);
        grad.addColorStop(0, `rgba(${def.glow.color}, ${Math.min(0.85, def.glow.alpha * meta.glowBoost)})`);
        grad.addColorStop(1, `rgba(${def.glow.color}, 0)`);
        c.fillStyle = grad;
        c.beginPath();
        c.arc(gx, gy, gr, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();

      c.strokeStyle = '#C9B18F';
      c.lineWidth = 2;
      roundRectPath(c, tx, thumbY, thumbW, thumbH, 12);
      c.stroke();

      c.fillStyle = '#5C4532';
      c.font = `600 16px ${FONT_FAMILY}`;
      c.textAlign = 'center';
      c.fillText(`${room.shortName} · ${st.placed.length}件`, tx + thumbW / 2, thumbY + thumbH + 24);
    });

    // Score Breakdown Bars (4 rows)
    let by = thumbY + thumbH + 56;
    const barLeft = 176;
    const barW = 368;
    const barH = 15;
    ev.score.details.forEach((d) => {
      c.fillStyle = '#5C4532';
      c.font = `600 16px ${FONT_FAMILY}`;
      c.textAlign = 'right';
      c.fillText(d.label, barLeft - 16, by + 12);
      roundRectPath(c, barLeft, by, barW, barH, 7.5);
      c.fillStyle = '#EAE0CE';
      c.fill();
      const ratio = d.max > 0 ? clamp(d.val / d.max, 0, 1) : 0;
      if (ratio > 0.02) {
        roundRectPath(c, barLeft, by, Math.max(12, barW * ratio), barH, 7.5);
        c.fillStyle = d.label === '基础达标' ? '#8CA57D' : (d.label === '区域契合' ? '#DFA06A' : (d.label === '氛围美学' ? '#E28C70' : '#D5A94E'));
        c.fill();
      }
      c.fillStyle = '#6E5540';
      c.font = `600 15px ${FONT_FAMILY}`;
      c.textAlign = 'left';
      c.fillText(`${d.val}/${d.max}`, barLeft + barW + 14, by + 12);
      by += 34;
    });

    // Style Tags
    const tagY = by + 16;
    c.font = `500 18px ${FONT_FAMILY}`;
    const chipWidths = ev.tags.map((t) => c.measureText(t).width + 32);
    const totalChipW = chipWidths.reduce((a, b) => a + b, 0) + (ev.tags.length - 1) * 14;
    let cx = (pw - totalChipW) / 2;
    ev.tags.forEach((t, i) => {
      const cw = chipWidths[i];
      roundRectPath(c, cx, tagY, cw, 38, 19);
      c.fillStyle = '#E8EFE0';
      c.fill();
      c.strokeStyle = '#9FB28E';
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = '#4B6342';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(t, cx + cw / 2, tagY + 19);
      cx += cw + 14;
    });
    c.textBaseline = 'alphabetic';

    c.fillStyle = '#8F735B';
    c.font = `400 15px ${FONT_FAMILY}`;
    c.textAlign = 'center';
    const footText = ev.canPass
      ? `心愿 ${ev.wishesDone}/3 · 羁绊 ${ev.combosDone}/6 · 叠放 ${ev.stackedCount} · 收纳 ${ev.storedInDrawerCount}`
      : `提示：还剩 ${ev.remainingCount} 件待取出，${ev.violations.length} 件需调整位置`;
    c.fillText(footText, pw / 2, ph - 74);

    const d = new Date();
    const dateStr = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    const lv = this._level();
    c.fillStyle = '#B09981';
    c.font = `400 14px ${FONT_FAMILY}`;
    c.fillText(`《暖居拆箱》 · ${lv.year} ${lv.title} · ${meta.label} · ${dateStr}`, pw / 2, ph - 40);

    this.postcardCanvas = off;
    this.mode = 'postcard';
    this.selectedId = null;
  }

  // -------------------- Render --------------------
  _render() {
    const ctx = this.ctx;
    const W = this.platform.width;
    const H = this.platform.height;
    const dpr = this.platform.dpr;
    this.activeButtons = [];

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#EFE4D0';
    ctx.fillRect(0, 0, W, H);

    if (!this.ready) {
      this._renderLoading(ctx, W, H);
      ctx.restore();
      return;
    }

    const room = this._room();
    const { x: bx, y: by, w: bw, h: bh } = this.bgRect;

    const bgImg = this.images[room.bg];
    if (bgImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(84, 58, 36, 0.16)';
      ctx.shadowBlur = 24;
      ctx.drawImage(bgImg, bx, by, bw, bh);
      ctx.restore();
    }

    this._renderSunMotes(ctx);

    if (this.drag && this.drag.kind === 'item' && this.hoveredLedge) {
      const ld = this.hoveredLedge;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 245, 214, 0.92)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(bx + ld.x0 * bw, by + ld.y * bh);
      ctx.lineTo(bx + ld.x1 * bw, by + ld.y * bh);
      ctx.stroke();
      ctx.restore();
    }

    const st = this._state();
    const items = st.placed.slice().sort((a, b) => a.z - b.z);
    for (const item of items) {
      this._renderPlacedItem(ctx, item, room);
    }

    if (!this.visiting) {
      // 融入背景的真实纹理开合门/抽屉（直接裁切背景木纹+柔和内阴影，不贴假色块！）
      for (const dr of (room.drawers || [])) {
        const storedList = (st.drawers && st.drawers[dr.id]) ? st.drawers[dr.id] : [];
        const openAmt = this.drawerAnims[dr.id] || 0;
        if (openAmt > 0.01) {
          this._renderCabinetDoor(ctx, room, bgImg, dr, storedList, openAmt);
        } else {
          // 关门状态：仅在拉手位置画一个极淡呼吸微点，绝不遮挡原画！
          const dx = bx + ((dr.x0 + dr.x1) / 2) * bw;
          const dy = by + ((dr.y0 + dr.y1) / 2) * bh;
          const pulse = 0.45 + 0.35 * Math.sin(this.time * 2.2);
          ctx.save();
          ctx.fillStyle = `rgba(255, 248, 228, ${pulse})`;
          ctx.strokeStyle = `rgba(110, 82, 54, ${pulse * 0.8})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(dx, dy, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      for (const box of room.boxes) {
        const bs = st.boxes[box.id];
        if (!this.showEmptyBoxes && bs.remaining.length === 0) continue;
        this._renderBox(ctx, box, bs);
      }
    }

    // 昼夜光线氛围层（夜晚使用离屏光照遮罩，在点亮的灯具/蜡烛周围真实打亮！）
    this._renderTimeAtmosphere(ctx, items, room, W, H);

    // 互动特效（小爱心、音符、水彩热气、微风弧线、拍立得照片）
    this._renderFx(ctx);

    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.6 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 250, 236, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (this.mode === 'playing') {
      this._renderTopHUD(ctx, W);
      this._renderRoomNavArrows(ctx, W, H);
      if (!this.visiting) {
        this._renderCarryTray(ctx, W, H);
      }
      if (this.selectedId && !this.visiting && !this.adModal && (!this.drag || !this.drag.moved)) {
        const sel = st.placed.find((i) => i.id === this.selectedId);
        if (sel && !sel.arc) this._renderItemToolbar(ctx, sel, room, W, H);
      }
      if (this.hintAlpha > 0.02 && !this.visiting && !this.adModal) this._renderFirstHint(ctx, W);
    } else if (this.mode === 'splash') {
      this._renderSplash(ctx, W, H);
    } else if (this.mode === 'postcard') {
      this._renderPostcardModal(ctx, W, H);
    } else if (this.mode === 'wishes') {
      this._renderWishesModal(ctx, W, H);
    } else if (this.mode === 'album') {
      this._renderAlbumModal(ctx, W, H);
    } else if (this.mode === 'menu') {
      this._renderMenuModal(ctx, W, H);
    }

    if (this.adModal) this._renderAdModal(ctx, W, H);
    if (this.toast) this._renderToast(ctx, W);
    ctx.restore();
  }

  _renderTimeAtmosphere(ctx, items, room, W, H) {
    const meta = this._currentTimeMeta();
    const { x: bx, y: by, w: bw, h: bh } = this.bgRect;

    if (meta.id === 'morning') {
      ctx.fillStyle = meta.tint;
      ctx.fillRect(bx, by, bw, bh);
    } else if (meta.id === 'sunset') {
      const grad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      grad.addColorStop(0, 'rgba(246, 168, 102, 0.28)');
      grad.addColorStop(1, 'rgba(196, 102, 76, 0.22)');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);
    } else if (meta.id === 'night') {
      // 真实离屏暗色遮罩，点亮的灯具/蜡烛与微弱月光窗会真正照亮周围！
      if (this.lightCanvas) {
        const lc = this.lightCanvas;
        const lw = lc.width;
        const lh = lc.height;
        const lctx = lc.getContext('2d');
        lctx.globalCompositeOperation = 'source-over';
        lctx.clearRect(0, 0, lw, lh);
        lctx.fillStyle = 'rgba(22, 30, 56, 0.56)';
        lctx.fillRect(0, 0, lw, lh);

        lctx.globalCompositeOperation = 'destination-out';
        // 窗户微弱月光透入
        const sun = room.sunOrigin || { x: 0.3, y: 0.4 };
        const mx = sun.x * lw;
        const my = sun.y * lh;
        const mr = lw * 0.42;
        const mg = lctx.createRadialGradient(mx, my, mr * 0.1, mx, my, mr);
        mg.addColorStop(0, 'rgba(255,255,255,0.42)');
        mg.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = mg;
        lctx.beginPath();
        lctx.arc(mx, my, mr, 0, Math.PI * 2);
        lctx.fill();

        // 每盏开着的台灯/蘑菇灯/香薰蜡烛真实挖出温暖光圈！
        for (const item of items) {
          const def = ITEM_CATALOG[item.itemKey];
          if (!def || !def.glow || item.lampOn === false) continue;
          const img = this.images[def.src];
          const wFrac = def.w * (item.scale || 1);
          const hFrac = img && img.width > 0 ? wFrac * (img.height / img.width) * (bw / bh) : wFrac * 0.6;
          const gx = (item.x + def.glow.ox * wFrac * (item.flip ? -1 : 1)) * lw;
          const gy = (item.y + def.glow.oy * hFrac) * lh;
          const gr = def.glow.r * 2.1 * lw;
          const g = lctx.createRadialGradient(gx, gy, gr * 0.08, gx, gy, gr);
          g.addColorStop(0, 'rgba(255,255,255,0.98)');
          g.addColorStop(0.55, 'rgba(255,255,255,0.52)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          lctx.fillStyle = g;
          lctx.beginPath();
          lctx.arc(gx, gy, gr, 0, Math.PI * 2);
          lctx.fill();
        }
        lctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(lc, bx, by, bw, bh);
      } else {
        ctx.fillStyle = meta.tint;
        ctx.fillRect(bx, by, bw, bh);
      }
    }

    // 暖金光晕叠加在最上方，夜晚/傍晚更加温柔动人
    for (const item of items) {
      const def = ITEM_CATALOG[item.itemKey];
      if (!def || !def.glow || item.lampOn === false) continue;
      const { w, h } = this._getItemPixelSize(item);
      const pos = this._getItemScreenPos(item);
      const pulse = Math.sin(this.time * (item.itemKey === 'scented_candle' ? 7.2 : 2.1) + pos.x) * 0.04;
      const alpha = clamp((def.glow.alpha + pulse) * meta.glowBoost, 0.14, 0.72);
      const gx = pos.x + def.glow.ox * w * (item.flip ? -1 : 1);
      const gy = pos.y + def.glow.oy * h;
      const gr = bw * def.glow.r * (meta.id === 'night' ? 1.45 : (meta.id === 'sunset' ? 1.2 : 1.0));
      const grad = ctx.createRadialGradient(gx, gy, gr * 0.06, gx, gy, gr);
      grad.addColorStop(0, `rgba(${def.glow.color}, ${alpha})`);
      grad.addColorStop(0.55, `rgba(${def.glow.color}, ${alpha * 0.34})`);
      grad.addColorStop(1, `rgba(${def.glow.color}, 0)`);
      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _renderFx(ctx) {
    for (const f of this.fx) {
      const p = f.life / f.maxLife;
      const alpha = Math.max(0, 1 - p * p);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (f.kind === 'heart') {
        ctx.fillStyle = '#E87A82';
        ctx.font = `700 ${14 + p * 6}px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.fillText('♥', f.x, f.y);
      } else if (f.kind === 'note') {
        ctx.fillStyle = '#6E5741';
        ctx.font = `700 16px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.fillText(f.text || '♪', f.x, f.y);
      } else if (f.kind === 'steam') {
        ctx.strokeStyle = 'rgba(255, 252, 245, 0.72)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(f.x, f.y + 6);
        ctx.quadraticCurveTo(f.x + 5, f.y, f.x - 2, f.y - 8);
        ctx.stroke();
      } else if (f.kind === 'wind') {
        ctx.strokeStyle = 'rgba(232, 246, 244, 0.85)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(f.x - 10, f.y);
        ctx.quadraticCurveTo(f.x, f.y - 3, f.x + 10, f.y);
        ctx.stroke();
      } else if (f.kind === 'polaroid') {
        ctx.translate(f.x, f.y);
        ctx.rotate(Math.sin(p * 4) * 0.18);
        ctx.fillStyle = '#FFFDF8';
        ctx.strokeStyle = '#C9B18F';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-16, -20, 32, 40);
        ctx.strokeRect(-16, -20, 32, 40);
        ctx.fillStyle = '#DFC4A2';
        ctx.fillRect(-12, -16, 24, 22);
      }
      ctx.restore();
    }
  }

  _renderLoading(ctx, W, H) {
    ctx.fillStyle = '#5C4532';
    ctx.font = `600 26px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('暖居拆箱', W / 2, H / 2 - 24);
    ctx.fillStyle = '#8F735B';
    ctx.font = `400 14px ${FONT_FAMILY}`;
    ctx.fillText('正在搬入新家（3 房 36 件手绘小物）...', W / 2, H / 2 + 8);
    const barW = Math.min(220, W * 0.6);
    const prog = this.totalAssets > 0 ? this.loadedCount / this.totalAssets : 0;
    roundRectPath(ctx, (W - barW) / 2, H / 2 + 28, barW, 8, 4);
    ctx.fillStyle = '#DFD0B7';
    ctx.fill();
    roundRectPath(ctx, (W - barW) / 2, H / 2 + 28, Math.max(8, barW * prog), 8, 4);
    ctx.fillStyle = '#8CA47D';
    ctx.fill();
  }

  _renderSunMotes(ctx) {
    const meta = this._currentTimeMeta();
    if (meta.id === 'night') return;
    const { x: bx, y: by, w: bw, h: bh } = this.bgRect;
    ctx.save();
    for (const m of this.motes) {
      const pulse = 0.65 + 0.35 * Math.sin(this.time * 1.4 + m.phase);
      ctx.fillStyle = `rgba(255, 246, 210, ${m.a * pulse * meta.sunAlpha})`;
      ctx.beginPath();
      ctx.arc(bx + m.x * bw, by + m.y * bh, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderPlacedItem(ctx, item, room) {
    const def = ITEM_CATALOG[item.itemKey];
    if (!def) return;
    const img = this.images[def.src];
    if (!img) return;

    const isDragging = this.drag && this.drag.kind === 'item' && this.drag.item.id === item.id;
    const isSelected = this.selectedId === item.id && this.mode === 'playing' && !this.visiting;
    const { w, h } = this._getItemPixelSize(item);
    const pos = this._getItemScreenPos(item);
    const rule = checkItemRule(room, item, null, this.assistFreeMode);

    let popScale = 1;
    if (item.popT && item.popT > 0) popScale = 1 + Math.sin(item.popT * Math.PI) * 0.16;
    const ia = this.itemAnims[item.id];
    if (ia && ia.bounceT > 0) popScale *= 1 + Math.sin(ia.bounceT * Math.PI) * 0.12;
    const liftScale = isDragging ? 1.07 : 1;
    const liftY = isDragging ? -10 : 0;
    const dw = w * popScale * liftScale;
    const dh = h * popScale * liftScale;

    this._renderPlacedShadow(ctx, item, def, img, dw, dh, pos, isDragging, room);

    ctx.save();
    ctx.translate(pos.x, pos.y - dh / 2 + liftY);
    if (item.rotIdx) ctx.rotate(TILT_STEPS[item.rotIdx] || 0);
    if (item.flip) ctx.scale(-1, 1);

    // 叠放目标发光提示圈（拖拽小物品靠近书摞/盖毯/抱枕顶部时出现）
    if (this.stackTargetId === item.id && this.mode === 'playing') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 160, 0.96)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y - dh * 0.56, dw * 0.42, Math.max(8, dh * 0.14), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (!rule.ok && this.mode === 'playing' && !this.visiting) {
      ctx.save();
      const pulse = 0.72 + 0.28 * Math.sin(this.time * 5);
      ctx.strokeStyle = `rgba(217, 102, 74, ${pulse})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      roundRectPath(ctx, -dw / 2 - 5, -dh / 2 - 5, dw + 10, dh + 10, 10);
      ctx.stroke();
      ctx.restore();
    } else if (isSelected && !isDragging) {
      ctx.save();
      ctx.strokeStyle = 'rgba(130, 162, 112, 0.92)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      roundRectPath(ctx, -dw / 2 - 5, -dh / 2 - 5, dw + 10, dh + 10, 10);
      ctx.stroke();
      ctx.restore();
    }

    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();

    if (!rule.ok && !isDragging && this.mode === 'playing' && !this.visiting) {
      const bx = pos.x + dw / 2 - 2;
      const by = pos.y - dh + 4;
      ctx.save();
      ctx.fillStyle = '#D9664A';
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFF8EE';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFDF8';
      ctx.font = `700 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', bx, by + 0.5);
      ctx.restore();
    }
  }

  _renderBox(ctx, box, bs) {
    const rect = this._getBoxScreenRect(box);
    const anim = this.boxAnims[box.id] || { shakeT: 0, popT: 0 };
    const shake = anim.shakeT > 0 ? Math.sin(anim.shakeT * Math.PI * 4) * 0.045 * anim.shakeT : 0;
    const scale = 1 + (anim.popT > 0 ? Math.sin(anim.popT * Math.PI) * 0.08 : 0);

    ctx.save();
    ctx.translate(rect.cx, rect.cy);

    ctx.fillStyle = 'rgba(72, 48, 28, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, rect.h * 0.40, rect.w * 0.46, Math.max(6, rect.h * 0.12), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(shake);
    ctx.scale(scale, scale);

    if (rect.img) ctx.drawImage(rect.img, -rect.w / 2, -rect.h / 2, rect.w, rect.h);

    const rem = bs.remaining.length;
    const tagY = rect.h * 0.46;
    const labelText = rem > 0 ? `${box.label} · ${rem}` : `${box.label} ✓`;
    ctx.font = `600 11.5px ${FONT_FAMILY}`;
    const tw = ctx.measureText(labelText).width + 14;
    roundRectPath(ctx, -tw / 2, tagY - 10, tw, 20, 10);
    ctx.fillStyle = rem > 0 ? 'rgba(252, 246, 232, 0.94)' : 'rgba(225, 237, 216, 0.95)';
    ctx.fill();
    ctx.strokeStyle = rem > 0 ? '#C8B08E' : '#8FA97E';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = rem > 0 ? '#5C4532' : '#43603B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, 0, tagY);

    if (!bs.opened && this.mode === 'playing') {
      const bob = Math.sin(this.time * 3 + box.x * 8) * 3;
      roundRectPath(ctx, -26, -rect.h * 0.54 + bob - 10, 52, 20, 10);
      ctx.fillStyle = 'rgba(232, 134, 96, 0.94)';
      ctx.fill();
      ctx.fillStyle = '#FFFDF8';
      ctx.font = `600 10.5px ${FONT_FAMILY}`;
      ctx.fillText('点我拆箱', 0, -rect.h * 0.54 + bob);
    }

    ctx.restore();
  }

  _drawPillButton(ctx, x, y, w, h, label, opts = {}) {
    const {
      bg = 'rgba(251, 244, 230, 0.94)',
      border = '#CDB89A',
      color = '#56402E',
      fontSize = 12,
      bold = true,
      radius = null,
      onClick,
    } = opts;
    roundRectPath(ctx, x, y, w, h, radius !== null ? radius : h / 2);
    ctx.save();
    ctx.shadowColor = 'rgba(72, 50, 30, 0.12)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.3;
      roundRectPath(ctx, x, y, w, h, radius !== null ? radius : h / 2);
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.font = `${bold ? 600 : 500} ${fontSize}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
    if (onClick) this.activeButtons.push({ x, y, w, h, onClick });
  }

  _getVisibleBounds() {
    const W = this.platform.width;
    const H = this.platform.height;
    const left = Math.max(0, this.bgRect.x);
    const right = Math.min(W, this.bgRect.x + this.bgRect.w);
    const top = Math.max(0, this.bgRect.y);
    const bottom = Math.min(H, this.bgRect.y + this.bgRect.h);
    return { left, right, top, bottom, w: Math.max(120, right - left), h: Math.max(120, bottom - top) };
  }

  _renderTopHUD(ctx, W) {
    // 严格根据「房间实际显示范围」定位顶部按钮，宽屏/全景/竖屏都紧贴房间边缘不跑偏！
    const mr = this.platform.menuRect;
    const vb = this._getVisibleBounds();
    const isNearFullTop = vb.top < mr.top + 12;
    const topY = isNearFullTop ? mr.top : vb.top + 12;
    const h = Math.max(30, mr.height || 32);
    const ev = this.evalCache || this._refreshEval(true);
    const room = this._room();
    const meta = this._currentTimeMeta();
    const leftX = vb.left + 12;
    const rightEdge = this.platform.isWx && vb.right > mr.left - 8 ? mr.left - 8 : vb.right - 12;

    if (this.visiting) {
      this._drawPillButton(ctx, leftX, topY, 138, h, '参观中 · 返回我的家', {
        bg: 'rgba(223, 139, 104, 0.94)', border: '#C5704F', color: '#FFFDF8', fontSize: 11.5,
        onClick: () => this._exitVisitMode(),
      });
      this._drawPillButton(ctx, rightEdge - 52, topY, 52, h, `${meta.icon}·${meta.label}`, {
        fontSize: 11, onClick: () => this._cycleTimeMode(''),
      });
      return;
    }

    // 1. 左上：当前房间与总进度（紧贴房间左上角）
    const infoLbl = `${room.shortName} · ${ev.placedCount}/${ev.totalCount}`;
    ctx.font = `600 12px ${FONT_FAMILY}`;
    const infoW = ctx.measureText(infoLbl).width + 22;
    this._drawPillButton(ctx, leftX, topY, infoW, h, infoLbl, {
      bg: 'rgba(253, 248, 236, 0.86)', border: 'rgba(201, 177, 143, 0.9)', color: '#4E3928', fontSize: 12,
      onClick: () => { this.mode = 'menu'; this.selectedId = null; },
    });

    // 2. 紧跟状态提示：仅在有违规 / 可过关时显示 1 个紧凑操作胶囊
    const statusX = leftX + infoW + 7;
    if (ev.canPass && this.tray.length === 0 && statusX + 76 < rightEdge - 58) {
      this._drawPillButton(ctx, statusX, topY, 76, h, `过关 ${ev.score.total}`, {
        bg: '#6F9960', border: '#567C49', color: '#FFFDF8', fontSize: 11.5,
        onClick: () => this._buildPostcard(),
      });
    } else if (ev.violations.length > 0 && statusX + 68 < rightEdge - 58) {
      const vLbl = this.jumpCharges > 0 ? `⚠ ${ev.violations.length}` : `⚠ ${ev.violations.length} 定位`;
      ctx.font = `600 11.5px ${FONT_FAMILY}`;
      const vw = ctx.measureText(vLbl).width + 18;
      this._drawPillButton(ctx, statusX, topY, vw, h, vLbl, {
        bg: '#FADCD2', border: '#D9664A', color: '#A94128', fontSize: 11.5,
        onClick: () => this._requestJumpToNextIssue(),
      });
    }

    // 3. 右上：单一「菜单」胶囊（紧贴房间右上角，微信端自动避让胶囊按钮）
    const menuW = 54;
    this._drawPillButton(ctx, rightEdge - menuW, topY, menuW, h, '菜单', {
      bg: 'rgba(253, 248, 236, 0.86)', border: 'rgba(201, 177, 143, 0.9)', color: '#4E3928', fontSize: 12,
      onClick: () => { this.mode = 'menu'; this.selectedId = null; },
    });
  }

  _renderMenuModal(ctx, W, H) {
    // 统一收纳所有次要操作与设置，让主界面极简通透
    this.activeButtons.push({ x: 0, y: 0, w: W, h: H, onClick: () => { this.mode = 'playing'; } });
    ctx.fillStyle = 'rgba(48, 34, 22, 0.48)';
    ctx.fillRect(0, 0, W, H);

    const ev = this.evalCache || this._refreshEval(true);
    const meta = this._currentTimeMeta();
    const nextLv = LEVELS.find((l) => l.id !== this.levelId) || LEVELS[0];
    const hasEmpty = Object.values(this._state().boxes).some((b) => b.remaining.length === 0);

    const cw = Math.min(320, W - 36);
    const ch = 368;
    const cx = (W - cw) / 2;
    const cy = Math.max(48, (H - ch) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(24, 14, 6, 0.30)';
    ctx.shadowBlur = 24;
    roundRectPath(ctx, cx, cy, cw, ch, 22);
    ctx.fillStyle = '#FCF6E9';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, cx, cy, cw, ch, 22);
    ctx.strokeStyle = '#C9B18F';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Swallow clicks inside panel
    this.activeButtons.push({ x: cx, y: cy, w: cw, h: ch, onClick: () => {} });

    ctx.fillStyle = '#4B3625';
    ctx.font = `700 19px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('暖居小工具', W / 2, cy + 36);
    ctx.fillStyle = '#8F735B';
    ctx.font = `400 11.5px ${FONT_FAMILY}`;
    ctx.fillText(`${this._level().year} ${this._level().title} · 已摆 ${ev.placedCount}/${ev.totalCount}`, W / 2, cy + 58);

    const items = [
      { label: `光线：${meta.label}`, sub: this.timeMode === 'auto' ? '实时' : '手动', fn: () => this._cycleTimeMode('') },
      { label: `心愿 ${ev.wishesDone}/3`, sub: `羁绊 ${ev.combosDone}/6`, fn: () => { this.mode = 'wishes'; } },
      { label: this.jumpCharges > 0 ? `定位（余 ${this.jumpCharges}）` : '一键定位', sub: this.jumpCharges > 0 ? '可用' : '看广告', accent: true, fn: () => { this.mode = 'playing'; this._requestJumpToNextIssue(); } },
      { label: '拍照明信片', sub: '保存分享', fn: () => this._buildPostcard() },
      { label: `搬家相册 (${this.album.length})`, sub: '贴纸纪念', fn: () => { this.mode = 'album'; } },
      { label: `去 ${nextLv.year} 关`, sub: nextLv.title.slice(0, 4), fn: () => { this._switchLevel(nextLv.id); this.mode = 'playing'; } },
      { label: '撤销上一步', sub: `${this.undoStack.length}步`, fn: () => { this.mode = 'playing'; this._undo(); } },
      { label: this.assistFreeMode ? '自由模式：开' : '规则模式：开', sub: '可切换', fn: () => { this.assistFreeMode = !this.assistFreeMode; this._save(); } },
      { label: this.audio.muted ? '声音：关' : '声音：开', sub: '音效/乐', fn: () => this.audio.setMuted(!this.audio.muted) },
      { label: this.zoomWide ? '切回近景' : '看全景墙', sub: '视角', fn: () => { this.zoomWide = !this.zoomWide; this._updateBgRect(); this.mode = 'playing'; } },
      { label: hasEmpty ? (this.showEmptyBoxes ? '收起空箱' : '显示空箱') : '分享参观', sub: hasEmpty ? '整洁' : '好友链', fn: () => {
        if (hasEmpty) { this.showEmptyBoxes = !this.showEmptyBoxes; this._save(); this.mode = 'playing'; }
        else { const code = this._encodeShareCode(); this.platform.copyShareLink(code, (ok, msg) => this._showToast(msg, 2.2)); this.mode = 'playing'; }
      } },
      { label: '重摆本关', sub: '收进箱', fn: () => { this._resetAllRooms(); this.mode = 'playing'; } },
    ];

    const colW = (cw - 44) / 2;
    const rowH = 36;
    const startY = cy + 74;
    items.forEach((it, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = cx + 18 + col * (colW + 8);
      const by = startY + row * (rowH + 7);
      this._drawPillButton(ctx, bx, by, colW, rowH, `${it.label}`, {
        bg: it.accent ? '#FADCD2' : '#F3EBDC',
        border: it.accent ? '#D99E89' : '#D5C3A8',
        color: it.accent ? '#9F462C' : '#58412E',
        fontSize: 12,
        radius: 11,
        onClick: it.fn,
      });
    });

    this._drawPillButton(ctx, cx + (cw - 128) / 2, cy + ch - 42, 128, 32, '关闭菜单', {
      bg: '#DF8B68', border: '#C5704F', color: '#FFFDF8', fontSize: 12.5,
      onClick: () => { this.mode = 'playing'; },
    });
  }

  _renderCabinetDoor(ctx, room, bgImg, dr, storedList, openAmt) {
    // 100% 像素对齐精绘手绘贴图（open_bedroom/open_living/open_kitchen/open_entryway.png）！
    const { x: bx, y: by, w: bw, h: bh } = this.bgRect;
    const t = 1 - Math.pow(1 - clamp(openAmt, 0, 1), 3);
    const openImg = dr.openImg ? this.images[dr.openImg] : null;
    if (!openImg) return;

    const px = bx + dr.x0 * bw;
    const py = by + dr.y0 * bh;
    const pw = (dr.x1 - dr.x0) * bw;
    const ph = (dr.y1 - dr.y0) * bh;

    ctx.save();
    ctx.globalAlpha = t;
    ctx.drawImage(openImg, px, py, pw, ph);

    // 将收纳在柜内的物品自然画在真实的木隔板/腔体上（无假格子面板！）
    if (storedList.length > 0 && t > 0.3 && dr.ix0 !== undefined) {
      const ix = bx + dr.ix0 * bw;
      const iy = by + dr.iy0 * bh;
      const iwBox = (dr.ix1 - dr.ix0) * bw;
      const ihBox = (dr.iy1 - dr.iy0) * bh;
      const shelfY = by + (dr.shelfY || (dr.iy1 - 0.002)) * bh;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ix, iy, iwBox, Math.max(8, ihBox));
      ctx.clip();
      ctx.globalAlpha = Math.min(1, (t - 0.25) / 0.55);
      const maxItemW = Math.min(iwBox / Math.max(1, storedList.length), Math.max(14, ihBox * 1.1));
      storedList.forEach((entry, idx) => {
        const def = ITEM_CATALOG[entry.itemKey];
        const img = def ? this.images[def.src] : null;
        if (!img) return;
        const sc = Math.min(maxItemW / img.width, Math.max(10, ihBox * 0.92) / img.height);
        const w = img.width * sc;
        const h = img.height * sc;
        const cx = ix + (idx + 0.5) * (iwBox / storedList.length);
        ctx.drawImage(img, cx - w / 2, shelfY - h + 1, w, h);
      });
      ctx.restore();
    }

    ctx.restore();
  }

  _renderRoomNavArrows(ctx, W, H) {
    const rooms = this._levelRooms();
    if (rooms.length <= 1) return;
    const vb = this._getVisibleBounds();
    const curIdx = Math.max(0, rooms.findIndex((r) => r.id === this.roomId));
    const prevRoom = rooms[(curIdx - 1 + rooms.length) % rooms.length];
    const nextRoom = rooms[(curIdx + 1) % rooms.length];
    const ev = this.evalCache || this._refreshEval(true);
    const midY = clamp(vb.top + vb.h * 0.48, vb.top + 96, vb.bottom - 140);

    const drawSideBtn = (x, targetRoom, isLeft) => {
      const st = this._ensureRoomState(targetRoom.id);
      const rem = Object.values(st.boxes).reduce((s, b) => s + b.remaining.length, 0);
      const hasViol = !this.visiting && ev.violations.some((v) => v.roomId === targetRoom.id);
      const w = 40;
      const h = 62;
      const rx = isLeft ? x : x - w;
      const ry = midY - h / 2;

      ctx.save();
      ctx.shadowColor = 'rgba(65, 44, 24, 0.16)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
      roundRectPath(ctx, rx, ry, w, h, 18);
      ctx.fillStyle = 'rgba(253, 248, 236, 0.80)';
      ctx.fill();
      ctx.restore();

      roundRectPath(ctx, rx, ry, w, h, 18);
      ctx.strokeStyle = hasViol ? '#D9664A' : 'rgba(201, 177, 143, 0.9)';
      ctx.lineWidth = hasViol ? 1.6 : 1.2;
      ctx.stroke();

      ctx.fillStyle = '#58412E';
      ctx.font = `700 24px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isLeft ? '‹' : '›', rx + w / 2, ry + 22);

      ctx.font = `600 10.5px ${FONT_FAMILY}`;
      ctx.fillStyle = hasViol ? '#B4452C' : '#6A523D';
      ctx.fillText(targetRoom.shortName, rx + w / 2, ry + 45);

      if (!this.visiting && (hasViol || rem > 0)) {
        const dotX = isLeft ? rx + w - 5 : rx + 5;
        const dotY = ry + 7;
        ctx.fillStyle = hasViol ? '#D9664A' : '#DF9A57';
        ctx.beginPath();
        ctx.arc(dotX, dotY, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFDF8';
        ctx.font = `700 9px ${FONT_FAMILY}`;
        ctx.fillText(hasViol ? '!' : `${rem}`, dotX, dotY + 0.5);
      }

      ctx.textBaseline = 'alphabetic';
      this.activeButtons.push({
        x: rx, y: ry, w, h,
        onClick: () => {
          this.roomId = targetRoom.id;
          this.selectedId = null;
          this.openDrawerId = null;
          this._updateBgRect();
          this.audio.playClick();
          if (!this.visiting) this._save();
        },
      });
    };

    drawSideBtn(vb.left + 8, prevRoom, true);
    drawSideBtn(vb.right - 8, nextRoom, false);
  }

  _renderOpenDrawer(ctx, room, W, H) {
    const dr = (room.drawers || []).find((d) => d.id === this.openDrawerId);
    if (!dr) return;
    const list = (this._state().drawers && this._state().drawers[dr.id]) || [];
    const maxN = dr.max || 3;
    const slot = 48;
    const gap = 8;
    const pad = 12;
    const panelW = Math.max(210, maxN * slot + (maxN - 1) * gap + pad * 2);
    const panelH = slot + pad * 2 + 26;
    const px = clamp(W / 2 - panelW / 2, 12, W - panelW - 12);
    const py = H - this.platform.safeBottom - panelH - 58;

    ctx.save();
    ctx.shadowColor = 'rgba(48, 30, 14, 0.28)';
    ctx.shadowBlur = 16;
    roundRectPath(ctx, px, py, panelW, panelH, 14);
    ctx.fillStyle = '#E8D2B4';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, px, py, panelW, panelH, 14);
    ctx.strokeStyle = '#9C7853';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#533B25';
    ctx.font = `600 11.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${dr.label}（${list.length}/${maxN}）`, px + 12, py + 19);

    this._drawPillButton(ctx, px + panelW - 56, py + 6, 46, 20, '关门', {
      bg: '#6F9960', border: '#4F7442', color: '#FFFDF8', fontSize: 10,
      onClick: () => {
        this.openDrawerId = null;
        this.audio.playDrawer(false);
      },
    });

    const rowW = maxN * slot + (maxN - 1) * gap;
    const startX = px + (panelW - rowW) / 2;
    for (let i = 0; i < maxN; i++) {
      const sx = startX + i * (slot + gap);
      const sy = py + 32;
      roundRectPath(ctx, sx, sy, slot, slot, 8);
      ctx.fillStyle = '#CBB08D';
      ctx.fill();
      const entry = list[i];
      if (entry) {
        const def = ITEM_CATALOG[entry.itemKey];
        const img = def ? this.images[def.src] : null;
        if (img) {
          const s = Math.min((slot - 8) / img.width, (slot - 8) / img.height);
          const iw = img.width * s;
          const ih = img.height * s;
          ctx.drawImage(img, sx + (slot - iw) / 2, sy + (slot - ih) / 2, iw, ih);
        }
        this.activeButtons.push({ x: sx, y: sy, w: slot, h: slot, onClick: () => this._takeFromDrawer(dr, i) });
      }
    }
  }

  _renderCarryTray(ctx, W, H) {
    const vb = this._getVisibleBounds();
    const rightX = vb.right - 12;
    const btnY = Math.min(H - this.platform.safeBottom - 40, vb.bottom - 40);
    // 随身托盘平时缩为极小低调按钮，有物品时才展开高亮
    if (!this.trayOpen && this.tray.length === 0) {
      this._drawPillButton(ctx, rightX - 50, btnY, 50, 28, '托盘', {
        bg: 'rgba(253, 248, 236, 0.78)', border: 'rgba(201, 177, 143, 0.8)', color: '#6E5540', fontSize: 11,
        onClick: () => { this._showToast('选中物品点「入托」，切房后点开就能取出', 1.8); },
      });
      return;
    }
    const lbl = `托盘 ${this.tray.length}`;
    ctx.font = `600 11.5px ${FONT_FAMILY}`;
    const bw = ctx.measureText(lbl).width + 20;
    this._drawPillButton(ctx, rightX - bw, btnY, bw, 28, lbl, {
      bg: '#E4EDE0', border: '#7D9A6B', color: '#3C5932', fontSize: 11,
      onClick: () => { this.trayOpen = !this.trayOpen; },
    });

    if (!this.trayOpen || this.tray.length === 0) return;

    const slot = 48;
    const gap = 8;
    const pad = 10;
    const panelW = this.tray.length * slot + (this.tray.length - 1) * gap + pad * 2;
    const panelH = slot + pad * 2;
    const px = clamp(rightX - panelW, 10, W - panelW - 10);
    const py = btnY - panelH - 8;

    ctx.save();
    ctx.shadowColor = 'rgba(65, 44, 24, 0.22)';
    ctx.shadowBlur = 14;
    roundRectPath(ctx, px, py, panelW, panelH, 16);
    ctx.fillStyle = 'rgba(253, 248, 236, 0.96)';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, px, py, panelW, panelH, 16);
    ctx.strokeStyle = '#9FB38D';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    this.tray.forEach((entry, idx) => {
      const sx = px + pad + idx * (slot + gap);
      const sy = py + pad;
      roundRectPath(ctx, sx, sy, slot, slot, 10);
      ctx.fillStyle = '#F3EBDC';
      ctx.fill();
      ctx.strokeStyle = '#D5C3A8';
      ctx.lineWidth = 1;
      ctx.stroke();
      const def = ITEM_CATALOG[entry.itemKey];
      const img = def ? this.images[def.src] : null;
      if (img) {
        const s = Math.min((slot - 10) / img.width, (slot - 10) / img.height);
        const iw = img.width * s;
        const ih = img.height * s;
        ctx.drawImage(img, sx + (slot - iw) / 2, sy + (slot - ih) / 2, iw, ih);
      }
      this.activeButtons.push({ x: sx, y: sy, w: slot, h: slot, onClick: () => this._takeFromTray(idx) });
    });
  }

  _renderItemToolbar(ctx, item, room, W, H) {
    const def = ITEM_CATALOG[item.itemKey];
    const rule = checkItemRule(room, item, null, this.assistFreeMode);

    const row1 = [
      { label: '翻转', fn: () => { this._pushUndo(); item.flip = !item.flip; this._save(); } },
      { label: '小', fn: () => { this._pushUndo(); item.scale = clamp((item.scale || 1) - 0.12, 0.68, 1.55); this._save(); } },
      { label: '大', fn: () => { this._pushUndo(); item.scale = clamp((item.scale || 1) + 0.12, 0.68, 1.55); this._save(); } },
      { label: '歪', fn: () => { this._pushUndo(); item.rotIdx = ((item.rotIdx || 0) + 1) % TILT_STEPS.length; this._save(); } },
      { label: '置顶', fn: () => { item.z = ++this.zCounter; this._save(); } },
    ];
    if (def && def.glow) {
      row1.push({ label: item.lampOn === false ? '开灯' : '关灯', fn: () => this._triggerItemInteraction(item) });
    }
    const roomDrawer = (room.drawers || [])[0];
    if (roomDrawer) {
      row1.push({ label: '收柜', fn: () => this._storeItemInDrawer(item, roomDrawer) });
    }
    row1.push({ label: '入托', fn: () => this._putItemInTray(item) });
    row1.push({ label: '回箱', danger: true, fn: () => this._returnItemToBox(item) });

    const otherRooms = this._levelRooms().filter((r) => r.id !== this.roomId);
    const btnW = 38;
    const btnH = 26;
    const gap = 4;
    const pad = 6;
    const barW = Math.min(W - 16, Math.max(250, row1.length * btnW + (row1.length - 1) * gap + pad * 2));
    const barH = btnH * 2 + gap + pad * 2;

    const pos = this._getItemScreenPos(item);
    const sz = this._getItemPixelSize(item);
    let tx = clamp(pos.x - barW / 2, 8, W - barW - 8);
    let ty = pos.y - sz.h - barH - 26;
    if (ty < this.platform.menuRect.bottom + 72) ty = Math.min(H - barH - 54, pos.y + 14);

    const tipText = rule.ok ? `${def ? def.name : ''} · ${def ? def.ruleTip : ''}` : `⚠ ${rule.reason}`;
    ctx.font = `500 11px ${FONT_FAMILY}`;
    const tipW = Math.min(W - 20, ctx.measureText(tipText).width + 18);
    const tipX = clamp(pos.x - tipW / 2, 10, W - tipW - 10);
    const tipY = ty - 24;
    roundRectPath(ctx, tipX, tipY, tipW, 20, 10);
    ctx.fillStyle = rule.ok ? 'rgba(84, 64, 46, 0.84)' : 'rgba(186, 72, 46, 0.94)';
    ctx.fill();
    ctx.fillStyle = '#FFFDF8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tipText, tipX + tipW / 2, tipY + 10);
    ctx.textBaseline = 'alphabetic';

    ctx.save();
    ctx.shadowColor = 'rgba(65, 44, 24, 0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    roundRectPath(ctx, tx, ty, barW, barH, 16);
    ctx.fillStyle = 'rgba(253, 248, 236, 0.96)';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, tx, ty, barW, barH, 16);
    ctx.strokeStyle = rule.ok ? '#C9B18F' : '#D9664A';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const availW = barW - pad * 2;
    const effBtnW = Math.min(btnW, Math.floor((availW - (row1.length - 1) * gap) / row1.length));
    const row1W = row1.length * effBtnW + (row1.length - 1) * gap;
    let rx = tx + (barW - row1W) / 2;
    row1.forEach((act) => {
      this._drawPillButton(ctx, rx, ty + pad, effBtnW, btnH, act.label, {
        bg: act.danger ? 'rgba(246, 222, 212, 0.96)' : 'rgba(242, 232, 213, 0.9)',
        border: act.danger ? '#D99E89' : '#D5C3A8',
        color: act.danger ? '#9D4D35' : '#58412E',
        fontSize: effBtnW < 34 ? 10 : 10.5,
        onClick: act.fn,
      });
      rx += effBtnW + gap;
    });

    const ry = ty + pad + btnH + gap;
    const moveLbl = '搬去：';
    ctx.font = `500 11px ${FONT_FAMILY}`;
    ctx.fillStyle = '#7C624B';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const mw = ctx.measureText(moveLbl).width;
    const destBtnW = 68;
    const totalR2W = mw + otherRooms.length * destBtnW + (otherRooms.length - 1) * 6;
    let mrx = tx + (barW - totalR2W) / 2;
    ctx.fillText(moveLbl, mrx, ry + btnH / 2);
    ctx.textBaseline = 'alphabetic';
    mrx += mw;
    otherRooms.forEach((target) => {
      this._drawPillButton(ctx, mrx, ry, destBtnW, btnH, `→ ${target.shortName}`, {
        bg: '#E4EDE0', border: '#9FB38D', color: '#435F3A', fontSize: 11,
        onClick: () => this._moveItemToRoom(item, target.id),
      });
      mrx += destBtnW + 6;
    });
  }

  _renderWishesModal(ctx, W, H) {
    ctx.fillStyle = 'rgba(56, 40, 26, 0.52)';
    ctx.fillRect(0, 0, W, H);
    const ev = this.evalCache || this._refreshEval(true);

    const cw = Math.min(360, W - 28);
    const ch = 432;
    const cx = (W - cw) / 2;
    const cy = Math.max(40, (H - ch) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(30, 18, 8, 0.3)';
    ctx.shadowBlur = 24;
    roundRectPath(ctx, cx, cy, cw, ch, 22);
    ctx.fillStyle = '#FCF6E9';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, cx, cy, cw, ch, 22);
    ctx.strokeStyle = '#C9B18F';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#4B3625';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('新家心愿单 & 隐藏羁绊', W / 2, cy + 36);

    ctx.fillStyle = '#8F735B';
    ctx.font = `500 12px ${FONT_FAMILY}`;
    ctx.fillText('可选加分，不强迫！点时钟或右上角随时切换昼夜', W / 2, cy + 58);

    // 3 Wishes
    let y = cy + 78;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B523C';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillText(`可选心愿（${ev.wishesDone}/3，每条 +3 分）`, cx + 20, y + 12);
    y += 24;
    ev.wishes.forEach((w) => {
      roundRectPath(ctx, cx + 18, y, cw - 36, 40, 10);
      ctx.fillStyle = w.done ? '#E4EDE0' : '#F4ECE0';
      ctx.fill();
      ctx.strokeStyle = w.done ? '#8FA97E' : '#DFCEB4';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = w.done ? '#3E5B34' : '#6A533E';
      ctx.font = `600 12.5px ${FONT_FAMILY}`;
      ctx.fillText(`${w.done ? '✓ ' : '○ '}${w.title}`, cx + 28, y + 16);
      ctx.fillStyle = '#8E765F';
      ctx.font = `400 11px ${FONT_FAMILY}`;
      ctx.fillText(w.desc, cx + 44, y + 32);
      y += 46;
    });

    // 6 Combos
    y += 8;
    ctx.fillStyle = '#6B523C';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillText(`隐藏组合技（${ev.combosDone}/6，每组 +2 分）`, cx + 20, y + 12);
    y += 22;
    const colW = (cw - 44) / 2;
    ev.combos.forEach((cb, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = cx + 18 + col * (colW + 8);
      const by = y + row * 40;
      roundRectPath(ctx, bx, by, colW, 34, 10);
      ctx.fillStyle = cb.done ? '#FFF0C8' : '#F2EADE';
      ctx.fill();
      ctx.strokeStyle = cb.done ? '#D9AE56' : '#DFCEB4';
      ctx.stroke();
      ctx.fillStyle = cb.done ? '#7D5714' : '#7E6752';
      ctx.font = `600 11.5px ${FONT_FAMILY}`;
      ctx.fillText(`${cb.done ? '★ ' : '· '}${cb.title}`, bx + 10, by + 21);
    });

    this._drawPillButton(ctx, cx + (cw - 140) / 2, cy + ch - 48, 140, 36, '继续布置', {
      bg: '#DF8B68', border: '#C5704F', color: '#FFFDF8', fontSize: 13.5,
      onClick: () => { this.mode = 'playing'; },
    });
  }

  _renderFirstHint(ctx, W) {
    ctx.save();
    ctx.globalAlpha = this.hintAlpha;
    const text = '点时钟可切昼夜 · 点猫/唱片机/相机/风扇有彩蛋！';
    ctx.font = `500 11.5px ${FONT_FAMILY}`;
    const w = Math.min(W - 24, ctx.measureText(text).width + 26);
    const x = (W - w) / 2;
    const y = this.bgRect.y + this.bgRect.h * 0.725;
    roundRectPath(ctx, x, y, w, 28, 14);
    ctx.fillStyle = 'rgba(84, 62, 43, 0.8)';
    ctx.fill();
    ctx.fillStyle = '#FFF8EB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, y + 14);
    ctx.restore();
  }

  _renderSplash(ctx, W, H) {
    ctx.fillStyle = 'rgba(248, 240, 224, 0.42)';
    ctx.fillRect(0, 0, W, H);

    const cardW = Math.min(340, W - 36);
    const cardH = 382;
    const cx = (W - cardW) / 2;
    const cy = Math.max(66, H * 0.17);

    ctx.save();
    ctx.shadowColor = 'rgba(72, 48, 26, 0.18)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 8;
    roundRectPath(ctx, cx, cy, cardW, cardH, 26);
    ctx.fillStyle = 'rgba(253, 248, 236, 0.95)';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, cx, cy, cardW, cardH, 26);
    ctx.strokeStyle = '#D6C1A2';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#9E7E5F';
    ctx.font = `500 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(`实时光线：${this._formatClockLabel()}`, W / 2, cy + 36);

    ctx.fillStyle = '#4B3625';
    ctx.font = `700 32px ${FONT_FAMILY}`;
    ctx.fillText('暖居拆箱', W / 2, cy + 78);

    ctx.fillStyle = '#785E48';
    ctx.font = `400 12.2px ${FONT_FAMILY}`;
    ctx.fillText('双关卡时间线 · 抽屉收纳 · 物品立体叠放', W / 2, cy + 110);
    ctx.fillText('拨时钟切昼夜 · 撸猫听黑胶拍立得彩蛋', W / 2, cy + 132);

    // 关卡选择（2024 第一间小窝 / 2026 搬进新家）
    const lvW = (cardW - 52) / 2;
    LEVELS.forEach((lv, i) => {
      const lx = cx + 22 + i * (lvW + 8);
      const sel = this.levelId === lv.id;
      this._drawPillButton(ctx, lx, cy + 154, lvW, 34, `${lv.year} · ${lv.title.slice(0, 4)}`, {
        bg: sel ? '#DF8B68' : '#F4ECE0',
        border: sel ? '#C5704F' : '#D5C3A8',
        color: sel ? '#FFFDF8' : '#6A533E',
        fontSize: 12,
        onClick: () => this._switchLevel(lv.id),
      });
    });

    const gap = 8;
    const lvRooms = this._levelRooms();
    const chipW = Math.floor((cardW - 44 - gap * 2) / 3);
    lvRooms.forEach((r, idx) => {
      const rx = cx + 22 + idx * (chipW + gap);
      const selected = this.roomId === r.id;
      this._drawPillButton(ctx, rx, cy + 200, chipW, 32, r.shortName, {
        bg: selected ? '#E4EDE0' : '#F6EEE0',
        border: selected ? '#84A074' : '#D5C3A8',
        color: selected ? '#3E5936' : '#735B46',
        fontSize: 12,
        onClick: () => { this.roomId = r.id; this._updateBgRect(); this._save(); },
      });
    });

    this._drawPillButton(ctx, cx + 28, cy + 252, cardW - 56, 46, '开始拆箱搬家', {
      bg: '#DF8B68', border: '#C5704F', color: '#FFFDF8', fontSize: 16,
      onClick: () => { this.mode = 'playing'; this.audio.playBoxOpen(); this._save(); },
    });

    const subW = (cardW - 64) / 2;
    this._drawPillButton(ctx, cx + 28, cy + 312, subW, 32, `搬家相册 (${this.album.length})`, {
      bg: 'rgba(255, 246, 222, 0.94)', border: '#D7BF8E', color: '#6E5329', fontSize: 11.5,
      onClick: () => { this.mode = 'album'; },
    });
    this._drawPillButton(ctx, cx + 36 + subW, cy + 312, subW, 32, this.assistFreeMode ? '自由模式：开' : '规则模式：开', {
      bg: this.assistFreeMode ? '#E4EDE0' : '#F2E8D6', border: this.assistFreeMode ? '#8BA67B' : '#D5C3A8', color: '#534130', fontSize: 11.5,
      onClick: () => { this.assistFreeMode = !this.assistFreeMode; this._save(); },
    });
  }

  _renderPostcardModal(ctx, W, H) {
    ctx.fillStyle = 'rgba(56, 40, 26, 0.56)';
    ctx.fillRect(0, 0, W, H);

    const maxCardW = Math.min(460, W - 28);
    const maxCardH = H - 150;
    const cardW = this.postcardCanvas ? this.postcardCanvas.width : 660;
    const cardH = this.postcardCanvas ? this.postcardCanvas.height : 824;
    let pw = maxCardW;
    let ph = pw * (cardH / cardW);
    if (ph > maxCardH) {
      ph = maxCardH;
      pw = ph * (cardW / cardH);
    }
    const px = (W - pw) / 2;
    const py = Math.max(20, (H - ph - 98) / 2);

    if (this.postcardCanvas) {
      ctx.save();
      ctx.shadowColor = 'rgba(30, 18, 8, 0.35)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      roundRectPath(ctx, px, py, pw, ph, 14);
      ctx.fillStyle = '#FBF5E8';
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, px, py, pw, ph, 14);
      ctx.clip();
      ctx.drawImage(this.postcardCanvas, px, py, pw, ph);
      ctx.restore();
    }

    const by = py + ph + 14;
    const totalW = Math.min(400, W - 32);
    const bx = (W - totalW) / 2;

    this._drawPillButton(ctx, bx, by, totalW, 42, '保存成绩明信片', {
      bg: '#DF8B68', border: '#C5704F', color: '#FFFDF8', fontSize: 15,
      onClick: () => {
        if (!this.postcardCanvas) return;
        this.platform.saveCanvasImage(this.postcardCanvas, '暖居拆箱_三房过关明信片.png', (ok, msg) => this._showToast(msg, 2.0));
      },
    });

    const halfW = (totalW - 12) / 2;
    this._drawPillButton(ctx, bx, by + 50, halfW, 36, '继续微调冲高分', {
      fontSize: 13, onClick: () => { this.mode = 'playing'; },
    });
    const nextLv = LEVELS.find((l) => l.id !== this.levelId) || LEVELS[0];
    this._drawPillButton(ctx, bx + halfW + 12, by + 50, halfW, 36, `前往 ${nextLv.year} 新家`, {
      bg: '#E4EDE0', border: '#9FB38D', color: '#435F3A', fontSize: 13,
      onClick: () => {
        if (this.postcardEval && this.postcardEval.canPass) this._saveToAlbum(this.postcardEval);
        this._switchLevel(nextLv.id);
        this.mode = 'playing';
      },
    });
  }

  _renderAlbumModal(ctx, W, H) {
    ctx.fillStyle = 'rgba(48, 34, 22, 0.62)';
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(440, W - 28);
    const ch = Math.min(540, H - 70);
    const cx = (W - cw) / 2;
    const cy = Math.max(24, (H - ch) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(20, 10, 4, 0.35)';
    ctx.shadowBlur = 24;
    roundRectPath(ctx, cx, cy, cw, ch, 20);
    ctx.fillStyle = '#FBF5E8';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, cx, cy, cw, ch, 20);
    ctx.strokeStyle = '#C9B18F';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#4B3625';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('搬家纪念相册', W / 2, cy + 36);

    if (this.album.length === 0) {
      ctx.fillStyle = '#8A6F56';
      ctx.font = `400 14px ${FONT_FAMILY}`;
      ctx.fillText('通关任意一关后，会自动拍进相册哦', W / 2, cy + ch / 2 - 20);
      ctx.fillText('届时还能盖上可爱的手绘贴纸印章！', W / 2, cy + ch / 2 + 12);
      this._drawPillButton(ctx, cx + (cw - 140) / 2, cy + ch - 52, 140, 36, '返回布置', {
        bg: '#DF8B68', border: '#C5704F', color: '#FFFDF8', fontSize: 13.5,
        onClick: () => { this.mode = 'playing'; },
      });
      return;
    }

    const page = this.album[this.albumIdx % this.album.length];
    ctx.fillStyle = '#8F735B';
    ctx.font = `600 14px ${FONT_FAMILY}`;
    ctx.fillText(`${page.year} · ${page.title}   ${'★'.repeat(page.stars || 1)} ${page.score}分`, W / 2, cy + 62);

    // 贴纸可点击拍立得画布区
    const padX = 20;
    const snapY = cy + 78;
    const snapW = cw - padX * 2;
    const snapH = ch - 210;
    const lvRooms = getLevelById(page.levelId).rooms;
    const gap = 8;
    const tw = Math.floor((snapW - gap * 2) / 3);
    const th = Math.min(snapH - 22, Math.round(tw * 1.45));

    lvRooms.forEach((rm, idx) => {
      const tx = cx + padX + idx * (tw + gap);
      const ty = snapY;
      ctx.save();
      roundRectPath(ctx, tx, ty, tw, th, 8);
      ctx.clip();
      const bgImg = this.images[rm.bg];
      const camY0 = rm.cam ? rm.cam.y0 : 0.16;
      const sc = tw / 720;
      const oy = ty - camY0 * 1280 * sc;
      if (bgImg) ctx.drawImage(bgImg, tx, oy, tw, 1280 * sc);
      const pList = (page.rooms && page.rooms[rm.id]) || [];
      pList.slice().sort((a, b) => a.z - b.z).forEach((it) => {
        const def = ITEM_CATALOG[it.itemKey];
        const img = def ? this.images[def.src] : null;
        if (!img) return;
        const w = tw * def.w * (it.scale || 1);
        const h = w * (img.height / img.width);
        ctx.drawImage(img, tx + it.x * tw - w / 2, oy + it.y * (1280 * sc) - h, w, h);
      });
      ctx.restore();
      ctx.strokeStyle = '#C9B18F';
      roundRectPath(ctx, tx, ty, tw, th, 8);
      ctx.stroke();
      ctx.fillStyle = '#6A523D';
      ctx.font = `500 11px ${FONT_FAMILY}`;
      ctx.fillText(rm.shortName, tx + tw / 2, ty + th + 14);
    });

    // Render stamped stickers on this page
    (page.stickers || []).forEach((s) => {
      ctx.save();
      ctx.translate(cx + padX + s.rx * snapW, snapY + s.ry * snapH);
      ctx.rotate(s.rot || 0);
      ctx.font = `700 26px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = s.ch === '♥' ? '#E4767B' : (s.ch === '★' || s.ch === '☀' ? '#E2A63B' : '#7D9E6C');
      ctx.fillText(s.ch, 0, 0);
      ctx.restore();
    });

    // Clicking snapshot stamps active sticker!
    this.activeButtons.push({
      x: cx + padX, y: snapY, w: snapW, h: snapH,
      onClick: () => {
        if (!page.stickers) page.stickers = [];
        page.stickers.push({
          ch: this.activeSticker,
          rx: 0.1 + Math.random() * 0.8,
          ry: 0.12 + Math.random() * 0.72,
          rot: (Math.random() - 0.5) * 0.45,
        });
        this.audio.playStickerStamp();
        this._save();
        this._showToast(`盖上贴纸「${this.activeSticker}」`, 1.0);
      },
    });

    // Sticker picker bar
    const stY = cy + ch - 114;
    ctx.fillStyle = '#8A6F56';
    ctx.font = `500 11.5px ${FONT_FAMILY}`;
    ctx.fillText('点上方照片区即可盖手绘贴纸：', W / 2, stY - 8);
    const sw = 40;
    let sx = cx + (cw - STICKER_SET.length * (sw + 8) + 8) / 2;
    STICKER_SET.forEach((ch) => {
      const sel = this.activeSticker === ch;
      this._drawPillButton(ctx, sx, stY, sw, 32, ch, {
        bg: sel ? '#FFF0C8' : '#F2EADE', border: sel ? '#D5A94E' : '#D5C3A8', fontSize: 16,
        onClick: () => { this.activeSticker = ch; },
      });
      sx += sw + 8;
    });

    // Nav buttons
    const navY = cy + ch - 52;
    this._drawPillButton(ctx, cx + 24, navY, 72, 34, '上一页', {
      fontSize: 12, onClick: () => { this.albumIdx = (this.albumIdx - 1 + this.album.length) % this.album.length; },
    });
    this._drawPillButton(ctx, cx + (cw - 120) / 2, navY, 120, 34, '返回布置', {
      bg: '#DF8B68', border: '#C5704F', color: '#FFFDF8', fontSize: 13,
      onClick: () => { this.mode = 'playing'; },
    });
    this._drawPillButton(ctx, cx + cw - 96, navY, 72, 34, '下一页', {
      fontSize: 12, onClick: () => { this.albumIdx = (this.albumIdx + 1) % this.album.length; },
    });
  }

  _renderAdModal(ctx, W, H) {
    // 阻断下层点击：记录一个全屏空遮罩按钮
    this.activeButtons.push({ x: 0, y: 0, w: W, h: H, onClick: () => {} });
    ctx.fillStyle = 'rgba(42, 30, 20, 0.58)';
    ctx.fillRect(0, 0, W, H);

    const cw = Math.min(324, W - 36);
    const ch = this.adModal.phase === 'playing' ? 236 : 256;
    const cx = (W - cw) / 2;
    const cy = Math.max(60, (H - ch) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(20, 12, 6, 0.34)';
    ctx.shadowBlur = 24;
    roundRectPath(ctx, cx, cy, cw, ch, 22);
    ctx.fillStyle = '#FCF6E9';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, cx, cy, cw, ch, 22);
    ctx.strokeStyle = '#C9B18F';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (this.adModal.phase === 'playing') {
      const sec = Math.ceil(this.adModal.remainSec);
      const prog = 1 - clamp(this.adModal.remainSec / AD_CONFIG.previewCountdownSec, 0, 1);
      ctx.fillStyle = '#4B3625';
      ctx.font = `700 19px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillText(`激励视频播放中（${sec}s）`, W / 2, cy + 52);

      ctx.fillStyle = '#8A6F56';
      ctx.font = `400 12px ${FONT_FAMILY}`;
      ctx.fillText('【当前为预览模拟广告】', W / 2, cy + 84);
      ctx.fillText('填入微信 adUnitId 后将自动拉起真实视频', W / 2, cy + 106);

      const barW = cw - 60;
      roundRectPath(ctx, cx + 30, cy + 132, barW, 12, 6);
      ctx.fillStyle = '#E8DCC6';
      ctx.fill();
      roundRectPath(ctx, cx + 30, cy + 132, Math.max(12, barW * prog), 12, 6);
      ctx.fillStyle = '#8BA67B';
      ctx.fill();

      this._drawPillButton(ctx, cx + (cw - 140) / 2, cy + 174, 140, 36, '提前关闭（不领取）', {
        bg: '#EFE4D0', border: '#C9B18F', color: '#7C624B', fontSize: 12,
        onClick: () => {
          this.adModal = null;
          this._showToast('未看完视频，暂未获得定位次数', 1.8);
        },
      });
      return;
    }

    ctx.fillStyle = '#4B3625';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('解锁「一键定位」助手', W / 2, cy + 44);

    ctx.fillStyle = '#C96846';
    ctx.font = `600 12.5px ${FONT_FAMILY}`;
    ctx.fillText(this.adModal.summary || '', W / 2, cy + 74);

    ctx.fillStyle = '#755C46';
    ctx.font = `400 12.5px ${FONT_FAMILY}`;
    ctx.fillText(`观看 1 次激励视频，立即解锁 ${AD_CONFIG.rewardChargesPerAd} 次一键跳转`, W / 2, cy + 106);
    ctx.fillText('直接带你跳到待调整物品或未拆纸箱', W / 2, cy + 128);

    this._drawPillButton(ctx, cx + 28, cy + 152, cw - 56, 44, `看广告领 ${AD_CONFIG.rewardChargesPerAd} 次定位`, {
      bg: '#DF8B68', border: '#C5704F', color: '#FFFDF8', fontSize: 14.5,
      onClick: () => this._startRewardedAd(),
    });

    this._drawPillButton(ctx, cx + 28, cy + 206, cw - 56, 34, '我自己切房间找', {
      bg: '#F2E8D6', border: '#D5C3A8', color: '#705843', fontSize: 12.5,
      onClick: () => { this.adModal = null; },
    });
  }

  _renderToast(ctx, W) {
    const t = this.toast;
    let alpha = 1;
    if (t.t < 0.15) alpha = t.t / 0.15;
    else if (t.t > t.dur - 0.35) alpha = Math.max(0, (t.dur - t.t) / 0.35);

    const vb = this._getVisibleBounds();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `500 12px ${FONT_FAMILY}`;
    const tw = Math.min(vb.w - 24, ctx.measureText(t.text).width + 26);
    const tx = vb.left + (vb.w - tw) / 2;
    const ty = Math.max(vb.top + 52, this.platform.menuRect.bottom + 14);
    roundRectPath(ctx, tx, ty, tw, 28, 14);
    ctx.fillStyle = 'rgba(72, 52, 36, 0.90)';
    ctx.fill();
    ctx.fillStyle = '#FFF9EE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.text, vb.left + vb.w / 2, ty + 14);
    ctx.restore();
  }
}

module.exports = { CozyUnpackingGame };
