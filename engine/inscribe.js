/*
 * 서화 결합 레이어 (inscribe.js) — 그림(orchid.js) 위에 화제·관지·인장을 얹고, 그 자리에서 고칠 수 있게 함
 *
 * 자동: 구도 계획이 비워 둔 화제 자리(scene.plan.text, engine/compose.js)를 쓰고(없으면 가장 크게 빈 곳 findVoid),
 *       글귀를 넣을지도 계획(text.on)을 따름. 그 크기에 맞는 글을 고름(난 관련 글 우선, 넓으면 가끔 긴 글).
 *       화풍에 어울리는 해서 프리셋으로 오른쪽 줄부터 쓰고(Calli), 관지 아래에 낙관 인장 하나(Seal).
 * 편집: 이 결과를 '사양(spec)'으로 들고 있고, 패널(#insPanel)과 그림 위 끌기로 글귀·관지·인장·글씨체·크기·위치를 바꿈.
 *       그림 시드가 바뀌면 사양을 새로 짓되, '그림을 바꿔도 유지'를 켜면 그대로 둠.
 *       그림 위: 셋을 묶음으로 고르거나(한 번 누름) 하나만 고르고(묶음에서 한 번 더), 옮기고·모서리로 크기·Del 로 지움·Ctrl+Z (UI 2026-11-29)
 *       변환은 spec.g(묶음)·spec.el.text/kuan(요소)·spec.seal.pos/size(인장)에 저장. 자동 배치는 그대로 두고 그 위에 얹음
 * 글씨·인장은 #ins 2D 캔버스(그림 WebGL 캔버스 위 레이어)에 화제·관지·인장을 따로 그림. 끌기는 #ov 에서 받음.
 * 화면 문구는 engine/i18n.js(I18N.t)
 * 의존: engine/orchid.js(P, findVoid, regen, drawOverlay), engine/calligraphy.js(Calli), engine/seal.js(Seal), engine/i18n.js(I18N)
 */
