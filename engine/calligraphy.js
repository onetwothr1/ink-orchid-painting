/*
 * 붓글씨 엔진 (calligraphy.js) — 실제 한자를 해서(楷書)로 붓 획을 그어 씀
 *
 * 획 데이터: Make Me a Hanzi (hanzi-writer-data, Arphic 글꼴 기반)의 획 순서·중심선·윤곽을 CDN에서 읽음.
 * 중심선을 따라, 윤곽에서 잰 폭으로, 난화와 같은 먹 셰이더(WebGL)로 한 획씩 그음.
 * 굵기·대비·기필·기울기·흔들림·遊絲·붓의 먹 순환(하한·마름 상한)을 매개변수로 조절.
 * 세로줄 배치(시구마다 한 줄 / 긴 글은 이어서 빽빽하게), 관지(款識) 문형 생성(간지·절기 달), 화제 텍스트 목록.
 *
 * 쓰는 법: <script src="engine/calligraphy.js"></script> → 전역 Calli
 *   await Calli.loadChars(text + kuan)
 *   const strokes = Calli.layoutText('芝蘭生於深林/不以無人而不芳', W, H, Calli.CALLI_DEFAULT, seed, kuan)
 *   const canvas = Calli.renderStrokes(strokes, W, H)   // 투명 배경의 먹 글씨 (WebGL 캔버스, 바로 drawImage)
 */
(function () {
'use strict';
const SCRIPT_URL = (document.currentScript && document.currentScript.src) || location.href;
// 화제·인장 글씨 엔진 (난화 본체와 같은 먹 셰이더)
// 획 데이터: Make Me a Hanzi (hanzi-writer-data, Arphic 글꼴 기반) — 글자마다 획 순서·중심선·윤곽
// 방식: 획 중심선을 따라, 윤곽에서 잰 폭으로, 붓 획을 한 획씩 그음. 그 위에 굵기·대비·기필·기울기·흔들림·먹 변화를 매개변수로

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i) * (1 - u) + hash1(i + 1) * u; }
function n2(x, y) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash1(a * 157.3 + b * 311.7); return (h(ix, iy) * (1 - ux) + h(ix + 1, iy) * ux) * (1 - uy) + (h(ix, iy + 1) * (1 - ux) + h(ix + 1, iy + 1) * ux) * uy; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
const PAPER = '#d6c39e';

// 저작권이 끝난 옛 글 (출처를 함께). 줄은 '/'로 나눔
const TEXTS = [
  { src: '『孔子家語』 在厄', text: '芝蘭生於深林/不以無人而不芳' },
  { src: '屈原 『離騷』', text: '扈江離與辟芷兮/紉秋蘭以爲佩' },
  { src: '『周易』 繫辭上', text: '同心之言/其臭如蘭' },
  { src: '韓愈 「猗蘭操」', text: '蘭之猗猗/揚揚其香/不采而佩/於蘭何傷' },
  { src: '金正喜 「不二禪蘭」 題', text: '不作蘭花二十年/偶然寫出性中天/閉門覓覓尋尋處/此是維摩不二禪' },
];
// ───────────────────────── 관지(款識) ─────────────────────────
// 호(號)가 없으므로 날짜 + 동사로만. 날짜는 실제 오늘 날짜에서: 해의 간지(입춘 기준), 절기로 본 달, 계절, 가까운 절기
const STEMS = '甲乙丙丁戊己庚辛壬癸', BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
// 24절기 대략 날짜 [월, 일, 이름] (해마다 하루쯤 차이)
const TERMS = [[1, 6, '小寒'], [1, 20, '大寒'], [2, 4, '立春'], [2, 19, '雨水'], [3, 6, '驚蟄'], [3, 21, '春分'], [4, 5, '淸明'], [4, 20, '穀雨'],
  [5, 6, '立夏'], [5, 21, '小滿'], [6, 6, '芒種'], [6, 21, '夏至'], [7, 7, '小暑'], [7, 23, '大暑'], [8, 8, '立秋'], [8, 23, '處暑'],
  [9, 8, '白露'], [9, 23, '秋分'], [10, 8, '寒露'], [10, 23, '霜降'], [11, 7, '立冬'], [11, 22, '小雪'], [12, 7, '大雪'], [12, 22, '冬至']];
// 절기 달(입춘=정월 … 소한=12월)별로 쓸 수 있는 달 이름들
const MONTH_NAMES = [
  ['孟春', '正月', '初春', '新春'], ['仲春', '二月'], ['季春', '三月', '暮春'],
  ['孟夏', '四月', '初夏', '首夏'], ['仲夏', '五月'], ['季夏', '六月'],
  ['孟秋', '七月', '初秋', '新秋'], ['仲秋', '八月'], ['季秋', '九月', '暮秋', '晚秋'],   // 晚秋: 사용자 2026-12-11 (획 데이터에 晩 는 없어 晚)
  ['孟冬', '十月', '初冬', '小春'], ['仲冬', '十一月', '至月'], ['季冬', '十二月', '臘月', '暮冬']];
