// =====================================================================
// scene.js：3D 場景（three.js）
// 負責：調色盤、攝影機、燈光、水面、3 塊平台、橋、樹、長椅、路燈、建築、
//       公仔角色 makeChibi()、寵物、腳踏車、路人、六個題目圓圈
// 主迴圈、操作、題目與多人連線都寫在 sketch.js
// =====================================================================

/* ---------- 一、調色盤：整座小鎮只用這幾個顏色，風格才會統一 ---------- */
const C = {
  water: 0x8fd3e0,                                   // 水面淡藍色
  base: 0xb9b4aa,                                    // 平台本體灰色
  orange: 0xe8743b,                                  // 重點色：題目圓圈、屋頂
  yellow: 0xf2c230,                                  // 橋的欄杆
  dark: 0x4a4f57,                                    // 深灰：橋面、椅腳、輪子
  cream: 0xf3ead8,                                   // 米白：校舍牆面
  glass: 0xa8d8ef,                                   // 淺藍：窗戶
  trunk: 0x8a5a3b,                                   // 樹幹咖啡色
  leaves: [0x9cc77a, 0x86b86a, 0xb3d68f],            // 三種綠色樹葉
  purple: [0xb48ad8, 0x9b6fc9, 0xc9a6e8],            // 三種紫色樹葉
  skin: 0xf6d2b4,                                    // 皮膚
  lamp: 0xfff1b0,                                    // 路燈燈泡
};

/* ---------- 二、three.js 基本三件套 ---------- */
const scene = new THREE.Scene();                                      // 建立場景
scene.background = new THREE.Color(C.water);                          // 背景和水面同色
scene.fog = new THREE.Fog(C.water, 70, 140);                          // 遠方淡出，看起來更柔和

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 400); // 透視攝影機（視角 40 度）

const renderer = new THREE.WebGLRenderer({ antialias: true });        // 開啟反鋸齒
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));                // 最多 2 倍解析度，避免太耗效能
renderer.setSize(innerWidth, innerHeight);                            // 畫布填滿視窗
renderer.shadowMap.enabled = true;                                    // 開啟陰影
renderer.shadowMap.type = THREE.PCFSoftShadowMap;                     // 柔和陰影
renderer.domElement.id = 'three';                                     // 給畫布 id，CSS 放在最底層
document.body.appendChild(renderer.domElement);                       // 把 3D 畫布放進網頁

/* ---------- 三、燈光 ---------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x7fa9b8, 0.85);     // 天空光＋地面反光，讓整體不會太暗
scene.add(hemi);                                                      // 加入場景
const sun = new THREE.DirectionalLight(0xffffff, 0.75);               // 太陽光：負責產生影子
sun.castShadow = true;                                                // 太陽會投射陰影
sun.shadow.mapSize.set(2048, 2048);                                   // 陰影貼圖解析度
const sc = sun.shadow.camera;                                         // 陰影攝影機
sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32;           // 陰影涵蓋範圍
sc.near = 1; sc.far = 120;                                            // 陰影深度範圍
sun.shadow.bias = -0.0005;                                            // 避免陰影出現條紋
sun.shadow.radius = 4;                                                // 陰影邊緣模糊程度
scene.add(sun, sun.target);                                           // 太陽和它照的目標都要加入場景

/* ---------- 四、萬用小工具：材質、方塊、圓柱、球 ---------- */
const matCache = {};                                                  // 同色材質只建一次
function mat(color) {                                                 // 取得某顏色的材質
  if (!matCache[color]) matCache[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }); // 低多邊形：平面著色
  return matCache[color];                                             // 回傳材質
}
function shadowed(m) { m.castShadow = true; m.receiveShadow = true; return m; } // 讓物體會投射也會接收陰影
function cube(w, h, d, color, x, y, z, parent = scene) {               // 方塊
  const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color))); // 建立方塊
  m.position.set(x, y, z); parent.add(m); return m;                   // 放好位置並加入
}
function cyl(rt, rb, h, color, x, y, z, parent = scene, seg = 8) {    // 圓柱（上半徑、下半徑、高）
  const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color))); // 建立圓柱
  m.position.set(x, y, z); parent.add(m); return m;                   // 放好位置並加入
}
function ball(r, color, x, y, z, parent = scene, detail = 0) {        // 多面體球（低多邊形）
  const m = shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat(color))); // 建立 20 面體
  m.position.set(x, y, z); parent.add(m); return m;                   // 放好位置並加入
}
function capsule(r, len, color, parent) {                             // 膠囊（手腳、身體用）
  return shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 8), mat(color))); // 建立膠囊
}

