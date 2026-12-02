// =====================================================================
// sketch.js：p5.js 主迴圈（全域模式）
// 負責：攝影機（滑鼠上下改俯角 15°～50°、左鍵拖曳旋轉、滾輪縮放）、
//       玩家角色設定、方向鍵／點地面移動、碰撞、六題數學題、
//       左上角進度、名牌與對話泡泡、多人連線（老師的 mp.js）、聊天室、排行榜
// =====================================================================

/* ---------- 一、多人連線設定（全班一樣，不要改） ---------- */
const SERVER_URL = 'https://cfchen58.synology.me:3443';              // 老師的全班共用伺服器
const ROOM = new URLSearchParams(location.search).get('room') || '';  // 房間：留空＝自動用自己的 GitHub 帳號；網址加 ?room=名稱 可和別組一起玩
const MP_OK = typeof MP !== 'undefined';                              // mp.js 有沒有載入成功（沒載到就單人玩）

/* ---------- 二、六個角色預設（look 0～5，伺服器只認這六種編號） ---------- */
const LOOKS = [
  { name: '橘衣', shirt: '#e8743b', hair: '#3b2a20', hat: false, bag: false, pet: false },
  { name: '藍衣', shirt: '#5b7bd5', hair: '#111111', hat: true, bag: false, pet: false },
  { name: '綠衣', shirt: '#5fbf6a', hair: '#7a4a2a', hat: false, bag: true, pet: false },
  { name: '紫衣', shirt: '#9b6fc9', hair: '#c9a06a', hat: false, bag: false, pet: true },
  { name: '紅衣', shirt: '#d23b3b', hair: '#222222', hat: true, bag: true, pet: false },
  { name: '黃衣', shirt: '#f2c230', hair: '#5a3a28', hat: false, bag: true, pet: true },
];
const hex = s => parseInt(String(s).replace('#', ''), 16) || 0;      // '#e8743b' → 0xe8743b
const toCfg = a => ({ shirt: hex(a.shirt), hair: hex(a.hair), hat: !!a.hat, bag: !!a.bag, pet: !!a.pet }); // 轉成 makeChibi 用的設定

/* ---------- 三、遊戲狀態 ---------- */
let me = { name: '', look: 0, ...LOOKS[0] };                          // 玩家自己的外觀與暱稱
let player = null;                                                    // 玩家公仔
let joined = false;                                                   // 是否已按「加入遊戲」
let moveTarget = null;                                                // 點地面後要走去的目標
const SPEED = 5;                                                      // 玩家走路速度（每秒單位）
const R = 0.35;                                                       // 玩家碰撞半徑
let camYaw = Math.PI / 4;                                             // 攝影機水平角度（右上方 45 度）
let camPitch = 35 * Math.PI / 180;                                    // 攝影機俯角（15°～50°）
let viewSize = 26;                                                    // 攝影機距離（滾輪縮放）
const camTarget = new THREE.Vector3(0, GROUND_Y, 0);                  // 攝影機看的點（平滑跟著角色）
let dragging = false, downX = 0, downY = 0, pressedOnScene = false;   // 滑鼠拖曳狀態
const marks = Array(6).fill('');                                      // 每題的記號：'' 未答、'✓' 答對、'✗' 答錯
let firstTry = 0;                                                     // 第一次就答對的題數
let activeSpot = null;                                                // 目前正在作答的題目地點
let finishShown = false;                                              // 完成訊息是否顯示過
let labelBoxes = [];                                                  // 題目標籤在螢幕上的位置（點標籤用）
const remotes = new Map();                                            // 其他玩家：id → { ch, name, look, n, done, tx, tz, tr, cfgKey }
const customLooks = new Map();                                        // 其他玩家用 MP.send 傳來的完整外觀
const bubbles = new Map();                                            // 對話泡泡：id → { text, until }
let myId = null;                                                      // 自己在伺服器上的 id
let onlineCount = 0;                                                  // 同房間線上人數
let lastIds = '';                                                     // 上一次的玩家名單（偵測有新人加入）

/* ---------- 四、p5.js：setup ---------- */
function setup() {
  const cv = createCanvas(windowWidth, windowHeight);                 // 透明畫布疊在 3D 畫面上
  cv.elt.addEventListener('contextmenu', e => e.preventDefault());    // 關掉右鍵選單
  textFont('Microsoft JhengHei');                                     // 中文字型
  buildSetupPanel();                                                  // 建立角色設定面板
  bindUI();                                                           // 綁定按鈕與聊天室
  rebuildPlayer();                                                    // 先放一個預設角色
  if (MP_OK) startMultiplayer(); else setNet('🔴 連不上老師的伺服器：先用單人模式玩'); // 有 mp.js 才連線
}