const SEASON = ['春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬', '冬', '冬'];
function dateParts(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate(), md = m * 100 + day;
  const gy = md < 204 ? y - 1 : y;                                   // 입춘 전이면 지난해 간지
  const gz = STEMS[((gy - 4) % 10 + 10) % 10] + BRANCHES[((gy - 4) % 12 + 12) % 12];
  // 절기 달: 입춘(2/4)부터 정월. 홀수 번째 절기(立春·驚蟄·淸明…)가 달의 시작
  const starts = TERMS.filter((_, i) => i % 2 === 0);              // 小寒, 立春, 驚蟄, ... 大雪
  let mi = 11;                                                       // 소한~입춘 전 = 12월
  for (let k = 1; k < starts.length; k++) if (md >= starts[k][0] * 100 + starts[k][1]) mi = k - 1;
  if (md < 106) mi = 10;                                             // 1/1~소한 전 = 11월
  // 가장 가까운 절기 (앞뒤 3일 안이면 그 절기 이름을 쓸 수 있음)
  let near = null; for (const [tm, td, nm] of TERMS) { const diff = Math.abs((new Date(y, tm - 1, td) - new Date(y, m - 1, day)) / 864e5); if (diff <= 3) near = nm; }
  return { gz, mi, season: SEASON[mi], near };
}
// 관지 문형: 날짜 + 동사. 화제를 함께 쓰면 '題'가 들어가는 꼴도
function makeKuan(r, d = new Date(), withText = true) {
  const { gz, mi, season, near } = dateParts(d);
  const pick = a => a[Math.floor(r() * a.length)];
  const mon = pick(MONTH_NAMES[mi]);
  const verb = pick(withText ? ['寫', '寫', '作', '戲寫', '漫寫', '偶寫', '寫并題', '畫并題', '寫蘭', '戲墨', '題'] : ['寫', '作', '戲寫', '漫寫', '偶寫', '寫蘭', '戲墨']);
  const forms = [
    () => gz + mon + verb,                       // 丙午孟冬寫
    () => gz + season + '日' + verb,             // 丙午冬日寫
    () => '歲在' + gz + mon + verb,              // 歲在丙午孟冬寫
    () => '時' + gz + mon,                       // 時丙午孟冬
    () => gz + mon + '之吉' + verb,              // 丙午孟冬之吉寫
    () => mon + verb,                            // 孟冬寫
    () => gz + '之' + season + verb,             // 丙午之冬寫
    () => '歲' + gz + season + verb,             // 歲丙午冬寫
  ];
  if (near) forms.push(() => gz + near + '節' + verb, () => gz + near + '日' + verb);   // 丙午小雪節寫
  // 연도 없는 관지 (사용자 2026-11-29: 丙午 가 늘 들어가 단조로움). 계절·때·자리·글을 옮겨 적음 따위
  const SCENE = { 春: ['春雨', '春晴', '春窗', '花朝'], 夏: ['夏日', '午窗', '雨後', '綠陰'], 秋: ['秋窗', '秋燈', '霜後', '月下'], 冬: ['雪窗', '寒窗', '雪夜', '爐邊'] }[season] || ['晴窗'];
  const WHEN = ['燈下', '午後', '夜窗', '晨起', '雨窗', '晴窗', '酒後', '客中', '山齋', '小齋'];
  const noYear = [
    () => season + '日' + verb,                                    // 冬日寫
    () => mon + verb,                                              // 孟冬寫
    () => pick(SCENE) + verb,                                      // 雪窗寫
    () => pick(WHEN) + verb,                                       // 燈下寫
    () => pick(SCENE) + pick(['偶寫', '漫筆', '戲墨', '寫意']),     // 雪夜漫筆
    () => mon + pick(WHEN) + verb,                                 // 孟冬燈下寫
    () => pick(['漫筆', '戲墨', '寫意', '寫蘭', '偶作']),           // 漫筆
  ];
  if (near) noYear.push(() => near + '後' + verb, () => near + '日' + pick(WHEN) + verb);   // 小雪後寫
  if (withText) noYear.push(() => pick(['錄古句', '錄古人句', '書古句', '錄舊句']), () => pick(SCENE) + pick(['錄古句', '書此']), () => mon + '錄古人句');
  return (r() < 0.55 ? pick(noYear) : pick(forms))();
}
const KUAN = '丙午孟冬寫';
// 수집한 화제 텍스트. 획 데이터에 없는 글자가 있는 글은 빼고 씀
let TEXT_LIB = [];
async function loadTextLib(url = new URL('calligraphy-texts.json', SCRIPT_URL).href) {
  // calligraphy-texts.js 를 먼저 불러 두면(window.CALLI_TEXTS) 파일로 열어도(file://) 됨. 없으면 JSON을 받음
  try { TEXT_LIB = (window.CALLI_TEXTS || await (await fetch(url)).json()).filter(t => !t.missing); } catch (e) { TEXT_LIB = []; }
  return TEXT_LIB;
}

// ───────────────────────── 획 데이터 ─────────────────────────
const DATA = {}, MISSING = new Set();
// 획 데이터에 없는 글자는 같은 글자의 이체자 획으로 씀 (淸→清, 爲→為 …)
const VARIANTS = {'淸': '清', '爲': '為', '畫': '画', '敎': '教', '說': '説', '靑': '青', '眞': '真', '卽': '即', '幷': '并', '廻': '迴', '徃': '往', '旣': '既', '氷': '冰', '甁': '瓶', '甞': '嘗', '畵': '画', '疎': '疏', '窓': '窗', '絶': '絕', '鬪': '鬥', '艶': '艷', '葢': '蓋', '隂': '陰', '靁': '雷', '郞': '郎', '羣': '群', '屛': '屏', '寃': '冤', '崐': '崑', '慙': '慚', '牀': '床', '珎': '珍', '竸': '競', '簑': '蓑', '菓': '果', '鞵': '鞋', '閟': '閉', '扵': '於', '嵗': '歲', '懐': '懷', '昡': '眩', '暎': '映', '竗': '妙', '粧': '妝', '絃': '弦', '臯': '皋', '蘂': '蕊', '虯': '虬', '髣': '彷', '髴': '彿', '旍': '旌', '溼': '濕', '泝': '溯', '遯': '遁', '琱': '雕'};
async function loadChars(str) {
  const need = [...new Set(str.replace(/[\s/]/g, '').split(''))].filter(c => !DATA[c] && !MISSING.has(c));
  const get = async c => { const res = await fetch('https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/' + encodeURIComponent(c) + '.json'); if (!res.ok) throw new Error(res.status); return prepChar(await res.json()); };
  await Promise.all(need.map(async c => {
    try { DATA[c] = await get(c); }
    catch (e) { try { if (!VARIANTS[c]) throw e; DATA[c] = await get(VARIANTS[c]); } catch (e2) { MISSING.add(c); } }
  }));
  return [...MISSING];
}
// SVG 경로(M L Q C Z, 절대좌표) → 다각형. y를 화면 방향으로 뒤집음 (y' = 900 - y)
function pathToPoly(d) {
  const tk = d.match(/[MLQCZ]|-?[\d.]+/g), pts = []; let i = 0, cx = 0, cy = 0;
  const num = () => +tk[i++];
  while (i < tk.length) {
    const c = tk[i++];
    if (c === 'M' || c === 'L') { cx = num(); cy = num(); pts.push([cx, cy]); }
    else if (c === 'Q') { const x1 = num(), y1 = num(), x = num(), y = num();
      for (let t = 0.25; t <= 1.001; t += 0.25) { const a = (1 - t) ** 2, b = 2 * (1 - t) * t, e = t * t; pts.push([a * cx + b * x1 + e * x, a * cy + b * y1 + e * y]); } cx = x; cy = y; }
    else if (c === 'C') { const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
      for (let t = 0.2; t <= 1.001; t += 0.2) { const a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, e = 3 * (1 - t) * t * t, f = t ** 3; pts.push([a * cx + b * x1 + e * x2 + f * x, a * cy + b * y1 + e * y2 + f * y]); } cx = x; cy = y; }
  }
  return pts.map(([x, y]) => [x, 900 - y]);
}
function distToPoly(poly, x, y) {
  let best = 1e9;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return best;
}
// 중심선을 고르게 다시 뽑고 점마다 윤곽까지 거리(반폭)를 잼
function prepChar(j) {
  const strokes = j.strokes.map((d, k) => {
    const poly = pathToPoly(d), med = j.medians[k].map(([x, y]) => [x, 900 - y]);
    const cum = [0]; for (let i = 1; i < med.length; i++) cum.push(cum[i - 1] + Math.hypot(med[i][0] - med[i - 1][0], med[i][1] - med[i - 1][1]));
    const L = cum[cum.length - 1] || 1, n = Math.max(8, Math.round(L / 12)), pts = [], hw = [];
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const d0 = L * i / n; while (s < med.length - 2 && cum[s + 1] < d0) s++;
      const f = (d0 - cum[s]) / ((cum[s + 1] - cum[s]) || 1), x = med[s][0] + (med[s + 1][0] - med[s][0]) * f, y = med[s][1] + (med[s + 1][1] - med[s][1]) * f;
      pts.push([x, y]); hw.push(distToPoly(poly, x, y));
    }
    return { poly, pts, hw, L };
  });
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const st of strokes) for (const p of st.poly) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return { strokes, bb: { x0, y0, x1, y1 } };
}