/* ---------- 五、用小畫布畫貼圖：地磚、草地、木板、黃黑斜條紋 ---------- */
function canvasTex(size, paint, rx = 1, ry = 1) {                     // 建立畫布貼圖
  const cv = document.createElement('canvas'); cv.width = cv.height = size; // 小畫布
  paint(cv.getContext('2d'), size);                                   // 呼叫畫圖函式
  const t = new THREE.CanvasTexture(cv);                              // 轉成 three.js 貼圖
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);     // 重複鋪滿
  return t;                                                           // 回傳貼圖
}
const TEX = {                                                         // 三種地面花紋
  plaza: g => { g.fillStyle = '#d9d3c7'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#c4bdb0'; g.lineWidth = 3; g.strokeRect(0, 0, 32, 32); g.strokeRect(32, 32, 32, 32); g.strokeRect(32, 0, 32, 32); g.strokeRect(0, 32, 32, 32); }, // 廣場地磚
  grass: g => { g.fillStyle = '#a6cf86'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#98c47a'; for (let i = 0; i < 40; i++) g.fillRect((i * 37) % 64, (i * 23) % 64, 3, 3); }, // 草地小點
  wood: g => { g.fillStyle = '#d8b48a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#c9a378'; for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 64, 2); }, // 木板地
};
function stripeTex(rx) {                                              // 黃黑斜條紋（平台側面）
  return canvasTex(64, g => {
    g.fillStyle = '#f2c230'; g.fillRect(0, 0, 64, 64);                // 黃底
    g.fillStyle = '#2d2d2d';                                          // 黑色條紋
    for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 16, 64); g.lineTo(i + 80, 0); g.lineTo(i + 64, 0); g.fill(); } // 畫斜條
  }, rx, 1);
}

/* ---------- 六、碰撞資料：sketch.js 用來判斷能不能走 ---------- */
const walkRects = [];                                                 // 可以站的範圍（平台、橋）
const blockRects = [];                                                // 擋路的方塊（建築、長椅）
const blockCircles = [];                                              // 擋路的圓（樹、路燈、噴泉）
const GROUND_Y = 1;                                                   // 平台表面的高度

/* ---------- 七、水面 ---------- */
const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: C.water, roughness: 0.6 })); // 大片水面
water.rotation.x = -Math.PI / 2; water.receiveShadow = true; scene.add(water); // 平放並接收影子
const ripples = [];                                                   // 水面上的小波紋
for (let i = 0; i < 40; i++) {                                        // 隨機放 40 條白色波紋
  const r = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })); // 細長白條
  r.rotation.x = -Math.PI / 2; r.position.set(Math.random() * 120 - 70, 0.02, Math.random() * 120 - 70); // 平放在水面
  r.userData.phase = Math.random() * 6; scene.add(r); ripples.push(r); // 每條有不同的閃爍節奏
}

/* ---------- 八、三塊方形平台 ---------- */
const PLATFORMS = [                                                   // 平台資料：中心、大小、名稱、地面
  { x: 0, z: 0, size: 18, name: '中央廣場', ground: 'plaza' },
  { x: -26, z: 0, size: 18, name: '紫色森林', ground: 'grass' },
  { x: 0, z: -26, size: 18, name: '數學學院', ground: 'wood' },
];
PLATFORMS.forEach(p => {                                              // 用迴圈建出每一塊平台
  const side = new THREE.MeshStandardMaterial({ map: stripeTex(p.size / 2), roughness: 0.9 }); // 側面：黃黑斜條紋
  const top = new THREE.MeshStandardMaterial({ map: canvasTex(64, TEX[p.ground], p.size / 3, p.size / 3), roughness: 0.95 }); // 上面：地面花紋
  const bottom = mat(C.base);                                         // 底面：灰色
  const m = new THREE.Mesh(new THREE.BoxGeometry(p.size, 2.2, p.size), [side, side, top, bottom, side, side]); // 六個面各用不同材質
  m.position.set(p.x, GROUND_Y - 1.1, p.z); m.receiveShadow = true; m.castShadow = true; scene.add(m); // 頂面剛好在 GROUND_Y
  const h = p.size / 2 - 0.4;                                         // 角色可走範圍（留一點邊）
  walkRects.push({ x1: p.x - h, x2: p.x + h, z1: p.z - h, z2: p.z + h }); // 記錄可走範圍
});