/* ---------- 五、p5.js：draw（每一幀） ---------- */
function draw() {
  const dt = Math.min(deltaTime / 1000, 0.05);                        // 這一幀經過幾秒（最多 0.05，切換分頁回來才不會暴衝）
  const t = millis() / 1000;                                          // 遊戲經過的秒數
  if (joined) updatePlayer(dt);                                       // 移動玩家
  updateNPCs(dt);                                                     // 移動路人
  updateRemotes(dt);                                                  // 移動其他玩家
  updateScenery(t);                                                   // 水波、噴泉、旗子
  updateCamera(dt);                                                   // 攝影機跟著角色
  renderer.render(scene, camera);                                     // 畫出 3D 場景
  clear();                                                            // p5 畫布清成透明
  drawQuizLabels();                                                   // 題目地點的白色膠囊標籤
  drawNameTags();                                                     // 每個玩家頭上的名牌與泡泡
  if (joined) drawProgress();                                         // 左上角答題進度
  drawHelp();                                                         // 左上角操作說明
}

/* ---------- 六、攝影機：俯角跟滑鼠上下（15°～50°）、左鍵拖曳旋轉、滾輪縮放 ---------- */
function updateCamera(dt) {
  if (mouseOnScene() && !dragging) {                                  // 滑鼠在場景上（不在面板上）才改俯角
    const want = map(constrain(mouseY, 0, height), 0, height, 50, 15) * Math.PI / 180; // 滑鼠越上面俯角越大
    camPitch += (want - camPitch) * Math.min(1, dt * 3);              // 平滑改變
  }
  const p = player ? player.position : new THREE.Vector3();           // 角色位置
  camTarget.lerp(new THREE.Vector3(p.x, GROUND_Y, p.z), Math.min(1, dt * 4)); // 攝影機目標慢慢追上角色
  const d = viewSize;                                                 // 距離
  camera.position.set(                                                // 用球座標算出攝影機位置
    camTarget.x + Math.sin(camYaw) * Math.cos(camPitch) * d,
    camTarget.y + Math.sin(camPitch) * d,
    camTarget.z + Math.cos(camYaw) * Math.cos(camPitch) * d);
  camera.lookAt(camTarget);                                           // 看向角色
  sun.position.set(camTarget.x + 15, 30, camTarget.z + 10);           // 太陽跟著角色，影子才不會被切掉
  sun.target.position.copy(camTarget);                                // 太陽照向角色
}
function mouseOnScene() {                                             // 滑鼠是不是在場景上（不是在面板上）
  const el = document.elementFromPoint(mouseX, mouseY);               // 滑鼠下面的元素
  return el && el.classList.contains('p5Canvas');                     // 是 p5 畫布才算
}
function mouseWheel(e) {                                              // 滾輪縮放
  if (!mouseOnScene()) return;                                        // 在面板上滾動不縮放
  viewSize = constrain(viewSize + e.delta * 0.02, 10, 60);            // 距離限制在 10～60
  return false;                                                       // 不要捲動網頁
}
function mousePressed(e) {                                            // 按下滑鼠
  pressedOnScene = e && e.target && e.target.classList && e.target.classList.contains('p5Canvas'); // 只處理按在場景上的
  dragging = false; downX = mouseX; downY = mouseY;                   // 記錄按下的位置
}
function mouseDragged() {                                             // 拖曳：旋轉攝影機
  if (!pressedOnScene || mouseButton !== LEFT) return;                // 只處理左鍵在場景上拖曳
  if (!dragging && dist(mouseX, mouseY, downX, downY) > 6) dragging = true; // 移動超過 6 像素才算拖曳
  if (dragging) camYaw -= movedX * 0.008;                             // 左右拖曳 → 繞著角色旋轉
}
function mouseReleased() {                                            // 放開滑鼠
  if (pressedOnScene && !dragging && mouseButton === LEFT && joined) clickScene(mouseX, mouseY); // 沒拖曳＝點一下
  dragging = false; pressedOnScene = false;                           // 重設
}

