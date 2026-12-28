/*
 * 묵란 그림 엔진 (orchid.js) — 구도 계획(章法)부터 잎·꽃·바위·땅까지 절차적으로 그리는 WebGL 묵란 생성기
 *
 * 계획(engine/compose.js의 Compose: 바위 자리·단·화제 자리를 먼저) → 겨냥해 긋는 잎(봉안·파봉안·빈 방향 채우기) → 붓의 먹 순환 →
 * 꽃(송이 어휘 20종 × 화파 7개) → 바람(감쇠 진동). 바위·땅은 engine/rock.js(Rock)가 만들고 그림.
 * 이 파일은 #cv(WebGL)·#ov(오버레이) 캔버스와 #stage 를 쓰고, 화면 UI는 index.html 에 있음.
 */
'use strict';
// ───────────────────────── 파라미터 ─────────────────────────
const P = {
  seed: 7, windOn: true, rock: true, debug: false, inkMode: 'two', paper: 'auto',
  rockMode: 'auto',    // 바위: 'auto'(영역·카드가 정함) | 'on'(바위 원형만) | 'off'(없음). rock 은 rockMode !== 'off' 와 같게 맞춤 (기존 엔진·저장 파일 호환)
  style: 'auto', format: 'auto', template: 'auto', nClumps: 0,
  count: 13, sub: 0.55, widthVar: 0.85, tip: 0.0, turns: 2, arch: 1.0, droop: 0.55,
  width: 1.0, len: 1.0, kink: 0, ink: 0.9, dry: 0.35, wind: 0.45, flower: 'auto',
  region: 'auto',      // 영역 (engine/region.js): 'auto'(영역 비중대로) | 'default'(기존 엔진) | 'R2' | 'R3' | 'R4'
  card: 'auto',        // 구도 카드 강제 (개발용, 영역이 default 가 아닐 때만): 'auto' | 'A'~'K'
  rockLay: 'auto',     // 바위 배치 (A안 2026-11-30, engine/region.js ROCK_LAY): 'auto' | 'none' | 'any' | 'C1' | 'C2' | 'A' | 'A1' | 'A2' | 'B' | 'D' | 'E' | 'F'
  plant: 'auto',       // 난 배치 (region.js PLANT): 'auto' | 카드 'A' 'G' 'K' 'F' 'D' 'J' 'H' 'I' | 'rock'(바위 따라) | 'S'(층층) | 'dfront' | 'dboth'
                       // card·rockMode 는 옛 저장 파일용. selLegacy 가 참이면 예전 방식(옛 card·rockMode)으로 그린 그대로
};
const SLIDERS = [
  ['count',    '주 무더기 잎 수',       3, 22, 1],
  ['len',      '잎 길이',              0.5, 1.6, 0.01],
  ['kink',     '꺾이는 잎 비율 (운미)',   0, 1, 0.01],
  ['sub',      '보조 무더기 크기 (0=없음)', 0, 1, 0.01],
  ['widthVar', '비수 (굵기 변화)',       0, 1, 0.01],
  ['tip',      '잎 끝: 서미 ↔ 뭉툭',     0, 1, 0.01],
  ['turns',    '최대 전절 수',          0, 3, 1],
  ['arch',     '휘어짐',               0, 2, 0.01],
  ['droop',    '처짐',                 0, 1.5, 0.01],
  ['width',    '잎 굵기',              0.4, 2.5, 0.01],
  ['ink',      '먹 양',                0.3, 1.2, 0.01],
  ['dry',      '갈필 · 비백',           0, 1, 0.01],
  ['wind',     '바람 세기',             0, 1.5, 0.01],
];

// ───────────────────────── 유틸 ─────────────────────────
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i) * (1 - u) + hash1(i + 1) * u; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
const DEG = Math.PI / 180;

// ───────────────────────── 획(잎·반점 공통) ─────────────────────────
const SEG = 90;            // 렌더용 중심선 분할
const TSEG = 28;           // 교차 검사용 분할
const WIND_SIGN = 1;

