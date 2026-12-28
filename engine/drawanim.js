// 그리기 애니메이션 (window.DrawAnim): 지금 장면(scene)을 빈 종이에서 한 획씩 실시간으로 그려 나감.
// 필묵 렌더링(획 모양·먹 질감)은 그대로 쓰고, '어떤 순서로, 얼마나 빨리 드러내느냐'만 다룸.
//
// 순서(기본): 바위(윤곽 → 준 → 바림 → 태점) → 땅·풀 → 난 잎(한 획씩) → 꽃대·꽃 → 점심 → 화제(글씨 한 획씩) → 관지 → 인장
//   묶음 차례·잎 차례·포기별 꽃은 설정(order)으로 바꿈.
// 그리는 법:
//   · 끝난 획은 쌓아 두는 버퍼(acc)에 한 번만 그림. 프레임마다 acc 를 옮겨 놓고 지금 그어지는 획 하나만 더 그림
//     (붓 층이면 덮개 버퍼에 먹 농도로 쌓고 brushComposite 로 바탕과 합성, 아니면 투명 버퍼에 먹을 쌓아 바탕 위에 얹음)
//   · 그어지는 획은 orchid.js 의 STROKE_CUT(중심선 길이 px)까지만 그림 → 획의 결·먹은 완성본과 같고, 끝은 붓 폭만 한 둥근 머리
//   · 바위 면(면 획 + 바림)은 따로 그려 두고 서서히 짙어지게
//   · 화제·관지는 글씨 층(#ins) 위에 따로 얹은 캔버스에 획 단위로, 인장은 찍히듯 나타남. 끝나면 원래 #ins 를 다시 보임
//   · 그리는 동안 바람은 멈춤(orchid.js frame 이 DrawAnim.busy() 면 tick 만 부름). 끝나면 다음 프레임부터 평소 render()·바람
// 의존(실행 시점): engine/orchid.js 의 전역 scene, cv, gl, P, dirty, STROKE_CUT, drawLeaves, drawXf, PicEdit, drawPaper, setViewport,
//   brushTargets, BR, covBegin, covEnd, brushComposite, quad, compile, VS_QUAD, leafPath, placeChild, SEG / Rock / Brush / Inscribe / Calli
//
//   DrawAnim.start(cfg?)   지금 장면을 처음부터 그림 (cfg 는 기본값 위에 덮을 것)
//   DrawAnim.pause() · play() · toggle() · skip()(바로 완성) · seek(초) · seekFrac(0~1) · setRate(배속)
//   DrawAnim.busy()        그리는 중(멈춤 포함)이면 참
//   DrawAnim.state()       { t, total, frac, playing, busy, phase, item, n }
//   DrawAnim.stats()       최근 프레임 시간 { n, cpuAvg, cpuMax, gapAvg, gapP95, slow }
//   DrawAnim.onEnd = fn(reason)   'done' | 'skip' | 'abort'
//   DrawAnim.blank() → 빈 종이로 되돌리고 멈춤
//   DrawAnim.on(fn) → 끄는 함수. fn('start') · fn('done'|'skip'|'abort') (여러 곳에서 들을 때)
//   DrawAnim.DEFAULTS · DrawAnim.config(cfg) → 설정 합치기
(function () {
'use strict';

// ───────────────────────── 설정 ─────────────────────────
// 기본값: 사용자가 보정 페이지에서 맞춘 값 (2026-12-11 확정).
//  · 길이: 그림(바위~점심) 28초, 글씨(화제~인장) 12초를 목표로 하되 누르기는 약하게(compress 0.55 → 많은 그림은 목표보다 꽤 길어도 둠)
//  · 많은 획: 같은 종류가 18개를 넘으면 한 획 시간을 (18/n)^0.8 로 줄임
//  · 붓 곡선: 시작을 크게 눌러 천천히(accel 0.86), 끝은 그대로 빠짐(decel 0.05)
//  · 바위 윤곽·준은 천천히(200·330px/초), 화제 글씨도 천천히(110px/초) 글자 사이 0.48초, 줄바꿈 2.11초 쉼. 관지는 빠르게 몰아 씀
const DEFAULTS = {
  speed: 1,                 // 전체 속도 (2면 두 배 빠름)
  targetSec: 28,            // 그림(바위·땅·난·꽃·점심) 목표 길이 (초)
  textTargetSec: 12,        // 글씨(화제·관지·인장) 목표 길이 (초)
  compress: 0.55,           // 길이 누르기 0~1 (0: 누르지 않음, 1: 목표에 꼭 맞춤)
  crowdN: 18, crowdK: 0.8,  // 같은 종류 획이 crowdN 개를 넘으면 한 획 시간을 (crowdN/n)^crowdK 배로
  accel: 0.86, decel: 0.05, // 붓 가속·감속 (cubic-bezier(accel, 0, 1 - decel, 1))
  lead: 0.5,                // 빈 종이로 두는 시간
  bundleGap: 0.15,          // 묶음 사이 쉼
  order: {
    sequence: ['rock', 'ground', 'leaves', 'flowers', 'dots', 'text', 'kuan', 'seal'],   // 묶음 차례 (빠진 이름은 그리지 않음 → 끝날 때 한꺼번에 나타남)
    leaf: 'grammar',        // 잎 차례: grammar(포기마다 문법 순서: 첫 잎·봉안·파상안…) | backFirst(뒤·옅은 포기부터) | frontFirst(앞 포기부터) | scene(장면 목록 순서)
    flowersWithClump: false,// 참이면 포기마다 잎 다음에 그 포기의 꽃·점심
    rockByRock: true,       // 참이면 바위마다 윤곽→준→바림→태점, 거짓이면 모든 바위 윤곽 → 모든 준 → …
  },
  kinds: {                  // 획 종류별: pxs 붓 빠르기(px/초), min 한 획 최소 시간(초), gap 획 뒤 쉼(초) / sec 고정 시간
    rockOutline: { pxs: 200, min: 0.35, gap: 0.14 },
    rockTexture: { pxs: 330, min: 0.12, gap: 0.04 },
    rockFace:    { sec: 1.65, gap: 0.07 },
    rockDot:     { pxs: 300, min: 0.07, gap: 0.04 },
    ground:      { pxs: 770, min: 0.12, gap: 0.07 },
    leafLong:    { pxs: 550, min: 0.45, gap: 0.16 },
    leafShort:   { pxs: 600, min: 0.22, gap: 0.08 },
    stalk:       { pxs: 550, min: 0.25, gap: 0.09 },
    petal:       { pxs: 370, min: 0.09, gap: 0.02 },
    dot:         { pxs: 200, min: 0.06, gap: 0.03 },
    text:        { pxs: 110, min: 0.08, gap: 0.03, charGap: 0.48, lineGap: 2.11 },
    kuan:        { pxs: 500, min: 0.05, gap: 0.01, charGap: 0.06, lineGap: 0.25 },
    seal:        { sec: 0.5, gap: 0.1 },
  },
};
const clone = o => JSON.parse(JSON.stringify(o));
function merge(a, b) {                       // b 를 a 위에 (객체는 깊이, 배열·값은 바꿔 끼움)
  const out = clone(a);
  if (!b) return out;
  for (const k of Object.keys(b)) {
    const v = b[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = merge(out[k], v);
    else if (v !== undefined) out[k] = clone(v);
  }
  return out;
}
let CFG = clone(DEFAULTS);

// 붓 곡선: cubic-bezier(x1, 0, x2, 1) 의 y(x)
function bezier(x1, x2) {
  if (x1 <= 0 && x2 >= 1) return t => t;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const X = s => ((ax * s + bx) * s + cx) * s, dX = s => (3 * ax * s + 2 * bx) * s + cx;
  const Y = s => s * s * (3 - 2 * s);       // y 조절점 0, 1
  return t => {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 6; i++) { const d = dX(s); if (Math.abs(d) < 1e-5) break; s -= (X(s) - t) / d; s = Math.min(1, Math.max(0, s)); }
    return Y(s);
  };
}

// ───────────────────────── 시간표 ─────────────────────────
const FLOWER = { stalk: 1, bract: 1, pedicel: 1, petal: 1, dot: 1 };
const polyLen = pts => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
const PIC = { rock: 1, ground: 1, leaves: 1, flowers: 1, dots: 1 };

// 장면 → 묶음별 항목 { kind: 'stroke'|'face'|'tstroke'|'seal', cat, lf|rk|st, len }
function bundlesOf(sc, cfg, parts) {
  const own = sc.own || new Map(), O = cfg.order;
  const B = { rock: [], ground: [], leaves: [], flowers: [], dots: [], text: [], kuan: [], seal: [] };
  // 바위: 윤곽과 준은 표지가 없어, 같은 바위의 획 가운데 굵은 쪽(가장 굵은 획의 0.62배 이상)을 윤곽으로 봄
  const rockIdx = s => { const o = own.get(s); return o && o.r != null ? o.r : -1; };
  const groups = new Map();                  // 바위 번호 → { outline, texture, face, dot }
  const G = j => { let g = groups.get(j); if (!g) groups.set(j, g = { outline: [], texture: [], face: [], dot: [] }); return g; };
  const maxW = new Map();
  for (const s of sc.rockStr) if (s.role !== 'dot') { const j = rockIdx(s); maxW.set(j, Math.max(maxW.get(j) || 0, s.maxW || 0)); }
  for (const s of sc.rockStr) {
    const j = rockIdx(s), g = G(j);
    if (s.role === 'dot') g.dot.push({ kind: 'stroke', cat: 'rockDot', lf: s, len: s.L || 10 });
    else if ((s.maxW || 0) >= 0.62 * (maxW.get(j) || 0)) g.outline.push({ kind: 'stroke', cat: 'rockOutline', lf: s, len: s.L || 50 });
    else g.texture.push({ kind: 'stroke', cat: 'rockTexture', lf: s, len: s.L || 30 });
  }
  for (const rk of sc.rocks) if (rk.pts && rk.pts.length > 2) { const j = sc.rockTop && sc.rockTop.has(rk) ? sc.rockTop.get(rk) : -1; G(j).face.push({ kind: 'face', cat: 'rockFace', rk }); }
  const js = [...groups.keys()].sort((a, b) => (a < 0) - (b < 0) || a - b);
  const PH = ['outline', 'texture', 'face', 'dot'];
  if (O.rockByRock) for (const j of js) for (const ph of PH) B.rock.push(...groups.get(j)[ph]);
  else for (const ph of PH) for (const j of js) B.rock.push(...groups.get(j)[ph]);
  // 땅·풀 (밑동 뿌리·풀포기·땅 띠)
  for (const s of sc.extra) B.ground.push({ kind: 'stroke', cat: 'ground', lf: s, len: s.L || 30 });
  // 잎
  const leaves = sc.leaves.filter(lf => !FLOWER[lf.role]);
  const Lmax = Math.max(1, ...leaves.map(lf => lf.L || 0));
  const leafItem = lf => ({ kind: 'stroke', cat: lf.role === 'short' || lf.role === 'sheath' || (lf.L || 0) < 0.35 * Lmax ? 'leafShort' : 'leafLong', lf, len: lf.L || 50 });
  const clumpOf = lf => { const o = own.get(lf); return o && o.c != null ? o.c : 0; };
  // 꽃: 꽃대마다 (꽃대 + 뒤따르는 포엽·꽃자루·꽃잎) 한 무리. 점심은 따로
  const fGroups = [];
  for (const lf of sc.leaves) {
    if (!FLOWER[lf.role] || lf.role === 'dot') continue;
    if (lf.role === 'stalk' || !fGroups.length) fGroups.push([]);
    fGroups[fGroups.length - 1].push(lf);
  }
  const flItem = lf => ({ kind: 'stroke', cat: lf.role === 'stalk' ? 'stalk' : 'petal', lf, len: lf.L || 10 });
  const dots = sc.leaves.filter(lf => lf.role === 'dot');
  const dotItem = lf => ({ kind: 'stroke', cat: 'dot', lf, len: lf.L || 5 });
  const cl = sc.clumps || [];
  let cIdx = [...new Set(leaves.map(clumpOf).concat(fGroups.map(g => clumpOf(g[0]))))].sort((a, b) => a - b);
  const depth = c => { const k = cl[c] || {}; return (k.tone != null ? k.tone : 1) + (leaves.some(lf => clumpOf(lf) === c && lf.behind) ? -1 : 0); };   // 옅을수록·뒤일수록 작음
  if (O.leaf === 'backFirst') cIdx = cIdx.slice().sort((a, b) => depth(a) - depth(b) || a - b);
  if (O.leaf === 'frontFirst') cIdx = cIdx.slice().sort((a, b) => depth(b) - depth(a) || a - b);
  const byOrder = (a, b) => (a.order ?? 1e3) - (b.order ?? 1e3);
  if (O.leaf === 'scene') B.leaves = leaves.map(leafItem);           // 장면 목록 순서 (포기별 꽃이면 잎을 다 친 뒤 포기 차례로)
  for (const c of cIdx) {
    if (O.leaf !== 'scene') B.leaves.push(...leaves.filter(lf => clumpOf(lf) === c).sort(byOrder).map(leafItem));
    const fl = fGroups.filter(g => clumpOf(g[0]) === c);
    if (O.flowersWithClump) {
      for (const g of fl) B.leaves.push(...g.map(flItem));
      B.leaves.push(...dots.filter(d => clumpOf(d) === c).map(dotItem));
    } else for (const g of fl) B.flowers.push(...g.map(flItem));
  }
  if (!O.flowersWithClump) B.dots = dots.map(dotItem);
  else { const seen = new Set(B.leaves.map(it => it.lf)); B.dots = dots.filter(d => !seen.has(d)).map(dotItem); }
  // 글씨: 이미 쓰는 차례. 글자가 바뀌는 곳(붓이 멀리 건너뜀)에서 조금 더 쉼
  for (const n of ['text', 'kuan']) {
    const p = parts && parts[n]; if (!p) continue;
    let prev = null;
    for (const st of p.strokes) {
      if (!st.pts || st.pts.length < 2) continue;
      const p0 = st.pts[0], jump = prev ? Math.hypot(p0[0] - prev[0], p0[1] - prev[1]) : 0;
      B[n].push({ kind: 'tstroke', cat: n, layer: n, st, len: polyLen(st.pts), newChar: !prev || jump > p.cs * 0.55 });
      prev = st.pts[st.pts.length - 1];
    }
    // 줄바꿈: 글자 중심이 쓰는 방향을 거슬러 크게 되돌아간 곳 (세로쓰기는 위로, 가로쓰기는 왼쪽으로)
    const chars = [];
    for (const it of B[n]) {
      if (it.newChar || !chars.length) chars.push({ head: it, box: [1e9, 1e9, -1e9, -1e9] });
      const b = chars[chars.length - 1].box;
      for (const q of it.st.pts) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); }
    }
    for (let i = 1; i < chars.length; i++) {
      const a = chars[i - 1].box, b = chars[i].box;
      const dx = (b[0] + b[2] - a[0] - a[2]) / 2, dy = (b[1] + b[3] - a[1] - a[3]) / 2;
      chars[i].head.newLine = dy < -0.8 * p.cs || dx < -0.8 * p.cs;
    }
  }
  if (parts && parts.seal) B.seal.push({ kind: 'seal', cat: 'seal', seal: parts.seal });
  return B;
}