/* ---------- 七、點一下：先看有沒有點到標籤，再用 Raycaster 找地面 ---------- */
const raycaster = new THREE.Raycaster();                              // 射線
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND_Y); // 平台表面那一層的平面
function clickScene(mx, my) {
  for (const b of labelBoxes) {                                       // 先檢查題目標籤
    if (mx > b.x && mx < b.x + b.w && my > b.y && my < b.y + b.h) { moveTarget = { x: b.spot.x, z: b.spot.z }; return; } // 點到就走過去
  }
  const ndc = new THREE.Vector2(mx / width * 2 - 1, -(my / height) * 2 + 1); // 螢幕座標換成 -1～1
  raycaster.setFromCamera(ndc, camera);                               // 從攝影機射出射線
  const hit = new THREE.Vector3();                                    // 打到的點
  if (raycaster.ray.intersectPlane(groundPlane, hit) && onWalk(hit.x, hit.z)) moveTarget = { x: hit.x, z: hit.z }; // 點在平台或橋上才走
  else toast('那裡是水，走不過去喔 🌊');                               // 點到水面
}

/* ---------- 八、碰撞：只能站在平台與橋上，碰到樹、建築會沿邊滑過去 ---------- */
function onWalk(x, z) { return walkRects.some(r => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2); } // 在任何可走範圍內
function blocked(x, z) {                                              // 是否撞到障礙物
  if (blockRects.some(r => x > r.x1 - R && x < r.x2 + R && z > r.z1 - R && z < r.z2 + R)) return true; // 撞到方塊
  return blockCircles.some(c => Math.hypot(x - c.x, z - c.z) < c.r + R); // 撞到圓
}
const canStand = (x, z) => onWalk(x, z) && !blocked(x, z);            // 能不能站在這裡
function tryMove(dx, dz) {                                            // 嘗試移動，回傳實際有沒有移動
  const p = player.position;                                          // 目前位置
  if (canStand(p.x + dx, p.z + dz)) { p.x += dx; p.z += dz; return true; } // 直接走
  if (dx && canStand(p.x + dx, p.z)) { p.x += dx; return true; }      // 只走 x：沿牆滑
  if (dz && canStand(p.x, p.z + dz)) { p.z += dz; return true; }      // 只走 z：沿牆滑
  return false;                                                       // 完全被擋住
}

/* ---------- 九、移動玩家：方向鍵換算成攝影機的方向 ---------- */
function typing() { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); } // 正在打字就不要動
function updatePlayer(dt) {
  let ix = 0, iz = 0;                                                 // 鍵盤輸入（右、前）
  if (!typing()) {
    if (keyIsDown(LEFT_ARROW) || keyIsDown(65)) ix -= 1;              // ← 或 A
    if (keyIsDown(RIGHT_ARROW) || keyIsDown(68)) ix += 1;             // → 或 D
    if (keyIsDown(UP_ARROW) || keyIsDown(87)) iz += 1;                // ↑ 或 W
    if (keyIsDown(DOWN_ARROW) || keyIsDown(83)) iz -= 1;              // ↓ 或 S
  }
  let mx = 0, mz = 0;                                                 // 世界座標中的移動方向
  if (ix || iz) {                                                     // 有按方向鍵
    moveTarget = null;                                                // 取消點地面的目標
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);             // 畫面「上」對應的世界方向
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);              // 畫面「右」對應的世界方向
    mx = fx * iz + rx * ix; mz = fz * iz + rz * ix;                   // 合成方向
  } else if (moveTarget) {                                            // 點地面的目標
    mx = moveTarget.x - player.position.x; mz = moveTarget.z - player.position.z; // 指向目標
    if (Math.hypot(mx, mz) < 0.15) { moveTarget = null; mx = mz = 0; } // 到了就停
  }
  const len = Math.hypot(mx, mz);                                     // 方向長度
  let moving = false;                                                 // 這一幀有沒有走
  if (len > 0) {
    const step = Math.min(SPEED * dt, moveTarget && !(ix || iz) ? len : 99); // 不要走過頭
    moving = tryMove(mx / len * step, mz / len * step);               // 嘗試移動
    if (!moving) moveTarget = null;                                   // 卡住就放棄目標
    player.rotation.y += angleDiff(player.rotation.y, Math.atan2(mx, mz)) * Math.min(1, dt * 12); // 平滑轉向
  }
  animateWalk(player, moving ? 1 : 0, dt);                            // 走路動畫
  if (MP_OK) MP.move(player.position.x, player.position.z, player.rotation.y); // 回報位置（mp.js 會自動節流）
  checkSpots();                                                       // 檢查有沒有走進題目圓圈
}