/* ---------- 九、橋：深灰橋面＋黃色欄杆 ---------- */
function makeBridge(x1, z1, x2, z2, width) {                          // 從 (x1,z1) 到 (x2,z2) 的橋
  const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);               // 橋是東西向還是南北向
  const len = alongX ? Math.abs(x2 - x1) : Math.abs(z2 - z1);         // 橋長
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;                       // 橋的中心
  cube(alongX ? len + 1 : width, 0.3, alongX ? width : len + 1, C.dark, cx, GROUND_Y - 0.15, cz); // 橋面
  for (const s of [-1, 1]) {                                          // 左右兩邊欄杆
    const ox = alongX ? 0 : s * (width / 2 - 0.1), oz = alongX ? s * (width / 2 - 0.1) : 0; // 欄杆偏移
    cube(alongX ? len + 1 : 0.12, 0.12, alongX ? 0.12 : len + 1, C.yellow, cx + ox, GROUND_Y + 0.85, cz + oz); // 上方橫桿
    for (let t = -len / 2; t <= len / 2 + 0.01; t += 1.5) {           // 每 1.5 單位一根直柱
      cube(0.14, 0.9, 0.14, C.yellow, cx + ox + (alongX ? t : 0), GROUND_Y + 0.45, cz + oz + (alongX ? 0 : t)); // 直柱
    }
  }
  const hw = width / 2 - 0.45;                                        // 可走寬度（不能穿過欄杆）
  walkRects.push(alongX ? { x1: Math.min(x1, x2) - 0.6, x2: Math.max(x1, x2) + 0.6, z1: cz - hw, z2: cz + hw } // 東西向橋的可走範圍
                        : { x1: cx - hw, x2: cx + hw, z1: Math.min(z1, z2) - 0.6, z2: Math.max(z1, z2) + 0.6 }); // 南北向橋的可走範圍
}
makeBridge(-9, 0, -17, 0, 4);                                         // 中央廣場 ↔ 紫色森林
makeBridge(0, -9, 0, -17, 4);                                         // 中央廣場 ↔ 數學學院

/* ---------- 十、低多邊形的樹、長椅、路燈 ---------- */
function makeTree(x, z, purple = false, s = 1) {                      // 樹：圓柱樹幹＋三顆大小不同的多面體球
  const g = new THREE.Group(); g.position.set(x, GROUND_Y, z); g.scale.setScalar(s); scene.add(g); // 樹的群組
  cyl(0.18, 0.26, 1.4, C.trunk, 0, 0.7, 0, g, 6);                    // 樹幹
  const cols = purple ? C.purple : C.leaves;                          // 綠樹或紫樹
  ball(1.0, cols[0], 0, 1.9, 0, g);                                   // 最大的一顆
  ball(0.75, cols[1], 0.55, 2.5, 0.2, g);                             // 中間的一顆
  ball(0.55, cols[2], -0.35, 2.85, -0.3, g);                          // 最小的一顆
  blockCircles.push({ x, z, r: 0.55 * s });                           // 樹幹擋路
  return g;                                                           // 回傳樹
}
function makeBench(x, z, rotY = 0) {                                  // 長椅
  const g = new THREE.Group(); g.position.set(x, GROUND_Y, z); g.rotation.y = rotY; scene.add(g); // 長椅群組
  cube(2, 0.12, 0.6, 0xc98a4b, 0, 0.5, 0, g);                          // 椅面
  cube(2, 0.5, 0.1, 0xc98a4b, 0, 0.85, -0.28, g);                      // 椅背
  for (const sx of [-0.85, 0.85]) cube(0.1, 0.5, 0.55, C.dark, sx, 0.25, 0, g); // 兩隻椅腳
  const along = Math.abs(Math.sin(rotY)) > 0.5;                       // 長椅是否轉了 90 度
  blockRects.push(along ? { x1: x - 0.45, x2: x + 0.45, z1: z - 1.1, z2: z + 1.1 } : { x1: x - 1.1, x2: x + 1.1, z1: z - 0.45, z2: z + 0.45 }); // 擋路範圍
}
const lampBulbs = [];                                                 // 記住燈泡，夜晚模式要讓它發光
function makeLamp(x, z) {                                             // 路燈
  const g = new THREE.Group(); g.position.set(x, GROUND_Y, z); scene.add(g); // 路燈群組
  cyl(0.08, 0.12, 3, C.dark, 0, 1.5, 0, g, 6);                        // 燈柱
  cube(0.5, 0.15, 0.5, C.dark, 0, 3.05, 0, g);                         // 燈罩
  const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshStandardMaterial({ color: C.lamp, emissive: 0x000000 })); // 燈泡
  bulb.position.y = 2.85; g.add(bulb); lampBulbs.push(bulb);          // 掛在燈罩下方
  const light = new THREE.PointLight(0xffd98a, 0, 9); light.position.y = 2.6; g.add(light); bulb.userData.light = light; // 夜晚才打開的點光源
  blockCircles.push({ x, z, r: 0.3 });                                // 燈柱擋路
}

