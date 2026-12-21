// 物品图鉴 & 关卡 3 房间场景配置（全部 36 件唯一手绘物品，支持跨场景自由搬运摆放）

const BOX_SPRITES = {
  closed: 'assets/sprites/box_closed.png',
  open: 'assets/sprites/box_open.png',
  openWide: 'assets/sprites/box_open_wide.png',
  parcel: 'assets/sprites/box_parcel.png',
};

// ruleGroup 决定基础规则（所有规则均为合情合理的生活常识）:
//   'any'   -> 毛绒/抱枕/盖毯/小猫：可放在任意房间任意位置（含床、沙发、桌面、地上）
//   'shoe'  -> 鞋子：仅可放在地板或地毯上（不能放床、沙发、桌面、书架、墙上）
//   'wall'  -> 墙饰：可挂墙或靠放书架/桌面/柜面/地板，不能放床/沙发/餐桌/茶几
//   'food'  -> 茶饮点心：不能放床、沙发、墙上或光地板
//   'wear'  -> 衣物帽包：不能放餐桌或厨台食物区，不能悬空挂墙
//   'paper' -> 书本电脑：不能悬空挂墙，不能放厨房台面
//   'flat'  -> 摆件绿植灯具影音：需放在平面上（不能悬空挂墙），可任意跨房
const ITEM_CATALOG = {
  books_stack:     { name: '绘本一摞',   src: 'assets/sprites/books_stack.png',     w: 0.095, material: 'paper',   cat: 'book',  ruleGroup: 'paper', ruleTip: '书本可放书架/书桌/床头/地毯，别挂墙或放厨台', prefRooms: ['bedroom', 'living'], prefSurfaces: ['shelf_bay', 'shelf_top', 'desk', 'nightstand', 'coffee_table'] },
  books_upright:   { name: '精装双书',   src: 'assets/sprites/books_upright.png',   w: 0.076, material: 'paper',   cat: 'book',  ruleGroup: 'paper', ruleTip: '书本可放书架/书桌/床头，别挂墙或放厨台',     prefRooms: ['bedroom', 'living'], prefSurfaces: ['shelf_bay', 'shelf_top', 'desk', 'nightstand'] },
  diary_open:      { name: '手账日记',   src: 'assets/sprites/diary_open.png',      w: 0.096, material: 'paper',   cat: 'book',  ruleGroup: 'paper', ruleTip: '日记本别挂墙上或放厨台哦',                     prefRooms: ['bedroom'],           prefSurfaces: ['desk', 'nightstand', 'bed', 'coffee_table'] },
  desk_lamp:       { name: '复古台灯',   src: 'assets/sprites/desk_lamp.png',       w: 0.114, material: 'wood',    cat: 'lamp',  ruleGroup: 'flat',  ruleTip: '台灯需放在桌面/柜面等平面上',                  prefRooms: ['bedroom', 'living'], prefSurfaces: ['desk', 'nightstand', 'shelf_top', 'coffee_table'], glow: { ox: 0.14, oy: -0.58, r: 0.17, color: '255,222,150', alpha: 0.42 } },
  pencil_cup:      { name: '彩铅笔筒',   src: 'assets/sprites/pencil_cup.png',      w: 0.060, material: 'ceramic', cat: 'study', ruleGroup: 'paper', ruleTip: '笔筒适合书桌或书架，别挂墙或放厨台',          prefRooms: ['bedroom'],           prefSurfaces: ['desk', 'shelf_bay', 'shelf_top', 'nightstand'] },
  coffee_mug:      { name: '爱心马克杯', src: 'assets/sprites/coffee_mug.png',      w: 0.056, material: 'ceramic', cat: 'tea',   ruleGroup: 'food',  ruleTip: '马克杯别放床上、沙发、墙上或光地板哦',        prefRooms: ['kitchen', 'bedroom', 'living'], prefSurfaces: ['dining_table', 'counter', 'desk', 'coffee_table', 'nightstand', 'shelf_bay', 'shelf_top', 'window'] },
  alarm_clock:     { name: '双铃小闹钟', src: 'assets/sprites/alarm_clock.png',     w: 0.064, material: 'ceramic', cat: 'decor', ruleGroup: 'flat',  ruleTip: '闹钟放在平面上即可，别悬空挂墙',              prefRooms: ['bedroom'],           prefSurfaces: ['nightstand', 'desk', 'shelf_bay', 'shelf_top', 'window'] },
  laptop:          { name: '笔记本电脑', src: 'assets/sprites/laptop.png',          w: 0.128, material: 'wood',    cat: 'study', ruleGroup: 'paper', ruleTip: '电脑别悬空挂墙，也别放厨房操作台',            prefRooms: ['bedroom', 'living'], prefSurfaces: ['desk', 'coffee_table', 'bed', 'dining_table'] },
  film_camera:     { name: '胶片相机',   src: 'assets/sprites/film_camera.png',     w: 0.085, material: 'wood',    cat: 'decor', ruleGroup: 'flat',  ruleTip: '相机放在平面上即可，别悬空挂墙',              prefRooms: ['bedroom', 'living'], prefSurfaces: ['shelf_bay', 'shelf_top', 'desk', 'nightstand', 'coffee_table'] },

  teddy_bear:      { name: '泰迪小熊',   src: 'assets/sprites/teddy_bear.png',      w: 0.116, material: 'plush',   cat: 'plush', ruleGroup: 'any',   ruleTip: '毛绒玩具超自由，任意房间任意位置都能放！',    prefRooms: ['bedroom', 'living'], prefSurfaces: ['bed', 'sofa', 'rug', 'desk', 'shelf_bay', 'shelf_top'] },
  bunny_plush:     { name: '垂耳小兔',   src: 'assets/sprites/bunny_plush.png',     w: 0.112, material: 'plush',   cat: 'plush', ruleGroup: 'any',   ruleTip: '毛绒小兔超自由，任意房间任意位置都能放！',    prefRooms: ['bedroom', 'living'], prefSurfaces: ['bed', 'sofa', 'rug', 'desk', 'shelf_bay', 'shelf_top'] },
  throw_pillow:    { name: '条纹抱枕',   src: 'assets/sprites/throw_pillow.png',    w: 0.125, material: 'plush',   cat: 'soft',  ruleGroup: 'any',   ruleTip: '抱枕很自由，床上沙发地上随你喜欢放！',        prefRooms: ['living', 'bedroom'], prefSurfaces: ['sofa', 'bed', 'rug'] },
  monstera_plant:  { name: '龟背竹盆栽', src: 'assets/sprites/monstera_plant.png',  w: 0.148, material: 'plant',   cat: 'plant', ruleGroup: 'flat',  ruleTip: '盆栽需放在地板/窗台/桌柜等平面上',            prefRooms: ['living', 'bedroom', 'kitchen'], prefSurfaces: ['window', 'stool', 'floor', 'rug', 'shelf_top', 'counter'] },
  succulent_pot:   { name: '胖多肉盆栽', src: 'assets/sprites/succulent_pot.png',   w: 0.082, material: 'plant',   cat: 'plant', ruleGroup: 'flat',  ruleTip: '多肉需放在平面上，别悬空挂墙',                prefRooms: ['bedroom', 'kitchen', 'living'], prefSurfaces: ['window', 'desk', 'shelf_top', 'shelf_bay', 'counter', 'nightstand'] },
  scented_candle:  { name: '香薰蜡烛',   src: 'assets/sprites/scented_candle.png',  w: 0.056, material: 'ceramic', cat: 'lamp',  ruleGroup: 'flat',  ruleTip: '蜡烛需放在平面上，别悬空挂墙',                prefRooms: ['bedroom', 'living', 'kitchen'], prefSurfaces: ['nightstand', 'coffee_table', 'desk', 'shelf_top', 'window', 'counter', 'dining_table'], glow: { ox: 0.0, oy: -0.82, r: 0.13, color: '255,204,120', alpha: 0.45 } },
  mini_speaker:    { name: '奶油小音箱', src: 'assets/sprites/mini_speaker.png',    w: 0.098, material: 'wood',    cat: 'music', ruleGroup: 'flat',  ruleTip: '音箱需放在平面上，别悬空挂墙',                prefRooms: ['living', 'bedroom', 'kitchen'], prefSurfaces: ['shelf_top', 'shelf_bay', 'desk', 'nightstand', 'coffee_table', 'counter'] },
  woven_basket:    { name: '毛线收纳筐', src: 'assets/sprites/woven_basket.png',    w: 0.142, material: 'plush',   cat: 'soft',  ruleGroup: 'flat',  ruleTip: '收纳筐需放在地面或家具上，别悬空挂墙',        prefRooms: ['living', 'bedroom', 'kitchen'], prefSurfaces: ['floor', 'rug', 'shelf_top', 'shelf_bay'] },
  sleeping_cat:    { name: '小橘猫摆件', src: 'assets/sprites/sleeping_cat.png',    w: 0.118, material: 'plush',   cat: 'plush', ruleGroup: 'any',   ruleTip: '小橘猫超自由，哪里晒太阳都能蜷着！',          prefRooms: ['living', 'bedroom', 'kitchen'], prefSurfaces: ['bed', 'sofa', 'rug', 'window', 'desk', 'dining_table'] },

  sunflower_frame: { name: '向日葵挂画', src: 'assets/sprites/sunflower_frame.png', w: 0.165, material: 'wall',    cat: 'wall',  ruleGroup: 'wall',  ruleTip: '挂画可挂墙或靠放柜边/书架，别放床或餐桌',     prefRooms: ['living', 'bedroom', 'kitchen'], prefSurfaces: ['wall'], isWall: true },
  wall_clock:      { name: '原木挂钟',   src: 'assets/sprites/wall_clock.png',      w: 0.142, material: 'wall',    cat: 'wall',  ruleGroup: 'wall',  ruleTip: '挂钟挂墙上最清楚，也可靠放柜面',              prefRooms: ['living', 'bedroom', 'kitchen'], prefSurfaces: ['wall'], isWall: true },
  cork_board:      { name: '软木留言板', src: 'assets/sprites/cork_board.png',      w: 0.178, material: 'wall',    cat: 'wall',  ruleGroup: 'wall',  ruleTip: '留言板可挂墙或靠放书架/书桌，别放床或餐桌',   prefRooms: ['bedroom', 'kitchen', 'living'], prefSurfaces: ['wall'], isWall: true },
  straw_hat:       { name: '蓝丝带草帽', src: 'assets/sprites/straw_hat.png',       w: 0.118, material: 'plush',   cat: 'wear',  ruleGroup: 'wear',  ruleTip: '草帽别放餐桌/厨台，也别悬空挂墙',             prefRooms: ['bedroom', 'living'], prefSurfaces: ['bed', 'shelf_top', 'sofa', 'desk', 'floor'] },
  folded_sweater:  { name: '针织毛衣叠', src: 'assets/sprites/folded_sweater.png',  w: 0.128, material: 'plush',   cat: 'wear',  ruleGroup: 'wear',  ruleTip: '毛衣别放餐桌/厨台，也别悬空挂墙',             prefRooms: ['bedroom', 'living'], prefSurfaces: ['bed', 'shelf_bay', 'shelf_top', 'sofa'] },
  tote_bag:        { name: '帆布托特包', src: 'assets/sprites/tote_bag.png',        w: 0.112, material: 'plush',   cat: 'wear',  ruleGroup: 'wear',  ruleTip: '托特包别放餐桌/厨台，放地上或床边都挺好',     prefRooms: ['bedroom', 'living'], prefSurfaces: ['floor', 'rug', 'desk', 'sofa', 'bed'] },
  bear_slippers:   { name: '熊耳毛拖鞋', src: 'assets/sprites/bear_slippers.png',   w: 0.115, material: 'plush',   cat: 'wear',  ruleGroup: 'shoe',  ruleTip: '鞋子不能放床上或桌面，放在地板或地毯上哦！',  prefRooms: ['bedroom', 'living'], prefSurfaces: ['floor', 'rug'] },
  lemon_carafe:    { name: '柠檬玻璃壶', src: 'assets/sprites/lemon_carafe.png',    w: 0.088, material: 'ceramic', cat: 'tea',   ruleGroup: 'food',  ruleTip: '柠檬水壶别放床/沙发/墙上或光地板哦',          prefRooms: ['kitchen', 'living'], prefSurfaces: ['dining_table', 'counter', 'coffee_table', 'shelf_top', 'desk'] },
  mint_fan:        { name: '薄荷小风扇', src: 'assets/sprites/mint_fan.png',        w: 0.105, material: 'wood',    cat: 'decor', ruleGroup: 'flat',  ruleTip: '小风扇需放在桌面或地板等平面上',              prefRooms: ['bedroom', 'kitchen', 'living'], prefSurfaces: ['desk', 'counter', 'shelf_top', 'nightstand', 'floor'] },

  teapot:          { name: '青瓷小茶壶', src: 'assets/sprites/teapot.png',          w: 0.092, material: 'ceramic', cat: 'tea',   ruleGroup: 'food',  ruleTip: '茶壶别放床/沙发/墙上或光地板哦',              prefRooms: ['kitchen', 'living'], prefSurfaces: ['dining_table', 'coffee_table', 'counter', 'shelf_top', 'shelf_bay'] },
  teacup_saucer:   { name: '木托小茶杯', src: 'assets/sprites/teacup_saucer.png',   w: 0.072, material: 'ceramic', cat: 'tea',   ruleGroup: 'food',  ruleTip: '茶杯别放床/沙发/墙上或光地板哦',              prefRooms: ['kitchen', 'living', 'bedroom'], prefSurfaces: ['dining_table', 'coffee_table', 'counter', 'desk', 'shelf_bay'] },
  fruit_bowl:      { name: '藤编果盘',   src: 'assets/sprites/fruit_bowl.png',      w: 0.118, material: 'plant',   cat: 'tea',   ruleGroup: 'food',  ruleTip: '果盘别放床/沙发/墙上或光地板哦',              prefRooms: ['kitchen', 'living'], prefSurfaces: ['dining_table', 'counter', 'coffee_table', 'shelf_top'] },
  tulip_vase:      { name: '郁金香花瓶', src: 'assets/sprites/tulip_vase.png',      w: 0.102, material: 'plant',   cat: 'plant', ruleGroup: 'flat',  ruleTip: '花瓶需放在平面上，别悬空挂墙',                prefRooms: ['kitchen', 'living', 'bedroom'], prefSurfaces: ['dining_table', 'window', 'counter', 'coffee_table', 'shelf_top', 'nightstand'] },
  vinyl_player:    { name: '黑胶唱片机', src: 'assets/sprites/vinyl_player.png',    w: 0.148, material: 'wood',    cat: 'music', ruleGroup: 'flat',  ruleTip: '唱片机需放在桌面或边柜上，别悬空挂墙',        prefRooms: ['living', 'bedroom'], prefSurfaces: ['shelf_top', 'desk', 'coffee_table'] },
  retro_radio:     { name: '复古收音机', src: 'assets/sprites/retro_radio.png',     w: 0.116, material: 'wood',    cat: 'music', ruleGroup: 'flat',  ruleTip: '收音机需放在平面上，别悬空挂墙',              prefRooms: ['living', 'kitchen', 'bedroom'], prefSurfaces: ['shelf_top', 'shelf_bay', 'counter', 'window', 'desk', 'nightstand'] },
  knit_blanket:    { name: '针织小盖毯', src: 'assets/sprites/knit_blanket.png',    w: 0.145, material: 'plush',   cat: 'soft',  ruleGroup: 'any',   ruleTip: '针织盖毯超自由，沙发床面地板随心搭！',        prefRooms: ['living', 'bedroom'], prefSurfaces: ['sofa', 'bed', 'rug', 'floor'] },
  donut_plate:     { name: '甜甜圈碟子', src: 'assets/sprites/donut_plate.png',     w: 0.098, material: 'ceramic', cat: 'tea',   ruleGroup: 'food',  ruleTip: '点心碟别放床/沙发/墙上或光地板哦',            prefRooms: ['kitchen', 'living'], prefSurfaces: ['dining_table', 'coffee_table', 'counter', 'desk'] },
  mushroom_lamp:   { name: '蘑菇小夜灯', src: 'assets/sprites/mushroom_lamp.png',   w: 0.086, material: 'ceramic', cat: 'lamp',  ruleGroup: 'flat',  ruleTip: '蘑菇夜灯需放在平面上，别悬空挂墙',            prefRooms: ['bedroom', 'living'], prefSurfaces: ['nightstand', 'shelf_top', 'desk', 'coffee_table', 'stool'], glow: { ox: 0.0, oy: -0.45, r: 0.16, color: '255,210,145', alpha: 0.48 } },
};