/* ---------- 十、六題數學選擇題 ---------- */
function makeQuestion() {                                             // 隨機產生一題，回傳題目、答案、四個選項
  const r = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;    // a～b 的隨機整數
  let q, ans;                                                         // 題目與答案
  switch (r(0, 5)) {                                                  // 六種題型隨機選
    case 0: { const a = r(12, 89), b = r(12, 89); q = `${a} + ${b} = ?`; ans = a + b; break; }           // 二位數加法
    case 1: { const a = r(40, 99), b = r(11, a - 1); q = `${a} − ${b} = ?`; ans = a - b; break; }        // 二位數減法
    case 2: { const a = r(3, 12), b = r(3, 12); q = `${a} × ${b} = ?`; ans = a * b; break; }              // 九九乘法延伸
    case 3: { const b = r(2, 9), ans0 = r(3, 12); q = `${b * ans0} ÷ ${b} = ?`; ans = ans0; break; }     // 整除的除法
    case 4: { const a = r(2, 9), b = r(2, 9), c = r(1, 20); q = `${a} × ${b} + ${c} = ?`; ans = a * b + c; break; } // 先乘後加
    default: { const x = r(2, 15), a = r(2, 6), b = r(1, 20); q = `${a}x + ${b} = ${a * x + b}，x = ?`; ans = x; } // 一元一次方程式
  }
  const opts = new Set([ans]);                                        // 選項（不重複）
  while (opts.size < 4) { const w = ans + r(-10, 10); if (w !== ans && w >= 0) opts.add(w); } // 加入三個接近的錯誤答案
  return { q, ans, opts: shuffle([...opts]) };                        // 選項打亂順序
}
function checkSpots() {                                               // 每一幀檢查題目圓圈
  for (const s of QUIZ_SPOTS) {
    const inside = Math.hypot(player.position.x - s.x, player.position.z - s.z) < 1.3; // 有沒有站在圈裡
    if (!inside) { s.locked = false; if (activeSpot === s) closeQuiz(); continue; } // 離開圓圈：解除鎖定、關掉題目
    if (marks[s.id] === '✓' || s.locked || activeSpot) continue;      // 已答對、答錯後還沒離開、正在作答 → 不出題
    openQuiz(s);                                                      // 出一題
  }
}
function openQuiz(s) {
  activeSpot = s; s.q = makeQuestion();                               // 記住目前的題目
  s.tries = (s.tries || 0) + 1;                                       // 這個地點第幾次作答
  select('#quizTitle').html(`第 ${s.id + 1} 題・${s.name}`);          // 題號與地點
  select('#quizQ').html(s.q.q);                                       // 題目
  const box = select('#quizOpts'); box.html('');                      // 清空選項
  s.q.opts.forEach((v, i) => {                                        // 四個選項按鈕
    const b = createButton(`${'ABCD'[i]}. ${v}`); b.parent(box);      // 建立按鈕
    b.mousePressed(() => answer(s, v));                               // 按下就作答
  });
  select('#quiz').removeClass('hidden');                              // 顯示題目
}
function closeQuiz() { activeSpot = null; select('#quiz').addClass('hidden'); } // 關掉題目面板
function answer(s, v) {
  if (v === s.q.ans) {                                                // 答對
    marks[s.id] = '✓'; setSpotSolved(s, true);                        // 打勾、圓圈變實心
    if (s.tries === 1) firstTry++;                                    // 第一次就答對
    const n = solvedCount();                                          // 已答對幾題
    toast(`⭕ 答對了！（${n}/6）`);                                     // 提示
    if (MP_OK) MP.progress(n, firstTry);                              // 回報進度給伺服器（排行榜）
    if (n === 6 && !finishShown) { finishShown = true; setTimeout(() => toast('🏁 恭喜！六題全部答對！'), 1200); } // 全部完成
  } else {                                                            // 答錯
    marks[s.id] = '✗'; s.locked = true;                               // 打叉，題目鎖住
    toast(`❌ 答錯了，答案是 ${s.q.ans}。離開圓圈再回來會出新題目`);     // 提示
  }
  closeQuiz();                                                        // 題目消失
}
const solvedCount = () => marks.filter(m => m === '✓').length;        // 答對題數