// ───────────────────────── 붓 셰이더 ─────────────────────────
const NOISE_GLSL = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int k=0;k<4;k++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }`;
const VS_INK = `attribute vec2 a_pos; attribute vec2 a_uv; attribute vec4 a_a; attribute vec4 a_b; uniform vec2 u_res;
varying vec2 v_uv; varying vec4 v_a; varying vec4 v_b;
void main(){ v_uv=a_uv; v_a=a_a; v_b=a_b; vec2 p=a_pos/u_res*2.0-1.0; gl_Position=vec4(p.x,-p.y,0.0,1.0); }`;
const FS_INK = `precision highp float;
varying vec2 v_uv; varying vec4 v_a; varying vec4 v_b; uniform vec3 u_ink;
${NOISE_GLSL}
void main(){
  float u = v_uv.x, s = v_uv.y;
  float seed = v_a.x, arc = v_a.y, hw = max(v_a.z, 0.35), dark = v_a.w;
  float load = v_b.x, dry = v_b.y * smoothstep(0.8, 2.5, hw), pool = v_b.z;
  float across = clamp(s,-1.0,1.0) * hw / (1.1 * (1.0 + hw/14.0)) * (1.0 + v_b.w);   // v_b.w: 큰 글씨 붓털 촘촘함 (흘림에서만, 해서는 0)
  vec2 q = vec2(across + seed*17.0, arc/55.0 + seed*7.0);
  float streak = noise(vec2(q.x, q.y*0.35))*0.65 + noise(vec2(q.x*2.3, q.y*0.9))*0.35;
  float c = load + (streak-0.5)*(0.45 + dry*1.1) - dry*0.28*u;
  float cov = smoothstep(0.18, 0.42, c);
  float en = noise(vec2(arc/16.0 + seed*31.0, s>0.0 ? 1.7 : 9.3));
  float dpx = (abs(s)-1.0)*hw + (en-0.5)*0.16*hw;
  float edge = 1.0 - smoothstep(-0.25*hw - 0.35, 0.6, dpx);
  edge *= clamp(hw*1.6, 0.0, 1.0);
  float dens = dark * (0.72 + 0.28*load) * (0.88 + 0.24*fbm(q*vec2(0.4,0.6)));
  dens *= (1.0 - 0.35*pool) + pool*1.2*smoothstep(0.45, 0.95, abs(s));
  float a = clamp(dens*cov*edge, 0.0, 1.0);
  gl_FragColor = vec4(u_ink*a, a);
}`;
const glc = document.createElement('canvas');
const gl = glc.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true });
function compile(vs, fs) {
  const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); return p;
}
const prog = compile(VS_INK, FS_INK), buf = gl.createBuffer();
// 획 목록을 그려 WebGL 캔버스를 돌려줌. 획: { pts, hw, dark, load, drain, dry, seed }
function renderStrokes(strokes, W, H, ink = [0.07, 0.065, 0.06]) {
  glc.width = W; glc.height = H; gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const v = [];
  for (const st of strokes) {
    const P = st.pts, n = P.length; if (n < 2) continue; let arc = 0; const Lv = [], Rv = [];
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], th = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (i) arc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      const u = i / (n - 1), hw = st.hw[i], nx = -Math.sin(th), ny = Math.cos(th), ext = hw + 0.9, sg = ext / Math.max(hw, 0.35);
      // 흘림 획은 점마다 먹 양(ld)·마름(dr)을 따로 갖고, 큰 글씨는 붓결 길이를 늘림(arcK)
      const load = st.ld ? st.ld[i] : Math.max(st.floor ?? 0, st.load * (1 - st.drain * u));
      const dry = st.dr ? st.dr[i] : st.dry, ar = st.arcK ? arc * st.arcK : arc;
      Lv.push([P[i][0] + nx * ext, P[i][1] + ny * ext, u, sg, st.seed, ar, hw, st.dark, load, dry, st.pool ?? 0.14, st.bristle || 0]);
      Rv.push([P[i][0] - nx * ext, P[i][1] - ny * ext, u, -sg, st.seed, ar, hw, st.dark, load, dry, st.pool ?? 0.14, st.bristle || 0]);
    }
    for (let i = 0; i < n - 1; i++) for (const q of [Lv[i], Rv[i], Lv[i + 1], Lv[i + 1], Rv[i], Rv[i + 1]]) v.push(...q);
  }
  gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  [['a_pos', 2, 0], ['a_uv', 2, 2], ['a_a', 4, 4], ['a_b', 4, 8]].forEach(([nm, sz, off]) => { const l = gl.getAttribLocation(prog, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 48, off * 4); });
  gl.uniform2f(gl.getUniformLocation(prog, 'u_res'), W, H);
  gl.uniform3f(gl.getUniformLocation(prog, 'u_ink'), ...ink);
  gl.drawArrays(gl.TRIANGLES, 0, v.length / 12);
  return glc;
}
// 비단 바탕
function paper(W, H, seed = 1) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, n = (noise1(x / 1.3 + y * 0.01) * 0.6 + noise1(y / 1.3 + x * 0.013 + 50) * 0.4) * 10 + n2(x / 90 + seed, y / 130) * 8 - 9;
    d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.9;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ───────────────────────── 글씨 매개변수 ─────────────────────────
// 모두 해서 범주 안의 변주. 0 근처가 '반듯한 해서'
const CALLI_DEFAULT = {
  size: 1.0,       // 글자 크기 (줄 폭 대비)
  gap: 1.06,       // 글자 간격
  colGap: 1.28,    // 줄 간격
  weight: 1.0,     // 획 굵기 배수
  contrast: 0.0,   // 가로획 가늘고 세로획 굵게 (안진경풍 +, 반대 −)
  endPress: 0.0,   // 기필·수필을 눌러 뭉치게
  wJit: 0.0,       // 획 안 굵기 흔들림
  slant: 0.0,      // 글자 기울임 (오른쪽 위로 +)
  rotJit: 0.006,   // 글자마다 회전 흔들림 (최대 0.01)
  sizeJit: 0.0,    // 글자마다 크기 변화
  posJit: 0.0,     // 글자마다 좌우 위치 변화 (최대 0.05)
  wobble: 0.0,     // 획 궤적의 손떨림·흐름
  yousi: 0.0,      // 다음 획으로 잇는 실(遊絲) 확률 (최대 0.09)
  inkStart: 1.05,  // 붓에 먹을 찍었을 때 먹 양
  inkDecay: 0.02,  // 한 획마다 줄어드는 먹
  inkFloor: 0.82,  // 먹 양 하한 (이 아래로는 흐려지지 않음)
  drain: 0.22,     // 한 획 안에서 끝으로 갈수록 줄어드는 먹
  dryStart: 0.12, dryGrow: 0.012, dryMax: 0.4,   // 마른 붓 결 (상한으로 너무 흐릿해지지 않게)
  dark: 0.9,       // 먹 농도
  kuanRatio: 0.55, // 관지 글자 크기 비
  // flow: 흘림 0..1 (숫자). 기본값에는 넣지 않음 — 없거나 0 이면 해서 그대로. 배치 방식은 layout: 'auto'|'verse'|'flow'
};
const CALLI_PRESETS = {
  '반듯한 해서': {},
  '손글씨 해서': { weight: 0.85, wJit: 0.35, slant: 0.08, rotJit: 0.01, sizeJit: 0.28, posJit: 0.05, wobble: 0.4, yousi: 0.09, inkDecay: 0.035, drain: 0.4, dryStart: 0.2, dryGrow: 0.03, dryMax: 0.45, gap: 0.98 },
  '굵고 대비 큰 해서': { weight: 1.3, contrast: 0.55, endPress: 0.45, wJit: 0.1, gap: 1.02 },
  '가늘고 엄정한 해서': { weight: 0.72, contrast: -0.15, endPress: 0.2, slant: 0.05, gap: 1.1 },
  '부드럽게 흐르는 해서': { weight: 0.95, wJit: 0.2, slant: 0.04, rotJit: 0.008, sizeJit: 0.15, wobble: 0.7, yousi: 0.06, drain: 0.3, dryMax: 0.35 },
  // 흘림 (prm.flow). 해서 획 데이터 위의 근사
  '흘린 행서': { flow: 0.55, sizeJit: 0.1, gap: 1.0 },
  '빠른 행초': { flow: 1.0, weight: 1.1, contrast: 0.15, sizeJit: 0.15, gap: 0.96, colGap: 1.34 },
};

// 글자 하나 → 붓 획 목록
function charStrokes(c, cx, cy, size, prm, r, ink) {
  const D = DATA[c]; if (!D) return [];
  const bb = D.bb, sc = size / 1000, ox = cx - (bb.x0 + bb.x1) / 2 * sc, oy = cy - (bb.y0 + bb.y1) / 2 * sc;
  const rot = (r() - 0.5) * 2 * prm.rotJit, skew = -prm.slant;
  const tf = ([x, y]) => { let X = x * sc + ox - cx, Y = y * sc + oy - cy; X += skew * Y; const cs = Math.cos(rot), sn = Math.sin(rot); return [cx + X * cs - Y * sn, cy + X * sn + Y * cs]; };
  const out = [];
  D.strokes.forEach((st, k) => {
    const seed = r() * 100, n = st.pts.length;
    let pts = st.pts.map(tf);
    if (prm.wobble > 0) {                        // 궤적 흐름: 획 길이에 비례한 낮은 주파수 휨
      const amp = prm.wobble * size * 0.018;
      pts = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], th = Math.atan2(b[1] - a[1], b[0] - a[0]), u = i / (n - 1);
        const off = (noise1(u * 2.2 + seed) - 0.5) * 2 * amp * Math.sin(Math.PI * u);
        return [p[0] - Math.sin(th) * off, p[1] + Math.cos(th) * off];
      });
    }
    const hw = st.hw.map((h, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], th = Math.atan2(b[1] - a[1], b[0] - a[0]), u = i / (n - 1);
      let w = h * sc * prm.weight;
      w *= 1 + prm.contrast * (Math.abs(Math.sin(th)) - 0.45) * 1.4;                 // 세로획 굵게, 가로획 가늘게
      w *= 1 + prm.endPress * (0.8 * gauss(u, 0.04, 0.09) + 0.5 * gauss(u, 0.96, 0.08));   // 기필·수필
      w *= 1 + prm.wJit * (noise1(u * 3 + seed) - 0.5) * 1.4;
      return Math.max(0.3, w);
    });
    // 遊絲: 다음 획 시작이 가까우면 가는 실로 이어짐
    const nx = D.strokes[k + 1];
    if (nx && prm.yousi > 0 && r() < prm.yousi) {
      const a = pts[pts.length - 1], b = tf(nx.pts[0]), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d < size * 0.45 && d > size * 0.04) {
        const m = 10, tail = [[a[0], a[1]]];   // 획 끝 점을 복사 (같은 점 객체를 함께 쓰면 부르는 쪽의 제자리 이동이 두 번 됨)
        for (let i = 1; i <= m; i++) { const t = i / m; tail.push([a[0] + (b[0] - a[0]) * t + Math.sin(t * Math.PI) * d * 0.18, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * d * 0.12]); }
        const tseed = r() * 100;   // 실을 빼도 난수 소비는 같게 (뒤 글자 모양이 바뀌지 않게)
        // 흘림 연사와 같은 거르기 규칙(사용자 2026-11-28): 거리·방향 되짚음·복잡한 글자의 작은 획·다른 획과 겹침·가로지름
        if (yousiOk(D, k, pts, tf, a, b, d, size, sc, prm, tail))
          out.push({ pts: tail, hw: tail.map((_, i) => Math.max(0.4, size * 0.008 * (1 - 0.6 * i / m) * prm.weight)), dark: prm.dark * 0.95, load: Math.max(prm.inkFloor, ink.load * 0.9), floor: prm.inkFloor * 0.9, drain: 0.2, dry: Math.min(prm.dryMax, ink.dry + 0.1), seed: tseed });
      }
    }
    out.push({ pts, hw, dark: prm.dark, load: ink.load, floor: prm.inkFloor, drain: prm.drain, dry: ink.dry, seed });
    ink.load = Math.max(prm.inkFloor, ink.load - prm.inkDecay);                   // 붓의 먹이 줄되 하한 아래로는 안 감
    ink.dry = Math.min(prm.dryMax, ink.dry + prm.dryGrow);
  });
  return out;
}
// 해서 遊絲 거르기: 글자 안의 다음 획으로만 잇고(글자 사이 실 없음), 흘림 연사의 규칙 1)~5)를 그대로 씀. 실제 실 곡선(tail)으로 겹침·뚫음을 잼
function yousiOk(D, k, pts, tf, a, b, d, size, sc, prm, tail) {
  const T = threadPrm(prm);
  if (d > size * T.dMax) return false;
  const S = D.strokes.map((st, j) => j === k ? { pts, hw: st.hw.map(h => h * sc * prm.weight) } : { pts: st.pts.map(tf), hw: st.hw.map(h => h * sc * prm.weight) });
  if (!threadOk(S[k], S[k + 1], a, b, d, size, S.length, T, null)) return false;
  return !(T.ovFrac < 1 || T.cross) || threadClear(tail, a, b, size, S, T);
}
// 세로줄 글씨: 오른쪽 줄부터. 줄마다 먹을 다시 찍음. 관지는 작게 마지막 줄 왼쪽 아래
// 두 가지 배치: 시는 시구마다 한 줄(verse), 긴 글은 글자를 이어 흘려 쓰고 줄 길이를 맞춤(flow, 빽빽하게)
function columnsFor(text, W, H, prm, kuan) {
  const lines = text.split('/').filter(Boolean), total = lines.join('').length;
  const mode = layoutOf(prm);   // 배치 방식 'auto'|'verse'|'flow' (prm.layout, 예전처럼 문자열 prm.flow 도 받음)
  const flow = mode === 'flow' || (mode !== 'verse' && (total > 40 || Math.max(...lines.map(l => l.length)) > 14));
  const kW = kuan ? 0.9 : 0.3;
  if (!flow) {
    const maxLen = Math.max(...lines.map(c => c.length), 1);
    const cs = Math.min(W / (lines.length * prm.colGap + kW), (H * 0.92) / (maxLen * prm.gap + 0.3)) * prm.size;
    return { cols: lines, cs, flow };
  }
  // 줄당 글자 수를 바꿔 가며 글자가 가장 크게 들어가는 배치를 고름
  const all = lines.join(''); let best = null;
  for (let per = 4; per <= 40; per++) {
    const nc = Math.ceil(all.length / per), cs = Math.min(W / (nc * prm.colGap + kW), (H * 0.92) / (per * prm.gap + 0.3));
    if (!best || cs > best.cs) best = { per, cs };
  }
  const cols = []; for (let i = 0; i < all.length; i += best.per) cols.push(all.slice(i, i + best.per));
  return { cols, cs: best.cs * prm.size, flow, per: best.per };
}
function layoutText(text, W, H, prm, seed, kuan = KUAN) {
  const fl = flowOf(prm);
  if (fl > 0) return layoutFlow(text, W, H, prm, seed, kuan, fl);   // 흘려 쓰기 (아래). flow 0 이면 아래 해서 그대로
  const r = mulberry32(seed), out = [];
  const { cols, cs, flow, per } = columnsFor(text, W, H, prm, kuan);
  let x = W - cs * 0.85, lastEnd = 0;
  const ink = { load: prm.inkStart, dry: prm.dryStart };
  for (const col of cols) {
    let y = H * 0.05;
    ink.load = prm.inkStart; ink.dry = prm.dryStart;                 // 줄마다 먹을 다시 찍음
    for (const ch of col) {
      const s = cs * (1 + (r() - 0.5) * 2 * prm.sizeJit * 0.5);
      out.push(...charStrokes(ch, x + (r() - 0.5) * cs * prm.posJit, y + s / 2, s, prm, r, ink));
      y += s * prm.gap;
    }
    lastEnd = y; x -= cs * prm.colGap;
  }
  // 배치 정보 (그림에 얹을 때 인장 자리를 잡는 데 씀): 글자 크기, 첫 줄 x, 위 끝, 마지막 줄 x·끝 y, 관지 x·끝 y
  out.anchor = { cs, firstX: W - cs * 0.85, top: H * 0.05, lastX: x + cs * prm.colGap, textEnd: lastEnd, kuanX: null, kuanEnd: null, ks: 0, cols: cols.length };
  if (kuan) {
    const ks = cs * prm.kuanRatio, need = kuan.length * ks * prm.gap;
    let kx = x + cs * 0.45, y = H * 0.05 + cs * prm.gap * Math.max(1, cols[cols.length - 1].length * 0.35);
    // 흘려 쓴 긴 글: 마지막 줄 아래에 자리가 있으면 이어서, 없으면 다음 줄에
    if (flow && lastEnd + cs * 0.6 + need < H * 0.97) { kx = x + cs * prm.colGap + cs * 0.12; y = lastEnd + cs * 0.6; }
    ink.load = prm.inkStart * 0.95; ink.dry = prm.dryStart + 0.05;
    for (const ch of kuan) { out.push(...charStrokes(ch, kx, y + ks / 2, ks, prm, r, ink)); y += ks * prm.gap; }
    Object.assign(out.anchor, { kuanX: kx, kuanEnd: y, ks });
  }
  return out;
}


// ───────────────────────── 흘려 쓰기 (prm.flow 0..1) ─────────────────────────
// 해서 획 데이터 위에서 행초 느낌을 근사함 (진짜 행초 엔진은 2차).
//  - 글자: 크기 리듬(획 많은 글자 크게, 먹 찍은 첫 글자 무겁게), 기울기·회전, 가로획 오른쪽 위로, 꺾임을 둥글게
//  - 줄: 줄마다 비스듬히 기욺 + 좌우 흔들림, 줄 시작 높이·줄 간격·줄 길이 들쭉날쭉
//  - 연사(連絲): 글자 안 획과 획을 붓을 떼지 않고 한 획으로 잇고, 위아래 글자 사이를 가는 실로 이음
//  - 먹: 빨라지는 붓(획 끝이 가늘어지며 마름), 먹이 줄며 갈필, 줄 시작과 먹이 다한 곳에서 다시 찍음
//  - 큰 글씨: 붓결(갈필 줄무늬)·가장자리 결을 글자 크기에 맞춰 늘림(arcK)
// 새 난수는 따로 줄기 'calli:flow' 에서 뽑음. flow 0 이면 이 코드를 타지 않음
function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function flowOf(prm) { return typeof prm.flow === 'number' && prm.flow > 0 ? Math.min(1, prm.flow) : 0; }
function layoutOf(prm) { return prm.layout || (typeof prm.flow === 'string' ? prm.flow : 'auto'); }
// 흘림 양에 따라 함께 움직이는 매개변수 (사용자가 정한 값 위에 더함)
function flowPrm(prm, f) {
  return Object.assign({}, prm, {
    slant: prm.slant + 0.05 * f, rotJit: prm.rotJit + 0.045 * f, wobble: prm.wobble + 0.5 * f,
    weight: prm.weight, wJit: prm.wJit + 0.25 * f, endPress: prm.endPress + 0.3 * f,
    inkDecay: prm.inkDecay * (1 + 0.3 * f), inkFloor: prm.inkFloor - 0.1 * f, drain: prm.drain + 0.22 * f,
    dryStart: prm.dryStart * (1 - 0.6 * f), dryGrow: prm.dryGrow + 0.01 * f, dryMax: prm.dryMax + 0.12 * f,
  });
}
function tangent(pts, end) {
  const n = pts.length, a = end ? pts[Math.max(0, n - 3)] : pts[0], b = end ? pts[n - 1] : pts[Math.min(n - 1, 2)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}
// 두 점을 잇는 실획(곡선)의 안쪽 점들. 끝 방향을 따라 나가서 다음 시작 방향으로 들어감
function linkCurve(a, ta, b, tb, m, bend) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d;
  // 획 끝 방향과 곧장 가는 방향을 섞음 (끝 방향만 따르면 고리가 생김)
  const mix = (t, k) => { const x = t[0] * k + ux * (1 - k), y = t[1] * k + uy * (1 - k), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  ta = mix(ta, 0.45); tb = mix(tb, 0.35);
  const c1 = [a[0] + ta[0] * d * bend, a[1] + ta[1] * d * bend], c2 = [b[0] - tb[0] * d * bend * 0.8, b[1] - tb[1] * d * bend * 0.8], out = [];
  for (let i = 1; i < m; i++) { const t = i / m, u = 1 - t;
    out.push([u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]); }
  return out;
}
// ── 획 잇는 실(연사) 거르기 (사용자 2026-11-28 「글자의 흘림(획 잇는 실)과 관련하여」) ──
//  0) 서로 다른 글자 사이에는 실을 긋지 않음 (link)
//  1) 잇는 거리: 글자 크기의 dMin ~ dMax 배 사이만
//  2) 방향: 실이 앞 획을 되짚어 가거나(앞 획 끝 방향의 반대와 angTol° 안), 다음 획이 실을 되짚어 나가면(다음 획 시작 방향이 실의 반대와 angTol° 안) 실을 뺌 — 획에 겹쳐 지저분해 보임
//  3) 작은 획: 획 길이가 글자 크기의 smallLen 배보다 짧은 획(점 등)에서 나가거나 들어가는 실은, 획 수가 complexN 보다 많은 복잡한 글자에서 뺌 (蘭 의 점들). 덜 복잡한 글자(無 의 네 점)는 둠
//  4) 겹침: 실이 어느 획(앞뒤 획 포함)과든 가까이(그 획 굵기 + ovD×글자 크기 안), 거의 같은 각(ovAng° 안)으로 나란히 가는 부분이 실 길이의 ovFrac 넘으면 뺌
//  5) 뚫음: 실이 다른 획을 가로질러 지나가면 뺌 (cross). 앞뒤 획과 닿는 실 양 끝 근처는 셈에서 뺌
const THREAD_DEFAULT = { link: false, dMin: 0.05, dMax: 0.38, angTol: 35, smallLen: 0.14, complexN: 14, ovD: 0.03, ovAng: 25, ovFrac: 0.3, cross: true, debug: false };
const THREAD_DBG = [];
function threadPrm(prm) { return Object.assign({}, THREAD_DEFAULT, prm.thread || {}); }
function pathLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
function segX(p1, p2, q1, q2) {
  const d1x = p2[0] - p1[0], d1y = p2[1] - p1[1], d2x = q2[0] - q1[0], d2y = q2[1] - q1[1], den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((q1[0] - p1[0]) * d2y - (q1[1] - p1[1]) * d2x) / den, u = ((q1[0] - p1[0]) * d1y - (q1[1] - p1[1]) * d1x) / den;
  return t > 0 && t < 1 && u > 0 && u < 1;
}
// 실 곡선이 다른 획과 겹치거나(4) 가로지르면(5) false
function threadClear(curve, a, b, size, S, T) {
  const endR = size * 0.06, n = curve.length, cosA = Math.cos(T.ovAng * Math.PI / 180);
  let par = 0, cnt = 0;
  for (let i = 0; i < n - 1; i++) {
    const q1 = curve[i], q2 = curve[i + 1], mx = (q1[0] + q2[0]) / 2, my = (q1[1] + q2[1]) / 2;
    if (Math.hypot(mx - a[0], my - a[1]) < endR || Math.hypot(mx - b[0], my - b[1]) < endR) continue;
    cnt++;
    const sl = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]) || 1, vx = (q2[0] - q1[0]) / sl, vy = (q2[1] - q1[1]) / sl;
    let near = false;
    for (const st of S) {
      const P = st.pts;
      for (let j = 0; j < P.length - 1; j++) {
        if (T.cross && segX(q1, q2, P[j], P[j + 1])) return false;          // 5) 뚫음
        if (near) continue;
        const ex = P[j + 1][0] - P[j][0], ey = P[j + 1][1] - P[j][1], el = Math.hypot(ex, ey) || 1;
        const w = ((mx - P[j][0]) * ex + (my - P[j][1]) * ey) / (el * el), tt = Math.max(0, Math.min(1, w));
        const dd = Math.hypot(mx - (P[j][0] + ex * tt), my - (P[j][1] + ey * tt));
        if (dd < (st.hw[j] || 0) + size * T.ovD && Math.abs(vx * ex / el + vy * ey / el) > cosA) near = true;
      }
    }
    if (near) par++;
  }
  return !(cnt && par / cnt > T.ovFrac);                                  // 4) 겹침
}
function threadOk(p, s, a, b, d, size, nS, T, S) {
  if (d < size * T.dMin) return false;
  const ux = (b[0] - a[0]) / (d || 1), uy = (b[1] - a[1]) / (d || 1), cosT = Math.cos(T.angTol * Math.PI / 180);
  const ta = tangent(p.pts, true), tb = tangent(s.pts, false);
  if (-(ux * ta[0] + uy * ta[1]) > cosT) return false;               // 실이 앞 획을 되짚음
  if (-(ux * tb[0] + uy * tb[1]) > cosT) return false;               // 다음 획이 실을 되짚음
  if (nS > T.complexN && (pathLen(p.pts) < size * T.smallLen || pathLen(s.pts) < size * T.smallLen)) return false;
  if (S && (T.ovFrac < 1 || T.cross)) {
    const curve = [a, ...linkCurve(a, ta, b, tb, 10, 0.35), b];
    if (!threadClear(curve, a, b, size, S, T)) return false;
  }
  return true;
}
// 글자 하나를 흘려 씀 → { out: 획 목록, first, last } (first/last: 글자 첫 점·끝 점과 방향·굵기, 글자 사이 실획에 씀)
function charStrokesFlow(c, cx, cy, size, prm, r, rf, ink, f, arcK, bristle) {
  const D = DATA[c]; if (!D) return { out: [], first: null, last: null };
  const bb = D.bb, sc = size / 1000, ox = cx - (bb.x0 + bb.x1) / 2 * sc, oy = cy - (bb.y0 + bb.y1) / 2 * sc;
  const rot = (rf() - 0.5) * 2 * prm.rotJit, skew = -prm.slant, rise = 0.09 * f * (0.5 + rf());   // rise: 가로획이 오른쪽 위로
  const squash = 1 - 0.1 * f * rf();                                                                 // 흘림 글자는 세로로 조금 눌림
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const tf = ([x, y]) => { let X = x * sc + ox - cx, Y = (y * sc + oy - cy) * squash; X += skew * Y; Y -= rise * X; return [cx + X * cs - Y * sn, cy + X * sn + Y * cs]; };
  const thin = Math.max(0.45, size * 0.009 * prm.weight);
  // 1) 획마다 궤적·굵기
  const S = D.strokes.map(st => {
    const seed = r() * 100, n = st.pts.length;
    let pts = st.pts.map(tf);
    for (let it = 0, nIt = Math.round(f * 3); it < nIt; it++)       // 꺾임을 둥글게 (빠른 붓은 모서리를 돌아 나감)
      pts = pts.map((p, i) => i === 0 || i === n - 1 ? p : [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4]);
    if (prm.wobble > 0) {
      const amp = prm.wobble * size * 0.018;
      pts = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], th = Math.atan2(b[1] - a[1], b[0] - a[0]), u = i / (n - 1);
        const off = (noise1(u * 2.2 + seed) - 0.5) * 2 * amp * Math.sin(Math.PI * u);
        return [p[0] - Math.sin(th) * off, p[1] + Math.cos(th) * off];
      });
    }
    const speed = f * (0.6 + 0.8 * rf());                              // 이 획을 얼마나 빨리 그었나
    const hw = st.hw.map((h, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], th = Math.atan2(b[1] - a[1], b[0] - a[0]), u = i / (n - 1);
      let w = h * sc * prm.weight;
      w *= 1 + prm.contrast * (Math.abs(Math.sin(th)) - 0.45) * 1.4;
      w *= 1 + prm.endPress * (0.8 * gauss(u, 0.04, 0.09) + 0.5 * gauss(u, 0.96, 0.08) * (1 - speed * 0.7));
      w *= 1 + prm.wJit * (noise1(u * 3 + seed) - 0.5) * 1.4;
      w *= 1 - 0.5 * speed * smooth(0.5, 1, u);                        // 빠른 획은 끝이 가늘게 빠짐
      return Math.max(0.3, w);
    });
    return { pts, hw, seed, speed };
  });
  // 2) 붓을 떼지 않고 잇는 획 묶음(사슬)
  const chains = []; let cur = null;
  const maxChain = 2 + Math.round(4 * f);
  const T = threadPrm(prm), nS = S.length;
  S.forEach((s, k) => {
    if (cur && cur.length < maxChain) {
      const p = S[k - 1], a = p.pts[p.pts.length - 1], b = s.pts[0], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d < size * T.dMax && rf() < 0.15 + 0.6 * f && threadOk(p, s, a, b, d, size, nS, T, S)) {
        if (T.debug) THREAD_DBG.push([a, b]);
        cur.push(k); return;
      }
    }
    cur = [k]; chains.push(cur);
  });
  // 3) 사슬마다 한 획으로: 점마다 먹 양·마름
  const out = [];
  for (const ch of chains) {
    const pts = [], hw = [], ld = [], dr = [];
    ch.forEach((k, j) => {
      const s = S[k], n = s.pts.length;
      if (j) {                                                          // 앞 획 끝 → 이 획 시작: 실획
        const p = S[ch[j - 1]], a = p.pts[p.pts.length - 1], b = s.pts[0];
        const mid = linkCurve(a, tangent(p.pts, true), b, tangent(s.pts, false), 10, 0.35);
        const ha = p.hw[p.hw.length - 1], hb = s.hw[0];
        mid.forEach((q, i) => { const t = (i + 1) / 10, w = Math.min(Math.max(ha, hb), thin * (1.6 - 1.2 * Math.sin(Math.PI * t)));
          pts.push(q); hw.push(Math.max(0.4, w)); ld.push(Math.max(prm.inkFloor, ink.load * 0.85)); dr.push(Math.min(prm.dryMax + 0.1, ink.dry + 0.25)); });
      }
      const dryK = 0.45 * s.speed;                                   // 빠른 획일수록 끝이 마름 (획 뒤쪽에서)
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        pts.push(s.pts[i]); hw.push(s.hw[i]);
        ld.push(Math.max(prm.inkFloor, ink.load * (1 - prm.drain * u)));
        dr.push(Math.min(prm.dryMax + 0.3, ink.dry + dryK * u * u));
      }
      ink.load = Math.max(prm.inkFloor, ink.load - prm.inkDecay);
      ink.dry = Math.min(prm.dryMax, ink.dry + prm.dryGrow);
    });
    out.push({ pts, hw, ld, dr, dark: prm.dark, load: ld[0], floor: prm.inkFloor, drain: 0, dry: dr[0], seed: S[ch[0]].seed, arcK, bristle });
  }
  const F = S[0], L = S[S.length - 1];
  return { out,
    first: F ? { p: F.pts[0], t: tangent(F.pts, false), w: F.hw[0] } : null,
    last: L ? { p: L.pts[L.pts.length - 1], t: tangent(L.pts, true), w: L.hw[L.hw.length - 1] } : null };
}
// 흘려 쓰기 배치. 글 상자·줄 수·기준 글자 크기는 해서(columnsFor)와 같게 두고 그 안에서 흔듦
function layoutFlow(text, W, H, prm0, seed, kuan, f) {
  const r = mulberry32(seed), rf = mulberry32(strHash('calli:flow:' + seed)), out = [];
  const prm = flowPrm(prm0, f);
  const { cols, cs, flow } = columnsFor(text, W, H, prm0, kuan);
  const arcK = Math.min(1, Math.pow(70 / cs, 0.35));                 // 큰 글씨: 붓결 길이를 글자 크기에 맞춤 (70px 이하는 그대로)
  const bristle = Math.max(0, Math.min(0.6, (cs / 70 - 1) * 0.3));   // 큰 글씨: 붓털 줄무늬를 촘촘하게 (굵은 획에서 철사처럼 보이지 않게)
  const ink = { load: prm.inkStart, dry: prm.dryStart };
  const dip = k => { ink.load = prm.inkStart + 0.12 * f * k; ink.dry = prm.dryStart; };
  const sz = ch => { const D = DATA[ch], ns = D ? D.strokes.length : 8; return 1 + 0.2 * f * Math.max(-1, Math.min(1, (ns - 9) / 8)); };
  const xs0 = W - cs * 0.85, top = H * 0.05;
  // 글자 사이 실획: 윗글자 끝 → 아랫글자 첫 획
  const link = (a, b, s) => {
    const d = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
    if (!(d < s * 0.6 && b.p[1] > a.p[1] - s * 0.1)) return;   // 실획은 짧게: 글자 크기의 0.6배 이하, 같은 줄 안에서만
    const q = [a.p, ...linkCurve(a.p, a.t, b.p, b.t, 12, 0.3), b.p], n = q.length, w0 = Math.max(0.45, s * 0.007 * prm.weight);
    out.push({ pts: q, hw: q.map((_, i) => Math.max(0.4, Math.min(Math.max(a.w, b.w), w0 * (1.5 - 1.1 * Math.sin(Math.PI * i / (n - 1)))))),
      ld: q.map(() => Math.max(prm.inkFloor, ink.load * 0.8)), dr: q.map(() => Math.min(prm.dryMax + 0.1, ink.dry + 0.3)),
      dark: prm.dark, load: ink.load, floor: prm.inkFloor, drain: 0, dry: ink.dry, seed: rf() * 100, arcK, bristle });
  };
  // 한 줄을 씀: 크기 리듬 → 줄 길이에 맞춰 줄임 → 기울어진 줄 축 + 좌우 흔들림. 끝 y 를 돌려줌
  const writeCol = (col, x, y0, base, maxY) => {
    const chars = [...col];
    const s = chars.map(ch => base * (1 + (rf() - 0.5) * 2 * (prm.sizeJit * 0.5 + 0.22 * f)) * sz(ch));
    s[0] *= 1 + 0.12 * f;                                               // 먹을 찍은 첫 글자는 무겁게
    const g = chars.map(() => prm.gap * (1 - 0.1 * f) * (1 + (rf() - 0.5) * 0.35 * f));
    let len = 0; chars.forEach((_, i) => { len += s[i] * g[i]; });
    const k = Math.max(0.35, Math.min(1, (maxY - y0) / (len || 1)));   // 자리가 모자라도 글자가 뒤집히지 않게
    const lean = (rf() - 0.5) * 0.07 * f, sway = base * 0.12 * f, ph = rf() * 50;
    let y = y0, prev = null;
    dip(1);                                                             // 줄 시작에서 먹을 다시 찍음
    chars.forEach((ch, i) => {
      if (i && ink.load <= prm.inkFloor + 0.02 && rf() < 0.5) dip(0.6);   // 먹이 다하면 가끔 다시 찍음
      const si = s[i] * k, yc = y + si / 2;
      const xc = x + lean * (yc - y0) + sway * (noise1((yc - y0) / base * 0.6 + ph) - 0.5) * 2 + (r() - 0.5) * base * prm.posJit;
      const res = charStrokesFlow(ch, xc, yc, si, prm, r, rf, ink, f, arcK, bristle);
      if (prev && res.first && rf() < 0.08 + 0.32 * f && threadPrm(prm).link) link(prev, res.first, si);   // 글자 사이 실: 기본은 긋지 않음 (사용자 2026-11-28)
      out.push(...res.out); prev = res.last || prev;
      y += si * g[i] * k;
    });
    return y;
  };
  let x = xs0, lastEnd = 0;
  cols.forEach((col, ci) => {
    const y0 = top + (ci ? rf() * cs * 0.6 * f : 0);
    lastEnd = writeCol(col, Math.max(x, cs * 0.6), y0, cs, H * 0.97);   // 줄 간격을 흔들어도 상자 밖으로 나가지 않게
    x -= cs * prm.colGap * (ci < cols.length - 1 ? 1 + (rf() - 0.5) * 0.3 * f : 1);
  });
  out.anchor = { cs, firstX: xs0, top, lastX: x + cs * prm.colGap, textEnd: lastEnd, kuanX: null, kuanEnd: null, ks: 0, cols: cols.length };
  if (kuan) {
    const ks = cs * prm.kuanRatio, need = kuan.length * ks * prm.gap;
    let kx = x + cs * 0.45, y = top + cs * prm.gap * Math.max(1, cols[cols.length - 1].length * 0.35);
    if (flow && lastEnd + cs * 0.6 + need < H * 0.97) { kx = x + cs * prm.colGap + cs * 0.12; y = lastEnd + cs * 0.6; }
    kx = Math.max(kx, ks * 0.7);
    const end = writeCol(kuan, kx, y, ks, H * 0.97);
    Object.assign(out.anchor, { kuanX: kx, kuanEnd: end, ks });
  }
  // 점 배열을 획마다 새로 만듦: 사슬·글자 사이 실획이 이웃 획과 같은 점 객체를 함께 쓰고 있어서,
  // 부르는 쪽이 점을 제자리에서 옮기면(inscribe 의 줄 배치 pt[0] += dx) 공유된 점이 두 번 옮겨져 긴 직선이 생겼음
  for (const st of out) st.pts = st.pts.map(q => [q[0], q[1]]);
  return out;
}

// 보정 창용: 글자 하나를 흘려 써서 획 목록을 돌려줌
function flowChar(c, W, H, prm0, seed) {
  const f = flowOf(prm0) || 0.0001, prm = flowPrm(prm0, f), r = mulberry32(seed), rf = mulberry32(strHash('calli:flow:' + seed));
  const ink = { load: prm.inkStart, dry: prm.dryStart }, size = Math.min(W, H) * 0.82;
  return charStrokesFlow(c, W / 2, H / 2, size, prm, r, rf, ink, f, 1, 0).out;
}

window.Calli = {
  mulberry32, hash1, noise1, n2, smooth, gauss, paper, PAPER,
  TEXTS, KUAN, makeKuan, dateParts, STEMS, BRANCHES,
  loadTextLib, get textLib() { return TEXT_LIB; },
  loadChars, DATA, MISSING, VARIANTS,
  renderStrokes, CALLI_DEFAULT, CALLI_PRESETS, charStrokes, columnsFor, layoutText, flowOf, layoutOf, flowPrm,
  flowChar, THREAD_DEFAULT, THREAD_DBG,
};
})();
