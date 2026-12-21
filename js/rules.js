// 表面识别、基础规则、无障碍自由开关、昼夜映射、双关卡心愿单、隐藏组合技、时间线日记与 100 分评分系统
const { ITEM_CATALOG, getLevelById } = require('./rooms');

const ITEM_NOTES = {
  film_camera: '去年海边拍的那卷胶片，终于有地方安家了。',
  sleeping_cat: '小橘猫一进门就先挑最暖和的阳光斑。',
  diary_open: '第一页写着：新家第一天，一切都会慢慢变好。',
  teddy_bear: '陪伴最久的小熊，搬到哪里都要坐好。',
  vinyl_player: '傍晚放一张黑胶，空荡荡的房间立马暖起来。',
  teapot: '等朋友来玩，就泡一壶热热的青瓷茶。',
  tulip_vase: '挑了一束粉橘郁金香，替新家打个招呼。',
  sunflower_frame: '只要挂上向日葵，阴天也像晴天。',
  bear_slippers: '记得先把熊耳拖鞋放到地板或地毯上呀。',
  mushroom_lamp: '晚点天黑了，蘑菇灯会帮你亮起温柔的夜光。',
  monstera_plant: '龟背竹还是更喜欢窗边的自然光。',
  wall_clock: '小彩蛋：点一下挂钟或闹钟可以拨动昼夜哦！',
  alarm_clock: '小彩蛋：点一下闹钟可以切换清晨/午后/傍晚/夜晚！',
  donut_plate: '搬家最辛苦了，先留两个甜甜圈犒劳自己。',
};

const ITEM_NOTES_L2 = {
  teddy_bear: '两年过去了，陪我最久的小熊也搬进新刷的绿墙卧室啦。',
  diary_open: '第二本手账的第一页：今年终于有了明亮的玄关！',
  film_camera: '相册厚厚一叠了，这次想放在进门就能看见的地方。',
  sleeping_cat: '小橘猫闻了一圈新家，还是决定去暖杏客厅晒太阳。',
  bear_slippers: '有专门的玄关鞋格和木柜，拖鞋终于有自己的家啦！',
  sunflower_frame: '向日葵画框跟着我们搬了两次家，颜色依然像阳光。',
  tote_bag: '挂在玄关挂钩上，明天出门顺手一拎就能走！',
  straw_hat: '玄关右边有一排木挂钩，草帽终于不用压箱底了。',
};

const TIME_MODES = ['auto', 'morning', 'afternoon', 'sunset', 'night'];

function resolveTimePhase(mode, dateObj = new Date()) {
  if (mode && mode !== 'auto') return mode;
  const h = dateObj.getHours();
  if (h >= 5 && h < 10) return 'morning';
  if (h >= 10 && h < 17) return 'afternoon';
  if (h >= 17 && h < 20) return 'sunset';
  return 'night';
}

function getTimeMeta(phase) {
  const map = {
    morning:   { id: 'morning',   label: '清晨', icon: '朝', tint: 'rgba(222, 236, 246, 0.16)', veil: 0.08, sunShiftX: -0.14, sunAlpha: 0.85, glowBoost: 0.85, shadowAlpha: 0.90 },
    afternoon: { id: 'afternoon', label: '午后', icon: '午', tint: 'rgba(255, 242, 210, 0.06)', veil: 0.0,  sunShiftX: 0.0,   sunAlpha: 1.0,  glowBoost: 1.0,  shadowAlpha: 1.0 },
    sunset:    { id: 'sunset',    label: '傍晚', icon: '暮', tint: 'rgba(232, 138, 86, 0.24)',  veil: 0.18, sunShiftX: 0.18,  sunAlpha: 1.15, glowBoost: 1.35, shadowAlpha: 1.18 },
    night:     { id: 'night',     label: '夜晚', icon: '夜', tint: 'rgba(28, 36, 62, 0.52)',    veil: 0.54, sunShiftX: 0.08,  sunAlpha: 0.35, glowBoost: 1.85, shadowAlpha: 0.62 },
  };
  return map[phase] || map.afternoon;
}