/* ---------- 十一、p5 畫的介面：題目標籤、名牌、泡泡、進度 ---------- */
function toScreen(x, y, z) {                                          // 3D 座標 → 螢幕座標
  const v = new THREE.Vector3(x, y, z).project(camera);               // 投影成 -1～1
  return { x: (v.x + 1) / 2 * width, y: (1 - v.y) / 2 * height, ok: v.z < 1 }; // 換算成像素
}
function pill(txt, x, y, bg, fg, size = 13) {                         // 畫一個膠囊標籤（中心在 x,y）
  textSize(size); const w = textWidth(txt) + 20, h = size + 12;       // 依文字算寬高
  noStroke(); fill(0, 40); rect(x - w / 2 + 2, y - h / 2 + 3, w, h, h / 2); // 陰影
  fill(bg); rect(x - w / 2, y - h / 2, w, h, h / 2);                  // 膠囊底色
  fill(fg); textAlign(CENTER, CENTER); text(txt, x, y + 1);           // 文字
  return { x: x - w / 2, y: y - h / 2, w, h };                        // 回傳範圍
}
function drawQuizLabels() {
  labelBoxes = [];                                                    // 每幀重新記錄
  for (const s of QUIZ_SPOTS) {
    const p = toScreen(s.x, GROUND_Y + 2.2, s.z); if (!p.ok) continue; // 圓圈上方
    const m = marks[s.id];                                            // 這題的記號
    const b = pill(`${s.id + 1} ${s.name}${m ? ' ' + m : ''}`, p.x, p.y, m === '✓' ? color(232, 116, 59) : 255, m === '✓' ? 255 : color(45, 52, 64)); // 答對變橘底白字
    b.spot = s; labelBoxes.push(b);                                   // 記住範圍（點標籤用）
  }
}
function drawNameTags() {
  const now = millis();                                               // 現在時間
  const list = [];                                                    // 要畫名牌的角色
  if (joined && player) list.push({ ch: player, name: me.name, n: solvedCount(), id: myId ?? 'me', mine: true }); // 自己
  remotes.forEach((r, id) => list.push({ ch: r.ch, name: r.name, n: r.n, id, done: r.done })); // 其他人
  for (const it of list) {
    const p = toScreen(it.ch.position.x, it.ch.position.y + 2.5, it.ch.position.z); if (!p.ok) continue; // 頭頂上方
    pill(`${it.done || it.n === 6 ? '🏁 ' : ''}${it.name}  ${it.n}/6`, p.x, p.y, it.mine ? color(232, 116, 59) : color(45, 52, 64, 220), 255, 12); // 名牌
    const bb = it.id != null && bubbles.get(it.id);                   // 這個人有沒有在說話
    if (bb && bb.until > now) {                                       // 泡泡顯示 5 秒
      textSize(14); const w = Math.min(textWidth(bb.text) + 24, 240), h = 30; // 泡泡大小
      fill(255); stroke(45, 52, 64, 60); rect(p.x - w / 2, p.y - 52, w, h, 12); // 白色泡泡
      noStroke(); triangle(p.x - 6, p.y - 23, p.x + 6, p.y - 23, p.x, p.y - 15); // 泡泡尖角
      fill(45, 52, 64); textAlign(CENTER, CENTER); text(bb.text.length > 16 ? bb.text.slice(0, 16) + '…' : bb.text, p.x, p.y - 37); // 文字
    }
  }
}
function drawProgress() {                                             // 左上角：六格打勾進度
  noStroke(); fill(255, 240); rect(16, 16, 270, 78, 14);             // 白色底板
  fill(45, 52, 64); textAlign(LEFT, TOP); textSize(15); text(`📝 數學挑戰 ${solvedCount()}/6`, 30, 26); // 標題
  for (let i = 0; i < 6; i++) {                                       // 六個格子
    const x = 30 + i * 40, y = 52, m = marks[i];                      // 格子位置
    fill(m === '✓' ? color(232, 116, 59) : m === '✗' ? color(250, 225, 225) : 238); rect(x, y, 32, 32, 8); // 格子底色
    fill(m === '✓' ? 255 : m === '✗' ? color(210, 59, 59) : 170); textAlign(CENTER, CENTER); textSize(m ? 20 : 13); text(m || i + 1, x + 16, y + 17); // ✓、✗ 或題號
  }
  if (solvedCount() === 6) {                                          // 全部完成的訊息
    fill(255, 241, 194); rect(16, 100, 270, 34, 10);                  // 黃色底
    fill(45, 52, 64); textSize(15); textAlign(CENTER, CENTER); text('🎉 全部答對！看看右上角排名', 151, 117); // 完成文字
  }
}
function drawHelp() {                                                 // 操作說明
  if (!joined) return;                                                // 還沒加入不顯示
  const y = solvedCount() === 6 ? 142 : 102;                          // 放在進度下方
  fill(255, 200); noStroke(); rect(16, y, 270, 46, 10);              // 半透明底
  fill(80); textSize(11.5); textAlign(LEFT, TOP);                     // 小字
  text('方向鍵／WASD 走路・點地面或標籤走過去\n滑鼠上下改俯角・左鍵拖曳旋轉・滾輪縮放', 26, y + 8); // 說明文字
}