// 묶음 → 시간표 (항목마다 t0, t1). 반환 { items, total }
function timeline(B, cfg) {
  const K = cfg.kinds, count = {};
  for (const n in B) for (const it of B[n]) count[it.cat] = (count[it.cat] || 0) + 1;
  const crowd = cat => { const n = count[cat] || 0; return n > cfg.crowdN ? Math.pow(cfg.crowdN / n, cfg.crowdK) : 1; };
  const seq = (cfg.order.sequence || []).filter(n => B[n] && B[n].length);
  const raw = { pic: 0, txt: 0 };
  for (const n of seq) for (const it of B[n]) {
    const k = K[it.cat] || {}, f = crowd(it.cat);
    const d = k.sec != null ? k.sec : Math.max(k.min || 0.05, (it.len || 0) / Math.max(1, k.pxs || 500));
    it.d = d * f;
    it.g = (k.gap || 0) * f;
    raw[PIC[n] ? 'pic' : 'txt'] += it.d + it.g;
  }
  // 글자·줄이 바뀌기 '전' 쉼: 앞 획 뒤에 붙임 (줄바꿈이면 글자 쉼 대신 줄 쉼)
  for (const n of seq) B[n].forEach((it, i) => {
    if (!i || !it.newChar) return;
    const k = K[it.cat] || {}, f = crowd(it.cat);
    const extra = (it.newLine && k.lineGap != null ? k.lineGap : (k.charGap || 0)) * f;
    B[n][i - 1].g += extra; raw[PIC[n] ? 'pic' : 'txt'] += extra;
  });
  const nb = { pic: seq.filter(n => PIC[n]).length, txt: seq.filter(n => !PIC[n]).length };
  const sq = (r, tgt, nbn) => { const all = r + Math.max(0, nbn - 1) * cfg.bundleGap; return all > tgt && tgt > 0 ? Math.pow(tgt / all, cfg.compress) : 1; };
  const kf = { pic: sq(raw.pic, cfg.targetSec, nb.pic), txt: sq(raw.txt, cfg.textTargetSec, nb.txt) };
  const sp = Math.max(0.05, cfg.speed || 1);
  const items = [];
  let t = cfg.lead / sp;
  seq.forEach((n, bi) => {
    if (bi) t += cfg.bundleGap / sp;
    const k = kf[PIC[n] ? 'pic' : 'txt'] / sp;
    for (const it of B[n]) { it.bundle = n; it.t0 = t; it.t1 = t + it.d * k; t = it.t1 + it.g * k; items.push(it); }
  });
  return { items, total: t, raw, kf, seq };
}