/* ---------- 十一、各平台的擺設 ---------- */
// 中央廣場：噴泉、長椅、路燈、小商店
cyl(1.6, 1.8, 0.6, 0xcfd6dc, 0, GROUND_Y + 0.3, -5, scene, 10);      // 噴泉水池外圈
const fountainWater = cyl(1.35, 1.35, 0.05, 0x6fc3dd, 0, GROUND_Y + 0.6, -5, scene, 10); // 噴泉水面
cyl(0.25, 0.35, 1.4, 0xcfd6dc, 0, GROUND_Y + 1, -5, scene, 8);       // 噴泉中柱
const fountainTop = ball(0.35, 0x8fd3f0, 0, GROUND_Y + 1.9, -5);     // 噴出的水花
blockCircles.push({ x: 0, z: -5, r: 1.9 });                           // 噴泉擋路
cube(3, 2.2, 2.4, C.cream, 6, GROUND_Y + 1.1, -6);                    // 小商店牆面
cube(3.4, 0.3, 2.8, C.orange, 6, GROUND_Y + 2.35, -6);                // 小商店屋頂
cube(1.6, 0.8, 0.05, C.glass, 6, GROUND_Y + 1.3, -4.78);              // 小商店櫥窗
blockRects.push({ x1: 4.4, x2: 7.6, z1: -7.3, z2: -4.7 });            // 小商店擋路
makeBench(-6, 2, Math.PI / 2); makeBench(6.5, 1.5, -Math.PI / 2);    // 兩張長椅
[[-8, -8], [8, 8], [-8, 8], [8, -8.2]].forEach(([x, z]) => makeLamp(x, z)); // 四角路燈
makeTree(-6.5, -7.5, false, 0.9); makeTree(-3, 7.5, true, 0.8);      // 廣場上的兩棵樹

// 紫色森林：紫樹、綠樹、長椅、路燈
[[-32, -6, 1], [-30, 6.5, 0], [-21, -6.5, 1], [-33, 1, 0], [-25, 7, 1], [-29, -2, 1], [-20, 7.5, 0], [-33, -7, 0]]
  .forEach(([x, z, p], i) => makeTree(x, z, !!p, 0.8 + (i % 3) * 0.15)); // 八棵樹，有紫有綠、大小不同
makeBench(-25, -6.5, 0); makeLamp(-19, -3); makeLamp(-33, 4);         // 長椅與路燈