/* ---------- 十二、角色設定面板 ---------- */
function buildSetupPanel() {
  const box = select('#looks');                                       // 六個預設按鈕放這裡
  LOOKS.forEach((L, i) => {
    const b = createButton(`${i}<br>${L.name}`); b.parent(box);       // 建立按鈕
    b.style('background', L.shirt);                                   // 按鈕顏色＝上衣顏色
    b.mousePressed(() => applyLook(i));                               // 按下套用這個預設
  });
  const saved = JSON.parse(localStorage.getItem('islandMe') || 'null'); // 上次的設定
  if (saved) { me = Object.assign(me, saved); select('#nick').value(me.name); } // 載回來
  fillForm();                                                         // 把設定填進表單
  ['#shirt', '#hair', '#hat', '#bag', '#pet'].forEach(id => select(id).elt.addEventListener('input', () => { readForm(); rebuildPlayer(); })); // 改了就即時預覽
}
function applyLook(i) { const n = me.name; me = { ...me, ...LOOKS[i], look: i, name: n }; fillForm(); rebuildPlayer(); } // 套用預設
function fillForm() {                                                 // 設定 → 表單
  select('#shirt').value(me.shirt); select('#hair').value(me.hair);   // 顏色
  ['hat', 'bag', 'pet'].forEach(k => select('#' + k).elt.checked = !!me[k]); // 勾選
  selectAll('#looks button').forEach((b, i) => i === me.look ? b.addClass('on') : b.removeClass('on')); // 標示目前預設
}
function readForm() {                                                 // 表單 → 設定
  me.shirt = select('#shirt').value(); me.hair = select('#hair').value(); // 顏色
  ['hat', 'bag', 'pet'].forEach(k => me[k] = select('#' + k).elt.checked); // 勾選
}
function rebuildPlayer() {                                            // 依設定重新做玩家公仔
  const old = player;                                                 // 舊的角色
  player = makeChibi(toCfg(me)); scene.add(player);                   // 新的角色
  if (old) { player.position.copy(old.position); player.rotation.y = old.rotation.y; disposeChibi(old); } // 保留位置
  else player.position.set(0, GROUND_Y, 3);                           // 第一次放在廣場
  if (player.userData.pet) player.userData.pet.position.copy(player.position); // 寵物放在旁邊
}
function joinGame() {
  readForm();                                                         // 讀取表單
  const nick = select('#nick').value().trim().slice(0, 12);           // 暱稱最多 12 字
  if (!nick) { toast('請先輸入暱稱 ✏️'); select('#nick').elt.focus(); return; } // 沒輸入暱稱
  const renamed = joined && nick !== me.name;                         // 是不是換了暱稱
  me.name = nick; localStorage.setItem('islandMe', JSON.stringify(me)); // 存起來，下次不用重打
  rebuildPlayer();                                                    // 更新角色
  select('#setup').addClass('hidden');                                // 關掉設定面板
  ['#rank', '#chat', '#tools'].forEach(id => select(id).removeClass('hidden')); // 顯示排行榜、聊天室、工具列
  if (MP_OK) {
    if (!joined) MP.connect(SERVER_URL, { name: me.name, look: me.look, room: ROOM }); // 第一次：連線加入
    else if (renamed) MP.rename(me.name);                             // 換暱稱：重新加入
    else sendMyLook();                                                // 只換衣服：告訴大家
  } else { addChat({ sys: true, text: '目前是單人模式（連不上伺服器）' }); select('#rankList').html('<li>單人模式：不列入排行</li>'); } // 單人模式提示
  joined = true;                                                      // 已加入
  select('#joinBtn').html('更新角色');                                 // 之後按鈕變成「更新角色」
}