// 第一关：新家入住（3 个连通场景，共 36 件唯一物品分布在 6 个纸箱里，可跨房搬运！）
const ROOMS = [
  {
    id: 'bedroom',
    name: '阳光卧室书房',
    shortName: '卧室',
    bg: 'assets/bg/bg_bedroom.jpg',
    cam: { y0: 0.21, y1: 0.985 },
    sunOrigin: { x: 0.38, y: 0.43 },
    wallFloorY: 0.688,
    ledges: [
      { id: 'shelf_top',  x0: 0.04,  x1: 0.205, y: 0.422, label: '书架顶',   kind: 'shelf' },
      { id: 'shelf_1',    x0: 0.055, x1: 0.192, y: 0.478, label: '书架层',   kind: 'shelf' },
      { id: 'shelf_2',    x0: 0.055, x1: 0.192, y: 0.529, label: '书架层',   kind: 'shelf' },
      { id: 'shelf_3',    x0: 0.055, x1: 0.192, y: 0.580, label: '书架层',   kind: 'shelf' },
      { id: 'shelf_4',    x0: 0.055, x1: 0.192, y: 0.631, label: '书架层',   kind: 'shelf' },
      { id: 'shelf_5',    x0: 0.055, x1: 0.192, y: 0.684, label: '书架底层', kind: 'shelf' },
      { id: 'window_sill',x0: 0.28,  x1: 0.49,  y: 0.558, label: '窗台',     kind: 'window' },
      { id: 'desk_top',   x0: 0.235, x1: 0.515, y: 0.600, label: '书桌',     kind: 'desk' },
      { id: 'nightstand', x0: 0.84,  x1: 0.962, y: 0.628, label: '床头柜',   kind: 'nightstand' },
    ],
    zones: {
      wall:   { x0: 0.05, x1: 0.95, y0: 0.12, y1: 0.56 },
      window: { x0: 0.23, x1: 0.55, y0: 0.36, y1: 0.60 },
      bed:    { x0: 0.55, x1: 0.96, y0: 0.58, y1: 0.76 },
      shelf:  { x0: 0.03, x1: 0.22, y0: 0.38, y1: 0.71 },
      desk:   { x0: 0.22, x1: 0.53, y0: 0.53, y1: 0.66 },
      rug:    { x0: 0.33, x1: 0.80, y0: 0.71, y1: 0.83 },
      floor:  { x0: 0.02, x1: 0.98, y0: 0.68, y1: 0.96 },
    },
    sunbeam: { x0: 0.38, y0: 0.44, x1: 0.72, y1: 0.72 },
    drawers: [
      { id: 'bedside_drawer', label: '床头柜抽屉', style: 'drawer', openImg: 'assets/bg/open_bedroom.png', x0: 0.869444, y0: 0.625, x1: 0.952778, y1: 0.660938, ix0: 0.877778, iy0: 0.628906, ix1: 0.943056, iy1: 0.6375, shelfY: 0.635938, max: 3 },
    ],
    boxes: [
      {
        id: 'bed_study',
        label: '书房文具',
        spriteType: 'open',
        x: 0.27, y: 0.895, w: 0.21,
        items: ['books_stack', 'books_upright', 'diary_open', 'desk_lamp', 'pencil_cup', 'laptop'],
      },
      {
        id: 'bed_plush',
        label: '玩偶衣帽',
        spriteType: 'openWide',
        x: 0.72, y: 0.895, w: 0.22,
        items: ['teddy_bear', 'bunny_plush', 'bear_slippers', 'straw_hat', 'folded_sweater', 'tote_bag'],
      },
    ],
  },
  {
    id: 'living',
    name: '暖光小客厅',
    shortName: '客厅',
    bg: 'assets/bg/bg_living.jpg',
    cam: { y0: 0.17, y1: 0.985 },
    sunOrigin: { x: 0.18, y: 0.40 },
    wallFloorY: 0.642,
    ledges: [
      { id: 'window_sill',    x0: 0.09,  x1: 0.27,  y: 0.528, label: '窗台',     kind: 'window' },
      { id: 'stool_top',      x0: 0.16,  x1: 0.258, y: 0.606, label: '木圆凳',   kind: 'stool' },
      { id: 'coffee_table',   x0: 0.345, x1: 0.65,  y: 0.650, label: '茶几',     kind: 'coffee_table' },
      { id: 'sideboard_top',  x0: 0.745, x1: 0.995, y: 0.578, label: '边柜台面', kind: 'shelf' },
      { id: 'sideboard_mid',  x0: 0.87,  x1: 0.995, y: 0.612, label: '边柜格',   kind: 'shelf' },
      { id: 'sideboard_low',  x0: 0.87,  x1: 0.995, y: 0.640, label: '边柜格',   kind: 'shelf' },
    ],
    zones: {
      wall:   { x0: 0.28, x1: 0.96, y0: 0.12, y1: 0.54 },
      window: { x0: 0.06, x1: 0.30, y0: 0.34, y1: 0.58 },
      sofa:   { x0: 0.28, x1: 0.72, y0: 0.53, y1: 0.66 },
      shelf:  { x0: 0.74, x1: 0.99, y0: 0.52, y1: 0.67 },
      desk:   { x0: 0.33, x1: 0.66, y0: 0.60, y1: 0.70 },
      rug:    { x0: 0.17, x1: 0.82, y0: 0.66, y1: 0.76 },
      floor:  { x0: 0.02, x1: 0.98, y0: 0.65, y1: 0.96 },
    },
    sunbeam: { x0: 0.20, y0: 0.42, x1: 0.54, y1: 0.72 },
    drawers: [
      { id: 'sideboard_door', label: '边柜收纳门', style: 'door_left', openImg: 'assets/bg/open_living.png', x0: 0.738889, y0: 0.576563, x1: 0.877778, y1: 0.639063, ix0: 0.779167, iy0: 0.582031, ix1: 0.872222, iy1: 0.628125, shelfY: 0.607031, max: 3 },
    ],
    boxes: [
      {
        id: 'liv_cozy',
        label: '软装影音',
        spriteType: 'openWide',
        x: 0.27, y: 0.895, w: 0.22,
        items: ['throw_pillow', 'knit_blanket', 'sleeping_cat', 'vinyl_player', 'retro_radio', 'mini_speaker'],
      },
      {
        id: 'liv_decor',
        label: '墙饰绿植',
        spriteType: 'parcel',
        x: 0.72, y: 0.895, w: 0.19,
        items: ['sunflower_frame', 'wall_clock', 'cork_board', 'monstera_plant', 'succulent_pot', 'mushroom_lamp'],
      },
    ],
  },
  {
    id: 'kitchen',
    name: '阳光餐厨角落',
    shortName: '餐厨',
    bg: 'assets/bg/bg_kitchen.jpg',
    cam: { y0: 0.16, y1: 0.985 },
    sunOrigin: { x: 0.25, y: 0.40 },
    wallFloorY: 0.665,
    ledges: [
      { id: 'shelf_upper',  x0: 0.71,  x1: 0.995, y: 0.346, label: '墙搁板',   kind: 'shelf' },
      { id: 'shelf_lower',  x0: 0.71,  x1: 0.995, y: 0.404, label: '墙搁板',   kind: 'shelf' },
      { id: 'window_sill',  x0: 0.10,  x1: 0.39,  y: 0.512, label: '窗台',     kind: 'window' },
      { id: 'counter_top',  x0: 0.415, x1: 0.995, y: 0.526, label: '厨房台面', kind: 'counter' },
      { id: 'dining_table', x0: 0.15,  x1: 0.455, y: 0.592, label: '餐桌',     kind: 'dining_table' },
    ],
    zones: {
      wall:    { x0: 0.40, x1: 0.98, y0: 0.24, y1: 0.50 },
      window:  { x0: 0.08, x1: 0.41, y0: 0.29, y1: 0.53 },
      shelf:   { x0: 0.70, x1: 0.995,y0: 0.30, y1: 0.43 },
      counter: { x0: 0.41, x1: 0.995,y0: 0.47, y1: 0.55 },
      desk:    { x0: 0.14, x1: 0.46, y0: 0.55, y1: 0.62 },
      floor:   { x0: 0.02, x1: 0.98, y0: 0.66, y1: 0.96 },
    },
    sunbeam: { x0: 0.20, y0: 0.58, x1: 0.76, y1: 0.78 },
    drawers: [
      { id: 'kitchen_cabinet', label: '橱柜抽屉', style: 'drawer', openImg: 'assets/bg/open_kitchen.png', x0: 0.738889, y0: 0.529688, x1: 0.913889, y1: 0.584375, ix0: 0.751389, iy0: 0.534375, ix1: 0.901389, iy1: 0.548438, shelfY: 0.546094, max: 3 },
    ],
    boxes: [
      {
        id: 'kit_tea',
        label: '茶饮点心',
        spriteType: 'open',
        x: 0.27, y: 0.895, w: 0.21,
        items: ['teapot', 'teacup_saucer', 'coffee_mug', 'lemon_carafe', 'fruit_bowl', 'donut_plate'],
      },
      {
        id: 'kit_daily',
        label: '花艺日常',
        spriteType: 'openWide',
        x: 0.72, y: 0.895, w: 0.22,
        items: ['tulip_vase', 'scented_candle', 'alarm_clock', 'film_camera', 'woven_basket', 'mint_fan'],
      },
    ],
  },
];