// 數學學院：校舍、旗桿、長椅、路燈
cube(11, 3.2, 4, C.cream, 0, GROUND_Y + 1.6, -31.5);                  // 校舍牆面
cube(11.6, 0.4, 4.6, C.orange, 0, GROUND_Y + 3.4, -31.5);             // 校舍屋頂
for (let i = -4; i <= 4; i += 2) cube(1.2, 0.9, 0.05, C.glass, i, GROUND_Y + 2, -29.48); // 一排窗戶
cube(1.4, 1.8, 0.05, 0x8a5a3b, 0, GROUND_Y + 0.9, -29.48);             // 校門
blockRects.push({ x1: -5.7, x2: 5.7, z1: -33.8, z2: -29.2 });         // 校舍擋路
cyl(0.06, 0.06, 4.5, 0xdddddd, 6.5, GROUND_Y + 2.25, -27.5, scene, 6); // 旗桿
const flag = cube(1.1, 0.7, 0.05, C.orange, 7.1, GROUND_Y + 4.1, -27.5); // 旗子
blockCircles.push({ x: 6.5, z: -27.5, r: 0.25 });                     // 旗桿擋路
makeBench(-6.5, -21, 0); makeLamp(-7.8, -18.5); makeLamp(7.8, -18.5); // 長椅與路燈
makeTree(7, -33, true, 0.8); makeTree(-7.5, -33, false, 0.8);         // 校舍兩旁的樹

/* ---------- 十二、六個題目圓圈（空心橘圈，答對變實心） ---------- */
const QUIZ_SPOTS = [                                                  // 題目地點：位置與名稱
  { x: -4.5, z: -0.5, name: '噴泉廣場' },
  { x: 5.5, z: 6.5, name: '巴士站牌' },
  { x: -25, z: -2.5, name: '紫色森林' },
  { x: -21.5, z: 3.5, name: '林間小徑' },
  { x: -4, z: -24.5, name: '學校操場' },
  { x: 4.5, z: -22.5, name: '圖書角落' },
];
QUIZ_SPOTS.forEach((s, i) => {                                        // 為每個地點建立圓圈
  s.id = i;                                                           // 題號（0～5）
  s.ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.3, 32), new THREE.MeshBasicMaterial({ color: C.orange, side: THREE.DoubleSide })); // 空心橘色圓圈
  s.ring.rotation.x = -Math.PI / 2; s.ring.position.set(s.x, GROUND_Y + 0.03, s.z); scene.add(s.ring); // 平放在地上
  s.disc = new THREE.Mesh(new THREE.CircleGeometry(1.3, 32), new THREE.MeshBasicMaterial({ color: C.orange })); // 答對後的實心圓
  s.disc.rotation.x = -Math.PI / 2; s.disc.position.set(s.x, GROUND_Y + 0.025, s.z); s.disc.visible = false; scene.add(s.disc); // 先藏起來
});
function setSpotSolved(s, ok) { s.disc.visible = ok; }                 // 切換空心／實心

