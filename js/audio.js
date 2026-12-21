// 治愈系程序化音效 + 轻柔八音盒背景音乐（零外部音频文件，包体极轻）
class CozyAudio {
  constructor(platform) {
    this.platform = platform;
    this.ctx = null;
    this.muted = !!platform.getStorage('cozy_muted');
    this.noiseBuf = null;
    this.musicTimer = null;
    this.musicPlaying = false;
    this.musicStep = 0;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      this.ctx = this.platform.createAudioContext();
      if (this.ctx) this._buildNoise();
    }
    if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      try { this.ctx.resume(); } catch (e) {}
    }
  }

  setMuted(m) {
    this.muted = !!m;
    this.platform.setStorage('cozy_muted', this.muted);
    if (this.muted) {
      this.stopMusic();
    } else {
      this.unlock();
    }
  }

  _buildNoise() {
    try {
      const sr = this.ctx.sampleRate || 44100;
      const len = Math.floor(sr * 0.45);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      this.noiseBuf = buf;
    } catch (e) {
      this.noiseBuf = null;
    }
  }

  _ready() {
    if (this.muted) return false;
    this.unlock();
    return !!this.ctx;
  }

  _tone(freq, dur, type = 'sine', gain = 0.08, delay = 0, freqEnd = null) {
    if (!this._ready()) return;
    try {
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (freqEnd !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch (e) {}
  }

  _rustle(dur = 0.16, freq = 1400, gain = 0.09) {
    if (!this._ready() || !this.noiseBuf) return;
    try {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, t);
      filter.Q.setValueAtTime(1.2, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      src.start(t);
      src.stop(t + dur + 0.02);
    } catch (e) {}
  }

  playBoxOpen() {
    this._rustle(0.22, 1250, 0.11);
    this._tone(330, 0.14, 'triangle', 0.07, 0.05, 440);
    this._tone(494, 0.18, 'sine', 0.06, 0.11, 523);
  }

  playPopOut() {
    this._rustle(0.09, 1700, 0.05);
    this._tone(280, 0.13, 'triangle', 0.08, 0, 560);
  }

  playPickup() {
    this._tone(420, 0.08, 'sine', 0.055, 0, 520);
  }

  playPlace(material = 'wood', surface = 'floor') {
    // 根据「物品材质 × 落地表面」细分 ASMR 触感音效（致敬 Unpacking！）
    const isSoftSurf = surface === 'bed' || surface === 'sofa' || surface === 'rug';
    const isTileSurf = surface === 'counter' || surface === 'window' || surface === 'tub';
    const pitchBoost = isTileSurf ? 1.18 : (isSoftSurf ? 0.78 : 1.0);

    if (material === 'ceramic') {
      if (isSoftSurf) {
        this._tone(340, 0.08, 'sine', 0.055, 0, 260);
      } else {
        this._tone(680 * pitchBoost, 0.09, 'sine', 0.06, 0, 540 * pitchBoost);
        this._tone(1020 * pitchBoost, 0.06, 'triangle', 0.032, 0.006, 880 * pitchBoost);
      }
    } else if (material === 'plush') {
      this._tone((isSoftSurf ? 145 : 185), 0.13, 'sine', 0.075, 0, 108);
      this._rustle(0.09, 820, 0.04);
    } else if (material === 'paper') {
      this._rustle(0.11, isSoftSurf ? 1100 : 1650, 0.065);
      this._tone(235 * pitchBoost, 0.08, 'triangle', 0.045, 0, 175 * pitchBoost);
    } else if (material === 'plant') {
      this._tone(220 * pitchBoost, 0.1, 'triangle', 0.065, 0, 155 * pitchBoost);
      this._rustle(0.08, 2100, 0.032);
    } else if (material === 'wall') {
      this._tone(320, 0.08, 'triangle', 0.07, 0, 200);
      this._tone(520, 0.07, 'sine', 0.035, 0.02, 460);
    } else {
      this._tone(240 * pitchBoost, 0.09, 'triangle', 0.075, 0, 148 * pitchBoost);
    }
  }

  playStack() {
    // 物品叠放在另一件物品上的轻巧卡位声
    this._tone(440, 0.06, 'sine', 0.055, 0, 590);
    this._tone(660, 0.09, 'triangle', 0.035, 0.04);
  }

  playDrawer(open) {
    // 木抽屉 / 柜门开合滑动声
    this._rustle(0.16, open ? 720 : 540, 0.08);
    this._tone(open ? 190 : 230, 0.14, 'triangle', 0.065, 0, open ? 260 : 150);
  }

  playStickerStamp() {
    // 相册盖手绘贴纸的可爱砰声
    this._tone(560, 0.08, 'sine', 0.07, 0, 880);
    this._tone(1040, 0.12, 'triangle', 0.04, 0.04);
  }

  playReturnBox() {
    this._tone(460, 0.11, 'sine', 0.055, 0, 260);
    this._rustle(0.1, 1100, 0.045);
  }

  playClick() {
    this._tone(520, 0.055, 'sine', 0.045, 0, 620);
  }

  playLampToggle(on) {
    this._tone(on ? 620 : 420, 0.07, 'triangle', 0.06, 0, on ? 880 : 300);
  }

  playClockTick() {
    this._tone(880, 0.06, 'sine', 0.055, 0, 720);
    this._tone(1174, 0.18, 'sine', 0.035, 0.06);
  }

  playPurr() {
    // 模拟小橘猫柔和的咕噜呼噜声
    this._tone(78, 0.24, 'sine', 0.07, 0, 62);
    this._tone(96, 0.20, 'triangle', 0.035, 0.14, 72);
    this._tone(78, 0.28, 'sine', 0.065, 0.30, 58);
    this._tone(520, 0.10, 'sine', 0.03, 0.04, 680);
  }

  playShutter() {
    // 复古胶片相机咔嚓快门声
    this._rustle(0.06, 2600, 0.12);
    this._tone(920, 0.045, 'square', 0.025, 0.0, 260);
    this._tone(420, 0.06, 'triangle', 0.045, 0.05, 190);
  }

  playWindClick(on) {
    this._rustle(on ? 0.22 : 0.10, on ? 1000 : 1800, 0.06);
    this._tone(on ? 360 : 500, 0.10, 'sine', 0.04, 0, on ? 540 : 320);
  }

  playCombo() {
    // 发现隐藏组合技的清脆惊喜三和弦
    this._tone(587.33, 0.26, 'sine', 0.06, 0);
    this._tone(783.99, 0.30, 'sine', 0.055, 0.07);
    this._tone(1046.5, 0.42, 'sine', 0.06, 0.14);
  }

  playComplete() {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((f, i) => {
      this._tone(f, 0.45, 'sine', 0.055, i * 0.095);
    });
  }

  toggleMusic() {
    if (this.musicPlaying) {
      this.stopMusic();
      return false;
    }
    return this.startMusic();
  }

  startMusic() {
    if (this.muted || this.musicPlaying) return false;
    this.unlock();
    this.musicPlaying = true;
    // 治愈温暖的 C major9 / F major7 / G6 / Am9 八音盒循环旋律
    const melody = [
      523.25, 659.25, 783.99, 987.77, 783.99, 659.25, 0, 587.33,
      523.25, 659.25, 698.46, 880.00, 698.46, 659.25, 0, 523.25,
      587.33, 783.99, 880.00, 1046.5, 880.00, 783.99, 0, 659.25,
      523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 0,
    ];
    const bass = [261.63, 220.00, 174.61, 196.00];
    const stepFn = () => {
      if (!this.musicPlaying || this.muted) return;
      const idx = this.musicStep % melody.length;
      const f = melody[idx];
      if (f > 0) this._tone(f, 0.85, 'sine', 0.032, 0);
      if (idx % 8 === 0) {
        this._tone(bass[Math.floor(idx / 8) % bass.length], 1.8, 'triangle', 0.022, 0);
      }
      this.musicStep++;
    };
    stepFn();
    this.musicTimer = setInterval(stepFn, 480);
    return true;
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

module.exports = { CozyAudio };