function getRoomById(id) {
  for (const lv of LEVELS) {
    const found = lv.rooms.find((r) => r.id === id);
    if (found) return found;
  }
  return ROOMS[0];
}

// 第 2 关：2026 · 搬进新家（带全新手绘玄关 + 翻新鼠尾草绿卧室 + 暖杏小客厅）
const ROOMS_L2 = [
  {
    id: 'entryway',
    name: '晴朗玄关',
    shortName: '玄关',
    bg: 'assets/bg/bg_entryway.jpg',
    cam: { y0: 0.21, y1: 0.985 },
    sunOrigin: { x: 0.96, y: 0.36 },
    wallFloorY: 0.642,
    ledges: [
      { id: 'console_top', x0: 0.34,  x1: 0.655, y: 0.548, label: '玄关柜面', kind: 'shelf' },
      { id: 'bench_seat',  x0: 0.675, x1: 0.91,  y: 0.578, label: '换鞋凳面', kind: 'sofa' },
      { id: 'cubby_mid',   x0: 0.69,  x1: 0.895, y: 0.612, label: '鞋格',     kind: 'shoe_cubby' },
      { id: 'cubby_low',   x0: 0.69,  x1: 0.895, y: 0.642, label: '鞋格',     kind: 'shoe_cubby' },
      { id: 'peg_rail',    x0: 0.68,  x1: 0.86,  y: 0.398, label: '挂钩杆',   kind: 'hook' },
    ],
    zones: {
      wall:   { x0: 0.32, x1: 0.90, y0: 0.24, y1: 0.52 },
      window: { x0: 0.80, x1: 0.98, y0: 0.28, y1: 0.60 },
      shelf:  { x0: 0.33, x1: 0.66, y0: 0.50, y1: 0.64 },
      floor:  { x0: 0.04, x1: 0.96, y0: 0.64, y1: 0.96 },
    },
    sunbeam: { x0: 0.58, y0: 0.56, x1: 0.94, y1: 0.76 },
    drawers: [
      { id: 'shoe_cabinet', label: '玄关推拉门', style: 'sliding', openImg: 'assets/bg/open_entryway.png', x0: 0.344444, y0: 0.551563, x1: 0.644444, y1: 0.6375, ix0: 0.35, iy0: 0.554688, ix1: 0.494444, iy1: 0.634375, shelfY: 0.594531, max: 3 },
    ],
    boxes: [
      {
        id: 'ent_welcome',
        label: '玄关行囊',
        spriteType: 'open',
        x: 0.27, y: 0.895, w: 0.21,
        items: ['bear_slippers', 'tote_bag', 'straw_hat', 'woven_basket', 'wall_clock', 'cork_board'],
      },
      {
        id: 'ent_tea',
        label: '旧物随身',
        spriteType: 'parcel',
        x: 0.72, y: 0.895, w: 0.19,
        items: ['film_camera', 'lemon_carafe', 'fruit_bowl', 'mint_fan', 'alarm_clock', 'scented_candle'],
      },
    ],
  },
  {
    ...ROOMS[0],
    id: 'bedroom_s2',
    name: '鼠尾草卧室',
    shortName: '卧室',
    bg: 'assets/bg/bg_bedroom_s2.jpg',
    drawers: [
      { id: 'bedside_drawer_s2', label: '床头柜抽屉', style: 'drawer', openImg: 'assets/bg/open_bedroom.png', x0: 0.869444, y0: 0.625, x1: 0.952778, y1: 0.660938, ix0: 0.877778, iy0: 0.628906, ix1: 0.943056, iy1: 0.6375, shelfY: 0.635938, max: 3 },
    ],
    boxes: [
      {
        id: 's2_bed_1',
        label: '阅读时光',
        spriteType: 'openWide',
        x: 0.27, y: 0.895, w: 0.22,
        items: ['books_stack', 'books_upright', 'diary_open', 'desk_lamp', 'pencil_cup', 'laptop'],
      },
      {
        id: 's2_bed_2',
        label: '陪伴老友',
        spriteType: 'open',
        x: 0.72, y: 0.895, w: 0.21,
        items: ['teddy_bear', 'bunny_plush', 'folded_sweater', 'coffee_mug', 'succulent_pot', 'mushroom_lamp'],
      },
    ],
  },
  {
    ...ROOMS[1],
    id: 'living_s2',
    name: '暖杏小客厅',
    shortName: '客厅',
    bg: 'assets/bg/bg_living_s2.jpg',
    drawers: [
      { id: 'sideboard_door_s2', label: '边柜收纳门', style: 'door_left', openImg: 'assets/bg/open_living.png', x0: 0.738889, y0: 0.576563, x1: 0.877778, y1: 0.639063, ix0: 0.779167, iy0: 0.582031, ix1: 0.872222, iy1: 0.628125, shelfY: 0.607031, max: 3 },
    ],
    boxes: [
      {
        id: 's2_liv_1',
        label: '午后影音',
        spriteType: 'openWide',
        x: 0.27, y: 0.895, w: 0.22,
        items: ['throw_pillow', 'knit_blanket', 'sleeping_cat', 'vinyl_player', 'retro_radio', 'mini_speaker'],
      },
      {
        id: 's2_liv_2',
        label: '花与茶点',
        spriteType: 'open',
        x: 0.72, y: 0.895, w: 0.21,
        items: ['sunflower_frame', 'monstera_plant', 'tulip_vase', 'teapot', 'teacup_saucer', 'donut_plate'],
      },
    ],
  },
];