function stroke(o) {        // 기본값을 채운 획 객체
  return Object.assign({ q: 1, turns: [], tip: null, widthVar: null, pool: 0.14, load: 1, drain: 0.4, dry: 0.3,
    dark: 0.9, seed: 0, static: false, phi: 0, phv: 0, flut: 0, flex: 0, freq: 1 }, o);
}
function windParams(lf, H) {
  lf.flex = 0.55 * Math.pow(lf.L / (0.5 * H), 0.8);
  lf.freq = 0.75 * Math.sqrt((0.5 * H) / Math.max(lf.L, 1));
}
// 폭 프로파일: 釘頭 → 목 → 螳螂肚 → 鼠尾, 전절 지점에서 좁아짐
// 붓 층(engine/brush.js): 획에 연속 붓 상태 lf.bs 가 있으면 Brush.width 가 정함 (없으면 기존 widthAt0 그대로)
function widthAt(u, lf) { return lf.bs ? Brush.width(u, lf, stOf(lf), widthAt0) : widthAt0(u, lf); }
function widthAt0(u, lf) {
  if (lf.petal) {            // 꽃잎: 기부가 가늘고 wpos 지점이 가장 넓음. 끝은 뾰족(또는 뭉툭)
    const wp = lf.wpos ?? 0.42;
    const tipF = lf.blunt ? 1 - 0.7 * Math.pow(smooth(0.72, 1, u), 1.5) : Math.pow(1 - smooth(wp + 0.08, 1, u), 0.8);
    return lf.maxW * (0.3 + 0.7 * smooth(0, wp, u)) * tipF;
  }
  if (lf.dot) {              // 점심: 둥근 점 / 눌러 찍고 끝이 빠지는 갈고리
    if (lf.dotShape === 'round' || lf.dotShape === 'cap') return lf.maxW * Math.pow(Math.max(0, 1 - (2 * u - 1) ** 2), 0.45);
    return lf.maxW * (0.6 + 0.4 * smooth(0, 0.18, u)) * (1 - 0.8 * smooth(0.3, 1, u));
  }
  if (lf.side) {             // 넓은 측필: 폭이 고르고 끝이 살짝 줄어듦
    return lf.maxW * (0.55 + 0.45 * smooth(0, 0.1, u)) * (1 - 0.45 * smooth(0.75, 1, u)) * (0.8 + 0.2 * noise1(u * 6 + lf.seed));   // 붓이 들어오고 빠지는 머리·꼬리 (잎처럼 뾰족하지 않게)
  }
  if (lf.line) {             // 선(바위 윤곽·땅): 굵기가 고르고, 끝이 뾰족하지 않게 끊김
    const nz = 0.7 + 0.3 * noise1(u * lf.L * 0.08 + lf.seed);
    return lf.maxW * nz * (0.55 + 0.45 * smooth(0, 0.06, u)) * (1 - 0.45 * smooth(0.85, 1, u));
  }
  const st = stOf(lf), wv = lf.widthVar ?? st.widthVar, tip = lf.tip ?? st.tip;
  let prof = (0.55 + 0.45 * gauss(u, 0.3, 0.2)) * (1 - 0.4 * gauss(u, 0.07, 0.03)) + 0.35 * gauss(u, 0.012, 0.014);
  for (const t of lf.turns) prof *= 1 - 0.62 * gauss(u, t, 0.022);
  const flat = 0.78;
  let w = flat + (prof - flat) * wv;
  const sharp = Math.pow(1 - smooth(0.45, 1.0, u), 1.1);
  const blunt = 1 - Math.pow(smooth(0.9, 1.0, u), 3) * 0.85;
  w *= sharp * (1 - tip) + blunt * tip;
  if (lf.press) w *= 0.4 + 0.8 * noise1(u * lf.L / (lf.maxW * 5 + 1) + lf.seed);   // 측필 윤곽: 누르고 떼는 압력 변화
  return Math.max(0, w) * lf.maxW;
}
// 중심선: 각도를 호 길이에 대해 적분. rest=true면 바람 무시
function leafPath(lf, n, xs, ys, ths, rest) {
  if (lf.path) {               // 바위 윤곽선처럼 정해진 꺾은선을 따라가는 획
    const pp = lf.path, cum = lf.pathCum;
    let j = 0;
    for (let i = 0; i <= n; i++) {
      const sd = cum[cum.length - 1] * i / n;
      while (j < pp.length - 2 && cum[j + 1] < sd) j++;
      const a = pp[j], b = pp[j + 1], f = (sd - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
      xs[i] = a[0] + (b[0] - a[0]) * f; ys[i] = a[1] + (b[1] - a[1]) * f;
      if (ths) ths[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    if (ths) for (let i = 1; i < n; i++) ths[i] = Math.atan2(ys[i + 1] - ys[i - 1], xs[i + 1] - xs[i - 1]);
    return;
  }
  const ds = lf.L / n, droop = stOf(lf).droop;
  let x = lf.bx, y = lf.by;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    let r = lf.th0 + lf.Th * Math.pow(u, lf.q);
    if (lf.kinkA) r += lf.kinkA * smooth(lf.kinkU - 0.035, lf.kinkU + 0.035, u);
    let th = lf.static ? r : r - droop * 0.9 * u * u * Math.cos(r);
    if (!rest && !lf.static) {
      th += lf.phi * Math.pow(u, 1.6) * (-Math.sin(th)) * WIND_SIGN;
      th += lf.flut * u * u;
    }
    xs[i] = x; ys[i] = y; if (ths) ths[i] = th;
    x += Math.cos(th) * ds; y += Math.sin(th) * ds;
  }
}

// ───────────────────────── 교차 검사 ─────────────────────────
function testPath(lf) {
  lf.px = new Float32Array(TSEG + 1); lf.py = new Float32Array(TSEG + 1);
  leafPath(lf, TSEG, lf.px, lf.py, null, true);
}
function segX(ax, ay, bx, by, cx, cy, dx, dy) {
  const r1x = bx - ax, r1y = by - ay, r2x = dx - cx, r2y = dy - cy;
  const den = r1x * r2y - r1y * r2x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * r2y - (cy - ay) * r2x) / den, u = ((cx - ax) * r1y - (cy - ay) * r1x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [ax + t * r1x, ay + t * r1y];
}
// 두 잎의 교차점들 {x, y, ang(도), h(밑동 위 높이)}
function crossings(a, b, by, minH) {
  const out = [];
  for (let i = 0; i < TSEG; i++) {
    for (let j = 0; j < TSEG; j++) {
      const p = segX(a.px[i], a.py[i], a.px[i + 1], a.py[i + 1], b.px[j], b.py[j], b.px[j + 1], b.py[j + 1]);
      if (!p) continue;
      const h = Math.hypot(p[0] - a.bx, p[1] - a.by);                // 밑동에서의 거리
      if (h < minH) continue;                                         // 붕어머리(밑동) 안의 겹침은 교차로 치지 않음
      const ax = a.px[i + 1] - a.px[i], ay = a.py[i + 1] - a.py[i], bx = b.px[j + 1] - b.px[j], byy = b.py[j + 1] - b.py[j];
      const c = Math.abs(ax * bx + ay * byy) / (Math.hypot(ax, ay) * Math.hypot(bx, byy) + 1e-9);
      out.push({ x: p[0], y: p[1], ang: Math.acos(Math.min(1, c)) / DEG, h });
    }
  }
  return out;
}
// 평행 검사: 잎 a의 30% 이상이 b와 가깝고 방향이 거의 같으면 벌점
function parallelPen(a, b, thr) {
  let cnt = 0;
  for (let i = 4; i <= TSEG; i++) {
    let best = 1e18, bj = -1;
    for (let j = 1; j <= TSEG; j++) { const d = (a.px[i] - b.px[j]) ** 2 + (a.py[i] - b.py[j]) ** 2; if (d < best) { best = d; bj = j; } }
    if (best > thr * thr) continue;
    const ta = Math.atan2(a.py[i] - a.py[i - 1], a.px[i] - a.px[i - 1]);
    const tb = Math.atan2(b.py[bj] - b.py[bj - 1], b.px[bj] - b.px[bj - 1]);
    let d = Math.abs(ta - tb) % Math.PI; d = Math.min(d, Math.PI - d);
    if (d < 10 * DEG) cnt++;
  }
  return cnt / (TSEG - 3) > 0.25 ? 3 : 0;
}

// ───────────────────────── 화풍 · 화폭 · 구도 ─────────────────────────
const STYLES = {
  seokpa: { name: '석파풍', count: [9, 16], widthVar: 0.85, tip: 0.0, turns: 2, arch: 1.0, droop: 0.55, width: 1.0, kink: 0, len: 1.0,
            kw: { rise: 2, sweep: 2, pair: 2.5, hang: 1.6 } },
  chusa:  { name: '추사풍', count: [5, 9], widthVar: 0.45, tip: 0.1, turns: 2, arch: 0.8, droop: 0.35, width: 0.8, kink: 0, len: 0.85,
            kw: { rise: 2, sweep: 1.2, pair: 0.6, hang: 0.3 } },
  unmi:   { name: '운미풍', count: [10, 18], widthVar: 0.12, tip: 0.6, turns: 0, arch: 0.45, droop: 0.2, width: 1.5, kink: 0.2, len: 0.95,
            kw: { rise: 2.5, sweep: 1.2, pair: 1, hang: 0.3 } },
  ming:   { name: '명청 화보풍', count: [7, 12], widthVar: 0.7, tip: 0.0, turns: 1, arch: 0.75, droop: 0.3, width: 1.05, kink: 0, len: 1.05,
            kw: { rise: 2, sweep: 1.2, pair: 1, hang: 0.8 } },
};
const FORMATS = {
  tall:   { name: '세로 족자', ratio: 0.42 },
  album:  { name: '화첩', ratio: 1.2 },
  wide:   { name: '가로 화폭', ratio: 2.0 },
  scroll: { name: '두루마리', ratio: 3.2 },
};
// 勢의 종류. 바위가 꼭 있어야 하는 것은 rock: true
// fw: 화폭별 가중치 (레퍼런스 통계: 세로는 바위 위아래 두 무더기, 화첩·가로는 큰 한 포기, 현애는 드묾)
const KINDS = {
  rise:  { name: '솟아 넘어감',            fw: { tall: 1, album: 2.5, wide: 2.5, scroll: 2 } },
  sweep: { name: '옆으로 휩쓸림',          fw: { tall: 0.6, album: 1.5, wide: 1.5, scroll: 1.5 } },
  pair:  { name: '바위 위아래 (석파식)',   fw: { tall: 3, album: 0.4 }, rock: true },
  // 세로 1.0: 위에서 내려온 절벽(hanging-from-top 11/134 ≈ 8%)과 옆 턱 현애를 합쳐 세로 폭의 약 9%
  hang:  { name: '매달려 늘어짐 (현애)',   fw: { tall: 1.0, album: 0.15, wide: 0.1 }, rock: true },
};
// 화폭별 주 무더기가 차지할 상자 (화면 폭·높이 대비). 레퍼런스 통계로 갱신
// (레퍼런스: 세로 0.6~0.8W × 0.33~0.45H, 화첩 0.78~0.9W × 0.7~0.9H, 가로 0.65~0.9W × 0.75~0.9H)
const BOX = {
  tall:   { w: [0.7, 0.95], h: [0.35, 0.55] },
  album:  { w: [0.6, 0.85], h: [0.62, 0.88] },
  wide:   { w: [0.45, 0.7], h: [0.68, 0.9] },
  scroll: { w: [0.28, 0.4], h: [0.7, 0.9] },
};
const ON_NAMES = { pair: '바위 머리와 발치', plain: '받침 없이', cliff: '절벽 아래', rockEdge: '가장자리 바위 위', rockUnder: '낮은 돌 위', rockBehind: '입석 앞',
  ground: '평지', slope: '흙 비탈', bottom: '화면 밑에서', bare: '노근',
  // 세로 족자 틀 (engine/compose.js)
  edgeFull: '테두리 바위 (턱마다 포기)', edgeBridge: '가운데 뜬 테두리 바위', standBridge: '가운데 선 바위 (다리형)', standFull: '선 바위 위아래',
  topHang: '위에서 내려온 절벽', ledgeHang: '옆 턱 아래 (현애)', behind: '포기 뒤 선 돌', edgeTop: '테두리 바위 머리', zigzag: '계단식 포기',
  // 구도 카드 계획 (영역이 default 가 아닐 때, engine/compose.js 의 card)
  cardA: '카드 A 구석 뿌리·대각', cardB: '카드 B 옆 바위·맞은편 잎', cardC: '카드 C 현애', cardD: '카드 D 지그재그', cardE: '카드 E 중앙 기둥 바위',
  cardF: '카드 F 낮은 띠·큰 하늘', cardG: '카드 G 아치 덮개', cardH: '카드 H 글씨와 반분', cardI: '카드 I 글씨 속의 난', cardJ: '카드 J 표본형', cardK: '카드 K 두 포기' };
function pickW(r, obj) {
  const ks = Object.keys(obj).filter(k => obj[k] > 0);
  let x = r() * ks.reduce((a, k) => a + obj[k], 0);
  for (const k of ks) { x -= obj[k]; if (x <= 0) return k; }
  return ks[ks.length - 1];
}
// 시드로 화풍·화폭·勢·무더기 수를 정함 (선택이 '자동'인 것만)
function pickLayout(seed = P.seed) {
  const r = mulberry32(seed * 7919 + 3);
  const style = P.style === 'auto' ? pickW(r, { seokpa: 3, chusa: 1.5, unmi: 1.5, ming: 2 }) : P.style;
  // 두루마리는 아직 어색해서 자동 선택에서는 빼 둠 (직접 고르면 쓸 수 있음)
  const format = P.format === 'auto' ? pickW(r, { tall: 4, album: 2, wide: 2.5 }) : P.format;
  let kind = P.template;
  if (kind === 'auto' || !KINDS[kind] || (!P.rock && KINDS[kind].rock)) {
    const o = {};
    for (const k in KINDS) o[k] = STYLES[style].kw[k] * (KINDS[k].fw[format] || 0) * (!P.rock && KINDS[k].rock ? 0 : 1);
    kind = pickW(r, o);
  }
  // 무더기 수 (레퍼런스: 세로 1개 23%·2개 71%, 화첩 1개 96%, 가로 1개 79%)
  let nc = +P.nClumps;
  if (!nc) {
    const p = kind === 'pair' ? [0, 0.85] : format === 'tall' ? [0.4, 0.92] : format === 'album' ? [0.88, 0.98] : [0.75, 0.93];
    const x = r(); nc = x < p[0] ? 1 : x < p[1] ? 2 : 3;
  }
  if (kind === 'pair') nc = Math.max(2, nc);
  const c = STYLES[style].count, count = Math.round(c[0] + r() * (c[1] - c[0]));
  // seed: 구도 틀(Compose)이 후보끼리 공유하는 난수. ncAuto: 무더기 수를 구도가 정해도 되는지
  return { style, format, kind, nc, count, rock: P.rock, seed, ncAuto: !+P.nClumps };
}

// ───────────────────────── 결정 위계 (리팩터링 0단계) ─────────────────────────
// 바탕 → 영역 → 구도 카드 → 한 손 → 포기 문법 → 획. 단계마다 제 난수 줄기를 따로 가짐
// (mulberry32(hashKey(seed, '단계 이름'))). 새 줄기는 기존 줄기(구도 seed*7919+3, 계획 seed*9973+7+k*7717,
// 틀 seed*6151+29, 화제 seed*131+17)에서 한 번도 뽑지 않으므로 지금 결과를 바꾸지 않음.
// 지금은 영역·포기 문법·획이 자리만 있고(오늘 동작 그대로), 구도 카드는 pickLayout, 한 손은 P(슬라이더)의 사본.
const HAND_KEYS = ['count', 'sub', 'widthVar', 'tip', 'turns', 'arch', 'droop', 'width', 'kink', 'len', 'ink', 'dry', 'inkMode', 'flower'];
function hashKey(seed, name) {             // FNV-1a: (시드, 단계 이름) → 32비트 난수 씨앗
  let h = 0x811c9dc5 ^ (seed | 0);
  h = Math.imul(h, 0x01000193);
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
// 한 손(手): 붓을 쥔 사람의 버릇. 지금은 슬라이더 값(P)을 그대로 떠 둠 → 포기마다 cl.style 로 복사됨 (compose.js)
function handOf(src) {
  const h = {};
  for (const k of HAND_KEYS) h[k] = src[k];
  return h;
}
function decide(seed, src = P) {
  const rng = name => mulberry32(hashKey(seed, name));
  const dec = {
    seed,
    paper: { kind: src.paper === 'paper' ? 'paper' : src.paper === 'silk' ? 'silk' : (mulberry32(hashKey(seed, 'paper:auto'))() < 0.7 ? 'silk' : 'paper'), rng: rng('paper') },   // 바탕: 고른 대로, 자동이면 기존 엔진은 비단 70% (영역은 Region.shape 가 다시 정함)
    region: window.Region ? Region.pick(seed, src, rng('region')) : { key: 'default' },   // 영역(engine/region.js): 'default' 는 기존 동작 그대로
    card: pickLayout(seed),                                            // 구도 카드: 오늘의 화풍·화폭·勢(KINDS)·세로 틀 (기존 줄기 그대로)
    hand: null,                                                        // 한 손: regen 이 화풍 값을 슬라이더에 실은 뒤 채움 (handOf)
    give: { rng: rng('give') },                                        // 포기 문법: 자리만 (지금은 growClump 가 계획 난수로 그음)
    stroke: { rng: rng('stroke') },                                    // 획: 자리만 (붓·먹·종이 층)
  };
  dec.card.dec = dec;
  // 영역이 default 가 아니면 영역이 구도 카드·화폭·화풍 바탕·바탕을 layout 에 실음 (engine/region.js Region.shape, 새 줄기만 씀)
  if (dec.region.key !== 'default' && window.Region && Region.shape) Region.shape(dec, src);
  return dec;
}
// 획의 style: 포기에서 온 획은 lf.st, 받침(rock.js) 획은 buildScene 이 장면의 한 손을 붙임.
// 장면 밖(실험 페이지 등)에서 st 없이 부르면 P 를 씀 (P 가 곧 한 손의 원본이라 값은 같음)
let curHand = null;
const stOf = lf => lf.st || curHand || P;

// ───────────────────────── 뿌리 ─────────────────────────  (바위·땅은 engine/rock.js)
// 노근: 흙 없이 드러난 뿌리
function rootStrokes(cl, r) {
  const R = (a, b) => a + (b - a) * r(), U = cl.U, out = [];
  const nr = Math.round(R(4, 8));
  for (let k = 0; k < nr; k++)
    out.push(stroke({ bx: cl.bx + R(-1, 1) * 0.008 * U, by: cl.by + R(-0.003, 0.003) * U, th0: -Math.PI / 2 + R(-1.1, 1.1), Th: R(-1.6, 1.6), q: 0.7,
      L: U * cl.scale * R(0.03, 0.075), maxW: U * R(0.003, 0.0055), tip: 0.75, widthVar: 0.1, dark: R(0.42, 0.6),
      load: 0.8, drain: 0.5, dry: 0.5, static: true, seed: r() * 100, st: cl.style }));
  return out;
}

// ───────────────────────── 잎: 겨냥해서 긋기 ─────────────────────────
const angN = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const _ax = new Float32Array(TSEG + 1), _ay = new Float32Array(TSEG + 1);
// 잎 끝이 목표점 T에 닿도록 시작 각도와 길이를 고침 (화가가 끝점을 보고 긋듯이)
function aimLeaf(lf, T) {
  const D = Math.hypot(T[0] - lf.bx, T[1] - lf.by), aT = Math.atan2(T[1] - lf.by, T[0] - lf.bx);
  for (let it = 0; it < 12; it++) {
    leafPath(lf, TSEG, _ax, _ay, null, true);
    const ex = _ax[TSEG] - lf.bx, ey = _ay[TSEG] - lf.by, dE = Math.hypot(ex, ey) || 1;
    const da = angN(aT - Math.atan2(ey, ex)), k = Math.min(1.25, Math.max(0.8, D / dE));
    lf.th0 += da * 0.9; lf.L *= k;
    if (Math.abs(da) < 0.004 && Math.abs(k - 1) < 0.005) break;
  }
}
// 밑동 기준 잎 끝 방향을 무더기 축에서 휩쓸리는 쪽(+)으로 잰 각도(도)
function phiOf(lf, cl) {
  const a = Math.atan2(lf.py[TSEG] - lf.by, lf.px[TSEG] - lf.bx);
  return cl.s * angN(cl.axis - a) / DEG;
}
function makeTurns(r, nt, st) {
  nt = Math.min(nt, st.turns);
  const t = [];
  for (let k = 0; k < nt; k++) t.push(0.25 + (k + 0.15 + 0.7 * r()) * (0.55 / nt));
  return t;
}
function newLeaf(cl, r, role, o) {
  const lf = stroke(Object.assign({
    role, st: cl.style, bx: cl.bx + (r() * 2 - 1) * cl.rb, by: cl.by + (r() * 1.3 - 0.3) * 0.6 * cl.rb,
    q: 1 + 0.7 * r(), turns: [],
    maxW: cl.wU * (0.0055 + 0.002 * r()) * cl.style.width * (role === 'short' ? 0.85 : role === 'sheath' ? 1.5 : 1) * (cl.sub ? 0.9 : 1),
    seed: r() * 100,
  }, o));
  // 모든 잎의 밑동은 무더기 밑동 반경(rb) 안에 모임. 받침(바위·땅) 아래로 파고들지 않게
  let dx = lf.bx - cl.bx, dy = lf.by - cl.by;
  const d = Math.hypot(dx, dy);
  if (d > cl.rb) { dx *= cl.rb / d; dy *= cl.rb / d; }
  lf.bx = cl.bx + dx; lf.by = cl.by + Math.max(dy, -0.35 * cl.rb);
  // 운미식: 곧게 가다 한 번 크게 꺾이는 잎
  if ((role === 'main' || role === 'long2') && r() < cl.style.kink) {
    lf.kinkU = 0.45 + 0.25 * r();
    lf.kinkA = (lf.Th !== 0 ? Math.sign(lf.Th) : -cl.s) * (20 + 25 * r()) * DEG;
    lf.Th *= 0.5;
  }
  return lf;
}
// 화면 밖으로 나가면 길이를 줄임. cl.allow에 있는 가장자리는 잘려도 됨.
// cl.avoid(화제 자리, y 위로)에 들어가도 줄임 (밑동이 이미 그 안이면 따지지 않음)
function fitLeaf(lf, W, H, cl) {
  const mx = W * 0.03, my = H * 0.03, al = cl.allow || {};
  let av = cl.avoid;
  if (av && lf.bx > av.x0 && lf.bx < av.x1 && lf.by > av.y0 && lf.by < av.y1) av = null;
  lf.shrunk = 0;
  for (let k = 0; k < 12; k++) {
    leafPath(lf, TSEG, _ax, _ay, null, true);
    let ok = true;
    for (let i = 3; i <= TSEG; i++) {
      if ((_ax[i] < mx && !al.left) || (_ax[i] > W - mx && !al.right) || (_ay[i] < my && !al.bottom) || (_ay[i] > H - my && !al.top)) { ok = false; break; }
      if (av && _ax[i] > av.x0 && _ax[i] < av.x1 && _ay[i] > av.y0 && _ay[i] < av.y1) { ok = false; break; }
    }
    if (ok) return;
    lf.L *= 0.9; lf.shrunk++;
  }
}
function finishLeaf(lf, cl, W, H) {
  fitLeaf(lf, W, H, cl);
  testPath(lf);
  lf.phiDeg = phiOf(lf, cl);
  return lf;
}

function evalCand(c, placed, cl, req) {
  const Hs = cl.Lm / 0.44, minH = 0.012 * Hs;
  let pen = 0, ok = !req, xs = [];
  for (const o of placed) {
    const cs = crossings(c, o, cl.by, minH);
    for (const p of cs) {
      p.with = o;
      if (p.ang > 62) pen += 5;                 // 十자 교차
      else if (p.ang < 8) pen += 1.2;           // 거의 겹침
      xs.push(p);
    }
    pen += parallelPen(c, o, 0.012 * Hs);
    const dx = c.px[TSEG] - o.px[TSEG], dy = c.py[TSEG] - o.py[TSEG];
    if (Math.hypot(dx, dy) < 0.03 * Hs) pen += 1;                                       // 잎 끝끼리 너무 가까움
    else if (Math.abs(dy) < 0.006 * Hs && c.L > 0.12 * Hs && o.L > 0.12 * Hs) pen += 0.4; // 잎 끝이 한 줄로
  }
  const tri = 0.015 * Hs;                        // 세 잎이 한 점에서 교차
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) if (Math.hypot(xs[i].x - xs[j].x, xs[i].y - xs[j].y) < tri) pen += 2;
    for (const q of cl.cross) if (Math.hypot(xs[i].x - q.x, xs[i].y - q.y) < tri) pen += 2;
  }
  const total = cl.cross.length + xs.length;
  if (total > cl.maxCross) pen += (total - cl.maxCross) * 0.8;
  if (req === 'eye') {          // 둘째 잎: 첫 잎과 밑동 가까이에서 15~60°로 교차 → 봉안
    ok = xs.some(p => p.with === placed[0] && p.h > 0.015 * Hs && p.h < 0.12 * Hs && p.ang > 8 && p.ang < 60);
  } else if (req === 'break') { // 셋째 잎: 첫째·둘째 잎 중 하나와 낮게 교차 → 눈을 깨뜨림
    ok = xs.some(p => (p.with === placed[0] || p.with === placed[1]) && p.h > 0.02 * Hs && p.h < 0.2 * Hs && p.ang > 12 && p.ang < 62);
  }
  pen += c.shrunk * 0.25;
  return { ok, score: pen, xs };
}

// 무더기 하나를 화가의 차례대로: 대표 잎(勢 겨냥) → 봉안 → 파봉안 → 빈 방향 채우기 → 잎집
// opt (선택, 문법 층 grammar.js 의 바위 아는 포기가 넘김. 없으면 결과 동일):
//   pen(c) 후보 잎의 덧벌점, reject(c) 채움 잎을 버림(대신 extra 번까지 더 시도), took(c) 잎을 받은 뒤 알림,
//   shape(c, k) finishLeaf 직전에 잎을 고침(어깨 꺾기), main(c) 대표 잎을 고침, phiMin·phiMax 부채 범위(도)
function growClump(cl, r, W, H, opt) {
  const R = (a, b) => a + (b - a) * r(), s = cl.s;
  cl.rb = Math.max(2.5, cl.wU * 0.014 * (cl.sub ? 0.8 : 1));   // 밑동 반경: 잎 두세 장 폭
  const leaves = [];
  cl.cross = [];
  const take = (best, k) => {
    best.c.reqOk = best.ev.ok;
    for (const p of best.ev.xs) { p.eye = (k === 1 && best.ev.ok && p.with === leaves[0]); cl.cross.push(p); }
    leaves.push(best.c);
    if (opt && opt.took) opt.took(best.c);
  };
  const Lm = cl.Lm, T = cl.target;
  const tipA = Math.atan2(T[1] - cl.by, T[0] - cl.bx);
  // 1. 대표 잎: 밑동에서 勢의 끝점을 겨냥
  const main = newLeaf(cl, r, 'main', { th0: tipA + s * R(15, 35) * DEG, Th: -s * R(1.0, 1.8) * cl.style.arch * (cl.curl ?? 1), L: Lm * 1.15, turns: makeTurns(r, r() < 0.5 ? 1 : 2, cl.style) });
  main.bx = cl.bx; main.by = cl.by;
  aimLeaf(main, T);
  if (opt && opt.shape) opt.shape(main, 0);
  finishLeaf(main, cl, W, H);
  if (opt && opt.main) opt.main(main);
  take({ c: main, ev: { ok: true, score: 0, xs: [] } }, 0);
  const mainPhi = main.phiDeg;
  // 2·3. 봉안과 파봉안: 기준 잎 옆으로 비켜 세우고 기준 잎 쪽으로 기울임 (몇 가지 거리·각도를 차례로 시험)
  const constructed = (k, ref, role, Lf) => {
    let best = null;
    for (let t = 0; t < 16; t++) {
      // 밑동은 한 점(빗자루 머리)에 모여야 하므로 옆으로 비키는 거리는 밑동 반경 안으로 제한하고,
      // 교차 높이는 기울기(dl)로 만든다: 교차 높이 ≈ off / tan(dl)
      const side = t % 2 ? 1 : -1, dl = (k === 1 ? 9 + 2 * (t >> 1) : 10 + 3 * (t >> 1)) * DEG;
      const off = cl.rb * (0.7 + 0.3 * r()), nrm = ref.th0 - Math.PI / 2;
      const c = newLeaf(cl, r, role, { bx: ref.bx + side * Math.cos(nrm) * off, by: ref.by + side * Math.sin(nrm) * off,
        th0: ref.th0 + side * dl, Th: Math.sign(ref.Th || -s) * Math.abs(ref.Th) * R(0.6, 1.0), L: Lm * Lf * R(0.9, 1.1), turns: makeTurns(r, r() < 0.6 ? 1 : 2, cl.style) });
      if (opt && opt.shape) opt.shape(c, k);
      finishLeaf(c, cl, W, H);
      const ev = evalCand(c, leaves, cl, k === 1 ? 'eye' : 'break');
      if (opt && opt.pen) ev.score += opt.pen(c);
      const key = ev.score + (ev.ok ? 0 : 6);
      if (!best || key < best.key) best = { c, ev, key };
      if (ev.ok && ev.score < 0.5) break;
    }
    if (opt && opt.reject && opt.reject(best.c)) return;
    take(best, k);
  };
  if (cl.n >= 2) constructed(1, main, 'long2', R(0.6, 0.85));
  if (cl.n >= 3) constructed(2, leaves[r() < 0.6 ? 0 : 1] || leaves[0], 'mid', R(0.4, 0.65));
  // 4. 나머지: 잎 무리 윤곽(부채꼴, 휩쓸리는 쪽이 길다) 안에서 가장 빈 방향을 채움
  const phiMin = opt && opt.phiMin != null ? opt.phiMin : cl.both ? -R(60, 100) : -R(25, 55), phiMax = opt && opt.phiMax != null ? opt.phiMax : Math.max(mainPhi + R(5, 20), 40);
  const env = phi => (cl.both ? 0.55 : 0.3) + (cl.both ? 0.45 : 0.7) * smooth(phiMin - 10, mainPhi, phi);
  for (let k = 3, kEnd = cl.n + (opt && opt.extra || 0); k < kEnd; k++) {
    const ph = leaves.map(l => l.phiDeg).concat([phiMin, phiMax], (opt && opt.blocked || []).filter(p => p > phiMin && p < phiMax)).sort((a, b) => a - b);
    let g = 0, gi = 0;
    for (let i = 0; i < ph.length - 1; i++) if (ph[i + 1] - ph[i] > g) { g = ph[i + 1] - ph[i]; gi = i; }
    // 긴 잎 몇 장은 대표 잎 근처로 다발을 이루고(勢를 굵게), 나머지는 가장 빈 방향을 채움
    const phi0 = (k < 3 + Math.max(1, cl.n * 0.25) && r() < 0.6) ? mainPhi - R(5, 35) : ph[gi] + g * R(0.35, 0.65);
    const lenF = Math.max(0.16, 0.8 - 0.075 * (k - 3)) * R(0.75, 1.1);
    const Lf = Math.min(lenF, env(phi0) * R(0.8, 1.1));
    const role = Lf > 0.55 ? 'long2' : Lf > 0.3 ? 'mid' : 'short';
    // 휨을 잎마다 크게 달리함: 곧은 잎과 크게 휜 잎이 서로 가로질러야 우산살처럼 보이지 않음
    let Th = -s * cl.style.arch * (0.2 + 1.4 * Lf) * R(0.35, 1.5) * (cl.curl ?? 1);
    if ((phi0 < 5 && r() < 0.4) || r() < 0.08) Th = -Th * 0.5;       // 反勢: 반대로 휘는 잎
    let best = null;
    for (const dphi of [0, 6, -6, 12, -12, 18]) {
      const phi = phi0 + dphi, a = cl.axis - s * phi * DEG, ch = Lm * Lf * 0.88;
      const c = newLeaf(cl, r, role, { th0: a + s * 12 * DEG, Th, L: Lm * Lf, turns: makeTurns(r, Lf > 0.3 && r() < 0.6 ? 1 : 0, cl.style) });
      aimLeaf(c, [c.bx + Math.cos(a) * ch, c.by + Math.sin(a) * ch]);
      if (opt && opt.shape) opt.shape(c, k);
      finishLeaf(c, cl, W, H);
      const ev = evalCand(c, leaves, cl, null);
      if (opt && opt.pen) ev.score += opt.pen(c);
      if (!best || ev.score < best.ev.score) best = { c, ev };
      if (ev.score < 0.3) break;
    }
    if (opt && opt.reject && opt.reject(best.c)) continue;
    take(best, k);
    if (opt && leaves.length >= cl.n) break;
  }
  // 4b. 처진 바깥 잎 (compose.js의 cl.drape): 세로 족자 아래 포기의 바깥 잎이 아치를 그리며 밑동보다 낮게 내려옴
  //     (레퍼런스 세로: 아래 밑동 0.85인데 난 아래 끝 0.95, drooping-leaves 16폭)
  for (let k = 0; k < (cl.drape || 0); k++) {
    const sd = k % 2 ? -s : s, a = (sd > 0 ? 0 : Math.PI) - sd * R(8, 30) * DEG, Lf = R(0.35, 0.6), ch = Lm * Lf * 0.88;
    const c = newLeaf(cl, r, Lf > 0.5 ? 'long2' : 'mid', { th0: a + sd * R(25, 45) * DEG, Th: -sd * R(0.6, 1.2) * cl.style.arch, L: Lm * Lf, turns: makeTurns(r, 1, cl.style) });
    aimLeaf(c, [c.bx + Math.cos(a) * ch, c.by + Math.sin(a) * ch]);
    finishLeaf(c, cl, W, H);
    if (opt && opt.reject && opt.reject(c)) continue;
    take({ c, ev: evalCand(c, leaves, cl, null) }, leaves.length);
  }
  // 5. 잎집: 밑동을 감싸는 짧은 잎
  const ns = 2 + Math.floor(r() * 2);
  for (let k = 0; k < ns; k++) {
    const a = cl.axis - s * R(-60, 70) * DEG;
    leaves.push(finishLeaf(newLeaf(cl, r, 'sheath', { th0: a, Th: -s * R(-0.3, 0.5), q: 1, L: Lm * R(0.04, 0.09) }), cl, W, H));
  }
  // 앞 잎·뒷잎: 대표·봉안 잎은 앞(농묵), 나머지는 휩쓸리는 반대편일수록 뒤(담묵)로
  for (const lf of leaves) {
    if (lf.role === 'main' || lf.role === 'sheath' || lf === leaves[1]) lf.back = false;
    else lf.back = r() < (cl.sub ? 0.65 : lf.phiDeg < mainPhi * 0.4 ? 0.6 : 0.3);
  }
  return leaves;
}

// 붓의 먹 순환: 그은 순서대로 먹이 줄고, 모자라거나 농담을 바꿀 때 다시 찍음
function brushInk(leaves, r, Lref) {
  const R = (a, b) => a + (b - a) * r();
  let load = 0, tone = null;
  for (const lf of leaves) {
    const st = lf.st;                                  // 잎마다 제 포기의 style (newLeaf가 붙임)
    const want = st.inkMode === 'pale' ? 'pale' : lf.back ? 'pale' : 'dark';
    if (want !== tone || load < 0.45) { tone = want; load = R(0.95, 1.05); }
    if (tone === 'dark') { lf.dark = 0.78 + 0.15 * load; lf.pool = 0.14; }
    else { lf.dark = (st.inkMode === 'pale' ? 0.34 : 0.3) + 0.16 * load; lf.pool = st.inkMode === 'pale' ? 0.55 : 0.3; }
    if (lf.tone != null && lf.tone !== 1) lf.dark *= lf.tone;     // 무더기 농도: 위·뒤 포기는 담묵 (compose.js)
    lf.load = st.ink * (0.75 + 0.35 * load);
    lf.drain = 0.35 + 0.3 * (1 - load);
    lf.dry = st.dry * (0.6 + 0.9 * (1 - load));
    load -= 0.05 + 0.12 * Math.min(1.2, lf.L / Lref);
  }
}

// ───────────────────────── 꽃 (M2 2차: 송이 어휘 + 화파) ─────────────────────────
// (레퍼런스 약 60점의 꽃을 확대해 본 획 단위 레시피)
// 송이 유형(FTYPES): 꽃잎 획 목록 + 점심 규칙. 각도(도)는 송이가 향하는 방향 기준(+ 반시계), 길이·폭은 P(그 송이의 가장 긴 꽃잎) 기준.
//   out: 꽃잎이 축에서 바깥(+)/안(−)으로 휘는 양(라디안), th: 방향과 무관한 휨(+ 반시계), w: 최대폭/P, wpos: 최대폭 위치,
//   p: 그 꽃잎이 나올 확률, blunt: 끝이 뭉툭, up: +쪽이 화면 위가 되게 거울상을 정함, nod: 꽃이 아래로 숙임, front: 정면형
// 화파(SCHOOLS): 그림 하나가 따르는 꽃 버릇. 유형 비율, 송이 크기(P/L), 꽃대 수·길이·휨, 꽃대당 송이 수
// 꽃잎·꽃자루·포엽·점심은 꽃대의 '자식' 획이라 바람에 꽃대를 따라 흔들린다.
const FTYPES = {
  // 민영익: 버들잎 꽃잎 1~3장 + 진한 둥근 점 하나가 거의 전부
  min_bud:  { petals: [{ a: [-8, 8], l: [1, 1], out: [0.1, 0.4], w: [0.26, 0.32], wpos: 0.38 },
                       { p: 0.7, a: [8, 20], l: [0.6, 0.85], out: [0.1, 0.3], w: [0.22, 0.28], wpos: 0.38 }],
              dots: { n: [1, 1], shape: 'round', size: [0.22, 0.32], at: [0.3, 0.5] }, ped: [0.4, 0.8], pedA: [20, 45] },
  min_v:    { petals: [{ a: [-35, -20], l: [1, 1], out: [0.3, 0.6], w: [0.18, 0.22] },
                       { a: [15, 30], l: [0.7, 1], out: [0.25, 0.5], w: [0.17, 0.21] },
                       { p: 0.4, a: [150, 180], l: [0.5, 0.7], th: [-0.3, 0.3], w: [0.12, 0.15], tone: 0.85 }],
              dots: { n: [1, 2], shape: 'comma', size: [0.2, 0.3], at: [0.1, 0.2] }, ped: [0.4, 0.8], pedA: [20, 45] },
  min_side: { up: true, big: 1.25, petals: [{ a: [-10, 10], l: [1, 1], th: [-0.3, 0.3], w: [0.18, 0.22] },
                       { a: [60, 110], l: [0.8, 1], out: [0.5, 0.8], w: [0.16, 0.2] },
                       { a: [-110, -60], l: [0.8, 1], out: [0.5, 0.8], w: [0.16, 0.2] },
                       { a: [150, 200], l: [0.5, 0.7], th: [-0.2, 0.2], w: [0.2, 0.24], blunt: true }],
              dots: { n: [1, 3], shape: 'comma', size: [0.15, 0.25], at: [0, 0.1] }, ped: [0.2, 0.4], pedA: [45, 80] },
  min_tip:  { petals: [{ a: [-5, 5], l: [0.5, 0.8], out: [0, 0.2], w: [0.25, 0.35], wpos: 0.5, blunt: true }],
              dots: { n: [0, 1], shape: 'cap', size: [0.25, 0.35], at: [0.55, 0.7] }, ped: [0, 0], pedA: [0, 0] },
  // 강국충·손극홍 (중국 화보)
  cn_A:     { front: true, petals: [{ a: [-100, -75], l: [0.85, 1], out: [0.2, 0.35], w: [0.2, 0.24] },
                       { a: [75, 110], l: [1, 1.15], out: [0.2, 0.35], w: [0.2, 0.24] },
                       { a: [-20, 20], l: [0.5, 0.75], th: [-0.1, 0.1], w: [0.24, 0.27] },
                       { a: [10, 25], l: [0.35, 0.5], out: [-0.3, -0.2], w: [0.2, 0.22] },
                       { a: [-25, -10], l: [0.35, 0.5], out: [-0.3, -0.2], w: [0.2, 0.22] }],
              dots: { n: [2, 3], shape: 'clump', size: [0.12, 0.2], at: [0.1, 0.15] }, ped: [0.1, 0.25], pedA: [20, 45] },
  cn_B:     { petals: [{ a: [0, 30], l: [1, 1], out: [0.2, 0.35], w: [0.2, 0.24] },
                       { a: [-110, -60], l: [0.7, 0.9], out: [0.1, 0.3], w: [0.19, 0.22] },
                       { p: 0.6, a: [-40, -20], l: [0.5, 0.7], out: [0, 0.2], w: [0.18, 0.2] },
                       { a: [-5, 5], l: [0.25, 0.4], out: [-0.2, 0], w: [0.22, 0.25] },
                       { a: [5, 15], l: [0.25, 0.4], out: [-0.2, 0], w: [0.22, 0.25] }],
              dots: { n: [1, 2], shape: 'comma', size: [0.1, 0.15], at: [0.25, 0.4] }, ped: [0.1, 0.25], pedA: [20, 45] },
  cn_C:     { nod: true, petals: [{ a: [-120, -90], l: [1, 1], out: [0.1, 0.3], w: [0.2, 0.23] },
                       { a: [-80, -60], l: [0.75, 0.85], out: [0.1, 0.25], w: [0.2, 0.23] },
                       { a: [-50, -20], l: [0.55, 0.65], out: [0, 0.2], w: [0.2, 0.23] },
                       { a: [20, 40], l: [0.25, 0.35], out: [-0.2, 0], w: [0.22, 0.25] }],
              dots: { n: [1, 3], shape: 'hook', size: [0.15, 0.3], at: [0.05, 0.15] }, ped: [0.1, 0.25], pedA: [30, 60] },
  cn_D:     { front: true, petals: [{ a: [15, 35], l: [0.8, 1], out: [-0.45, -0.25], w: [0.23, 0.26] },
                       { a: [-35, -15], l: [0.8, 1], out: [-0.45, -0.25], w: [0.23, 0.26] },
                       { p: 0.5, a: [-20, 0], l: [1, 1.2], th: [-0.1, 0.1], w: [0.17, 0.2] },
                       { a: [-5, 5], l: [0.25, 0.25], th: [-0.1, 0.1], w: [0.2, 0.22] }],
              dots: { n: [1, 2], shape: 'clump', size: [0.15, 0.2], at: [0.3, 0.45] }, ped: [0.1, 0.25], pedA: [20, 45] },
  cn_E:     { petals: [{ a: [-10, 10], l: [0.5, 0.7], out: [-0.2, 0], w: [0.28, 0.32], wpos: 0.5 },
                       { a: [-10, 10], l: [0.5, 0.7], out: [-0.2, 0], w: [0.26, 0.3], wpos: 0.5 },
                       { p: 0.4, a: [15, 25], l: [0.4, 0.4], th: [-0.1, 0.1], w: [0.14, 0.16] }],
              dots: { n: [0, 1], shape: 'round', size: [0.15, 0.15], at: [0.25, 0.35] }, ped: [0.1, 0.2], pedA: [15, 35] },
  cn_F:     { petals: [{ a: [-10, 10], l: [1, 1], out: [0.1, 0.2], w: [0.2, 0.23] },
                       { a: [90, 110], l: [0.8, 1], out: [0.1, 0.3], w: [0.19, 0.22] },
                       { a: [-110, -90], l: [0.7, 0.9], out: [0.1, 0.3], w: [0.19, 0.22] },
                       { a: [-5, 5], l: [0.25, 0.35], out: [-0.2, 0], w: [0.22, 0.25] }],
              dots: { n: [1, 2], shape: 'comma', size: [0.1, 0.15], at: [0.25, 0.35] }, ped: [0, 0.1], pedA: [10, 30] },
  cn_G:     { petals: [{ a: [-60, -30], l: [1, 1], out: [0.1, 0.3], w: [0.28, 0.32] },
                       { a: [-30, -10], l: [0.75, 0.85], out: [0.1, 0.2], w: [0.28, 0.32] },
                       { a: [-5, 10], l: [0.55, 0.65], th: [-0.1, 0.1], w: [0.28, 0.32] },
                       { p: 0.5, a: [20, 40], l: [0.45, 0.55], out: [0, 0.2], w: [0.26, 0.3] }],
              dots: { n: [2, 3], shape: 'hook', size: [0.2, 0.3], at: [0, 0.2], spread: 1.6 }, ped: [0.1, 0.2], pedA: [40, 70] },
  // 한국 (석파·추사·화첩·도권)
  kr_T1:    { up: true, petals: [{ a: [60, 90], l: [1, 1], th: [-0.3, -0.1], w: [0.21, 0.23] },
                       { a: [-20, 10], l: [0.8, 1], th: [-0.4, -0.2], w: [0.19, 0.21] },
                       { a: [160, 200], l: [0.6, 0.9], th: [-0.2, 0.2], w: [0.17, 0.19] },
                       { a: [20, 50], l: [0.35, 0.5], out: [-0.2, 0], w: [0.24, 0.26], blunt: true, tone: 1.1 },
                       { p: 0.4, a: [10, 30], l: [0.3, 0.4], out: [-0.2, 0], w: [0.22, 0.25], blunt: true, tone: 1.1 }],
              dots: { n: [2, 3], shape: 'hook', size: [0.15, 0.3], at: [0.05, 0.15], lift: 0.08 }, ped: [0.2, 0.5], pedA: [30, 60] },
  kr_T2:    { up: true, petals: [{ a: [10, 20], l: [0.6, 0.8], out: [-0.2, 0], w: [0.35, 0.45], wpos: 0.6, blunt: true },
                       { a: [-20, -10], l: [0.6, 0.8], out: [-0.2, 0], w: [0.35, 0.45], wpos: 0.6, blunt: true },
                       { p: 0.7, a: [50, 90], l: [1, 1], th: [-0.2, 0.2], w: [0.11, 0.13] }],
              dots: { n: [1, 2], shape: 'round', size: [0.25, 0.4], at: [0.15, 0.3] }, ped: [0.2, 0.4], pedA: [20, 45] },
  kr_T3:    { front: true, petals: [{ a: [-10, 10], l: [0.85, 1], th: [-0.15, 0.15], w: [0.22, 0.28] },
                       { a: [110, 130], l: [0.85, 1], out: [0.2, 0.4], w: [0.22, 0.28] },
                       { a: [-130, -110], l: [0.85, 1], out: [0.2, 0.4], w: [0.22, 0.28] },
                       { a: [25, 35], l: [0.35, 0.45], out: [-0.3, -0.1], w: [0.2, 0.22] },
                       { a: [-35, -25], l: [0.35, 0.45], out: [-0.3, -0.1], w: [0.2, 0.22] }],
              dots: { n: [3, 3], shape: 'comma', size: [0.15, 0.25], at: [0.12, 0.18], shan: true }, ped: [0.2, 0.4], pedA: [20, 45] },
  kr_T4:    { up: true, nod: true, petals: [{ a: [60, 90], l: [1, 1], th: [-0.4, -0.2], w: [0.21, 0.23] },
                       { a: [-20, 10], l: [0.4, 0.5], th: [-0.3, -0.1], w: [0.19, 0.21] },
                       { a: [160, 200], l: [0.6, 0.9], th: [-0.2, 0.2], w: [0.17, 0.19] },
                       { a: [20, 50], l: [0.35, 0.5], out: [-0.2, 0], w: [0.24, 0.26], blunt: true, tone: 1.1 }],
              dots: { n: [1, 2], shape: 'hook', size: [0.15, 0.25], at: [0.05, 0.15] }, ped: [0, 0.2], pedA: [20, 40] },
  kr_T5:    { petals: [{ a: [-10, 10], l: [0.4, 0.6], out: [-0.1, 0.1], w: [0.3, 0.4], wpos: 0.65 },
                       { p: 0.5, a: [5, 15], l: [0.4, 0.6], out: [0, 0.15], w: [0.28, 0.34], wpos: 0.65 }],
              dots: { n: [0, 1], shape: 'round', size: [0.15, 0.15], at: [0.4, 0.55] }, ped: [0.2, 0.4], pedA: [20, 40] },
  kr_T6:    { petals: [{ a: [-35, -10], l: [0.5, 0.7], out: [0, 0.3], w: [0.2, 0.24], tone: 1.3 },
                       { a: [10, 35], l: [0.5, 0.7], out: [0, 0.3], w: [0.2, 0.24], tone: 1.3 },
                       { p: 0.5, a: [-10, 10], l: [0.5, 0.6], th: [-0.2, 0.2], w: [0.2, 0.24], tone: 1.3 }],
              dots: { n: [1, 1], shape: 'round', size: [0.38, 0.5], at: [0.12, 0.2] }, ped: [0.1, 0.3], pedA: [20, 45] },
  chusa:    { up: true, petals: [{ a: [-30, -10], l: [1, 1], th: [-0.2, 0.1], w: [0.35, 0.45], wpos: 0.5, blunt: true },
                       { a: [10, 40], l: [0.8, 1], th: [-0.1, 0.2], w: [0.35, 0.45], wpos: 0.5, blunt: true },
                       { p: 0.5, a: [60, 90], l: [0.6, 0.8], th: [-0.2, 0.2], w: [0.28, 0.32], blunt: true }],
              dots: { n: [1, 1], shape: 'round', size: [0.25, 0.3], at: [0.05, 0.15] }, ped: [0.1, 0.3], pedA: [10, 30] },
};
// 화파: 그림마다 하나. hye: 꽃대 하나에 여러 송이일 확률, size: 송이 크기 P/L, stalks: [최소, 최대, 보통 하한, 보통 상한],
// per: 꽃대당 송이 [최소, 최대, 보통 하한, 보통 상한], stalkL: 꽃대 길이/L, ratio: 한 포기 안 최장/최단 꽃대 최소 비,
// seg: 송이가 달리기 시작하는 지점, curve: 꽃대 휨 비율, above: 꽃대 하나가 잎 위로 솟을 확률, tone: 꽃잎 먹
const SCHOOLS = {
  seokpa: { name: '석파식 혜란', types: { kr_T1: 45, kr_T4: 18, kr_T2: 14, kr_T3: 5, kr_T5: 5 }, tip: 'kr_T5', hye: 0.95, size: [0.05, 0.08],
            stalks: [1, 4, 2, 3], per: [3, 7, 3, 6], stalkL: [0.35, 0.6], ratio: 1.3, seg: [0.35, 0.45], curve: { C: 60, straight: 20, droop: 20 }, above: 0.05 },
  min:    { name: '운미식', types: { min_bud: 45, min_v: 30, min_side: 15 }, tip: 'min_tip', hye: 0.9, size: [0.06, 0.14],
            stalks: [1, 8, 2, 5], per: [1, 8, 3, 6], stalkL: [0.2, 0.9], ratio: 2, seg: [0.4, 0.55], curve: { straight: 30, C: 45, S: 15, droop: 10 }, above: 0.35 },
  chusa:  { name: '추사식 춘란', types: { chusa: 60, kr_T1: 25, kr_T3: 15 }, tip: null, hye: 0, size: [0.15, 0.22],
            stalks: [1, 3, 1, 2], per: [1, 1, 1, 1], stalkL: [0.3, 0.45], ratio: 1.2, seg: [1, 1], curve: { straight: 80, C: 20 }, above: 0 },
  qgz:    { name: '강국충식 춘란', types: { cn_A: 15, cn_B: 35, cn_C: 15, cn_D: 10, cn_E: 10, cn_F: 15 }, tip: null, hye: 0, size: [0.08, 0.15],
            stalks: [2, 3, 2, 3], per: [1, 1, 1, 1], stalkL: [0.15, 0.55], ratio: 1.5, seg: [1, 1], curve: { straight: 55, C: 35, S: 10 }, above: 0, varyPose: true },
  sun:    { name: '손극홍식', types: { cn_G: 50, cn_C: 30, cn_B: 20 }, tip: null, hye: 0.8, size: [0.06, 0.1],
            stalks: [2, 5, 2, 4], per: [1, 3, 1, 3], stalkL: [0.15, 0.4], ratio: 1.4, seg: [0.5, 0.7], curve: { straight: 80, C: 20 }, above: 0 },
  album:  { name: '화첩식 작은 송이', types: { kr_T2: 35, kr_T6: 25, kr_T1: 20, kr_T5: 20 }, tip: 'kr_T5', hye: 1, size: [0.035, 0.06],
            stalks: [2, 5, 2, 4], per: [3, 9, 4, 7], stalkL: [0.3, 0.65], ratio: 1.5, seg: [0.4, 0.5], curve: { straight: 40, S: 30, C: 30 }, above: 0.2 },
  arch:   { name: '긴 아치 꽃대', types: { kr_T1: 40, kr_T4: 22, kr_T3: 13, kr_T2: 15 }, tip: 'kr_T5', hye: 1, size: [0.06, 0.11],
            stalks: [1, 4, 1, 3], per: [4, 9, 5, 7], stalkL: [0.5, 0.9], ratio: 1.3, seg: [0.3, 0.4], curve: { C: 50, droop: 50 }, above: 0.6 },
};
// 화풍별 화파 가중치
const STYLE_SCHOOLS = { seokpa: { seokpa: 3, arch: 1, album: 1 }, chusa: { chusa: 3, qgz: 1 }, unmi: { min: 4, album: 1 }, ming: { qgz: 2, sun: 1.5, arch: 1 } };

const _fx = new Float32Array(SEG + 1), _fy = new Float32Array(SEG + 1), _ft = new Float32Array(SEG + 1);
function placeChild(c, xs, ys, ths, n) {
  const i = Math.min(n, Math.max(0, Math.round(c.pu * n))), dt = ths[i] - c.tRest;
  const cs = Math.cos(dt), sn = Math.sin(dt);
  c.bx = xs[i] + c.ox * cs - c.oy * sn; c.by = ys[i] + c.ox * sn + c.oy * cs;
  c.th0 = c.th0Rest + dt;
}
function attachChild(stalk, c, pu) {
  const i = Math.round(pu * SEG);
  c.pu = pu; c.tRest = _ft[i]; c.ox = c.bx - _fx[i]; c.oy = c.by - _fy[i]; c.th0Rest = c.th0;
  c.static = true;
  (stalk.kids = stalk.kids || []).push(c);
}
const rng2 = (r, a) => a[0] + (a[1] - a[0]) * r();
// 송이 하나: 기부 B, 바라보는 방향 f, 꽃잎 길이 P. 반환 { petals, dots }
function makeBloom(r, type, B, f, P, tone, st) {
  const T = FTYPES[type], petals = [], dots = [];
  // 거울상: 'up' 유형은 +쪽이 화면 위가 되게, 나머지는 무작위
  const sg = T.up && Math.abs(Math.cos(f)) > 0.15 ? (Math.cos(f) >= 0 ? 1 : -1) : (r() < 0.5 ? 1 : -1);
  for (const pt of T.petals) {
    if (pt.p !== undefined && r() > pt.p) continue;
    const ad = rng2(r, pt.a) * sg, a = f + ad * DEG, len = rng2(r, pt.l) * P;
    let Th = pt.out ? Math.sign(ad || (r() - 0.5)) * rng2(r, pt.out) : sg * rng2(r, pt.th || [-0.1, 0.1]);
    Th *= 1 + (r() - 0.5) * 0.4;
    petals.push(stroke({ role: 'petal', petal: true, wpos: pt.wpos ?? 0.42, blunt: !!pt.blunt,
      bx: B[0] + Math.cos(a) * P * 0.04, by: B[1] + Math.sin(a) * P * 0.04, th0: a - Th * 0.5, Th, q: 1.15, L: len,
      maxW: rng2(r, pt.w) * P, dark: Math.min(0.75, tone * (pt.tone || 1) * (0.92 + 0.16 * r())), pool: 0.35,
      load: st.ink * (0.8 + 0.2 * r()), drain: 0.4, dry: st.dry * 0.5, seed: r() * 100, st }));
  }
  const D = T.dots, nd = Math.round(rng2(r, D.n));
  if (nd > 0) {
    const sz = rng2(r, D.size) * P, at = rng2(r, D.at) * P, nrm = f + Math.PI / 2;
    const c0 = [B[0] + Math.cos(f) * at + Math.cos(nrm) * sg * (D.lift || 0) * P, B[1] + Math.sin(f) * at + Math.sin(nrm) * sg * (D.lift || 0) * P];
    for (let k = 0; k < nd; k++) {
      const o = nd === 1 ? 0 : (k / (nd - 1) - 0.5) * 2;            // -1..1
      const sp = (D.spread || 1) * sz * 0.55;
      const lift = D.shan && k === 1 ? 0.12 * P : 0;
      const x = c0[0] + Math.cos(nrm) * o * sp + Math.cos(f) * (lift + (r() - 0.5) * 0.04 * P);
      const y = c0[1] + Math.sin(nrm) * o * sp + Math.sin(f) * (lift + (r() - 0.5) * 0.04 * P);
      const shape = D.shape === 'clump' ? (k === 0 ? 'round' : 'comma') : D.shape;
      const s0 = D.shape === 'clump' && k > 0 ? sz * 0.6 : sz * (0.85 + 0.3 * r());
      const base = { role: 'dot', dot: true, dotShape: shape, dark: 0.9 + 0.07 * r(), pool: 0.1, load: 1.15, drain: 0.1, dry: 0.05, seed: r() * 100 };
      if (shape === 'round' || shape === 'cap') {
        dots.push(stroke(Object.assign(base, { bx: x - Math.cos(f) * s0 * 0.5, by: y - Math.sin(f) * s0 * 0.5, th0: f + (r() - 0.5) * 0.6, Th: 0, L: s0, maxW: s0 * (0.8 + 0.2 * r()) })));
      } else if (shape === 'comma') {
        dots.push(stroke(Object.assign(base, { bx: x, by: y, th0: f + Math.PI + o * 0.6 + (r() - 0.5) * 0.8, Th: (r() < 0.5 ? 1 : -1) * (1.2 + 0.8 * r()), q: 0.8, L: s0 * 1.4, maxW: s0 * 0.42 })));
      } else {                       // hook: 之·乙형 갈고리 (S로 한 번 꺾임)
        const sgn = r() < 0.5 ? 1 : -1;
        dots.push(stroke(Object.assign(base, { bx: x, by: y, th0: f + Math.PI / 2 * sgn + (r() - 0.5) * 0.6, Th: sgn * (1.6 + 0.8 * r()), q: 0.9, L: s0 * 1.6, maxW: s0 * 0.26,
          kinkU: 0.55, kinkA: -sgn * (0.9 + 0.6 * r()) })));
      }
    }
  }
  return { petals, dots };
}
// 꽃대의 휨: 직선/C/S/처짐
function stalkCurve(r, kind, s) {
  if (kind === 'straight') return { Th: -s * 0.15 * r(), q: 1.3 };
  if (kind === 'C') return { Th: -s * (0.3 + 0.4 * r()), q: 1.2 };
  if (kind === 'S') return { Th: -s * (0.4 + 0.3 * r()), q: 1.2, kinkU: 0.55, kinkA: s * (0.5 + 0.4 * r()) };
  return { Th: -s * (0.9 + 0.6 * r()), q: 2 };                 // droop
}
// 무더기 하나의 꽃. n: 꽃대 수
// rks (선택): 바위 아는 포기(cl.rockAware, 문법 층이 cl.grown 을 남김)일 때 꽃대 끝이 바위 안에 들지 않게 볼 바위 목록
function makeFlowers(cl, r, W, H, sc, nStalk, leafMaxW, rks) {
  // 바위 아는 포기: 꽃은 빈 쪽(cl.flowerSide)으로, 늘어지는(droop)·매달린(hang) 포기는 꽃대가 옆으로 나와 처지고 꽃이 숙임
  const ra = !!(cl.rockAware && cl.grown), axis = ra ? cl.grown.axis : cl.axis;
  const R = (a, b) => a + (b - a) * r(), s = ra ? (cl.flowerSide || cl.grown.open || cl.s) : cl.s, out = [], dots = [], st = cl.style;
  const hanging = ra ? (cl.grown.habit === 'droop' || cl.grown.habit === 'hang') : Math.sin(cl.axis) < 0.3;
  const ct = cl.tone ?? 1, dotT = 0.55 + 0.45 * ct;               // 담묵 포기는 꽃도 옅게 (점심은 조금 덜)
  // 꽃대 길이: 범위 안에서 뽑되 한 포기 안 최장/최단 비를 지킴
  let Ls = []; for (let k = 0; k < nStalk; k++) Ls.push(R(...sc.stalkL));
  if (nStalk > 1) { const mx = Math.max(...Ls), mn = Math.min(...Ls); if (mx / mn < sc.ratio) { const i = Ls.indexOf(mn); Ls[i] = Math.max(0.12, mx / (sc.ratio * R(1, 1.3))); } }
  if (r() < sc.above) Ls[Math.floor(r() * nStalk)] = R(0.85, 1.05);    // 잎 위로 솟는 꽃대 하나
  let lastType = null, fronts = 0;
  const pickType = (exclude) => {
    const o = Object.assign({}, sc.types);
    if (sc.varyPose && lastType) o[lastType] = 0;                    // 강국충: 같은 자세 연속 금지
    if (fronts >= 1) for (const k in o) if (FTYPES[k].front) o[k] = 0; // 정면형은 포기당 하나까지
    if (exclude) o[exclude] = 0;
    const t = pickW(r, o); lastType = t; if (FTYPES[t].front) fronts++; return t;
  };
  for (let k = 0; k < nStalk; k++) {
    const hye = r() < sc.hye;
    const L = cl.Lm * Ls[k];
    const ck = pickW(r, sc.curve), curve = stalkCurve(r, ra && hanging ? 'droop' : ck, s);
    const th0 = ra ? (hanging ? Math.PI / 2 - s * R(55, 90) * DEG : axis - s * R(-20, 30) * DEG)
      : hanging ? Math.PI / 2 - s * R(20, 60) * DEG : cl.axis - s * R(-15, 45) * DEG;
    const stalk = stroke(Object.assign({ role: 'stalk', bx: cl.bx + R(-1, 1) * cl.rb, by: cl.by + R(0, 0.5) * cl.rb, th0, L,
      maxW: leafMaxW * R(0.15, 0.26), tip: 0.6, widthVar: 0.25, turns: [], dark: R(0.34, 0.44) * ct, pool: 0.3,
      load: st.ink * 0.85, drain: 0.5, dry: st.dry * 0.8, seed: r() * 100, st }, curve));
    fitLeaf(stalk, W, H, cl); testPath(stalk);
    if (ra && rks && rks.length && cl.z !== 'behind') {
      // 꽃대 위 2/3 와 끝 너머 송이 자리(0.15L)가 바위 안이면, 빈 쪽·위로 돌리고 줄인 후보 중 가장 덜 드는 것
      const inR = (x, y) => rks.some(rk => Rock.contains(rk, x, y));
      const cnt = () => {
        let n = 0;
        for (let i = Math.round(TSEG / 3); i <= TSEG; i += 2) if (inR(stalk.px[i], stalk.py[i])) n++;
        const a = Math.atan2(stalk.py[TSEG] - stalk.py[TSEG - 2], stalk.px[TSEG] - stalk.px[TSEG - 2]);
        if (inR(stalk.px[TSEG] + Math.cos(a) * stalk.L * 0.15, stalk.py[TSEG] + Math.sin(a) * stalk.L * 0.15)) n += 3;
        return n;
      };
      const th00 = stalk.th0, L00 = stalk.L;
      let best = { n: cnt(), th0: th00, L: stalk.L };
      const TRY = [[-15, 1], [-30, 0.9], [15, 1], [-45, 0.8], [30, 0.85], [-60, 0.75], [0, 0.7], [-20, 0.6], [45, 0.7], [-80, 0.65]];
      for (let t = 0; t < TRY.length && best.n; t++) {
        stalk.th0 = th00 + s * TRY[t][0] * DEG; stalk.L = L00 * TRY[t][1];   // 각이 음수면 빈 쪽(s)으로 돌림
        fitLeaf(stalk, W, H, cl); testPath(stalk);
        const n = cnt(); if (n < best.n) best = { n, th0: stalk.th0, L: stalk.L };
      }
      stalk.th0 = best.th0; stalk.L = best.L; testPath(stalk);
    }
    leafPath(stalk, SEG, _fx, _fy, _ft, true);
    out.push(stalk);
    // 송이 크기는 잎 길이 비례이되, 잎이 아주 긴 화첩·가로 화폭에서 꽃이 지나치게 커지지 않게 화면 높이로 상한
    const P0 = Math.min(cl.Lm * R(...sc.size), H * R(0.045, 0.07) * (sc.size[0] > 0.12 ? 1.2 : 1)) * (cl.sub ? 0.85 : 1);
    const tone = (st.inkMode === 'pale' ? R(0.26, 0.32) : R(0.26, 0.36)) * ct;
    const node = (u) => { const i = Math.min(SEG, Math.round(u * SEG)); return [i, _fx[i], _fy[i], _ft[i]]; };
    const bract = (u, sd, len) => {
      const [i, x, y, t] = node(u);
      const c = stroke({ role: 'bract', petal: true, wpos: 0.4, bx: x, by: y, th0: t + sd * R(25, 50) * DEG, Th: -sd * R(0.1, 0.3), L: len,
        maxW: len * 0.16, dark: tone * 0.95, pool: 0.3, load: st.ink * 0.8, drain: 0.4, dry: st.dry * 0.5, seed: r() * 100, st });
      attachChild(stalk, c, u); out.push(c);
    };
    // 송이 자리
    const spots = [];
    if (hye) {
      const n = r() < 0.8 ? Math.round(R(sc.per[2], sc.per[3])) : Math.round(R(sc.per[0], sc.per[1]));
      const u0 = R(...sc.seg), sd0 = r() < 0.5 ? 1 : -1;
      for (let j = 0; j < n; j++) {
        const t = Math.pow((j + R(0.3, 0.7)) / n, 0.8);                // 위로 갈수록 촘촘
        spots.push({ u: Math.min(0.97, u0 + (1 - u0) * t), side: j % 2 ? sd0 : -sd0, sz: 1 - 0.4 * t, tip: false });
      }
      spots.push({ u: 1, side: sd0, sz: 0.65, tip: true });            // 끝은 봉오리
      for (let b = 0, nb = 1 + Math.floor(r() * 2); b < nb; b++) bract(R(0.12, u0 - 0.05), r() < 0.5 ? 1 : -1, P0 * R(0.4, 0.9));
    } else {
      spots.push({ u: 1, side: r() < 0.5 ? 1 : -1, sz: 1, tip: false, single: true });
      for (let b = 0, nb = 1 + Math.floor(r() * 2); b < nb; b++) bract(R(0.25, 0.85), r() < 0.5 ? 1 : -1, P0 * R(0.4, 0.7));
    }
    for (const sp of spots) {
      const type = sp.tip ? (sc.tip || pickType()) : pickType(hye ? null : null);
      const T = FTYPES[type], P = P0 * sp.sz * (T.big || 1) * R(0.85, 1.15);
      const [i, x, y, t] = node(sp.u);
      let f, B;
      if (sp.u >= 0.999) {                                           // 꽃대 끝: 꽃자루 없이
        f = t + sp.side * R(0, sp.single ? 45 : 20) * DEG; B = [x, y];
      } else {                                                       // 꽃자루를 내고 그 끝에
        const pa = t + sp.side * R(...T.pedA) * DEG, pl = R(...T.ped) * P;
        B = [x + Math.cos(pa) * pl, y + Math.sin(pa) * pl];
        f = pa + sp.side * R(0, 15) * DEG;
        if (pl > 1) {
          const pd = stroke({ role: 'pedicel', bx: x, by: y, th0: pa, Th: sp.side * R(0, 0.3), L: pl, maxW: stalk.maxW * 0.8, tip: 0.5, widthVar: 0.2,
            // 꽃자루 먹: 한 손(st)의 먹 양·마름 (예전에는 가려진 지역 변수 P 를 읽어 NaN 이었음, 2026-11-27 통합 때 고침)
turns: [], dark: stalk.dark, pool: 0.3, load: st.ink * 0.8, drain: 0.5, dry: st.dry * 0.6, seed: r() * 100, st });
          attachChild(stalk, pd, sp.u); out.push(pd);
        }
        if (r() < 0.5) bract(sp.u, -sp.side, P0 * R(0.4, 0.8));     // 마디의 포엽
      }
      if (T.nod || (ra && hanging)) {                                // 숙인 꽃: 더 아래를 향하는 쪽으로 60~110° 돌림
        const d = R(60, 110) * DEG;
        f = Math.sin(f + d) < Math.sin(f - d) ? f + d : f - d;
      }
      const bl = makeBloom(r, type, B, f, P, tone, st);
      for (const c of bl.petals) { attachChild(stalk, c, Math.min(1, sp.u)); out.push(c); }
      for (const c of bl.dots) { c.dark *= dotT; attachChild(stalk, c, Math.min(1, sp.u)); dots.push(c); }
    }
  }
  for (const c of out.concat(dots)) if (c.role !== 'stalk') testPath(c);
  if (cl.rockAware && cl.z === 'behind') for (const c of out.concat(dots)) c.behind = true;   // 뒤 포기의 꽃도 바위 외피 밖에만
  return { strokes: out, dots };
}
const FLOWER_SCHOOL_OPTS = Object.keys(SCHOOLS);
// 그림 전체의 꽃: 화파를 고르고 무더기에 꽃대를 나눔 (레퍼런스: 그림당 꽃 없는 경우 거의 없음)
function addFlowers(plan, r, W, H, lay, own) {
  const fl = lay.hand.flower;                       // 꽃 화파 선택은 한 손(hand)에 실려 옴
  if (fl === 'none') return [];
  const key = SCHOOLS[fl] ? fl : pickW(r, STYLE_SCHOOLS[lay.style] || { seokpa: 1 });
  const sc = SCHOOLS[key];
  const all = [], dots = [];
  plan.clumps.forEach((cl, k) => {
    const st = sc.stalks;
    let n = r() < 0.8 ? Math.round(R0(r, st[2], st[3])) : Math.round(R0(r, st[0], st[1]));
    if (k > 0) n = Math.round(n * (0.3 + 0.4 * r()));             // 손님 무더기는 꽃대가 적음
    if (cl.rockAware && (cl.flowers ?? cl.nFlowers) != null) n = Math.max(0, Math.round(cl.flowers ?? cl.nFlowers));   // 계획 층이 정한 꽃 수 cl.flowers (주 3~5, 객 0~2)
    if (!n) return;
    const rks = cl.rockAware ? Rock.flatten(plan.rocks || []) : null;
    const f = makeFlowers(cl, r, W, H, sc, n, cl.wU * 0.0065 * cl.style.width, rks);
    all.push(...f.strokes); dots.push(...f.dots);
    if (own) for (const s of f.strokes) if (s.role === 'stalk') {      // 소속 표지: 꽃대 하나 = 꽃 하나 (꽃자루·포엽·꽃잎·점심은 꽃대의 kids)
      const o = { c: k, f: own.nf = (own.nf || 0) + 1 }; own.set(s, o); for (const kd of s.kids || []) own.set(kd, o);
    }
  });
  plan.flowerType = key;
  if (window.Brush && Brush.cur) Brush.flowers(all.concat(dots));   // 붓 층: 꽃도 같은 손 (꽃대마다 적심, 점심은 새 농묵)
  return all.concat(dots);       // 점심은 맨 마지막에
}
const R0 = (r, a, b) => a + (b - a) * r();

// ───────────────────────── 계획 (章法) ─────────────────────────
// 계획은 engine/compose.js(Compose.make)가 함: 바위 자리·포기 밑동(단)·잎 끝 겨냥·화제 자리를 그리기 전에 정함.

// 저해상도 먹 지도로 계획 점수 매기기 (낮을수록 좋음)
function scorePlan(sc, W, H) {
  const N = 24, g = new Uint8Array(N * N);
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, mx = 0, my = 0, m = 0, shr = 0;
  const mark = (x, y) => { const i = Math.floor(x / W * N), j = Math.floor(y / H * N); if (i >= 0 && i < N && j >= 0 && j < N) g[j * N + i] = 1; };
  for (const lf of sc.leaves) {
    shr += lf.shrunk || 0;
    for (let i = 0; i <= TSEG; i++) {
      const x = lf.px[i], y = lf.py[i]; mark(x, y);
      minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y);
      mx += x; my += y; m++;
    }
  }
  for (const rk of sc.rocks) for (const p of rk.pts) mark(p[0], p[1]);
  // 가장 큰 빈 직사각형 (히스토그램 방식)
  const hgt = new Array(N).fill(0); let empty = 0;
  for (let j = N - 1; j >= 0; j--) {
    for (let i = 0; i < N; i++) hgt[i] = g[j * N + i] ? 0 : hgt[i] + 1;
    for (let i = 0; i < N; i++) { let h = hgt[i]; for (let k = i; k < N && h; k++) { h = Math.min(h, hgt[k]); empty = Math.max(empty, h * (k - i + 1)); } }
  }
  const box = Math.max(0, (maxx - minx) * (maxy - miny)) / (W * H), emp = empty / (N * N), cx = mx / m / W;
  const tall = sc.layout.format === 'tall', fr = sc.plan.frame || {};
  let pen = 0;
  if (tall && fr.arche && fr.arche !== 'classic') {
    // 세로 족자 (구도 틀이 있는 계획): 레퍼런스 난 위 끝 0.15(0.10–0.25), 세로 범위 0.75(0.65–0.85)
    const top = 1 - maxy / H, bot = 1 - miny / H, z = sc.plan.text && sc.plan.text.on ? sc.plan.text.zone : null;
    pen += Math.max(0, top - fr.topGoal - 0.05) * 5;                   // 계획한 높이까지 잎이 오르지 못함
    pen += Math.max(0, 0.62 - (bot - top)) * (fr.nl > 1 ? 3 : 1);     // 세로를 덜 채움
    if (z) {                                                           // 비워 둔 화제 자리에 잎·바위가 들어옴
      const zy0 = H - z.y1, zy1 = H - z.y0, inZ = (x, y) => x > z.x0 && x < z.x1 && y > zy0 && y < zy1;
      let n = 0, k = 0;
      for (const lf of sc.leaves) for (let i = 0; i <= TSEG; i += 2) { n++; if (inZ(lf.px[i], lf.py[i])) k++; }
      for (const rk of sc.rocks) for (const p of rk.pts) if (inZ(p[0], p[1])) k += 2;
      if (k) pen += 0.4 + Math.min(3, k / Math.max(1, n) * 40);
    }
    pen += Math.max(0, box - 0.75) * 4;                                // 꽉 참
  } else {
    // 목표 (레퍼런스 plant_cover: 세로 0.32~0.53, 화첩 0.56~0.76, 가로 0.5~0.67)
    const [bLo, bHi, eMin] = tall ? [0.25, 0.6, 0.28] : [0.4, 0.8, 0.15];
    pen += Math.max(0, bLo - box) * 6 + Math.max(0, box - bHi) * 4;     // 난이 너무 작거나 꽉 참
    pen += Math.max(0, eMin - emp) * 5;                                 // 크게 비운 곳(화제 자리)이 있어야 함
    if (tall) pen += Math.max(0, emp - 0.55) * 4;                       // 세로 족자에서 지나치게 빈 화면
  }
  pen += Math.abs(cx - 0.5) < 0.04 ? 0.3 : 0;                          // 정가운데 대칭은 피함
  pen += Math.max(0, Math.abs(cx - 0.5) - 0.3) * 4;                    // 한쪽에 너무 몰림
  pen += shr * 0.04;                                                   // 계획한 잎이 화면에 안 들어감
  return { pen, box, emp, cx, shr };
}