function insideRect(x, y, rect) {
  if (!rect) return false;
  return x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1;
}

function detectSurface(room, item) {
  const def = ITEM_CATALOG[item.itemKey];
  let matchedLedge = null;
  for (const ld of room.ledges) {
    if (item.x >= ld.x0 - 0.02 && item.x <= ld.x1 + 0.02 && Math.abs(item.y - ld.y) <= 0.028) {
      matchedLedge = ld;
      break;
    }
  }
  if (matchedLedge) {
    if (matchedLedge.kind === 'shelf') {
      const isTop = matchedLedge.id === 'shelf_top' || matchedLedge.id === 'sideboard_top' || matchedLedge.id === 'shelf_upper' || matchedLedge.id === 'shelf_lower' || matchedLedge.id === 'console_top';
      return { kind: isTop ? 'shelf_top' : 'shelf_bay', ledge: matchedLedge };
    }
    return { kind: matchedLedge.kind, ledge: matchedLedge };
  }
  const z = room.zones || {};
  if (insideRect(item.x, item.y, z.bed)) return { kind: 'bed', ledge: null };
  if (insideRect(item.x, item.y, z.sofa)) return { kind: 'sofa', ledge: null };
  if (insideRect(item.x, item.y, z.rug)) return { kind: 'rug', ledge: null };
  const wallCutoff = room.wallFloorY || 0.65;
  if ((def && def.isWall && item.y < wallCutoff + 0.02) || item.y < wallCutoff - 0.03) {
    return { kind: 'wall', ledge: null };
  }
  if (room.sunbeam) {
    const sb = room.sunbeam;
    const inSun = item.x >= sb.x0 - 0.06 && item.x <= sb.x1 + 0.04 && item.y >= sb.y0 && item.y <= sb.y1 + 0.14;
    if (inSun) return { kind: 'sunlit_floor', ledge: null };
  }
  return { kind: 'floor', ledge: null };
}

function isFloorLike(kind) {
  return kind === 'floor' || kind === 'sunlit_floor' || kind === 'rug' || kind === 'shoe_cubby';
}
function isShadowSoft(kind) {
  return kind === 'bed' || kind === 'sofa' || kind === 'rug';
}
function isShadowLedge(kind) {
  return kind === 'desk' || kind === 'window' || kind === 'nightstand' || kind === 'coffee_table' || kind === 'stool' || kind === 'counter' || kind === 'dining_table' || kind === 'shelf_top' || kind === 'shoe_cubby' || kind === 'hook';
}

function surfaceLabel(kind) {
  const map = {
    wall: '墙上', bed: '床上', sofa: '沙发上', rug: '地毯上', floor: '地板上', sunlit_floor: '地板上',
    desk: '书桌上', window: '窗台上', nightstand: '床头柜上', coffee_table: '茶几上',
    dining_table: '餐桌上', counter: '厨台上', stool: '圆凳上', shelf_top: '柜台上', shelf_bay: '搁板格内',
    shoe_cubby: '鞋格里', hook: '挂钩上', drawer: '收纳柜里',
  };
  return map[kind] || '这里';
}

