// 微信小游戏入口文件
const { createPlatform } = require('./js/platform');
const { CozyUnpackingGame } = require('./js/engine');

const platform = createPlatform();
new CozyUnpackingGame(platform);
