// 离线回放用的两个手写可玩小游戏。
// 作用有二：1) 没有 API key 时也能完整演示流程；2) 作为 ALEX_SYSTEM 的参考样例。
// 约束：纯 HTML/CSS/JS，零外部依赖，键盘 + 触屏都能玩。

export const SNAKE_GAME = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<title>霓虹贪吃蛇</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%}
  body{background:#0a0a12;color:#e8e8f0;font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
    display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;overflow:hidden;
    -webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
  .hud{width:100%;max-width:420px;display:flex;justify-content:space-between;align-items:baseline;font-size:13px;color:#8b8b9e}
  .hud b{color:#7c5cff;font-size:20px;font-variant-numeric:tabular-nums}
  .stage{position:relative;width:100%;max-width:420px;aspect-ratio:1/1}
  canvas{width:100%;height:100%;display:block;border-radius:16px;background:#101020;
    box-shadow:0 0 0 1px #24243a,0 20px 60px rgba(124,92,255,.15)}
  .overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;
    background:rgba(10,10,18,.86);border-radius:16px;text-align:center;padding:24px}
  .overlay h1{font-size:22px;letter-spacing:.5px;font-weight:600}
  .overlay p{font-size:12.5px;color:#8b8b9e;line-height:1.7}
  .btn{margin-top:8px;border:0;cursor:pointer;padding:11px 26px;border-radius:999px;font-size:14px;font-weight:600;color:#fff;background:#7c5cff}
  .btn:active{transform:scale(.97)}
  .hidden{display:none}
  .pad{display:grid;grid-template-columns:repeat(3,52px);gap:8px}
  .pad button{height:44px;border-radius:12px;border:1px solid #24243a;background:#16162a;color:#b8b8d0;font-size:17px;cursor:pointer}
  .pad button:active{background:#24243a}
  .sp{visibility:hidden}
</style>
</head>
<body>
  <div class="hud"><span>分数 <b id="score">0</b></span><span id="best">最高 0</span></div>
  <div class="stage">
    <canvas id="cv"></canvas>
    <div class="overlay" id="start">
      <h1>霓虹贪吃蛇</h1>
      <p>方向键 / WASD 控制<br />手机可滑动或点下方按钮</p>
      <button class="btn" id="go">开始游戏</button>
    </div>
    <div class="overlay hidden" id="over">
      <h1>游戏结束</h1>
      <p>本局得分 <b id="final">0</b></p>
      <button class="btn" id="again">再来一局</button>
    </div>
  </div>
  <div class="pad">
    <span class="sp"></span><button data-d="up">↑</button><span class="sp"></span>
    <button data-d="left">←</button><button data-d="down">↓</button><button data-d="right">→</button>
  </div>
<script>
(function () {
  var cv = document.getElementById('cv');
  var ctx = cv.getContext('2d');
  var N = 20, cell = 20, dpr = Math.min(window.devicePixelRatio || 1, 2);
  var snake, dir, nextDir, food, score, timer, alive, speed;

  function resize() {
    var w = cv.clientWidth || 400;
    cv.width = w * dpr;
    cv.height = w * dpr;
    cell = cv.width / N;
  }

  function placeFood() {
    do {
      food = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) };
    } while (snake.some(function (s) { return s.x === food.x && s.y === food.y; }));
  }

  function reset() {
    snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };
    score = 0;
    alive = true;
    speed = 130;
    placeFood();
    document.getElementById('score').textContent = '0';
  }

  function draw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#101020';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#7c5cff';
    ctx.shadowColor = '#7c5cff';
    ctx.shadowBlur = cell * 0.9;
    ctx.beginPath();
    ctx.arc((food.x + 0.5) * cell, (food.y + 0.5) * cell, cell * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    for (var i = snake.length - 1; i >= 0; i--) {
      var t = i / Math.max(snake.length, 1);
      ctx.fillStyle = i === 0 ? '#ffffff' : 'rgba(124,92,255,' + (0.95 - t * 0.6) + ')';
      var p = 1.5;
      ctx.fillRect(snake[i].x * cell + p, snake[i].y * cell + p, cell - p * 2, cell - p * 2);
    }
  }

  function die() {
    alive = false;
    clearInterval(timer);
    var best = score;
    try {
      best = Math.max(score, Number(localStorage.getItem('snake_best') || 0));
      localStorage.setItem('snake_best', String(best));
    } catch (e) {}
    document.getElementById('best').textContent = '最高 ' + best;
    document.getElementById('final').textContent = String(score);
    document.getElementById('over').classList.remove('hidden');
  }

  function step() {
    if (!alive) return;
    dir = nextDir;
    var head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N) { die(); return; }
    for (var i = 0; i < snake.length; i++) {
      if (snake[i].x === head.x && snake[i].y === head.y) { die(); return; }
    }
    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      score += 10;
      document.getElementById('score').textContent = String(score);
      placeFood();
      if (score % 50 === 0 && speed > 70) { speed -= 10; restartTimer(); }
    } else {
      snake.pop();
    }
    draw();
  }

  function restartTimer() {
    clearInterval(timer);
    timer = setInterval(step, speed);
  }

  function turn(x, y) {
    if (!alive) return;
    if (dir.x === -x && dir.y === -y) return;
    nextDir = { x: x, y: y };
  }

  function start() {
    reset();
    resize();
    draw();
    restartTimer();
    document.getElementById('start').classList.add('hidden');
    document.getElementById('over').classList.add('hidden');
  }

  document.addEventListener('keydown', function (e) {
    var k = (e.key || '').toLowerCase();
    if (k === 'arrowup' || k === 'w') turn(0, -1);
    else if (k === 'arrowdown' || k === 's') turn(0, 1);
    else if (k === 'arrowleft' || k === 'a') turn(-1, 0);
    else if (k === 'arrowright' || k === 'd') turn(1, 0);
    else return;
    e.preventDefault();
  });

  var pads = document.querySelectorAll('.pad button');
  for (var i = 0; i < pads.length; i++) {
    pads[i].addEventListener('click', function () {
      var d = this.getAttribute('data-d');
      if (d === 'up') turn(0, -1);
      else if (d === 'down') turn(0, 1);
      else if (d === 'left') turn(-1, 0);
      else turn(1, 0);
    });
  }

  var sx = 0, sy = 0;
  cv.addEventListener('touchstart', function (e) {
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  }, { passive: true });
  cv.addEventListener('touchend', function (e) {
    var dx = e.changedTouches[0].clientX - sx;
    var dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0);
    else turn(0, dy > 0 ? 1 : -1);
  }, { passive: true });

  document.getElementById('go').addEventListener('click', start);
  document.getElementById('again').addEventListener('click', start);
  window.addEventListener('resize', function () { resize(); draw(); });

  resize();
  reset();
  draw();
})();
</script>
</body>
</html>`

export const BUBBLE_GAME = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<title>戳泡泡</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%}
  body{background:radial-gradient(circle at 50% 0%,#141428,#08080f 70%);color:#e8e8f0;
    font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
    overflow:hidden;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
  .hud{position:fixed;top:0;left:0;right:0;height:56px;display:flex;align-items:center;justify-content:space-between;
    padding:0 20px;font-size:13px;color:#8b8b9e;z-index:5}
  .hud b{color:#2dd4bf;font-size:19px;font-variant-numeric:tabular-nums}
  .bar{position:fixed;top:0;left:0;height:2px;background:#2dd4bf;width:100%;transition:width .1s linear;z-index:6}
  .bubble{position:absolute;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;
    font-size:11px;color:rgba(255,255,255,.55);animation:pop .18s ease-out;will-change:transform}
  @keyframes pop{from{transform:scale(0);opacity:0}to{transform:scale(1);opacity:1}}
  .overlay{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
    background:rgba(8,8,15,.9);text-align:center;padding:28px;z-index:10}
  .overlay h1{font-size:24px;font-weight:600}
  .overlay p{font-size:13px;color:#8b8b9e;line-height:1.8}
  .btn{border:0;cursor:pointer;padding:12px 28px;border-radius:999px;font-size:14px;font-weight:600;color:#04120f;background:#2dd4bf}
  .btn:active{transform:scale(.97)}
  .hidden{display:none}
</style>
</head>
<body>
  <div class="bar" id="bar"></div>
  <div class="hud"><span>得分 <b id="score">0</b></span><span id="clock">30s</span></div>
  <div class="overlay" id="start">
    <h1>戳泡泡</h1>
    <p>30 秒内戳破尽可能多的泡泡<br />越小的泡泡分数越高</p>
    <button class="btn" id="go">开始</button>
  </div>
  <div class="overlay hidden" id="over">
    <h1>时间到</h1>
    <p>你戳破了 <b id="final">0</b> 个泡泡</p>
    <button class="btn" id="again">再来一次</button>
  </div>
<script>
(function () {
  var COLORS = ['#2dd4bf', '#7c5cff', '#fb923c', '#f472b6', '#60a5fa'];
  var score = 0, left = 30, running = false, spawnTimer, clockTimer;
  var scoreEl = document.getElementById('score');
  var clockEl = document.getElementById('clock');
  var barEl = document.getElementById('bar');

  function spawn() {
    if (!running) return;
    var d = 34 + Math.random() * 54;
    var el = document.createElement('div');
    el.className = 'bubble';
    var color = COLORS[Math.floor(Math.random() * COLORS.length)];
    var size = Math.round(d);
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    el.style.background = 'radial-gradient(circle at 32% 28%, rgba(255,255,255,.55), ' + color + ' 62%)';
    el.style.boxShadow = '0 0 22px ' + color + '55';
    el.style.left = Math.random() * (window.innerWidth - size) + 'px';
    el.style.top = 64 + Math.random() * Math.max(1, window.innerHeight - size - 80) + 'px';
    el.style.opacity = '0.94';
    var value = Math.max(1, Math.round(60 / size * 2));
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (!running) return;
      score += value;
      scoreEl.textContent = String(score);
      el.style.transform = 'scale(1.35)';
      el.style.opacity = '0';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 140);
    });
    document.body.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2400);
  }

  function tick() {
    left -= 1;
    if (left < 0) left = 0;
    clockEl.textContent = left + 's';
    barEl.style.width = (left / 30 * 100) + '%';
    if (left <= 0) end();
  }

  function end() {
    running = false;
    clearInterval(spawnTimer);
    clearInterval(clockTimer);
    document.getElementById('final').textContent = String(score);
    document.getElementById('over').classList.remove('hidden');
    var nodes = document.querySelectorAll('.bubble');
    for (var i = 0; i < nodes.length; i++) nodes[i].parentNode.removeChild(nodes[i]);
  }

  function start() {
    score = 0;
    left = 30;
    running = true;
    scoreEl.textContent = '0';
    clockEl.textContent = '30s';
    barEl.style.width = '100%';
    document.getElementById('start').classList.add('hidden');
    document.getElementById('over').classList.add('hidden');
    spawnTimer = setInterval(spawn, 420);
    clockTimer = setInterval(tick, 1000);
    spawn();
  }

  document.getElementById('go').addEventListener('click', start);
  document.getElementById('again').addEventListener('click', start);
})();
</script>
</body>
</html>`

export const MOCK_GAMES = [SNAKE_GAME, BUBBLE_GAME]

export function pickMockGame(prompt: string): string {
  const p = prompt.toLowerCase()
  if (p.includes('泡') || p.includes('点击') || p.includes('反应') || p.includes('bubble')) {
    return BUBBLE_GAME
  }
  return SNAKE_GAME
}