function checkItemRule(room, item, surfaceInfo = null, assistFreeMode = false) {
  if (assistFreeMode) return { ok: true };
  const def = ITEM_CATALOG[item.itemKey];
  if (!def) return { ok: true };
  if (item.stackedOnId) return { ok: true };
  const s = surfaceInfo || detectSurface(room, item);
  const k = s.kind;
  const g = def.ruleGroup || 'flat';

  if (g === 'any' || k === 'drawer') return { ok: true };
  if (g === 'shoe') {
    if (!isFloorLike(k)) return { ok: false, reason: `${def.name}不能放${surfaceLabel(k)}，放在地板/地毯/鞋格吧` };
    return { ok: true };
  }
  if (g === 'wall') {
    if (k === 'bed' || k === 'sofa' || k === 'dining_table' || k === 'coffee_table') {
      return { ok: false, reason: `${def.name}挂墙上或靠放柜边更合适哦` };
    }
    return { ok: true };
  }
  if (g === 'food') {
    if (k === 'bed' || k === 'sofa') return { ok: false, reason: `${def.name}放${surfaceLabel(k)}容易洒哦，放桌柜台面吧` };
    if (k === 'wall' || k === 'hook') return { ok: false, reason: `${def.name}不能悬空挂在墙上哦` };
    if (k === 'floor' || k === 'sunlit_floor') return { ok: false, reason: `${def.name}别直接放光地板上，放到桌台吧` };
    return { ok: true };
  }
  if (g === 'wear') {
    if (k === 'dining_table' || k === 'counter') return { ok: false, reason: `${def.name}别放在${surfaceLabel(k)}食物区哦` };
    if (k === 'wall') return { ok: false, reason: `${def.name}没有挂钩，可挂玄关挂钩或放家具上` };
    return { ok: true };
  }
  if (g === 'paper') {
    if (k === 'wall' || k === 'hook') return { ok: false, reason: `${def.name}不能悬空挂在墙上哦` };
    if (k === 'counter') return { ok: false, reason: `${def.name}别放厨房台面，容易沾水渍哦` };
    return { ok: true };
  }
  if (k === 'wall' || k === 'hook') return { ok: false, reason: `${def.name}不能悬空挂在墙上哦` };
  return { ok: true };
}

const COMBO_DEFS = [
  {
    id: 'night_reader', title: '深夜阅读角', desc: '书本 + 灯具 + 热饮在同房间靠近',
    test(items) {
      return nearTriple(
        items.filter((i) => i.def.cat === 'book'),
        items.filter((i) => i.def.cat === 'lamp'),
        items.filter((i) => i.itemKey === 'coffee_mug' || i.itemKey === 'teacup_saucer' || i.itemKey === 'teapot'),
        0.30
      );
    },
  },
  {
    id: 'afternoon_tea', title: '午后茶歇席', desc: '茶壶 + 茶杯 + 甜甜圈/果盘摆在一起',
    test(items) {
      return nearTriple(
        items.filter((i) => i.itemKey === 'teapot'),
        items.filter((i) => i.itemKey === 'teacup_saucer' || i.itemKey === 'coffee_mug'),
        items.filter((i) => i.itemKey === 'donut_plate' || i.itemKey === 'fruit_bowl'),
        0.30
      );
    },
  },
  {
    id: 'chill_vibes', title: '微醺松弛时刻', desc: '唱片机/收音机 + 香薰蜡烛 + 盖毯/抱枕同房',
    test(items) {
      return items.some((i) => i.itemKey === 'vinyl_player' || i.itemKey === 'retro_radio')
        && items.some((i) => i.itemKey === 'scented_candle')
        && items.some((i) => i.itemKey === 'knit_blanket' || i.itemKey === 'throw_pillow');
    },
  },
  {
    id: 'plush_party', title: '毛绒茶话会', desc: '泰迪熊 + 垂耳兔 + 小橘猫同房聚会',
    test(items) {
      return items.some((i) => i.itemKey === 'teddy_bear')
        && items.some((i) => i.itemKey === 'bunny_plush')
        && items.some((i) => i.itemKey === 'sleeping_cat');
    },
  },
  {
    id: 'sunny_flowers', title: '向阳花语', desc: '向日葵挂画 + 郁金香/龟背竹在同房间',
    test(items) {
      return items.some((i) => i.itemKey === 'sunflower_frame')
        && items.some((i) => i.itemKey === 'tulip_vase' || i.itemKey === 'monstera_plant');
    },
  },
  {
    id: 'journal_desk', title: '灵感手账桌', desc: '手账日记 + 彩铅笔筒 + 相机/电脑靠在一起',
    test(items) {
      return nearTriple(
        items.filter((i) => i.itemKey === 'diary_open'),
        items.filter((i) => i.itemKey === 'pencil_cup'),
        items.filter((i) => i.itemKey === 'film_camera' || i.itemKey === 'laptop'),
        0.30
      );
    },
  },
];