(function () {
'use strict';
const STYLE_HAND = {
  seokpa: ['손글씨 해서', '부드럽게 흐르는 해서'],
  chusa: ['손글씨 해서', '굵고 대비 큰 해서'],
  unmi: ['굵고 대비 큰 해서', '손글씨 해서'],
  ming: ['반듯한 해서', '가늘고 엄정한 해서'],
};
const O = { mode: 'auto', lock: false, ov: {} };   // mode: auto(화제 약 2/3) | always | kuan(관지·인장만) | none
// ov: 글씨·찍기 세부에서 사용자가 움직여 고정한 값 { 'calli.weight': 1.2, 'thread.dMax': 0.4, 'card.rag': 0.8, 'wrap.k1': 0.6, 'seal.film': 0.3 … } (UI5, 2026-12-05)
//  새 사양을 지을 때(새 그림·넣을 것·처음부터 다시) 자동 값 위에 덮음 → 양식이 정하는 값(흘림 정도·들쭉날쭉·인장 변화)보다 이김. '모두 자동으로'가 풂. 그림 세부의 P.handOv 와 같은 방식
let spec = null, specKey = '', token = 0, libReady = null, scene0 = null;
const layer = { text: null, kuan: null, seal: null };     // 미리 그려 둔 화제·관지·인장 { c, x, y } (옮길 때는 다시 쓰지 않고 이것만 옮김)
const rects = { text: null, kuan: null, seal: null };     // 화면 좌표(캔버스 픽셀) 맞힘 판정용 [x, y, w, h]

const ins = () => document.getElementById('ins');
const lib = () => Calli.textLib;
const libOld = () => Calli.textLib.filter(t => !t.gen);   // default 경로: 예전 337개만 (새 수집 gen:2 를 빼서 예전 시드의 글 고르기가 그대로)
const lenOf = t => t.text.replace(/\//g, '').length;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ───────────────────────── 자동 사양 ─────────────────────────
function autoSpec(sc) {
  if (sc.plan && sc.plan.region && sc.plan.text && sc.plan.text.outline) return autoSpecCard(sc);   // 영역 계획 (default 는 아래 그대로)
  const c = ins(), W = c.width, H = c.height;
  const r = Calli.mulberry32(P.seed * 131 + 17), R = (a, b) => a + (b - a) * r(), pick = a => a[Math.floor(r() * a.length)];
  // 화제 자리: 구도 계획이 비워 둔 자리(scene.plan.text.zone). 없거나 이상하면 가장 크게 빈 곳(findVoid)
  const pt = sc.plan && sc.plan.text;
  const okZone = z => z && [z.x0, z.y0, z.x1, z.y1].every(Number.isFinite) && z.x0 >= -1 && z.y0 >= -1 && z.x1 <= W + 1 && z.y1 <= H + 1
    && z.x1 - z.x0 >= W * 0.06 && z.y1 - z.y0 >= H * 0.06;
  const v = (pt && okZone(pt.zone) ? pt.zone : null) || findVoid(sc, W, H) || { x0: W * 0.6, y0: H * 0.05, x1: W * 0.95, y1: H * 0.6 };
  // 자동 모드에서 글귀를 쓸지는 구도가 정함 (계획이 없으면 예전처럼 약 2/3). 난수는 그대로 하나 써서 글 고르기 순서를 지킴
  const roll = r();
  const hasText = O.mode === 'always' || (O.mode === 'auto' && (pt && typeof pt.on === 'boolean' ? pt.on : roll < 0.66));
  const hasKuan = O.mode === 'none' ? false : hasText ? r() < 0.8 : (O.mode === 'kuan' || r() < 0.5);
  const hand = pick(STYLE_HAND[sc.layout.style] || STYLE_HAND.seokpa);
  const prm = Object.assign({}, Calli.CALLI_DEFAULT, Calli.CALLI_PRESETS[hand]);
  const m = Math.min(W, H) * 0.02, vw = v.x1 - v.x0 - 2 * m, vh = v.y1 - v.y0 - 2 * m;
  const csMin = H * 0.024, kuan = hasKuan ? Calli.makeKuan(r, new Date(), hasText) : '';
  let item = null;
  if (hasText && libOld().length) {
    const capacity = cs => Math.floor(vw / (cs * prm.colGap)) * Math.floor(vh / (cs * prm.gap));
    const capMin = capacity(csMin), capMid = capacity(H * 0.04);
    const len = t => lenOf(t) + kuan.length * 0.5;
    const cand = libOld().filter(t => len(t) <= capMin * 0.8);
    if (cand.length) {
      const w = cand.map(t => (t.orchid ? 3 : 1) * (t.kind === 'long' ? (capMid > 90 ? 1.2 : 0.12) : 1) * (len(t) <= capMid ? 2 : 1));
      let x = r() * w.reduce((a, b) => a + b, 0);
      for (let k = 0; k < cand.length; k++) { x -= w[k]; if (x <= 0) { item = cand[k]; break; } }
      item = item || cand[cand.length - 1];
    } else item = libOld().slice().sort((a, b) => lenOf(a) - lenOf(b))[Math.floor(r() * 5)];
  }
  const tall = sc.layout.format === 'tall';
  return {
    // drop: 빈 곳 안에서 아래로 내리는 정도. 구도가 비워 둔 자리는 위에서부터 씀 (글씨 먹 위 끝 0.06)
    void: { x: (v.x0 + m) / W, y: (v.y0 + m) / H, w: vw / W, h: vh / H }, right: (v.x0 + v.x1) / 2 > W / 2, drop: R(0, 0.25) * (v === (pt && pt.zone) && tall ? 0.1 : 1),
    capCs: (tall ? 0.05 : 0.068),                           // 글자 크기 상한 (화면 높이 대비)
    text: { on: !!item, id: item ? item.id : null, custom: '', flow: 'auto' },
    kuan: { on: !!kuan, str: kuan || Calli.makeKuan(r, new Date(), true) },
    seal: { on: hasText || hasKuan, phrase: pick(Seal.PHRASES), kind: r() < 0.6 ? 'bai' : 'zhu', shape: (x => x < 0.5 ? 'square' : x < 0.9 ? 'tall' : 'oval')(r()), size: null, seed: (P.seed * 7 + 3) | 0, pos: null, opts: {} },
    hand, prm, seed: (P.seed * 7 + 3) | 0, box: null,       // box: 사용자가 옮기거나 크기를 바꾼 글 상자 (화면 비율 좌표)
  };
}
// ───────────────────────── 자동 사양: 영역 계획 (역할 → 윤곽 → 문구) ─────────────────────────
// 계획(orchid.js fitTextCard)이 준 윤곽 plan.text.outline = [{x, y0, y1, n}] (화면 좌표, 오른쪽 줄부터, n = 그 줄에 들어갈 글자 수)과
// 글자 크기 plan.text.cs(px)·서체 script('kai'|'flow')·흘림 정도 flow(0..1)·인장 변화 sealVary(0..1)를 받아,
// 칸 수에 맞는 글을 고르고 줄마다 글자를 나눠 담음. 글씨 층에는 Calli prm.flow(0..1), 인장 층에는 Seal opts.vary(0..1)를 넘김.
// 난수는 새 줄기 hashKey(seed, 'plan:inscribe') (기존 화제 줄기 seed*131+17 은 default 전용)
function autoSpecCard(sc) {
  const c = ins(), W = c.width, H = c.height, pt = sc.plan.text;
  const r = mulberry32(hashKey(P.seed, 'plan:inscribe')), R = (a, b) => a + (b - a) * r(), pick = a => a[Math.floor(r() * a.length)];
  const flowS = pt.script === 'flow';
  const hasText = O.mode === 'always' || (O.mode === 'auto' && !!pt.on);
  const hasKuan = O.mode === 'none' ? false : hasText ? r() < 0.85 : (O.mode === 'kuan' || r() < 0.5);
  // 흘림 서체: 글씨 층 프리셋('흘린 행서' 0.55, '빠른 행초' 1) 가운데 흘림 정도에 가까운 것. flow 값은 영역 커널이 정한 것으로 덮음
  const hand = flowS ? ((pt.flow || 0) > 0.78 && Calli.CALLI_PRESETS['빠른 행초'] ? '빠른 행초' : Calli.CALLI_PRESETS['흘린 행서'] ? '흘린 행서' : '손글씨 해서')
    : pick(STYLE_HAND[sc.layout.style] || STYLE_HAND.seokpa);
  const prm = Object.assign({}, Calli.CALLI_DEFAULT, Calli.CALLI_PRESETS[hand], { flow: +(pt.flow || 0) });
  const sx = typeof cv !== 'undefined' && cv.width ? W / cv.width : 1;   // 그림 캔버스와 글씨 캔버스 크기가 다르면 맞춤
  const outline = (pt.outline || []).map(q => ({ x: q.x * sx, y0: q.y0 * sx, n: q.n }));
  const cs = (pt.cs || H * 0.04) * sx;
  const kuan = hasKuan ? Calli.makeKuan(r, new Date(), hasText) : '';
  const kr = prm.kuanRatio, kNeed = Math.ceil(kuan.length * kr) + 1;
  const cap = outline.reduce((a, q) => a + q.n, 0);
  let item = null;
  if (hasText && lib().length && cap >= 2) {
    // 칸을 넉넉히 채우는 글(칸의 55~100%)을 고름. 관지가 따로 줄을 얻지 못하면 그만큼 뺌
    const room = cap - (outline.length > 1 ? 0 : kNeed);
    const cand = lib().filter(t => lenOf(t) <= room);
    if (cand.length) {
      // 길이 맞춤 × 그림 맞춤(matchScore: 분류 태그와 계획 값). 태그가 없는 글은 예전처럼 난 관련 ×3
      const feat = planFeatures(sc, W, H);
      const w = cand.map(t => { const f = lenOf(t) / room;
        return (t.kind === 'long' ? 0.3 : 1) * (f >= 0.55 ? 2 + 2 * f : 0.3 + f) * (MATCH.on && t.tags ? matchScore(t, feat).w : (t.orchid ? 3 : 1)); });
      Inscribe.lastMatch = { feat, room };
      let x = r() * w.reduce((a, b) => a + b, 0);
      for (let k = 0; k < cand.length; k++) { x -= w[k]; if (x <= 0) { item = cand[k]; break; } }
      item = item || cand[cand.length - 1];
    }
  }
  const base = {
    void: { x: (pt.zone.x0 * sx) / W, y: (pt.zone.y0 * sx) / H, w: (pt.zone.x1 - pt.zone.x0) * sx / W, h: (pt.zone.y1 - pt.zone.y0) * sx / H },
    right: (pt.zone.x0 + pt.zone.x1) / 2 * sx > W / 2, drop: 0, capCs: cs / H,
    text: { on: !!item, id: item ? item.id : null, custom: '', flow: 'auto' },
    kuan: { on: !!kuan, str: kuan || Calli.makeKuan(r, new Date(), true) },
    seal: { on: hasText || hasKuan, phrase: pick(Seal.PHRASES), kind: r() < 0.6 ? 'bai' : 'zhu', shape: (x => x < 0.5 ? 'square' : x < 0.9 ? 'tall' : 'oval')(r()), size: null, seed: (P.seed * 7 + 3) | 0, pos: null,
      opts: { vary: +(pt.sealVary || 0) } },
    hand, prm, seed: (P.seed * 7 + 3) | 0, box: null,
    card: { outline, cs, script: pt.script, role: pt.role, irr: flowS ? R(0.15, 0.35) : 0, rs: (r() * 1e9) | 0,
      rag: +((pt.wrap ? 1 : 0.45) * (/반듯한|엄정한/.test(hand) ? 0.4 : 1)).toFixed(2) },   // 줄 들쭉날쭉 (REPORT2 3): 글씨 속의 난 1, 다른 배치 0.45, 반듯한 서체는 0.4배
  };
  if (pt.wrap) wrapSpec(sc, base, r, hasText);
  return base;
}
// ───────────────────────── 글씨 속의 난 (카드 I, plan.text.wrap) ─────────────────────────
// 긴 본문(kind long, 태그 fit ≥ 2)을 큰 글씨로 화면 위부터 오른쪽 줄부터 채우고,
// 줄마다 밑끝을 난의 윤곽에서 끊음(orchid.js wrapRuns). 본문이 끝난 왼쪽 줄·난 아래·옆 칸에는 작은 둘째 글(본문의 0.4~0.68배, 한두 덩이)과 관지.
// 글자 크기는 글 길이에 맞춰 그릴 때마다 다시 셈(글을 바꿔도 화면에 맞음). 이 배치에서만 쓰임 (다른 배치의 사양은 그대로)
const WRAP = { main: 0.6, mainFill: [0.5, 0.75], soloFill: [0.82, 0.95], second: 0.7, k1: [0.5, 0.68], csMax: { tall: 0.095, album: 0.085 }, csMin: 0.028 };
function wrapSpec(sc, sp, r, hasText) {
  const R = (a, b) => a + (b - a) * r();
  const feat = planFeatures(sc, ins().width, ins().height);
  const fitOf = t => (t.tags && t.tags.fit) || 1;
  const pickW = (pool, wf) => { const w = pool.map(wf), s = w.reduce((a, b) => a + b, 0); let x = r() * s; for (let k = 0; k < pool.length; k++) { x -= w[k]; if (x <= 0) return pool[k]; } return pool[pool.length - 1]; };
  const mw = t => (MATCH.on && t.tags ? matchScore(t, feat).w : (t.orchid ? 3 : 1));
  let main = null, second = null;
  if (hasText && lib().length) {
    let pool = lib().filter(t => t.kind === 'long' && fitOf(t) >= 2 && lenOf(t) >= 40);
    if (!pool.length) pool = lib().filter(t => t.kind === 'long');
    if (pool.length) main = pickW(pool, t => mw(t) * (0.3 + Math.pow(Math.min(lenOf(t), 180) / 80, 1.5)));   // 길수록 더 (화면을 채우는 글)
    if (main && r() < WRAP.second) {
      const p2 = lib().filter(t => t.kind !== 'long' && fitOf(t) >= 2 && lenOf(t) >= 10 && lenOf(t) <= 40 && t.id !== main.id);
      if (p2.length) second = pickW(p2, mw);
    }
  }
  // 자리가 모자랄 때 바꿔 쓸 더 짧은 둘째 글 두 개 (6자 이상, 그림 맞춤)
  const alts = [];
  if (second) for (let k = 0; k < 2; k++) {
    const lim = k ? 12 : Math.max(8, Math.floor(lenOf(second) * 0.6));
    const p3 = lib().filter(t => t.kind !== 'long' && fitOf(t) >= 2 && lenOf(t) >= 6 && lenOf(t) <= lim && t.id !== main.id && t.id !== second.id && !alts.includes(t.id));
    if (p3.length) alts.push(pickW(p3, mw).id);
  }
  sp.text.on = !!main; sp.text.id = main ? main.id : null;
  sp.card.wrap = { f0: +(second ? R(...WRAP.mainFill) : R(...WRAP.soloFill)).toFixed(3), k1: +R(...WRAP.k1).toFixed(3), second: second ? second.id : null, alts };
}
// 줄 토막에 앞에서부터 붓되, 쓸 토막 수만큼 칸에 비례해 고르게 나눔 (끝 토막에 한두 글자만 남는 것을 막음)
function pourEven(text, runs) {
  const all = text.replace(/\//g, ''), N = all.length; let m = 0, c = 0;
  while (m < runs.length && c < N) c += runs[m++].n;
  const capM = runs.slice(0, m).reduce((a, q) => a + q.n, 0), out = []; let i = 0;
  for (let j = 0; j < m && i < N; j++) {
    const restCap = runs.slice(j + 1, m).reduce((a, q) => a + q.n, 0), left = N - i;
    const n = Math.min(runs[j].n, left, Math.max(Math.ceil(N * runs[j].n / capM), left - restCap, 1));
    out.push(all.slice(i, i + n)); i += n;
  }
  if (i < N && out.length) out[out.length - 1] += all.slice(i);
  return out;
}
// 그릴 때: 본문 글자 크기 고르기 → 본문 붓기 → 남은 칸에 작은 둘째 글·관지. 장면(scene0)이 없거나 wrapRuns 가 없으면 false (예전 윤곽 쓰기로)
function layoutWrap(body, kuan, ksOnly) {
  const sc = scene0, C = spec.card, w = C.wrap, prm = spec.prm;
  if (!sc || typeof wrapRuns !== 'function' || !sc.plan || !sc.plan.text || !sc.plan.text.zone || typeof cv === 'undefined') return false;
  const pw = cv.width, ph = cv.height, sx = ins().width / pw, z = sc.plan.text.zone, gap = prm.gap || 1.06;
  const fmt = sc.layout && sc.layout.format === 'tall' ? 'tall' : 'album', m = Math.min(pw, ph);
  const L = s => s.replace(/\//g, '').length, sum = ol => ol.reduce((a, q) => a + q.n, 0);
  const mode = userSplit() ? 'verse' : spec.text.flow || 'auto';
  const uv = mode === 'verse' && body.indexOf('/') >= 0 ? body.split('/').filter(Boolean) : null;   // 사용자가 나눈 줄: 줄 수·줄 길이가 칸에 들어갈 때까지 글자를 줄임
  const fitV = ol => !uv || (uv.length <= ol.length && uv.every((l, i) => l.length <= ol[i].n));
  const cgK = C.colGap0 && prm.colGap ? prm.colGap / C.colGap0 : 1, cgO = cgK !== 1 ? { colGap: 1.22 * cgK } : undefined;   // 줄 간격 슬라이더 (UI5): 사양을 지을 때의 값 대비. 옛 사양·움직이지 않으면 1
  // 1. 본문: 가장 큰 글자부터 줄여 가며, 본문 덩이 칸 × 채움 비율 f0 이 글 길이를 넘는 첫 크기
  const need0 = L(body), szW = prm.size > 0 ? prm.size : 1;
  // 관지 크기는 화제 크기 슬라이더와 따로: 크기 1 로 한 번 배치해 그때의 관지 크기를 씀 (둘째 글 자리에 따라 관지 크기가 달라지므로)
  let ksFix = 0;
  if (kuan && szW !== 1 && !ksOnly) { prm.size = 1; try { ksFix = layoutWrap(body, kuan, true) || 0; } finally { prm.size = szW; } }
  const fitMain = s => {                                                  // 시작 크기(기본 최대 × s)에서 칸에 들어갈 때까지 줄임
    let c = m * WRAP.csMax[fmt] * s, tp = [];
    if (need0) for (let k = 0; k < 60; k++) {
      tp = wrapTop(wrapRuns(sc, pw, ph, c, cgO), z, c);
      if ((sum(tp) * w.f0 >= need0 && fitV(tp)) || c * 0.95 < m * WRAP.csMin) break;
      c *= 0.95;
    }
    return { cs: c, top: tp };
  };
  const mainStrs = tp => {                                                // 본문 줄 나누기
    let strs = pourCols(body, tp, C.script, C.irrU ?? (C.irr || (window.TF2_OFF ? 0 : (C.rag ?? 1) * 0.25)), C.rs, mode);   // irrU: 사용자가 정한 줄 길이 들쭉날쭉 (UI5)
    if (strs.length > 1 && strs[strs.length - 1].length < 3 && mode !== 'verse') strs = pourEven(body, tp);   // 끝 줄에 한두 글자만 남으면 고르게
    return strs;
  };
  // 화제 크기 슬라이더(사용자 2026-12-07): 크기 1 의 결과(b1) × size 이하의 고정 눈금(기본 최대 × 1.01^j)에서 담기는 가장 큰 크기 → 실제 크기가 size 에 대해 단조.
  //  줄이면 목표 크기 그대로(담기지 않으면 더 작게), 키우면 담기는 만큼만 (안 되면 크기 1 그대로)
  let best = fitMain(1);
  const b1 = best.cs;
  if (need0 && szW !== 1) {
    const c0 = m * WRAP.csMax[fmt], G = Math.log(1.01), lo = szW > 1 ? b1 * 1.0001 : b1 * 0.3;
    // 좌우로 오가지 않게: 크기 1 의 본문(줄마다 같은 글자)을 오른끝(첫 줄)을 축으로 줄이고 늘린 것이 빈 곳에 담기면 그것을 씀. 안 될 때만 다시 흘려 넣되 줄 수가 같을 때만
    const t1 = best.top, s1 = t1.length ? mainStrs(t1) : [], Ax = t1.length ? Math.max(...t1.map(q => q.x)) + b1 / 2 : 0;
    const copyAt = c => {
      if (!s1.length || s1.length > t1.length) return null;
      const out = [];
      for (let j = 0; j < s1.length; j++) {
        const q = t1[j], x = +(Ax + (q.x - Ax) * c / b1).toFixed(1), n = freeRun(sc, pw, ph, x, q.y0, c, { gap: 0.3, step: 1.06, yMax: z.y1, block: [] });
        if (n < s1[j].length) return null;
        out.push({ x, y0: q.y0, y1: +(q.y0 + n * c * 1.06).toFixed(1), n });
      }
      return out;
    };
    let got = null;
    for (let j = Math.floor(Math.log(szW * b1 / c0) / G + 1e-9); !got; j--) {
      const c = c0 * Math.exp(j * G); if (c <= lo) break;
      const cp = copyAt(c); if (cp) { got = { cs: c, top: cp, strs: s1 }; break; }
      const tp = wrapTop(wrapRuns(sc, pw, ph, c, cgO), z, c);
      if (sum(tp) * w.f0 >= need0 && fitV(tp) && (!s1.length || mainStrs(tp).length === s1.length)) got = { cs: c, top: tp };
    }
    if (got) best = got;
    else if (szW < 1) { const c = szW * b1; best = { cs: c, top: wrapTop(wrapRuns(sc, pw, ph, c, cgO), z, c) }; }
  }
  let cs = best.cs, top = best.top;
  C.fitS = +(cs / (m * WRAP.csMax[fmt])).toFixed(3);                     // 본문 실제 글자 크기 / 기본 최대 (진단용)
  const parts = [];                                                      // { str, x, y0, cs, room } (그림 좌표)
  let block = [];
  if (need0 && top.length) {
    const strs = best.strs || mainStrs(top);
    strs.forEach((s, j) => parts.push({ str: s, x: top[j].x, y0: top[j].y0, cs, room: top[j].n * cs * gap }));
    block = parts.map(p => ({ x0: p.x - cs * 0.85, x1: p.x + cs * 0.85, y0: p.y0 - cs * 0.5, y1: p.y0 + p.str.length * cs * gap + cs * 0.6 }));
  }
  const nMain = parts.length, lastX = nMain ? parts[nMain - 1].x : z.x1;
  if (nMain) C.bx = [+(Math.min(...parts.map(p => p.x)) - cs / 2).toFixed(1), +(Math.max(...parts.map(p => p.x)) + cs / 2).toFixed(1)];   // 진단용: 본문 덩이 좌우 끝 (그림 좌표)
  const A = window.TF2_OFF ? 0 : (C.rag ?? 1);
  if (!window.TF2_OFF) {                                                  // 본문 줄 들쭉날쭉 (REPORT2 3). 막을 사각형도 바뀐 자리로
    ragParts(parts, A, C.script === 'flow', C.rs + 911, gap);
    block = parts.map(p => ({ x0: p.x - p.cs * 0.85, x1: p.x + p.cs * 0.85, y0: p.y0 - p.cs * 0.5, y1: p.y0 + p.str.length * p.cs * p.gap + p.cs * 0.6 }));
  }
  // 2. 작은 둘째 글과 관지: 본문 덩이를 막고 작은 글자로 다시 깐 줄 토막을 한두 덩이로 모아 씀 (REPORT2 1)
  //  - 줄 토막은 먹에서 0.6글자 띄우고 4글자 이상만 (난 바로 옆 좁은 틈·난 밑 짧은 토막을 뺌)
  //  - 이웃한 줄끼리(위아래가 반 넘게 겹침) 한 덩이. 본문 왼쪽에 붙은 덩이를 먼저, 그다음 큰 덩이. 덩이는 둘까지
  //  - 줄마다 4자 이상, 둘째 덩이는 6자 이상이 되게 쓸 줄 수를 정함. 어느 크기(본문의 k1~0.4배)에도 안 들어가면 더 짧은 글로, 그래도 안 되면 뺌
  const kr = prm.kuanRatio || 0.7;
  const cands = (w.second && !w.no2 && spec.text.on ? [w.second].concat(w.alts || []) : []).map(id => lib().find(t => t.id === id)).filter(Boolean).map(t => t.text);
  const clusters = c1 => {
    const cols = wrapRuns(sc, pw, ph, c1, { block, min: window.TF2_OFF ? 2 : 4, colGap: 1.25 * cgK, gap: window.TF2_OFF ? 0.3 : 0.6 }), runs = [];
    cols.forEach((c, ci) => c.runs.forEach(q => runs.push({ x: c.x, ci, y0: q.y0, y1: q.y1, n: q.n, g: runs.length })));
    const root = i => (runs[i].g === i ? i : (runs[i].g = root(runs[i].g)));
    for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
      const a = runs[i], b = runs[j], ov = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (Math.abs(a.ci - b.ci) === 1 && ov > 0.5 * Math.min(a.y1 - a.y0, b.y1 - b.y0)) runs[root(i)].g = root(j);
    }
    const by = {}; runs.forEach((q, i) => (by[root(i)] = by[root(i)] || []).push(q));
    const cl = Object.values(by).map(rs => rs.sort((p, q) => q.x - p.x || p.y0 - q.y0));
    const near = rs => rs.some(q => q.x < lastX - 1 && q.x > lastX - c1 * 3.2 && q.y0 < (parts[nMain - 1] ? parts[nMain - 1].y0 + c1 * 4 : Infinity));
    return cl.sort((a, b) => (near(b) - near(a)) || (sum(b) - sum(a))).slice(0, 2);
  };
  let cs1 = 0, runs1 = [], body2 = '';
  const needK = kuan ? Math.ceil(kuan.length * kr) + 2 : 0;
  const place = (txt, cl) => {                                            // 덩이 하나 또는 둘에 txt (줄마다 4자 이상, 둘째 덩이 6자 이상)
    const N = L(txt);
    for (const set of [cl.slice(0, 1), cl.slice(0, 2)]) {
      if (!set.length || (set.length === 2 && set[1] === undefined)) continue;
      const rr = [].concat(...set), m = Math.max(1, Math.min(rr.length, Math.floor(N / 4)));
      if (sum(rr.slice(0, m)) < N + (set.length === 1 ? 0 : 0) || sum(rr) < N + needK) continue;
      const use = rr.slice(0, m), strs = pourEven(txt, use);
      if (set.length === 2) { const inB = strs.reduce((a, s, j) => a + (set[0].includes(use[j]) ? 0 : s.length), 0); if (inB > 0 && inB < 6) continue; }
      if (strs.some(s => s.length < 4)) continue;
      return { rr, strs };
    }
    return null;
  };
  let placed = null;
  if (window.TF2_OFF) {                                                    // 예전(조각 허용) — 고치기 전과 견줄 때만
    const old = cands[0] || '';
    for (let c1 = cs * w.k1; c1 >= cs * 0.36 && old; c1 *= 0.94) { const cl = clusters(c1), rr = [].concat(...cl).sort((p, q) => q.x - p.x || p.y0 - q.y0); if (sum(rr) >= L(old) + needK) { placed = { rr, strs: pourEven(old, rr) }; cs1 = c1; body2 = old; break; } }
  } else for (const txt of cands) {
    for (let c1 = cs * w.k1; c1 >= cs * 0.4 && !placed; c1 *= 0.94) { const p = place(txt, clusters(c1)); if (p) { placed = p; cs1 = c1; body2 = txt; } }
    if (placed) break;
  }
  if (!placed) { cs1 = cs * Math.max(w.k1, 0.62); const cl = clusters(cs1); runs1 = [].concat(...cl); }
  else runs1 = placed.rr;
  let kPart = null;
  if (placed) {
    const p2 = [];
    placed.strs.forEach((s, j) => p2.push({ str: s, x: runs1[j].x, y0: runs1[j].y0, cs: cs1, room: runs1[j].n * cs1 * gap }));
    if (!window.TF2_OFF) ragParts(p2, A * 0.7, false, C.rs + 913, gap);
    parts.push(...p2);
  }
  if (kuan) {
    const ks = ksFix || (cs1 || cs * 0.6) * kr, n2 = parts.length - nMain, last = n2 ? parts[parts.length - 1] : null, lr = n2 ? runs1[n2 - 1] : null;
    const endY = last ? last.y0 + last.str.length * last.cs * (last.gap || gap) : 0;
    if (last && endY + cs1 * 0.6 + kuan.length * ks * gap <= lr.y1) kPart = { str: kuan, x: last.x, y0: endY + cs1 * 0.6, cs: ks };   // 둘째 글 마지막 줄 밑
    else if (runs1[n2] && kuan.length * ks * gap <= runs1[n2].y1 - runs1[n2].y0) kPart = { str: kuan, x: runs1[n2].x + (cs1 - ks) * 0.3, y0: runs1[n2].y0 + (n2 ? cs1 * 0.8 : 0), cs: ks };
    else if (nMain) { const p = parts[nMain - 1]; kPart = { str: kuan, x: p.x - cs * 0.95, y0: p.y0 + cs, cs: ksFix || cs * kr }; }   // 칸이 없으면 본문 끝 줄 왼쪽 (예전과 같은 자리)
  }
  if (ksOnly) return kPart ? kPart.cs : 0;
  // 3. 쓰기 (글씨 캔버스 좌표로 sx 배). 흘림은 줄마다 실제 길이가 칸을 넘으면 같은 덩이의 글자를 같이 줄임
  const lp = Object.assign({}, prm, { layout: 'verse' });
  const write = (p, seed) => {
    const lq = p.gap ? Object.assign({}, lp, { gap: p.gap, sizeJit: lp.sizeJit + (p.sj || 0) }) : lp;
    const n = p.str.length, c = p.cs * sx, wc = c * (prm.colGap + 0.3) / (prm.size || 1), hc = c * (n * lq.gap + 0.3) / 0.92 / (prm.size || 1) * 1.6;
    const st = Calli.layoutText(p.str, wc, hc, lq, seed, '');
    const a = st.anchor, dx = p.x * sx - a.firstX, dy = p.y0 * sx - a.top;
    for (const q of st) q.pts = q.pts.map(pt => [pt[0] + dx, pt[1] + dy]);
    return { st: Array.from(st), end: a.textEnd + dy };
  };
  if (C.script === 'flow') for (const grp of [parts.slice(0, nMain), parts.slice(nMain)]) {
    let gk = 1;
    grp.forEach((p, j) => { const e = write(p, spec.seed + j * 17), len = (e.end - p.y0 * sx) / sx; if (len > p.room && len > 0) gk = Math.min(gk, p.room / len); });
    if (gk < 1) for (const p of grp) p.cs *= Math.max(0.6, gk);
  }
  const tS = []; let lastP = null, textEnd = 0;
  parts.forEach((p, j) => { const e = write(p, spec.seed + j * 17); tS.push(...e.st); lastP = p; textEnd = e.end; });
  base.text = tS.length ? { strokes: tS, an: { x: lastP.x * sx, y: textEnd, cs: cs * sx } } : null;
  if (kPart) { const e = write(kPart, spec.seed + parts.length * 17); base.kuan = { strokes: e.st, an: { x: kPart.x * sx, y: e.end, cs: kPart.cs * sx } }; }
  Object.assign(C, { kcs: +(kPart ? kPart.cs / (m * WRAP.csMax[fmt]) : 0).toFixed(3), fitK: 1, wcs: +(cs * sx).toFixed(1), wcs1: +(cs1 * sx).toFixed(1), wcols: nMain, wcols2: parts.length - nMain, wsecond: !!body2 });
  return true;
}
// ───────────────────────── 그림 맞춤: 계획 값 → 글귀 점수 (영역 모드만) ─────────────────────────
// 글의 tags(rel·themes·elems·mood·season·fit)와 그림 계획(scene.plan)을 견줘 곱셈 가중치를 냄.
// 뽑기는 가중치에 비례한 추첨이라 늘 같은 글이 나오지 않음(우연성 유지).
const MATCH = {
  on: true,
  rel: { direct: 1, figurative: 0.45, none: 0.12 },           // 난과의 관계
  fit: { 1: 0.3, 2: 1, 3: 1.9 },                               // 묵란 화제로 어울리는 정도
  rockBig: 3, rockSmall: 2, noRock: 0.3,                        // 바위가 있으면 石 글 가산, 없는데 石 을 말하면 감산
  hang: 3.5, noHang: 0.5, hangValley: 1.6,                      // 현애·매달림 ↔ 懸崖, 골짜기
  wind: 1.6, leanLo: 0.55, leanHi: 0.85,                        // 바람(0..1: 바람 띠·잎 쏠림·바람 슬라이더) → 風 글 가산. 쏠림 leanLo~leanHi 를 0~1 로
  manyFlowers: 4, flower: 1.5, noFlower: 0.6,                   // 꽃 수
  bare: 1.8, bareLone: 1.3, scatter: 1.4, mass: 1.3,            // 단출한 포기 ↔ 君子·孤高, 흩은 포기 ↔ 幽谷·隱逸, 덩이 ↔ 高潔
  bamboo: 0.6, pot: 0.7, grief: 0.7,                            // 그림에 없는 대·화분, 애도·비분
  flow: 1.25, kai: 1.2, silk: 1.15, paper: 1.15,                // 서체·바탕과 어조
  season: 1.35, seasonOff: 0.7, seasonNear: 0.9,                // 관지 날짜(오늘)의 계절과 글의 계절
};
const SEASON_OF_MONTH = ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'];   // 양력 달 → 계절 (관지 날짜와 대략)
const OPP = { 春: '秋', 秋: '春', 夏: '冬', 冬: '夏' };
// 계획에서 글과 견줄 값만 뽑음 (그림 엔진은 읽기만)
function planFeatures(sc, W, H) {
  const p = sc.plan || {}, cl = p.clumps || [], card = p.card || {}, rocks = sc.rocks || [];
  const arch = card.arch || (typeof card.rock === 'string' ? card.rock : '') || 'none';
  const A = window.Region && Region.ARCH ? Region.ARCH[arch] : null;
  const rockArea = rocks.reduce((a, rk) => a + (rk.bb ? rk.bb.w * rk.bb.h : 0), 0) / (W * H);
  const leaves = sc.leaves || [];
  const flowers = leaves.filter(l => l.role === 'stalk').length;
  const nLeaf = leaves.filter(l => !/^(stalk|bract|petal|dot|sheath)$/.test(l.role)).length;
  const windBand = cl.some(c => c.part === 'wind');
  // 잎 쏠림: 잎(꽃·꽃대·잎집 뺌)의 밑동→끝 가로 변위 합 / 길이 합. 한쪽으로 휩쓸릴수록 1 에 가까움
  let sx = 0, sl = 0;
  if (typeof leafPath === 'function') {
    const N = 12, xs = new Float32Array(N + 1), ys = new Float32Array(N + 1);
    for (const lf of leaves) if (!/^(stalk|bract|petal|dot|sheath)$/.test(lf.role)) {
      try { leafPath(lf, N, xs, ys, null, true); } catch (e) { continue; }
      const dx = xs[N] - xs[0], dy = ys[N] - ys[0]; if (Number.isFinite(dx) && Number.isFinite(dy)) { sx += dx; sl += Math.hypot(dx, dy); }
    }
  }
  const lean = sl ? Math.abs(sx) / sl : 0;
  const Pw = typeof P !== 'undefined' && P.windOn ? +P.wind || 0 : 0;   // 바람 세기 슬라이더(움직임). 기본 0.45 는 0 으로 봄
  const wind = clamp((windBand ? 0.85 : 0) + clamp((lean - MATCH.leanLo) / (MATCH.leanHi - MATCH.leanLo), 0, 1) * 0.8 + clamp((Pw - 0.45) / 0.6, 0, 1) * 0.5, 0, 1);
  const pt = p.text || {};
  const d = new Date(), dp = window.Calli && Calli.dateParts ? Calli.dateParts(d) : null;   // 관지 날짜와 같은 계절 (절기 기준)
  return {
    region: p.region || 'default', card: card.id || '', arch, rock: rocks.length > 0, rockBig: rocks.length > 0 && (A ? !!A.big : rockArea > 0.1), rockArea: +rockArea.toFixed(3),
    hang: card.id === 'C' || arch === 'E' || cl.some(c => c.habit === 'hang'),
    wind: +wind.toFixed(2), lean: +lean.toFixed(2), windBand, flowers, nLeaf, nClump: cl.length,
    scatter: cl.some(c => c.part === 'scatter'), mass: cl.some(c => c.part === 'mass'),
    bare: !rocks.length && cl.filter(c => !c.sub).length <= 1 && nLeaf <= 9,
    script: pt.script || 'kai', cap: (pt.outline || []).reduce((a, q) => a + q.n, 0), paper: sc.paper || p.paper || 'silk',
    season: (Inscribe.seasonOverride ?? (dp && dp.season) ?? SEASON_OF_MONTH[d.getMonth()]),
  };
}
// 글 하나의 점수: { w: 곱셈 가중치, why: 적용된 규칙 }
function matchScore(t, f) {
  const g = t.tags, M = MATCH, why = [];
  let w = (M.rel[g.rel] ?? 1) * (M.fit[g.fit] ?? 1);
  const th = new Set(g.themes || []), el = new Set(g.elems || []);
  const mul = (k, name) => { w *= k; why.push(name + '×' + k); };
  const rockT = th.has('石') || el.has('石');
  if (f.rock && rockT) mul(f.rockBig ? M.rockBig : M.rockSmall, '石');
  else if (!f.rock && rockT) mul(M.noRock, '石없음');
  if (th.has('懸崖')) mul(f.hang ? M.hang : M.noHang, f.hang ? '懸崖' : '懸崖없음');
  if (f.hang && (th.has('幽谷') || el.has('谷'))) mul(M.hangValley, '谷');
  if (f.wind >= 0.3 && (th.has('風') || el.has('風'))) mul(+(1 + (M.wind - 1) * f.wind * 1.6).toFixed(2), '風');
  if (f.flowers >= M.manyFlowers) { if (th.has('香')) mul(M.flower, '香'); if (el.has('花')) mul(M.flower, '花'); }
  else if (f.flowers === 0 && el.has('花')) mul(M.noFlower, '꽃없음');
  if (f.bare) { if (th.has('君子')) mul(M.bare, '君子'); if (th.has('隱逸') || th.has('幽谷')) mul(M.bareLone, '孤'); }
  if (f.scatter && (th.has('幽谷') || th.has('隱逸'))) mul(M.scatter, '흩은포기');
  if (f.mass && (th.has('君子') || g.mood === '高潔')) mul(M.mass, '덩이');
  if (th.has('竹') || el.has('竹')) mul(M.bamboo, '竹없음');
  if (th.has('盆栽')) mul(M.pot, '화분');
  if (g.mood === '悲慨') mul(M.grief, '悲慨');
  if (f.script === 'flow') { if (th.has('畫筆') || g.mood === '諧謔' || g.mood === '高潔') mul(M.flow, '흘림'); }
  else if (g.mood === '淡靜') mul(M.kai, '해서');
  if (f.paper === 'silk' && g.mood === '淡靜') mul(M.silk, '비단');
  if (f.paper === 'paper' && (g.mood === '高潔' || th.has('畫筆'))) mul(M.paper, '종이');
  if (g.season && f.season) mul(g.season === f.season ? M.season : OPP[f.season] === g.season ? M.seasonOff : M.seasonNear, '계절' + g.season);
  return { w, why };
}
// 윤곽의 줄마다 글자를 나눔. 해서: 시구가 한 줄에 들어가면 시구마다 한 줄, 아니면 이어 씀. 흘림: 이어 쓰되 줄 길이를 들쭉날쭉하게
//  mode(패널 '배치', spec.text.flow): 'auto' 위 규칙 / 'verse' 시구마다 한 줄(흘림이어도) / 'flow' 시구를 무시하고 줄을 끝까지 채움(들쭉날쭉 없음)
function pourCols(text, outline, script, irr, seed, mode = 'auto') {
  const r = mulberry32(seed), lines = text.split('/').filter(Boolean), all = lines.join('');
  const fitsVerse = lines.length <= outline.length && lines.every((l, i) => l.length <= outline[i].n);
  if (mode === 'verse' && fitsVerse) return lines.slice();
  if (mode === 'verse' && lines.length <= outline.length) {              // 줄이 칸보다 긴 줄만 (칸 수대로) 쪼개 담음. 줄 경계는 그대로, 다 못 담으면 아래로
    const o = []; let j = 0;
    for (const l of lines) { const n = Math.max(1, (outline[j] || outline[outline.length - 1]).n), k = Math.ceil(l.length / n), sz = Math.ceil(l.length / k); for (let a = 0; a < l.length; a += sz) { o.push(l.slice(a, a + sz)); j++; } }
    if (o.length <= outline.length) return o;
  }
  if (mode === 'auto' && script !== 'flow' && fitsVerse) return lines.slice();
  if (mode === 'flow') irr = 0;
  const cols = []; let i = 0;
  for (let j = 0; j < outline.length && i < all.length; j++) {
    const left = all.length - i, restCap = outline.slice(j + 1).reduce((a, q) => a + q.n, 0);
    let n = Math.min(outline[j].n, left);
    if (irr && n > 3) n -= Math.floor(r() * irr * n * 0.6);              // 흘림: 줄을 일찍 끊어 줄 길이가 들쭉날쭉
    n = Math.max(n, left - restCap, 1);                                  // 뒤 줄에 다 못 담으면 이 줄을 채움
    cols.push(all.slice(i, i + n)); i += n;
  }
  if (i < all.length) cols[cols.length - 1] += all.slice(i);           // (넘침: fitOutline 이 칸을 늘려 생기지 않게 함)
  return cols;
}
// 글이 윤곽의 칸보다 길면(더 길게·길이 고르기·직접 쓰기) 윤곽 전체를 고르게 줄여 칸을 늘림.
// 예전에는 남는 글자가 첫 줄에 몰려 그 줄만 40자를 넘었고, 한 줄 글씨 층이 그 줄을 두 줄로 접으며 글자를 작게 썼음(UI_report.md 7).
// 줄 간격·글자 크기를 같은 비율 k 로 줄이고, 원래 오른쪽 끝 줄~왼쪽 끝 줄 사이에 줄을 다시 깖. 줄 높이(위 끝·길이)는 가장 가까운 원래 줄을 따름
//  ok(cols): 맞음 판정을 따로 줄 때 ('시구마다 한 줄': 줄 수와 줄마다 길이)
function fitOutline(ol, need, cs, gap, colGap, ok, kOnly) {
  const cap = q => q.reduce((a, c) => a + c.n, 0), fits = ok || (q => cap(q) >= need);
  if (!ol.length || (!kOnly && fits(ol))) return { ol, cs, k: 1 };
  const xR = ol[0].x, xL = ol[ol.length - 1].x, d = ol.length > 1 ? Math.abs(xR - xL) / (ol.length - 1) : cs * colGap, dir = xL <= xR ? -1 : 1;
  let best = null;
  for (let k = kOnly || 0.97; k > 0.12; k *= 0.97) {
    const cs2 = cs * k, d2 = d * k, n = Math.floor(Math.abs(xR - xL) / d2 + 1e-6) + 1, cols = [];
    for (let j = 0; j < n; j++) {
      const x = xR + dir * j * d2;
      const q = ol.reduce((b, c) => (Math.abs(c.x - x) < Math.abs(b.x - x) ? c : b));
      cols.push({ x: +x.toFixed(1), y0: q.y0, n: Math.max(1, Math.floor(q.n * cs / cs2 + 1e-6)) });
    }
    best = { ol: cols, cs: cs2, k };
    if (kOnly || fits(cols)) break;
  }
  return best;
}

// ───────────────────────── 글씨 획 → 층 ─────────────────────────
// 화제(text)·관지(kuan)는 따로 획 목록(그림 좌표, 자동 배치 그대로)을 들고 있고, 그릴 때 변환(요소 → 묶음)을 얹어 따로 그림.
// 변환: 요소 E = { k, x, y } (사용자가 그 요소만 옮기고 키움), 묶음 G = spec.g (셋을 함께). 최종 = G(E(p)) = p·kE·kG + (tE·kG + tG)
// x, y 는 그림 폭·높이 비율로 저장 (화폭이 같으면 그대로 재현). 저장 파일에 없으면 { k:1, x:0, y:0 }
const base = { text: null, kuan: null };                     // { strokes, an } (an: 인장 자리용 끝점, 그림 좌표)
const ID = { k: 1, x: 0, y: 0 };
function xform(n, S = 1) {
  const c = ins(), W = c.width, H = c.height, g = (spec && spec.g) || ID, e = (spec && spec.el && spec.el[n]) || ID;
  return { k: e.k * g.k * S, tx: (e.x * W * g.k + g.x * W) * S, ty: (e.y * H * g.k + g.y * H) * S };
}
const mapPt = (m, x, y) => [x * m.k + m.tx, y * m.k + m.ty];
// 획 목록을 변환해 그 둘레만 한 캔버스로 그림 (Calli.renderStrokes 는 한 장을 돌려쓰므로 바로 옮겨 담음)
function renderT(strokes, m) {
  if (!strokes || !strokes.length) return null;
  const id = m.k === 1 && m.tx === 0 && m.ty === 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const tr = strokes.map(st => {
    const pts = id ? st.pts : st.pts.map(p => [p[0] * m.k + m.tx, p[1] * m.k + m.ty]), hw = id ? st.hw : st.hw.map(h => h * m.k);
    for (let i = 0; i < pts.length; i++) { const p = pts[i], h = hw[i] || 0; if (p[0] - h < x0) x0 = p[0] - h; if (p[0] + h > x1) x1 = p[0] + h; if (p[1] - h < y0) y0 = p[1] - h; if (p[1] + h > y1) y1 = p[1] + h; }
    return id ? st : Object.assign({}, st, { pts, hw, arcK: (st.arcK || 1) / m.k });   // 붓결 길이도 같은 비율 (키워도 같은 결)
  });
  if (!(x1 > x0)) return null;
  const ox = Math.floor(x0) - 4, oy = Math.floor(y0) - 4, w = Math.max(8, Math.ceil(x1 - ox) + 4), h = Math.max(8, Math.ceil(y1 - oy) + 4);
  const loc = tr.map(st => Object.assign({}, st, { pts: st.pts.map(p => [p[0] - ox, p[1] - oy]) }));
  const t = document.createElement('canvas'); t.width = w; t.height = h;
  t.getContext('2d').drawImage(Calli.renderStrokes(loc, w, h), 0, 0);
  return { c: t, x: ox, y: oy };
}
// ───── 화제 윤곽 늘리기·들쭉날쭉 (영역 계획만, REPORT2) ─────
// 그림 장면(scene0)의 먹 격자로 실제 빈 길이를 잼(orchid.js freeRun). 좌표는 글씨 캔버스(sx 배). 개발용 window.TF2_OFF 면 예전 그대로
function geoOf() {
  const sc = scene0;
  if (window.TF2_OFF || !sc || typeof freeRun !== 'function' || typeof cv === 'undefined' || !cv.width || !sc.plan || !sc.plan.region) return null;
  return { sc, pw: cv.width, ph: cv.height, sx: ins().width / cv.width };
}
const freeN = (g, x, y0, cs, gap, o) => freeRun(g.sc, g.pw, g.ph, x / g.sx, y0 / g.sx, cs / g.sx, Object.assign({ step: gap }, o));
// 윤곽 칸이 글보다 적으면: ① 줄을 아래로(원래 가장 긴 줄의 1.5배까지) 고르게 늘림 ② 같은 간격으로 옆(줄이 나아가는 쪽)에 줄을 더함 ③ 그래도 모자라면 빈 곳 끝까지
function growOutline(ol, need, cs, gap, colGap, g) {
  const cap = q => q.reduce((a, c) => a + c.n, 0);
  if (!g || !ol.length || cap(ol) >= need) return ol;
  const out = ol.map(q => ({ x: q.x, y0: q.y0, n: q.n, max: Math.max(q.n, freeN(g, q.x, q.y0, cs, gap)) }));
  const lim = Math.ceil(Math.max(...ol.map(q => q.n)) * 1.5);
  const grow = L => { let more = true; while (cap(out) < need && more) { more = false; for (const q of out) { if (cap(out) >= need) break; if (q.n < Math.min(q.max, L)) { q.n++; more = true; } } } };
  grow(lim);
  let d = ol.length > 1 ? (ol[ol.length - 1].x - ol[0].x) / (ol.length - 1) : -cs * colGap;
  if (Math.abs(d) < cs * 1.1) d = (d > 0 ? 1 : -1) * cs * colGap;
  const y0 = Math.min(...ol.map(q => q.y0));
  for (let k = 0; k < 16 && cap(out) < need; k++) {
    const x = out[out.length - 1].x + d, mx = freeN(g, x, y0, cs, gap);
    if (mx < 2) break;
    out.push({ x: +x.toFixed(1), y0, n: Math.min(mx, lim), max: mx });
  }
  grow(Infinity);
  return out;
}
// 글이 넘칠 때 글자 크기를 정함: 크기마다(1, 0.97, 0.97², …) 원래 윤곽을 그 크기로 다시 깔고(fitOutline 과 같은 줄 자리) 빈 곳으로 늘려 봄.
// 담기는 가장 큰 크기를 씀. 예전 fitOutline 은 원래 윤곽 안에서만 줄여, 옆·아래가 비어도 글자가 아주 작아졌음 (REPORT2 2)
function fitGrow(ol, need, cs, gap, colGap, g) {
  const cap = q => q.reduce((a, c) => a + c.n, 0);
  let best = null;
  for (let k = 1; k > 0.12; k *= 0.97) {
    const base = k === 1 ? ol : fitOutline(ol, Infinity, cs, gap, colGap, q => false, k).ol;
    const gr = growOutline(base, need, cs * k, gap, colGap, g);
    best = { ol: gr, cs: cs * k, k };
    if (cap(gr) >= need) break;
  }
  return best;
}
// 줄마다 위끝 높이·좌우 자리·글자 크기·글자 간격을 조금씩 달리함 (A 0..1. 흘림은 크기 리듬이 이미 있어 크기·간격 변화를 줄임).
// 첫 줄은 덩이 머리로 그대로 둠. 바뀐 길이가 그 줄의 빈 길이(room)를 넘지 않게 위끝 내림을 줄이고 그래도 넘으면 그 줄 글자를 줄임
function ragParts(parts, A, flow, seed, gap) {
  if (!(A > 0) || !parts.length) return;
  const r = mulberry32(seed >>> 0);
  parts.forEach((p, j) => {
    const t0 = j ? p.cs * A * 0.45 * r() : 0, dx = p.cs * A * 0.07 * (r() * 2 - 1);
    const kc = 1 + A * (flow ? 0.03 : 0.07) * (r() * 2 - 1), kg = 1 + A * (flow ? 0.015 : 0.05) * (r() * 2 - 1);
    let cs = p.cs * kc, t = t0;
    const len = () => p.str.length * cs * gap * kg;
    if (p.room != null) { if (len() + t > p.room) t = Math.max(0, p.room - len()); if (len() > p.room) cs *= p.room / len(); p.room -= t; }
    Object.assign(p, { y0: p.y0 + t, x: p.x + dx, cs, gap: gap * kg, sj: flow ? 0 : A * 0.1 });
  });
}
// ── 관지·인장이 화폭 밖으로 (사용자 2026-12-10 '관지·인장 잘림', 시드 310315·311323) ──
// 화제가 테두리에 붙은 채 윤곽 줄을 다 쓰면, 관지의 '다음 줄' 자리(마지막 줄 - 0.95cs)가 화폭 밖이었고 인장도 그 밑을 따라 잘렸음.
// 관지 줄이 화폭(freeRun 과 같은 0.015W 여백) 밖이면: ① 화제 줄 밑이 관지 + 인장만큼 실제로 비어 있는 줄(왼쪽 줄부터)
// ② 없으면 화제 덩이를 안쪽으로 밀어 관지 줄 자리를 만듦. 관지 줄이 화폭 안이면 예전 그대로. 난수를 쓰지 않음
const EDGE_M = 0.015;
function kuanInside(kp, parts, kuan, ks, gap, g) {
  const W = ins().width, H = ins().height, m = W * EDGE_M, half = ks * 0.6;          // half: 관지 줄 반폭 (글자 흔들림 여유)
  const inX = x => x - half >= m && x + half <= W - m;
  if (inX(kp.x)) return kp;
  const need = kuan.length * ks * gap + clamp(ks * 1.5, 0.026 * H, 0.07 * H) * 1.6;   // 관지 길이 + 인장(띄움·세로 인장 여유). 인장 크기는 buildText 와 같은 셈
  for (let j = parts.length - 1; j >= 0; j--) {
    const p = parts[j], y0 = p.y0 + p.str.length * p.cs * (p.gap || gap) + p.cs * 0.5;
    const room = g ? freeN(g, p.x, y0, ks, gap) * ks * gap : H * 0.97 - y0;
    if (inX(p.x) && y0 + need <= H * 0.97 && room >= need) return { str: kuan, x: p.x, y0, cs: ks };
  }
  const x = clamp(kp.x, m + half, W - m - half), dx = x - kp.x;
  for (const p of parts) p.x += dx;
  return Object.assign({}, kp, { x });
}
// 영역 계획: 윤곽(줄 목록)대로 줄마다 Calli.layoutText(한 줄)로 씀. 관지는 마지막 줄 아래(자리가 있으면) 또는 다음 줄
function layoutCard(body, kuan) {
  const C = spec.card, prm = spec.prm, kr = prm.kuanRatio;
  const need = body.replace(/\//g, '').length + (kuan && C.outline.length <= 1 ? Math.ceil(kuan.length * kr) + 1 : 0);
  // 배치 '시구마다 한 줄'(verse): 시구 수만큼 줄이 있고 줄마다 그 시구가 들어가게 윤곽을 줄임 (예전에는 카드 배치가 spec.text.flow 를 읽지 않아 바꿔도 그대로였음)
  const mode = userSplit() ? 'verse' : spec.text.flow || 'auto', verses = body.split('/').filter(Boolean), kLine = kuan && C.outline.length <= 1 ? 1 : 0;
  const okV = mode === 'verse' && verses.length > 1 ? q => q.length >= verses.length + kLine && verses.every((l, i) => l.length <= q[i].n) : null;
  // 글이 윤곽보다 길면 먼저 같은 글자 크기로 줄을 아래로 늘리고 옆에 줄을 더함(실제 빈 곳만). 그래도 모자랄 때만 fitOutline 이 글자를 줄임 (REPORT2 2)
  const g = geoOf();
  // 줄 간격 슬라이더 (UI5): 윤곽 줄 자리는 계획이 정하므로, 사양을 지을 때의 줄 간격(colGap0) 대비 바뀐 비율만큼 첫 줄 기준으로 넓히고 좁힘. 옛 사양(colGap0 없음)·움직이지 않으면 그대로
  const cgK = C.colGap0 && prm.colGap ? prm.colGap / C.colGap0 : 1;
  const ol0 = cgK !== 1 && C.outline.length > 1 ? C.outline.map(q => Object.assign({}, q, { x: +(C.outline[0].x + (q.x - C.outline[0].x) * cgK).toFixed(1) })) : C.outline;
  // 화제 크기 슬라이더(calli.size, 사용자 2026-12-07): 크기 1 의 결과(b1)를 기준으로 목표 글자 크기 = size × b1.
  //  목표 이하의 고정 눈금(계획 글자 크기 × 1.01^j)에서 담기는 가장 큰 크기를 씀 → 실제 크기가 size 에 대해 단조(줄이면 줄고, 키우면 커지거나 그대로).
  //  예전에는 윤곽을 size 배로 깐 뒤 다시 줄여, 줄 수가 칸 수로 끊기는 경계(0.5 등)에서 튀고, 시구마다 한 줄이면 거의 안 바뀌었음
  const cap = q => q.reduce((a, c) => a + c.n, 0);
  const sz = prm.size > 0 ? prm.size : 1;
  const scaled = c => (c === C.cs ? ol0 : fitOutline(ol0, Infinity, C.cs, prm.gap, prm.colGap, null, c / C.cs).ol);   // 계획 윤곽을 c 크기로 다시 깖 (줄 자리 범위는 그대로)
  const layA = c => { const gr = g ? growOutline(scaled(c), need, c, prm.gap, prm.colGap, g) : scaled(c); return cap(gr) >= need ? gr : null; };
  // 시구마다 한 줄(직접 개행 포함): 줄마다 그 시구 길이만큼 실제 빈 곳(freeRun)이 있으면 담김. 윤곽 줄이 모자라면 같은 간격으로 옆에 줄을 더하고,
  //  첫 줄 자리가 막혔으면 한 줄 옆에서 시작해 봄. 예전에는 원래 윤곽 칸(줄 길이·줄 수) 안에서만 줄여 자동 배치보다 글자가 훨씬 작았음
  const needV = j => (j < verses.length ? verses[j].length : Math.ceil(kuan.length * kr) + 1);
  const layV = c => {
    const b = scaled(c), nv = verses.length + kLine;
    if (!g) return b.length >= nv && verses.every((l, j) => l.length <= b[j].n) ? b : null;
    let d = b.length > 1 ? (b[b.length - 1].x - b[0].x) / (b.length - 1) : -c * prm.colGap;
    if (Math.abs(d) < c * 1.1) d = (d > 0 ? 1 : -1) * c * prm.colGap;
    const yAt = x => (ol0.reduce((p, q) => (Math.abs(q.x - x) < Math.abs(p.x - x) ? q : p))).y0;   // 줄 위끝: 가장 가까운 원래 줄 (fitOutline 과 같음)
    const at = (x0, dd) => {                                             // 첫 줄을 x0 에 두고 dd 간격으로 nv(+관지 1) 줄
      const out = [];
      for (let j = 0; j <= nv; j++) {
        const x = +(x0 + j * dd).toFixed(1), y0 = yAt(x), n = freeN(g, x, y0, c, prm.gap);
        if (j < nv && n < needV(j)) return null;
        if (j < nv || n > 0) out.push({ x, y0, n });
      }
      return out;
    };
    // 계획한 첫 줄 자리부터, 막혔으면 좌우로 조금씩(글자 ¼) 옮겨 가며 가장 가까운 자리 (자리를 옆으로 넓힘).
    //  그래도 안 되면 줄 간격을 조금(0.94·0.88배까지) 좁혀 봄 — 글자를 줄이기 전에
    const st = c * 0.25, lim = Math.ceil(Math.abs(d) * nv / st);
    for (const f of [1, 0.94, 0.88]) {
      const dd = Math.sign(d) * Math.max(Math.abs(d) * f, c * 1.05);
      for (let i = 0; i <= lim; i++) for (const sg of i ? [1, -1] : [1]) { const o = at(b[0].x + sg * i * st, dd); if (o) return o; }
    }
    return null;
  };
  const lay0 = okV ? layV : layA, G = Math.log(1.01);
  let lay = c => { const o = lay0(c); return o ? { ol: o } : null; };
  const gridFit = (hi, lo) => {                                           // hi 이하 눈금에서 위로부터, lo 보다 큰 것 중 담기는 첫 크기
    for (let j = Math.floor(Math.log(hi / C.cs) / G + 1e-9); ; j--) {
      const c = C.cs * Math.exp(j * G);
      if (c <= lo || c < C.cs * 0.12) return null;
      const o = lay(c); if (o) return { ol: o.ol, strs: o.strs, cs: c, k: c / C.cs };
    }
  };
  // 크기 1: 자동 배치는 예전 그대로(fitGrow·fitOutline). 시구마다 한 줄은 계획 크기 이하에서 담기는 가장 큰 크기
  let fit = !okV ? (g ? fitGrow(ol0, need, C.cs, prm.gap, prm.colGap, g) : fitOutline(ol0, need, C.cs, prm.gap, prm.colGap, null))
    : gridFit(C.cs, 0) || fitOutline(ol0, need, C.cs, prm.gap, prm.colGap, okV);
  const b1 = fit.cs, A = g ? (C.rag || 0) : 0, irrV = C.irrU ?? (C.irr || A * 0.2);   // A: 들쭉날쭉 정도 (영역 계획 사양에만 있음. 옛 사양·default 는 0) · irrU: 사용자가 정한 줄 길이 들쭉날쭉 (UI5)
  // 크기를 바꿔도 화제 덩이가 좌우로 오가지 않게 (사용자 2026-12-07 「슬라이더를 움직일 때마다 텍스트 위치가 좌우로 크게 왔다갔다」):
  //  ① 크기 1 의 배치(줄마다 같은 글자)를 그림 가장자리 쪽 끝(덩이가 왼쪽 절반이면 왼끝, 아니면 오른끝)을 축으로 c/b1 배 줄이고 늘려 봄 — 줄 나눔·자리가 그대로
  //  ② 그게 빈 곳에 안 담길 때만 다시 흘려 넣되(줄 길이가 바뀜), 줄 수가 크기 1 과 같고 같은 끝에 맞춰 옮긴 자리가 비어 있을 때만 씀 (줄 수가 바뀌면 덩이 폭이 크게 바뀌어 오가 보임)
  if (sz !== 1 && body) {
    const ol1 = fit.ol, strs1 = pourCols(body, ol1, C.script, irrV, C.rs, mode), u = Math.min(strs1.length, ol1.length);
    const edge = (o, n, c) => { const xs = o.slice(0, n).map(q => q.x); return left ? Math.min(...xs) - c / 2 : Math.max(...xs) + c / 2; };
    const xs1 = ol1.slice(0, u).map(q => q.x), left = (Math.min(...xs1) + Math.max(...xs1)) / 2 < ins().width / 2, Ax = edge(ol1, u, b1);
    const copyAt = c => {
      const k = c / b1, out = [];
      for (let j = 0; j <= u && ol1[j]; j++) {
        const q = ol1[j], x = +(Ax + (q.x - Ax) * k).toFixed(1), n = g ? freeN(g, x, q.y0, c, prm.gap) : Math.floor(q.n / k + 1e-6);
        if (j < u && n < strs1[j].length) return null;
        if (j < u || n > 0) out.push({ x, y0: q.y0, n });
      }
      return out;
    };
    const toEdge = (o, c) => {
      const st = pourCols(body, o, C.script, irrV, C.rs, mode), n = Math.min(st.length, o.length);
      if (n !== u) return null;
      const dx = Ax - edge(o, n, c), sh = o.map(q => ({ x: +(q.x + dx).toFixed(1), y0: q.y0, n: q.n }));
      return !g || sh.slice(0, n).every((q, j) => freeN(g, q.x, q.y0, c, prm.gap) >= st[j].length) ? sh : null;
    };
    lay = c => { const o = copyAt(c); if (o) return { ol: o, strs: strs1.slice(0, u) }; const r = lay0(c), e = r && toEdge(r, c); return e ? { ol: e } : null; };
  }
  if (sz < 1) fit = gridFit(sz * b1, 0) || { ol: scaled(sz * b1), cs: sz * b1, k: sz * b1 / C.cs };
  else if (sz > 1) fit = gridFit(sz * b1, b1 * 1.0001) || fit;
  const ol = fit.ol, cs = fit.cs;
  const strs = body ? fit.strs || pourCols(body, ol, C.script, irrV, C.rs, mode) : [];
  const parts = [];                                                      // { str, x(중심), y0, cs, room }
  strs.forEach((str, j) => parts.push({ str, x: ol[j].x, y0: ol[j].y0, cs, room: (g ? Math.max(ol[j].n, freeN(g, ol[j].x, ol[j].y0, cs, prm.gap)) : ol[j].n) * cs * prm.gap }));
  if (parts.length) C.bx = [+(Math.min(...parts.map(p => p.x)) - cs / 2).toFixed(1), +(Math.max(...parts.map(p => p.x)) + cs / 2).toFixed(1)];   // 진단용: 화제 덩이 좌우 끝
  ragParts(parts, A, C.script === 'flow', C.rs + 911, prm.gap);
  let kPart = null;
  if (kuan) {
    const ks = b1 * kr, last = parts[parts.length - 1], H = ins().height;   // 관지 크기는 화제 크기 슬라이더와 따로 (크기 1 의 화제 글자 기준)
    const endY = last ? last.y0 + last.str.length * cs * prm.gap : null;
    if (last && endY + cs * 0.5 + kuan.length * ks * prm.gap < Math.min(H * 0.97, (ol[parts.length - 1].y0 + ol[parts.length - 1].n * cs * prm.gap) + cs))
      kPart = { str: kuan, x: last.x, y0: endY + cs * 0.5, cs: ks };
    else {
      const j = parts.length, q = ol[j];
      kPart = q ? { str: kuan, x: q.x + cs * 0.3, y0: q.y0 + cs * (body ? 1.2 : 0), cs: ks } : { str: kuan, x: (last ? last.x : ol[0].x) - cs * 0.95, y0: (last ? last.y0 : ol[0].y0) + cs, cs: ks };
      kPart = kuanInside(kPart, parts, kuan, ks, prm.gap, g);
    }
  }
  // 한 줄 글씨 층: 배치는 'verse'(한 줄 그대로) — 'auto' 면 40자 넘는 줄을 두 줄로 접어 글자가 작아짐
  const lp = Object.assign({}, prm, { layout: 'verse' });
  // hc 를 넉넉히(×1.6) 줘서 흘림 글씨 층이 줄마다 따로 글자를 줄이지 않게 함(줄마다 크기 리듬 합이 달라 어떤 줄만 작아지던 것, UI_report.md 7)
  const write = (p, seed) => {
    const lq = p.gap ? Object.assign({}, lp, { gap: p.gap, sizeJit: lp.sizeJit + (p.sj || 0) }) : lp;
    const n = p.str.length, wc = p.cs * (prm.colGap + 0.3) / (prm.size || 1), hc = p.cs * (n * lq.gap + 0.3) / 0.92 / (prm.size || 1) * 1.6;
    const st = Calli.layoutText(p.str, wc, hc, lq, seed, '');
    const a = st.anchor, dx = p.x - a.firstX, dy = p.y0 - a.top;
    for (const q of st) q.pts = q.pts.map(pt => [pt[0] + dx, pt[1] + dy]);   // 새 배열로 옮김: 해서 遊絲가 획 끝 점을 함께 써서 제자리 이동이 두 번 되면 긴 직선이 생겼음 (UI3 7)
    return { st: Array.from(st), end: a.textEnd + dy };
  };
  // 대신 한 글 전체에 같은 비율: 줄마다 실제 길이를 재어 그 줄 칸(윤곽 n 글자 길이, 화면 아래 끝까지)을 넘는 만큼 모든 줄의 글자를 같이 줄임
  //  영역 계획(g)이면 칸 = 그 줄 밑으로 실제 비어 있는 길이(freeRun) — 윤곽 n 만 보던 때는 여백이 남아도 글자가 줄었음 (REPORT2 2)
  let gk = 1;
  if (C.script === 'flow' && parts.length) {
    const Hc = ins().height;
    parts.forEach((p, j) => { const w = write(p, spec.seed + j * 17), len = w.end - p.y0;
      const room = Math.min(g ? p.room : ol[j].n * cs * prm.gap, Hc * 0.97 - p.y0); if (len > room) gk = Math.min(gk, room / len); });
    if (gk < 1) for (const p of parts) p.cs = (g ? p.cs : cs) * Math.max(0.6, gk);
  }
  spec.card.fitG = +gk.toFixed(3);
  const tS = []; let lastX = 0, textEnd = 0;
  parts.forEach((p, j) => { const w = write(p, spec.seed + j * 17); tS.push(...w.st); lastX = p.x; textEnd = w.end; });
  base.text = tS.length ? { strokes: tS, an: { x: lastX, y: textEnd, cs } } : null;
  if (kPart) { const w = write(kPart, spec.seed + parts.length * 17); base.kuan = { strokes: w.st, an: { x: kPart.x, y: w.end, cs: kPart.cs } }; }
  spec.card.fitK = fit.k; spec.card.fitS = +(cs / C.cs).toFixed(3); spec.card.kcs = +(b1 * kr / C.cs).toFixed(3);   // fitS: 계획 글자 크기 대비 실제 배율                                              // 1 이 아니면 글이 칸보다 길어 고르게 줄였음
}
// 글 상자: 사용자가 정한 상자(옛 저장 파일)가 있으면 그대로, 없으면 빈 곳 안에서 글자 크기 상한까지 맞춤
function boxPx(body, kuan) {
  const c = ins(), W = c.width, H = c.height, prm = Object.assign({}, spec.prm, { layout: userSplit() ? 'verse' : spec.text.flow });   // 배치 방식 문자열은 prm.layout, 흘림 정도는 prm.flow(0..1, 글씨 층)
  const sz = prm.size > 0 ? prm.size : 1, kr = prm.kuanRatio || 0.55;
  // 화제 크기 슬라이더는 화제만: 관지는 크기 1 일 때의 크기로 (글씨 층은 관지를 화제 글자 × kuanRatio 로 쓰므로 그 비율을 되돌림)
  if (spec.box) return { x: spec.box.x * W, y: spec.box.y * H, w: spec.box.w * W, h: spec.box.h * H, prm: Object.assign(prm, { kuanRatio: kr / sz }) };
  const v = spec.void, vx = v.x * W, vy = v.y * H, vw = v.w * W, vh = v.h * H;
  const fit = Calli.columnsFor(body, vw, vh, Object.assign({}, prm, { size: 1 }), kuan);   // 빈 곳에 담기는 가장 큰 글자
  const onlyKuan = !kuan && spec.kuan.on && body === spec.kuan.str;
  // 크기 1: 상한(capCs)까지. size 배로 줄이고 키우되 빈 곳에 담기는 크기는 넘지 않음 (예전: 상한에 막혀 키워도 그대로, 관지도 같이 바뀜)
  const c1 = Math.min(fit.cs, (onlyKuan ? 0.032 : spec.capCs) * H), cT = onlyKuan ? c1 : Math.min(fit.cs, c1 * sz), k = cT / fit.cs;
  const w = Math.ceil(vw * k), h = Math.ceil(vh * k);
  return { x: spec.right ? vx + vw - w : vx, y: vy + (vh - h) * spec.drop, w, h, prm: Object.assign(prm, { size: 1, kuanRatio: kr * c1 / cT }) };
}
// 기존 배치(상자 안에 Calli.layoutText 한 번). 관지 획은 화제 획 뒤에 붙어 나오므로, 관지 자리에 빈 글자(' ')를 넣은 결과의 획 수로 가름
let boxDiag = null;
function layoutBox(text, kuanStr) {
  const body = text || kuanStr, kuan = text ? kuanStr : '';
  const b = boxPx(body, kuan), w = Math.max(8, Math.ceil(b.w)), h = Math.max(8, Math.ceil(b.h));
  const all = Calli.layoutText(body, w, h, b.prm, spec.seed, kuan), a = all.anchor;
  boxDiag = { cs: a.cs, ks: a.ks };                                     // 진단용 (화제·관지 글자 크기)
  const n0 = kuan ? Calli.layoutText(body, w, h, b.prm, spec.seed, ' ').length : all.length;
  for (const q of all) q.pts = q.pts.map(pt => [pt[0] + b.x, pt[1] + b.y]);
  const S = Array.from(all);
  if (!text) { base.kuan = { strokes: S, an: { x: b.x + a.lastX, y: b.y + a.textEnd, cs: a.cs } }; return a; }
  base.text = { strokes: S.slice(0, n0), an: { x: b.x + a.lastX, y: b.y + a.textEnd, cs: a.cs } };
  if (kuan && a.kuanX != null) base.kuan = { strokes: S.slice(n0), an: { x: b.x + a.kuanX, y: b.y + a.kuanEnd, cs: a.ks } };
  return a;
}
const curItem = () => spec && spec.text.id ? lib().find(t => t.id === spec.text.id) : null;
const userSplit = () => !!(spec && spec.text.on && /[\n\/]/.test(spec.text.custom.trim()));   // 직접 쓴 글에 줄바꿈·/ 가 있으면 그 자리에서 줄을 바꿈 (배치 '시구마다 한 줄'로 씀)
const textOf = () => { const custom = spec.text.custom.trim().replace(/\n+/g, '/'); return spec.text.on ? (custom || (curItem() || {}).text || '') : ''; };

// ───────────────────────── 그리기 ─────────────────────────
async function buildText() {
  const tok = ++token;
  base.text = base.kuan = null;
  if (!spec) { paint(); return; }
  const text = textOf(), kuan = spec.kuan.on ? spec.kuan.str : '';
  if (text || kuan) {
    const t2 = spec.card && spec.card.wrap ? [spec.card.wrap.second].concat(spec.card.wrap.alts || []).map(id => id && (lib().find(t => t.id === id) || {}).text || '').join('') : '';   // 글씨 속의 난: 작은 둘째 글(바꿔 쓸 글 포함) 글자도
    await Calli.loadChars(text + kuan + t2);
    if (tok !== token) return;
    if (spec.card && !spec.box) { if (!(spec.card.wrap && layoutWrap(text, kuan))) layoutCard(text, kuan); } else layoutBox(text, kuan);
    const an = (base.kuan || base.text || {}).an;
    if (!spec.seal.size && an) spec.seal.size = clamp(an.cs * 1.5 / ins().height, 0.026, spec.card ? 0.07 : 0.055);
  }
  renderLayers();
  buildSeal();
}
function renderLayers(which) {
  for (const n of ['text', 'kuan']) if (!which || which.includes(n)) layer[n] = base[n] ? renderT(base[n].strokes, xform(n)) : null;
}
function sealCanvas(S = 1) {
  const g = (spec && spec.g) || ID;
  const px = Math.max(12, Math.round((spec.seal.size || 0.035) * ins().height * g.k * S));
  return Seal.make(spec.seal.phrase || '香祖', px, Object.assign({}, spec.seal.opts, { kind: spec.seal.kind, shape: spec.seal.shape }), spec.seal.seed);
}
function buildSeal() {
  layer.seal = spec && spec.seal.on ? sealCanvas() : null;
  paint();
}
window.addEventListener('seal-fullfont', () => { if (spec) buildSeal(); });   // 부분 글꼴에 없는 글자용 전체 글꼴이 오면 다시 찍음
// 인장 자리(왼쪽 위, 그림 좌표): 사용자가 옮긴 자리가 있으면 거기, 없으면 관지(없으면 화제 마지막 줄) 끝 아래. 요소·묶음 변환을 따라감
function sealPos() {
  const c = ins(), W = c.width, H = c.height, s = layer.seal;
  if (spec.seal.pos) return { x: spec.seal.pos.x * W, y: spec.seal.pos.y * H };
  const n = base.kuan ? 'kuan' : base.text ? 'text' : null;
  if (!n) return { x: W * 0.85, y: H * 0.85 };
  const m = xform(n), an = base[n].an, [ax, ay] = mapPt(m, an.x, an.y), cs = (base.text || base[n]).an.cs * m.k;
  let x = ax - s.width / 2, y = ay + s.height * 0.3;
  if (y + s.height > H * 0.975) {
    // 밑이 모자라면 다음 줄(왼쪽) 자리로. 그 자리가 화폭 밖이면 반대쪽(오른쪽)으로 (사용자 2026-12-10 관지·인장 잘림)
    x = x - cs * 1.4 >= W * EDGE_M ? x - cs * 1.4 : x + cs * 1.4; y = Math.max(layer.text ? layer.text.y : 0, H * 0.975 - s.height);
  }
  // 화폭 안으로 (자동 자리만. 관지가 테두리에 붙어 인장이 관지보다 넓으면 반쯤 밖이었음)
  const e = W * EDGE_M;
  return { x: clamp(x, e, Math.max(e, W - e - s.width)), y: clamp(y, e, Math.max(e, H - e - s.height)) };
}
function paint() {
  const c = ins(); if (!c) return;
  const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
  rects.text = rects.kuan = rects.seal = null;
  if (!spec) { drawEditHints(); return; }
  const pv = drag && drag.pv;                                // 크기 바꾸는 중: 그려 둔 층을 늘려 미리 보여 줌 (놓으면 다시 씀)
  const put = (n, cnv, x, y) => {
    let w = cnv.width, h = cnv.height;
    if (pv && pv.items.includes(n)) { x = pv.F[0] + (x - pv.F[0]) * pv.s; y = pv.F[1] + (y - pv.F[1]) * pv.s; w *= pv.s; h *= pv.s; }
    g.drawImage(cnv, Math.round(x), Math.round(y), Math.round(w), Math.round(h)); rects[n] = [x, y, w, h];
  };
  if (layer.text) put('text', layer.text.c, layer.text.x, layer.text.y);
  if (layer.kuan) put('kuan', layer.kuan.c, layer.kuan.x, layer.kuan.y);
  if (layer.seal) { const p = sealPos(); put('seal', layer.seal, p.x, p.y); }
  drawEditHints();
  syncPanel();
  const it = curItem();
  const sameAsItem = !!(it && spec.text.custom.trim() && normText(spec.text.custom) === normText(it.text));   // 칸 글이 고른 글과 글자가 같으면 출전 유지
  { const src = spec.text.on ? (spec.text.custom.trim() && !sameAsItem ? I18N.t('ins.src.custom') : it ? it.src : '') : '';
    const a = document.getElementById('iSrc'), b = document.getElementById('insSrc');
    if (a) a.textContent = src ? I18N.t('ins.src', { src }) : ''; if (b) { b.textContent = src ? I18N.t('info.src', { src }) : ''; b.title = b.textContent; } }
  Inscribe.last = { text: spec.text.on ? (spec.text.custom || (it ? it.text : '')).replace(/\//g, ' ') : '', src: spec.text.custom && !sameAsItem ? '직접 입력' : it ? it.src : '',
    kuan: spec.kuan.on ? spec.kuan.str : '', hand: spec.hand, seals: spec.seal.on ? [`${spec.seal.phrase}(${spec.seal.kind === 'bai' ? '백문' : '주문'})`] : [] };
}
// 고화질 저장용: 화제·관지·인장 층을 S배로 다시 그림 (획을 S배로 늘려 다시 쓰고, 인장도 S배 크기로 다시 찍음)
function renderHi(S) {
  const c = ins(), out = document.createElement('canvas'); out.width = c.width * S; out.height = c.height * S;
  if (!spec) return out;
  const g = out.getContext('2d');
  for (const n of ['text', 'kuan']) if (base[n]) { const L = renderT(base[n].strokes, xform(n, S)); if (L) g.drawImage(L.c, L.x, L.y); }
  if (layer.seal) { const p = sealPos(), sc = sealCanvas(S); g.drawImage(sc, Math.round(p.x * S), Math.round(p.y * S)); }
  return out;
}

// ───────────────────────── 그림이 새로 그려질 때 ─────────────────────────
async function compose(sc) {
  scene0 = sc;
  if (!libReady) libReady = Calli.loadTextLib();
  await libReady; await Seal.loadFont();
  if (panelBuilt && !$i('iItem').options.length) fillItems();   // 글 목록은 불러온 뒤에 채움
  const key = P.seed + '|' + O.mode + '|' + (P.region || '') + '|' + (P.card || '') + '|' + (sc.layout && sc.layout.format) + '|' + P.rockMode + '|' + (P.rockLay || '') + '|' + (P.plant || '') + (P.aspect > 0 ? '|a' + (+P.aspect).toFixed(3) : '');   // 화폭·바위(바위 배치)·난 배치가 바뀌면 화제 자리도 새로
  if (keepOnce && spec) { specKey = key; keepOnce = false; }        // 불러온 사양은 첫 그림에서 그대로 (옛 파일의 specKey 형식이 달라도)
  if (!spec || (key !== specKey && !O.lock)) { spec = newSpec(sc); specKey = key; sel = null; redoStack.length = 0; }
  if (sel && isPicSel(sel) && !(window.PicEdit && PicEdit.rectOf(sel.grp || sel.el))) sel = null;   // 새 장면에서 없어진 그림 요소
  if (O.mode === 'none') { spec.text.on = false; spec.kuan.on = false; spec.seal.on = false; }
  await buildText();
}

// ───────────────────────── 고르기·옮기기·크기 (그림 위) ─────────────────────────
// 선택 구조: 요소(item)와 묶음(group). 지금 요소는 화제(text)·관지(kuan)·인장(seal), 묶음은 셋을 합친 ins.
//  · 아무것도 고르지 않았을 때 요소를 누르면 그 요소가 든 묶음을 고름(예전처럼 셋이 함께 움직임·크기)
//  · 묶음을 고른 채 한 요소를 한 번 더 누르면(끌지 않고 떼면) 그 요소만 고름. 요소를 고른 채 다른 요소를 누르면 그 요소로
//  · 빈 곳을 누르면 선택을 풂. Esc: 요소 → 묶음 → 없음. Del: 고른 것을 지움. Ctrl+Z: 되돌리기(최근 20단계)
// 그림 요소(UI 2026-11-29, engine/orchid.js PicEdit): 꽃 'f<n>' · 포기 'c<i>' · 바위 'rk<j>' 와 묶음 포기 'c<i>'(꽃들) · 바위 묶음 'r<j>'(바위 + 그 위 포기).
//  itemObj/grpObj 가 ITEMS·GROUPS 에 없으면 PicEdit 에서 같은 꼴 { rect, move, scale, del } 를 만들어 줌. 글이 그림보다 먼저 맞음
let drag = null, hover = null, sel = null;               // sel: null | { grp: 'ins'|'c0'|'r1' } | { el: 'text'|'kuan'|'seal'|'f3'|'rk1' }
const undoStack = [], redoStack = [];
// 되돌리기 한 단계 = 화제 사양 + 그림 편집 (예전 단계는 사양만)
// 다시 하기(Ctrl+Shift+Z·Ctrl+Y, UI 2026-11-30): 되돌릴 때 지금 상태를 redoStack 에 쌓음. 새 편집(pushUndo)을 하면 비움
const snap = () => JSON.stringify({ s: spec, p: window.PicEdit ? PicEdit.get() : null, v: 2, ov: O.ov });   // ov: 고정(•) 표시도 함께 되돌림 (UI5)
let lastPush = { tag: '', t: 0 };
function pushUndo(s, tag = '') {
  undoStack.push(s || snap()); if (undoStack.length > 20) undoStack.shift();
  redoStack.length = 0; lastPush = { tag, t: performance.now() };
}
// 슬라이더처럼 잇달아 바뀌는 편집은 한 번 움직이는 동안(0.8초 안에 같은 것) 한 단계로
function pushUndoOnce(tag) { const now = performance.now(); if (lastPush.tag !== tag || now - lastPush.t > 800) pushUndo(null, tag); else { lastPush.t = now; redoStack.length = 0; } }
function restore(str) {
  const o = JSON.parse(str);
  if (o && o.v === 2) { spec = o.s; if (window.PicEdit) PicEdit.set(o.p); if (o.ov) O.ov = o.ov; } else spec = o;
  sel = null; lastPush = { tag: '', t: 0 }; buildText();
}
function undo() {
  if (!undoStack.length) { busyMsg(I18N.t('ins.undo.none')); return; }
  const cur = snap(), prev = undoStack.pop();
  redoStack.push(cur); if (redoStack.length > 20) redoStack.shift();
  restore(prev);
}
function redo() {
  if (!redoStack.length) { busyMsg(I18N.t('ins.redo.none')); return; }
  const cur = snap(), next = redoStack.pop();
  undoStack.push(cur); if (undoStack.length > 20) undoStack.shift();
  restore(next);
}
const isPicSel = s => !!(s && window.PicEdit && PicEdit.isPic(s.grp || s.el));
const picObj = id => ({ pic: true, rect: () => PicEdit.rectOf(id), move: (dx, dy) => PicEdit.move(id, dx, dy), scale: (s, F) => PicEdit.scale(id, s, F),
  del: () => PicEdit.del(id), redo: [], items: PicEdit.itemsOf(id) });
const itemObj = n => ITEMS[n] || (window.PicEdit && PicEdit.isPic(n) ? picObj(n) : null);
const grpObj = g => GROUPS[g] || (window.PicEdit && PicEdit.isPic(g) ? picObj(g) : null);
const rectN = n => (n in rects ? rects[n] : window.PicEdit && PicEdit.isPic(n) ? PicEdit.rectOf(n) : null);
const groupOfN = n => (!n ? null : n in rects ? 'ins' : window.PicEdit ? PicEdit.groupOf(n) : null);
const busyMsg = m => { const b = document.getElementById('busy'); if (b) { b.textContent = m; clearTimeout(busyMsg.t); busyMsg.t = setTimeout(() => { if (b.textContent === m) b.textContent = ''; }, 1800); } };
const dims = () => { const c = ins(); return [c.width, c.height]; };
const G = () => spec.g || (spec.g = { k: 1, x: 0, y: 0 });
const E = n => { spec.el = spec.el || {}; return spec.el[n] || (spec.el[n] = { k: 1, x: 0, y: 0 }); };
function sealTopLeft() { const p = sealPos(); return [p.x, p.y]; }
function elMove(n, dx, dy) {
  const [W, H] = dims(), g = G(), e = E(n); e.x += dx / (W * g.k); e.y += dy / (H * g.k);
  if (layer[n]) { layer[n].x += dx; layer[n].y += dy; }
}
function elScale(n, s, F) {
  const [W, H] = dims(), g = G(), e = E(n);
  e.x = (e.x * W * s + (g.x * W - F[0]) * (s - 1) / g.k) / W; e.y = (e.y * H * s + (g.y * H - F[1]) * (s - 1) / g.k) / H; e.k *= s;
}
const ITEMS = {
  text: { rect: () => rects.text, move: (dx, dy) => elMove('text', dx, dy), scale: (s, F) => elScale('text', s, F), redo: ['text'],
          del: () => { spec.text.on = false; } },
  kuan: { rect: () => rects.kuan, move: (dx, dy) => elMove('kuan', dx, dy), scale: (s, F) => elScale('kuan', s, F), redo: ['kuan'],
          del: () => { spec.kuan.on = false; } },
  seal: { rect: () => rects.seal,
          move: (dx, dy) => { const [W, H] = dims(), [x, y] = sealTopLeft(); spec.seal.pos = { x: (x + dx) / W, y: (y + dy) / H }; },
          scale: (s, F) => { const [W, H] = dims(), [x, y] = sealTopLeft(); spec.seal.size = (spec.seal.size || 0.035) * s; spec.seal.pos = { x: (F[0] + (x - F[0]) * s) / W, y: (F[1] + (y - F[1]) * s) / H }; },
          redo: ['seal'], del: () => { spec.seal.on = false; } },
};
const GROUPS = {
  ins: { items: ['text', 'kuan', 'seal'],
    move: (dx, dy) => { const [W, H] = dims(), g = G(); if (spec.seal.pos) { const [x, y] = sealTopLeft(); spec.seal.pos = { x: (x + dx) / W, y: (y + dy) / H }; }
      g.x += dx / W; g.y += dy / H; for (const n of ['text', 'kuan']) if (layer[n]) { layer[n].x += dx; layer[n].y += dy; } },
    scale: (s, F) => { const [W, H] = dims(), g = G();
      if (spec.seal.pos) { const [x, y] = sealTopLeft(); spec.seal.pos = { x: (F[0] + (x - F[0]) * s) / W, y: (F[1] + (y - F[1]) * s) / H }; }
      g.x = (F[0] + (g.x * W - F[0]) * s) / W; g.y = (F[1] + (g.y * H - F[1]) * s) / H; g.k *= s; },
    redo: ['text', 'kuan', 'seal'],
    del: () => { spec.text.on = false; spec.kuan.on = false; spec.seal.on = false; } },
};
const unionRect = list => {
  const rs = list.map(rectN).filter(Boolean); if (!rs.length) return null;
  const x0 = Math.min(...rs.map(r => r[0])), y0 = Math.min(...rs.map(r => r[1])), x1 = Math.max(...rs.map(r => r[0] + r[2])), y1 = Math.max(...rs.map(r => r[1] + r[3]));
  return [x0, y0, x1 - x0, y1 - y0];
};
const selItems = () => !sel ? [] : sel.grp ? grpObj(sel.grp).items : [sel.el];
const grpRect = g => (GROUPS[g] ? unionRect(GROUPS[g].items) : rectN(g));
const selRect = () => (!sel ? null : sel.grp ? grpRect(sel.grp) : rectN(sel.el));
const selObj = () => (!sel ? null : sel.grp ? grpObj(sel.grp) : itemObj(sel.el));
// 다 옮기거나 키운 뒤: 바뀐 층만 다시 씀
function redraw(list) {
  const tk = list.filter(n => n !== 'seal');
  if (tk.length) renderLayers(tk);
  if (list.includes('seal') || (sel && sel.grp)) buildSeal(); else paint();
}
function canvasPt(e) { const c = ins(), b = c.getBoundingClientRect(); return [(e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height]; }
const tolPx = () => { const c = ins(); return 10 * c.width / c.getBoundingClientRect().width; };
function hitItem(x, y) {
  const tol = tolPx(), inR = (r, p = 0) => r && x >= r[0] - p && x <= r[0] + r[2] + p && y >= r[1] - p && y <= r[1] + r[3] + p;
  for (const n of ['seal', 'kuan', 'text']) if (inR(rects[n], n === 'text' ? tol * 0.5 : tol * 0.3)) return n;   // 작은 것부터
  return window.PicEdit ? PicEdit.hit(x, y, tol * 0.8) : null;                                                   // 그림 요소
}
function hitHandle(x, y) {
  const r = selRect(); if (!r) return null;
  const tol = tolPx() * 1.5;
  for (const [cx, cy, k] of [[r[0], r[1], 'nw'], [r[0] + r[2], r[1], 'ne'], [r[0], r[1] + r[3], 'sw'], [r[0] + r[2], r[1] + r[3], 'se']])
    if (Math.abs(x - cx) < tol && Math.abs(y - cy) < tol) return { corner: k, F: [k.includes('w') ? r[0] + r[2] : r[0], k.includes('n') ? r[1] + r[3] : r[1]], P0: [cx, cy] };
  return null;
}
function drawEditHints() {
  if (typeof drawOverlay === 'function') drawOverlay();
  const ov = document.getElementById('ov'); if (!ov || !spec) return;
  const g = ov.getContext('2d'), s = ov.width / (ov.getBoundingClientRect().width || ov.width);
  g.save();
  const box = (r, col, dash, lw) => { if (!r) return; g.setLineDash(dash.map(d => d * s)); g.lineWidth = lw * s; g.strokeStyle = col; g.strokeRect(r[0], r[1], r[2], r[3]); };
  const corners = r => [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0], r[1] + r[3]], [r[0] + r[2], r[1] + r[3]]];
  const RED = 'rgba(184,64,47,0.9)', BLUE = 'rgba(52,120,200,0.95)', GREY = 'rgba(120,110,100,0.7)';
  if (!sel) {
    if (hover) box(grpRect(hover), 'rgba(184,64,47,0.6)', [6, 5], 1.2);
  } else if (sel.grp) {                                    // 묶음: 붉은 점선 + 네모 손잡이, 안의 요소는 회색 점선(따로 고를 수 있다는 표시)
    for (const n of selItems()) box(rectN(n), GREY, [2, 3], 1);
    const r = selRect(); box(r, RED, [6, 5], 1.5);
    if (r) { g.setLineDash([]); g.fillStyle = RED; for (const [cx, cy] of corners(r)) g.fillRect(cx - 4.5 * s, cy - 4.5 * s, 9 * s, 9 * s); }
  } else {                                                 // 요소: 묶음은 옅은 점선, 그 요소는 파란 실선 + 둥근 손잡이
    const gp = groupOfN(sel.el); if (gp && gp !== sel.el) box(grpRect(gp), 'rgba(184,64,47,0.35)', [6, 5], 1);
    const r = selRect(); box(r, BLUE, [], 1.6);
    if (r) { g.setLineDash([]); g.fillStyle = '#fff'; g.strokeStyle = BLUE; g.lineWidth = 1.6 * s;
      for (const [cx, cy] of corners(r)) { g.beginPath(); g.arc(cx, cy, 5 * s, 0, 7); g.fill(); g.stroke(); } }
  }
  g.restore();
}
let dragReady = false;
function setupDrag() {
  const ov = document.getElementById('ov'); if (!ov || dragReady) return; dragReady = true;
  ov.style.pointerEvents = 'auto';
  ov.addEventListener('pointermove', e => {
    const [x, y] = canvasPt(e);
    if (drag && e.pointerType === 'mouse' && !(e.buttons & 1)) end();   // 놓음(pointerup)을 놓친 끌기는 끝냄 (창 밖에서 놓았을 때 등)
    if (!drag) {
      const hh = hitHandle(x, y), it = hitItem(x, y);
      hover = it ? groupOfN(it) : null;
      ov.style.cursor = hh ? (hh.corner === 'nw' || hh.corner === 'se' ? 'nwse-resize' : 'nesw-resize') : it ? 'move' : 'default';
      drawEditHints(); return;
    }
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) < 3 * tolPx() / 10) return;
    if (!drag.moved) { drag.moved = true; pushUndo(drag.snap); }
    if (drag.kind === 'move') { drag.obj.move(dx, dy); drag.x = x; drag.y = y; paint(); }
    else {                                                   // 모서리: 맞은편 모서리를 고정하고 같은 비율로 (미리 보기)
      const F = drag.F, d0 = Math.hypot(drag.P0[0] - F[0], drag.P0[1] - F[1]) || 1;
      const sc = clamp(Math.hypot(x - F[0], y - F[1]) / d0, 0.15, 8);
      if (drag.obj.pic) { const s1 = sc / (drag.picS || 1); drag.obj.scale(s1, F); drag.picS = sc; paint(); }   // 그림 요소: 바로 다시 그림(뷰포트 변환이라 가벼움)
      else { drag.pv = { s: sc, F, items: selItems() }; paint(); }
    }
  });
  ov.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !spec) return;
    const ae = document.activeElement; if (ae && ae !== document.body && ae.blur) ae.blur();   // 패널 입력란에서 초점을 빼야 Del·Ctrl+Z 가 그림에 감
    const [x, y] = canvasPt(e), hh = hitHandle(x, y);
    const base0 = { x0: x, y0: y, x, y, snap: snap(), moved: false };
    if (hh && sel) { drag = Object.assign(base0, { kind: 'scale', obj: selObj(), F: hh.F, P0: hh.P0 }); }
    else {
      const it = hitItem(x, y), inSel = sel && sel.grp && (() => { const r = selRect(); return r && x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]; })();
      if (!it && !inSel) { if (sel) { sel = null; drawEditHints(); } return; }
      let pick = null;                                       // 떼었을 때(끌지 않았으면) 고를 요소
      const gOf = groupOfN(it), asSel = (g, n) => (g ? { grp: g } : { el: n });
      if (!it) { /* 고른 묶음 상자 안의 빈 곳: 그대로 끎 */ }
      else if (!sel) sel = asSel(gOf, it);                   // 처음 누르면 그 요소가 든 묶음
      else if (sel.grp) { if (gOf === sel.grp || (it === sel.grp)) pick = it !== sel.grp ? it : null; else sel = asSel(gOf, it); }   // 묶음에서 한 번 더 누르면 그 요소만
      else if (sel.el !== it) sel = groupOfN(sel.el) === gOf ? { el: it } : asSel(gOf, it);
      drag = Object.assign(base0, { kind: 'move', obj: selObj(), pick });
    }
    drawEditHints();
    ov.setPointerCapture(e.pointerId); e.preventDefault();
  });
  function end() {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === 'scale' && d.obj.pic) { paint(); return; }
    if (d.kind === 'scale' && d.pv) { d.obj.scale(d.pv.s, d.pv.F); redraw(d.obj.redo); return; }
    if (d.kind === 'move' && !d.moved && d.pick) sel = { el: d.pick };
    paint();
  }
  ov.addEventListener('pointerup', end); ov.addEventListener('pointercancel', end); ov.addEventListener('lostpointercapture', end);
  ov.addEventListener('pointerleave', () => { if (!drag) { hover = false; drawEditHints(); } });
  document.addEventListener('keydown', e => {
    const tg = e.target, typing = tg && (tg.tagName === 'TEXTAREA' || (tg.tagName === 'INPUT' && tg.type !== 'checkbox' && tg.type !== 'range') || tg.isContentEditable);
    if (typing || !spec) return;
    const k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && ((k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey))) { e.preventDefault(); redo(); return; }   // 다시 하기
    if (mod && !e.shiftKey && !e.altKey && k === 'z') { e.preventDefault(); undo(); return; }
    if (!sel) return;
    // m: 고른 그림 요소를 그 상자의 가운데 세로축 기준으로 좌우반전 (다시 누르면 제자리). 선택 상자(select)에 초점이 있으면 무시
    if (k === 'm' && !mod && !e.altKey && !(tg && tg.tagName === 'SELECT')) {
      e.preventDefault();
      const id = sel.grp || sel.el;
      if (window.PicEdit && PicEdit.isPic(id)) { const sn = snap(); if (PicEdit.mirror(id)) { pushUndo(sn); paint(); } }
      else busyMsg(I18N.t('ins.mirror.no'));                 // 화제·관지·인장: 글자가 뒤집히거나 읽는 순서(관지는 화제 왼쪽)가 깨져서 반전하지 않음
      return;
    }
    // 화살표: 고른 것을 화면 1px(Shift 10px)만큼 옮김. 내부 해상도로 환산. 잇달아 누르면 되돌리기 한 단계(pushUndoOnce). 선택 상자·슬라이더에 초점이 있으면 무시
    const AR = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (AR && !mod && !e.altKey && !(tg && (tg.tagName === 'SELECT' || (tg.tagName === 'INPUT' && tg.type === 'range')))) {
      e.preventDefault();
      const o = selObj(); if (!o) return;
      const c = ins(), px = c.width / (c.getBoundingClientRect().width || c.width), st = (e.shiftKey ? 10 : 1) * px;
      pushUndoOnce('nudge'); o.move(AR[0] * st, AR[1] * st); paint();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); pushUndo(); const o = selObj(); o.del(); sel = null; if (o.pic) paint(); else buildText(); }
    else if (e.key === 'Escape') { const g = sel.el ? groupOfN(sel.el) : null; sel = g && g !== sel.el ? { grp: g } : null; drawEditHints(); }
  });
}