// 화제 자리: 잎·꽃·바위·땅이 없는 가장 좋은 직사각형. 세로로 쓰는 글이라 세로로 긴 것, 위쪽에 있는 것을 조금 더 침.
// within(화면 좌표)을 주면 그 안에서만 찾음 (계획에서 비워 둔 화제 자리를 실제로 빈 만큼 줄임)
// 반환은 화면 좌표(y 아래로) { x0, y0, x1, y1 }
function findVoid(sc, W, H, N = 36, within) {
  const g = new Uint8Array(N * N);                     // 행 0 = 화면 위
  const mark = (x, y, rad = 1) => { const i = Math.floor(x / W * N), j = Math.floor((H - y) / H * N);
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) { const a = i + di, b = j + dj; if (a >= 0 && a < N && b >= 0 && b < N) g[b * N + a] = 1; } };
  for (const lf of sc.leaves) for (let i = 0; i <= TSEG; i++) mark(lf.px[i], lf.py[i]);
  for (const st of sc.extra || []) if (st.px) for (let i = 0; i <= TSEG; i += 4) mark(st.px[i], st.py[i], 0);
  for (const rk of sc.rocks) {
    for (const p of rk.pts) mark(p[0], p[1]);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N * W, y = H - (j + 0.5) / N * H; if (pointInPoly(rk.pts, x, y)) g[j * N + i] = 1; }
  }
  for (let k = 0; k < N; k++) { g[k] = 1; g[(N - 1) * N + k] = 1; g[k * N] = 1; g[k * N + N - 1] = 1; }   // 화면 가장자리 여백
  if (within) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * W, y = (j + 0.5) / N * H;
    if (x < within.x0 || x > within.x1 || y < within.y0 || y > within.y1) g[j * N + i] = 1;
  }
  const hgt = new Array(N).fill(0); let best = null;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) hgt[i] = g[j * N + i] ? 0 : hgt[i] + 1;
    for (let i = 0; i < N; i++) {
      let h = hgt[i];
      for (let k = i; k < N && h; k++) {
        h = Math.min(h, hgt[k]);
        const w = k - i + 1, area = w * h / (N * N), cellW = W / N, cellH = H / N;
        const aspect = (h * cellH) / (w * cellW), top = 1 - (j - h + 1) / N;
        const score = area * (0.75 + 0.25 * Math.min(1.5, aspect)) * (0.85 + 0.3 * top);
        if (!best || score > best.score) best = { score, i0: i, i1: k + 1, j0: j - h + 1, j1: j + 1 };
      }
    }
  }
  if (!best) return null;
  return { x0: best.i0 / N * W, x1: best.i1 / N * W, y0: best.j0 / N * H, y1: best.j1 / N * H };
}