function nearTriple(g1, g2, g3, maxDist) {
  for (const a of g1) {
    for (const b of g2) {
      if (Math.hypot(a.x - b.x, a.y - b.y) > maxDist) continue;
      for (const c of g3) {
        if (Math.hypot(a.x - c.x, a.y - c.y) <= maxDist || Math.hypot(b.x - c.x, b.y - c.y) <= maxDist) {
          return true;
        }
      }
    }
  }
  return false;
}

function evaluateWishes(roomItemsMap, levelId = 'lv1') {
  const all = Object.values(roomItemsMap).flat();
  if (levelId === 'lv2') {
    const slippers = all.find((i) => i.itemKey === 'bear_slippers');
    const wishEntryShoes = !!(slippers && slippers.roomId === 'entryway' && slippers.ruleOk);
    const hooked = all.some((i) => i.roomId === 'entryway' && (i.surf === 'hook' || i.surf === 'wall') && (i.itemKey === 'straw_hat' || i.itemKey === 'tote_bag' || i.itemKey === 'wall_clock' || i.itemKey === 'cork_board'));
    const bedItems = roomItemsMap.bedroom_s2 || [];
    const reunion = bedItems.some((i) => i.itemKey === 'teddy_bear') && bedItems.some((i) => i.itemKey === 'bunny_plush');
    return [
      { id: 'w2_shoes',   title: '把拖鞋安置在玄关',   desc: '放到玄关鞋格、门边地板或木柜', done: wishEntryShoes },
      { id: 'w2_hook',    title: '点缀玄关挂钩与墙面', desc: '草帽/托特包/挂钟/留言板任一', done: hooked },
      { id: 'w2_reunion', title: '小熊与小兔新房重逢', desc: '一起放在鼠尾草卧室里', done: reunion },
    ];
  }

  const cat = all.find((i) => i.itemKey === 'sleeping_cat');
  const wishCat = !!(cat && (cat.surf === 'window' || cat.surf === 'sunlit_floor' || cat.surf === 'sofa' || cat.surf === 'bed'));

  let wishGreen = false;
  for (const list of Object.values(roomItemsMap)) {
    if (list.filter((i) => i.def.cat === 'plant').length >= 2) { wishGreen = true; break; }
  }

  let wishTea = false;
  for (const rid of ['kitchen', 'living']) {
    const list = roomItemsMap[rid] || [];
    const hasDrink = list.some((i) => (i.itemKey === 'teapot' || i.itemKey === 'teacup_saucer' || i.itemKey === 'coffee_mug' || i.itemKey === 'lemon_carafe') && i.ruleOk);
    const hasTreat = list.some((i) => (i.itemKey === 'donut_plate' || i.itemKey === 'fruit_bowl') && i.ruleOk);
    if (hasDrink && hasTreat) { wishTea = true; break; }
  }

  return [
    { id: 'wish_cat',   title: '给小橘猫找个暖和位置', desc: '窗台 / 阳光地 / 沙发 / 床', done: wishCat },
    { id: 'wish_green', title: '打造一处绿色植物角',   desc: '同房间放 2 件以上绿植花卉', done: wishGreen },
    { id: 'wish_tea',   title: '布置一份下午茶时光',   desc: '餐厨或客厅有茶饮 + 点心/果盘', done: wishTea },
  ];
}