/* ---------- 十三、公仔角色 makeChibi() ---------- */
// 頭：多面體球（直徑 0.76）；身體＋腿：高 1.14 → 頭身比 1 : 1.5
// 手腳都掛在「關節群組」上，轉動關節時手腳會以肩膀／髖部為中心前後擺動
function makeChibi(o = {}) {
  const cfg = Object.assign({ shirt: 0xe8743b, hair: 0x3b2a20, pants: 0x3b4a6b, hat: false, bag: false, pet: false }, o); // 預設外觀
  const g = new THREE.Group();                                        // 整個角色
  const body = new THREE.Group(); g.add(body);                        // 身體群組（走路時會上下晃）
  const torso = capsule(0.3, 0.2, cfg.shirt); torso.position.y = 0.74; body.add(torso); // 身體：膠囊（上衣顏色）
  const head = shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), mat(C.skin))); // 頭：多面體球
  head.position.y = 1.52; body.add(head);                             // 放在身體上方
  const hair = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.41, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(cfg.hair))); // 頭髮：半顆球
  hair.position.set(0, 1.55, -0.03); hair.rotation.x = -0.25; body.add(hair); // 蓋在頭頂偏後面
  for (const sx of [-0.13, 0.13]) {                                   // 兩隻眼睛
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), mat(0x222222)); eye.position.set(sx, 1.52, 0.35); body.add(eye); // 黑色小球
  }
  if (cfg.hat) {                                                      // 戴帽子
    cyl(0.44, 0.44, 0.05, 0xf2c230, 0, 1.82, 0.05, body, 12);         // 帽沿
    cyl(0.3, 0.36, 0.3, 0xf2c230, 0, 1.96, 0, body, 12);              // 帽身
  }
  if (cfg.bag) {                                                      // 背背包
    cube(0.46, 0.5, 0.22, 0x5b7bd5, 0, 0.82, -0.36, body);             // 背包本體
    cube(0.36, 0.18, 0.06, 0x4566c0, 0, 0.7, -0.49, body);             // 前面的小口袋
  }
  const limb = (x, y, r, len, color) => {                             // 建立一個關節＋掛在下面的膠囊
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0); body.add(pivot); // 關節（肩膀或髖部）
    const m = capsule(r, len, color); m.position.y = -(len / 2 + r); pivot.add(m); // 膠囊往下掛，轉關節才會像擺手擺腳
    return pivot;                                                     // 回傳關節
  };
  const armL = limb(-0.38, 1.0, 0.09, 0.28, cfg.shirt);               // 左手（袖子同上衣色）
  const armR = limb(0.38, 1.0, 0.09, 0.28, cfg.shirt);                // 右手
  const legL = limb(-0.14, 0.46, 0.11, 0.22, cfg.pants);              // 左腳
  const legR = limb(0.14, 0.46, 0.11, 0.22, cfg.pants);               // 右腳
  armL.rotation.z = -0.08; armR.rotation.z = 0.08;                    // 手稍微張開
  g.userData = { cfg, body, armL, armR, legL, legR, phase: 0, pet: null }; // 記住關節，動畫時要用
  if (cfg.pet) g.userData.pet = makePet();                            // 帶寵物
  return g;                                                           // 回傳角色
}
function animateWalk(ch, speed, dt) {                                 // 走路動畫：speed 0 = 站著
  const u = ch.userData;                                              // 取出關節
  u.phase += dt * 10 * Math.min(speed, 1.2);                          // 走越快擺越快
  const k = Math.min(speed, 1);                                       // 擺動幅度（站著時慢慢回正）
  const sw = Math.sin(u.phase) * 0.7 * k;                             // 用 sin 產生來回值
  u.legL.rotation.x = sw; u.legR.rotation.x = -sw;                    // 左右腳相反
  u.armL.rotation.x = -sw * 0.8; u.armR.rotation.x = sw * 0.8;        // 手和同側腳相反
  u.body.position.y = Math.abs(Math.cos(u.phase)) * 0.06 * k;         // 走路時身體上下晃
  if (u.pet) followPet(u.pet, ch, dt);                                // 寵物跟著主人
}
function disposeChibi(ch) {                                           // 移除角色（含寵物）
  scene.remove(ch); if (ch.userData.pet) scene.remove(ch.userData.pet); // 從場景拿掉
}

/* ---------- 十四、寵物小狗 ---------- */
function makePet() {
  const g = new THREE.Group(); scene.add(g);                          // 小狗群組
  cube(0.5, 0.3, 0.75, 0xd9a066, 0, 0.35, 0, g);                       // 身體
  cube(0.36, 0.32, 0.34, 0xd9a066, 0, 0.58, 0.45, g);                  // 頭
  cube(0.1, 0.18, 0.08, 0x8a5a3b, -0.13, 0.8, 0.42, g); cube(0.1, 0.18, 0.08, 0x8a5a3b, 0.13, 0.8, 0.42, g); // 耳朵
  cube(0.08, 0.08, 0.08, 0x222222, 0, 0.56, 0.64, g);                  // 鼻子
  const tail = cube(0.08, 0.08, 0.3, 0x8a5a3b, 0, 0.5, -0.45, g); tail.rotation.x = -0.6; // 尾巴
  const legs = [[-0.17, 0.25], [0.17, 0.25], [-0.17, -0.25], [0.17, -0.25]].map(([x, z]) => cube(0.1, 0.25, 0.1, 0xc48a52, x, 0.12, z, g)); // 四隻腳
  g.userData = { tail, legs, t: 0 };                                  // 記住尾巴和腳
  return g;                                                           // 回傳小狗
}
function followPet(pet, owner, dt) {                                  // 小狗跟在主人右後方
  const a = owner.rotation.y;                                         // 主人面向
  const tx = owner.position.x - Math.sin(a) * 1.1 + Math.cos(a) * 0.7; // 目標位置 x
  const tz = owner.position.z - Math.cos(a) * 1.1 - Math.sin(a) * 0.7; // 目標位置 z
  const dx = tx - pet.position.x, dz = tz - pet.position.z, d = Math.hypot(dx, dz); // 和目標的距離
  if (d > 6) pet.position.set(tx, owner.position.y, tz);             // 太遠就直接跳過去
  else if (d > 0.05) { pet.position.x += dx * Math.min(1, dt * 4); pet.position.z += dz * Math.min(1, dt * 4); pet.rotation.y = Math.atan2(dx, dz); } // 慢慢追上
  pet.position.y = owner.position.y;                                  // 和主人同高
  const u = pet.userData; u.t += dt * (d > 0.2 ? 14 : 4);             // 有在跑就動快一點
  u.tail.rotation.y = Math.sin(u.t * 1.5) * 0.6;                      // 搖尾巴
  u.legs.forEach((l, i) => l.rotation.x = d > 0.2 ? Math.sin(u.t + (i % 2 ? Math.PI : 0)) * 0.6 : 0); // 跑步時擺腳
}