// ───────────────────────── 카드 계획의 점수·화제 윤곽 (영역이 default 가 아닐 때만) ─────────────────────────
// 바위가 떠 있지 않은가: 화면 가장자리에서 잘리거나(닿거나) 밑변에 앉아야 함
function rockGrounded(rk, W, H) {
  const b = rk.bb, e = 0.012;
  const sit = rk.spec && (rk.spec.kind === 'standing' || rk.spec.kind === 'low') ? 0.06 : 0.025;   // 선 돌·낮은 돌은 밑동 땅(아래 단 0.94~1.0)에 앉아도 됨
  return b.x0 <= W * e || b.x1 >= W * (1 - e) || b.y0 <= H * sit || b.y1 >= H * (1 - e);
}
// 카드의 의도를 얼마나 이뤘는지 재는 양의 점수 (높을수록 좋음, pen = −value 로 makeScene 과 맞춤)
//  주 勢가 화면을 가로지름 · 계획한 끝점에 닿음 · 비울 곳이 비어 있음 · 화제 자리가 비어 있음 · 반세가 대응함 · 난 크기가 영역 범위 · 바위가 떠 있지 않음
function scoreCard(sc, W, H) {
  const base = scorePlan(sc, W, H);                      // 난 상자·빈 곳 지표만 씀 (default 의 벌점은 쓰지 않음)
  const pl = sc.plan, cd = pl.card || {}, reg = sc.layout.region || {};
  const N = 32, g = new Uint8Array(N * N);              // 행 0 = 화면 아래 (y 위로)
  const mark = (x, y) => { const i = Math.floor(x / W * N), j = Math.floor(y / H * N); if (i >= 0 && i < N && j >= 0 && j < N) g[j * N + i] = 1; };
  for (const lf of sc.leaves) for (let i = 0; i <= TSEG; i++) mark(lf.px[i], lf.py[i]);
  for (const rk of sc.rocks) {
    for (const p of rk.pts) mark(p[0], p[1]);
    const b = rk.bb;
    for (let j = Math.max(0, Math.floor(b.y0 / H * N)); j < Math.min(N, Math.ceil(b.y1 / H * N)); j++)
      for (let i = Math.max(0, Math.floor(b.x0 / W * N)); i < Math.min(N, Math.ceil(b.x1 / W * N)); i++)
        if (pointInPoly(rk.pts, (i + 0.5) / N * W, (j + 0.5) / N * H)) g[j * N + i] = 1;
  }
  const free = q => {                                    // 사각형(y 위로 px) 안의 빈 칸 비율
    let n = 0, k = 0;
    for (let j = Math.max(0, Math.floor(q.y0 / H * N)); j < Math.min(N, Math.ceil(q.y1 / H * N)); j++)
      for (let i = Math.max(0, Math.floor(q.x0 / W * N)); i < Math.min(N, Math.ceil(q.x1 / W * N)); i++) { n++; if (!g[j * N + i]) k++; }
    return n ? k / n : 1;
  };
  const host = pl.clumps[0], hl = sc.leaves.filter(l => l.role !== 'sheath' && l.px && Math.hypot(l.bx - host.bx, l.by - host.by) < 0.05 * H);
  // 주 勢: 주 포기 잎(주인공 잎 포함) 가운데 화면 안에서 밑동부터 가장 멀리 가로지른 폭 / 카드의 reach
  let mCross = 0, mTip = 0, ext = 0;
  for (const l of hl) for (let i = 0; i <= TSEG; i++) ext = Math.max(ext, Math.abs(Math.min(W, Math.max(0, l.px[i])) - host.bx));
  mCross = Math.min(1, ext / W / ((cd.main && cd.main.reach) || 0.6));
  // 계획한 끝점: 대표 잎(주인공 잎이 아닌 'main', 없으면 가장 긴 잎)의 끝이 겨냥점에 닿음
  const main = hl.find(l => l.role === 'main' && !l.hero) || hl.slice().sort((a, b) => b.L - a.L)[0];
  // (문법 층이 주인공 잎을 먼저 긋고 부채를 줄여 그리므로 거리 대신 방향으로 잼: 30° 어긋나면 0)
  if (main) mTip = 1 - Math.min(1, Math.abs(angN(Math.atan2(main.py[TSEG] - host.by, main.px[TSEG] - host.bx) - Math.atan2(host.target[1] - host.by, host.target[0] - host.bx))) / (30 * DEG));
  // 난 상자(화면 안으로 자른 것)
  let bx0 = W, bx1 = 0, by0 = H, by1 = 0;
  for (const l of sc.leaves) if (l.px) for (let i = 0; i <= TSEG; i += 2) {
    const x = Math.min(W, Math.max(0, l.px[i])), y = Math.min(H, Math.max(0, l.py[i]));
    bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y);
  }
  const cover = Math.max(0, (bx1 - bx0) * (by1 - by0)) / (W * H);
  let inkN = 0; for (let k = 0; k < N * N; k++) inkN += g[k];
  const ink = inkN / (N * N);                            // 먹이 닿은 칸 비율 (성근 그림과 덤불을 가름)
  const voids = cd.voids || [];
  const mVoid = voids.length ? voids.reduce((a, v) => a + free(v), 0) / voids.length : 1;
  const z = pl.text && pl.text.on && pl.text.zone;
  const mText = z ? free({ x0: z.x0, x1: z.x1, y0: H - z.y1, y1: H - z.y0 }) : 1;
  // 반세: 반대쪽으로 뻗는 잎(주 무더기 잎 가운데 휩쓸리는 반대쪽 φ<−10°)이 15~40% 이거나, 둘째 포기가 있음
  let mCounter = 1;
  if (cd.counterOn === 'leaves' && hl.length) { const f = hl.filter(l => l.phiDeg < -10).length / hl.length; mCounter = f < 0.15 ? f / 0.15 : f > 0.45 ? Math.max(0, 1 - (f - 0.45) * 3) : 1; }
  else if (cd.counterOn === 'clump') mCounter = pl.clumps.length > 1 ? 1 : 0;
  const [cLo, cHi] = reg.cover || [0.08, 0.3];
  const mCover = 1 - Math.min(1, Math.max(0, cLo - ink, ink - cHi) * 8);
  // 밑 규칙(CONTRACT 6, DECISION 1.3): form 바위는 Rock.footOk(밑 처리까지 앎), 예전 바위는 테두리·땅 닿음만
  const footOk = rk => rk.form && Rock.footOk ? Rock.footOk(rk, W, H) : rockGrounded(rk, W, H);
  const rockBad = (pl.rocks || []).filter(rk => !footOk(rk)).length;
  const value = 2 * mCross + mTip + 1.5 * mVoid + 1.5 * mText + mCover + 0.5 * mCounter - 0.04 * base.shr - 2 * rockBad;
  return Object.assign(base, { pen: -value, value, cover, ink, card: { mCross, mTip, mVoid, mText, mCounter, mCover, rockBad } });
}
// 화제 윤곽: 계획한 화제 자리(text.zone, y 아래로)에서 오른쪽 줄부터, 줄마다 위에서 아래로 빈 만큼 내려감 → 줄 목록 [{x, y0, y1}]
//  줄 길이는 그 줄 아래의 잎·바위가 정함(여백을 따르는 윤곽). 잎 한두 가닥이 글자 칸을 지나가는 것은 허용
//  자리 밖으로도 아래로 조금(역할에 따라 0.08~0.2H) 이어질 수 있음. 화면 좌표(y 아래로)
function textOutline(sc, W, H, t) {
  const cs = t.cs, gap = 1.06, colW = cs * (t.colGap || 1.28), z = t.zone;
  const c = Math.max(3, cs / 3), nx = Math.ceil(W / c), ny = Math.ceil(H / c), g = new Uint8Array(nx * ny);   // 행 0 = 화면 위
  const put = (x, y, v) => { const i = Math.floor(x / c), j = Math.floor((H - y) / c); if (i >= 0 && i < nx && j >= 0 && j < ny) g[j * nx + i] = Math.max(g[j * nx + i], v); };
  for (const lf of sc.leaves) for (let i = 0; i < TSEG; i++)
    for (let k = 0; k < 4; k++) { const u = k / 4; put(lf.px[i] + (lf.px[i + 1] - lf.px[i]) * u, lf.py[i] + (lf.py[i + 1] - lf.py[i]) * u, 1); }
  for (const rk of sc.rocks) {
    const b = rk.bb;
    for (let y = Math.max(0, b.y0); y <= Math.min(H, b.y1); y += c) for (let x = Math.max(0, b.x0); x <= Math.min(W, b.x1); x += c) if (pointInPoly(rk.pts, x, y)) put(x, y, 9);
    for (const p of rk.pts) put(p[0], p[1], 9);
  }
  const slot = (x, y) => {                              // 글자 한 칸(가로 cs, 세로 cs) 안의 먹: 잎 칸 수, 바위 여부
    let n = 0, rock = false;
    for (let j = Math.floor(y / c); j <= Math.floor((y + cs) / c); j++) for (let i = Math.floor((x - cs / 2) / c); i <= Math.floor((x + cs / 2) / c); i++) {
      if (i < 0 || i >= nx || j < 0 || j >= ny) continue;
      const v = g[j * nx + i]; if (v >= 9) rock = true; else if (v) n++;
    }
    return { n, rock };
  };
  const rj = mulberry32(hashKey(sc.layout.seed ?? P.seed, 'plan:outline'));
  const ext = t.role === 'block' || t.role === 'field' ? 0.08 * H : 0.2 * H, yMax = Math.min(H * 0.97, z.y1 + ext);
  const cols = [];
  for (let j = 0; ; j++) {
    const x = z.x1 - colW * (j + 0.5) + colW * 0.14;
    if (x - cs * 0.5 < z.x0 - cs * 0.15 || x < cs * 0.6) break;
    // 흘려 쓰면 줄 머리를 조금씩 엇갈리게 (해서는 위를 맞춤)
    const y0 = z.y0 + (j && t.script === 'flow' ? cs * rj() * 0.6 : 0);
    // 줄을 아래로 늘려도 그 줄 아래에 있는 바위의 머리(상자 위변) 위에서 멈춤 (확정 자리가 바위와 겹치지 않게)
    let yCap = yMax;
    for (const rk of sc.rocks) { const b = rk.bb, top = H - b.y1; if (x + cs * 0.5 > b.x0 && x - cs * 0.5 < b.x1 && top > y0) yCap = Math.min(yCap, top - cs * 0.3); }
    let y = y0, n = 0;
    while (y + cs <= yCap) { const s = slot(x, y); if (s.rock || s.n > 2) break; n++; y += cs * gap; }
    if (n < 2) { if (cols.length) break; else continue; }
    cols.push({ x: +x.toFixed(1), y0: +y0.toFixed(1), y1: +(y0 + n * cs * gap).toFixed(1), n });
  }
  return cols;
}
// ───── 글씨 속의 난(카드 I, plan.text.wrap): 화면 전체에 줄을 깔고 줄마다 난의 윤곽에서 끊음 ─────
// 먹 격자(잎·꽃·땅 획·바위, 칸 c px)를 장면마다 한 번 짓고(WeakMap, 장면 객체에 달지 않음) 누적합으로 글자 칸 안의 먹을 셈.
// wrapRuns(sc, W, H, cs, o) → 오른쪽 줄부터 [{ x, runs: [{ y0, y1, n }] }] (화면 좌표, y 아래로)
//  o.zone 자리(기본 plan.text.zone) · o.colGap 줄 간격(글자 배) · o.gap 먹과 띄울 거리(글자 배) · o.block 막을 사각형 [{x0,x1,y0,y1}] · o.min 줄 토막 최소 글자 수
//  잎 한 가닥이 글자 칸 가장자리를 스치는 것(먹 칸 o.thr 개 이하)은 허용 (OBS 규칙 5)
const WRAP_GRID = new WeakMap();
function wrapGrid(sc, W, H) {
  let G = WRAP_GRID.get(sc);
  if (G && G.W === W && G.H === H) return G;
  const c = Math.max(2, Math.min(W, H) / 220), nx = Math.ceil(W / c) + 1, ny = Math.ceil(H / c) + 1, g = new Uint8Array(nx * ny);
  const put = (x, y) => { const i = Math.floor(x / c), j = Math.floor((H - y) / c); if (i >= 0 && i < nx && j >= 0 && j < ny) g[j * nx + i] = 1; };
  const line = (xs, ys, m) => { for (let i = 0; i < m; i++) { const dx = xs[i + 1] - xs[i], dy = ys[i + 1] - ys[i], k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / c));
    for (let u = 0; u <= k; u++) put(xs[i] + dx * u / k, ys[i] + dy * u / k); } };
  for (const lf of sc.leaves) if (lf.px) line(lf.px, lf.py, TSEG);
  for (const st of sc.extra || []) if (st.px) line(st.px, st.py, TSEG);
  for (const rk of sc.rocks || []) {
    const b = rk.bb;
    for (let y = Math.max(0, b.y0); y <= Math.min(H, b.y1); y += c) for (let x = Math.max(0, b.x0); x <= Math.min(W, b.x1); x += c) if (pointInPoly(rk.pts, x, y)) put(x, y);
  }
  const S = new Uint32Array((nx + 1) * (ny + 1));                     // 누적합 (행 0 = 화면 위)
  for (let j = 0; j < ny; j++) { let row = 0; for (let i = 0; i < nx; i++) { row += g[j * nx + i]; S[(j + 1) * (nx + 1) + i + 1] = S[j * (nx + 1) + i + 1] + row; } }
  G = { W, H, c, nx, ny, S };
  WRAP_GRID.set(sc, G);
  return G;
}
function wrapRuns(sc, W, H, cs, o = {}) {
  const G = wrapGrid(sc, W, H), z = o.zone || sc.plan.text.zone, colW = cs * (o.colGap || 1.22), step = cs * 1.06, gp = cs * (o.gap ?? 0.3), thr = o.thr ?? 2;
  const cnt = (x0, y0, x1, y1) => {                                    // 화면 좌표 사각형 안 먹 칸 수
    const i0 = Math.max(0, Math.floor(x0 / G.c)), i1 = Math.min(G.nx, Math.ceil(x1 / G.c)), j0 = Math.max(0, Math.floor(y0 / G.c)), j1 = Math.min(G.ny, Math.ceil(y1 / G.c));
    if (i1 <= i0 || j1 <= j0) return 0;
    const S = G.S, w = G.nx + 1;
    return S[j1 * w + i1] - S[j0 * w + i1] - S[j1 * w + i0] + S[j0 * w + i0];
  };
  const blocked = (x, y) => {
    if (cnt(x - cs / 2 - gp, y - gp, x + cs / 2 + gp, y + cs + gp) > thr) return true;
    for (const b of o.block || []) if (x + cs / 2 > b.x0 && x - cs / 2 < b.x1 && y + cs > b.y0 && y < b.y1) return true;
    return false;
  };
  const cols = [];
  for (let j = 0; ; j++) {
    const x = z.x1 - colW * (j + 0.5);
    if (x - cs * 0.5 < z.x0 - cs * 0.1) break;
    const runs = []; let y = z.y0, cur = null;
    while (y + cs <= z.y1) {
      if (blocked(x, y)) { if (cur) { runs.push(cur); cur = null; } }
      else { if (!cur) cur = { y0: +y.toFixed(1), n: 0 }; cur.n++; }
      y += step;
    }
    if (cur) runs.push(cur);
    for (const q of runs) q.y1 = +(q.y0 + q.n * step).toFixed(1);
    cols.push({ x: +x.toFixed(1), runs: runs.filter(q => q.n >= (o.min || 2)) });
  }
  return cols;
}
// 한 줄(x)에서 y0 부터 아래로 먹·바위·막을 사각형을 만나기 전까지 들어가는 글자 칸 수 (화면 좌표). 화제 윤곽을 늘릴 때 (inscribe layoutCard)
//  o.gap 먹과 띄울 거리(글자 배, 기본 0.15) · o.thr 스침 허용 먹 칸 · o.yMax 아래 끝(기본 0.97H) · o.block 막을 사각형
function freeRun(sc, W, H, x, y0, cs, o = {}) {
  const G = wrapGrid(sc, W, H), gp = cs * (o.gap ?? 0.15), thr = o.thr ?? 2, step = cs * (o.step || 1.06), yMax = o.yMax ?? H * 0.97, S = G.S, w = G.nx + 1;
  if (x - cs / 2 < W * 0.015 || x + cs / 2 > W * 0.985) return 0;
  const cnt = (x0, y0_, x1, y1) => { const i0 = Math.max(0, Math.floor(x0 / G.c)), i1 = Math.min(G.nx, Math.ceil(x1 / G.c)), j0 = Math.max(0, Math.floor(y0_ / G.c)), j1 = Math.min(G.ny, Math.ceil(y1 / G.c));
    return i1 <= i0 || j1 <= j0 ? 0 : S[j1 * w + i1] - S[j0 * w + i1] - S[j1 * w + i0] + S[j0 * w + i0]; };
  let n = 0;
  for (let y = y0; y + cs <= yMax; y += step) {
    if (cnt(x - cs / 2 - gp, y - gp, x + cs / 2 + gp, y + cs + gp) > thr) break;
    if ((o.block || []).some(b => x + cs / 2 > b.x0 && x - cs / 2 < b.x1 && y + cs > b.y0 && y < b.y1)) break;
    n++;
  }
  return n;
}
// 본문 덩이(줄 머리가 화면 위에 맞는 첫 토막들, 오른쪽부터)의 줄 목록
function wrapTop(cols, z, cs) { return cols.map(c => c.runs[0] && c.runs[0].y0 <= z.y0 + cs * 0.1 ? { x: c.x, y0: c.runs[0].y0, y1: c.runs[0].y1, n: c.runs[0].n } : null).filter(Boolean); }