/* ---------- 十三、多人連線（全部使用老師的 mp.js） ---------- */
function setNet(t) { select('#netState').html(t); }                   // 顯示連線狀態
function startMultiplayer() {
  setNet('🟡 準備連線到老師的伺服器（按「加入遊戲」後連線）');           // 還沒按加入
  MP.on('status', (s, txt) => {                                       // 連線狀態改變
    const icon = { connecting: '🟡', online: '🟢', offline: '🔴', error: '🔴' }[s] || '⚪'; // 狀態燈號
    setNet(`${icon} ${txt || s}`);                                    // 設定面板顯示
    select('#online').html(s === 'online' ? `線上 ${onlineCount} 人` : `${icon} ${s === 'error' ? '單人模式' : txt}`); // 排行榜顯示
  });
  MP.on('welcome', info => {                                          // 加入成功
    myId = info.id; me.name = info.name;                              // 伺服器可能幫暱稱加編號（小美2）
    if (Number.isFinite(info.x) && Number.isFinite(info.z) && canStand(info.x, info.z)) player.position.set(info.x, GROUND_Y, info.z); // 用伺服器安排的出生點
    MP.progress(solvedCount(), firstTry);                             // 回報目前進度
    sendMyLook();                                                     // 告訴大家我的完整外觀
    toast(`🟢 已連上伺服器，房間：${info.room}`);                        // 提示
  });
  MP.on('players', list => syncRemotes(list));                        // 同房間的玩家名單與位置
  MP.on('chat', msg => addChat(msg));                                 // 聊天訊息
  MP.on('rank', data => drawRank(data));                              // 排行榜
  MP.onMessage('look', (data, from) => {                              // 別人傳來的完整外觀
    const id = from && typeof from === 'object' ? from.id : from;     // 送的人的 id
    if (!data || id == null || id === myId) return;                   // 自己的不用管
    customLooks.set(id, { shirt: String(data.shirt).slice(0, 7), hair: String(data.hair).slice(0, 7), hat: !!data.hat, bag: !!data.bag, pet: !!data.pet }); // 檢查後存起來
  });
}
function sendMyLook() { if (MP_OK) MP.send('look', { shirt: me.shirt, hair: me.hair, hat: me.hat, bag: me.bag, pet: me.pet }); } // 送出自己的外觀
function syncRemotes(list) {
  if (!Array.isArray(list)) return;                                   // 資料格式不對
  onlineCount = list.length;                                          // 線上人數
  select('#online').html(`線上 ${onlineCount} 人`);                     // 更新顯示
  const seen = new Set();                                             // 這次名單裡有誰
  for (const p of list) {
    if (!p || p.me || p.id === myId) continue;                        // 跳過自己
    seen.add(p.id);                                                   // 記錄
    let r = remotes.get(p.id);                                        // 找舊資料
    if (!r) { r = { ch: null, cfgKey: '', tx: p.x, tz: p.z, tr: p.r }; remotes.set(p.id, r); } // 新來的人
    Object.assign(r, { name: p.name || '玩家', look: Math.abs(p.look | 0) % 6, n: p.n | 0, done: !!p.done, tx: p.x, tz: p.z, tr: p.r || 0 }); // 更新目標位置與資料
  }
  remotes.forEach((r, id) => { if (!seen.has(id)) { if (r.ch) disposeChibi(r.ch); remotes.delete(id); customLooks.delete(id); } }); // 離開的人移除
  const ids = [...seen].sort().join(',');                             // 目前名單
  if (ids !== lastIds) { const grew = seen.size && ids.length >= lastIds.length; lastIds = ids; if (grew) setTimeout(sendMyLook, 400); } // 有新人：再送一次外觀給他
}
function updateRemotes(dt) {
  remotes.forEach((r, id) => {
    const look = customLooks.get(id) || LOOKS[r.look];                // 完整外觀，沒有就用預設
    const key = JSON.stringify(look);                                 // 外觀有沒有變
    if (!r.ch || r.cfgKey !== key) {                                  // 第一次或換了衣服：重做公仔
      const old = r.ch; r.ch = makeChibi(toCfg(look)); scene.add(r.ch); r.cfgKey = key; // 新公仔
      if (old) { r.ch.position.copy(old.position); disposeChibi(old); } else r.ch.position.set(r.tx || 0, GROUND_Y, r.tz || 0); // 保留位置
      if (r.ch.userData.pet) r.ch.userData.pet.position.copy(r.ch.position); // 寵物跟著
    }
    const p = r.ch.position, dx = (r.tx || 0) - p.x, dz = (r.tz || 0) - p.z, d = Math.hypot(dx, dz); // 和目標的距離
    if (d > 8) p.set(r.tx, GROUND_Y, r.tz);                           // 太遠直接跳過去
    else { p.x += dx * Math.min(1, dt * 10); p.z += dz * Math.min(1, dt * 10); } // 平滑移動
    r.ch.rotation.y += angleDiff(r.ch.rotation.y, r.tr) * Math.min(1, dt * 10); // 平滑轉向
    animateWalk(r.ch, d > 0.03 ? 1 : 0, dt);                          // 有在動就擺手擺腳
  });
}
function drawRank(data) {                                             // 右上角排行榜
  const ol = select('#rankList'); ol.html('');                        // 清空
  if (!Array.isArray(data) || !data.length) { ol.html('<li>還沒有人加入</li>'); return; } // 沒資料
  data.slice(0, 20).forEach((e, i) => {
    const li = createElement('li'); li.parent(ol);                    // 一行
    const nm = String(e.name || '玩家').replace(/[<>]/g, '');         // 名字（去掉 < >）
    const sec = Number.isFinite(e.used) ? ` ${Math.floor(e.used / 60000)}:${String(Math.floor(e.used / 1000) % 60).padStart(2, '0')}` : ''; // 用時（分:秒）
    li.html(e.done ? `<span>🏁 ${e.rank || i + 1}. ${nm}</span><span>6/6${sec}</span>` : `<span>${nm}</span><span>${e.n | 0}/6 進行中</span>`); // 完成的人顯示名次與用時
    if (e.done) li.addClass('done');                                  // 完成的人底色變黃
    if (e.id === myId || nm === me.name) li.addClass('me');           // 自己加外框
  });
}