const LEVELS = [
  {
    id: 'lv1',
    year: '2024',
    title: '第一间小窝',
    subtitle: '阳光卧室 · 暖光客厅 · 餐厨角落',
    rooms: ROOMS,
  },
  {
    id: 'lv2',
    year: '2026',
    title: '搬进新家（翻新季）',
    subtitle: '晴朗玄关 · 鼠尾草卧室 · 暖杏客厅',
    rooms: ROOMS_L2,
  },
];

// 可作为叠放底座的平坦物品 & 可以放上去的小件（实现真正的立体叠放！）
const STACK_BASES = new Set(['books_stack', 'knit_blanket', 'folded_sweater', 'throw_pillow', 'woven_basket', 'laptop']);
const STACK_TOPS = new Set([
  'coffee_mug', 'teacup_saucer', 'scented_candle', 'sleeping_cat', 'teddy_bear',
  'bunny_plush', 'alarm_clock', 'film_camera', 'succulent_pot', 'donut_plate',
  'pencil_cup', 'diary_open', 'mini_speaker', 'mushroom_lamp',
]);

function getLevelById(id) {
  return LEVELS.find((l) => l.id === id) || LEVELS[0];
}

module.exports = {
  BOX_SPRITES,
  ITEM_CATALOG,
  ROOMS,
  ROOMS_L2,
  LEVELS,
  STACK_BASES,
  STACK_TOPS,
  getRoomById,
  getLevelById,
};