// 영역 계획의 화제: 계획한 자리(역할이 정한 곳) → 윤곽(줄 목록) → (inscribe 가) 그 칸 길이에 맞는 문구
function fitTextCard(sc, W, H) {
  const t = sc.plan.text;
  t.planned = t.zone;
  if (t.wrap && t.zone) {                                // 글씨 속의 난: 윤곽은 기본 글자 크기의 본문 덩이 (글자 크기·둘째 덩이는 inscribe 가 글 길이에 맞춰 다시 셈)
    t.cs = Math.round((t.size || 0.04) * H);
    const ol = wrapTop(wrapRuns(sc, W, H, t.cs), t.zone, t.cs);
    if (ol.length) { t.outline = ol; return; }
  }
  if (!t.zone) { t.zone = findVoid(sc, W, H); t.role = Compose.roleOf(t.zone, W, H); }
  if (!t.zone) { t.outline = []; return; }
  t.cs = Math.round((t.size || 0.04) * H);
  let cols = textOutline(sc, W, H, t);
  if (!cols.length) {                                    // 계획한 자리가 막힘 → 그림 전체에서 가장 크게 빈 곳으로
    const v = findVoid(sc, W, H);
    if (v) { t.zone = v; t.role = Compose.roleOf(v, W, H); t.cs = Math.round(Math.min(t.cs, (v.x1 - v.x0) / 1.6)); cols = textOutline(sc, W, H, t); }
  }
  t.outline = cols;
  if (cols.length) {
    const hw = t.cs * 0.64;
    t.zone = { x0: Math.min(...cols.map(q => q.x)) - hw, x1: Math.max(...cols.map(q => q.x)) + hw, y0: Math.min(...cols.map(q => q.y0)), y1: Math.max(...cols.map(q => q.y1)) };
  }
}