/* ---------- 十四、聊天室 ---------- */
function addChat(msg) {
  if (!msg) return;                                                   // 沒資料
  const log = select('#chatLog');                                     // 聊天紀錄
  const div = createDiv(''); div.parent(log);                         // 一行
  const txt = String(msg.text || '');                                 // 內容
  const fresh = !msg.t || Date.now() - msg.t < 5000;                  // 是不是剛剛發生的（加入時收到的舊訊息不跳提示、不冒泡泡）
  if (msg.sys) { div.addClass('sys'); div.elt.textContent = '📢 ' + txt; if (fresh) toast(txt); } // 系統訊息：灰字＋上方提示
  else {
    const b = document.createElement('b'); b.textContent = (msg.name || '玩家') + '：'; // 名字
    div.elt.append(b, document.createTextNode(txt));                  // 用 textContent，避免被插入網頁程式碼
    const who = msg.id != null ? msg.id : [...remotes.entries()].find(([, r]) => r.name === msg.name)?.[0] ?? (msg.name === me.name ? (myId ?? 'me') : null); // 找出是誰說的
    if (who != null && fresh) bubbles.set(who, { text: txt, until: millis() + 5000 }); // 頭上冒泡泡 5 秒
  }
  log.elt.scrollTop = log.elt.scrollHeight;                           // 捲到最下面
}
function bindUI() {
  select('#joinBtn').mousePressed(joinGame);                          // 加入遊戲
  select('#nick').elt.addEventListener('keydown', e => { if (e.key === 'Enter') joinGame(); }); // 暱稱按 Enter 也能加入
  select('#dressBtn').mousePressed(() => { fillForm(); select('#setup').removeClass('hidden'); }); // 換裝
  select('#nightBtn').mousePressed(() => { setNight(!isNight); select('#nightBtn').html(isNight ? '☀️ 白天' : '🌙 夜晚'); }); // 白天／夜晚
  const input = select('#chatInput').elt;                             // 聊天輸入框
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {                                          // Enter 送出
      const t = input.value.trim(); input.value = '';                 // 取出文字並清空
      if (t) { if (MP_OK && MP.joined) MP.chat(t); else { addChat({ name: me.name, text: t, id: myId }); } } // 有連線送給大家，沒連線只顯示自己
      input.blur();                                                   // 離開輸入框，角色可以走
    } else if (e.key === 'Escape') input.blur();                      // Esc 離開
    e.stopPropagation();                                              // 打字時不要觸發 p5 的按鍵
  });
}
function keyPressed() {                                               // p5：按下按鍵
  if (key === 'Enter' && joined && !typing()) { select('#chatInput').elt.focus(); return false; } // Enter 開始打字
}

/* ---------- 十五、小工具 ---------- */
let toastTimer = 0;                                                   // 提示計時器
function toast(t) {                                                   // 畫面上方跳出提示
  const el = select('#toast').elt; el.textContent = t; el.classList.add('show'); // 顯示
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600); // 2.6 秒後收起
}
function windowResized() {                                            // 視窗大小改變
  resizeCanvas(windowWidth, windowHeight);                            // p5 畫布
  renderer.setSize(windowWidth, windowHeight);                        // three.js 畫布
  camera.aspect = windowWidth / windowHeight; camera.updateProjectionMatrix(); // 攝影機比例
}