/* ---------- 十五、腳踏車 ---------- */
function makeBike(color) {
  const g = new THREE.Group(); scene.add(g);                          // 腳踏車群組（車頭朝 +z）
  const wheels = [];                                                  // 兩個輪子
  for (const z of [-0.65, 0.65]) {                                    // 前輪、後輪
    const w = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 6, 14), mat(C.dark))); // 輪胎：甜甜圈形狀
    w.rotation.y = Math.PI / 2; w.position.set(0, 0.42, z); g.add(w); wheels.push(w); // 立起來
  }
  const bar = (x1, y1, z1, x2, y2, z2) => {                           // 兩點之間畫一根車架
    const len = Math.hypot(x2 - x1, y2 - y1, z2 - z1);                // 長度
    const m = cyl(0.045, 0.045, len, color, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, g, 6); // 細圓柱
    m.lookAt(g.localToWorld(new THREE.Vector3(x2, y2, z2))); m.rotateX(Math.PI / 2); // 轉向對準終點
  };
  bar(0, 0.42, -0.65, 0, 0.95, -0.1); bar(0, 0.95, -0.1, 0, 1.05, 0.5); bar(0, 0.42, -0.65, 0, 0.45, 0.05); // 車架三根
  bar(0, 0.45, 0.05, 0, 0.95, -0.1); bar(0, 1.05, 0.5, 0, 0.42, 0.65); // 中柱與前叉
  cube(0.5, 0.06, 0.06, C.dark, 0, 1.12, 0.52, g);                     // 把手
  cube(0.22, 0.06, 0.3, 0x333333, 0, 1.0, -0.15, g);                   // 座墊
  g.userData.wheels = wheels;                                         // 記住輪子，騎的時候要轉
  return g;                                                           // 回傳腳踏車
}

/* ---------- 十六、路人：走路或騎腳踏車，從一個點到另一個點 ---------- */
const npcs = [];                                                      // 所有路人
function addWalker(points, cfg, speed = 1.6) {                        // 走路的路人
  const ch = makeChibi(cfg); scene.add(ch);                           // 建立公仔
  ch.position.set(points[0][0], GROUND_Y, points[0][1]);              // 放在第一個點
  npcs.push({ ch, points, i: 1, speed, wait: 0 });            // 加入路人清單
}
function addRider(points, cfg, color, speed = 4) {                    // 騎腳踏車的路人
  const bike = makeBike(color);                                       // 腳踏車
  const ch = makeChibi(cfg); bike.add(ch);                            // 人坐在車上
  ch.position.set(0, 0.32, -0.12);                                    // 坐在座墊上
  const u = ch.userData; u.legL.rotation.x = u.legR.rotation.x = -1.1; // 腳往前伸去踩踏板
  u.armL.rotation.x = u.armR.rotation.x = -1.1;                       // 手往前握把手
  bike.position.set(points[0][0], GROUND_Y, points[0][1]);            // 放在第一個點
  npcs.push({ ch: bike, rider: ch, points, i: 1, speed, wait: 0, bike: true }); // 加入路人清單
}
addWalker([[-3, 4], [3, 4], [3, -1], [-3, -1]], { shirt: 0x5fbf6a, hair: 0x222222, hat: true }); // 廣場散步的人
addWalker([[-30, -3], [-22, -3], [-22, 4], [-30, 4]], { shirt: 0xd23b3b, hair: 0x7a4a2a, bag: true, pet: true }); // 森林遛狗的人
addWalker([[-5, -20], [5, -20], [5, -25], [-5, -25]], { shirt: 0x5b7bd5, hair: 0x111111, bag: true }, 1.3); // 學校的學生
addWalker([[2, -12], [2, -7.5], [-2, -7.5], [-2, -12]], { shirt: 0xf2c230, hair: 0x3b2a20 }, 1.4); // 走過橋的人
addRider([[7.5, 7.5], [-7.5, 7.5], [-7.5, 0.5], [-24, 0.5], [-24, 7.5], [-31, 7.5], [-31, 0.5], [-24, 0.5], [-7.5, 0.5], [-7.5, 7.5]], { shirt: 0xffffff, hair: 0x222222, hat: true }, 0xd23b3b); // 從廣場騎到森林再騎回來
addRider([[-1, 3], [-1, -18], [7, -18], [7, -23], [-1, -23], [-1, -18]], { shirt: 0x9b6fc9, hair: 0xc9a06a }, 0x5b7bd5, 3.5); // 從廣場騎到學校