// ───────────────────────── 장면 ─────────────────────────
let scene = null;
function buildScene(W, H, lay, r) {
  const plan = Compose.make(W, H, lay, r);
  let leaves = [];
  // 소속 표지 (그림 편집, UI 2026-11-29): 잎·꽃·뿌리 → { c: 포기 번호, f: 꽃대 번호 }, 바위 획 → { r: 바위 번호 }. 장면 해시(회귀)에 들지 않게 객체에 달지 않고 Map 에
  const own = new Map();
  const F = window.FORCE || null;   // 개발용: 영역 없이 층별 기능 시험. 예) window.FORCE = { part: 'mass', hero: 2, brush: {...}, plan: { paper: 'xuan' } }
  if (F && F.plan) Object.assign(plan, F.plan);
  for (const cl of plan.clumps) {
    if (F) { if (F.part) cl.part = F.part; if (F.hero != null) cl.hero = F.hero; if (F.brush) cl.style = Object.assign({}, cl.style, { brush: F.brush }); }
    // 포기 문법(engine/grammar.js): 새 부품(덩이·바람 띠·흩은 포기·층층 도수·주인공 잎)은 Grammar 가, 부채+봉안(기존)은 growClump 가
    const ls = window.Grammar && Grammar.handles(cl) ? Grammar.grow(cl, r, W, H, plan) : growClump(cl, r, W, H);
    { const ci = plan.clumps.indexOf(cl); for (const lf of ls) { own.set(lf, { c: ci }); if (lf.kids) for (const k of lf.kids) own.set(k, { c: ci }); } }
    if (cl.tone != null && cl.tone !== 1) for (const lf of ls) lf.tone = (lf.tone ?? 1) * cl.tone;   // 위·뒤 포기는 담묵
    leaves = leaves.concat(ls);
    if (plan.on === 'bare' && !cl.sub) { const rs = rootStrokes(cl, r), ci = plan.clumps.indexOf(cl); for (const s of rs) own.set(s, { c: ci }); plan.extra.push(...rs); }
  }
  // 붓·먹(engine/brush.js): 먹 소진·연속 붓 상태 등은 Brush 가, 기존 먹 순환은 brushInk 가
  if (window.Brush && Brush.handles(plan)) Brush.ink(leaves, r, plan.clumps[0].Lm, plan); else brushInk(leaves, r, plan.clumps[0].Lm);
  leaves = leaves.concat(addFlowers(plan, r, W, H, lay, own));   // 꽃은 잎을 다 친 뒤에, 점심은 맨 마지막
  for (const lf of leaves) windParams(lf, H);
  const rocks = Rock.flatten(plan.rocks);                    // 곁돌·겹 돌까지 한 줄로
  let rockStr = [];
  const rockTop = new Map();                                 // 바위(곁돌·겹 돌 포함) → 맨 위 바위 번호 (plan.rocks)
  (plan.rocks || []).forEach((rk, j) => { for (const q of [rk].concat(rk.parts || [])) rockTop.set(q, j); });
  for (const rk of rocks) { const ps = Rock.paint(rk, r, plan.clumps[0].wU, W, H), j = rockTop.get(rk); if (j != null) for (const s of ps) own.set(s, { r: j }); rockStr = rockStr.concat(ps); }
  // 받침·땅 획에도 장면의 한 손을 붙여, 그릴 때(leafPath·widthAt) 전역 P 를 읽지 않게
  for (const lf of rockStr.concat(plan.extra, ...rocks.map(rk => rk.fill || []))) if (!lf.st) lf.st = lay.hand;
  return { rocks, rockStr, extra: plan.extra, leaves, clumps: plan.clumps, layout: lay, plan, own, rockTop };
}
// 화제 자리 확정: 계획에서 비워 둔 자리(세로 족자)는 실제로 빈 만큼 줄이고, 거의 막혔으면(또는 그린 뒤에 정하는 화폭이면)
// 그림 전체에서 가장 크게 빈 곳. 화면 좌표(y 아래로)
function fitText(sc, W, H) {
  const t = sc.plan.text; if (!t) return;
  if (sc.plan.region) { fitTextCard(sc, W, H); return; }  // 영역 계획: 역할 → 윤곽(줄 목록) (default 는 아래 그대로)
  if (t.zone && !t.fit) {
    const z0 = t.zone, z = findVoid(sc, W, H, 36, z0);
    t.planned = z0;
    if (z) { z.x0 = Math.max(z.x0, z0.x0); z.x1 = Math.min(z.x1, z0.x1); z.y0 = Math.max(z.y0, z0.y0); z.y1 = Math.min(z.y1, z0.y1); }   // 칸 단위 반올림으로 넘친 만큼 자름
    if (z && (z.x1 - z.x0) * (z.y1 - z.y0) >= 0.45 * (z0.x1 - z0.x0) * (z0.y1 - z0.y0)) { t.zone = z; return; }
  }
  t.zone = findVoid(sc, W, H);
  t.role = Compose.roleOf(t.zone, W, H);
}
// 계획 후보 여러 개 중 점수가 가장 좋은 것
function makeScene(W, H, lay) {
  if (!lay.hand) lay.hand = handOf(P);                     // 한 손: 이 시점의 슬라이더 값 (regen 은 decide 에서 미리 채움)
  // 영역(engine/region.js)이 있으면 영역 커널에서 뽑은 손이 슬라이더 값을 덮음. 후보 난수도 새 줄기, 점수는 카드 의도의 양의 점수
  const reg = lay.region || null;
  if (reg) { lay.hand = Object.assign({}, lay.hand, reg.hand); if (lay.dec) lay.dec.hand = lay.hand; }
  curHand = lay.hand;
  let best = null;
  for (let k = 0; k < (reg ? 6 : 4); k++) {
    const r = reg ? mulberry32(hashKey(lay.seed ?? P.seed, 'plan:cand' + k)) : mulberry32(P.seed * 9973 + 7 + k * 7717);
    const sc = buildScene(W, H, lay, r);
    sc.score = reg ? scoreCard(sc, W, H) : scorePlan(sc, W, H);
    if (!best || sc.score.pen < best.score.pen) best = sc;
  }
  best.paper = lay.dec ? lay.dec.paper.kind : (P.paper === 'paper' ? 'paper' : 'silk');   // 그릴 바탕 (해시 밖)
  fitText(best, W, H);
  curHand = null;
  return best;
}

// ───────────────────────── 바람 ─────────────────────────
function stepWind(leaves, t, dt, W) {
  // 붓 층 무거운 모드(사용자 결정 U3): 잎이 많거나 젖은 먹이면 긴 잎만 흔듦 (나머지는 render 가 정지 층으로 구움)
  const hv = window.Brush && scene && leaves === scene.leaves && scene.plan && scene.plan.brush ? Brush.heavyOf(scene) : null;
  if (hv) leaves = hv.movers;
  for (const lf of leaves) {
    if (lf.static) continue;
    const xm = lf.bx + Math.cos(lf.th0) * lf.L * 0.5;
    const gust = noise1(t * 0.45 - (xm / W) * 1.2 + 3.1);
    const target = P.wind * (0.25 + gust * gust) * lf.flex;
    const w = 2 * Math.PI * lf.freq;
    const acc = -w * w * (lf.phi - target) - 2 * 0.12 * w * lf.phv;
    lf.phv += acc * dt; lf.phi += lf.phv * dt;
    lf.flut = P.wind * 0.14 * (noise1(t * 1.6 + lf.seed) - 0.5) * lf.flex;
  }
}

// ───────────────────────── WebGL ─────────────────────────
const cv = document.getElementById('cv'), ov = document.getElementById('ov');
const gl = cv.getContext('webgl', { antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true, stencil: true });
// ── 실시간 고화질 (2026-12-11): 계획·좌표는 논리 크기(긴 변 FIXED_LONG)에서 그대로, 그림 버퍼만 LIVE_S 배.
// cv.width/height 는 늘 논리 크기를 돌려줌(코드 전체가 논리 크기로 씀). 실제 픽셀은 gl.drawingBufferWidth/Height (pxW/pxH).
// 걸어 두기(engine/hang.js)만 LIVE_S 를 바꿈. 1 이면 예전과 똑같음
let LIVE_S = 1;
if (typeof HTMLCanvasElement !== 'undefined' && cv instanceof HTMLCanvasElement) {   // (회귀 검사 node 환경엔 없음)
  for (const k of ['width', 'height']) {
    const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k);
    Object.defineProperty(cv, k, { configurable: true, get() { return Math.round(d.get.call(this) / LIVE_S); }, set(v) { d.set.call(this, Math.max(1, Math.round(v * LIVE_S))); } });
  }
}
const pxW = () => gl.drawingBufferWidth || cv.width, pxH = () => gl.drawingBufferHeight || cv.height;
const liveK = () => pxW() / cv.width;           // 논리 1px 의 실제 픽셀 수
function setLiveScale(s) {
  s = Math.max(1, +s || 1);
  const vd = gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096, 4096], lw = cv.width, lh = cv.height;
  s = Math.min(s, vd[0] / lw, vd[1] / lh, Math.sqrt(16.6e6 / (lw * lh)));   // GPU 한계·메모리(약 16M 픽셀)
  s = Math.round(s * 100) / 100;
  if (Math.abs(s - LIVE_S) < 0.01) return LIVE_S;
  LIVE_S = 1; cv.width = lw; cv.height = lh;                       // 논리 크기로 돌린 뒤 새 배율로
  LIVE_S = s; cv.width = lw; cv.height = lh;
  BR.baked = null; dirty = true;
  return LIVE_S;
}
window.setLiveScale = setLiveScale; window.liveScale = () => LIVE_S;
if (!gl) document.body.innerHTML = '<p style="padding:20px">' + (window.I18N ? I18N.t('webgl.none') : 'WebGL을 사용할 수 없습니다.') + '</p>';

