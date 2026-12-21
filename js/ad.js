// 微信小游戏激励视频广告适配器（一键配置 adUnitId，浏览器/未配置时自动走模拟广告弹窗）
const AD_CONFIG = {
  // 上线前填入微信公众平台 → 流量主 → 广告位管理 创建的「激励视频广告」ID
  rewardedAdUnitId: '',
  rewardChargesPerAd: 3, // 每看完 1 次激励视频解锁 3 次「一键定位跳转」
  previewCountdownSec: 3, // 浏览器预览模拟广告倒计时（秒）
};

class RewardedAdManager {
  constructor(platform) {
    this.platform = platform;
    this.wxAd = null;
    this.pendingCb = null;
    this._initWxAd();
  }

  _initWxAd() {
    if (!this.platform.isWx) return;
    if (!AD_CONFIG.rewardedAdUnitId) return;
    if (typeof wx === 'undefined' || typeof wx.createRewardedVideoAd !== 'function') return;

    try {
      const ad = wx.createRewardedVideoAd({ adUnitId: AD_CONFIG.rewardedAdUnitId });
      ad.onError((err) => {
        if (this.pendingCb) {
          const cb = this.pendingCb;
          this.pendingCb = null;
          cb({ ok: false, reason: '广告加载失败，请稍后重试', err });
        }
      });
      ad.onClose((res) => {
        if (!this.pendingCb) return;
        const cb = this.pendingCb;
        this.pendingCb = null;
        // 微信基础库：res.isEnded === true 或 undefined 均表示正常看完
        if (!res || res.isEnded) {
          cb({ ok: true, charges: AD_CONFIG.rewardChargesPerAd, simulated: false });
        } else {
          cb({ ok: false, cancelled: true, reason: '未看完视频，暂未获得定位次数' });
        }
      });
      this.wxAd = ad;
    } catch (e) {
      this.wxAd = null;
    }
  }

  isRealAdReady() {
    return !!this.wxAd;
  }

  // 拉起真实微信激励视频；若尚未配置 adUnitId 或在浏览器预览，返回 needSimulate 交由引擎展示清晰模拟广告弹窗
  show(onComplete) {
    if (this.wxAd) {
      this.pendingCb = onComplete;
      this.wxAd.show().catch(() => {
        this.wxAd
          .load()
          .then(() => this.wxAd.show())
          .catch(() => {
            if (this.pendingCb) {
              const cb = this.pendingCb;
              this.pendingCb = null;
              cb({ ok: false, reason: '暂无可用广告，请稍后再试' });
            }
          });
      });
      return { started: true, simulated: false };
    }
    return { started: false, simulated: true };
  }
}

module.exports = { AD_CONFIG, RewardedAdManager };