// ───────────────────────── GL 버퍼 ─────────────────────────
function makeTarget(W, H) {
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, W, H);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, rb);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, rb, fb };
}
const GT = { key: '', acc: null, work: null, tmp: null, progK: null };
function targets(W, H) {
  const key = W + 'x' + H;
  if (GT.key !== key) {
    for (const f of [GT.acc, GT.work, GT.tmp]) if (f) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.tex); gl.deleteRenderbuffer(f.rb); }
    GT.acc = makeTarget(W, H); GT.work = makeTarget(W, H); GT.tmp = makeTarget(W, H); GT.key = key;
  }
  if (!GT.progK) GT.progK = compile(VS_QUAD, `precision highp float; uniform sampler2D u_tex; uniform vec2 u_res; uniform float u_k;
void main(){ gl_FragColor = texture2D(u_tex, gl_FragCoord.xy/u_res) * u_k; }`);
  return GT;
}
function clearFB(f) { gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); }
// f 에 fn() 으로 먹을 쌓음 (붓 층: 덮개 버퍼 섞기 / 아니면 먹을 미리 곱한 알파로)
function drawInto(A, f, fn) {
  if (A.brush) covBegin(f.fb);
  else { gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  setViewport();
  try { fn(); } finally { STROKE_CUT = -1; if (A.brush) covEnd(); else gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
}
function blitK(tex, k) {                      // 지금 섞기 상태로 tex × k 를 화면 크기로
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  const l = quad(GT.progK, tex); gl.uniform1f(gl.getUniformLocation(GT.progK, 'u_k'), k);
  gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disableVertexAttribArray(l);
  setViewport();
}
function drawFace(rk) {
  const m = PicEdit.active() ? PicEdit.rockXf(rk) : null;
  if (m && m.del) return;
  drawXf(m, () => Rock.drawFace(rk));
}
function drawItemFull(it) {
  if (it.kind === 'face') drawFace(it.rk);
  else if (it.kind === 'stroke') { STROKE_CUT = -1; drawLeaves([it.lf]); }
}
function drawItemsFull(list) {               // 한 번에 (먹 섞기가 순서와 상관없어 묶어도 같음)
  const faces = list.filter(it => it.kind === 'face'), strokes = list.filter(it => it.kind === 'stroke').map(it => it.lf);
  for (const it of faces) drawFace(it.rk);
  if (strokes.length) { STROKE_CUT = -1; drawLeaves(strokes); }
}

// ───────────────────────── 글씨 층 ─────────────────────────
function renderLoc(strokes) {                // 글씨 캔버스 좌표의 획들 → 둘레만 한 캔버스 { c, x, y } (inscribe.js renderT 와 같은 방식)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const st of strokes) for (let i = 0; i < st.pts.length; i++) { const p = st.pts[i], h = st.hw[i] || 0; x0 = Math.min(x0, p[0] - h); x1 = Math.max(x1, p[0] + h); y0 = Math.min(y0, p[1] - h); y1 = Math.max(y1, p[1] + h); }
  if (!(x1 > x0)) return null;
  const ox = Math.floor(x0) - 4, oy = Math.floor(y0) - 4, w = Math.max(8, Math.ceil(x1 - ox) + 4), h = Math.max(8, Math.ceil(y1 - oy) + 4);
  const loc = strokes.map(st => Object.assign({}, st, { pts: st.pts.map(p => [p[0] - ox, p[1] - oy]) }));
  return { c: Calli.renderStrokes(loc, w, h), x: ox, y: oy };   // 돌려쓰는 캔버스: 받자마자 옮겨 그릴 것
}
// 글씨 획 하나를 한 번만 그려 둠 (다음부터는 2D 마스크로 드러내기만)
function tcOf(it) {
  if (it.tc) return it.tc;
  const L = renderLoc([it.st]); if (!L) return (it.tc = null);
  const c = document.createElement('canvas'); c.width = L.c.width; c.height = L.c.height; c.getContext('2d').drawImage(L.c, 0, 0);
  return (it.tc = { c, x: L.x, y: L.y });
}
// 획이 중심선 길이의 f 만큼 그어진 자리 (붓 폭 + 여유, 끝은 둥근 붓 머리)
function textMask(g, st, f) {
  const P = st.pts, n = P.length, cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const goal = cum[n - 1] * Math.max(0, Math.min(1, f)), L = [], R = [];
  let tip = null;
  for (let i = 0; i < n; i++) {
    let x = P[i][0], y = P[i][1], h = st.hw[i] || 1, last = false;
    if (cum[i] >= goal && i > 0) { const k = (goal - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); x = P[i - 1][0] + (x - P[i - 1][0]) * k; y = P[i - 1][1] + (y - P[i - 1][1]) * k; h = (st.hw[i - 1] || 1) + (h - (st.hw[i - 1] || 1)) * k; last = true; }
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], th = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = -Math.sin(th), ny = Math.cos(th), m = h * 1.6 + 2;
    L.push([x + nx * m, y + ny * m]); R.push([x - nx * m, y - ny * m]);
    tip = [x, y, h + 1];
    if (last || goal <= 0) break;
  }
  g.beginPath();
  g.moveTo(L[0][0], L[0][1]); for (const q of L) g.lineTo(q[0], q[1]); for (let i = R.length - 1; i >= 0; i--) g.lineTo(R[i][0], R[i][1]); g.closePath();
  if (tip) { g.moveTo(tip[0] + tip[2], tip[1]); g.arc(tip[0], tip[1], tip[2], 0, Math.PI * 2); }
}
const boxOf = tc => tc ? [tc.x, tc.y, tc.c.width, tc.c.height] : null;
function textCanvas(A) {                     // #ins 위에 얹는 그리기용 캔버스
  const ins = document.getElementById('ins'); if (!ins) return null;
  let c = document.getElementById('daIns');
  if (!c) { c = document.createElement('canvas'); c.id = 'daIns'; ins.parentNode.insertBefore(c, ins.nextSibling); }
  c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;width:' + ins.style.width + ';height:' + ins.style.height;
  if (c.width !== ins.width || c.height !== ins.height) { c.width = ins.width; c.height = ins.height; }
  return c;
}
function showIns(on) {
  const ins = document.getElementById('ins'), c = document.getElementById('daIns');
  if (ins) ins.style.visibility = on ? '' : 'hidden';
  if (c) { c.style.display = on ? 'none' : ''; if (on) c.getContext('2d').clearRect(0, 0, c.width, c.height); }
}

// ───────────────────────── 상태와 진행 ─────────────────────────
let A = null;                                // 지금 그리는 것
const SUBS = new Set();
function emit(ev) { for (const f of [...SUBS]) try { f(ev); } catch (e) { console.error(e); } }
const ST = { cpu: [], gap: [], last: 0 };    // 프레임 시간 기록
const DrawAnim = window.DrawAnim = {
  DEFAULTS: clone(DEFAULTS),
  onEnd: null,
  on(fn) { SUBS.add(fn); return () => SUBS.delete(fn); },
  config(c) { if (c) CFG = merge(DEFAULTS, c); return clone(CFG); },
  busy: () => !!(A && A.busy),
  start(over) {
    if (typeof scene === 'undefined' || !scene || !gl) return false;
    stop(null);
    const cfg = merge(CFG, over);
    const sc = scene, W = cv.width, H = cv.height;
    const brush = !!(sc.plan && sc.plan.brush && window.Brush && brushTargets(W, H));
    const me = A = { sc, cfg, W, H, brush, kind: brush ? (Brush.paperOf(sc.plan) || sc.paper || 'silk') : (sc.paper || 'silk'), b: brush ? sc.plan.brush : null,
      busy: true, phase: 'wait', playing: true, rate: 1, t: 0, total: 0, items: [], done: 0, faceFor: null, last: 0, need: true, sealOn: 0, dirtyR: [] };
    targets(gl.drawingBufferWidth, gl.drawingBufferHeight);   // 버퍼는 실제 픽셀
    // 바람에 휜 채로 남지 않게 쉼 자세로, 꽃잎·점심은 꽃대 자리로
    for (const lf of sc.leaves) { lf.phi = 0; lf.phv = 0; lf.flut = 0; }
    { const xs = new Float32Array(SEG + 1), ys = new Float32Array(SEG + 1), ths = new Float32Array(SEG + 1);
      for (const lf of sc.leaves) if (lf.kids) { leafPath(lf, SEG, xs, ys, ths, false); for (const c of lf.kids) placeChild(c, xs, ys, ths, SEG); } }
    clearFB(GT.acc);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const tc = textCanvas(me); if (tc) tc.getContext('2d').clearRect(0, 0, tc.width, tc.height);
    me.tacc = document.createElement('canvas'); me.tacc.width = tc ? tc.width : W; me.tacc.height = tc ? tc.height : H;
    showIns(false);
    present(me);
    emit('start');
    // 글씨는 화제 층이 다 지어진 뒤에 (Inscribe.pending: 글자 획 데이터를 받아 오는 동안 빈 종이)
    Promise.resolve().then(() => Promise.race([(window.Inscribe && Inscribe.pending) || null, new Promise(r => setTimeout(r, 4000))]))
      .catch(() => null)
      .then(() => {
        if (A !== me || !me.busy) return;
        let parts = null;
        try { parts = window.Inscribe && Inscribe.animParts ? Inscribe.animParts() : null; } catch (e) { parts = null; }
        const tl = timeline(bundlesOf(sc, cfg, parts), cfg);
        me.items = tl.items; me.total = tl.total; me.info = { raw: tl.raw, kf: tl.kf, seq: tl.seq };
        me.phase = 'play'; me.last = 0; me.need = true;
      });
    return true;
  },
  tick(now) {
    const me = A; if (!me || !me.busy) return;
    if (scene !== me.sc && cv.width === me.W && cv.height === me.H && picKey(scene) === picKey(me.sc)) { me.sc = scene; me.need = true; }   // 다시 지었지만 같은 그림: 이어 그림
    if (scene !== me.sc || cv.width !== me.W || cv.height !== me.H) { stop('abort'); dirty = true; return; }   // 새 그림·크기 바뀜
    const t0 = performance.now();
    if (ST.last) { ST.gap.push(now - ST.last); if (ST.gap.length > 240) ST.gap.shift(); }
    ST.last = now;
    if (me.phase === 'play') {
      if (me.playing) {
        if (me.last) me.t += Math.min(0.1, (now - me.last) / 1000) * me.rate;
        me.last = now;
        if (me.t >= me.total) { finish(me, 'done'); return; }
        me.need = true;
      } else me.last = 0;
      if (me.need) { advance(me, me.t); present(me); me.need = false; }
      // 남는 시간에 글씨 획을 미리 그려 둠 (글씨 차례에 처음 그리는 비용으로 프레임이 튀지 않게)
      if (me.warm == null) me.warm = 0;
      while (me.warm < me.items.length && performance.now() - t0 < 6) {
        const it = me.items[me.warm++];
        if (it.kind === 'tstroke' && it.tc === undefined && me.warm > me.done) tcOf(it);
      }
    }
    ST.cpu.push(performance.now() - t0); if (ST.cpu.length > 240) ST.cpu.shift();
  },
  pause() { if (A) A.playing = false; },
  // 빈 종이로 되돌리고 멈춤 (다음 그림으로 넘어가기 직전: 그리던 것도 완성본도 비치지 않게)
  blank() { const me = A; if (!me || !me.busy) return; me.playing = false; if (me.phase === 'play') { me.t = 0; advance(me, 0); present(me); } },
  play() { if (A && A.busy) { A.playing = true; A.last = 0; } },
  toggle() { if (A && A.busy) { if (A.playing) this.pause(); else this.play(); } },
  skip() { if (A && A.busy) finish(A, 'skip'); },
  stop() { stop('abort'); if (typeof dirty !== 'undefined') dirty = true; },
  setRate(r) { if (A) A.rate = Math.max(0.05, +r || 1); },
  seek(t) { const me = A; if (!me || !me.busy || me.phase !== 'play') return; me.t = Math.max(0, Math.min(me.total - 1e-3, t)); advance(me, me.t); present(me); },
  seekFrac(f) { if (A && A.total) this.seek(f * A.total); },
  state() {
    const me = A; if (!me) return { busy: false };
    const it = me.items[me.done];
    return { busy: me.busy, phase: me.phase, playing: me.playing, t: me.t, total: me.total, frac: me.total ? me.t / me.total : 0, n: me.items.length,
      item: it && me.t >= it.t0 ? it.cat : null, bundle: it ? it.bundle : null, info: me.info, rate: me.rate };
  },
  stats() {
    const s = a => a.slice().sort((x, y) => x - y), avg = a => a.reduce((p, x) => p + x, 0) / Math.max(1, a.length);
    const c = s(ST.cpu), g = s(ST.gap);
    return { n: c.length, cpuAvg: +avg(c).toFixed(2), cpuP95: +(c[Math.floor(c.length * 0.95)] || 0).toFixed(2), cpuMax: +(c[c.length - 1] || 0).toFixed(2),
      gapAvg: +avg(g).toFixed(2), gapP95: +(g[Math.floor(g.length * 0.95)] || 0).toFixed(2), slow: g.filter(x => x > 25).length };
  },
  resetStats() { ST.cpu.length = 0; ST.gap.length = 0; ST.last = 0; },
  _timeline: (sc, cfg, parts) => timeline(bundlesOf(sc || scene, merge(CFG, cfg), parts), merge(CFG, cfg)),   // 확인용
};

// 그림을 정하는 값만 (바람에 흔들리며 바뀌는 값은 빼고). 두 장면이 같은 그림인지 볼 때
function picKey(sc) {
  return JSON.stringify([sc.paper, sc.plan && sc.plan.brush, sc.rocks, sc.leaves.map(l => [l.role, l.bx, l.by, l.L, l.th0, l.Th, l.maxW, l.dark, l.order])]);
}
function stop(reason) {
  const me = A; if (!me) return;
  me.busy = false; A = null;
  STROKE_CUT = -1;
  showIns(true);
  if (reason && DrawAnim.onEnd) try { DrawAnim.onEnd(reason); } catch (e) { console.error(e); }
  emit(reason || 'abort');
}
function finish(me, reason) {
  stop(reason);
  dirty = true;                              // 다음 프레임부터 평소 render() (같은 그림)
}

// 시각 t 까지 끝난 항목을 쌓음 (뒤로 가면 처음부터 다시 쌓음)
function advance(me, t) {
  let k = 0; while (k < me.items.length && me.items[k].t1 <= t) k++;
  if (k < me.done) { clearFB(GT.acc); gl.bindFramebuffer(gl.FRAMEBUFFER, null); me.tacc.getContext('2d').clearRect(0, 0, me.tacc.width, me.tacc.height); me.dirtyR.push(null); me.done = 0; me.sealOn = 0; me.faceFor = null; }
  if (k > me.done) {
    const news = me.items.slice(me.done, k);
    const pic = news.filter(it => it.kind === 'stroke' || it.kind === 'face');
    if (pic.length) drawInto(me, GT.acc, () => drawItemsFull(pic));
    const tg = me.tacc.getContext('2d');
    for (const n of ['text', 'kuan']) {
      const ts = news.filter(it => it.kind === 'tstroke' && it.layer === n);
      if (ts.length > 4) { const L = renderLoc(ts.map(it => it.st)); if (L) tg.drawImage(L.c, L.x, L.y); }   // 건너뛰기·되감기: 한 번에
      else for (const it of ts) { const tc = tcOf(it); if (tc) tg.drawImage(tc.c, tc.x, tc.y); }
      for (const it of ts) me.dirtyR.push(it.tc ? boxOf(it.tc) : null);
    }
    if (news.some(it => it.kind === 'seal')) { me.sealOn = 1; me.dirtyR.push(null); }
    me.done = k;
  }
}

// 한 장: 쌓인 것 + 지금 그어지는 항목
function present(me) {
  const it = me.phase === 'play' ? me.items[me.done] : null;
  const act = it && me.t >= it.t0 ? it : null;
  const p = act ? Math.min(1, (me.t - act.t0) / Math.max(1e-6, act.t1 - act.t0)) : 0;
  const ease = bezier(me.cfg.accel, 1 - me.cfg.decel);
  // 바위 면: 처음 그어질 때 따로 한 번 그려 둠
  if (act && act.kind === 'face' && me.faceFor !== act) { clearFB(GT.tmp); drawInto(me, GT.tmp, () => drawFace(act.rk)); me.faceFor = act; }
  const drawAct = () => {
    if (!act) return;
    if (act.kind === 'stroke') { STROKE_CUT = Math.max(0, ease(p)) * (act.lf.L || 0); drawLeaves([act.lf]); STROKE_CUT = -1; }
    else if (act.kind === 'face') blitK(GT.tmp.tex, p * p * (3 - 2 * p));
  };
  if (me.brush) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, GT.work.fb);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    const l = quad(BR.copy, GT.acc.tex); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disableVertexAttribArray(l);
    if (act && (act.kind === 'stroke' || act.kind === 'face')) { covBegin(GT.work.fb); setViewport(); try { drawAct(); } finally { STROKE_CUT = -1; covEnd(); } }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    setViewport();
    brushComposite(GT.work.tex, me.kind, me.b);
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    setViewport();
    drawPaper(me.kind);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    blitK(GT.acc.tex, 1);
    if (act && (act.kind === 'stroke' || act.kind === 'face')) drawAct();
  }
  // 글씨 층: 바뀐 곳(지금 획·방금 끝난 획·인장의 상자)만 다시 칠함. null 이면 전체
  const c = document.getElementById('daIns');
  if (!c) return;
  const tAct = act && (act.kind === 'tstroke' || act.kind === 'seal') ? act : null;
  const sl = me.items.find(x => x.kind === 'seal');
  const sealBox = sl ? [sl.seal.x - sl.seal.c.width * 0.05 - 2, sl.seal.y - sl.seal.c.height * 0.05 - 2, sl.seal.c.width * 1.1 + 4, sl.seal.c.height * 1.1 + 4] : null;
  const rects = me.dirtyR.splice(0);
  const cur = tAct ? (tAct.kind === 'seal' ? sealBox : boxOf(tcOf(tAct))) : null;
  if (cur) rects.push(cur);
  if (me.lastR) rects.push(me.lastR);        // 지난 장에 그은 자리 (항목이 바뀌었으면 지움·끝 상태로)
  me.lastR = cur;
  if (!rects.length) return;
  const all = rects.some(r => !r), g = c.getContext('2d');
  g.save();
  if (!all) { g.beginPath(); for (const r of rects) g.rect(Math.floor(r[0]) - 1, Math.floor(r[1]) - 1, Math.ceil(r[2]) + 2, Math.ceil(r[3]) + 2); g.clip(); }
  g.clearRect(0, 0, c.width, c.height);
  g.drawImage(me.tacc, 0, 0);
  if (tAct && tAct.kind === 'tstroke' && p > 0) {
    const tc = tcOf(tAct);
    if (tc) { g.save(); textMask(g, tAct.st, ease(p)); g.clip(); g.drawImage(tc.c, tc.x, tc.y); g.restore(); }
  }
  const sp = me.sealOn ? 1 : tAct && tAct.kind === 'seal' ? p : 0;
  if (sl && sp > 0) {                        // 인장: 눌러 찍듯 (조금 크게 옅게 → 제자리 제 농도)
    const s = sl.seal, k = 1 + 0.08 * (1 - sp) * (1 - sp), w = s.c.width * k, h = s.c.height * k;
    g.globalAlpha = Math.min(1, sp * 1.6);
    g.drawImage(s.c, Math.round(s.x + (s.c.width - w) / 2), Math.round(s.y + (s.c.height - h) / 2), Math.round(w), Math.round(h));
    g.globalAlpha = 1;
  }
  g.restore();
}
})();