// ───────────────────────── 편집 패널 ─────────────────────────
// 글씨 세부 (UI5, 2026-12-05): 화제·관지 글씨에 실제로 쓰이는 값을 묶음별로 (접는 묶음). id = '층.이름'
//  calli.* spec.prm (Calli 글씨 매개변수) · thread.* spec.prm.thread (획 잇는 실 거르기, 기본값 Calli.THREAD_DEFAULT 는 사용자가 보정해 정한 값 그대로)
//  card.* spec.card (영역 계획 사양만: 글줄 들쭉날쭉) · wrap.* spec.card.wrap ('글씨 속의 난'만: 작은 둘째 글) · seal.* spec.seal.opts (찍기)
//  [id, 최소, 최대, 눈금] 또는 [id, 'chk'] / [id, 'color']. 이름은 I18N 'calli.weight', 설명은 'calli.weight.d'
const CALLI_GROUPS = [
  ['layout', [['calli.gap', 0.85, 1.35, 0.01], ['calli.colGap', 1.0, 1.9, 0.01], ['calli.sizeJit', 0, 0.6, 0.01], ['calli.posJit', 0, 0.05, 0.001],
    ['calli.slant', -0.1, 0.25, 0.01], ['calli.rotJit', 0, 0.01, 0.0005]]],
  ['shape', [['calli.weight', 0.5, 1.6, 0.01], ['calli.contrast', -0.4, 0.8, 0.01], ['calli.endPress', 0, 1, 0.01], ['calli.wJit', 0, 0.8, 0.01], ['calli.wobble', 0, 1.2, 0.01]]],
  ['ink', [['calli.dark', 0.6, 1, 0.01], ['calli.inkStart', 0.8, 1.2, 0.01], ['calli.inkDecay', 0, 0.08, 0.001], ['calli.inkFloor', 0.55, 1, 0.01], ['calli.drain', 0, 0.7, 0.01],
    ['calli.dryStart', 0, 0.5, 0.01], ['calli.dryGrow', 0, 0.06, 0.001], ['calli.dryMax', 0, 0.8, 0.01]]],
  ['flow', [['calli.flow', 0, 1, 0.01]]],
  ['thread', [['calli.yousi', 0, 0.09, 0.001], ['thread.link', 'chk'], ['thread.cross', 'chk'], ['thread.dMin', 0, 0.2, 0.005], ['thread.dMax', 0.1, 0.8, 0.01],
    ['thread.angTol', 0, 90, 1], ['thread.smallLen', 0, 0.4, 0.01], ['thread.complexN', 1, 30, 1], ['thread.ovD', 0, 0.1, 0.002], ['thread.ovAng', 0, 60, 1], ['thread.ovFrac', 0, 1, 0.01]]],
  ['rag', [['card.rag', 0, 2, 0.01], ['card.irr', 0, 1, 0.01]]],
  ['wrap', [['wrap.on', 'chk'], ['wrap.k1', 0.4, 0.9, 0.01], ['wrap.f0', 0.3, 1, 0.01]]],
];
const TEXT_GROUPS = [['textsize', [['calli.size', 0.5, 1.6, 0.01]]]];   // 화제 크기: 글귀 칸 '배치' 아래. 화제만 바꿈(관지·인장은 따로) (사용자 2026-12-07)
const KUAN_GROUPS =[['kuan', [['calli.kuanRatio', 0.4, 0.8, 0.01]]]];   // 관지 크기: 관지 칸에 바로 (사용자 2026-12-05)
const SEAL_GROUPS = [
  ['vary', [['seal.vary', 0, 1, 0.01]]],
  ['carve', [['seal.weight', -0.6, 0.6, 0.01], ['seal.border', 0.02, 0.1, 0.002], ['seal.gap', 0, 0.12, 0.002]]],
  ['press', [['seal.tilt', 0, 0.05, 0.001], ['seal.tiltP', 0, 1, 0.01], ['seal.pNoise', 0, 1, 0.01], ['seal.pScale', 0.05, 1, 0.01]]],
  ['ink', [['seal.color', 'color'], ['seal.alpha', 0.5, 1, 0.01], ['seal.film', 0, 1.2, 0.01], ['seal.filmScale', 0.02, 0.3, 0.005], ['seal.fine', 0, 1, 0.01], ['seal.fineScale', 0.01, 0.1, 0.002],
    ['seal.halo', 0, 0.5, 0.01], ['seal.densVar', 0, 0.8, 0.01]]],
  ['paper', [['seal.t0', 0.2, 1.2, 0.01], ['seal.soft', 0.02, 0.6, 0.01], ['seal.fiber', 0, 1.2, 0.01], ['seal.fiberScale', 0.2, 2, 0.01],
    ['seal.grain', 0, 1, 0.01], ['seal.grainScale', 0.1, 1.2, 0.01], ['seal.pin', 0, 1, 0.01]]],
  ['chip', [['seal.chips', 0, 16, 1], ['seal.chipSize', 0, 0.12, 0.002], ['seal.chipEdge', 0, 1, 0.01]]],
];
// 값 읽기·쓰기 (사양 s 기준. 고정값을 새 사양에 덮을 때도 같은 함수)
const lay = id => id.slice(0, id.indexOf('.')), nm = id => id.slice(id.indexOf('.') + 1);
function advGet(s, id) {
  const k = nm(id), C = s.card;
  switch (lay(id)) {
    case 'calli': { const v = s.prm[k]; return k === 'flow' ? (typeof v === 'number' ? v : 0) : (v ?? Calli.CALLI_DEFAULT[k]); }
    case 'thread': { const v = s.prm.thread && s.prm.thread[k]; return v ?? Calli.THREAD_DEFAULT[k]; }
    case 'card': if (!C) return 0;
      if (k === 'irr') return C.irrU ?? (C.irr || (C.wrap ? (C.rag ?? 1) * 0.25 : (C.rag || 0) * 0.2));   // layoutCard·layoutWrap 이 실제로 쓰는 값
      return C[k] ?? 0;
    case 'wrap': { const w = C && C.wrap; if (!w) return k === 'on' ? false : 0; return k === 'on' ? !!(w.second && !w.no2) : w[k]; }
    case 'seal': { const v = s.seal.opts[k]; return v !== undefined ? v : Seal.DEFAULT[k]; }
  }
}
function advSet(s, id, v) {
  const k = nm(id), C = s.card;
  switch (lay(id)) {
    case 'calli': if (k === 'colGap' && C && C.colGap0 == null) C.colGap0 = s.prm.colGap;   // 옛 사양: 처음 움직일 때의 값을 기준으로
      s.prm[k] = v; break;
    case 'thread': s.prm.thread = Object.assign({}, s.prm.thread, { [k]: v }); break;
    case 'card': if (!C) return; if (k === 'irr') C.irrU = v; else C[k] = v; break;
    case 'wrap': { const w = C && C.wrap; if (!w) return;
      if (k !== 'on') { w[k] = v; break; }
      if (v && !w.second) pickSecond(s);
      w.no2 = !v;
      if (O.ov['wrap.f0'] == null) w.f0 = +(v && w.second ? (WRAP.mainFill[0] + WRAP.mainFill[1]) / 2 : (WRAP.soloFill[0] + WRAP.soloFill[1]) / 2).toFixed(3);   // 둘째 글이 있으면 본문이 덜 채움 (wrapSpec 과 같은 범위의 가운데)
      break; }
    case 'seal': s.seal.opts[k] = v; break;
  }
}
const advOn = (s, gid) => (gid === 'rag' ? !!(s && s.card) : gid === 'wrap' ? !!(s && s.card && s.card.wrap) : !!s);
const advApplies = (s, id) => advOn(s, lay(id) === 'card' ? 'rag' : lay(id) === 'wrap' ? 'wrap' : '');
// 작은 둘째 글을 켰는데 사양에 없으면 그림 맞춤으로 하나 고름 (wrapSpec 과 같은 후보: 10~40자, 바꿔 쓸 짧은 글 둘)
function pickSecond(s) {
  const w = s.card.wrap, feat = matchFeat(), fitOf = t => (t.tags && t.tags.fit) || 1, f = t => mw(t, feat);
  const p2 = lib().filter(t => t.kind !== 'long' && fitOf(t) >= 2 && lenOf(t) >= 10 && lenOf(t) <= 40 && t.id !== s.text.id);
  if (!p2.length) return;
  const sec = weightedPick(p2, f); w.second = sec.id; w.alts = [];
  for (let k = 0; k < 2; k++) {
    const lim = k ? 12 : Math.max(8, Math.floor(lenOf(sec) * 0.6));
    const p3 = lib().filter(t => t.kind !== 'long' && fitOf(t) >= 2 && lenOf(t) >= 6 && lenOf(t) <= lim && t.id !== s.text.id && t.id !== sec.id && !w.alts.includes(t.id));
    if (p3.length) w.alts.push(weightedPick(p3, f).id);
  }
}
// 새 사양: 자동 사양 위에 고정값(O.ov)을 덮음. colGap0: 줄 간격 슬라이더의 기준(고정값을 덮기 전, 양식·글씨체가 정한 값)
function newSpec(sc) {
  const s = autoSpec(sc);
  if (s.card) s.card.colGap0 = s.prm.colGap;
  for (const id in O.ov) if (advApplies(s, id)) advSet(s, id, O.ov[id]);
  return s;
}
// '모두 자동으로': 그 패널의 고정을 풀고 지금 그림의 자동 값(같은 시드로 다시 지은 사양)으로. 글씨체를 바꿨으면 그 글씨체 값
function advReset(which) {
  if (!spec) return;
  pushUndo();
  const isSeal = id => lay(id) === 'seal';
  for (const id in O.ov) if (which === 'seal' ? isSeal(id) : !isSeal(id)) delete O.ov[id];
  let fresh = null; try { fresh = scene0 ? autoSpec(scene0) : null; } catch (e) { fresh = null; }
  if (which === 'seal') spec.seal.opts = Object.assign({}, fresh ? fresh.seal.opts : {});
  else {
    spec.prm = Object.assign({}, fresh && fresh.hand === spec.hand ? fresh.prm : Object.assign({}, Calli.CALLI_DEFAULT, Calli.CALLI_PRESETS[spec.hand]));
    const C = spec.card, F = fresh && fresh.card;
    if (C) {
      C.colGap0 = spec.prm.colGap; delete C.irrU;
      if (F) C.rag = F.rag;
      if (C.wrap && F && F.wrap) { const w = C.wrap; w.k1 = F.wrap.k1; w.f0 = F.wrap.f0; delete w.no2;
        if (F.wrap.second !== spec.text.id) { w.second = F.wrap.second; w.alts = F.wrap.alts; } }
    }
  }
  if (which === 'seal') buildSeal(); else buildText();
}
let panelBuilt = false;
const $i = id => document.getElementById(id);
// 묶음별 접는 슬라이더 표. 움직이면 사양에 쓰고 고정(•). 이 그림에 쓰이지 않는 묶음(양식 아님·글씨 속의 난 아님)은 흐리게
function advRows(host, groups, gkey, onChange) {
  const shows = [];
  const hintOf = gid => (gid === 'rag' ? 'ins.adv.onlyRegion' : gid === 'wrap' ? 'ins.adv.onlyWrap' : null);
  groups.forEach(([gid, list], gi) => {
    const det = document.createElement('details'); if (!gi) det.open = true;
    const sm = document.createElement('summary'); sm.setAttribute('data-i18n', gkey + gid); sm.textContent = I18N.t(gkey + gid); det.appendChild(sm);
    const gh = I18N.has(gkey + gid + '.d') ? I18N.t(gkey + gid + '.d') : ''; if (gh) { const p = document.createElement('div'); p.className = 'hint'; p.setAttribute('data-i18n', gkey + gid + '.d'); p.textContent = gh; det.appendChild(p); }
    const na = document.createElement('div'); na.className = 'hint'; if (hintOf(gid)) { na.setAttribute('data-i18n', hintOf(gid)); na.textContent = I18N.t(hintOf(gid)); det.appendChild(na); }
    const rows = [];
    for (const [id, lo, hi, st] of list) {
      const row = document.createElement('div'); row.className = 'row'; const desc = I18N.has(id + '.d') ? I18N.t(id + '.d') : '';
      let inp, v, show;
      if (lo === 'chk') {
        row.className = 'chk'; row.innerHTML = `<input type="checkbox"><label><span></span> <span class="v"></span></label>`;
        inp = row.querySelector('input'); inp.id = 'adv_' + id.replace('.', '_'); row.querySelector('label').htmlFor = inp.id;
        v = row.querySelector('.v');
        show = () => { inp.checked = !!advGet(spec, id); v.textContent = O.ov[id] != null ? I18N.t('slider.fixed') : ''; };
        inp.onchange = () => { onChange(id, inp.checked); show(); };
      } else if (lo === 'color') {
        row.innerHTML = `<label><span></span><span class="v"></span><input type="color" style="width:44px;height:22px;padding:0;border:0;background:none"></label>`;
        inp = row.querySelector('input'); v = row.querySelector('.v');
        const hex = c => '#' + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
        show = () => { inp.value = hex(advGet(spec, id) || [176, 40, 32]); v.textContent = O.ov[id] != null ? I18N.t('slider.fixed') : ''; };
        inp.oninput = () => { const h = inp.value; onChange(id, [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))); show(); };
      } else {
        row.innerHTML = `<label><span></span><span class="v"></span></label><input type="range" min="${lo}" max="${hi}" step="${st}">`;
        inp = row.querySelector('input'); v = row.querySelector('.v');
        show = () => { const x = +advGet(spec, id); inp.value = x;
          v.textContent = x.toFixed(st < 0.01 ? 3 : st < 1 ? 2 : 0) + (O.ov[id] != null ? ' ' + I18N.t('slider.fixed') : ''); };
        inp.oninput = () => { onChange(id, +inp.value); show(); };
      }
      { const ls = row.querySelector('label span'); ls.setAttribute('data-i18n', id); ls.textContent = I18N.t(id);
        if (I18N.has(id + '.tip')) { const ic = document.createElement('span'); ic.className = 'info-i'; ic.tabIndex = 0; ic.textContent = ' ⓘ'; ic.setAttribute('data-i18n-title', id + '.tip'); ic.title = I18N.t(id + '.tip'); ls.after(ic); } }   // 정보 아이콘(사용자 2026-12-07: 화제 크기) if (desc) { row.setAttribute('data-i18n-title', id + '.d'); row.title = desc; }   // data-i18n*: 언어를 바꾸면 applyDom 이 다시 씀
      det.appendChild(row); rows.push({ inp, row, show });
    }
    host.appendChild(det);
    shows.push(() => { const ok = advOn(spec, gid); na.style.display = ok ? 'none' : ''; for (const q of rows) { q.inp.disabled = !ok; q.row.style.opacity = ok ? '' : '0.45'; if (ok) q.show(); } });
  });
  return () => { if (spec) shows.forEach(f => f()); };
}
let syncCalli = () => {}, syncSeal = () => {}, rebuildSoon = null;
const later = (fn, ms = 120) => { clearTimeout(rebuildSoon); rebuildSoon = setTimeout(fn, ms); };
const LENS = [10, 20, 30, 50, 80];
function buildPanel() {
  const host = $i('insPanel'); if (!host || panelBuilt) return; panelBuilt = true;
  host.innerHTML = `
    <div class="sub2"><div class="row"><b data-i18n="ins.all"></b></div>
      <div class="row"><label><span data-i18n="ins.mode"></span> <select id="iMode">${['auto', 'always', 'kuan', 'none'].map(k => `<option value="${k}" data-i18n="ins.mode.${k}"></option>`).join('')}</select></label></div>
      <div class="chk"><input type="checkbox" id="iLock"><label for="iLock" data-i18n="ins.lock"></label></div>
    </div>
    <div class="sub2"><div class="chk"><input type="checkbox" id="iText"><label for="iText"><b data-i18n="ins.text"></b></label></div>
      <div class="row"><select id="iItem"></select></div>
      <div class="hint" id="iSrc"></div>
      <div class="btns"><button id="iOther" data-i18n="ins.other"></button><button id="iShorter" data-i18n="ins.shorter"></button><button id="iLonger" data-i18n="ins.longer"></button></div>
      <div class="row"><label><span data-i18n="ins.len"></span> <select id="iLen"><option value="" data-i18n="ins.len.auto"></option>${LENS.map(n => `<option value="${n}" data-i18n="ins.len.${n}"></option>`).join('')}</select></label></div>
      <div class="hint" id="iLenNow"></div>
      <div class="row"><label><span data-i18n="ins.flow"></span> <select id="iFlow">${['auto', 'verse', 'flow'].map(k => `<option value="${k}" data-i18n="ins.flow.${k}"></option>`).join('')}</select></label></div>
      <div id="iSizeAdv"></div>
      <details><summary data-i18n="ins.custom"></summary><textarea id="iCustom" rows="3" data-i18n-ph="ins.custom.ph"></textarea><div class="hint" data-i18n="ins.custom.hint"></div><div class="btns"><button id="iCustomGo" data-i18n="ins.custom.go"></button><button id="iCustomClear" data-i18n="ins.custom.clear" data-i18n-title="ins.custom.clear.title"></button></div></details>
    </div>
    <div class="sub2"><div class="chk"><input type="checkbox" id="iKuan"><label for="iKuan"><b data-i18n="ins.kuan"></b></label><span class="info-i" tabindex="0" role="img" data-tipk="ins.kuan.info">ⓘ</span></div>
      <div class="row"><input id="iKuanStr" type="text"></div>
      <div class="btns"><button id="iKuanNew" data-i18n="ins.kuan.new"></button></div>
      <div id="iKuanAdv"></div>
    </div>
    <div class="sub2"><div class="chk"><input type="checkbox" id="iSeal"><label for="iSeal"><b data-i18n="ins.seal"></b></label></div>
      <div class="row"><label><span data-i18n="ins.seal.phrase"></span> <select id="iPhrase"></select></label></div>
      <div class="row"><input id="iPhraseCustom" type="text" data-i18n-ph="ins.seal.custom.ph"></div>
      <div class="row"><label><span data-i18n="ins.seal.kind"></span> <select id="iKind"><option value="bai" data-i18n="ins.seal.bai"></option><option value="zhu" data-i18n="ins.seal.zhu"></option></select></label></div>
      <div class="row"><label><span data-i18n="ins.seal.shape"></span> <select id="iShape">${['square', 'tall', 'oval'].map(k => `<option value="${k}" data-i18n="ins.seal.${k}"></option>`).join('')}</select></label></div>
      <div class="row"><label><span data-i18n="ins.seal.size"></span><span class="v" id="iSizeV"></span></label><input type="range" id="iSealSize" min="0.015" max="0.12" step="0.001"></div>
      <div class="btns"><button id="iRestamp" data-i18n="ins.seal.restamp"></button><button id="iSealAuto" data-i18n="ins.seal.auto"></button></div>
      <details><summary data-i18n="ins.seal.adv"></summary><p class="hint" data-i18n="ins.adv.hint.seal"></p><div id="iSealAdv"></div><div class="btns"><button id="iSealReset" data-i18n="detail.reset"></button></div></details>
    </div>
    <div class="sub2"><div class="row"><label><b data-i18n="ins.hand"></b> <select id="iHand"></select></label></div>
      <div class="row"><label><span data-i18n="ins.scale"></span><span class="v" id="iScaleV"></span></label><input type="range" id="iScale" min="0.4" max="2.2" step="0.01" value="1"></div>
      <div class="btns"><button id="iAutoBox" data-i18n="ins.autoBox"></button><button id="iRegen" data-i18n="ins.regen"></button></div>
      <details><summary data-i18n="ins.calliAdv"></summary><p class="hint" data-i18n="ins.adv.hint"></p><div id="iCalliAdv"></div><div class="btns"><button id="iCalliReset" data-i18n="detail.reset"></button></div></details>
    </div>`;
  I18N.applyDom(host);
  for (const name in Calli.CALLI_PRESETS) { const o = document.createElement('option'); o.value = name; o.textContent = I18N.t('hand.' + name, { _: name }); $i('iHand').appendChild(o); }
  for (const p of Seal.PHRASES) { const o = document.createElement('option'); o.value = o.textContent = p; $i('iPhrase').appendChild(o); }
  fillItems();
  // 글씨·찍기 세부 (UI5): 움직인 값은 사양에 쓰고 O.ov 에 고정(•) → 새 그림에도. 바로 다시 그림(later), 되돌리기는 한 번 움직이는 동안 한 단계
  const advChange = (id, v) => { if (!spec) return; pushUndoOnce(id); advSet(spec, id, v); O.ov = Object.assign({}, O.ov, { [id]: v }); if (lay(id) === 'seal') later(buildSeal, 60); else later(buildText); };
  const syncC = advRows($i('iCalliAdv'), CALLI_GROUPS, 'ins.cg.', advChange);
  const syncK = advRows($i('iKuanAdv'), KUAN_GROUPS, 'ins.cg.', advChange);
  for (const det of [...$i('iKuanAdv').querySelectorAll('details')]) { for (const el of [...det.children]) if (el.tagName !== 'SUMMARY' && !(el.className === 'hint' && !el.textContent)) det.parentNode.insertBefore(el, det); det.remove(); }   // 묶음 머리 없이 슬라이더만
  const syncT = advRows($i('iSizeAdv'), TEXT_GROUPS, 'ins.cg.', advChange);
  for (const det of [...$i('iSizeAdv').querySelectorAll('details')]) { for (const el of [...det.children]) if (el.tagName !== 'SUMMARY' && !(el.className === 'hint' && !el.textContent)) det.parentNode.insertBefore(el, det); det.remove(); }
  syncCalli = () => { syncC(); syncK(); syncT(); };
  syncSeal = advRows($i('iSealAdv'), SEAL_GROUPS, 'ins.sg.', advChange);
  const on = (id, ev, fn) => $i(id).addEventListener(ev, fn);
  on('iCalliReset', 'click', () => advReset('calli')); on('iSealReset', 'click', () => advReset('seal'));
  on('iMode', 'change', () => { O.mode = $i('iMode').value; spec = null; regen(); });
  on('iLock', 'change', () => { O.lock = $i('iLock').checked; });
  on('iText', 'change', () => { pushUndo(); spec.text.on = $i('iText').checked; if (spec.text.on && !spec.text.id && !spec.text.custom) pickText(0); spec.box = null; buildText(); });
  on('iItem', 'change', () => { pushUndo(); setText($i('iItem').value); });
  on('iOther', 'click', () => pickText(0)); on('iShorter', 'click', () => pickText(-1)); on('iLonger', 'click', () => pickText(1));
  // 길이 (UI 2026-11-30): '자동'(spec.text.len 없음)이면 '다른 글'은 칸에 맞는 길이로, 길이를 정하면 '다른 글'도 그 길이 근처에서 그림 맞춤으로 고름
  on('iLen', 'change', () => { const v = +$i('iLen').value; if (v) pickLen(v); else { pushUndo(); spec.text.len = null; syncPanel(); } });
  on('iFlow', 'change', () => { pushUndo(); spec.text.flow = $i('iFlow').value; buildText(); });
  // 직접 쓰기 (UI 2026-11-30): 칸에 지금 글귀를 채워 둠(syncPanel). 사용자가 고치는 중(customDirty)이면 덮어쓰지 않음
  on('iCustom', 'input', () => { customDirty = normText($i('iCustom').value) !== normText(shownText()); syncCustomBtn(); });
  on('iCustomGo', 'click', () => {
    pushUndo(); spec.text.custom = $i('iCustom').value;   // 늘 칸에 보이는 행 구분 그대로 (출전은 고른 글과 글자가 같으면 paint 가 유지)
    spec.text.on = true; spec.box = null; customDirty = false; buildText(); });
  // 고른 글로 되돌리기: 직접 쓴 글(적용한 것·고치던 것)을 버리고 목록에서 고른 글로. 칸도 그 글로 다시 채움
  on('iCustomClear', 'click', () => { pushUndo(); spec.text.custom = ''; customDirty = false; spec.box = null; buildText(); });
  on('iKuan', 'change', () => { pushUndo(); spec.kuan.on = $i('iKuan').checked; buildText(); });
  on('iKuanStr', 'change', () => { pushUndo(); spec.kuan.str = $i('iKuanStr').value.trim(); spec.kuan.on = !!spec.kuan.str; buildText(); });
  on('iKuanNew', 'click', () => { pushUndo(); spec.kuan.str = Calli.makeKuan(Math.random, new Date(), spec.text.on); spec.kuan.on = true; buildText(); });
  on('iSeal', 'change', () => { pushUndo(); spec.seal.on = $i('iSeal').checked; buildSeal(); });
  on('iPhrase', 'change', () => { pushUndo(); spec.seal.phrase = $i('iPhrase').value; $i('iPhraseCustom').value = ''; buildSeal(); });
  on('iPhraseCustom', 'change', () => { const v = [...$i('iPhraseCustom').value.trim()].slice(0, 6).join(''); if (v) { pushUndo(); spec.seal.phrase = v; buildSeal(); } });
  on('iKind', 'change', () => { pushUndo(); spec.seal.kind = $i('iKind').value; buildSeal(); });
  on('iShape', 'change', () => { pushUndo(); spec.seal.shape = $i('iShape').value; buildSeal(); });
  on('iSealSize', 'input', () => { pushUndoOnce('sealSize'); spec.seal.size = +$i('iSealSize').value / ((spec.g || ID).k); $i('iSizeV').textContent = (+$i('iSealSize').value * 100).toFixed(1) + '%'; later(buildSeal, 60); });
  on('iRestamp', 'click', () => { pushUndo(); spec.seal.seed = (Math.random() * 1e6) | 0; buildSeal(); });
  on('iSealAuto', 'click', () => { pushUndo(); spec.seal.pos = null; paint(); });
  // 글씨체: 그 글씨체 값을 슬라이더에 싣고(글씨 쪽 고정 •를 풂), 슬라이더는 그 위에서 바꿈. 글줄 변화·관지 밖 값(card·wrap·seal)은 그대로
  on('iHand', 'change', () => { pushUndo(); spec.hand = $i('iHand').value; spec.prm = Object.assign({}, Calli.CALLI_DEFAULT, Calli.CALLI_PRESETS[spec.hand]);
    for (const id in O.ov) if (/^(calli|thread)\./.test(id)) delete O.ov[id];
    if (spec.card) spec.card.colGap0 = spec.prm.colGap; syncCalli(); buildText(); });
  on('iScale', 'input', () => {                            // 화제·관지·인장 묶음을 오른쪽 위 모서리 기준으로 같은 비율로 늘이고 줄임 (= 글자 크기)
    if (!spec) return; const r = unionRect(GROUPS.ins.items); if (!r) return;
    const k = +$i('iScale').value, s = k / G().k; if (Math.abs(s - 1) < 1e-4) return;
    if (!drag) { if (!on.scaleSnap) { pushUndo(); on.scaleSnap = true; } }
    GROUPS.ins.scale(s, [r[0] + r[2], r[1]]); $i('iScaleV').textContent = '×' + k.toFixed(2); later(() => { on.scaleSnap = false; redraw(GROUPS.ins.redo); }, 80);
  });
  on('iAutoBox', 'click', () => { pushUndo(); spec.box = null; spec.boxBase = null; spec.g = null; spec.el = null; spec.seal.pos = null; buildText(); });
  on('iRegen', 'click', () => { pushUndo(); spec = newSpec(scene0); sel = null; buildText(); });
}
function fillItems() {
  const sel = $i('iItem'); if (!sel) return; sel.innerHTML = '';
  const groups = [['ins.grp.orchid', t => t.orchid && t.kind !== 'long'], ['ins.grp.other', t => !t.orchid && t.kind !== 'long'], ['ins.grp.long', t => t.kind === 'long']];
  for (const [key, f] of groups) {
    const og = document.createElement('optgroup'); og.label = I18N.t(key); og.dataset.key = key;
    lib().filter(f).forEach(t => { const o = document.createElement('option'); o.value = t.id; const s = t.text.replace(/\//g, ' ');
      o.textContent = `${s.length > 22 ? s.slice(0, 22) + '…' : s} — ${t.src}`; og.appendChild(o); });
    sel.appendChild(og);
  }
}
// ── 글 고르기: 다른 글(0) / 더 짧게(-1) / 더 길게(+1) / 길이 고르기(pickLen)
// 영역 모드: 후보 안에서 그림 맞춤(matchScore) × 길이 맞춤에 비례해 뽑음. 기존(default): 난 관련 글을 먼저(예전과 같음).
// 같은 글이 바로 되풀이되지 않게 최근 8개(spec.text.hist)와 지금 글은 뺌 (후보가 그것뿐이면 뺀 것을 되살림)
function setText(id) {
  const h = spec.text.hist = (spec.text.hist || []).filter(x => x !== id);
  if (spec.text.id) h.push(spec.text.id); if (h.length > 8) h.splice(0, h.length - 8);
  spec.text.id = id; spec.text.custom = ''; spec.text.on = true; spec.box = null; spec.boxBase = null;
  buildText();
}
function matchFeat() {
  if (!(scene0 && scene0.plan && scene0.plan.region)) return null;
  const c = ins(); return planFeatures(scene0, c.width, c.height);
}
function weightedPick(pool, wf) {
  const w = pool.map(wf), sum = w.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return pool[Math.floor(Math.random() * pool.length)];
  let x = Math.random() * sum; for (let k = 0; k < pool.length; k++) { x -= w[k]; if (x <= 0) return pool[k]; }
  return pool[pool.length - 1];
}
const fresh = pool => { const h = new Set([...(spec.text.hist || []), spec.text.id]); const f = pool.filter(t => !h.has(t.id)); return f.length ? f : pool.filter(t => t.id !== spec.text.id); };
const mw = (t, feat) => (feat && MATCH.on && t.tags ? matchScore(t, feat).w : (t.orchid ? 3 : 1));
function roomOf() {                                         // 영역 모드에서 지금 윤곽이 담는 글자 수 (autoSpecCard 와 같은 셈)
  const C = spec.card; if (!C || !C.outline || !C.outline.length) return 0;
  const cap = C.outline.reduce((a, q) => a + q.n, 0), kuan = spec.kuan.on ? spec.kuan.str : '';
  return cap - (C.outline.length > 1 || !kuan ? 0 : Math.ceil(kuan.length * spec.prm.kuanRatio) + 1);
}
const bucketOf = n => (n >= 65 ? 80 : LENS.slice(0, 4).reduce((b, x) => (Math.abs(x - n) < Math.abs(b - n) ? x : b)));   // 글자 수 → 가장 가까운 길이 칸
function pickText(dir) {
  const L = lib(); if (!L.length || !spec) return;
  if (!dir && spec.text.len) return pickLen(spec.text.len);   // 길이를 정해 두었으면 '다른 글'도 그 길이 근처에서 (그림 맞춤)
  const cur = curItem(), n = cur ? lenOf(cur) : 20, feat = matchFeat();
  let pool, wf;
  if (!dir && feat) {                                         // 영역 모드 '다른 글': 칸에 맞는 길이 × 그림 맞춤
    const room = roomOf() || n;
    pool = fresh(L.filter(t => lenOf(t) <= room));
    wf = t => { const f = lenOf(t) / room; return (t.kind === 'long' ? 0.3 : 1) * (f >= 0.55 ? 2 + 2 * f : 0.3 + f) * mw(t, feat); };
  } else if (!dir) {
    pool = fresh(L);
    const pref = pool.filter(t => t.orchid); if (pref.length && Math.random() < 0.75) pool = pref;
    wf = () => 1;
  } else {
    pool = fresh(dir < 0 ? L.filter(t => lenOf(t) < n) : L.filter(t => lenOf(t) > n));
    pool.sort((a, b) => dir < 0 ? lenOf(b) - lenOf(a) : lenOf(a) - lenOf(b));
    pool = pool.slice(0, 8);
    if (feat) wf = t => mw(t, feat);
    else { const pref = pool.filter(t => t.orchid); if (pref.length && Math.random() < 0.75) pool = pref; wf = () => 1; }
  }
  if (!pool.length) return;
  pushUndo(); setText(weightedPick(pool, wf).id);
  if (dir && spec.text.len) { spec.text.len = bucketOf(lenOf(curItem() || { text: '' })); syncPanel(); }   // 정한 길이가 있으면 더 길게·짧게로 바뀐 길이를 따라감 (자동이면 자동 그대로)
}
// 길이 고르기: 목표 글자 수 근처(가까운 12개, 80 은 80자 이상) 가운데 그림 맞춤으로 (영역 아니면 난 관련 글 ×3)
function pickLen(target) {
  const L = lib(); if (!L.length || !spec) return;
  const feat = matchFeat();
  let pool = target >= 80 ? L.filter(t => lenOf(t) >= 80) : L.slice();
  pool = fresh(pool).sort((a, b) => Math.abs(lenOf(a) - target) - Math.abs(lenOf(b) - target)).slice(0, 12);
  pushUndo(); spec.text.len = target;
  if (!pool.length) { syncPanel(); return; }
  setText(weightedPick(pool, t => mw(t, feat) / (1 + Math.abs(lenOf(t) - target) / Math.max(4, target * 0.25))).id);
}
// 직접 쓰기 칸: 지금 그림에 쓰인 글(직접 쓴 글, 아니면 고른 글의 '/' 를 줄바꿈으로)
let customDirty = false;
const normText = v => String(v || '').replace(/\r/g, '').trim().replace(/\s*\n+\s*/g, '/').replace(/\/+/g, '/');
const shownText = () => (!spec || !spec.text.on ? '' : spec.text.custom ? spec.text.custom : ((curItem() || {}).text || '').replace(/\//g, '\n'));
function syncCustomBtn() { const b = $i('iCustomClear'); if (b && spec) b.disabled = !spec.text.custom && !customDirty; }
function syncPanel() {
  if (!panelBuilt || !spec) return;
  $i('iMode').value = O.mode; $i('iLock').checked = O.lock;
  $i('iText').checked = spec.text.on; if (spec.text.id) $i('iItem').value = spec.text.id; $i('iFlow').value = spec.text.flow;
  $i('iLen').value = spec.text.len ? String(spec.text.len) : '';
  if (!customDirty) { const v = shownText(), ta = $i('iCustom'); if (ta.value !== v) ta.value = v; }
  syncCustomBtn();
  const nowN = textOf().replace(/\//g, '').length; $i('iLenNow').textContent = nowN ? I18N.t('ins.len.now', { n: nowN }) : '';
  $i('iKuan').checked = spec.kuan.on; if (document.activeElement !== $i('iKuanStr')) $i('iKuanStr').value = spec.kuan.str;
  $i('iSeal').checked = spec.seal.on; if (Seal.PHRASES.includes(spec.seal.phrase)) $i('iPhrase').value = spec.seal.phrase;
  $i('iKind').value = spec.seal.kind; $i('iShape').value = spec.seal.shape;
  const gk = (spec.g || ID).k;
  if (spec.seal.size && document.activeElement !== $i('iSealSize')) { $i('iSealSize').value = spec.seal.size * gk; $i('iSizeV').textContent = (spec.seal.size * gk * 100).toFixed(1) + '%'; }
  $i('iHand').value = spec.hand; syncCalli(); syncSeal();
  if (document.activeElement !== $i('iScale')) { $i('iScale').value = gk; $i('iScaleV').textContent = '×' + gk.toFixed(2); }
}

// 언어를 바꿨을 때 (I18N.setLang → onLangChange): data-i18n 이 없는 글자(글씨체 이름·글 목록 묶음 이름·출전·지금 글자 수)를 다시 씀. 그림·사양은 그대로
function relabel() {
  if (!panelBuilt) return;
  for (const o of $i('iHand').options) o.textContent = I18N.t('hand.' + o.value, { _: o.value });
  for (const og of $i('iItem').querySelectorAll('optgroup')) if (og.dataset.key) og.label = I18N.t(og.dataset.key);
  if (spec) paint();                                         // 출전(iSrc·insSrc)·글자 수(syncPanel)
}
// 저장·불러오기용
function getState() { return spec ? JSON.parse(JSON.stringify({ spec, specKey, O })) : null; }
let keepOnce = false;
function setState(s) { if (!s) return; spec = s.spec; specKey = s.specKey; Object.assign(O, s.O); O.ov = (s.O && s.O.ov) || {}; sel = null; keepOnce = true; }   // 옛 파일에는 ov 가 없음 → 고정 없음

const Inscribe = window.Inscribe = { O, compose, last: null, dbg: { growOutline, fitGrow, fitOutline, geoOf, freeN, spec: () => spec, box: () => boxDiag }, getState, setState, paint, relabel, rebuild: () => buildText(), renderHi, undo, redo, stacks: () => [undoStack.length, redoStack.length],
  sel: { get: () => sel, set: v => { sel = v; drawEditHints(); }, ITEMS, GROUPS, rects: () => rects, rect: () => selRect(), hit: (x, y) => ({ handle: hitHandle(x, y), item: hitItem(x, y) }) },
  match: { MATCH, planFeatures, matchScore, autoSpec, pickText, pickLen, fitOutline },   // match: 그림 맞춤 손잡이·확인용
  // 그리기 애니메이션(engine/drawanim.js)용: 지금 보이는 화제·관지의 획(글씨 캔버스 좌표로 옮긴 것, 쓰는 차례)과 글자 크기, 인장 캔버스와 자리
  animParts() {
    if (!spec) return null;
    const one = n => {
      if (!base[n] || !layer[n]) return null;
      const m = xform(n);
      return { cs: (base[n].an && base[n].an.cs || 30) * m.k, strokes: base[n].strokes.map(st => Object.assign({}, st, { pts: st.pts.map(p => [p[0] * m.k + m.tx, p[1] * m.k + m.ty]), hw: st.hw.map(h => h * m.k), arcK: (st.arcK || 1) / m.k })) };
    };
    return { text: one('text'), kuan: one('kuan'), seal: layer.seal ? Object.assign({ c: layer.seal }, sealPos()) : null };
  } };
window.onSceneReady = sc => { buildPanel(); Inscribe.pending = compose(sc); };
window.addEventListener('DOMContentLoaded', () => { buildPanel(); setupDrag(); });
if (document.readyState !== 'loading') setTimeout(() => { buildPanel(); setupDrag(); });
})();