function evaluateLevel(roomStates, opts = {}) {
  const levelId = opts.levelId || 'lv1';
  const assistFreeMode = !!opts.assistFreeMode;
  const levelRooms = getLevelById(levelId).rooms;
  let totalCount = 0;
  let placedCount = 0;
  let zoneMatchScore = 0;
  let roomUsedCount = 0;
  let lampsOnCount = 0;
  let styledCount = 0;
  let crossRoomCount = 0;
  let surfaceSeatedCount = 0;
  let stackedCount = 0;
  let storedInDrawerCount = 0;
  let overlapPairs = 0;

  const violations = [];
  const remainingBoxes = [];
  const tags = [];
  const roomItemsMap = {};
  let wallArtCount = 0;
  let windowPlantCount = 0;
  let softCozyCount = 0;
  let teaCount = 0;
  let musicCount = 0;
  let bookCount = 0;

  for (const room of levelRooms) {
    const st = roomStates[room.id] || { boxes: {}, placed: [], drawers: {} };
    for (const b of room.boxes) {
      totalCount += b.items.length;
      const bs = st.boxes[b.id];
      const rem = bs ? bs.remaining.length : b.items.length;
      if (rem > 0) {
        remainingBoxes.push({ roomId: room.id, roomName: room.shortName, boxId: b.id, label: b.label, rem });
      }
    }

    const drawers = st.drawers || {};
    for (const dItems of Object.values(drawers)) {
      if (Array.isArray(dItems)) {
        placedCount += dItems.length;
        storedInDrawerCount += dItems.length;
        surfaceSeatedCount += dItems.length;
      }
    }

    const placed = st.placed || [];
    placedCount += placed.length;
    if (placed.length >= 3) roomUsedCount++;

    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        if (a.stackedOnId === b.id || b.stackedOnId === a.id) continue;
        if (Math.hypot(a.x - b.x, (a.y - b.y) * 1.35) < 0.048) overlapPairs++;
      }
    }

    roomItemsMap[room.id] = [];
    for (const item of placed) {
      const def = ITEM_CATALOG[item.itemKey];
      if (!def) continue;
      const s = detectSurface(room, item);
      const res = checkItemRule(room, item, s, assistFreeMode);
      roomItemsMap[room.id].push({ ...item, roomId: room.id, def, surf: s.kind, ruleOk: res.ok });

      if (!res.ok) {
        violations.push({
          roomId: room.id,
          roomName: room.shortName,
          itemId: item.id,
          itemName: def.name,
          reason: res.reason,
        });
      }

      const baseRoomId = room.id.replace(/_s2$/, '');
      const roomOk = !def.prefRooms || def.prefRooms.includes(baseRoomId) || (baseRoomId === 'entryway' && (def.ruleGroup === 'shoe' || def.ruleGroup === 'wear' || def.cat === 'wall'));
      const surfOk = !def.prefSurfaces || def.prefSurfaces.includes(s.kind) || !!item.stackedOnId || (def.ruleGroup === 'shoe' && s.kind === 'shoe_cubby') || (def.ruleGroup === 'wear' && s.kind === 'hook');
      if (roomOk && surfOk) zoneMatchScore += 1.0;
      else if (roomOk || surfOk) zoneMatchScore += 0.45;

      if (s.ledge || s.kind === 'wall' || s.kind === 'bed' || s.kind === 'sofa') surfaceSeatedCount++;
      if (item.stackedOnId) stackedCount++;
      if (def.glow && item.lampOn !== false) lampsOnCount++;
      if (item.flip || item.rotIdx || Math.abs((item.scale || 1) - 1) > 0.08) styledCount++;
      if (item.originRoomId && item.originRoomId !== room.id) crossRoomCount++;

      if (def.cat === 'wall' && s.kind === 'wall') wallArtCount++;
      if (def.cat === 'plant' && (s.kind === 'window' || s.kind === 'sunlit_floor')) windowPlantCount++;
      if ((def.cat === 'plush' || def.cat === 'soft') && (s.kind === 'bed' || s.kind === 'sofa')) softCozyCount++;
      if (def.cat === 'tea') teaCount++;
      if (def.cat === 'music') musicCount++;
      if (def.cat === 'book') bookCount++;
    }
  }

  const wishes = evaluateWishes(roomItemsMap, levelId);
  const wishesDone = wishes.filter((w) => w.done).length;
  const combos = COMBO_DEFS.map((cd) => {
    let unlocked = false;
    for (const rid of Object.keys(roomItemsMap)) {
      if (cd.test(roomItemsMap[rid])) { unlocked = true; break; }
    }
    return { id: cd.id, title: cd.title, desc: cd.desc, done: unlocked };
  });
  const combosDone = combos.filter((c) => c.done).length;

  const allPlaced = placedCount === totalCount && totalCount > 0;
  const canPass = allPlaced && violations.length === 0;

  const baseScore = totalCount > 0
    ? Math.max(0, Math.round((placedCount / totalCount) * 60) - violations.length * 4)
    : 0;
  const zoneBonus = totalCount > 0
    ? Math.min(20, Math.round((zoneMatchScore / (totalCount * 0.78)) * 20))
    : 0;

  const nightBonus = opts.timePhase === 'night' && lampsOnCount >= 2 ? 2 : 0;
  let craft = 0;
  craft += roomUsedCount * 2;
  craft += Math.min(4, lampsOnCount >= 3 ? 4 : lampsOnCount * 1.5);
  craft += Math.min(6, Math.round((surfaceSeatedCount / Math.max(1, totalCount)) * 6) - Math.min(3, Math.floor(overlapPairs / 3)));
  craft += Math.min(4, Math.min(2, crossRoomCount) + Math.min(2, Math.floor(styledCount / 2)));
  craft += Math.min(2, stackedCount) + (storedInDrawerCount > 0 ? 1 : 0);
  craft += nightBonus;
  const craftBonus = Math.max(0, Math.min(20, Math.round(craft)));

  const extraBonus = Math.min(15, wishesDone * 3 + combosDone * 2);
  const rawTotal = (canPass ? 60 : baseScore) + (canPass ? zoneBonus + craftBonus : Math.round((zoneBonus + craftBonus) * 0.4)) + (canPass ? extraBonus : 0);
  const totalScore = canPass ? Math.min(100, rawTotal) : Math.min(59, Math.max(0, rawTotal));
  const stars = !canPass ? 0 : (totalScore >= 90 ? 3 : (totalScore >= 75 ? 2 : 1));
  const title = !canPass
    ? '继续整理中'
    : (stars === 3 ? '满分暖居大师' : (stars === 2 ? '灵感布置师' : '温馨安家'));

  if (wallArtCount >= 2) tags.push('画廊美学派');
  if (windowPlantCount >= 1) tags.push('窗台绿植家');
  if (softCozyCount >= 2) tags.push('软绒治愈党');
  if (lampsOnCount >= 2) tags.push('暖光氛围家');
  if (stackedCount >= 1) tags.push('叠放小天才');
  if (storedInDrawerCount >= 1) tags.push('收纳整理控');
  if (crossRoomCount >= 2) tags.push('跨房搭配师');
  if (combosDone >= 2) tags.push('彩蛋收藏家');
  if (teaCount >= 3 && musicCount >= 2) tags.push('慢生活主理人');
  else if (bookCount >= 2) tags.push('书香阅读角');
  if (tags.length === 0) tags.push('随心生活家');

  return {
    totalCount,
    placedCount,
    remainingCount: Math.max(0, totalCount - placedCount),
    remainingBoxes,
    violations,
    allPlaced,
    canPass,
    wishes,
    wishesDone,
    combos,
    combosDone,
    stackedCount,
    storedInDrawerCount,
    score: {
      base: canPass ? 60 : baseScore,
      zoneBonus,
      craftBonus,
      extraBonus,
      total: totalScore,
      stars,
      title,
      details: [
        { label: '基础达标', val: canPass ? 60 : baseScore, max: 60 },
        { label: '区域契合', val: zoneBonus, max: 20 },
        { label: '氛围美学', val: craftBonus, max: 20 },
        { label: '心愿羁绊', val: extraBonus, max: 15 },
      ],
    },
    tags: tags.slice(0, 3),
  };
}

module.exports = {
  ITEM_NOTES,
  ITEM_NOTES_L2,
  TIME_MODES,
  resolveTimePhase,
  getTimeMeta,
  detectSurface,
  checkItemRule,
  surfaceLabel,
  isFloorLike,
  isShadowSoft,
  isShadowLedge,
  COMBO_DEFS,
  evaluateLevel,
};