const NOISE_GLSL = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int k=0;k<4;k++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }
`;
const VS_INK = `
attribute vec2 a_pos; attribute vec2 a_uv; attribute vec4 a_a; attribute vec4 a_b;
uniform vec2 u_res;
varying vec2 v_uv; varying vec4 v_a; varying vec4 v_b;
void main(){ v_uv=a_uv; v_a=a_a; v_b=a_b; gl_Position = vec4(a_pos/u_res*2.0-1.0, 0.0, 1.0); }`;
const FS_INK = `precision highp float;
varying vec2 v_uv; varying vec4 v_a; varying vec4 v_b;
uniform vec3 u_ink; uniform float u_cov; uniform float u_cut;
${NOISE_GLSL}
void main(){
  float u = v_uv.x, s = v_uv.y;
  float seed = v_a.x, arc = v_a.y, hw = max(v_a.z, 0.35), dark = v_a.w;
  if (u_cut >= 0.0 && arc - u_cut > hw * sqrt(max(0.0, 1.0 - s*s))) discard;   // 그리기 애니메이션(drawanim.js): 붓이 arc=u_cut 까지 온 획 (끝은 붓 폭만 한 둥근 머리)
  float load = v_b.x, dry = v_b.y * smoothstep(0.8, 2.5, hw), pool = v_b.z;
  float bw = v_b.w > 0.0 ? v_b.w : 1.0;                            // 붓털 굵기 배율 (획마다, 0이면 1: 바위 면처럼 젖은 넓은 측필은 결이 굵음)
  float across = clamp(s,-1.0,1.0) * hw / (1.1 * (1.0 + hw/14.0) * bw);  // 붓털 한 가닥 ≈ 2px, 넓은 측필은 붓털 묶음이 굵어짐
  vec2 q = vec2(across + seed*17.0, arc/55.0 + seed*7.0);
  float streak = noise(vec2(q.x, q.y*0.35))*0.65 + noise(vec2(q.x*2.3, q.y*0.9))*0.35;
  float c = load + (streak-0.5)*(0.45 + dry*1.1) - dry*0.28*u;  // 먹이 마르면 결 사이가 비어 비백
  float cov = smoothstep(0.18, 0.42, c);
  float en = noise(vec2(arc/16.0 + seed*31.0, s>0.0 ? 1.7 : 9.3));
  float dpx = (abs(s)-1.0)*hw + (en-0.5)*0.16*hw;
  float edge = 1.0 - smoothstep(-0.25*hw - 0.35, 0.6, dpx);
  edge *= clamp(hw*1.6, 0.0, 1.0);
  float dens = dark * (0.72 + 0.28*load) * (0.88 + 0.24*fbm(q*vec2(0.4,0.6)));
  dens *= (1.0 - 0.35*pool) + pool*1.2*smoothstep(0.45, 0.95, abs(s));   // 가장자리 먹 고임
  float a = clamp(dens*cov*edge, 0.0, 1.0);
  gl_FragColor = u_cov > 0.5 ? vec4(a) : vec4(u_ink*a, a);       // u_cov: 붓 층 덮개 버퍼(먹 농도만)
}`;
const VS_PAPER = `attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos,0.0,1.0); }`;
const FS_PAPER = `precision highp float;
uniform vec2 u_res; uniform vec3 u_col; uniform float u_silk; uniform vec2 u_off; uniform float u_sc; uniform float u_vig;
${NOISE_GLSL}
void main(){
  vec2 p = (gl_FragCoord.xy + u_off) / u_sc;                      // 논리 좌표 (고화질 조각 렌더: u_off 조각 위치, u_sc 배율. 평소 0·1)
  float big = fbm(p/u_res.y*4.0);
  float fib = noise(vec2(p.x/1.4, p.y/70.0))*0.6 + noise(vec2(p.x/70.0, p.y/1.4))*0.4;
  float weave = 0.5 + 0.5*sin(p.x*1.7)*sin(p.y*1.7);
  vec3 col = u_col * (0.93 + 0.09*big);
  col -= (0.018*fib + 0.012*weave*u_silk) * vec3(1.0,0.95,0.85);
  vec2 c = p/u_res - 0.5; col *= 1.0 - 0.18*u_vig*dot(c,c);   // u_vig: 걸어 두기(engine/hang.js)는 0 (화면 전체에 한 번만)
  gl_FragColor = vec4(col, 1.0);
}`;

function compile(vs, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const progInk = compile(VS_INK, FS_INK), progPaper = compile(VS_PAPER, FS_PAPER);
const quadBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
const inkBuf = gl.createBuffer();
const STRIDE = 12;
let verts = new Float32Array(1);
let STROKE_CUT = -1;                                  // 0 이상이면 획을 중심선 길이 STROKE_CUT px 까지만 그림 (engine/drawanim.js). 평소 -1
const xs = new Float32Array(SEG + 1), ys = new Float32Array(SEG + 1), ths = new Float32Array(SEG + 1);

function buildStrokes(list) {
  const need = list.length * SEG * 6 * STRIDE;
  if (verts.length < need) verts = new Float32Array(need);
  let o = 0;
  const Lv = [], Rv = [];
  for (const lf of list) {
    leafPath(lf, SEG, xs, ys, ths, false);
    if (lf.kids) for (const c of lf.kids) placeChild(c, xs, ys, ths, SEG);   // 꽃잎·점심은 꽃대를 따라감
    const bs = lf.bs;                                     // 붓 층: 연속 붓 상태 (먹 양·마름·측필 기울기가 u 에 따라)
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG, hw = widthAt(u, lf) / 2;
      const nx = -Math.sin(ths[i]), ny = Math.cos(ths[i]);
      let pool = 0; for (const t of lf.turns) pool += gauss(u, t, 0.03);
      if (bs) {
        const a = Brush.angAt(u, lf), hl = hw * (1 + 0.4 * a), hr = hw * (1 - 0.4 * a);
        const el = hl + 0.9, er = hr + 0.9, load = lf.load * Brush.loadAt(u, lf) * (1 - lf.drain * u) + 0.12 * pool, dry = lf.dry + Brush.dryAt(u, lf);
        Lv[i] = [xs[i] + nx * el, ys[i] + ny * el, u, el / Math.max(hl, 0.35), lf.seed, u * lf.L, hl, lf.dark, load, dry, lf.pool, lf.bristle || 0];
        Rv[i] = [xs[i] - nx * er, ys[i] - ny * er, u, -er / Math.max(hr, 0.35), lf.seed, u * lf.L, hr, lf.dark, load, dry, lf.pool, lf.bristle || 0];
        continue;
      }
      const ext = hw + 0.9, sg = ext / Math.max(hw, 0.35);
      const load = lf.load * (1 - lf.drain * u) + 0.12 * pool;
      Lv[i] = [xs[i] + nx * ext, ys[i] + ny * ext, u, sg, lf.seed, u * lf.L, hw, lf.dark, load, lf.dry, lf.pool, lf.bristle || 0];
      Rv[i] = [xs[i] - nx * ext, ys[i] - ny * ext, u, -sg, lf.seed, u * lf.L, hw, lf.dark, load, lf.dry, lf.pool, lf.bristle || 0];
    }
    for (let i = 0; i < SEG; i++)
      for (const v of [Lv[i], Rv[i], Lv[i + 1], Lv[i + 1], Rv[i], Rv[i + 1]]) { verts.set(v, o); o += STRIDE; }
  }
  return o / STRIDE;
}
function drawStrokes(list) {
  const n = buildStrokes(list);
  if (!n) return;
  gl.useProgram(progInk);
  gl.bindBuffer(gl.ARRAY_BUFFER, inkBuf);
  gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, n * STRIDE), gl.DYNAMIC_DRAW);
  const F = 4 * STRIDE;
  const locs = [['a_pos', 2, 0], ['a_uv', 2, 2], ['a_a', 4, 4], ['a_b', 4, 8]].map(([name, size, off]) => {
    const l = gl.getAttribLocation(progInk, name); gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, size, gl.FLOAT, false, F, off * 4); return l; });
  gl.uniform2f(gl.getUniformLocation(progInk, 'u_res'), cv.width, cv.height);
  gl.uniform3f(gl.getUniformLocation(progInk, 'u_ink'), 0.07, 0.065, 0.06);
  gl.uniform1f(gl.getUniformLocation(progInk, 'u_cov'), INK_COV);
  gl.uniform1f(gl.getUniformLocation(progInk, 'u_cut'), STROKE_CUT);
  gl.drawArrays(gl.TRIANGLES, 0, n);
  locs.forEach(l => gl.disableVertexAttribArray(l));
}
// 뒤 포기(lf.behind, CONTRACT 6.4): 바위 외피 안쪽은 칠하지 않음 (스텐실 비트 0x80, 짝홀로 오목 윤곽도 맞음).
// 그리는 순서는 그대로(바위 → 잎). 뒤 포기가 없으면 drawStrokes 와 같음
function drawLeaves(list) {
  let back = null;
  for (const lf of list) if (lf.behind) { back = back || []; back.push(lf); }
  if (!back || !scene || !scene.rocks.length || typeof _fan !== 'function') { drawStrokesE(list); return; }
  drawStrokesE(list.filter(lf => !lf.behind));
  // flip: 좌우반전한 포기를 따로 버퍼에 그릴 때(drawXf) 그 버퍼 안에 뒤집힌 자리로 다시 만듦
  const mask = flip => {
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(0x80); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.stencilFunc(gl.ALWAYS, 0, 0x80); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
    for (const rk of scene.rocks) if (rk.pts && rk.pts.length > 2) {   // 편집으로 옮긴 바위는 옮긴 자리에서 가림 (지운 바위는 가리지 않음)
      let m = PicEdit.active() ? PicEdit.rockXf(rk) : null; if (m && m.del) continue;
      if (flip) m = preFlip(m || { k: 1, f: 1, tx: 0, ty: 0 });
      fanXf(rk.pts, m);
    }
    gl.colorMask(true, true, true, true);
    gl.stencilMask(0xff);
    gl.stencilFunc(gl.EQUAL, 0, 0x80); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  };
  mask(false);
  BACK_MASK = mask;
  try { drawStrokesE(back); } finally { BACK_MASK = null; }
  gl.disable(gl.STENCIL_TEST);
}
const PAPER_COL = { silk: [0.86, 0.77, 0.62], paper: [0.95, 0.925, 0.875] };
// ── 붓 층: 짙은 쪽이 이기는 겹침(darkWins)과 비단/선지 ──
// 장면에 붓 표지(plan.brush)가 있으면 먹을 바로 바탕에 얹지 않고 덮개 버퍼(FBO)에 먹 농도만 모은 뒤 한 번에 합성함.
//   R = 겹친 획 가운데 가장 짙은 농도(최댓값, EXT_blend_minmax), A = 겹쳐 쌓인 농도(알파 합성, 기존과 같은 값)
//   합성: darkWins 면 비단은 R(겹쳐도 더 진해지지 않음), 선지는 R 과 A 사이(겹친 곳이 조금 진해짐) + 1차 번짐 테두리·섬유 결
//   darkWins 가 아니면 A (= 기존 알파 합성과 같은 농도)
// 무거운 모드(Brush.heavyOf)면 정지 층(바위·땅·덤불·꽃)을 굽는 버퍼에 한 번만 그리고, 프레임마다 흔들리는 잎만 더함.
let INK_COV = 0;                                    // 1 이면 FS_INK·FS_WASH 가 먹 농도만 내보냄
const VS_QUAD = `attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos,0.0,1.0); }`;
const FS_COPY = `precision highp float; uniform sampler2D u_tex; uniform vec2 u_res;
void main(){ gl_FragColor = texture2D(u_tex, gl_FragCoord.xy/u_res); }`;
const FS_COMP = `precision highp float;
uniform sampler2D u_tex; uniform vec2 u_res; uniform float u_paper; uniform float u_dw; uniform vec3 u_ink; uniform vec2 u_off; uniform float u_sc;
${NOISE_GLSL}
void main(){
  vec2 uv = gl_FragCoord.xy/u_res, px = u_sc/u_res;                // uv: 이 조각의 덮개 버퍼. px: 논리 1px 의 텍셀 거리
  vec2 p = (gl_FragCoord.xy + u_off) / u_sc;                      // 결·섬유 무늬는 논리 좌표로 (고화질에서도 같은 무늬)
  vec4 t = texture2D(u_tex, uv);
  float aM = t.r, aO = t.a;
  float a = u_dw > 0.5 ? mix(aM, max(aM, aO), 0.7*u_paper) : aO;
  if (u_paper > 0.5) {
    // 선지: 먹이 섬유를 타고 획 밖으로 조금 번짐 (1차: 둘레 표본의 평균으로 만든 옅은 테두리. 번짐 시뮬레이션은 2차)
    float h = 0.0;
    for (int k = 0; k < 8; k++) { float an = float(k)*0.785398 + 0.3; vec2 d = vec2(cos(an), sin(an));
      h += texture2D(u_tex, uv + d*px*2.2).r*0.6 + texture2D(u_tex, uv + d*px*4.5).r*0.4; }
    h /= 8.0;
    // 섬유: 여러 방향으로 누운 짧은 섬유 (축에 맞춘 격자 무늬가 생기지 않게 돌린 좌표 세 벌)
    vec2 q1 = mat2(0.80, 0.60, -0.60, 0.80)*p, q2 = mat2(0.26, -0.97, 0.97, 0.26)*p, q3 = mat2(-0.71, 0.71, -0.71, -0.71)*p;
    float fib = (noise(vec2(q1.x/1.6, q1.y/11.0)) + noise(vec2(q2.x/1.6, q2.y/11.0)) + noise(vec2(q3.x/1.6, q3.y/11.0)))/3.0*0.6 + fbm(p/6.0)*0.4;
    a += max(0.0, h - a) * (0.22 + 0.4*fib) * (1.0 - a);
    float mid = smoothstep(0.02, 0.25, a) * (1.0 - smoothstep(0.55, 0.9, a));   // 옅은 먹에서 종이 결이 드러남
    a *= 1.0 + (fib - 0.5)*0.5*mid;
  } else {
    float weave = 0.5 + 0.5*sin(p.x*1.7)*sin(p.y*1.7);                      // 비단: 먹이 결 위에 평평하게 앉음
    a *= 0.95 + 0.07*weave;
  }
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(u_ink*a, a);
}`;
const BR = { ext: null, prog: null, copy: null, fb: [], key: '', baked: null };
function brushTargets(W, H) {
  if (!BR.prog) {
    BR.ext = gl.getExtension('EXT_blend_minmax');
    BR.prog = compile(VS_QUAD, FS_COMP); BR.copy = compile(VS_QUAD, FS_COPY);
  }
  const key = W + 'x' + H;
  if (BR.key !== key) {
    for (const f of BR.fb) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); gl.deleteRenderbuffer(f.rb); }
    BR.fb = [0, 1].map(() => {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, W, H);
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, rb);
      return { tex, rb, fb };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    BR.key = key; BR.baked = null;
  }
  return BR.ext ? BR.fb : null;
}
function quad(prog, tex) {
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  const loc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);
  gl.uniform2f(gl.getUniformLocation(prog, 'u_res'), pxW(), pxH());   // 텍스처 좌표(gl_FragCoord/u_res)라 실제 픽셀
  return loc;
}
function covBegin(fb) {                              // 덮개 버퍼에 먹 농도 모으기: RGB 최댓값, A 알파 합성
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.enable(gl.BLEND);
  gl.blendEquationSeparate(BR.ext.MAX_EXT, gl.FUNC_ADD);
  gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  INK_COV = 1;
}
function covEnd() {
  INK_COV = 0;
  gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function drawPaper(kind) {
  const W = cv.width, H = cv.height;
  gl.disable(gl.BLEND);
  gl.useProgram(progPaper);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  const loc = gl.getAttribLocation(progPaper, 'a_pos');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.uniform2f(gl.getUniformLocation(progPaper, 'u_res'), W, H);
  gl.uniform3fv(gl.getUniformLocation(progPaper, 'u_col'), PAPER_COL[kind]);
  gl.uniform1f(gl.getUniformLocation(progPaper, 'u_silk'), kind === 'silk' ? 1 : 0);
  gl.uniform2f(gl.getUniformLocation(progPaper, 'u_off'), HIRES.ox, HIRES.oy);
  gl.uniform1f(gl.getUniformLocation(progPaper, 'u_sc'), HIRES.S * liveK());
  gl.uniform1f(gl.getUniformLocation(progPaper, 'u_vig'), window.PAPER_VIG ?? 1);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.disableVertexAttribArray(loc);
}
function renderBrush(b) {
  const fbs = brushTargets(pxW(), pxH());
  if (!fbs) return false;
  const kind = Brush.paperOf(scene.plan) || scene.paper || 'silk';
  const hv = Brush.heavyOf(scene);
  setViewport();
  const rocksAndGround = () => { drawRockFaces(); drawStrokesE(scene.rockStr.concat(scene.extra)); };
  if (hv) {
    if (BR.baked !== scene || BR.bakedHv !== hv) {   // 정지 층 굽기 (장면·크기·움직임 단계가 바뀔 때만)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbs[1].fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      covBegin(fbs[1].fb); rocksAndGround(); drawLeaves(hv.frozen); covEnd();
      BR.baked = scene; BR.bakedHv = hv;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbs[0].fb);
    gl.disable(gl.BLEND);
    const l = quad(BR.copy, fbs[1].tex); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disableVertexAttribArray(l);
    covBegin(fbs[0].fb); drawLeaves(hv.movers); covEnd();
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbs[0].fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    covBegin(fbs[0].fb); rocksAndGround(); drawLeaves(scene.leaves); covEnd();
  }
  brushComposite(fbs[0].tex, kind, b);
  return true;
}
// 덮개 버퍼(먹 농도) tex 를 바탕(kind) 위에 합성해 화면에 그림 (renderBrush 의 마지막 단계, drawanim.js 도 씀)
function brushComposite(tex, kind, b) {
  drawPaper(kind);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const l = quad(BR.prog, tex);
  gl.uniform1f(gl.getUniformLocation(BR.prog, 'u_paper'), kind === 'paper' ? 1 : 0);
  gl.uniform1f(gl.getUniformLocation(BR.prog, 'u_dw'), b.darkWins ? 1 : 0);
  gl.uniform3f(gl.getUniformLocation(BR.prog, 'u_ink'), 0.07, 0.065, 0.06);
  gl.uniform2f(gl.getUniformLocation(BR.prog, 'u_off'), HIRES.ox, HIRES.oy);
  gl.uniform1f(gl.getUniformLocation(BR.prog, 'u_sc'), HIRES.S * liveK());
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.disableVertexAttribArray(l);
}
// ── 고화질 렌더 (UI 2026-11-29) ──
// 계획은 1400px(FIXED_LONG)에서 지은 그대로 두고, 그리기만 S배 해상도로 함. 캔버스를 키우지 않고 같은 크기의 조각(tile)으로 나눠
// 뷰포트를 S배로 넓히고 조각 위치만큼 밀어(gl.viewport 음수 원점) 여러 번 그린 뒤 2D 캔버스에 이어 붙임.
// 정점은 논리 좌표(a_pos/u_res, u_res = 1400 기준 캔버스 크기)라 그대로 S배가 되고, 종이·비단 결은 논리 좌표(u_off·u_sc)로 그려 같은 무늬.
// 선지 번짐(FS_COMP)은 이웃 텍셀을 보므로 조각 가장자리 m px 를 겹쳐 그리고 가운데만 씀. HIRES 가 평소(S=1, 0, 0)면 기존과 같은 그림.
let HIRES = { S: 1, ox: 0, oy: 0 };
// m: 그림 편집의 소속별 변환(화면 좌표 p' = p·k + t, PicEdit). 뷰포트로 옮기고 키움 → 바위 면·스텐실·획·결이 모두 함께 따라감
function setViewport(m) {
  const W = cv.width, H = cv.height, S = HIRES.S * liveK();
  if (!m) { gl.viewport(-HIRES.ox, -HIRES.oy, Math.round(W * S), Math.round(H * S)); return; }
  gl.viewport(Math.round(m.tx * S - HIRES.ox), Math.round((H * (1 - m.k) - m.ty) * S - HIRES.oy), Math.round(W * m.k * S), Math.round(H * m.k * S));
}
function maxHiScale() {
  const vd = gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096, 4096];
  return Math.max(1, Math.floor(Math.min(vd[0] / cv.width, vd[1] / cv.height)));
}
function renderHi(S) {
  const live = LIVE_S; if (live !== 1) setLiveScale(1);            // 조각 렌더는 논리 크기 버퍼에서
  try { return renderHiTiles(S); } finally { if (live !== 1) { setLiveScale(live); render(); } }
}
function renderHiTiles(S) {
  S = Math.max(1, Math.min(S | 0, maxHiScale()));
  const W = cv.width, H = cv.height, OW = W * S, OH = H * S, m = 24, TW = W - 2 * m, TH = H - 2 * m;
  const out = document.createElement('canvas'); out.width = OW; out.height = OH;
  const g = out.getContext('2d');
  try {
    for (let oy = -m; oy < OH - m; oy += TH)                     // 조각 원점 (아래에서 위로 재는 GL 창 좌표)
      for (let ox = -m; ox < OW - m; ox += TW) {
        HIRES = { S, ox, oy }; BR.baked = null; render();
        g.drawImage(cv, m, H - m - TH, TW, TH, ox + m, OH - oy - m - TH, TW, TH);
      }
  } finally { HIRES = { S: 1, ox: 0, oy: 0 }; BR.baked = null; render(); }
  return out;
}
function render() {
  const b = scene && scene.plan && scene.plan.brush;
  if (b && window.Brush && renderBrush(b)) return;
  setViewport();
  drawPaper(scene.paper || 'silk');
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  drawRockFaces();
  drawStrokesE(scene.rockStr.concat(scene.extra));
  drawLeaves(scene.leaves);
}

// ───────────────────────── 그림 편집: 포기·꽃·바위를 옮기고 키우고 지움 (UI 2026-11-29) ─────────────────────────
// 계획을 다시 짓지 않고, 장면 객체의 소속(scene.own: 잎·꽃·뿌리 → 포기 c·꽃 f, 바위 획 → 바위 r, scene.rockTop: 바위 → 번호)마다
// 변환 T[id] = { k, x, y, del } 를 얹어 그림. x·y 는 그림 폭·높이 비율, 화면 좌표(y 아래로): p' = p·k + (x·W, y·H).
//  id: 'f<n>' 꽃 하나(꽃대와 그 kids) · 'c<i>' 포기 하나(잎·꽃·뿌리) · 'rk<j>' 바위 하나(곁돌 포함, 위 포기는 그대로) · 'r<j>' 바위 묶음(바위 + 그 위 포기)
//  사슬: 꽃 = f → c → r(포기가 그 바위 위면), 잎·뿌리 = c → r, 바위 = rk → r
// 그리기: 소속이 같은 획끼리 모아 뷰포트를 그 변환으로 바꿔 그림(setViewport(m)). 바람·고화질 조각 렌더와 함께 동작.
// 편집은 그 장면에만 붙음(EDIT.key = 그림 설정). 그림 설정이 바뀌면 비움. 저장(HTML)·불러오기는 export.js 가 PicEdit.get/set
let EDIT = { key: '', T: {}, adopt: false };
const PicEdit = (() => {
  // 변환: x' = f·k·x + tx, y' = k·y + ty (f = ±1: -1 이면 좌우반전, 'm' 키 UI 2026-11-30). 저장은 T[id].m(참이면 반전). f 가 없으면 1 (옛 파일)
  const ID = { k: 1, f: 1, tx: 0, ty: 0 };
  const fOf = A => (A.f < 0 ? -1 : 1);
  const comp = (A, B) => ({ k: A.k * B.k, f: fOf(A) * fOf(B), tx: B.tx * A.k * fOf(A) + A.tx, ty: B.ty * A.k + A.ty });   // A ∘ B
  const inv = A => ({ k: 1 / A.k, f: fOf(A), tx: -A.tx / (A.k * fOf(A)), ty: -A.ty / A.k });
  const tOf = id => { const t = EDIT.T[id]; return t ? { k: t.k, f: t.m ? -1 : 1, tx: t.x * cv.width, ty: t.y * cv.height, del: !!t.del } : null; };
  let geo = null;                                       // 맞힘 판정용 기하 (장면마다 한 번)
  const active = () => !!(scene && Object.keys(EDIT.T).length);
  function chainM(ch) {                                 // 안쪽 → 바깥 순서의 id 목록 → 합친 변환
    let m = ID, del = false;
    for (const id of ch) { const t = tOf(id); if (!t) continue; if (t.del) del = true; m = comp(t, m); }
    return del ? Object.assign({}, m, { del: true }) : m;
  }
  function chainOf(o) {
    if (!o) return null;
    if (o.r != null) return ['rk' + o.r, 'r' + o.r];
    const g = G(), ride = g.ride[o.c], ch = [];
    if (o.f != null) ch.push('f' + o.f);
    ch.push('c' + o.c); if (ride >= 0) ch.push('r' + ride);
    return ch;
  }
  const xfOf = lf => { const ch = chainOf(scene.own && scene.own.get(lf)); return ch ? chainM(ch) : null; };
  const rockXf = rk => { const j = scene.rockTop && scene.rockTop.get(rk); return j == null ? null : chainM(['rk' + j, 'r' + j]); };
  // ── 기하 (화면 좌표, 쉬는 모양)
  function G() {
    if (geo && geo.sc === scene) return geo;
    const H = cv.height, N = 14, xs = new Float32Array(N + 1), ys = new Float32Array(N + 1);
    const g = { sc: scene, el: [], ride: [], bb: {} };
    const addBB = (id, x0, y0, x1, y1) => { const b = g.bb[id] || (g.bb[id] = [Infinity, Infinity, -Infinity, -Infinity]); b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], y1); };
    for (const lf of scene.leaves.concat(scene.extra)) {
      const o = scene.own && scene.own.get(lf); if (!o || o.c == null) continue;
      try { leafPath(lf, N, xs, ys, null, true); } catch (e) { continue; }
      const pts = []; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const hw = Math.max(1, (lf.maxW || 4) / 2);
      for (let i = 0; i <= N; i++) { const x = xs[i], y = H - ys[i]; if (!Number.isFinite(x) || !Number.isFinite(y)) continue; pts.push([x, y]);
        x0 = Math.min(x0, x - hw); y0 = Math.min(y0, y - hw); x1 = Math.max(x1, x + hw); y1 = Math.max(y1, y + hw); }
      if (!pts.length) continue;
      const fl = o.f != null;
      g.el.push({ kind: fl ? 'f' : 'c', o, pts, hw, bb: [x0, y0, x1, y1] });
      if (fl) addBB('f' + o.f, x0, y0, x1, y1); else addBB('c' + o.c, x0, y0, x1, y1);   // 포기 상자 = 잎·뿌리 상자 ∪ 꽃 상자들 (rectOf)
    }
    const tops = (scene.plan && scene.plan.rocks) || [];
    const polysOf = j => [tops[j]].concat(tops[j].parts || []).filter(q => q && q.pts && q.pts.length > 2).map(q => q.pts.map(p => [p[0], H - p[1]]));
    tops.forEach((rk, j) => {
      for (const poly of polysOf(j)) { g.el.push({ kind: 'r', o: { r: j }, poly });
        for (const p of poly) addBB('rk' + j, p[0], p[1], p[0], p[1]); }
    });
    // 포기가 바위 위인가: 잎 밑동(쉬는 모양 첫 점)의 절반 넘게가 그 바위(곁돌 포함) 안이거나 가까우면 (0.035 × 짧은 변)
    const near = Math.min(cv.width, H) * 0.035;
    const dPoly = (poly, x, y) => { if (inPoly(poly, x, y)) return 0; let d = Infinity;
      for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; d = Math.min(d, segD(x, y, a, b)); } return d; };
    (scene.clumps || []).forEach((cl, i) => {
      const bases = g.el.filter(e => e.kind === 'c' && e.o.c === i).map(e => e.pts[0]);
      let best = -1, bestN = 0;
      tops.forEach((rk, j) => { const ps = polysOf(j); const n = bases.filter(p => ps.some(poly => dPoly(poly, p[0], p[1]) < near)).length; if (n > bestN) { bestN = n; best = j; } });
      g.ride[i] = bases.length && bestN >= bases.length * 0.5 ? best : -1;
    });
    tops.forEach((rk, j) => { const b = g.bb['rk' + j]; if (b) addBB('r' + j, ...b); });   // 묶음 상자는 rectOf 가 변환해서 합침
    return (geo = g);
  }
  function inPoly(poly, x, y) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function segD(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); }
  const apply = (m, p) => [p[0] * m.k * fOf(m) + m.tx, p[1] * m.k + m.ty];
  // 맞힘: 꽃(가늘어 먼저) → 잎 → 바위. 화면 좌표 x, y 와 허용 거리 tol
  function hit(x, y, tol) {
    if (!scene) return null;
    const g = G(); let best = null, bd = Infinity;
    for (const e of g.el) {
      const m = chainM(chainOf(e.o)); if (m.del) continue;
      const q = apply(inv(m), [x, y]), tl = tol / m.k;
      if (e.kind === 'r') continue;
      if (q[0] < e.bb[0] - tl || q[0] > e.bb[2] + tl || q[1] < e.bb[1] - tl || q[1] > e.bb[3] + tl) continue;
      let d = Infinity; for (let i = 0; i + 1 < e.pts.length; i++) d = Math.min(d, segD(q[0], q[1], e.pts[i], e.pts[i + 1]));
      d = (d - e.hw) * m.k - (e.kind === 'f' ? tol * 0.6 : 0);      // 꽃을 조금 더 잘 맞게
      if (d < tol && d < bd) { bd = d; best = e.kind === 'f' ? 'f' + e.o.f : 'c' + e.o.c; }
    }
    if (best) return best;
    for (let k = g.el.length - 1; k >= 0; k--) { const e = g.el[k]; if (e.kind !== 'r') continue;   // 앞 바위(뒤에 그린 것)부터
      const m = chainM(chainOf(e.o)); if (m.del) continue;
      const q = apply(inv(m), [x, y]); if (inPoly(e.poly, q[0], q[1])) return 'rk' + e.o.r; }
    return null;
  }
  // 고르기 구조 (engine/inscribe.js Inscribe.sel 이 씀): 묶음 = 'c<i>'(포기: 꽃들) · 'r<j>'(바위 묶음: 바위만 rk<j> + 그 위 포기)
  const groupOf = id => { if (!id) return null; const g = G();
    if (id[0] === 'f') { const e = g.el.find(e => e.kind === 'f' && 'f' + e.o.f === id); return e ? 'c' + e.o.c : null; }
    if (id.startsWith('rk')) return 'r' + id.slice(2);
    return id; };
  const itemsOf = grp => { const g = G();
    if (grp[0] === 'f' || grp.startsWith('rk')) return [];
    if (grp[0] === 'c') return [...new Set(g.el.filter(e => e.kind === 'f' && 'c' + e.o.c === grp).map(e => 'f' + e.o.f))];
    if (grp[0] === 'r') { const j = +grp.slice(1); return ['rk' + j].concat(g.ride.map((r, i) => (r === j ? 'c' + i : null)).filter(Boolean)); }
    return []; };
  const parentsOf = id => { const g = G();
    if (id[0] === 'f') { const c = groupOf(id), r = g.ride[+c.slice(1)]; return r >= 0 ? [c, 'r' + r] : [c]; }
    if (id[0] === 'c') { const r = g.ride[+id.slice(1)]; return r >= 0 ? ['r' + r] : []; }
    if (id.startsWith('rk')) return ['r' + id.slice(2)];
    return []; };
  const isPic = id => typeof id === 'string' && /^(f|c|r|rk)\d+$/.test(id);
  function rectOf(id) {
    const g = G();
    if (id[0] === 'r' && !id.startsWith('rk')) return union([rectOf('rk' + id.slice(1))].concat(itemsOf(id).slice(1).map(rectOf)));
    if (id[0] === 'c' && !id.startsWith('c:')) return union([rectOf('c:' + id.slice(1))].concat(itemsOf(id).map(rectOf)));
    if (id.startsWith('c:')) id = 'c' + id.slice(2);                   // 잎·뿌리만
    const b = g.bb[id]; if (!b) return null;
    const m = chainM([id].concat(parentsOf(id))); if (m.del) return null;
    const [xa, y0] = apply(m, [b[0], b[1]]), [xb, y1] = apply(m, [b[2], b[3]]), x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
    return [x0, y0, x1 - x0, y1 - y0];
  }
  const union = rs => { rs = rs.filter(Boolean); if (!rs.length) return null;
    const x0 = Math.min(...rs.map(r => r[0])), y0 = Math.min(...rs.map(r => r[1])), x1 = Math.max(...rs.map(r => r[0] + r[2])), y1 = Math.max(...rs.map(r => r[1] + r[3]));
    return [x0, y0, x1 - x0, y1 - y0]; };
  // 화면 공간 연산 S 를 id 에: T' = P⁻¹ ∘ S ∘ P ∘ T (P = 부모 사슬)
  function op(id, S) {
    const W = cv.width, H = cv.height, Pm = chainM(parentsOf(id)), t0 = tOf(id) || ID;
    const T1 = comp(inv(Pm), comp(S, comp(Pm, t0)));
    EDIT.T[id] = { k: +T1.k.toFixed(5), x: T1.tx / W, y: T1.ty / H }; if (fOf(T1) < 0) EDIT.T[id].m = true; if (t0.del) EDIT.T[id].del = true;
    changed();
  }
  const move = (id, dx, dy) => op(id, { k: 1, tx: dx, ty: dy });
  const scale = (id, s, F) => op(id, { k: s, tx: F[0] * (1 - s), ty: F[1] * (1 - s) });
  // 좌우반전: 지금 화면 상자의 가운데 세로축 기준 (두 번 하면 제자리). 상자 가운데가 그대로라 되풀이해도 어긋나지 않음
  function mirror(id) { const r = rectOf(id); if (!r) return false; op(id, { k: 1, f: -1, tx: 2 * (r[0] + r[2] / 2), ty: 0 }); return true; }
  function del(id) { EDIT.T[id] = Object.assign({ k: 1, x: 0, y: 0 }, EDIT.T[id], { del: true }); changed(); }
  function changed() { if (typeof BR !== 'undefined') BR.baked = null; dirty = true; }
  // 장면 키: 그림을 정하는 설정 (바람·표시 빼고). 다르면 편집을 비움
  const keyOf = () => JSON.stringify(Object.keys(P).filter(k => !['wind', 'windOn', 'debug'].includes(k)).sort().map(k => [k, P[k]]));
  function onRegen() { const k = keyOf(); if (EDIT.adopt) { EDIT.key = k; EDIT.adopt = false; } else if (EDIT.key !== k) EDIT = { key: k, T: {}, adopt: false }; geo = null; }
  const get = () => (Object.keys(EDIT.T).length ? JSON.parse(JSON.stringify({ key: EDIT.key, T: EDIT.T })) : null);
  // set(s, adopt): adopt 면 다음 그림에서 키를 새로 받음(불러오기). 아니면 키가 같을 때만(되돌리기)
  function set(s, adopt) {
    if (adopt) { EDIT = { key: '', T: (s && s.T) ? JSON.parse(JSON.stringify(s.T)) : {}, adopt: true }; return; }
    if (!s) { EDIT.T = {}; changed(); return; }
    if (s.key === EDIT.key) { EDIT.T = JSON.parse(JSON.stringify(s.T)); changed(); }
  }
  return { active, xfOf, rockXf, hit, groupOf, itemsOf, rectOf, move, scale, mirror, del, isPic, onRegen, get, set, keyOf, geo: () => G() };
})();
window.PicEdit = PicEdit;
// ── 좌우반전한 소속 그리기 ('m' 키, UI 2026-11-30) ──
// 뷰포트로는 좌우를 뒤집을 수 없어서, 반전하지 않은 변환으로 따로 버퍼(MIR)에 그린 뒤 좌우를 뒤집어 붙임.
// 먹 합성(ONE, 1-SRC_ALPHA / 붓 층의 MAX)은 결합 법칙이 서므로 빈 버퍼에 모아 붙여도 바로 그린 것과 같음 → 잎·꽃·바위 면·바위 획·바림 결이 모두 거울상.
// 반전 m: x' = -k·x + tx = W - (k·x + (W - tx)) → 반전 없는 m'' = {k, tx: W - tx} 로 그리고 화면 가운데(W/2) 기준으로 뒤집음.
// 고화질 조각: 이 조각에 뒤집혀 들어올 쪽(2A - W ~ 2A, A = 조각 창 좌표의 W/2)을 버퍼에 담도록 HIRES.ox 를 그만큼 밀어 그림 → 붙일 때는 uv.x = 1 - x/W
// 뒤 포기(스텐실)는 버퍼 안에서 바위 외피 가림을 뒤집힌 자리로 다시 만듦(BACK_MASK)
const MIR = { prog: null, fb: null, tex: null, rb: null, key: '' };
const FS_MIR = `precision highp float; uniform sampler2D u_tex; uniform vec2 u_res;
void main(){ gl_FragColor = texture2D(u_tex, vec2(1.0 - gl_FragCoord.x/u_res.x, gl_FragCoord.y/u_res.y)); }`;
let BACK_MASK = null;                                // 뒤 포기를 그리는 동안: pre(앞에 얹을 변환) → 바위 외피 스텐실을 다시 만듦
function mirTarget(W, H) {
  if (!MIR.prog) MIR.prog = compile(VS_QUAD, FS_MIR);
  const key = W + 'x' + H;
  if (MIR.key !== key) {
    if (MIR.fb) { gl.deleteFramebuffer(MIR.fb); gl.deleteTexture(MIR.tex); gl.deleteRenderbuffer(MIR.rb); }
    MIR.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, MIR.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    MIR.rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, MIR.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, W, H);
    MIR.fb = gl.createFramebuffer(); const prev = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, MIR.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, MIR.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, MIR.rb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, prev);
    MIR.key = key;
  }
  return MIR;
}
const unflip = m => ({ k: m.k, f: 1, tx: cv.width - m.tx, ty: m.ty });            // 반전 m → 버퍼에 그릴 반전 없는 변환
const preFlip = m => ({ k: m.k, f: m && m.f < 0 ? 1 : -1, tx: cv.width - m.tx, ty: m.ty, del: m.del });   // (x → W - x) ∘ m
function drawXf(m, draw) {                           // 변환 m(반전이면 따로 버퍼를 거쳐)으로 draw()
  const id = !m || (m.k === 1 && m.tx === 0 && m.ty === 0 && !(m.f < 0));
  if (id) { draw(); return; }
  if (!(m.f < 0)) { setViewport(m); draw(); setViewport(); return; }
  const W = pxW(), H = pxH(), T = mirTarget(W, H), H0 = HIRES, A = cv.width / 2 * H0.S * liveK() - H0.ox;   // W·H: 실제 픽셀
  const prevFB = gl.getParameter(gl.FRAMEBUFFER_BINDING), stOn = gl.isEnabled(gl.STENCIL_TEST), cc = gl.getParameter(gl.COLOR_CLEAR_VALUE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.clearColor(cc[0], cc[1], cc[2], cc[3]);
  HIRES = { S: H0.S, ox: H0.ox + 2 * A - W, oy: H0.oy };
  try {
    if (stOn && BACK_MASK) BACK_MASK(true);          // 뒤 포기: 버퍼 안에 뒤집힌 자리의 바위 외피 가림
    setViewport(unflip(m)); draw();
  } finally { HIRES = H0; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, prevFB);
  gl.disable(gl.STENCIL_TEST);
  gl.viewport(0, 0, W, H);
  const l = quad(MIR.prog, T.tex); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disableVertexAttribArray(l);
  setViewport();
  if (stOn) gl.enable(gl.STENCIL_TEST);
}
// 스텐실 부채꼴(모양만)을 변환 m 으로: 반전이면 점을 x → W - x 로 뒤집고 반전 없는 변환으로 (모양만이라 정확)
function fanXf(pts, m) {
  if (!m) { _washDraw(_fan(pts)); return; }
  if (m.f < 0) { const W = cv.width; pts = pts.map(p => [W - p[0], p[1]]); m = { k: m.k, tx: m.tx - m.k * W, ty: m.ty }; }
  setViewport(m); _washDraw(_fan(pts)); setViewport();
}
// 소속별로 모아 그림 (편집이 없으면 drawStrokes 그대로)
function drawStrokesE(list) {
  if (!PicEdit.active()) { drawStrokes(list); return; }
  const groups = new Map();
  for (const lf of list) {
    const m = PicEdit.xfOf(lf), key = m ? m.k + ',' + m.tx + ',' + m.ty + (m.f < 0 ? 'm' : '') + (m.del ? 'x' : '') : '';
    let g = groups.get(key); if (!g) groups.set(key, g = { m, list: [] }); g.list.push(lf);
  }
  for (const { m, list: L } of groups.values()) {
    if (m && m.del) continue;
    drawXf(m, () => drawStrokes(L));
  }
}
function drawRockFaces() {
  const on = PicEdit.active();
  for (const rk of scene.rocks) {
    const m = on ? PicEdit.rockXf(rk) : null;
    if (m && m.del) continue;
    drawXf(m, () => Rock.drawFace(rk));
  }
}

// 교차점 표시 (디버그)
function drawOverlay() {
  const c = ov.getContext('2d');
  c.clearRect(0, 0, ov.width, ov.height);
  if (!P.debug) return;
  const H = ov.height, tx = scene.plan && scene.plan.text;
  if (tx) {                                         // 화제 자리: 계획(점선)과 확정(실선)
    c.lineWidth = 2; c.strokeStyle = tx.on ? '#b8402f' : '#888';
    if (tx.planned) { const z = tx.planned; c.setLineDash([4, 4]); c.strokeRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0); c.setLineDash([]); }
    if (tx.zone) { const z = tx.zone; c.strokeRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0); }
  }
  for (const cl of scene.clumps) {
    c.fillStyle = '#2a9d3a'; c.beginPath(); c.arc(cl.bx, H - cl.by, 5, 0, 7); c.fill();
    c.strokeStyle = '#d08a1a'; c.setLineDash([6, 5]); c.lineWidth = 2; c.beginPath(); c.moveTo(cl.bx, H - cl.by); c.lineTo(cl.target[0], H - cl.target[1]); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.arc(cl.target[0], H - cl.target[1], 7, 0, 7); c.stroke();
    for (const p of cl.cross) {
      c.strokeStyle = p.eye ? '#e0302a' : '#2a6fe0'; c.lineWidth = p.eye ? 3 : 2;
      c.beginPath(); c.arc(p.x, H - p.y, p.eye ? 8 : 6, 0, 7); c.stroke();
    }
  }
}

// ───────────────────────── 화면 · 루프 ─────────────────────────
let dirty = true, t = 0, sizedKey = '', appliedStyleKey = '', genMs = 0;
const FIXED_LONG = 1400;
// 그림 칸(#stage) 안에 들어가는 화면 크기. 좁은 화면(html.compact)은 칸 높이가 화폭 비율(--ar)에 따라 달라지고 여백이 작음
let fitRatio = 1;
function fitBox(ratio) {
  const st = document.getElementById('stage'), de = document.documentElement;
  fitRatio = ratio; if (st.style && st.style.setProperty) st.style.setProperty('--ar', ratio);
  const pad = de && de.classList.contains('compact') && !de.classList.contains('hang') ? 16 : 32;
  const availH = Math.max(40, st.clientHeight - pad), availW = Math.max(40, st.clientWidth - pad);
  let h = availH, w = h * ratio;
  if (w > availW) { w = availW; h = w / ratio; }
  return [w, h];
}
// 창 크기만 바뀌었을 때: 그림은 그대로 두고 화면 크기만 (걸어 둔 동안은 hang.js 가 맡음)
function refit() {
  if (document.documentElement.classList.contains('hang')) return;
  const [w, h] = fitBox(fitRatio);
  for (const id of ['cv', 'ov', 'ins', 'daIns']) { const c = document.getElementById(id); if (c) { c.style.width = w + 'px'; c.style.height = h + 'px'; } }
  sizedKey = [w, h, cv.width, cv.height].join();
  if (window.Inscribe && Inscribe.sel) Inscribe.sel.set(Inscribe.sel.get());   // 고른 표시(점선·손잡이)의 굵기를 새 크기에 맞춤
}
// long: 내부 해상도 긴 변. 걸어 두기(P.aspect)는 화면비가 극단이어도 짧은 변이 너무 작지 않게 늘림
function sizeCanvas(ratio, long = FIXED_LONG) {
  const [w, h] = fitBox(ratio);
  // 내부 해상도는 화폭 비율만으로 정함(긴 변 FIXED_LONG px). 계획이 픽셀로 지어지므로, 창 크기에 따라 같은 시드의 그림이 달라지지 않게 함 (2026-11-28). 화면에는 CSS 로 맞춤
  const cw = ratio < 1 ? Math.round(long * ratio) : long, ch = ratio < 1 ? long : Math.round(long / ratio);
  const key = [w, h, cw, ch].join();
  if (key === sizedKey) return;
  sizedKey = key;
  for (const c of [cv, ov, document.getElementById('ins')].filter(Boolean)) { c.style.width = w + 'px'; c.style.height = h + 'px'; c.width = cw; c.height = ch; }
}
function resize() { sizedKey = ''; regen(); }
// 화풍을 고르면(또는 자동에서 새 시드면) 그 화풍의 값을 슬라이더에 실음. 그 뒤 슬라이더 조정은 유지
function applyStyle(name, count) {
  const st = STYLES[name];
  for (const k of ['widthVar', 'tip', 'turns', 'arch', 'droop', 'width', 'kink', 'len']) P[k] = st[k];
  P.count = count;
  for (const k in inputs) { inputs[k].inp.value = P[k]; inputs[k].show(); }
}
function regen() {
  const dec = decide(P.seed, P), layout = dec.card;
  const key = layout.style + '|' + P.seed;
  if (key !== appliedStyleKey) { applyStyle(layout.style, layout.count); appliedStyleKey = key; }
  dec.hand = layout.hand = handOf(P);                // 한 손: 화풍 값이 실린 뒤의 슬라이더 값
  PicEdit.onRegen();                                 // 그림 편집: 설정이 같으면(창 크기만 바뀜·불러오기) 유지, 다르면 비움
  // P.aspect: 걸어 두기(engine/hang.js)가 화면비에 맞춰 그릴 때 화폭 비율만 바꿈 (구도는 가장 가까운 화폭 layout.format 으로). 없으면 화폭 비율
  const asp = P.aspect > 0 ? +P.aspect : 0, ratio = asp || FORMATS[layout.format].ratio;
  sizeCanvas(ratio, asp ? Math.max(FIXED_LONG, Math.round(760 * Math.max(ratio, 1 / ratio))) : FIXED_LONG);
  const t0 = performance.now();
  scene = makeScene(cv.width, cv.height, layout);
  const ms = performance.now() - t0;
  dirty = true;
  const st = stats();
  window.lastStats = st;
  genMs = ms; showInfo();
  window.lastInfo =                                  // 구도 세부 정보는 화면에 내지 않고 개발용으로만 남김
    `${STYLES[layout.style].name} · ${FORMATS[layout.format].name} · ${KINDS[layout.kind].name} · ${ON_NAMES[scene.plan.on]} · 勢 ${scene.plan.s > 0 ? '→' : '←'}\n` +
    `꽃: ${scene.plan.flowerType ? SCHOOLS[scene.plan.flowerType].name + ' · 꽃대 ' + scene.leaves.filter(l => l.role === 'stalk').length + ' · 점심 ' + scene.leaves.filter(l => l.role === 'dot').length : '없음'} · 계획 점수 ${scene.score.pen.toFixed(2)} (난 상자 ${(scene.score.box * 100).toFixed(0)}%, 빈 곳 ${(scene.score.emp * 100).toFixed(0)}%)\n` +
    st.clumps.map((c, i) => `${i ? '손님(' + scene.clumps[i].role + ')' : '주'} 무더기: 잎 ${c.leaves}장, 교차 ${c.cross}개, 봉안 ${c.eye ? '있음' : '없음'}, 十자 ${c.cross90}`).join('\n');
  drawOverlay();
  if (window.onSceneReady) window.onSceneReady(scene);     // 화제·인장 레이어(engine/inscribe.js)가 받아 씀
}
// 정보줄(#info): 생성 시간. 언어를 바꾸면 다시 그리지 않고 이것만 다시 씀 (onLangChange)
function showInfo() {
  document.getElementById('info').textContent = window.I18N ? I18N.t('info.seed', { seed: P.seed, ms: genMs.toFixed(0) }) : `생성 ${genMs.toFixed(0)}ms`;
}
function stats() {
  return { clumps: scene.clumps.map(cl => ({
    leaves: cl.n, cross: cl.cross.length, eye: cl.cross.some(p => p.eye),
    eyeH: (cl.cross.find(p => p.eye) || {}).h / cl.U / cl.scale, cross90: cl.cross.filter(p => p.ang > 62).length })), layout: scene.layout };
}
// window.MOTION (걸어 두기의 움직임 단계, engine/hang.js): fps 상한, onCost(렌더 ms, 시각) 로 프레임 비용을 알림. 없으면 기존대로
function frame(now) {
  const M = window.MOTION;
  if (M && M.fps && frame.last && now - frame.last < 1000 / M.fps - 2) { requestAnimationFrame(frame); return; }
  if (window.DrawAnim && DrawAnim.busy()) { frame.last = now; DrawAnim.tick(now); requestAnimationFrame(frame); return; }   // 그리는 동안: 바람 멈춤, 그림은 DrawAnim 이
  if (!frame.last) frame.last = now;
  const dt = Math.min(0.05, (now - frame.last) / 1000); frame.last = now;
  if (P.windOn) { const sub = 4; for (let k = 0; k < sub; k++) { t += dt / sub; stepWind(scene.leaves, t, dt / sub, cv.width); } }
  if (P.windOn || dirty) { const t0 = performance.now(); render(); dirty = false; if (M && M.onCost) M.onCost(performance.now() - t0, now); }
  requestAnimationFrame(frame);
}