function updateNPCs(dt) {                                             // 每一幀移動路人
  for (const n of npcs) {
    if (n.wait > 0) { n.wait -= dt; if (!n.bike) animateWalk(n.ch, 0, dt); continue; } // 到點後停一下
    const [tx, tz] = n.points[n.i];                                   // 下一個目標點
    const dx = tx - n.ch.position.x, dz = tz - n.ch.position.z, d = Math.hypot(dx, dz); // 距離
    if (d < 0.1) {                                                    // 到了
      n.i = (n.i + 1) % n.points.length;                              // 換下一個點，最後一點之後回到第一點
      if (n.i === 1) n.wait = n.bike ? 0.3 : 1.2;                     // 繞完一圈就休息一下
      continue;                                                       // 下一個路人
    }
    const step = Math.min(d, n.speed * dt);                           // 這一幀走多遠
    n.ch.position.x += dx / d * step; n.ch.position.z += dz / d * step; // 往目標前進
    const want = Math.atan2(dx, dz);                                  // 想面向的角度
    n.ch.rotation.y += angleDiff(n.ch.rotation.y, want) * Math.min(1, dt * 8); // 平滑轉身
    if (n.bike) {                                                     // 腳踏車：轉輪子、踩踏板
      n.ch.userData.wheels.forEach(w => w.rotation.x += step / 0.4);  // 輪子轉動
      const u = n.rider.userData; u.phase += step * 3;                // 踩踏板的節奏
      u.legL.rotation.x = -1.1 + Math.sin(u.phase) * 0.35; u.legR.rotation.x = -1.1 - Math.sin(u.phase) * 0.35; // 兩腳交替
    } else animateWalk(n.ch, 1, dt);                                  // 走路動畫
  }
}
function angleDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; } // 兩個角度相差多少（-π～π）

/* ---------- 十七、環境動畫：水波、噴泉、旗子；白天／夜晚 ---------- */
function updateScenery(t) {
  ripples.forEach(r => r.material.opacity = 0.25 + 0.25 * Math.sin(t * 1.5 + r.userData.phase)); // 水波一閃一閃
  fountainTop.position.y = GROUND_Y + 1.9 + Math.sin(t * 4) * 0.12;   // 水花上下跳
  fountainTop.rotation.y = t;                                         // 水花旋轉
  flag.rotation.y = Math.sin(t * 3) * 0.25;                           // 旗子飄動
  QUIZ_SPOTS.forEach(s => { if (!s.disc.visible) s.ring.scale.setScalar(1 + Math.sin(t * 3 + s.id) * 0.05); }); // 還沒答對的圈會呼吸
}
let isNight = false;                                                  // 目前是不是夜晚
function setNight(on) {
  isNight = on;                                                       // 記錄狀態
  const bg = on ? 0x1d2b4a : C.water;                                 // 夜晚深藍、白天淡藍
  scene.background.setHex(bg); scene.fog.color.setHex(bg); water.material.color.setHex(on ? 0x2a3d63 : C.water); // 天空、霧、水面一起變
  hemi.intensity = on ? 0.3 : 0.85; sun.intensity = on ? 0.15 : 0.75; // 光線變暗
  lampBulbs.forEach(b => { b.material.emissive.setHex(on ? 0xffd27a : 0x000000); b.userData.light.intensity = on ? 1.2 : 0; }); // 路燈亮起來
}
