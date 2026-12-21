// 暖居拆箱 — 跨平台适配层（原生微信小游戏 + 浏览器本地预览双端支持）
const isWx = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';

function createPlatform() {
  if (isWx) {
    const sys = wx.getSystemInfoSync();
    const dpr = Math.min(sys.pixelRatio || 2, 2.5);
    const screenW = sys.windowWidth;
    const screenH = sys.windowHeight;
    const canvas = wx.createCanvas();
    canvas.width = Math.round(screenW * dpr);
    canvas.height = Math.round(screenH * dpr);

    let safeTop = (sys.safeArea && sys.safeArea.top) || (sys.statusBarHeight || 20);
    let safeBottom = sys.safeArea ? Math.max(0, screenH - sys.safeArea.bottom) : 0;
    let menuRect = { top: safeTop + 6, right: screenW - 12, left: screenW - 96, bottom: safeTop + 38, height: 32 };
    if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
      try {
        const mr = wx.getMenuButtonBoundingClientRect();
        if (mr && mr.top) menuRect = mr;
      } catch (e) {}
    }

    return {
      isWx: true,
      canvas,
      ctx: canvas.getContext('2d'),
      width: screenW,
      height: screenH,
      dpr,
      safeTop,
      safeBottom,
      menuRect,
      createImage() {
        return wx.createImage();
      },
      requestFrame(cb) {
        return requestAnimationFrame(cb);
      },
      now() {
        return Date.now();
      },
      bindInput(handlers) {
        wx.onTouchStart((e) => {
          const t = e.touches && e.touches[0];
          if (t) handlers.down(t.clientX, t.clientY, t.identifier || 0);
        });
        wx.onTouchMove((e) => {
          const t = e.touches && e.touches[0];
          if (t) handlers.move(t.clientX, t.clientY, t.identifier || 0);
        });
        wx.onTouchEnd((e) => {
          const t = (e.changedTouches && e.changedTouches[0]) || { clientX: 0, clientY: 0, identifier: 0 };
          handlers.up(t.clientX, t.clientY, t.identifier || 0);
        });
        wx.onTouchCancel((e) => {
          const t = (e.changedTouches && e.changedTouches[0]) || { clientX: 0, clientY: 0, identifier: 0 };
          handlers.up(t.clientX, t.clientY, t.identifier || 0);
        });
      },
      onResize(cb) {
        if (typeof wx.onWindowResize === 'function') {
          wx.onWindowResize(() => {
            const s = wx.getSystemInfoSync();
            const nd = Math.min(s.pixelRatio || 2, 2.5);
            canvas.width = Math.round(s.windowWidth * nd);
            canvas.height = Math.round(s.windowHeight * nd);
            cb(s.windowWidth, s.windowHeight, nd);
          });
        }
      },
      createAudioContext() {
        if (typeof wx.createWebAudioContext === 'function') {
          try {
            return wx.createWebAudioContext();
          } catch (e) {}
        }
        return null;
      },
      getStorage(key) {
        try {
          return wx.getStorageSync(key) || null;
        } catch (e) {
          return null;
        }
      },
      setStorage(key, val) {
        try {
          wx.setStorageSync(key, val);
        } catch (e) {}
      },
      vibrate(type = 'light') {
        try {
          wx.vibrateShort({ type });
        } catch (e) {}
      },
      setupShare(title, getQueryFn) {
        try {
          wx.showShareMenu({ withShareTicket: true });
          wx.onShareAppMessage(() => ({
            title,
            query: getQueryFn ? getQueryFn() : '',
          }));
        } catch (e) {}
      },
      getVisitParam() {
        try {
          const opts = wx.getLaunchOptionsSync && wx.getLaunchOptionsSync();
          return (opts && opts.query && opts.query.visit) || null;
        } catch (e) {
          return null;
        }
      },
      copyShareLink(code, onResult) {
        try {
          wx.setClipboardData({
            data: code,
            success() { if (onResult) onResult(true, '参观码已复制，可发给好友'); },
            fail() { if (onResult) onResult(false, '复制失败'); },
          });
        } catch (e) {
          if (onResult) onResult(false, '当前环境不支持复制');
        }
      },
      saveCanvasImage(sourceCanvas, filename, onResult) {
        try {
          sourceCanvas.toTempFilePath({
            fileType: 'png',
            quality: 0.95,
            success(res) {
              wx.saveImageToPhotosAlbum({
                filePath: res.tempFilePath,
                success() {
                  wx.showToast({ title: '已保存到相册', icon: 'success' });
                  if (onResult) onResult(true, '已保存到相册');
                },
                fail() {
                  wx.showToast({ title: '请授权相册权限', icon: 'none' });
                  if (onResult) onResult(false, '请允许相册权限后再试');
                },
              });
            },
            fail() {
              if (onResult) onResult(false, '截图生成失败');
            },
          });
        } catch (e) {
          if (onResult) onResult(false, '当前环境暂不支持保存');
        }
      },
      createOffscreenCanvas(w, h) {
        if (typeof wx.createCanvas === 'function') {
          const c = wx.createCanvas();
          c.width = w;
          c.height = h;
          return c;
        }
        return null;
      },
    };
  }

  // Browser HTML5 preview fallback
  const canvas = document.getElementById('game-canvas') || document.createElement('canvas');
  if (!canvas.parentNode) document.body.appendChild(canvas);

  function measure() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const parent = canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    return { w, h, dpr };
  }

  const init = measure();

  return {
    isWx: false,
    canvas,
    ctx: canvas.getContext('2d'),
    width: init.w,
    height: init.h,
    dpr: init.dpr,
    safeTop: 10,
    safeBottom: 10,
    menuRect: { top: 10, left: init.w - 10, right: init.w - 10, bottom: 42, height: 32 },
    createImage() {
      return new Image();
    },
    requestFrame(cb) {
      return requestAnimationFrame(cb);
    },
    now() {
      return Date.now();
    },
    bindInput(handlers) {
      const getPos = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
      };
      let mouseDown = false;
      canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        mouseDown = true;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        const p = getPos(e.clientX, e.clientY);
        handlers.down(p.x, p.y, e.pointerId || 0);
      }, { passive: false });
      canvas.addEventListener('pointermove', (e) => {
        if (!mouseDown && e.pointerType === 'mouse') {
          const p = getPos(e.clientX, e.clientY);
          if (handlers.hover) handlers.hover(p.x, p.y);
          return;
        }
        e.preventDefault();
        const p = getPos(e.clientX, e.clientY);
        handlers.move(p.x, p.y, e.pointerId || 0);
      }, { passive: false });
      const end = (e) => {
        mouseDown = false;
        const p = getPos(e.clientX, e.clientY);
        handlers.up(p.x, p.y, e.pointerId || 0);
      };
      canvas.addEventListener('pointerup', end, { passive: false });
      canvas.addEventListener('pointercancel', end, { passive: false });
    },
    onResize(cb) {
      window.addEventListener('resize', () => {
        const m = measure();
        this.width = m.w;
        this.height = m.h;
        this.dpr = m.dpr;
        this.menuRect = { top: 10, left: m.w - 10, right: m.w - 10, bottom: 42, height: 32 };
        cb(m.w, m.h, m.dpr);
      });
    },
    createAudioContext() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          return new AC();
        } catch (e) {}
      }
      return null;
    },
    getStorage(key) {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    },
    setStorage(key, val) {
      try {
        window.localStorage.setItem(key, JSON.stringify(val));
      } catch (e) {}
    },
    vibrate() {},
    setupShare() {},
    getVisitParam() {
      try {
        const sp = new URLSearchParams(window.location.search);
        return sp.get('visit');
      } catch (e) {
        return null;
      }
    },
    copyShareLink(code, onResult) {
      try {
        const url = `${window.location.origin}${window.location.pathname}?visit=${encodeURIComponent(code)}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(
            () => { if (onResult) onResult(true, '参观链接已复制，发给好友即可参观！'); },
            () => { if (onResult) onResult(true, '已生成参观链接（可从地址栏分享）'); }
          );
        } else {
          window.history.replaceState(null, '', `?visit=${encodeURIComponent(code)}`);
          if (onResult) onResult(true, '已写入地址栏，复制网址即可发给好友');
        }
        return url;
      } catch (e) {
        if (onResult) onResult(false, '生成链接失败');
        return '';
      }
    },
    saveCanvasImage(sourceCanvas, filename, onResult) {
      try {
        const url = sourceCanvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || '暖居拆箱_我的房间.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        if (onResult) onResult(true, '明信片已下载保存');
      } catch (e) {
        if (onResult) onResult(false, '保存失败，请重试');
      }
    },
    createOffscreenCanvas(w, h) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    },
  };
}

module.exports = { createPlatform };
