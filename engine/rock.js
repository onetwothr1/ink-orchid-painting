/*
 * 바위·땅 엔진 (rock.js) — 묵란의 바위(테두리 절벽·옆 현애·위에서 내려온 혀·홀로 선 돌·낮은 돌·곁돌)와 땅(비탈·땅 점·풀포기)
 *
 * 형태: 실루엣 틀(자기 좌표 u: 붙은 쪽 0 → 열린 쪽 1, v: 아래 0 → 위 1) → 화면 상자에 놓음 → 기울임 →
 *       요청한 높이에 턱(ledges) 끼우기 → 변 길이에 비례한 프랙탈 변위로 거칠게.
 * 필법: 윤곽 · 태점 · 면 · 질감 · 구멍을 서로 독립된 축으로 뽑음.
 * 그리기: 면은 스텐실(자기 윤곽 − 앞에 놓인 돌) 안에서 면 획 + 바림 셰이더, 윤곽·태점·질감 선은 일반 획(orchid.js의 stroke/drawStrokes).
 * 좌표는 캔버스 픽셀, y 위로(0=아래).
 * 의존(실행 시점): engine/orchid.js 의 전역 stroke, drawStrokes, compile, gl, cv, NOISE_GLSL
 *   (이 파일은 orchid.js 보다 먼저 읽혀도 됨. 전역 이름은 호출할 때 찾음)
 */
'use strict';
// ───────────────────────── 옛 도우미 (전역 이름 유지) ─────────────────────────
// (형태 A~F × 질감 T1~T7). 새 바위는 아래 _RK가 만들고, 이 이름들은 예전 호출을 위해 남김.
// 닫힌 다각형의 변을 프랙탈 변위로 거칠게. skipEdge(k)가 참인 변(화면 밖)은 그대로
function roughen(ctrl, r, amp, skipEdge) {
  const out = [], n = ctrl.length;
  for (let k = 0; k < n; k++) {
    let line = [ctrl[k], ctrl[(k + 1) % n]];
    if (!skipEdge || !skipEdge(k)) {
      for (let lev = 0, am = amp; lev < 3; lev++, am *= 0.5) {
        const nl = [line[0]];
        for (let i = 0; i < line.length - 1; i++) {
          const p = line[i], q = line[i + 1], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
          const off = (r() * 2 - 1) * am;
          nl.push([(p[0] + q[0]) / 2 - dy / len * off, (p[1] + q[1]) / 2 + dx / len * off], q);
        }
        line = nl;
      }
    }
    for (let i = 0; i < line.length - 1; i++) out.push(line[i]);
  }
  return out;
}
// 형태 틀 (자기 상자 0..1, y 아래로). c: 바림 부채꼴 중심
const ROCK_SHAPES = {
  A: { name: '세로 절벽 띠', c: [0.65, 0.5], pts: [[1, 0], [0.55, 0.02], [0.35, 0.12], [0.45, 0.22], [0.2, 0.38], [0.3, 0.5], [0.1, 0.68], [0.25, 0.8], [0.05, 0.95], [0.3, 1], [1, 1]] },
  B: { name: '기댄 판석', c: [0.5, 0.5], pts: [[0.35, 0], [0.6, 0.03], [0.8, 0.15], [0.95, 0.4], [0.85, 0.6], [1, 0.85], [0.7, 1], [0.3, 0.95], [0.15, 0.7], [0.2, 0.45], [0.05, 0.25], [0.15, 0.08]] },
  C: { name: '위가 큰 괴석', c: [0.45, 0.45], pts: [[0.1, 0.05], [0.4, 0], [0.7, 0.08], [1, 0.05], [0.95, 0.3], [0.7, 0.45], [0.6, 0.6], [0.7, 0.85], [0.55, 1], [0.25, 1], [0.3, 0.7], [0.2, 0.5], [0, 0.3]] },
  D: { name: '면이 쌓인 괴석', c: [0.5, 0.6], pts: [[0.35, 0], [0.6, -0.03], [0.85, 0.15], [1, 0.4], [0.8, 0.5], [0.85, 0.7], [0.7, 0.88], [0.6, 1], [0.1, 1], [0, 0.83], [0.15, 0.55], [0.05, 0.37], [0.2, 0.18]] },
  E: { name: '낮고 납작한 돌', c: [0.5, 0.55], pts: [[0.15, 0.1], [0.45, 0], [0.7, 0.05], [0.82, 0.3], [1, 0.55], [0.9, 0.9], [0.5, 1], [0.1, 0.95], [0, 0.75], [0.08, 0.45]] },
};
const ROCK_TEX = {
  A: { T2: 25, T3: 30, T4: 25, T1: 20 }, B: { T1: 40, T6: 35, T2: 25 }, C: { T1: 55, T6: 45 }, D: { T5: 1 },
  E: { T1: 60, T7: 40 }, ledge: { T3: 40, T4: 30, T1: 30 },
};
const TEX_NAMES = { T1: '담묵 바림+태점', T2: '먹 채움', T3: '위 짙고 아래 옅음', T4: '비백 건필', T5: '면 분할', T6: '굵은 측필 윤곽', T7: '미점', bank: '비탈' };
function finishRock(pts, r, shape, tex, c, hang) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const cx = c ? c[0] : pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = c ? c[1] : pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const tx = tex || (typeof pickW === 'function' ? pickW(r, ROCK_TEX[shape] || ROCK_TEX.B) : 'T1');
  return { pts, cx, cy, shape, tex: tx, hang: !!hang, seed: r() * 50, bb: { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 } };
}
// 틀 다각형을 상자 (x0, y0=아래, w, h)에 놓음 (옛 방식)
function shapeToWorld(r, key, box, o = {}) {
  const S = ROCK_SHAPES[key], j = 0.05;
  let ctrl = S.pts.map(([tx, ty]) => {
    const edge = tx >= 0.999 && o.edgeCut;
    const jx = edge ? 0 : (r() * 2 - 1) * j, jy = (r() * 2 - 1) * j;
    return [tx + jx, ty + jy, edge];
  });
  for (let k = 0, nn = r() < 0.6 ? 1 : 2; k < nn; k++) {
    const i = Math.floor(r() * (ctrl.length - 1));
    if (ctrl[i][2] || ctrl[i + 1][2]) continue;
    const a = ctrl[i], b = ctrl[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], f = 0.08 + 0.1 * r();
    ctrl.splice(i + 1, 0, [m[0] + (S.c[0] - m[0]) * f, m[1] + (S.c[1] - m[1]) * f, false]);
  }
  const map = ([tx, ty, edge]) => {
    let x = (o.flip ? 1 - tx : tx) * box.w, y = (1 - ty) * box.h;
    if (o.tilt) { const ax = box.w / 2, cs = Math.cos(o.tilt), sn = Math.sin(o.tilt); const dx = x - ax; x = ax + dx * cs - y * sn; y = dx * sn + y * cs; }
    x += box.x0; y += box.y0;
    if (edge) x = o.flip ? -0.06 * box.w - 4 : box.x0 + box.w + 0.06 * box.w + 4;
    return [x, y];
  };
  const pts = ctrl.map(map), cw = map([S.c[0], S.c[1], false]);
  const edgeFlags = ctrl.map(p => p[2]);
  const rough = roughen(pts, r, 0.035 * Math.min(box.w, box.h), k => edgeFlags[k] && edgeFlags[(k + 1) % edgeFlags.length]);
  return { pts: rough, c: cw };
}
function rockYAt(rock, x, top) {
  let best = null;
  const p = rock.pts, n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n];
    if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
      const y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      if (best === null || (top ? y > best : y < best)) best = y;
    }
  }
  return best;
}
const rockTopAt = (rock, x) => rockYAt(rock, x, true);
const rockBottomAt = (rock, x) => rockYAt(rock, x, false);
function pointInPoly(p, x, y) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
// 높이 y에서 dir(+1 오른쪽 / -1 왼쪽) 쪽 윤곽의 x
function rockSideAt(rk, y, dir) {
  let best = null;
  const q = rk.pts;
  for (let i = 0; i < q.length; i++) {
    const u = q[i], v = q[(i + 1) % q.length];
    if ((u[1] - y) * (v[1] - y) <= 0 && u[1] !== v[1]) { const x = u[0] + (v[0] - u[0]) * (y - u[1]) / (v[1] - u[1]); if (best === null || (dir > 0 ? x > best : x < best)) best = x; }
  }
  return best;
}

// ───────────────────────── 새 바위 (형태 · 받침 자리 · 필법 축) ─────────────────────────
const _RK = (() => {
  const TAU = Math.PI * 2;
  const R = (r, a, b) => a + (b - a) * r();
  const J = (r, a) => (r() * 2 - 1) * a;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  function pk(r, w) {                              // 가중치 뽑기 (orchid.js의 pickW에 기대지 않음)
    let s = 0; for (const k in w) if (w[k] > 0) s += w[k];
    let x = r() * s, last = null;
    for (const k in w) { if (!(w[k] > 0)) continue; last = k; x -= w[k]; if (x <= 0) return k; }
    return last;
  }
  const mulW = (base, ...mods) => { const o = Object.assign({}, base); for (const m of mods) if (m) for (const k in m) if (k in o) o[k] *= m[k]; return o; };
  const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const tmpl = (r, key, jit = 0.04) => ROCK_SHAPES[key].pts.map(([x, y]) => [x + J(r, jit), 1 - y + J(r, jit)]);   // 옛 틀 (y 아래로) → v 위로

  // ── 실루엣 틀 ──  반환 { pts: [[u, v, 'flat'?]], under: [[u, v]], shelves: [[u, v]], float, tilt, blocky, axis }
  // 붙은 바위(edge·ledge): 첫 점과 끝 점이 붙은 쪽(u=0) 근처. 붙은 쪽 화면 밖 점은 놓을 때 더함
  const EDGE_SIL = {
    strip(r, vis) {                                 // A: 지그재그로 내려오며 아래가 넓어지는 띠
      const uTop = R(r, 0.3, 0.6), p = R(r, 0.6, 1.5), n = Math.round(R(r, 4, 7)), amp = R(r, 0.05, 0.13), vO = R(r, 0.86, 0.96);
      const cap = vis < 0.55 ? [[0, 1], [uTop * 0.5, R(r, 0.92, 0.98)]] : [[0, R(r, 0.8, 0.9)], [uTop * 0.35, R(r, 0.95, 1)], [uTop * 0.75, 1]];
      const side = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, mid = i && i < n;
        const v = vO * (1 - t) + (mid ? J(r, 0.25 / n) : 0);
        const u = uTop + (1 - uTop) * Math.pow(t, p) + (i % 2 ? 1 : -1) * amp * R(r, 0.5, 1.2) * (mid ? 1 : 0.3);
        side.push([clamp(u, 0.08, 1.05), clamp(v, 0, 1)]);
      }
      side[n][1] = 0;
      return { pts: cap.concat(side) };
    },
    hook(r) {                                       // 머리가 열린 쪽으로 말린 갈고리
      const hv = R(r, 0.82, 0.9), hu = R(r, 0.85, 1);
      return { pts: [[0, R(r, 0.78, 0.88)], [0.3, R(r, 0.95, 1)], [R(r, 0.6, 0.72), 1], [hu, hv + R(r, 0, 0.04)], [hu - R(r, 0.08, 0.15), hv - R(r, 0.06, 0.1)],
        [R(r, 0.42, 0.55), hv - R(r, 0.12, 0.16)], [R(r, 0.45, 0.6), 0.55], [R(r, 0.62, 0.75), 0.36], [R(r, 0.55, 0.68), 0.2], [R(r, 0.85, 1), 0]] };
    },
    sbank(r) {                                      // S자로 내려오다 아래에서 제방으로 꺾임
      const bv = R(r, 0.1, 0.18);
      return { pts: [[0, R(r, 0.85, 0.92)], [R(r, 0.2, 0.3), 1], [R(r, 0.38, 0.45), R(r, 0.94, 0.98)], [R(r, 0.6, 0.68), R(r, 0.7, 0.76)], [R(r, 0.45, 0.52), R(r, 0.52, 0.58)],
        [R(r, 0.32, 0.4), R(r, 0.38, 0.44)], [R(r, 0.45, 0.55), bv + R(r, 0.1, 0.14)], [R(r, 0.72, 0.8), bv, 'flat'], [1, bv - R(r, 0, 0.03)], [1, 0]] };
    },
    elbow(r) {                                      // 팔꿈치처럼 꺾인 판
      const ev = R(r, 0.45, 0.62);
      return { pts: [[0, R(r, 0.86, 0.94)], [R(r, 0.25, 0.35), 1], [R(r, 0.5, 0.58), R(r, 0.95, 0.99)], [R(r, 0.6, 0.66), R(r, 0.84, 0.9)],
        [R(r, 0.92, 1), ev], [R(r, 0.82, 0.88), ev - R(r, 0.12, 0.16)], [R(r, 0.68, 0.75), R(r, 0.18, 0.25)], [R(r, 0.7, 0.8), 0]] };
    },
    diag(r) {                                       // 대각 능선 비탈: 붙은 쪽 위에서 열린 쪽 아래로 긴 능선
      const n = Math.round(R(r, 6, 9)), q = R(r, 0.75, 1.3), u0 = R(r, 0.08, 0.2), pts = [[0, 1], [u0 * 0.6, R(r, 0.97, 1)]];
      for (let i = 0; i <= n; i++) { const t = i / n; pts.push([u0 + (1 - u0) * t + J(r, 0.02), Math.max(0, 0.96 * Math.pow(1 - t, q) + (i < n ? J(r, 0.025) : 0))]); }
      pts[pts.length - 1] = [1, 0];
      return { pts, axis: 'diag' };
    },
    cloud(r) {                                      // 구름 혹 테의 머리 큰 돌, 아래는 가는 줄기
      const k = Math.round(R(r, 3, 5)), tv = R(r, 0.68, 0.78), pts = [[0, R(r, 0.8, 0.88)]];
      for (let i = 0; i < k; i++) { const u = 0.08 + 0.88 * (i + 0.5) / k; pts.push([u - 0.4 / k, R(r, 0.84, 0.9)], [u, R(r, 0.94, 1)]); }
      pts.push([1, tv + 0.06], [R(r, 0.95, 1), tv], [R(r, 0.82, 0.88), tv - R(r, 0.06, 0.1)], [R(r, 0.72, 0.78), tv - R(r, 0.02, 0.05)], [R(r, 0.58, 0.65), tv - R(r, 0.12, 0.16)],
        [R(r, 0.42, 0.5), R(r, 0.42, 0.5)], [R(r, 0.38, 0.46), R(r, 0.22, 0.3)], [R(r, 0.5, 0.6), R(r, 0.06, 0.1)], [R(r, 0.58, 0.68), 0]);
      return { pts };
    },
    tongue(r) {                                     // 아래로 꽂히는 혀·당근 (밑이 뜸)
      return { pts: [[0, 1], [R(r, 0.22, 0.3), R(r, 0.95, 1)], [R(r, 0.48, 0.55), R(r, 0.74, 0.84)], [R(r, 0.72, 0.78), R(r, 0.4, 0.5)], [R(r, 0.88, 0.93), R(r, 0.14, 0.22)], [1, 0],
        [R(r, 0.82, 0.86), R(r, 0.04, 0.08)], [R(r, 0.6, 0.66), R(r, 0.2, 0.26)], [R(r, 0.3, 0.36), R(r, 0.36, 0.44)], [0, R(r, 0.45, 0.55)]], float: true, axis: 'tongue' };
    },
    blades(r) {                                     // 석순·칼날 봉우리 군
      const k = Math.round(R(r, 2, 4)), lean = J(r, 0.06), us = [], hs = [], ws = [];
      for (let i = 0; i < k; i++) { us.push(0.14 + 0.72 * (k === 1 ? 0.5 : i / (k - 1)) + J(r, 0.04)); hs.push(R(r, 0.45, 0.85)); ws.push(R(r, 0.1, 0.16) * 4 / (k + 1)); }
      hs[Math.floor(r() * Math.min(2, k))] = 1;
      const pts = [[0, hs[0] * R(r, 0.45, 0.65)]];
      for (let i = 0; i < k; i++) {
        if (i) pts.push([(us[i - 1] + us[i]) / 2, Math.min(hs[i], hs[i - 1]) * R(r, 0.3, 0.55)]);
        pts.push([us[i] - ws[i], hs[i] * R(r, 0.55, 0.75)], [us[i] + lean * hs[i], hs[i]], [us[i] + ws[i] * 0.8, hs[i] * R(r, 0.6, 0.8)]);
      }
      pts.push([Math.min(1, us[k - 1] + ws[k - 1] + 0.08), R(r, 0.2, 0.4)], [1, R(r, 0.05, 0.12)], [1, 0]);
      return { pts, sharp: true };
    },
    terrace(r) {                                    // 층층 턱: 아래로 계단처럼 넓어짐 (턱마다 포기·태점)
      const m = Math.round(R(r, 2, 3)), pts = [[0, R(r, 0.88, 0.95)], [R(r, 0.12, 0.22), 1]], shelves = [];
      let u = R(r, 0.3, 0.42), v = R(r, 0.96, 1);
      for (let i = 0; i < m; i++) {
        const last = i === m - 1;
        const vs = v - (v - 0.1) * R(r, 0.3, 0.5) * (last ? 1.3 : 1);
        const u2 = Math.min(1, u + (1 - u) * R(r, 0.3, 0.55) * (last ? 1.5 : 1));
        pts.push([u + J(r, 0.02), v], [u + J(r, 0.03), vs + 0.02], [u + 0.02, vs, 'flat'], [u2, vs + J(r, 0.01)]);
        shelves.push([(u + u2) / 2, vs]);
        u = u2 - R(r, 0, 0.04); v = vs - R(r, 0.03, 0.06);
      }
      pts.push([Math.min(1, u + R(r, 0.02, 0.1)), 0]);
      return { pts, shelves };
    },
    block(r) {                                      // 직각으로 들고 나는 블록
      const m = Math.round(R(r, 2, 4)), pts = [[0, R(r, 0.9, 0.98)], [R(r, 0.25, 0.4), 1]];
      let u = R(r, 0.45, 0.65), v = 1;
      for (let i = 0; i < m; i++) {
        const last = i === m - 1, vn = last ? 0 : v - v * R(r, 0.25, 0.45);
        pts.push([u, v - 0.005], [u + J(r, 0.015), vn + (last ? 0 : 0.008)]);
        if (!last) { u = clamp(u + R(r, -0.18, 0.3), 0.35, 1); pts.push([u, vn]); v = vn; }
      }
      return { pts, blocky: true };
    },
  };
  // 홀로 선 돌: 다각형 전체 (u: 0 뒤 → 1 열린 쪽)
  const STAND_SIL = {
    slab(r) { return { pts: tmpl(r, 'B'), tilt: (r() < 0.5 ? 1 : -1) * R(r, 0.17, 0.4) }; },   // B 기댄 판석
    topheavy(r) { return { pts: tmpl(r, 'C') }; },                                             // C 위가 큰 괴석
    facets(r) { return { pts: tmpl(r, 'D'), facets: true }; },                                 // D 면이 쌓인 괴석
    pillar(r) {                                     // 지그재그 기둥
      const n = Math.round(R(r, 3, 5)), L = [], Rt = [];
      for (let i = 0; i <= n; i++) { const v = i / n; L.push([R(r, 0.02, 0.2) + (i % 2 ? 0.06 : 0), v * R(r, 0.86, 0.92)]); Rt.push([R(r, 0.8, 0.98) - (i % 2 ? 0 : 0.06), v * R(r, 0.82, 0.92)]); }
      L[0][1] = 0; Rt[0][1] = 0;
      return { pts: L.concat([[R(r, 0.25, 0.4), R(r, 0.96, 1)], [R(r, 0.55, 0.7), R(r, 0.92, 1)]], Rt.reverse()) };
    },
    blades(r) {                                     // 석순 군 (홀로)
      const k = Math.round(R(r, 2, 4)), lean = J(r, 0.08), us = [], hs = [], ws = [];
      for (let i = 0; i < k; i++) { us.push(0.15 + 0.7 * (k === 1 ? 0.5 : i / (k - 1)) + J(r, 0.04)); hs.push(R(r, 0.45, 0.85)); ws.push(R(r, 0.06, 0.1) * 4 / (k + 1)); }
      hs[Math.floor(r() * k)] = 1;
      const pts = [[R(r, 0, 0.1), 0], [Math.max(0, us[0] - ws[0] - 0.05), hs[0] * 0.4]];
      for (let i = 0; i < k; i++) {
        if (i) pts.push([(us[i - 1] + us[i]) / 2, Math.min(hs[i], hs[i - 1]) * R(r, 0.3, 0.55)]);
        pts.push([us[i] - ws[i], hs[i] * R(r, 0.6, 0.75)], [us[i] + lean * hs[i], hs[i]], [us[i] + ws[i], hs[i] * R(r, 0.6, 0.78)]);
      }
      pts.push([Math.min(1, us[k - 1] + ws[k - 1] + 0.05), hs[k - 1] * 0.4], [R(r, 0.9, 1), 0]);
      return { pts, sharp: true };
    },
    capped(r) {                                     // 갓 쓴 2단 돌기둥: 기둥 위에 기둥보다 1.1~1.4배 넓은 두툼한 갓, 그 위에 작은 머리 (조동욱)
      const bwid = 1 / R(r, 1.15, 1.4), b0 = (1 - bwid) * R(r, 0.25, 0.75), b1 = b0 + bwid;     // 기둥 (갓 폭 = 1)
      const c1 = R(r, 0.5, 0.6), c1t = c1 + R(r, 0.14, 0.2);                                       // 갓 밑·위
      const tw = bwid * R(r, 0.55, 0.8), t0 = clamp((b0 + b1) / 2 - tw / 2 + J(r, 0.08), 0.05, 0.95 - tw), t1 = t0 + tw;   // 머리
      return { pts: [[b0 + J(r, 0.03), 0], [b0 - R(r, 0, 0.04), c1 * 0.45], [b0 + R(r, 0, 0.04), c1 - 0.03],
        [R(r, 0, 0.06), c1 + R(r, -0.01, 0.03)], [0, c1 + (c1t - c1) * R(r, 0.4, 0.6)], [R(r, 0.02, 0.08), c1t], [t0 - R(r, 0, 0.05), c1t + 0.01],
        [t0 + R(r, 0, 0.04), R(r, 0.86, 0.92)], [t0 + tw * R(r, 0.25, 0.4), 1], [t1 - tw * R(r, 0.15, 0.3), R(r, 0.93, 0.99)], [t1, R(r, 0.82, 0.9)],
        [t1 + R(r, 0, 0.05), c1t + 0.01], [R(r, 0.92, 0.98), c1t - R(r, 0, 0.02)], [1, c1 + (c1t - c1) * R(r, 0.3, 0.6)], [R(r, 0.94, 1), c1 + R(r, -0.01, 0.02)],
        [b1 - R(r, 0, 0.04), c1 - 0.03], [b1 + R(r, 0, 0.04), c1 * 0.5], [b1 + J(r, 0.03), 0]], blocky: true };
    },
    block(r) {                                      // 블록 석주: 폭이 다른 덩이를 쌓음
      const m = Math.round(R(r, 3, 4)), L = [], Rt = [];
      let v = 0;
      for (let i = 0; i < m; i++) {
        const h = i === m - 1 ? 1 - v : (1 - v) / (m - i) * R(r, 0.75, 1.25);
        const a = R(r, 0, 0.28), b = R(r, 0.72, 1);
        L.push([a, v + (i ? 0.004 : 0)], [a + J(r, 0.02), v + h]);
        Rt.push([b, v + (i ? 0.004 : 0)], [b + J(r, 0.02), v + h]);
        v += h;
      }
      return { pts: L.concat([[R(r, 0.35, 0.65), 1 + R(r, 0, 0.03)]], Rt.reverse()), blocky: true };
    },
    taper(r) {                                      // 역테이퍼: 위가 넓고 아래가 바늘처럼
      return { pts: [[R(r, 0.4, 0.5), 0], [R(r, 0.32, 0.4), R(r, 0.18, 0.24)], [R(r, 0.18, 0.28), R(r, 0.42, 0.5)], [R(r, 0.02, 0.1), R(r, 0.68, 0.74)], [0, R(r, 0.84, 0.9)],
        [R(r, 0.12, 0.2), R(r, 0.95, 1)], [R(r, 0.38, 0.45), R(r, 0.98, 1)], [R(r, 0.62, 0.7), R(r, 0.92, 0.97)], [R(r, 0.88, 0.95), R(r, 0.9, 0.96)], [1, R(r, 0.76, 0.82)],
        [R(r, 0.8, 0.86), R(r, 0.58, 0.64)], [R(r, 0.62, 0.7), R(r, 0.34, 0.4)], [R(r, 0.52, 0.58), R(r, 0.1, 0.16)]] };
    },
    cloud(r) {                                      // 구름머리 (홀로)
      const k = Math.round(R(r, 3, 5)), tv = R(r, 0.55, 0.65);
      const pts = [[R(r, 0.36, 0.42), 0], [R(r, 0.32, 0.38), R(r, 0.22, 0.3)], [R(r, 0.28, 0.34), tv - 0.12], [R(r, 0.12, 0.2), tv - R(r, 0.04, 0.08)], [R(r, 0.05, 0.1), tv - 0.1], [0, tv + 0.04]];
      for (let i = 0; i < k; i++) { const u = 0.05 + 0.9 * (i + 0.5) / k; pts.push([u - 0.45 / k, R(r, 0.84, 0.9)], [u, R(r, 0.94, 1)]); }
      pts.push([1, tv + 0.08], [R(r, 0.9, 0.96), tv - 0.02], [R(r, 0.78, 0.84), tv - R(r, 0.08, 0.12)], [R(r, 0.66, 0.72), tv - R(r, 0.05, 0.08)], [R(r, 0.6, 0.66), R(r, 0.28, 0.34)], [R(r, 0.6, 0.68), 0]);
      return { pts };
    },
    twin(r) {                                       // 쌍봉 손가락 돌
      const h2 = R(r, 0.6, 0.85);
      return { pts: [[R(r, 0.1, 0.2), 0], [R(r, 0.05, 0.12), R(r, 0.35, 0.45)], [R(r, 0.08, 0.15), R(r, 0.75, 0.85)], [R(r, 0.2, 0.26), 1], [R(r, 0.32, 0.38), R(r, 0.82, 0.88)],
        [R(r, 0.42, 0.48), R(r, 0.45, 0.55)], [R(r, 0.55, 0.6), h2 * 0.85], [R(r, 0.66, 0.72), h2], [R(r, 0.8, 0.86), h2 * 0.8], [R(r, 0.9, 0.96), R(r, 0.3, 0.4)], [R(r, 0.85, 0.92), 0]], sharp: true };
    },
  };
  const LOW_SIL = {
    flat(r) { return { pts: tmpl(r, 'E', 0.035) }; },                                          // E 낮고 납작한 돌
    mound(r) {                                      // 둥근 둔덕
      const n = 8, pts = [[0, 0]];
      for (let i = 1; i < n; i++) { const a = Math.PI * (1 - i / n); pts.push([0.5 + 0.5 * Math.cos(a) + J(r, 0.025), Math.pow(Math.sin(a), R(r, 0.5, 0.9)) * R(r, 0.85, 1.05)]); }
      pts.push([1, 0], [0.5, J(r, 0.02)]);
      return { pts };
    },
    table(r) {                                      // 버섯·탁자 돌: 윗면이 밑보다 넓음
      return { pts: [[R(r, 0.25, 0.35), 0], [R(r, 0.22, 0.3), R(r, 0.4, 0.5)], [R(r, 0.04, 0.1), R(r, 0.55, 0.62)], [0, R(r, 0.75, 0.82)], [R(r, 0.15, 0.25), R(r, 0.95, 1)], [R(r, 0.55, 0.65), 1],
        [R(r, 0.92, 0.98), R(r, 0.88, 0.94)], [1, R(r, 0.68, 0.75)], [R(r, 0.75, 0.82), R(r, 0.55, 0.6)], [R(r, 0.7, 0.76), R(r, 0.35, 0.45)], [R(r, 0.72, 0.8), 0]] };
    },
    wedge(r) {                                      // 낮은 쐐기
      return { pts: [[0, 0], [R(r, 0.05, 0.15), R(r, 0.3, 0.45)], [R(r, 0.3, 0.42), R(r, 0.8, 0.9)], [R(r, 0.5, 0.6), 1], [R(r, 0.7, 0.8), R(r, 0.68, 0.78)], [R(r, 0.92, 1), R(r, 0.25, 0.35)], [1, 0]], tilt: J(r, 0.15) };
    },
    pebble(r) {                                     // 조약돌 (곁돌)
      const n = Math.round(R(r, 7, 10)), pts = [], a0 = r() * TAU;
      for (let i = 0; i < n; i++) { const a = a0 + TAU * i / n, s = Math.sin(a); pts.push([0.5 + 0.5 * Math.cos(a) * R(r, 0.85, 1.05), 0.5 + (s < 0 ? 0.32 : 0.5) * s * R(r, 0.85, 1.05)]); }
      return { pts, pebble: true };
    },
  };
  // 옆 테두리에서 튀어나온 턱(현애). 밑이 뜨고, under = 혀끝 밑
  const LEDGE_SIL = {
    shelf(r) { return { pts: [[0, 1], [R(r, 0.4, 0.5), R(r, 0.94, 1)], [R(r, 0.78, 0.85), R(r, 0.74, 0.84)], [1, R(r, 0.4, 0.55)], [R(r, 0.82, 0.88), R(r, 0.2, 0.3)], [R(r, 0.52, 0.6), R(r, 0, 0.06)], [R(r, 0.2, 0.3), R(r, 0.08, 0.16)], [0, R(r, 0.16, 0.28)]], under: [[0.84, 0.25]], float: true }; },
    tongue(r) { return { pts: [[0, 1], [R(r, 0.35, 0.45), R(r, 0.92, 0.98)], [R(r, 0.66, 0.74), R(r, 0.68, 0.76)], [R(r, 0.92, 0.97), R(r, 0.28, 0.36)], [1, R(r, 0.08, 0.14)], [R(r, 0.88, 0.94), 0], [R(r, 0.66, 0.74), R(r, 0.1, 0.16)], [R(r, 0.4, 0.46), R(r, 0.26, 0.32)], [0, R(r, 0.36, 0.44)]], under: [[0.94, 0]], float: true, axis: 'tongue' }; },
    twin(r) {                                       // 두 갈래
      return { pts: [[0, 1], [R(r, 0.36, 0.44), R(r, 0.93, 0.98)], [R(r, 0.62, 0.7), R(r, 0.7, 0.78)], [R(r, 0.52, 0.58), R(r, 0.6, 0.64)], [R(r, 0.36, 0.42), R(r, 0.55, 0.6)],
        [R(r, 0.62, 0.7), R(r, 0.34, 0.42)], [1, 0], [R(r, 0.7, 0.76), R(r, 0.08, 0.14)], [R(r, 0.3, 0.36), R(r, 0.22, 0.3)], [0, R(r, 0.3, 0.38)]], under: [[0.62, 0.66], [1, 0]], float: true };
    },
    stack(r) {                                      // 선반 두 단 (아래 단이 더 깊음)
      return { pts: [[0, 1], [R(r, 0.5, 0.58), R(r, 0.95, 1)], [R(r, 0.58, 0.64), R(r, 0.8, 0.86)], [R(r, 0.34, 0.4), R(r, 0.68, 0.72)], [R(r, 0.8, 0.88), R(r, 0.55, 0.6), 'flat'],
        [1, R(r, 0.42, 0.5)], [R(r, 0.82, 0.88), R(r, 0.18, 0.26)], [R(r, 0.4, 0.48), R(r, 0, 0.06)], [0, R(r, 0.12, 0.2)]], under: [[0.58, 0.8], [0.86, 0.22]], float: true };
    },
  };
  const SIL_LIB = { edge: EDGE_SIL, ledge: LEDGE_SIL, standing: STAND_SIL, low: LOW_SIL };
  const SIL_W = {
    edge: { strip: 32, hook: 9, sbank: 9, elbow: 7, diag: 7, cloud: 7, tongue: 6, blades: 0, terrace: 10, block: 5 },
    ledge: { shelf: 35, tongue: 25, twin: 20, stack: 20 },
    standing: { slab: 16, topheavy: 13, facets: 11, pillar: 12, blades: 10, capped: 8, block: 8, taper: 7, cloud: 8, twin: 6 },
    low: { flat: 40, mound: 25, table: 10, wedge: 25 },
  };
  const SIL_NAMES = { strip: '절벽 띠', hook: '갈고리 머리', sbank: 'S자 제방', elbow: '팔꿈치 판', diag: '대각 능선', cloud: '구름머리', tongue: '혀·당근', blades: '석순 군',
    terrace: '층층 턱', block: '블록 석주', slab: '기댄 판석', topheavy: '위가 큰 괴석', facets: '면 쌓인 괴석', pillar: '기둥', capped: '갓 쓴 돌기둥', taper: '역테이퍼 기둥',
    twin: '쌍봉', flat: '납작 돌', mound: '둔덕', table: '탁자 돌', wedge: '쐐기', pebble: '조약돌', shelf: '선반', stack: '두 단 선반', tongues: '위 혀' };

  // 상자 비율에 따라 실루엣 가중치를 고침
  function silWeights(kind, box) {
    const w = Object.assign({}, SIL_W[kind]), asp = (box.y1 - box.y0) / Math.max(1, box.x1 - box.x0);
    if (kind === 'standing') {
      if (asp > 1.8) Object.assign(w, { blades: w.blades * 2, pillar: w.pillar * 1.5, capped: w.capped * 1.5, block: w.block * 1.5, cloud: w.cloud * 0.5, slab: w.slab * 0.7, topheavy: w.topheavy * 0.6 });
      if (asp < 1) Object.assign(w, { blades: w.blades * 0.2, pillar: w.pillar * 0.3, capped: w.capped * 0.3, block: w.block * 0.4, taper: w.taper * 0.5, topheavy: w.topheavy * 1.3, cloud: w.cloud * 1.3 });
    } else if (kind === 'edge') {
      if (asp < 1.25) Object.assign(w, { diag: w.diag * 3, tongue: w.tongue * 1.5, blades: w.blades * 0.4 });
      if (asp > 2.2) Object.assign(w, { strip: w.strip * 1.3, blades: w.blades * 1.3, diag: w.diag * 0.2 });
    }
    return w;
  }

  // ── 놓기 · 턱 · 거칠게 ──
  // 자기 좌표 → 화면 제어점 [{x, y, off, flat}]. 붙은 바위는 붙은 쪽 너머에 화면 밖 점을 더함
  function place(sil, kind, box, gdir, dir, vis, tilt, W, H, pad, r) {
    const loc = sil.pts.map(p => ({ u: p[0], v: p[1], flat: p[2] === 'flat' }));
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const p of loc) { u0 = Math.min(u0, p.u); u1 = Math.max(u1, p.u); v0 = Math.min(v0, p.v); v1 = Math.max(v1, p.v); }
    const attached = kind === 'edge' || kind === 'ledge';
    for (const p of loc) { p.u = attached ? p.u / u1 : (p.u - u0) / ((u1 - u0) || 1); p.v = (p.v - v0) / ((v1 - v0) || 1); }
    // 밑이 화면 안에 있는 붙은 바위: 평평하게 잘린 밑 대신 자연스러운 밑(둥근 밑·뾰족한 밑·안으로 파인 밑)
    if (attached && !sil.float && box.y0 > 1) {
      const uL = loc[loc.length - 1].u, kindB = pk(r, { round: 4, taper: 3, tuck: 3 });
      if (kindB === 'round') loc.push({ u: uL * R(r, 0.7, 0.8), v: -0.015 }, { u: uL * R(r, 0.42, 0.52), v: R(r, -0.01, 0.02) }, { u: uL * R(r, 0.18, 0.26), v: R(r, 0.06, 0.14) }, { u: 0, v: R(r, 0.14, 0.28) });
      else if (kindB === 'taper') loc.push({ u: uL * R(r, 0.55, 0.65), v: R(r, 0.1, 0.18) }, { u: uL * R(r, 0.25, 0.35), v: R(r, 0.22, 0.32) }, { u: 0, v: R(r, 0.3, 0.45) });
      else { loc[loc.length - 1].v = R(r, 0.06, 0.1); loc.push({ u: uL * R(r, 0.8, 0.9), v: 0 }, { u: uL * R(r, 0.45, 0.6), v: R(r, 0, 0.02) }, { u: uL * R(r, 0.15, 0.25), v: R(r, 0.08, 0.16) }, { u: 0, v: R(r, 0.18, 0.3) }); }
      for (const p of loc) p.v = Math.max(0, p.v);
      sil = Object.assign({}, sil, { float: true });   // 밑이 붙은 쪽으로 올라가므로 화면 밖 꼬리는 마지막 점 높이에서
    }
    // 일부만 보이는 테두리 바위(vis<0.6): 정상이 테두리 너머에 있어 머리 윤곽이 붙은 쪽으로 계속 오름
    if (kind === 'edge' && vis < 0.6) {
      for (const p of loc) if (p.v > 0.6 && p.u < 0.45) p.v = Math.max(p.v, 1 - (p.u / 0.45) * (1 - p.v));
      loc[0].v = Math.max(loc[0].v, 1.02);
    }
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    let X, offX = 0;
    if (attached) {
      const edgeX = gdir > 0 ? 0 : W, openX = gdir > 0 ? box.x1 : box.x0, wv = Math.max(4, Math.abs(openX - edgeX));
      X = u => openX - gdir * (1 - u) * wv; offX = openX - gdir * (wv + pad);
    } else X = u => dir > 0 ? box.x0 + u * bw : box.x1 - u * bw;
    const Y = v => box.y0 + v * bh;
    let cp = loc.map(p => ({ x: X(p.u), y: Y(p.v), v: p.v, flat: p.flat, off: false }));
    if (attached) {
      const first = cp[0], last = cp[cp.length - 1];
      const tail = [];
      if (!sil.float) tail.push({ x: X(Math.min(0.5, last.v < 0.01 ? 0.5 : 0)), y: Y(0), v: 0 });
      tail.push({ x: offX, y: sil.float ? last.y : Y(0), v: sil.float ? last.v : 0, off: true });
      cp = [{ x: offX, y: first.y, v: first.v, off: true }].concat(cp, tail);
    }
    if (tilt) {                                     // 밑 가운데를 축으로 기울임
      const ax = (box.x0 + box.x1) / 2, cs = Math.cos(tilt), sn = Math.sin(tilt);
      for (const q of cp) { const dx = q.x - ax, dy = q.y - box.y0; q.x = ax + dx * cs - dy * sn; q.y = box.y0 + dx * sn + dy * cs; }
      let my = 1e9; for (const q of cp) my = Math.min(my, q.y);
      for (const q of cp) q.y += box.y0 - my;
    }
    // 화면 밑·위 너머로 이어지는 변 (밑변이 화면 밖이면 밑 점들을 밖으로)
    for (const q of cp) {
      if (!sil.float && box.y0 <= 1 && q.v <= 0.001) { q.y = -pad; q.off = true; }
      if (kind === 'edge' && box.y1 >= H - 1 && q.y >= H - 1) { q.y = H + pad; q.off = true; }
    }
    return cp;
  }
  const SMOOTH_SIL = { cloud: 1, mound: 1, pebble: 1, taper: 1, topheavy: 1 };   // 위 혀는 거친 테를 남김
  function chaikin(cp) {                           // 닫힌 제어 다각형의 모서리 깎기. 화면 밖 점은 그대로
    const out = [], n = cp.length;
    for (let i = 0; i < n; i++) {
      const a = cp[i], b = cp[(i + 1) % n];
      if (a.off) out.push(a);
      if (a.off && b.off) continue;
      if (a.off || b.off) { if (!a.off) out.push(a); continue; }
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25, v: a.v, flat: a.flat }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75, v: b.v, flat: a.flat });
    }
    return out;
  }
  // 열린 쪽(dir) 윤곽의 높이 y에서의 x (제어점 기준)
  function ctrlSide(cp, y, dir, want) {
    let best = null;
    for (let i = 0; i < cp.length; i++) {
      const a = cp[i], b = cp[(i + 1) % cp.length];
      if (a.off && b.off && want > 0) continue;     // 뒤쪽(want<0)은 화면 밖 변도 셈 (붙은 바위의 뒤는 화면 밖)
      if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) {
        const x = a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y);
        if (!best || (want > 0 ? x * dir > best.x * dir : x * dir < best.x * dir)) best = { i, x };
      }
    }
    return best;
  }
  // 턱 끼우기: 높이 yl에서 열린 쪽 윤곽을 안으로 들였다가(벽) 수평 선반을 내밀고 밑으로 다시 꺾음
  function insertLedge(cp, yl, dir, hN, hB, r, W) {
    const n = cp.length, best = ctrlSide(cp, yl, dir, 1), back = ctrlSide(cp, yl, dir, -1);
    if (!best || !back) return null;
    const width = Math.abs(best.x - clamp(back.x, 0, W));
    if (width < 6) return null;
    const a = cp[best.i], b = cp[(best.i + 1) % n], down = a.y > b.y;
    const ua = down ? -1 : 1;                      // 위로 걷는 인덱스 방향
    let ia = down ? best.i : (best.i + 1) % n, cnt = 0;
    while (cp[ia].y < yl + hN && !cp[ia].off && cnt++ < n / 2) ia = (ia + ua + n) % n;
    let ib = down ? (best.i + 1) % n : best.i; cnt = 0;
    while (cp[ib].y > yl - hB && !cp[ib].off && cnt++ < n / 2) ib = (ib - ua + n) % n;
    if (ia === ib) return null;
    const xTop = (ctrlSide(cp, yl + hN * 0.75, dir, 1) || best).x;
    let rec = Math.min(width * R(r, 0.07, 0.15), width * 0.3), bump = width * R(r, 0.14, 0.26) + 3;
    const lim = dir > 0 ? W * 0.985 : W * 0.015;
    if ((best.x + dir * bump - lim) * dir > 0) { bump = Math.max(0, (lim - best.x) * dir); rec = Math.min(width * 0.45, rec + width * 0.12); }
    const xin = best.x - dir * rec, xlip = best.x + dir * bump;
    const P1 = { x: xTop - dir * rec * 0.5, y: yl + hN * 0.75 }, P2 = { x: xin, y: yl + hN * 0.06 },
      P3 = { x: xlip, y: yl + J(r, 0.05) * hN }, P4 = { x: xlip - dir * Math.max(bump * R(r, 0.3, 0.6), rec * 0.3), y: yl - hB * 0.6 };
    let res = [], k;
    if (ua === -1) {                               // 앞 방향이 아래로: ib, ..., ia (나머지) + 선반(위→아래)
      k = ib; do { res.push(cp[k]); k = (k + 1) % n; } while (k !== (ia + 1) % n);
      P2.flat = true; res = res.concat([P1, P2, P3, P4]);
    } else {                                       // 앞 방향이 위로: ia, ..., ib + 선반(아래→위)
      k = ia; do { res.push(cp[k]); k = (k + 1) % n; } while (k !== (ib + 1) % n);
      P3.flat = true; res = res.concat([P4, P3, P2, P1]);
    }
    cp.length = 0; cp.push(...res);
    return { y: yl, xin, xlip, dir };
  }
  // 변 길이에 비례한 중점 변위(자기 닮음 프랙탈). 화면 밖 변은 그대로, 평평한 변은 약하게
  function rough(cp, r, k, minLen) {
    const out = [], n = cp.length;
    for (let i = 0; i < n; i++) {
      const a = cp[i], b = cp[(i + 1) % n];
      out.push([a.x, a.y]);
      if (a.off && b.off) continue;
      const kk = k * (a.flat ? 0.15 : 1);
      let line = [[a.x, a.y], [b.x, b.y]];
      for (let lev = 0; lev < 6; lev++) {
        const nl = [line[0]]; let any = false;
        for (let j = 0; j < line.length - 1; j++) {
          const p = line[j], q = line[j + 1], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
          if (len > minLen) { const off = (r() * 2 - 1) * kk * len; nl.push([(p[0] + q[0]) / 2 - dy / len * off, (p[1] + q[1]) / 2 + dx / len * off]); any = true; }
          nl.push(q);
        }
        line = nl;
        if (!any) break;
      }
      for (let j = 1; j < line.length - 1; j++) out.push(line[j]);
    }
    return out;
  }

  // ── 위 테두리에서 내려오는 혀 1~3개 (현애). 길이비 약 1 : 2.2 : 2.9 ──
  function topCtrl(spec, r, W, H, box, pad, attach) {
    const n = clamp(+(spec.tongues || pk(r, { 1: 2, 2: 4, 3: 4 })), 1, 3);
    const ratios = shuffle(n === 1 ? [1] : n === 2 ? [1, R(r, 1.7, 2.5)] : [1, 2.2 * R(r, 0.88, 1.12), 2.9 * R(r, 0.9, 1.1)], r);
    const mx = Math.max(...ratios), mn = Math.min(...ratios), Lmax = Math.max(10, H - box.y0), wB = Math.max(10, box.x1 - box.x0);
    // 혀 사이 골짜기를 깊게: 위 테두리에서 내려온 절벽 덩이 아래로 혀가 나옴 (가는 고드름이 되지 않게)
    const dv = Lmax * mn / mx * R(r, 0.45, 0.65) + H * 0.01;
    const sw = ratios.map(q => Math.pow(q, 0.75) * R(r, 0.85, 1.15)), sws = sw.reduce((a, b) => a + b, 0);
    const cp = [], tips = [];
    let x = box.x0;
    const blunt = R(r, 1.8, 3.2), lean = J(r, 0.1);
    for (let j = 0; j < n; j++) {
      const bw = wB * sw[j] / sws, c = x + bw / 2, L = Lmax * ratios[j] / mx * R(r, 0.95, 1.0);
      const top0 = j === 0 ? 0 : dv * R(r, 0.8, 1.2), top1 = j === n - 1 ? 0 : dv * R(r, 0.8, 1.2);
      const bend = J(r, 0.2), m = Math.round(R(r, 5, 7)), wob = [R(r, 1.5, 3), R(r, 1.5, 3)], ph = [r() * TAU, r() * TAU], wa = R(r, 0.08, 0.18);
      const at = (s, side) => {                    // 깊이 s(위 테두리에서 아래로)에서 혀의 한쪽 변: 끝까지 두툼하다가 둥글게 닫힘, 변은 울퉁불퉁
        const t = clamp(s / L, 0, 1), k = side < 0 ? 0 : 1;
        const hw = bw / 2 * Math.pow(Math.max(0, 1 - Math.pow(t, blunt)), 0.55) * (1 + wa * Math.sin(t * Math.PI * wob[k] + ph[k]));
        const cx = c + lean * s * 0.4 + bend * bw * Math.sin(Math.PI * t);
        return { x: cx + side * hw, y: H - s };
      };
      if (j === 0) cp.push({ x: at(0, -1).x, y: H + pad, off: true });
      for (let i = 0; i <= m; i++) { const s = top0 + (L - top0) * (i / (m + 1)); const q = at(s, -1); if (j > 0 && i === 0) continue; cp.push(q); }
      const tip = at(L, 0); tip.x += J(r, 0.05) * bw;
      cp.push({ x: tip.x - bw * 0.16, y: tip.y + L * 0.03 }, { x: tip.x - bw * 0.05, y: tip.y + L * 0.004 }, { x: tip.x + bw * 0.06, y: tip.y + L * 0.006 }, { x: tip.x + bw * 0.15, y: tip.y + L * 0.035 });
      tips.push([tip.x, tip.y]);
      for (let i = m; i >= 0; i--) { const s = top1 + (L - top1) * (i / (m + 1)); cp.push(at(s, 1)); }
      if (j === n - 1) cp.push({ x: at(0, 1).x, y: H + pad, off: true });
      x += bw;
    }
    // 옆 테두리에 붙은 현애(edge: 'left'|'right'): 그쪽 첫(끝) 혀의 바깥 변 윗부분을 화면 밖 벽으로 바꿈
    if (attach === 'left' || attach === 'right') {
      const L0 = H - tips[attach === 'left' ? 0 : n - 1][1], yJ = H - L0 * R(r, 0.35, 0.7);
      if (attach === 'left') {
        let k = 1; while (k < cp.length && !cp[k].off && cp[k].y > yJ) k++;
        cp.splice(0, k, { x: -pad, y: H + pad, off: true }, { x: -pad, y: yJ, off: true });
      } else {
        let k = cp.length - 2; while (k > 0 && !cp[k].off && cp[k].y > yJ) k--;
        cp.splice(k + 1, cp.length - k - 1, { x: W + pad, y: yJ, off: true }, { x: W + pad, y: H + pad, off: true });
      }
    }
    // 위 테두리 너머로 닫음
    cp.push({ x: cp[0].x, y: H + pad, off: true });
    return { cp, tips, n };
  }

  // ── 필법 축 ──  (빈도: SYNTHESIS.md 2절. 윤곽 없음 23%, 끊김 66 / 한쪽 변 44 / 여러 획 28 / 한 번에 7 …)
  const W_OUT = { broken: 26, inner: 20, multi: 12, onepass: 5, dabs: 10, none: 20 };
  const W_MOSS = { saw: 26, bead: 16, spike: 12, cluster: 16, blot: 8, none: 10 };
  const W_FACE = { pale: 30, graded: 28, mottled: 15, wet: 12, empty: 8, dark: 6 };
  const W_TEX = { scrape: 18, wet: 22, facet: 13, hemp: 6, layers: 6, none: 22 };
  const FACE_G = { pale: 0, graded: 0, empty: 0, mottled: 1, wet: 1, dark: 1 };
  const OUT_G = { none: 0, dabs: 0, chain: 0, broken: 1, inner: 1, multi: 1, onepass: 1 };
  const SIL_MOD = {
    blades: { o: { none: 2.5, dabs: 1.6, onepass: 0.3, multi: 0.5 }, m: { none: 3, spike: 1.5, saw: 0.6, bead: 0.5 }, f: { wet: 2, graded: 1.5 }, t: { scrape: 0.6, hemp: 0.3, wet: 1.5, none: 2, facet: 0.3, layers: 0 } },
    cloud: { o: { none: 2, onepass: 2.5, dabs: 1.5 }, m: { none: 3, blot: 1.5, spike: 0.3 }, f: { wet: 2, mottled: 2 }, t: { wet: 2, facet: 0.3 } },
    block: { f: { dark: 5, mottled: 1.5 }, m: { bead: 2.5, cluster: 2 }, t: { scrape: 2, layers: 1.5 } },
    facets: { t: { facet: 7 }, f: { pale: 1.5, empty: 2, dark: 0.2 }, o: { multi: 2, broken: 1.5, none: 0.3 } },
    terrace: { m: { cluster: 3, saw: 1.5 } },
    diag: { m: { saw: 2, spike: 1.5, bead: 1.5 }, f: { graded: 4, wet: 1.5, pale: 0.4, empty: 0, mottled: 0.5 }, o: { inner: 2, dabs: 1.5, none: 0.5, onepass: 0.3 }, t: { scrape: 1, layers: 0 } },
    taper: { m: { cluster: 3, bead: 2 }, f: { mottled: 2 } },
    capped: { o: { multi: 2, broken: 1.5 }, m: { saw: 2 }, f: { dark: 2.5, graded: 1.5 } },
    slab: { o: { multi: 1.5, inner: 1.5 }, t: { layers: 1.5, facet: 1.5 } },
    tongue: { m: { bead: 2.5, blot: 2, saw: 1.5 }, f: { pale: 1.5, graded: 1.5 }, t: { hemp: 1.5, scrape: 1.5 } },
    tongues: { o: { inner: 0.3, multi: 0.15, onepass: 0.2, broken: 0.6, none: 1.3, dabs: 1.5 }, m: { bead: 3, blot: 1.5, saw: 2, cluster: 1.5, spike: 0 }, f: { wet: 2, pale: 1.5, graded: 1.5, dark: 0.3, empty: 0.2 }, t: { scrape: 0.4, hemp: 0.4, wet: 1.5, none: 2.5, facet: 0.2, layers: 0 } },
    hook: { o: { inner: 1.5 }, m: { saw: 1.5 } },
    flat: { t: { layers: 2 }, m: { saw: 1.5, cluster: 1.5 } },
    mound: { t: { layers: 1.5 }, m: { cluster: 1.5, spike: 1.5 } },
    wedge: { t: { layers: 1.5 }, f: { dark: 1.5 } },
    pebble: { f: { dark: 6, wet: 3, empty: 0.2 }, o: { none: 3, inner: 0.2 }, m: { none: 4, saw: 1, spike: 0.2, bead: 0.3 }, t: { none: 4, facet: 0.1, hemp: 0.1 } },
  };
  const TONE_MOD = {
    pale: { m: { none: 2 }, f: { pale: 1.6, graded: 1.4, dark: 0.15, wet: 0.7, empty: 0.2 }, o: { none: 1.5, onepass: 1.5 } },
    dark: { f: { dark: 3, wet: 2, mottled: 1.5, empty: 0.3, pale: 0.5 } },
  };
  const LEGACY_TEX = {                             // 옛 질감 코드 → 축
    T1: { face: 'pale', outline: 'broken', moss: 'saw' }, T2: { face: 'dark', outline: 'none', moss: 'saw' }, T3: { face: 'graded', outline: 'inner', moss: 'saw' },
    T4: { face: 'empty', outline: 'multi', tex: 'scrape', moss: 'none' }, T5: { face: 'pale', outline: 'broken', tex: 'facet' }, T6: { face: 'empty', outline: 'inner', moss: 'saw' },
    T7: { face: 'pale', outline: 'broken', moss: 'cluster' },
  };
  const FACE_TO_T = { pale: 'T1', dark: 'T2', graded: 'T3', empty: 'T6', mottled: 'T7', wet: 'T1' };
  function sampleBrush(r, rk, spec) {
    const ref = spec.ref && spec.ref.brush ? spec.ref.brush : null, tone = rk.tone;
    let B;
    if (ref && spec.pair === 'unify') {            // 통일: 참조 바위의 필법을 그대로
      B = { outline: ref.outline, moss: ref.moss, face: ref.face, tex: ref.tex, lineK: ref.lineK * R(r, 0.9, 1.1) };
      if (tone === 'pale' && B.face === 'dark') B.face = 'graded';
    } else {
      const m = SIL_MOD[rk.shape] || {}, tm = TONE_MOD[tone] || {};
      const wo = mulW(W_OUT, m.o, tm.o, rk.kind === 'edge' || rk.kind === 'ledge' ? { inner: 1.6 } : null);
      const wm = mulW(W_MOSS, m.m, tm.m), wf = mulW(W_FACE, m.f, tm.f), wt = mulW(W_TEX, m.t, tm.t);
      if (ref && spec.pair === 'contrast') {       // 대비: 면 묶음·윤곽 묶음·태점 방식을 참조와 다르게
        for (const k in wf) if (FACE_G[k] === FACE_G[ref.face]) wf[k] *= 0.04;
        for (const k in wo) if (OUT_G[k] === OUT_G[ref.outline]) wo[k] *= 0.12;
        if (ref.moss in wm) wm[ref.moss] *= 0.08;
        if (ref.tex in wt) wt[ref.tex] *= 0.3;
      }
      B = { outline: pk(r, wo), moss: pk(r, wm), face: pk(r, wf), tex: pk(r, wt), lineK: R(r, 0.8, 1.25) };
    }
    // 강제 지정: spec.tex는 옛 T 코드이거나 {outline, moss, face, tex} 일부
    const force = typeof spec.tex === 'string' ? LEGACY_TEX[spec.tex] : (spec.tex && typeof spec.tex === 'object' ? spec.tex : null);
    if (force) for (const k of ['outline', 'moss', 'face', 'tex']) if (force[k]) B[k] = force[k];
    if (B.outline === 'none' && B.face === 'empty') B.face = r() < 0.5 ? 'wet' : 'graded';   // 몰골에 빈 면이면 형태가 사라짐
    if (B.face === 'empty' && !((rk.kind === 'standing' || rk.kind === 'low') && (B.outline === 'multi' || B.outline === 'broken'))) B.face = 'pale';
    if (!force || !force.outline) {
      if (B.moss === 'bead' && B.outline !== 'none' && r() < 0.6) B.outline = 'chain';      // 염주 점이 테를 대신함
    }
    if (B.outline === 'chain' && B.moss !== 'bead') B.moss = 'bead';
    // 개수 (중앙값 16, 8~25, 드물게 40)
    const big = r() < 0.1;
    B.mossN = { saw: Math.round(big ? R(r, 25, 40) : R(r, 8, 25)), bead: Math.round(R(r, 18, 42)), spike: Math.round(R(r, 10, 28)),
      cluster: 0, blot: Math.round(R(r, 3, 4.4)), none: 0 }[B.moss];
    if (B.moss === 'cluster') { B.mossG = Math.round(R(r, 3, 6)); B.mossN = Math.min(45, Math.round(B.mossG * R(r, 5, 12))); }
    const small = rk.shape === 'pebble' ? 0.35 : 1, paleK = tone === 'pale' ? 0.6 : 1;
    B.mossN = Math.round(B.mossN * small * paleK);
    B.mossAt = B.moss === 'bead' ? { edge: 1 } : B.moss === 'spike' ? { edge: 0.8, base: 0.2 } : B.moss === 'blot' ? { edge: 0.7, ridge: 0.3 }
      : B.moss === 'cluster' ? { edge: R(r, 0.2, 0.6), ridge: R(r, 0.1, 0.5), base: R(r, 0.1, 0.4), interior: R(r, 0.05, 0.35) }
      : { edge: R(r, 0.5, 0.9), ridge: R(r, 0, 0.3), base: R(r, 0.05, 0.25), interior: R(r, 0, 0.1) };
    if (rk.kind === 'top' || rk.kind === 'ledge') B.mossAt = { edge: 1 };
    B.holes = r() < 0.08 && rk.kind !== 'top' && rk.kind !== 'ledge' && rk.shape !== 'pebble' && rk.shape !== 'blades' ? (r() < 0.25 ? 2 : 1) : 0;
    B.ink = tone === 'pale' ? 0.42 : tone === 'dark' ? 1.1 : 1;
    B.gradX = B.face === 'graded' && ((B.outline === 'inner' && (rk.kind === 'edge' || rk.kind === 'ledge') && r() < 0.7) || rk.shape === 'diag');   // 안쪽 변만 짙고 붙은 쪽으로 사라짐
    return B;
  }

  // ── 받침 자리 ──
  function surfaceNear(rk, x, y, hRef) {          // 세로선 x와 윤곽의 교차 중 y에 가장 가까운 것
    const p = rk.pts; let best = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
        const yy = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
        const d = Math.abs(yy - y) + (yy < y ? 0.3 * hRef * 0 : 0);
        if (!best || d < best.d) best = { y: yy, d };
      }
    }
    return best && best.d < hRef * 0.25 ? best.y : null;
  }
  function visBox(bb, W, H, pts) {                 // 화면 안에 보이는 범위 (다각형이 있으면 화면 안 꼭짓점과 테두리 교차점으로)
    let x0 = Math.max(0, bb.x0), x1 = Math.min(W, bb.x1), y0 = Math.max(0, bb.y0), y1 = Math.min(H, bb.y1);
    if (pts && pts.length > 2) {
      let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9;
      const add = (x, y) => { if (x < -0.5 || x > W + 0.5 || y < -0.5 || y > H + 0.5) return; a0 = Math.min(a0, x); a1 = Math.max(a1, x); c0 = Math.min(c0, y); c1 = Math.max(c1, y); };
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length]; add(p[0], p[1]);
        for (const ex of [0, W]) if ((p[0] - ex) * (q[0] - ex) < 0) add(ex, p[1] + (q[1] - p[1]) * (ex - p[0]) / (q[0] - p[0]));
        for (const ey of [0, H]) if ((p[1] - ey) * (q[1] - ey) < 0) add(p[0] + (q[0] - p[0]) * (ey - p[1]) / (q[1] - p[1]), ey);
      }
      if (a1 > a0 && c1 > c0) { x0 = a0; x1 = a1; y0 = c0; y1 = c1; }
    }
    return { x0, x1, y0, y1, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }
  function footOf(rk, polys, W) {                  // 발치: 밑(화면 안이면 바위 밑, 아니면 화면 밑변)에서 열린 쪽 바로 옆
    const dir = rk.dir, fy = Math.max(0, rk.bb.y0), yy = fy + Math.max(2, rk.vb.h * 0.05);
    let sx = null;
    for (const p of polys) { const x = rockSideAt({ pts: p }, yy, dir); if (x != null && (sx == null || (x - sx) * dir > 0)) sx = x; }
    if (sx == null) return null;
    return { x: clamp(sx + dir * W * 0.012, W * 0.03, W * 0.97), y: fy, dir };
  }
  function anchorsOf(rk, W, H, lrec, unders) {
    const dir = rk.dir, vb = rk.vb, kind = rk.kind, xIn = x => clamp(x, W * 0.03, W * 0.97);
    let top = null;
    if (kind !== 'top') {                          // 정상: 열린 쪽 부분에서 높고 평평한 곳 (날카로운 봉우리 끝은 피함)
      const o0 = kind === 'edge' ? 0.22 : 0.15, o1 = kind === 'edge' ? 0.92 : 0.85, dx = Math.max(2, vb.w / 40);
      let best = -1e9;
      for (let k = 0; k <= 28; k++) {
        const o = o0 + (o1 - o0) * k / 28, x = dir > 0 ? vb.x0 + vb.w * o : vb.x1 - vb.w * o;
        if (x < W * 0.03 || x > W * 0.97) continue;
        const y = rockTopAt(rk, x); if (y == null || y > H * 0.97) continue;
        const yl = rockTopAt(rk, x - dx), yr = rockTopAt(rk, x + dx);
        const sl = yl != null && yr != null ? Math.abs(yr - yl) / (2 * dx) : 1;
        const sc = y - 0.22 * vb.h * Math.min(1, sl);
        if (sc > best) { best = sc; top = { x, y }; }
      }
    }
    const ledges = lrec.map(L => {
      const x = xIn(L.xin + (L.xlip - L.xin) * 0.6), y = surfaceNear(rk, x, L.y, rk.vb.h);
      return y == null ? null : { x, y, dir };
    }).filter(Boolean);
    const foot = (kind === 'top' || kind === 'ledge' || rk.float) ? null : footOf(rk, [rk.pts], W);
    const under = unders.map(([ux, uy]) => {       // 혀끝·턱 밑: 가장 가까운 윤곽점에서 조금 아래
      let best = null;
      for (const p of rk.pts) { if (p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue; const d = (p[0] - ux) ** 2 + (p[1] - uy) ** 2; if (!best || d < best.d) best = { d, p }; }
      return best ? { x: xIn(best.p[0]), y: best.p[1] - H * 0.004, dir } : null;
    }).filter(Boolean);
    return { dir, top, ledges, foot, under };
  }

  // ── Rock.build ──
  function build(spec, r, W, H) {
    spec = spec || {};
    if (spec.form && !spec._part) return buildForm(spec, r, W, H);   // 새 경로 (바위·석란 2차): 표지가 있을 때만
    const kind = ['edge', 'ledge', 'top', 'standing', 'low'].includes(spec.kind) ? spec.kind : 'standing';
    const b0 = spec.box || { x0: W * 0.3, x1: W * 0.7, y0: 0, y1: H * 0.45 };
    const box = { x0: Math.min(b0.x0, b0.x1), x1: Math.max(b0.x0, b0.x1), y0: Math.min(b0.y0, b0.y1), y1: Math.max(b0.y0, b0.y1) };
    if (box.x1 - box.x0 < 6) box.x1 = box.x0 + 6;
    if (box.y1 - box.y0 < 6) box.y1 = box.y0 + 6;
    const cxB = (box.x0 + box.x1) / 2;
    const edge = kind === 'top' ? 'top' : (kind === 'edge' || kind === 'ledge') ? (spec.edge === 'right' || spec.edge === 'left' ? spec.edge : cxB > W / 2 ? 'right' : 'left') : null;
    const gdir = edge === 'left' ? 1 : edge === 'right' ? -1 : 0;
    // 위 현애는 edge: 'top' 또는 붙은 옆 'left'|'right' 둘 다 받음 (옆이면 그 위 모서리에 붙음)
    const topAttach = kind === 'top' && (spec.edge === 'left' || spec.edge === 'right') ? spec.edge : null;
    const dir = spec.open === 1 || spec.open === -1 ? spec.open : gdir || (topAttach ? (topAttach === 'left' ? 1 : -1) : (cxB < W / 2 ? 1 : -1));
    const tone = spec.tone === 'pale' || spec.tone === 'dark' ? spec.tone : 'normal';
    const pad = Math.max(6, 0.03 * Math.max(W, H));
    let cp, shape, sil = {}, tips = [], vis = 1;
    if (kind === 'top') {
      const t = topCtrl(spec, r, W, H, box, pad, topAttach);
      cp = t.cp; shape = 'tongues'; sil = { float: true }; tips = t.tips;
    } else {
      const lib = SIL_LIB[kind];
      shape = spec.silhouette && lib[spec.silhouette] ? spec.silhouette : pk(r, silWeights(kind, box));
      if (kind === 'edge') vis = spec.vis != null ? clamp(spec.vis, 0.15, 1) : (r() < 0.4 ? 1 : R(r, 0.3, 0.95));
      else if (kind === 'ledge') vis = spec.vis != null ? clamp(spec.vis, 0.3, 1) : R(r, 0.75, 1);
      sil = lib[shape](r, vis);
      let tilt = 0;
      if (kind === 'standing' || kind === 'low') {     // 기울기: 절반은 ±10° 안, ±20°까지
        tilt = spec.tilt != null ? spec.tilt : sil.tilt != null ? sil.tilt : (r() < 0.55 ? J(r, 0.17) : J(r, 0.35)) * (kind === 'low' ? 0.5 : 1);
        if (sil.blocky || sil.sharp) tilt *= 0.4;
      }
      cp = place(sil, kind, box, gdir, dir, vis, tilt, W, H, pad, r);
    }
    // 둥근 돌(구름머리·둔덕·조약돌·위 혀)은 모서리를 깎아 둥글게 (Chaikin 2번)
    if (SMOOTH_SIL[shape]) cp = chaikin(chaikin(cp));
    // 요청한 높이마다 턱
    const lrec = [];
    const ys = (spec.ledges || []).map(Number).filter(Number.isFinite);
    if (ys.length) {
      let y0 = 1e9, y1 = -1e9; for (const q of cp) if (!q.off) { y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      y0 = Math.max(y0, 0); y1 = Math.min(y1, H);
      const h = Math.max(10, y1 - y0), sorted = ys.map((y, i) => ({ y, i })).sort((a, b) => b.y - a.y);
      const got = new Array(ys.length).fill(null);
      for (let k = 0; k < sorted.length; k++) {
        let yl = sorted[k].y;
        if (yl < y0 - h * 0.1 || yl > y1 + h * 0.05) continue;
        yl = clamp(yl, y0 + h * 0.05, y1 - h * 0.05);
        const up = k ? sorted[k - 1].y - yl : 1e9, dn = k < sorted.length - 1 ? yl - sorted[k + 1].y : 1e9;
        const hN = Math.max(4, Math.min(h * R(r, 0.06, 0.1), up * 0.42, H * 0.06)), hB = Math.max(3, Math.min(hN * R(r, 0.35, 0.6), dn * 0.35));
        const rec = insertLedge(cp, yl, dir, hN, hB, r, W);
        if (rec) { rec.y = sorted[k].y >= y0 && sorted[k].y <= y1 ? sorted[k].y : yl; got[sorted[k].i] = rec; }
      }
      for (const g of got) if (g) lrec.push(g);
    }
    // 거칠게
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const q of cp) if (!q.off) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const vszCtrl = Math.min(Math.min(W, x1) - Math.max(0, x0), Math.min(H, y1) - Math.max(0, y0));
    const crag = (sil.blocky ? 0.05 : sil.pebble ? 0.08 : shape === 'cloud' ? 0.09 : R(r, 0.1, 0.17));
    const pts = rough(cp, r, crag, Math.max(3, 0.014 * Math.max(20, vszCtrl)));
    const rk = finishRock(pts, r, shape, 'T1', null, kind === 'ledge' || kind === 'top');
    Object.assign(rk, { kind, edge, attach: topAttach || edge, dir, spec, tone, parts: [], occl: [], float: !!sil.float, vis });
    rk.vb = visBox(rk.bb, W, H, rk.pts);
    // 바림 중심: 보이는 부분의 무게중심
    let sx = 0, sy = 0, sn = 0;
    for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) { const x = rk.vb.x0 + rk.vb.w * (i + 0.5) / 14, y = rk.vb.y0 + rk.vb.h * (j + 0.5) / 14; if (pointInPoly(pts, x, y)) { sx += x; sy += y; sn++; } }
    if (sn) { rk.cx = sx / sn; rk.cy = sy / sn; } else { rk.cx = (rk.vb.x0 + rk.vb.x1) / 2; rk.cy = (rk.vb.y0 + rk.vb.y1) / 2; }
    // 붓 방향(면 획이 흐르는 쪽)
    const vb = rk.vb;
    rk.axis = sil.axis === 'diag' ? Math.atan2(-vb.h, dir * vb.w) : sil.axis === 'tongue' ? Math.atan2(-vb.h, dir * vb.w * 0.9)
      : (kind === 'low' || vb.w > vb.h * 1.4) ? (r() < 0.5 ? 0 : Math.PI) + J(r, 0.12) : -Math.PI / 2 + J(r, 0.2);
    // 자연스러운 턱(층층 턱 실루엣)도 참고용으로
    rk.shelves = (sil.shelves || []).map(([u, v]) => { const y = box.y0 + v * (box.y1 - box.y0), x = rockSideAt(rk, y + 2, dir); return x == null ? null : { x: x - dir * 4, y, dir }; }).filter(Boolean);
    const unders = kind === 'top' ? tips : (sil.under || []).map(([u, v]) => {
      const vv = box.y0 + v * (box.y1 - box.y0);
      const openX = gdir > 0 ? box.x1 : box.x0, edgeX = gdir > 0 ? 0 : W, Wf = Math.abs(openX - edgeX);
      return [openX - (gdir || dir) * (1 - u) * Wf, vv];
    });
    if (kind === 'ledge' && !unders.length) unders.push([dir > 0 ? vb.x1 - vb.w * 0.2 : vb.x0 + vb.w * 0.2, vb.y0]);
    rk.brush = sampleBrush(r, rk, spec);
    rk.tex = FACE_TO_T[rk.brush.face] || 'T1';
    rk.anchors = anchorsOf(rk, W, H, lrec, unders);
    rk.ledgeRecs = lrec;
    // 2겹(앞 쐐기)과 곁돌
    if (!spec._part) {
      const tall = kind === 'edge' || kind === 'standing';
      const wantLayer = spec.layer === 'wedge' || (spec.layer == null && tall && !lrec.length && !rk.float && r() < 0.1);
      if (wantLayer) addWedge(rk, r, W, H);
      let nc = spec.companions;
      if (nc == null) nc = r() < 0.22 ? +pk(r, { 1: 3, 2: 4, 3: 2 }) : 0;
      if (kind === 'top' || kind === 'ledge' || rk.float) nc = 0;
      if (nc > 0) addCompanions(rk, clamp(Math.round(nc), 0, 5), r, W, H);
      // 같은 그림의 다른 바위: 겹치면 앞 돌이 뒤 돌의 면·획을 가림
      const ref = spec.ref;
      if (ref && ref.pts && ref.bb) {
        const ov = !(rk.bb.x1 < ref.bb.x0 || rk.bb.x0 > ref.bb.x1 || rk.bb.y1 < ref.bb.y0 || rk.bb.y0 > ref.bb.y1);
        if (ov) {
          const meBack = tone === 'pale' && ref.tone !== 'pale', refBack = ref.tone === 'pale' && tone !== 'pale';
          const front = meBack ? ref : refBack ? rk : (rk.bb.y0 <= ref.bb.y0 ? rk : ref);
          const back = front === rk ? ref : rk;
          (back.occl = back.occl || []).push(front.pts);
        }
      }
    }
    return rk;
  }
  // 앞 쐐기(2겹): 바위 아래쪽 열린 쪽에 걸친 낮은 돌, 다른 묵법
  function addWedge(rk, r, W, H) {
    const vb = rk.vb, dir = rk.dir, base = Math.max(0, rk.bb.y0);
    const w = clamp(vb.w * R(r, 0.45, 0.75), W * 0.08, W * 0.4), h = Math.min(vb.h * R(r, 0.2, 0.36), w * 1.1);
    const xo = rockSideAt(rk, base + h * 0.5, dir) ?? (dir > 0 ? vb.x1 : vb.x0);
    const cx = clamp(xo - dir * w * R(r, 0.05, 0.3), w * 0.3, W - w * 0.3), y0 = base - h * 0.12;
    const part = build({ kind: 'low', silhouette: r() < 0.6 ? 'wedge' : 'flat', box: { x0: cx - w / 2, x1: cx + w / 2, y0, y1: y0 + h }, open: dir,
      tone: rk.tone === 'pale' ? 'normal' : (r() < 0.5 ? 'dark' : 'normal'), ref: rk, pair: 'contrast', _part: true }, r, W, H);
    part.role = 'layer';
    rk.parts.push(part); rk.occl.push(part.pts);
    const f = footOf(rk, [rk.pts, part.pts], W); if (f && rk.anchors.foot) rk.anchors.foot = f;
  }
  // 곁돌: 발치의 조약돌 1~3개 (검은 조약돌이 흔함). 바위 앞에 놓여 바위 면을 가림
  function addCompanions(rk, n, r, W, H) {
    const foot = rk.anchors.foot; if (!foot) return;
    const dir = rk.dir, vb = rk.vb, base = foot.y;
    const black = r() < 0.6;
    let x = foot.x - dir * vb.w * R(r, 0.05, 0.12);
    for (let k = 0; k < n; k++) {
      const w = clamp(vb.w * R(r, 0.12, 0.26) * (k ? R(r, 0.55, 0.9) : 1), W * 0.035, W * 0.16), h = w * R(r, 0.45, 0.75);
      const y0 = base - h * R(r, 0.05, 0.3);
      const xx = clamp(x, w * 0.5, W - w * 0.5);
      const pb = build({ kind: 'low', silhouette: 'pebble', box: { x0: xx - w / 2, x1: xx + w / 2, y0, y1: y0 + h }, open: dir, tone: black ? 'dark' : rk.tone,
        tex: black ? { face: r() < 0.7 ? 'dark' : 'wet', outline: r() < 0.7 ? 'none' : 'broken', moss: 'none' } : null,
        ref: rk, pair: black ? 'contrast' : 'unify', _part: true, tilt: J(r, 0.3) }, r, W, H);
      pb.role = 'companion';
      rk.parts.push(pb); rk.occl.push(pb.pts);
      x += dir * w * R(r, 0.55, 0.95) * (r() < 0.25 ? -0.6 : 1);
    }
  }

  // ── 그리기 준비: 법선 · 보이는 구간 ──
  function geom(rk, W, H) {
    const p = rk.pts, n = p.length;
    let A = 0;
    for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
    const sg = A >= 0 ? 1 : -1;                    // 반시계면 바깥 법선 = (dy, -dx)
    const nx = new Float32Array(n), ny = new Float32Array(n), vis = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const a = p[(i - 2 + n) % n], b = p[(i + 2) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      nx[i] = sg * dy / l; ny[i] = -sg * dx / l;
      const q = p[i]; vis[i] = q[0] > 0.5 && q[0] < W - 0.5 && q[1] > 0.5 && q[1] < H - 0.5 ? 1 : 0;
    }
    const runs = [];
    let start = -1;
    for (let i = 0; i < n; i++) if (!vis[i]) { start = i; break; }
    if (start < 0) { const idx = []; for (let k = 0; k < 2 * n; k++) idx.push(k % n); runs.push({ idx, m: n, closed: true }); }
    else {
      let cur = null;
      for (let k = 1; k <= n; k++) {
        const i = (start + k) % n;
        if (vis[i]) (cur = cur || []).push(i);
        else if (cur) { if (cur.length >= 2) runs.push({ idx: cur, m: cur.length }); cur = null; }
      }
      if (cur && cur.length >= 2) runs.push({ idx: cur, m: cur.length });
    }
    let per = 0;
    for (const run of runs) { let L = 0; for (let k = 0; k + 1 < run.m + (run.closed ? 1 : 0); k++) L += dist(p[run.idx[k]], p[run.idx[k + 1]]); run.len = L; per += L; }
    const vb = rk.vb || visBox(rk.bb, W, H, rk.pts);
    const sz = Math.min(vb.w, vb.h) * 0.6 + Math.sqrt(vb.w * vb.h) * 0.4;
    return { p, n, nx, ny, vis, runs, per, vb, sz };
  }
  function span(C, lenPx, wf) {                    // 가중치로 시작점을 골라 윤곽을 따라 lenPx만큼
    const { g, r } = C, p = g.p;
    let tot = 0; const cand = [];
    for (const run of g.runs) for (let k = 0; k < run.m; k++) { const w = wf(run.idx[k]); if (w > 0) { tot += w; cand.push(run, k, w); } }
    if (!tot) return null;
    let x = r() * tot, run = cand[cand.length - 3], k0 = cand[cand.length - 2];
    for (let c = 0; c < cand.length; c += 3) { x -= cand[c + 2]; if (x <= 0) { run = cand[c]; k0 = cand[c + 1]; break; } }
    const idx = [run.idx[k0]], lim = run.closed ? run.idx.length : run.m;
    let L = 0, k = k0;
    while (L < lenPx && k + 1 < lim && idx.length < run.m) { L += dist(p[run.idx[k]], p[run.idx[k + 1]]); k++; idx.push(run.idx[k]); }
    let kb = k0;
    while (L < lenPx && kb > 0 && !run.closed) { kb--; L += dist(p[run.idx[kb]], p[run.idx[kb + 1]]); idx.unshift(run.idx[kb]); }
    return idx.length >= 2 ? idx : null;
  }
  function walk(C, idx, spacing, jit) {            // 윤곽을 따라 일정 간격의 점 (위치·법선)
    const { g, r } = C, p = g.p, out = [];
    let s = spacing * r() * 0.8;
    for (let k = 0; k + 1 < idx.length; k++) {
      const i = idx[k], j = idx[k + 1], a = p[i], b = p[j], l = dist(a, b);
      while (s < l) {
        const t = s / l, nx = g.nx[i] + (g.nx[j] - g.nx[i]) * t, ny = g.ny[i] + (g.ny[j] - g.ny[i]) * t, nl = Math.hypot(nx, ny) || 1;
        out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, nx: nx / nl, ny: ny / nl });
        s += spacing * (1 + J(r, jit));
      }
      s -= l;
    }
    return out;
  }
  const smoothPath = (path, k) => {
    if (!k || path.length < 3) return path;
    return path.map((q, i) => { if (i === 0 || i === path.length - 1) return q; let sx = 0, sy = 0, sw = 0;
      for (let d = -k; d <= k; d++) { const j = clamp(i + d, 0, path.length - 1), w = k + 1 - Math.abs(d); sx += path[j][0] * w; sy += path[j][1] * w; sw += w; } return [sx / sw, sy / sw]; });
  };
  // pathOf 와 같되 C.r 를 쓰지 않음 (seed 를 따로 줌 — 그림 난수 흐름을 건드리지 않는 덧붙인 획용)
  function pathS(C, path, o, smoothK, seed) {
    path = smoothPath(path, smoothK);
    if (path.length < 2) return null;
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + dist(path[i - 1], path[i]));
    if (cum[cum.length - 1] < 2) return null;
    return stroke(Object.assign({ bx: path[0][0], by: path[0][1], th0: 0, Th: 0, L: cum[cum.length - 1], path, pathCum: cum, static: true }, o, { seed }));
  }
  function pathOf(C, path, o, smoothK) {
    path = smoothPath(path, smoothK);
    if (path.length < 2) return null;
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + dist(path[i - 1], path[i]));
    if (cum[cum.length - 1] < 2) return null;
    return stroke(Object.assign({ bx: path[0][0], by: path[0][1], th0: 0, Th: 0, L: cum[cum.length - 1], path, pathCum: cum, static: true, seed: C.r() * 100 }, o));
  }
  function makeCtx(rk, r, U, W, H) {
    const g = geom(rk, W, H), B = rk.brush, p = rk.pts, vb = g.vb, sz = g.sz;
    const C = { rk, r, U, W, H, g, B, p, vb, sz, dir: rk.dir || 1, ink: B.ink, axis: rk.axis ?? -Math.PI / 2 };
    C.lw = clamp(sz * 0.018 * (B.lineK || 1), U * 0.0022, U * 0.009) * (rk.tone === 'pale' ? 0.8 : 1);
    C.d0 = clamp(sz * 0.04, U * 0.0035, U * 0.016);
    C.ext = Math.abs(vb.w * Math.cos(C.axis)) + Math.abs(vb.h * Math.sin(C.axis));
    C.dk = x => Math.min(0.97, x * C.ink);
    C.inside = (x, y) => pointInPoly(p, x, y);
    C.oX = o => C.dir > 0 ? vb.x0 + vb.w * o : vb.x1 - vb.w * o;     // 열린 정도(0 뒤 → 1 열린 쪽) → x
    C.open = x => C.dir > 0 ? (x - vb.x0) / vb.w : (vb.x1 - x) / vb.w;
    C.inPt = (y0 = 0, y1 = 1, o0 = 0, o1 = 1) => {
      for (let t = 0; t < 40; t++) { const x = C.oX(R(r, o0, o1)), y = vb.y0 + vb.h * R(r, y0, y1); if (C.inside(x, y)) return [x, y]; }
      return [rk.cx, rk.cy];
    };
    C.edgeStart = (P, a) => {                      // P에서 a 반대로 가다 바위 밖으로 나가는 곳 (획 머리가 윤곽 밖에서 시작)
      const c = Math.cos(a), s = Math.sin(a), step = Math.max(2, sz * 0.02);
      let x = P[0], y = P[1];
      for (let k = 0; k < 300; k++) { const nx = x - c * step, ny = y - s * step; if (!C.inside(nx, ny) || nx < -2 || nx > W + 2 || ny < -2 || ny > H + 2) return [nx - c * step, ny - s * step]; x = nx; y = ny; }
      return [x, y];
    };
    C.st = o => stroke(Object.assign({ static: true, seed: r() * 100 }, o));
    C.contour = (idx, o, inset, k) => pathOf(C, idx.map(i => [p[i][0] - g.nx[i] * inset, p[i][1] - g.ny[i] * inset]), o, k);
    C.span = (len, wf) => span(C, len, wf);
    C.walk = (idx, sp, jit) => walk(C, idx, sp, jit);
    C.wTop = i => Math.max(0, g.ny[i] - 0.15) * 2 + 0.15 * Math.max(0, g.nx[i] * C.dir);
    C.wEdge = i => 0.25 + Math.max(0, g.ny[i]) * 1.5 + Math.max(0, g.nx[i] * C.dir) * 0.8;
    C.wOpen = i => 1 + 1.6 * Math.max(0, g.nx[i] * C.dir) + Math.max(0, g.ny[i]);
    C.facets = [];
    return C;
  }

  // 둥글고 무른 번짐 (둥근 점 획을 크게, 결 방향으로 조금 길게)
  const blob = (C, P, d, dark, pool) => { const r = C.r, a = C.axis + J(r, 0.6), L = d * R(r, 1.1, 1.8);
    return C.st({ dot: true, dotShape: 'round', bx: P[0] - Math.cos(a) * L / 2, by: P[1] - Math.sin(a) * L / 2, th0: a, Th: J(r, 0.3), L, maxW: d, dark, pool, load: 1, drain: 0.2, dry: R(r, 0.1, 0.25), bristle: 4 }); };
  // ── 면: 스텐실 안의 넓고 젖은 측필 (rk.fill) ──
  // 레퍼런스의 면은 넓은 젖은 측필 몇 획 + 농담 변화 + 흰 남김. 획은 윤곽 밖에서 시작해 윤곽 밖에서 끝나거나 먹이 다해 사라짐(네모난 끝이 안 보이게)
  // bristle: 붓털 굵기 배율(FS_INK). 3~5면 결이 굵은 젖은 측필, 1이면 가는 붓털(마른 갈필)
  function faceStrokes(C, fill) {
    const { B, r, sz, ext, axis, dk } = C;
    const side = (P, a, L, o) => fill.push(C.st(Object.assign({ side: true, bx: P[0], by: P[1], th0: a, Th: J(r, 0.2), L, pool: 0.1, bristle: R(r, 2.2, 3.5) }, o)));
    const down = (y0, y1, o0, o1) => { const P = C.inPt(y0, y1, o0, o1), a = axis + J(r, 0.15), S = C.edgeStart(P, a); return { S, a, P, d: dist(S, P) }; };
    const thru = q => q.d + ext * 1.3;             // 바위를 끝까지 지나감 (끝은 스텐실이 자름)
    if (B.face === 'pale') {                       // 담묵 바림: 넓은 옅은 측필 2~3획
      for (let k = 0, n = Math.round(R(r, 2, 3)); k < n; k++) { const q = down(0.2, 0.9); side(q.S, q.a, thru(q), { maxW: sz * R(r, 0.35, 0.6), dark: dk(R(r, 0.13, 0.24)), load: R(r, 0.8, 1), drain: R(r, 0.5, 0.8), dry: R(r, 0.15, 0.35) }); }
    } else if (B.face === 'graded') {              // 한쪽(위, 또는 열린 변)이 짙고 사라짐: 먹이 다하며 옅어짐
      const n = Math.round(R(r, 2, 4));
      for (let k = 0; k < n; k++) {
        if (B.gradX) {
          const o = 1 - k / Math.max(1, n - 1) * R(r, 0.4, 0.6), q = down(0.1, 0.95, o, o);
          side(q.S, q.a, thru(q), { maxW: sz * R(r, 0.26, 0.42), dark: dk(R(r, 0.24, 0.42) * (0.45 + 0.55 * o)), load: R(r, 0.9, 1.05), drain: R(r, 0.7, 0.95), dry: R(r, 0.2, 0.4), bristle: R(r, 2, 3) });
        } else {
          const q = down(0.6, 0.98);
          side(q.S, q.a, thru(q), { maxW: sz * R(r, 0.35, 0.55), dark: dk(R(r, 0.22, 0.4)), load: R(r, 0.9, 1.05), drain: R(r, 1.0, 1.15), dry: R(r, 0.2, 0.4), bristle: R(r, 2, 3) });
        }
      }
    } else if (B.face === 'mottled') {             // 얼룩: 셰이더 얼룩 모드 + 이리저리 넓은 옅은 측필
      for (let k = 0, n = Math.round(R(r, 2, 3)); k < n; k++) {
        const P = C.inPt(), a = axis + J(r, 1.0), L = sz * R(r, 0.35, 0.6);
        side([P[0] - Math.cos(a) * L / 2, P[1] - Math.sin(a) * L / 2], a, L, { maxW: sz * R(r, 0.25, 0.4), dark: dk(R(r, 0.12, 0.22)), load: 0.9, drain: 0.7, dry: R(r, 0.2, 0.4), pool: 0.08 });
      }
    } else if (B.face === 'wet') {                 // 젖은 번짐: 크고 젖은 측필, 먹 고임
      for (let k = 0, n = Math.round(R(r, 2, 4)); k < n; k++) { const q = down(0.15, 0.95); side(q.S, q.a, thru(q), { maxW: sz * R(r, 0.35, 0.55), dark: dk(R(r, 0.22, 0.4)), load: 1.15, drain: R(r, 0.45, 0.75), dry: R(r, 0.05, 0.18), pool: 0.22 }); }
    } else if (B.face === 'dark') {                // 먹 채움: 젖은 농묵 측필 몇 획, 획 사이 흰 틈
      for (let k = 0, n = Math.round(R(r, 3, 5)); k < n; k++) { const q = down(0.3, 0.98); side(q.S, q.a + J(r, 0.2), thru(q), { maxW: sz * R(r, 0.28, 0.42), dark: dk(R(r, 0.45, 0.68)), load: R(r, 1, 1.15), drain: R(r, 0.5, 0.8), dry: R(r, 0.2, 0.4), bristle: R(r, 2, 3) }); }
    } else if (B.face === 'empty' && r() < 0.5) {
      const q = down(0.3, 0.9); side(q.S, q.a, thru(q), { maxW: sz * 0.4, dark: dk(0.1), load: 0.8, drain: 0.8, dry: 0.4 });
    }
  }
  // ── 질감 ──
  function textureStrokes(C, fill, out) {
    const { B, r, sz, ext, axis, dk, lw, p, g } = C;
    if (B.tex === 'scrape') {                      // 마른 비벼긁기: 윤곽 가까이 짧게만 (넓은 면을 털로 덮지 않음)
      for (let k = 0, n = Math.round(R(r, 1, 3)); k < n; k++) {
        const idx = C.span(1, C.wOpen); if (!idx) break;
        const i = idx[0]; let a = axis + J(r, 0.2); const inw = Math.cos(a) * -g.nx[i] + Math.sin(a) * -g.ny[i];   // 결 방향으로만 (모서리에서 부챗살로 퍼지지 않게)
        if (Math.abs(inw) < 0.35) continue; if (inw < 0) a += Math.PI;
        const S = [p[i][0] + g.nx[i] * sz * 0.04, p[i][1] + g.ny[i] * sz * 0.04];
        fill.push(C.st({ side: true, bx: S[0], by: S[1], th0: a, Th: J(r, 0.2), L: sz * R(r, 0.25, 0.45), maxW: sz * R(r, 0.1, 0.18),
          dark: dk(R(r, 0.35, 0.55)), load: R(r, 0.55, 0.7), drain: 1.15, dry: R(r, 0.75, 0.9), pool: 0.06, bristle: 2.2 }));
      }
    } else if (B.tex === 'wet') {                  // 젖은 번짐 덩이: 둥글고 무른 먹 자국
      for (let k = 0, n = Math.round(R(r, 1, 2)); k < n; k++) { const P = C.inPt(0.2, 0.9), a = axis + J(r, 0.7), S = C.edgeStart(P, a);
        fill.push(C.st({ side: true, bx: S[0], by: S[1], th0: a, Th: J(r, 0.4), L: dist(S, P) + sz * R(r, 0.15, 0.35), maxW: sz * R(r, 0.22, 0.34), dark: dk(R(r, 0.3, 0.45)), load: 1.15, drain: 1.1, dry: R(r, 0.1, 0.25), pool: 0.3, bristle: 3 })); }
    } else if (B.tex === 'facet') {                // 면 분할선 2~3개: 윤곽에서 안으로 꺾여 들어감 + 면마다 농담
      for (let f = 0, nf = Math.round(R(r, 2, 3)); f < nf; f++) {
        const idx = C.span(1, i => 0.3 + Math.max(0, g.ny[i]) + Math.max(0, g.nx[i] * C.dir)); if (!idx) break;
        const i = idx[0]; let x = p[i][0], y = p[i][1], a = Math.atan2(-g.ny[i], -g.nx[i]) + J(r, 0.5);
        const path = [[x, y]];
        for (let s = 0, ns = Math.round(R(r, 2, 3)); s < ns; s++) {
          const l = sz * R(r, 0.12, 0.28); a += J(r, 0.8);
          const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
          if (!C.inside(nx, ny)) break;
          x = nx; y = ny; path.push([x, y]);
        }
        if (path.length < 2) continue;
        C.facets.push(path);
        const st = pathOf(C, path, { press: true, tip: 0.4, widthVar: 0.6, maxW: lw * R(r, 0.9, 1.4), dark: dk(R(r, 0.55, 0.78)), load: 0.95, drain: 0.5, dry: R(r, 0.25, 0.45), bristle: 1.5 }, 1);
        if (st) out.push(st);
        // 면 한쪽을 옅게 바름 (면마다 농담)
        const e = path[path.length - 1], da = Math.atan2(e[1] - path[0][1], e[0] - path[0][0]), sd = r() < 0.5 ? 1 : -1, off = sz * R(r, 0.08, 0.14);
        const bx = path[0][0] - Math.sin(da) * off * sd, by = path[0][1] + Math.cos(da) * off * sd;
        fill.push(C.st({ side: true, bx, by, th0: da, Th: J(r, 0.2), L: dist(path[0], e) * 1.2 + sz * 0.1, maxW: sz * R(r, 0.16, 0.26), dark: dk(R(r, 0.15, 0.28)), load: 0.95, drain: 0.7, dry: R(r, 0.15, 0.35), pool: 0.1, bristle: 4 }));
      }
    } else if (B.tex === 'hemp') {                 // 피마준: 결 따라 길고 가는 담묵선 몇 가닥 (성기게)
      const P = C.inPt(0.55, 0.95), k = Math.round(R(r, 2, 4)), gap = lw * R(r, 5, 9), amp = sz * R(r, 0.01, 0.025), wl = ext * R(r, 0.15, 0.3), Lh = ext * R(r, 0.25, 0.5);
      const ca = Math.cos(axis), sa = Math.sin(axis);
      for (let j = 0; j < k; j++) {
        const o = (j - k / 2) * gap, x0 = P[0] - sa * o, y0 = P[1] + ca * o, ph = r() * TAU, path = [];
        for (let s = 0; s <= Lh; s += Math.max(3, Lh / 24)) {
          const w = amp * Math.sin(s / wl * TAU + ph), x = x0 + ca * s - sa * w, y = y0 + sa * s + ca * w;
          if (!C.inside(x, y)) { if (path.length) break; else continue; }
          path.push([x, y]);
        }
        const st = pathOf(C, path, { line: true, maxW: lw * R(r, 0.4, 0.65), dark: dk(R(r, 0.3, 0.48)), load: 0.8, drain: 0.6, dry: R(r, 0.4, 0.65), bristle: 1.5 }, 1);
        if (st) out.push(st);
      }
    } else if (B.tex === 'layers') {               // 가로 층: 윗변을 따라 안쪽으로 몇 겹, 짧게 끊긴 마른 선 (자로 그은 줄 없음)
      for (let k = 0, n = Math.round(R(r, 2, 4)); k < n; k++) {
        const idx = C.span(g.per * R(r, 0.08, 0.16), i => Math.max(0, g.ny[i] - 0.55)); if (!idx) break;
        const depth = sz * R(r, 0.08, 0.3) * (k + 1) / n;
        const path = idx.map(i => [p[i][0] - g.nx[i] * depth, p[i][1] - g.ny[i] * depth]).filter(q => C.inside(q[0], q[1]));
        const st = pathOf(C, path, { press: true, tip: 0.4, widthVar: 0.7, maxW: lw * R(r, 0.6, 1.0), dark: dk(R(r, 0.3, 0.5)), load: 0.8, drain: 0.6, dry: R(r, 0.5, 0.75), bristle: 1.5 }, 6);
        if (st && path.length > 2 && dist(path[0], path[path.length - 1]) > st.L * 0.7) out.push(st);   // 접혀 엉킨 선은 버림
      }
    }
  }
  // ── 윤곽 ──
  function outlineStrokes(C, out, fill) {
    const { B, r, g, lw, dk, sz, U } = C;
    const push = s => { if (s) out.push(s); };
    const press = (w, o) => Object.assign({ press: true, tip: 0.35, widthVar: 0.6, maxW: w, bristle: 2 }, o);
    const line = (w, o) => Object.assign({ line: true, maxW: w }, o);
    if (B.outline === 'broken') {                  // 끊긴 윤곽 3~6 구간 (열린 쪽·윗변 위주)
      const ns = Math.round(R(r, 3, 6)), sideB = r() < 0.45;
      for (let k = 0; k < ns; k++) {
        const idx = C.span(g.per * R(r, 0.07, 0.18), C.wOpen); if (!idx) break;
        const o = { dark: dk(R(r, 0.62, 0.85)), load: R(r, 0.8, 1), drain: 0.5, dry: R(r, 0.3, 0.6) };
        push(C.contour(idx, sideB ? press(lw * R(r, 1.3, 2.2), o) : line(lw * R(r, 0.8, 1.3), o), lw * R(r, 0.3, 0.8), sideB ? 3 : 1));
      }
    } else if (B.outline === 'inner') {            // 안쪽 변만: 화면 안쪽을 향한 변에 굵은 측필, 붙은 쪽은 없음·흐림
      const wIn = i => (g.nx[i] * C.dir > 0.1 || (g.ny[i] > 0.35 && C.open(C.p[i][0]) > 0.45)) ? 1 + Math.max(0, g.nx[i] * C.dir) : 0;
      for (let k = 0, ns = Math.round(R(r, 2, 4)); k < ns; k++) {
        const idx = C.span(g.per * R(r, 0.18, 0.38), wIn); if (!idx) break;
        push(C.contour(idx, press(lw * R(r, 1.6, 2.8), { dark: dk(R(r, 0.62, 0.86)), load: 1, drain: 0.45, dry: R(r, 0.35, 0.6), pool: 0.25 }), lw * 0.9, 3));
      }
      if (r() < 0.5) { const idx = C.span(g.per * R(r, 0.1, 0.2), i => g.ny[i] > 0.3 && C.open(C.p[i][0]) < 0.45 ? 1 : 0);
        if (idx) push(C.contour(idx, line(lw * 0.6, { dark: dk(0.32), load: 0.5, drain: 0.8, dry: 0.92 }), lw, 2)); }
    } else if (B.outline === 'multi') {            // 여러 획: 둘레 대부분을 겹쳐 긋고, 일부는 두 줄(판 두께)
      for (let k = 0, ns = Math.round(R(r, 4, 7)); k < ns; k++) {
        const idx = C.span(g.per * R(r, 0.15, 0.35), () => 1); if (!idx) break;
        const o = { dark: dk(R(r, 0.55, 0.82)), load: R(r, 0.75, 1), drain: 0.5, dry: R(r, 0.35, 0.7) };
        const isP = r() < 0.4, w = isP ? lw * R(r, 1.2, 2) : lw * R(r, 0.7, 1.2);
        push(C.contour(idx, isP ? press(w, o) : line(w, o), lw * R(r, 0.2, 0.6), 2));
        if (r() < 0.35) push(C.contour(idx.slice(0, Math.max(2, Math.floor(idx.length * R(r, 0.5, 0.9)))), line(lw * R(r, 0.5, 0.8), Object.assign({}, o, { dark: o.dark * 0.85 })), lw * R(r, 2.5, 5), 3));
      }
    } else if (B.outline === 'onepass') {          // 한 번에 두른 가는 담묵선
      let run = null; for (const rn of g.runs) if (!run || rn.len > run.len) run = rn;
      if (run) {
        const m = run.m, k0 = run.closed ? Math.floor(r() * m) : Math.floor(r() * m * 0.08), cnt = Math.floor((run.closed ? m * R(r, 0.85, 0.97) : (m - k0) * R(r, 0.85, 1)));
        const idx = run.idx.slice(k0, k0 + cnt);
        const cut = r() < 0.5 ? Math.floor(idx.length * R(r, 0.35, 0.65)) : 0;   // 한 번 끊었다 이어 긋기도
        const o = { dark: dk(R(r, 0.42, 0.66)), load: 0.85, drain: 0.45, dry: R(r, 0.5, 0.8) };
        if (cut) { push(C.contour(idx.slice(0, cut + 1), line(lw * R(r, 0.55, 0.9), o), lw * 0.4, 2)); push(C.contour(idx.slice(cut), line(lw * R(r, 0.55, 0.9), o), lw * 0.4, 2)); }
        else push(C.contour(idx, line(lw * R(r, 0.55, 0.9), o), lw * 0.4, 2));
      }
    } else if (B.outline === 'dabs') {             // 짧은 젖은 측필을 지그재그로 (석파): 윤곽 획이 점 노릇
      let left = 22;
      for (let t = 0; t < 5 && left > 0; t++) {
        const idx = C.span(g.per * R(r, 0.15, 0.3), C.wOpen); if (!idx) break;
        let sgn = 1;
        for (const q of C.walk(idx, sz * R(r, 0.05, 0.09), 0.35)) {
          if (left-- <= 0 || r() < 0.2) continue;
          const w = clamp(sz * R(r, 0.02, 0.04), lw * 1.2, lw * 3), L = w * R(r, 1.3, 2.0);
          let ta = Math.atan2(q.nx, -q.ny); if (Math.sin(ta) > 0) ta += Math.PI;          // 접선 (아래로 내리긋는 쪽)
          const a = ta + (sgn = -sgn) * R(r, 0.25, 0.6), cx = q.x - q.nx * w * 0.4, cy = q.y - q.ny * w * 0.4;
          // 눌러 대고 빼는 점 모양(머리 굵고 꼬리 가늚): 네모난 측필 토막이 되지 않게
          out.push(C.st({ dot: true, dotShape: 'round', bx: cx - Math.cos(a) * L / 2, by: cy - Math.sin(a) * L / 2, th0: a, Th: J(r, 0.3), L, maxW: w * 1.05, dark: dk(R(r, 0.55, 0.85)), load: 1.05, drain: 0.3, dry: R(r, 0.15, 0.35), pool: 0.3, bristle: 2.5 }));
        }
      }
    } else if (B.outline === 'chain') {            // 점이 테를 대신함 (태점에서 그림). 가끔 아주 옅은 선을 밑에
      if (r() < 0.3) { const idx = C.span(g.per * R(r, 0.2, 0.4), C.wOpen); if (idx) push(C.contour(idx, line(lw * 0.5, { dark: dk(0.3), load: 0.6, drain: 0.6, dry: 0.85 }), 0, 2)); }
    } else if (B.outline === 'none') {             // 몰골: 윤곽 안쪽을 따라 젖은 측필 덩이 (스텐실로 바깥이 잘려 덩이 끝이 곧 형태)
      const wNone = C.rk.kind === 'top' ? (i => Math.abs(g.nx[i]) > 0.5 && g.ny[i] > -0.4 ? 1 : 0) : C.wOpen;   // 위 혀는 옆 변만 (골짜기 ∩ 덩이 방지)
      for (let k = 0, ns = Math.round(R(r, 1, 3)); k < ns; k++) {
        const idx = C.span(g.per * R(r, 0.12, 0.25), wNone); if (!idx) break;
        const w = clamp(sz * R(r, 0.18, 0.3), lw * 3, U * 0.08);
        const st = C.contour(idx, { side: true, maxW: w, dark: dk(R(r, 0.22, 0.38)), load: 1.05, drain: 0.8, dry: R(r, 0.2, 0.35), pool: 0.25, bristle: 2.5 }, 0, 4);   // 윤곽 위에 두고 바깥 절반은 스텐실이 자름 (안쪽으로 들인 경로는 뾰족한 끝에서 고리가 됨)
        if (st) (fill || out).push(st);
      }
    }
  }
  // ── 태점 ──
  // 가로 납작점: 눌러 찍고 옆으로 조금 뺌 (꼬리가 길면 잎·물고기처럼 보이므로 짧게)
  const dotFlat = (C, x, y, d, a, dark) => C.st({ role: 'dot', dot: true, bx: x - Math.cos(a) * d * 0.5, by: y - Math.sin(a) * d * 0.5, th0: a, Th: J(C.r, 0.4), L: d * R(C.r, 0.85, 1.2), maxW: d * R(C.r, 0.5, 0.68), dark, pool: 0.14, load: 1.1, drain: 0.1, dry: 0.05, bristle: 2 });
  const dotRound = (C, x, y, d, dark) => C.st({ role: 'dot', dot: true, dotShape: 'round', bx: x - d * 0.5, by: y, th0: J(C.r, 0.3), Th: 0, L: d * R(C.r, 0.85, 1.15), maxW: d * R(C.r, 0.7, 0.92), dark, pool: 0.2, load: 1.05, drain: 0.1, dry: 0.05, bristle: 2 });
  // 가시: 능선 위에 앉은 짧은 쐐기 점 (길이 ≤ 폭의 1.5배, 밖으로 뻗지 않고 선에 걸침)
  const dotSpike = (C, x, y, d, a, dark) => { const L = d * R(C.r, 0.95, 1.4); return C.st({ role: 'dot', dot: true, bx: x - Math.cos(a) * L * 0.45, by: y - Math.sin(a) * L * 0.45, th0: a, Th: J(C.r, 0.2), L, maxW: L * R(C.r, 0.75, 0.95), dark, pool: 0.15, load: 1.1, drain: 0.15, dry: 0.05, bristle: 2 }); };
  // 떡점: 둥근 점 2~3개를 겹쳐 가장자리가 고르지 않은 무른 덩이 (끝이 뾰족한 렌즈 모양이 되지 않게)
  const dotBlot = (C, x, y, d, a, dark) => { const r = C.r, res = [], k = r() < 0.5 ? 2 : 3;
    for (let j = 0; j < k; j++) { const dd = d * (j ? R(r, 0.5, 0.8) : 1), ox = j ? J(r, d * 0.45) : 0, oy = j ? J(r, d * 0.22) : 0;
      res.push(C.st({ role: 'dot', dot: true, dotShape: 'round', bx: x + ox - dd * 0.6, by: y + oy, th0: a + J(r, 0.3), Th: J(r, 0.2), L: dd * R(r, 1.0, 1.35), maxW: dd * R(r, 0.72, 0.92), dark: dark * (j ? R(r, 0.85, 1) : 1), pool: 0.3, load: 1.2, drain: 0.1, dry: 0.05, bristle: 3 })); }
    return res; };
  const gauss = r => (r() + r() + r() - 1.5) * 1.15;
  function ridgeOf(C) {                            // 안쪽 능선: 열린 변에서 조금 들어온 세로 줄 (낮은 돌은 가로 줄)
    if (C._ridge) return C._ridge;
    const { rk, r, vb } = C, pts = [];
    if (rk.shape === 'diag') { const idx = C.span(C.g.per * 0.5, i => Math.max(0, C.g.nx[i] * C.dir) + Math.max(0, C.g.ny[i])); if (idx) for (const i of idx) pts.push([C.p[i][0] - C.g.nx[i] * C.d0, C.p[i][1] - C.g.ny[i] * C.d0]); }
    else if (vb.w > vb.h * 1.2) {
      const f = R(r, 0.55, 0.8);
      for (let k = 0; k <= 10; k++) { const x = vb.x0 + vb.w * (0.1 + 0.8 * k / 10), t = rockTopAt(rk, x), b = rockBottomAt(rk, x); if (t == null || b == null) continue; const y = b + (t - b) * f; if (C.inside(x, y)) pts.push([x, y]); }
    } else {
      const f = R(r, 0.2, 0.45), ph = r() * 6;
      for (let k = 0; k <= 10; k++) {
        const y = vb.y1 - vb.h * (0.08 + 0.84 * k / 10), xo = rockSideAt(rk, y, C.dir), xb = rockSideAt(rk, y, -C.dir);
        if (xo == null || xb == null) continue;
        const xbC = clamp(xb, 0, C.W), x = xo - C.dir * Math.abs(xo - xbC) * (f + 0.08 * Math.sin(k * 1.3 + ph));
        if (C.inside(x, y)) pts.push([x, y]);
      }
    }
    return (C._ridge = pts);
  }
  function baseSites(C) {                          // 포기 밑동이 놓일 자리 (정상·턱)
    const A = C.rk.anchors || {}, s = [];
    if (A.top) s.push(A.top);
    for (const l of A.ledges || []) s.push(l);
    return s;
  }
  function mossStrokes(C, out) {
    const { B, r, g, dk, rk, sz } = C, d0 = C.d0, N = B.mossN || 0;
    const mode = B.moss, bases = baseSites(C);
    const nearBase = (rad) => { if (!bases.length) return null; const A = bases[Math.floor(r() * bases.length)]; return C.span(rad, i => Math.hypot(C.p[i][0] - A.x, C.p[i][1] - A.y) < rad ? 1 : 0); };
    const sitePts = (t, k, spacing) => {           // 자리 종류별로 점 k개의 위치 (x, y, nx, ny)
      if (t === 'ridge') { const R0 = ridgeOf(C); if (R0.length >= 2) { const cum = [0]; for (let m = 1; m < R0.length; m++) cum.push(cum[m - 1] + dist(R0[m - 1], R0[m]));
        const tot = cum[cum.length - 1], out2 = []; let s0 = r() * Math.max(0, tot - spacing * k);
        for (let m = 0, j = 0; m < k && s0 <= tot; m++, s0 += spacing * R(r, 0.9, 1.3)) { while (j < R0.length - 2 && cum[j + 1] < s0) j++; const f = (s0 - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
          out2.push({ x: R0[j][0] + (R0[j + 1][0] - R0[j][0]) * f + J(r, spacing * 0.2), y: R0[j][1] + (R0[j + 1][1] - R0[j][1]) * f + J(r, spacing * 0.2), nx: 0, ny: 1 }); }
        if (out2.length) return out2; } t = 'edge'; }
      if (t === 'base') { const idx = nearBase(d0 * 9); if (idx) return C.walk(idx, spacing, 0.25).slice(0, k); t = 'edge'; }
      if (t === 'interior') { const P = C.inPt(0.1, 0.9), out2 = []; for (let m = 0; m < k; m++) out2.push({ x: P[0] + (m - k / 2) * spacing, y: P[1] + J(r, spacing * 0.3), nx: 0, ny: 1 }); return out2; }
      const idx = C.span(spacing * k * 1.2, C.wEdge); return idx ? C.walk(idx, spacing, 0.25).slice(0, k) : [];
    };
    if (mode === 'saw') {                          // 톱니: 가로 납작점을 윤곽 위에 줄지어 (세로 변에서는 점 기둥)
      let placed = 0;
      for (let guard = 0; placed < N && guard < 40; guard++) {
        const k = Math.min(N - placed, Math.round(R(r, 2, 5))), d = d0 * R(r, 0.85, 1.2);
        for (const q of sitePts(pk(r, B.mossAt), k, d * R(r, 1.1, 1.6))) {
          const dd = d * R(r, 0.75, 1.3), off = dd * R(r, -0.15, 0.3), x = q.x + q.nx * off, y = q.y + q.ny * off;
          out.push(r() < 0.22 ? dotRound(C, x, y, dd * 0.75, dk(R(r, 0.75, 0.95))) : dotFlat(C, x, y, dd, (r() < 0.5 ? 0 : Math.PI) + J(r, 0.35), dk(R(r, 0.78, 0.95))));
          placed++;
        }
      }
    } else if (mode === 'bead') {                  // 염주: 둥근 점을 촘촘히 이어 테로
      let left = N, d = d0 * R(r, 0.65, 0.95);
      for (let guard = 0; left > 0 && guard < 8; guard++) {
        const len = Math.min(left, Math.round(R(r, 8, 22))) * d * 1.15;
        const idx = C.span(len, i => C.wEdge(i) + (B.outline === 'chain' ? 0.6 * Math.max(0, g.nx[i] * C.dir) : 0)); if (!idx) break;
        for (const q of C.walk(idx, d * R(r, 0.95, 1.3), 0.15)) {
          if (left-- <= 0) break;
          const dd = d * R(r, 0.75, 1.25);
          out.push(dotRound(C, q.x - q.nx * dd * 0.15, q.y - q.ny * dd * 0.15, dd, dk(R(r, 0.72, 0.95))));
          if (r() < 0.12) { out.push(dotRound(C, q.x - q.nx * dd * 1.05, q.y - q.ny * dd * 1.05, dd * 0.8, dk(R(r, 0.6, 0.85)))); left--; }
        }
      }
    } else if (mode === 'spike') {                 // 가시: 짧은 쐐기 점을 윗변 능선 위에 빗살처럼 (선에 걸쳐 앉음)
      let left = N; const d = d0 * R(r, 0.6, 0.85);
      for (let guard = 0; left > 0 && guard < 10; guard++) {
        const k = Math.min(left, Math.round(R(r, 4, 10)));
        const t = pk(r, B.mossAt);
        const idx = t === 'base' ? nearBase(d0 * 9) : C.span(k * d * 2.4, C.wTop); if (!idx) continue;
        for (const q of C.walk(idx, d * R(r, 1.5, 2.6), 0.3)) {
          if (left <= 0) break;
          if (q.ny < -0.1) continue;
          const a = Math.atan2(q.ny * 0.4 + 0.6, q.nx * 0.4) + J(r, 0.15);
          out.push(dotSpike(C, q.x, q.y, d * R(r, 0.8, 1.15), a, dk(R(r, 0.75, 0.92))));
          left--;
        }
      }
    } else if (mode === 'cluster') {               // 무리: 둥근 점 5~12개 덩이를 3~6군
      const G = B.mossG || 4, per = N / G, d = d0 * R(r, 0.5, 0.75);
      for (let gi = 0; gi < G; gi++) {
        const t = pk(r, B.mossAt), q = sitePts(t, 1, d)[0]; if (!q) continue;
        const c = t === 'edge' || t === 'base' ? [q.x - q.nx * d * R(r, 0.3, 1.5), q.y - q.ny * d * R(r, 0.3, 1.5)] : [q.x, q.y];
        const k = Math.max(3, Math.round(per * R(r, 0.7, 1.3))), sg = d * R(r, 1.2, 2.2);
        for (let j = 0; j < k; j++) {
          const x = c[0] + gauss(r) * sg * 1.3, y = c[1] + gauss(r) * sg * 0.8;
          if (!C.inside(x, y) && !C.inside(x - (q.nx || 0) * sg, y - (q.ny || 0) * sg)) continue;
          out.push(dotRound(C, x, y, d * R(r, 0.6, 1.2), dk(R(r, 0.5, 0.95))));
        }
      }
    } else if (mode === 'blot') {                  // 떡점: 크고 무른 둥근 덩이 3~4개
      const d = clamp(sz * R(r, 0.06, 0.09), C.U * 0.008, C.U * 0.03);
      for (let k = 0; k < N; k++) {
        const q = sitePts(pk(r, B.mossAt), 1, d)[0]; if (!q) continue;
        out.push(...dotBlot(C, q.x - q.nx * d * 0.1, q.y - q.ny * d * 0.1, d * R(r, 0.8, 1.2), J(r, 0.25), dk(R(r, 0.82, 0.95))));
        if (r() < 0.4) out.push(dotRound(C, q.x + J(r, d * 1.5), q.y + J(r, d * 0.6), d * R(r, 0.3, 0.45), dk(R(r, 0.8, 0.95))));
      }
    }
    // 턱마다 태점 덩이 (포기 밑동 주변)
    for (const A of (rk.anchors && rk.anchors.ledges) || []) {
      if (mode === 'none' && r() > 0.4) continue;
      const idx = C.span(d0 * 6, i => Math.hypot(C.p[i][0] - A.x, C.p[i][1] - A.y) < d0 * 7 ? 1 : 0); if (!idx) continue;
      for (const q of C.walk(idx, d0 * R(r, 1, 1.5), 0.3).slice(0, Math.round(R(r, 3, 5)))) {
        const dd = d0 * R(r, 0.6, 1.0);
        out.push(mode === 'spike' ? dotSpike(C, q.x, q.y, dd * 0.8, Math.PI / 2 + J(r, 0.3), dk(0.85)) : mode === 'bead' || mode === 'cluster' || mode === 'none' ? dotRound(C, q.x, q.y, dd * 0.8, dk(R(r, 0.7, 0.92))) : dotFlat(C, q.x, q.y, dd, J(r, 0.3), dk(R(r, 0.78, 0.95))));
      }
    }
  }
  // ── 구멍 (透·漏) ──
  function holeStrokes(C, out) {
    const { B, r, sz, U, lw, dk, p } = C;
    for (let h = 0; h < (B.holes || 0); h++) {
      const rr = clamp(sz * R(r, 0.05, 0.09), U * 0.006, U * 0.035);
      for (let t = 0; t < 25; t++) {
        const [x, y] = C.inPt(0.2, 0.8, 0.15, 0.85);
        let ok = true; for (let k = 0; k < 8 && ok; k++) { const a = k / 8 * TAU; ok = pointInPoly(p, x + Math.cos(a) * rr * 1.8, y + Math.sin(a) * rr * 1.8); }
        if (!ok) continue;
        for (const q of dotBlot(C, x, y, rr * R(r, 1.3, 1.8), J(r, 0.5), dk(R(r, 0.32, 0.48)))) { q.pool = 0.45; q.role = undefined; out.push(q); }   // 구멍: 고르지 않은 옅은 웅덩이
        break;
      }
    }
  }
  // 앞 돌에 가려지는 획은 지움 (선은 가려진 곳에서 끊음)
  function occlude(rk, list) {
    const occ = rk.occl; if (!occ || !occ.length) return list;
    const inside = (x, y) => occ.some(q => pointInPoly(q, x, y));
    const res = [];
    for (const st of list) {
      if (st.path) {
        let cur = [];
        const flush = () => {
          if (cur.length >= 3) { const cum = [0]; for (let i = 1; i < cur.length; i++) cum.push(cum[i - 1] + dist(cur[i - 1], cur[i]));
            res.push(Object.assign({}, st, { path: cur, pathCum: cum, L: cum[cum.length - 1], bx: cur[0][0], by: cur[0][1] })); }
          cur = [];
        };
        for (const q of st.path) { if (inside(q[0], q[1])) flush(); else cur.push(q); }
        flush();
      } else {
        const a = st.th0, mx = st.bx + Math.cos(a) * st.L * 0.5, my = st.by + Math.sin(a) * st.L * 0.5;
        if (!inside(mx, my) && !inside(st.bx, st.by)) res.push(st);
      }
    }
    return res;
  }
  function paint(rk, r, U, W, H) {
    if (!rk || !rk.pts) return [];
    if (rk.form) return paintForm(rk, U, W, H);
    if (!rk.brush) {
      if (rk.tex === 'bank') {
        if (rk.soil) return soilStrokes(rk, U || H, W, H);                     // R: 영역 모드의 흙 비탈 (땅 어휘)
        rk.fill = rockFill(rk, r); return rockStrokes(rk, r, U, W, H);          // 비탈은 예전 방식 (default)
      }
      rk.kind = rk.kind || (rk.hang ? 'ledge' : 'standing'); rk.dir = rk.dir || 1; rk.tone = rk.tone || 'normal';
      rk.vb = visBox(rk.bb, W, H, rk.pts);
      rk.brush = sampleBrush(r, rk, { tex: rk.tex });
    }
    U = U || H;
    const C = makeCtx(rk, r, U, W, H), fill = [], out = [];
    faceStrokes(C, fill);
    textureStrokes(C, fill, out);
    outlineStrokes(C, out, fill);
    mossStrokes(C, out);
    holeStrokes(C, out);
    rk.fill = fill;
    if (window.Brush && Brush.cur && Brush.cur.rock) Brush.rock(rk, fill, out);   // 붓 층: 잎과 같은 붓 상태·먹 소진 (형태는 그대로)
    return occlude(rk, out);
  }
  // 바림 셰이더 값
  const FACE_MODE = { pale: 0, dark: 1, graded: 2, mottled: 3, wet: 4, empty: 5 };
  function washParams(rk) {
    if (rk.form) return formWash(rk);
    if (rk.soil) {                                 // R 흙 비탈: 윗변 바로 밑만 옅게, 아래로 빨리 사라짐 (바위 같은 면이 아님)
      const bb = rk.bb, cx = (bb.x0 + bb.x1) / 2;
      // R2: 다각형 두께 전체에 (땅선이 짙고 땅선에 수직으로 밑까지 사라짐. 사선 비탈에서도 한쪽 끝만 비지 않게)
      const tp = rk.topPath || [], t0 = tp[0], t1 = tp[tp.length - 1];
      if (t0 && t1) { const m = (t1[1] - t0[1]) / Math.max(1, t1[0] - t0[0]), l = Math.hypot(m, 1), yt = rockTopAt(rk, cx), yb = rockBottomAt(rk, cx);
        if (yt != null && yb != null) { const th = Math.max(4, yt - yb) * 1.1; return { mode: 2, amt: 0.6, g0: [cx + m / l * th, yt - th / l], g1: [cx, yt], gk: 0, dir: 0.1 * Math.sin(rk.seed), rsv: 0.6 }; } }
      return { mode: 2, amt: 0.6, g0: [cx, bb.y0], g1: [cx, bb.y1], gk: 0, dir: 0.1 * Math.sin(rk.seed), rsv: 0.6 };
    }
    const bb = rk.vb || rk.bb, B = rk.brush;
    const cx = (bb.x0 + bb.x1) / 2;
    let mode, amt, g0 = [cx, bb.y0], g1 = [cx, bb.y1], gk = 0.5;
    if (B) {
      mode = FACE_MODE[B.face] ?? 0;
      amt = ({ pale: 1, dark: 1.1, graded: 1.1, mottled: 1, wet: 1, empty: 0.45 }[B.face] ?? 1) * (rk.tone === 'pale' ? 0.7 : rk.tone === 'dark' ? 1.15 : 1);
      if (B.gradX) {
        const d = rk.dir || 1;
        if (rk.shape === 'diag') {                 // 대각 능선: 능선(열린 위쪽)에서 덩이 안쪽으로 옅어짐
          const w = bb.x1 - bb.x0, h = bb.y1 - bb.y0, l = Math.hypot(w, h) || 1, nx = d * h / l, ny = w / l, e = Math.min(w, h) * 0.45;
          g0 = [rk.cx - nx * e, rk.cy - ny * e]; g1 = [rk.cx + nx * e, rk.cy + ny * e];
        } else { g0 = [d > 0 ? bb.x0 : bb.x1, rk.cy]; g1 = [d > 0 ? bb.x1 : bb.x0, rk.cy]; }
        gk = 0.7;
      }
    } else {
      const tx = rk.tex;
      mode = tx === 'T2' ? 1 : (tx === 'T3' || tx === 'bank') ? 2 : 0;
      amt = { T1: 1, T2: 1.1, T3: 1.1, T4: 0.5, T5: 0.9, T6: 0.4, T7: 0.8, bank: 1 }[tx] ?? 1;
      gk = 0;
    }
    const dir = rk.axis != null ? rk.axis : (bb.x1 - bb.x0 > (bb.y1 - bb.y0) * 1.3 ? 0.15 * Math.sin(rk.seed) : Math.PI / 2 + 0.25 * Math.sin(rk.seed * 3));
    return { mode, amt, g0, g1, gk, dir, rsv: 0.3 + 0.5 * ((rk.seed * 7.13) % 1) };
  }

  // ═══════════════════════ spec.form: 덩이로 짓는 바위 (바위·석란 2차 I1, CONTRACT 6.1·6.2) ═══════════════════════
  // 순서(K6): 외피 → 덩이 나누기(외피를 자르고 머리를 낮추거나 어긋나게) → 윤곽(덩이 합집합) → 골에서 내려가는 접힘선 → 구멍(이음선 교차·허리)
  //          → 면 → 태점 자리(윗면·무릎·이음매) → 곁돌(같은 어휘, 열린 쪽 발치) → anchors(sites)
  // 난수는 spec.rng 에서만 (없으면 r). 그리기(paint)는 바위에 담긴 시드로 따로 만든 난수를 씀.
  const FORM_NAMES = { bridge: '테두리 짧은 다리', band: '바닥까지 긴 띠', columns: '기둥 다발', headstem: '머리 무거운 형', hang: '매달린 형', lowmass: '앉은 낮은 덩이' };
  const FORM_KINDS = { bridge: ['edge'], band: ['edge'], columns: ['standing', 'edge'], headstem: ['standing'], hang: ['top', 'ledge'], lowmass: ['low', 'standing'] };
  const FOOTS = ['seated', 'cut', 'hang', 'edgeFloat', 'island'], TAILS = ['point', 'fade', 'dotTrail', 'lineTail', 'buried'], INKS = ['light', 'normal', 'heavy'];
  function mulb(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpP = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  function cat(...ls) {                            // 꺾은선 잇기 (맞닿는 같은 점은 한 번만)
    const out = [];
    for (const l of ls) for (const q of l || []) { const p = out[out.length - 1]; if (!p || Math.abs(p[0] - q[0]) > 1e-6 || Math.abs(p[1] - q[1]) > 1e-6) out.push([q[0], q[1]]); }
    return out;
  }
  // 열린 꺾은선을 거칠게: 주어진 꼭짓점은 그대로 두고 중점만 변위 (자른 선을 양쪽 덩이가 똑같이 나눠 쓰게). q[2] = 그 점에서 시작하는 변의 거칠기 배율
  function rpl(pts, rr, k, minLen, W, H, lev = 5) {
    const offs = q => q[0] < -1 || q[0] > W + 1 || q[1] < -1 || q[1] > H + 1;
    const out = [[pts[0][0], pts[0][1]]], idx = [0];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], kk = k * (a[2] != null ? a[2] : 1);
      let line = [[a[0], a[1]], [b[0], b[1]]];
      if (kk > 0 && !(offs(a) && offs(b))) for (let l = 0; l < lev; l++) {
        const nl = [line[0]]; let any = false;
        for (let j = 0; j + 1 < line.length; j++) {
          const p = line[j], q = line[j + 1], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
          if (len > minLen) { const off = (rr() * 2 - 1) * kk * len; nl.push([(p[0] + q[0]) / 2 - dy / len * off, (p[1] + q[1]) / 2 + dx / len * off]); any = true; }
          nl.push(q);
        }
        line = nl; if (!any) break;
      }
      for (let j = 1; j < line.length; j++) out.push(line[j]);
      idx.push(out.length - 1);
    }
    return { pts: out, idx };
  }
  // 덩이 다각형들의 합집합 외곽 (격자에 칠한 뒤 바깥 경계를 따라감). 덩이끼리 자른 선을 나눠 쓰므로 틈이 없음
  // cuts (B2): 칠한 뒤 이 다각형들 안의 칸을 지움 (괴석의 어깨·턱·홈·깊은 오목). 없으면 예전과 같음
  function unionOutline(polys, cs, cuts) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of polys) for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    x0 -= 2 * cs; y0 -= 2 * cs; x1 += 2 * cs; y1 += 2 * cs;
    const nx = Math.ceil((x1 - x0) / cs), ny = Math.ceil((y1 - y0) / cs), g = new Uint8Array(nx * ny), xs = [];
    const all = polys.map(p => [p, 1]).concat((cuts || []).map(p => [p, 0]));
    for (const [p, val] of all) {
      const m = p.length; if (m < 3) continue;
      let py0 = 1e9, py1 = -1e9; for (const q of p) { py0 = Math.min(py0, q[1]); py1 = Math.max(py1, q[1]); }
      const j0 = Math.max(0, Math.floor((py0 - y0) / cs) - 1), j1 = Math.min(ny - 1, Math.ceil((py1 - y0) / cs) + 1);
      for (let j = j0; j <= j1; j++) {
        const yc = y0 + (j + 0.5) * cs; xs.length = 0;
        for (let i = 0, k = m - 1; i < m; k = i++) { const a = p[k], b = p[i]; if ((a[1] > yc) !== (b[1] > yc)) xs.push(a[0] + (yc - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
        if (xs.length < 2) continue;
        xs.sort((a, b) => a - b);
        for (let t = 0; t + 1 < xs.length; t += 2) {
          const i0 = Math.max(0, Math.ceil((xs[t] - x0) / cs - 0.5)), i1 = Math.min(nx - 1, Math.ceil((xs[t + 1] - x0) / cs - 0.5) - 1);
          for (let i = i0; i <= i1; i++) g[j * nx + i] = val;
        }
      }
    }
    const VX = nx + 1, mask = new Uint8Array(VX * (ny + 1));
    const at = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && g[j * nx + i];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!g[j * nx + i]) continue;
      if (!at(i, j - 1)) mask[j * VX + i] |= 1;              // 아래 변 → +x
      if (!at(i + 1, j)) mask[j * VX + i + 1] |= 2;          // 오른 변 → +y
      if (!at(i, j + 1)) mask[(j + 1) * VX + i + 1] |= 4;    // 위 변 → −x
      if (!at(i - 1, j)) mask[(j + 1) * VX + i] |= 8;        // 왼 변 → −y
    }
    const STEP = [1, VX, -1, -VX];
    let best = null, bestA = 0;
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s]) continue;
      let v = s, d = [0, 1, 2, 3].find(k => mask[s] & (1 << k)), pd = -1;
      const loop = [];
      for (let guard = 0; guard < 4 * mask.length; guard++) {
        if (d !== pd) loop.push(v);
        mask[v] &= ~(1 << d); v += STEP[d]; pd = d;
        if (v === s) break;
        const m = mask[v]; if (!m) break;
        const L = (d + 1) & 3, Rt = (d + 3) & 3;
        d = m & (1 << L) ? L : m & (1 << d) ? d : m & (1 << Rt) ? Rt : (d + 2) & 3;
      }
      if (loop.length < 4) continue;
      let A = 0; const P = loop.map(q => [x0 + (q % VX) * cs, y0 + Math.floor(q / VX) * cs]);
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; A += a[0] * b[1] - b[0] * a[1]; }
      if (A > bestA) { bestA = A; best = P; }
    }
    return best ? dpClosed(best, cs * 0.9) : [];
  }
  function dpOpen(P, tol) {
    const n = P.length, keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    const st = [[0, n - 1]];
    while (st.length) {
      const [a, b] = st.pop(); if (b <= a + 1) continue;
      const ax = P[a][0], ay = P[a][1], dx = P[b][0] - ax, dy = P[b][1] - ay, l = Math.hypot(dx, dy) || 1;
      let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - ax) * dy - (P[i][1] - ay) * dx) / l; if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return P.filter((_, i) => keep[i]);
  }
  function dpClosed(P, tol) {
    let far = 0, fd = -1;
    for (let i = 1; i < P.length; i++) { const d = (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
    const a = dpOpen(P.slice(0, far + 1), tol), b = dpOpen(P.slice(far).concat([P[0]]), tol);
    return a.slice(0, -1).concat(b.slice(0, -1));
  }

  // ── 틀: 상자·붙은 쪽·열린 쪽 → 자기 좌표(u 0 뒤·붙은 쪽 → 1 열린 쪽, v 0 밑 → 1 위) ──
  function formFrame(spec, kind, W, H, box) {
    const cxB = (box.x0 + box.x1) / 2, attached = kind === 'edge' || kind === 'ledge';
    const edge = kind === 'top' ? 'top' : attached ? (spec.edge === 'right' || spec.edge === 'left' ? spec.edge : cxB > W / 2 ? 'right' : 'left') : null;
    const gdir = edge === 'left' ? 1 : edge === 'right' ? -1 : 0;
    const topAttach = kind === 'top' && (spec.edge === 'left' || spec.edge === 'right') ? spec.edge : null;
    const dir = attached ? gdir : spec.open === 1 || spec.open === -1 ? spec.open : (topAttach ? (topAttach === 'left' ? 1 : -1) : (cxB < W / 2 ? 1 : -1));
    const pad = Math.max(6, 0.03 * Math.max(W, H)), bw = Math.max(6, box.x1 - box.x0), bh = Math.max(6, box.y1 - box.y0);
    const F = { kind, edge, gdir, dir, topAttach, attached, box, bw, bh, pad, W, H, tanL: 0 };
    if (attached) {
      const edgeX = gdir > 0 ? 0 : W, openX = gdir > 0 ? box.x1 : box.x0, wv = Math.max(4, Math.abs(openX - edgeX));
      Object.assign(F, { edgeX, openX, wv, Xoff: edgeX - gdir * pad });
      F.X = u => openX - gdir * (1 - u) * wv;
    } else F.X = (u, v) => (dir > 0 ? box.x0 + u * bw : box.x1 - u * bw) + (v || 0) * bh * F.tanL;
    F.Y = v => box.y0 + v * bh;
    F.size = Math.sqrt(Math.min(W, attached ? F.wv : bw) * Math.min(H, bh));
    F.minL = Math.max(3, 0.017 * F.size);
    F.op = x => dir * x;                           // 열린 정도 (클수록 열린 쪽)
    return F;
  }
  // 옆변: 꼭짓점 몇 개에 작은 톱니와 가끔 무릎
  function jagLine(F, a, b, rr, o = {}) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    const n = Math.round(R(rr, 1, 3.4)), pts = [a], amp = len * R(rr, 0.012, 0.035) * (o.amp ?? 1);
    const knee = rr() < (o.knee ?? 0.3) ? 1 + Math.floor(rr() * n) : -1;
    for (let i = 1; i <= n; i++) {
      let t = (i - 0.5 + rr()) / (n + 1), off = J(rr, amp);
      if (i === knee) { const sg = rr() < 0.5 ? 1 : -1; off += (o.kneeSign || sg) * len * R(rr, 0.04, 0.08) * (o.kneeK || 1); if (o.kneeT) t = lerp(o.kneeT[0], o.kneeT[1], t); }   // R5: 무릎 방향·크기·자리를 줄 수 있음 (뽑기 수 그대로)
      pts.push([a[0] + (b[0] - a[0]) * t + nx * off, a[1] + (b[1] - a[1]) * t + ny * off]);
    }
    pts.push(b);
    return pts;
  }
  const flatLine = (a, b, rr) => { const len = Math.abs(b[0] - a[0]) + 1; return [[a[0], a[1], 0.25], [lerp(a[0], b[0], R(rr, 0.35, 0.65)), lerp(a[1], b[1], 0.5) + J(rr, len * 0.02), 0.25], b]; };
  const underLine = (a, b, rr) => { const len = Math.abs(b[0] - a[0]) + 1; return [[a[0], a[1], 0.5], [lerp(a[0], b[0], 0.35), lerp(a[1], b[1], 0.35) + len * R(rr, 0.02, 0.07), 0.5], [lerp(a[0], b[0], 0.7), lerp(a[1], b[1], 0.7) + len * R(rr, 0.01, 0.05), 0.5], b]; };
  // 가로 이음선: 2~4번 꺾인 지그재그 (붙은 바위는 화면 밖에서 시작)
  function zigLine(F, a, b, rr) {
    const pts = [[a[0], a[1], 0]];
    let s = a;
    if (F.attached && (a[0] < 0 || a[0] > F.W)) { s = [F.edgeX + F.gdir * 0.5, a[1]]; pts.push([s[0], s[1], 0.5]); }
    const m = Math.round(R(rr, 2, 4)), amp = Math.max(2, Math.abs(b[0] - s[0]) * R(rr, 0.03, 0.08));
    for (let i = 1; i < m; i++) pts.push([lerp(s[0], b[0], (i + J(rr, 0.25)) / m), lerp(s[1], b[1], i / m) + J(rr, amp), 0.5]);
    pts.push(b);
    return pts;
  }
  // 갓 모양: [u, 높이 배율, (거칠기)] — u 는 단의 뒤(0)→열린 쪽(1). 갈고리는 열린 쪽 밖으로 말려 내려옴
  function capProfile(head, rr) {
    switch (head) {
      case 'horn': { const up = R(rr, 0.55, 0.85); return { a: R(rr, 0.25, 0.5), p: [[0, 0], [up - 0.22, 0.45], [up, 1, 0.4], [Math.min(0.97, up + 0.12), 0.45], [1, -0.12]] }; }
      case 'fork': { const u1 = R(rr, 0.22, 0.38), u2 = R(rr, 0.62, 0.8); return { a: R(rr, 0.22, 0.4), p: [[0, 0], [u1, R(rr, 0.7, 1)], [(u1 + u2) / 2, R(rr, 0.15, 0.35)], [u2, R(rr, 0.75, 1)], [1, -0.1]] }; }
      case 'notch': { const un = R(rr, 0.4, 0.65); return { a: R(rr, 0.12, 0.2), p: [[0, 0.15, 0.3], [un - 0.08, 0.2], [un, -0.7], [un + 0.06, 0.15, 0.3], [1, 0.05]] }; }
      case 'plate': { const t = J(rr, 1); return { a: R(rr, 0.03, 0.07), p: [[0, t, 0.15], [0.5, t * 0.5 + 0.3, 0.15], [1, -t]] }; }
      case 'round': case 'mushroom': return { a: R(rr, 0.18, 0.35), p: [[0, 0], [0.12, 0.55], [0.35, 0.92], [0.6, 1], [0.85, 0.7], [1, 0.1]] };
      case 'hook': return { a: R(rr, 0.3, 0.45), p: [[0, 0], [0.3, 0.65], [0.65, 1], [0.95, 0.85], [1.1, 0.35], [1.15, -0.3], [1.07, -0.5], [1, -0.32]] };
      case 'twin': return { a: R(rr, 0.22, 0.38), p: [[0, 0], [0.2, R(rr, 0.8, 1)], [0.45, R(rr, 0.35, 0.5)], [0.72, R(rr, 0.7, 0.95)], [1, 0.05]] };
      case 'eave': return { a: R(rr, 0.05, 0.1), p: [[0, 0.2, 0.3], [0.4, 0.6, 0.3], [0.85, 0.5, 0.3], [1, 0]] };
      default: { const tt = Math.tan(J(rr, 0.17)); return { a: 1, p: [[0, -0.5 * tt, 0.3], [R(rr, 0.25, 0.4), -0.2 * tt + 0.03, 0.3], [R(rr, 0.6, 0.75), 0.2 * tt + 0.03, 0.3], [1, 0.5 * tt]] }; }   // flat: 약 ±10° 기운 평평한 윗변
    }
  }
  function capLine(F, t, head, rr) {
    const { p, a } = capProfile(head, rr), y1 = F.Y(t.v1);
    const xb = F.attached ? F.edgeX : F.X(t.b1, t.v1), xo = F.X(t.o1, t.v1), hw = Math.abs(xo - xb);
    const pts = p.map(([u, dv, k]) => [F.attached ? lerp(F.edgeX, xo, u) : lerp(xb, xo, u), y1 + dv * a * hw, k ?? 1]);
    if (F.attached) { pts[0][0] = F.edgeX + F.gdir * 0.5; pts.unshift([F.Xoff, pts[0][1] + hw * R(rr, 0, 0.12), 0]); }
    return pts;
  }
  // R4 (C3 요청 5, 17 밑이 곧은 가로선으로 잘려 보임): 앉은 밑 a → b. 예전에는 꼭짓점 2개에 흔들림 th·0~0.02 라 자로 그은 가로선이었음.
  //  꼭짓점 5개, 조금 흔들리고, 한두 곳은 밑이 살짝 들려(울퉁불퉁한 땅에 놓인 밑) 한 곳은 조금 묻힘. 끝점은 옆변과 맞물리게 그대로
  function seatBottom(a, b, th, rr) {
    const pts = [[a[0], a[1], 0.3]], up = Math.floor(rr() * 5), up2 = rr() < 0.45 ? Math.floor(rr() * 5) : -1, dn = Math.floor(rr() * 5);
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.6 + J(rr, 0.25)) / 6.2;
      let y = lerp(a[1], b[1], t) + J(rr, th * 0.008);
      if (i === up || i === up2) y += th * R(rr, 0.012, 0.03);
      else if (i === dn) y -= th * R(rr, 0.004, 0.012);
      pts.push([lerp(a[0], b[0], t), Math.max(1, y), 0.6]);
    }
    return pts.concat([b]);
  }
  // 맨 아래 단의 밑 (LO → LB): 잘림 / 앉음 / 뜸(뾰족 꼬리 또는 둥근 밑)
  function bottomLine(F, LO, LB, foot, tail, rr, th) {
    if (foot === 'cut') return [LO, LB];
    const bx = F.attached ? F.edgeX : LB[0], wx = bx - LO[0];
    if (F.attached && foot === 'edgeFloat') {      // R4: 들린 끝(LO) → 테두리 아래 뿌리(LB 높이)로 비스듬히 내려가는 밑변. 조금 오목하고 무릎 하나
      const ex = F.edgeX + F.gdir * 0.5, yE = LB[1], dy = LO[1] - yE, pw0 = R(rr, 0.8, 1.25), bul = R(rr, -0.12, 0.04), kn = Math.floor(rr() * 5);
      // R5 (사용자: A1 20·41·99 의 곧은 대각 밑변이 큰 삼각 몸을 만듦): 밑변을 오목하게(거듭제곱 1.5~2.1, 들린 끝에서 한동안 높게 가다 뿌리 쪽에서 떨어짐 = 처마진 벼랑)
      //  또는 40%(무릎 kn 이 0·3)는 한 번 단으로 꺾음 (비스듬한 처마 → 짧게 떨어지는 턱 → 오목하게 뿌리). 뽑기 수는 그대로
      const pw = lerp(1.5, 2.1, (pw0 - 0.8) / 0.45), step = kn % 3 === 0, ts = kn ? 0.5 : 0.36;
      const fOf = t => step ? (t < ts ? 0.26 * t / ts : t < ts + 0.08 ? lerp(0.26, 0.56, (t - ts) / 0.08) : lerp(0.56, 1, Math.pow((t - ts - 0.08) / (0.92 - ts), 1.6))) : Math.pow(t, pw);
      const pts = [LO];
      (step ? [ts * 0.5, ts - 0.01, ts + 0.09, lerp(ts, 1, 0.55), 0.85] : [0.12, 0.28, 0.45, 0.62, 0.8]).forEach((t, i) => { const tt = clamp(t + J(rr, step ? 0.01 : 0.04), 0.05, 0.95);   // 무릎 하나는 밑으로 불거진 혹(턱), 나머지는 작게 흔들림
        pts.push([lerp(LO[0], ex, tt), LO[1] - dy * fOf(tt) - dy * bul * Math.sin(Math.PI * tt) + (i === kn && !step ? -dy * R(rr, 0.05, 0.1) : i === kn ? (R(rr, 0.05, 0.1), 0) : J(rr, dy * 0.03)), 1]); });
      pts.push([ex, yE]);
      return pts.concat([LB]);
    }
    if (foot === 'seated') return seatBottom(LO, LB, th, rr);
    if (tail === 'point') {
      const tip = [LO[0] + wx * R(rr, 0.2, 0.45), LO[1] - th * R(rr, 0.18, 0.4)];
      const pts = [LO, [lerp(LO[0], tip[0], 0.55), lerp(LO[1], tip[1], 0.7)], tip, [LO[0] + wx * R(rr, 0.6, 0.8), lerp(tip[1], LB[1], 0.55)]];
      if (F.attached) pts.push([F.edgeX + F.gdir * 0.5, lerp(LO[1], LB[1], 0.9)]);
      return pts.concat([LB]);
    }
    const pts = [LO, [LO[0] + wx * 0.22, LO[1] - th * R(rr, 0.02, 0.06)], [LO[0] + wx * 0.5, LO[1] - th * R(rr, 0, 0.04)], [LO[0] + wx * 0.8, lerp(LO[1], LB[1], 0.5)]];
    if (F.attached) pts.push([F.edgeX + F.gdir * 0.5, lerp(LO[1], LB[1], 0.92)]);
    return pts.concat([LB]);
  }
  // ── 단 쌓기 (가로로 자른 덩이): T = [{v0, v1, b0, b1, o0, o1, dO}] 아래→위. 위 단을 들이면 아래 단의 드러난 윗면이 턱, 내밀면 그 밑이 처마 밑 ──
  function tierStack(F, T, head, foot, tail, rr) {
    const { W, H } = F, n = T.length, k = F.k, mL = F.minL;
    const P = (u, v) => [F.X(u, v), F.Y(v)];
    const BP = (u, v) => F.attached ? [F.Xoff, F.Y(v)] : P(u, v);
    const C = T.map(t => ({ LB: BP(t.b0, t.v0), LO: P(t.o0, t.v0), TB: BP(t.b1, t.v1), TO: P(t.o1, t.v1) }));
    for (let j = 0; j < n - 1; j++) if (T[j].dO) C[j].TO[1] -= T[j].dO;        // 턱이 열린 쪽으로 조금 기울어 내려감
    const top = n - 1, cap = capLine(F, T[top], head, rr);
    C[top].TB = cap[0].slice(0, 2); C[top].TO = cap[cap.length - 1].slice(0, 2);
    const floatBot = foot !== 'cut' && foot !== 'seated';
    const th0 = C[0].TO[1] - C[0].LO[1];
    if (F.attached && foot === 'edgeFloat') {
      // R4 (C3 요청 3, 사용자 "20 바위가 하늘 중간에 떠 있다"): 테두리에서 내민 다리(A1)의 밑이 상자 밑 높이로 수평이라 공중에 걸린 사각 판이었음.
      //  K5_comp_02(김응원)·03 넷째 폭: 열린 쪽 끝은 들리고(상자 높이의 0.2~0.35, 단 두께의 0.55 까지), 밑변은 테두리 쪽으로 비스듬히 내려가
      //  테두리 접점은 상자 밑보다 0.04~0.13H 더 아래 → 바위 몸이 화면 밖에서 이어지는 뿌리
      const lift = Math.min(th0 * 0.4, F.bh * R(rr, 0.2, 0.35));   // R5: 단 두께의 0.55 → 0.4 (열린 쪽 옆면이 짧아져 그릇·배 모양이 되지 않게)
      C[0].LO = [C[0].LO[0], C[0].LO[1] + lift];
      C[0].LB = [F.Xoff, F.Y(0) - H * R(rr, 0.04, 0.13)];
      // R5 (사용자: A1 20·41·99 가 거꾸로 선 사다리꼴·방패): 들림 + 테두리 쪽 깊이(밑변 대각의 낙차)를 폭에 비례해 0.6·폭 까지로 (둘을 같은 비로 줄임)
      const drop = C[0].LO[1] - C[0].LB[1], dMax = F.wv * 0.6;
      if (drop > dMax) { const sc = dMax / drop, y0 = F.Y(0); C[0].LO[1] = y0 + lift * sc; C[0].LB[1] = y0 - (y0 - C[0].LB[1]) * sc; }
      //  한 단짜리는 열린 쪽 밑 끝을 테두리 쪽으로 폭의 0.1~0.16 들여, 옆변이 아래로 갈수록 안으로 들어가는(위가 내민) 벼랑으로
      if (n === 1) C[0].LO[0] = lerp(C[0].LO[0], F.edgeX, 0.1 + 0.06 * clamp((lift / F.bh - 0.13) / 0.22, 0, 1));
    } else if (F.attached && floatBot) C[0].LB = [F.Xoff, C[0].LO[1] + Math.min(th0 * 0.75, Math.max(th0 * 0.2, F.bh * R(rr, 0.12, 0.3)))];
    // R5: 한 단짜리 A1 다리의 열린 옆변이 곧게 내리그은 선이라 방패처럼 보였음 → 무릎(꺾임)을 대개 하나 둠
    //  무릎은 옆변 아래쪽에서 테두리 쪽(안)으로 들어가 위가 내민 벼랑이 됨 (185 처럼). 선은 TO → LO (아래로) 라 법선 x 성분이 +, 안쪽은 -gdir
    const jo = F.attached && foot === 'edgeFloat' && n === 1 ? { knee: 0.85, amp: 1.2, kneeSign: -F.gdir, kneeK: 1.8, kneeT: [0.45, 0.8] } : {};
    const sideO = C.map(c => rpl(jagLine(F, c.TO, c.LO, rr, jo), rr, k, mL, W, H).pts);
    const sideB = C.map(c => F.attached ? [c.LB, c.TB] : rpl(jagLine(F, c.LB, c.TB, rr), rr, k, mL, W, H).pts);
    const tops = new Array(n), bots = new Array(n), seams = [], ledges = [], unders = [];
    tops[top] = rpl(cap, rr, k * 0.8, mL, W, H).pts;
    for (let j = 1; j < n; j++) {
      const lo = C[j - 1], up = C[j];
      const ledgeO = F.op(lo.TO[0]) > F.op(up.LO[0]) + 1, overO = F.op(up.LO[0]) > F.op(lo.TO[0]) + 1;
      const ledgeB = !F.attached && F.op(lo.TB[0]) < F.op(up.LB[0]) - 1, overB = !F.attached && F.op(up.LB[0]) < F.op(lo.TB[0]) - 1;
      const So = ledgeO ? up.LO : lo.TO, Sb = F.attached ? up.LB : ledgeB ? up.LB : lo.TB;
      if (!ledgeO && !overO) up.LO = lo.TO;
      if (F.attached || (!ledgeB && !overB)) up.LB = lo.TB = Sb;
      const seam = rpl(zigLine(F, Sb, So, rr), rr, k * 0.5, mL, W, H).pts;
      seams.push({ pts: seam, h: true, j });
      let lowerTop = seam, upperBot = seam.slice().reverse();
      if (ledgeO) { const lp = rpl(flatLine(up.LO, lo.TO, rr), rr, k, mL, W, H).pts; lowerTop = cat(lowerTop, lp); ledges.push({ pts: lp, j: j - 1 }); }
      else if (overO) { const ud = rpl(underLine(up.LO, lo.TO, rr), rr, k, mL, W, H).pts; upperBot = cat(ud, upperBot); unders.push({ pts: ud, j }); }
      if (ledgeB) { const bp = rpl(flatLine(lo.TB, up.LB, rr), rr, k, mL, W, H).pts; lowerTop = cat(bp, lowerTop); ledges.push({ pts: bp, j: j - 1, back: true }); }
      else if (overB) { const ub = rpl(underLine(lo.TB, up.LB, rr), rr, k, mL, W, H).pts; upperBot = cat(upperBot, ub); unders.push({ pts: ub, j, back: true }); }
      tops[j - 1] = lowerTop; bots[j] = upperBot;
    }
    bots[0] = rpl(bottomLine(F, C[0].LO, C[0].LB, foot, tail, rr, Math.max(10, F.bh)), rr, k * 0.6, mL, W, H).pts;
    // 단 사이 모서리를 맞춘 뒤 옆변을 다시 (위에서 LO·LB 를 옮겼을 수 있음)
    for (let j = 1; j < n; j++) { sideO[j][sideO[j].length - 1] = C[j].LO; sideB[j][0] = C[j].LB; sideB[j - 1][sideB[j - 1].length - 1] = C[j - 1].TB; }
    const masses = C.map((c, j) => {
      const pts = cat(sideB[j], tops[j], sideO[j], bots[j]);
      const tp = j === top ? tops[j] : (ledges.find(l => l.j === j && !l.back) || {}).pts;
      return { pts, z: n - j, topPts: tp || null };
    });
    return { masses, seams, ledges, unders, topCap: tops[top], C };
  }
  // ── 세로로 자른 기둥 (柱石图): 붙은 쪽이 가장 높고 열린 쪽으로 머리가 한 단씩 낮아짐, 세로 이음선 ──
  function columnSet(F, fm, rr, foot, tail) {
    const { W, H } = F, n = fm.n, k = F.k, mL = F.minL;
    const ws = []; for (let i = 0; i < n; i++) ws.push(R(rr, 0.6, 1.4) * (i === 0 ? 1.25 : 1));
    const sw = ws.reduce((a, b) => a + b, 0), b = [0]; for (let i = 0; i < n; i++) b.push(b[i] + ws[i] / sw);
    const bt = b.map(u => F.attached ? u * fm.ratio : 0.5 + (u - 0.5) * fm.ratio);
    const vt = [1]; for (let i = 1; i < n; i++) vt.push(Math.max(0.45, vt[i - 1] - (H * R(rr, 0.04, 0.06) * (rr() < 0.15 ? -0.5 : 1)) / F.bh));
    const vb = 0;
    // 선 c_i (i = 0 뒤 … n 열린 쪽): 밑 → 위. 이웃 기둥 머리 높이에 꼭짓점을 둠
    const lines = [];
    for (let i = 0; i <= n; i++) {
      const lv = i === 0 ? [vt[0]] : i === n ? [vt[n - 1]] : [Math.min(vt[i - 1], vt[i]), Math.max(vt[i - 1], vt[i])];
      const hi = lv[lv.length - 1], levels = [vb];
      for (const q of [0.3, 0.55, 0.8]) { const v = q * hi + J(rr, 0.05); if (v > vb + 0.05 && v < lv[0] - 0.04) levels.push(v); }
      for (const v of lv) if (v > levels[levels.length - 1] + 1e-6) levels.push(v);
      const wob = J(rr, 0.012);
      const raw = levels.map(v => {
        if (i === 0 && F.attached) return [F.Xoff, F.Y(v)];
        const u = lerp(b[i], bt[i], v) + (i && i < n ? wob + J(rr, 0.008) : J(rr, 0.01));
        return [F.attached ? F.X(u) : F.X(u, v), F.Y(v), i && i < n ? 0.5 : 1];
      });
      const rp = (i === 0 && F.attached) ? { pts: raw.map(q => q.slice(0, 2)), idx: raw.map((_, z) => z) } : rpl(raw, rr, k * (i && i < n ? 0.45 : 1), mL, W, H);
      const at = v => { const z = levels.findIndex(x => Math.abs(x - v) < 1e-9); return rp.pts.slice(0, rp.idx[z] + 1); };
      lines.push({ at, rp, levels });
    }
    const masses = [], seams = [], caps = [];
    const heads = [];
    for (let i = 0; i < n; i++) {
      const L = lines[i].at(vt[i]), Rr_ = lines[i + 1].at(vt[i]);
      const TL = L[L.length - 1], TR = Rr_[Rr_.length - 1], w = Math.abs(TR[0] - TL[0]) + 1;
      const hk = fm.heads[i] || 'flat';
      let cap;
      if (hk === 'peak') { const ax = lerp(TL[0], TR[0], R(rr, 0.35, 0.65)); cap = [TL, [ax, TL[1] + w * R(rr, 0.5, 0.9), 0.4], TR]; }
      else if (hk === 'slope') { const hs = w * Math.tan(R(rr, 0.6, 0.7)) * 0.75; const back = F.op(TL[0]) < F.op(TR[0]); const A = back ? TL : TR, Bp = back ? TR : TL;
        const c = [A, [lerp(A[0], Bp[0], 0.12), A[1] + hs, 0.3], [lerp(A[0], Bp[0], 0.85), Bp[1] + hs * 0.12, 0.3], Bp]; cap = back ? c : c.reverse(); }
      else { const tl = Math.tan(J(rr, 0.17)) * w, a = w * R(rr, 0.08, 0.16); cap = [TL, [lerp(TL[0], TR[0], 0.12), TL[1] + a - tl * 0.4, 0.3], [lerp(TL[0], TR[0], 0.88), TR[1] + a + tl * 0.4, 0.3], TR]; }
      if (i === 0 && F.attached) cap = [TL, [F.edgeX + F.gdir * 0.5, cap[1][1] + w * R(rr, 0, 0.08)]].concat(cap.slice(1));
      const capR = rpl(cap, rr, k * 0.7, mL, W, H).pts;
      const bot = foot === 'cut' ? [Rr_[0], L[0]] : rpl(seatBottom(Rr_[0], L[0], F.bh * vt[i], rr), rr, k * 0.4, mL, W, H).pts;   // R4: 앉은 기둥 밑도 울퉁불퉁
      masses.push({ pts: cat(L, capR, Rr_.slice().reverse(), bot), z: i, topPts: capR });
      caps.push(capR); heads.push(vt[i]);
    }
    for (let i = 1; i < n; i++) { const s = lines[i].at(Math.min(vt[i - 1], vt[i])).slice().reverse(); seams.push({ pts: s, v: true, i }); }
    // 기둥 안 가로 마디 0~2: 이웃 세로선에 끝을 둠 (교차점은 구멍 자리 후보)
    const joints = [];
    for (let i = 0; i < n; i++) {
      const nj = fm.grain === 'h' ? Math.round(R(rr, 1, 2.4)) : rr() < 0.35 ? 1 : 0;
      for (let q = 0; q < nj; q++) {
        const v = R(rr, 0.25, 0.8) * vt[i], y = F.Y(v);
        const xa = rockSideAt({ pts: lines[i].rp.pts.concat(lines[i + 1].rp.pts.slice().reverse()) }, y, -F.dir), xb = rockSideAt({ pts: lines[i].rp.pts.concat(lines[i + 1].rp.pts.slice().reverse()) }, y, F.dir);
        if (xa == null || xb == null || Math.abs(xb - xa) < 6) continue;
        const pa = [xa, y], pb = [xb, y + J(rr, Math.abs(xb - xa) * 0.15)];
        const m = Math.round(R(rr, 2, 4)), raw = [pa];
        for (let z = 1; z < m; z++) raw.push([lerp(pa[0], pb[0], z / m), lerp(pa[1], pb[1], z / m) + J(rr, Math.abs(xb - xa) * 0.12), 0.4]);
        raw.push(pb);
        const pts = rpl(raw, rr, k * 0.4, mL, W, H).pts;
        seams.push({ pts, h: true, joint: true, i });
        if (i > 0) joints.push(pa); if (i < n - 1) joints.push(pb);
      }
    }
    let hiI = 0; for (let i = 1; i < n; i++) if (vt[i] > vt[hiI]) hiI = i;
    return { masses, seams, caps, joints, heads, lines, b, bt, vt, topCap: caps[hiI] };
  }
  // ── 매달린 형: 위·옆·모서리에서 들어온 역쐐기 + 갈래 1~3 ──
  function hangSet(F, fm, rr) {
    const { W, H, box, pad, bw, bh } = F, dir = F.dir, k = F.k, mL = F.minL, lean = fm.lean * Math.PI / 180;
    const wedge = (O, ax, ay, L, wr, rootA, rootB, sharp) => {   // 축 (ax, ay), 길이 L, 뿌리 폭 wr. 끝은 뾰족(꼬리)
      const px = -ay, py = ax, kn = [0.1, 0.24, 0.4, 0.56, 0.7, 0.82, 0.92];
      const prof = t => t <= 0.75 ? lerp(1, 1 / fm.ratio, t / 0.75) : (1 / fm.ratio) * Math.pow(Math.max(0, 1 - (t - 0.75) / 0.25), 0.7);
      const side = s => kn.map(t => { const hw = wr / 2 * prof(t) * (1 + J(rr, 0.14)); return [O[0] + ax * t * L + s * px * hw, O[1] + ay * t * L + s * py * hw]; });
      const A = side(1), B = side(-1), tip = [O[0] + ax * L + J(rr, wr * 0.04), O[1] + ay * L];
      const tipPts = sharp ? [tip] : [[tip[0] + px * wr * 0.05, tip[1] + py * wr * 0.05 + 0], [tip[0] - px * wr * 0.05, tip[1] - py * wr * 0.05]];
      // rootA 는 +p 쪽 뿌리
      const ra = rpl([rootA].concat(A), rr, k, mL, W, H).pts, rb = rpl(B.slice().reverse().concat([rootB]), rr, k, mL, W, H).pts;
      return { pts: cat(ra, tipPts, rb), tip, A: ra, B: rb };
    };
    const masses = [], tips = [];
    let O, ax, ay, L, wr, rA, rB, topSide = null;
    if (fm.entry === 'side') {
      const yTop = Math.min(H + pad * 0.5, box.y1), th = Math.max(8, bh * R(rr, 0.35, 0.6));
      ax = dir * Math.cos(lean); ay = -Math.sin(lean);
      const up = [F.Xoff, yTop], lo = [F.Xoff, yTop - th];
      O = [F.Xoff, yTop - th / 2]; wr = th;
      L = Math.min(Math.abs(F.openX - F.Xoff) / Math.max(0.2, Math.abs(ax)), (O[1] - box.y0) / Math.max(0.05, -ay)) * R(rr, 0.85, 1);
      const pUp = -ay * (up[0] - O[0]) + ax * (up[1] - O[1]) > 0;          // +p 가 위쪽인가
      rA = pUp ? up : lo; rB = pUp ? lo : up;
    } else {
      const diag = fm.entry === 'diag' && F.topAttach;
      ax = dir * Math.sin(lean); ay = -Math.cos(lean);
      let xa, xb;
      if (diag) { const e = F.topAttach === 'left' ? 0 : W, g = F.topAttach === 'left' ? 1 : -1; xa = e - g * pad * 1.5; xb = e + g * Math.max(bw, W * 0.2) * R(rr, 0.45, 0.75); }
      else {
        const ua = R(rr, 0, 0.15), ub = R(rr, 0, 0.15);
        xa = box.x0 + bw * ua; xb = box.x1 - bw * ub;
        // R5 (C5 요청 2: 위 현애가 옆 테두리에서 0~0.1W 애매하게 떨어짐): 상자가 옆 테두리에 닿으면 뿌리를 테두리 밖으로 붙이거나(반) 0.12W 이상 띄움(반)
        if (box.x0 <= W * 0.02) xa = ua < 0.075 ? -pad : Math.max(xa, W * 0.12);
        if (box.x1 >= W * 0.98) xb = ub < 0.075 ? W + pad : Math.min(xb, W * 0.88);
        if (xb - xa < W * 0.08) { const m = (xa + xb) / 2; xa = m - W * 0.04; xb = m + W * 0.04; }
      }
      if (xa > xb) [xa, xb] = [xb, xa];
      const yR = H + pad; O = [(xa + xb) / 2, yR]; wr = xb - xa;
      L = (yR - Math.max(box.y0, H * 0.02)) / Math.max(0.3, -ay) * R(rr, 0.82, 1);
      if (Math.abs(ax) > 0.02) L = Math.min(L, Math.max(H * 0.12, (ax > 0 ? W * 0.95 - O[0] : O[0] - W * 0.05) / Math.abs(ax)));   // 끝이 화면 안에
      rA = [xb, yR]; rB = [xa, yR];                                     // +p 는 오른쪽 (px = cos > 0)
      if (diag) { const g = F.topAttach === 'left' ? 1 : -1; if (g > 0) rB = [xa, H - bh * R(rr, 0.25, 0.5)]; else rA = [xb, H - bh * R(rr, 0.25, 0.5)]; }
    }
    const sharp = fm.tail !== 'fade';
    const main = wedge(O, ax, ay, L, wr, rA, rB, sharp);
    if (fm.entry !== 'side') main.pts = cat(main.pts, [[rB[0], H + pad], [rA[0], H + pad]]);   // 위 테두리 너머로 닫음 (모서리 진입은 옆 테두리 밖 점에서 꺾어)
    else topSide = rA[1] > rB[1] ? main.A : main.B.slice().reverse();                            // 옆에서 들어온 쐐기의 윗변 (뿌리 → 끝)
    masses.push({ pts: main.pts, z: 1, topPts: topSide }); tips.push(main.tip);
    const nb = fm.branches, lens = shuffle([1, 2.2, 2.9].slice(0, nb).map(q => q / [1, 2.2, 2.9][nb - 1]), rr);
    const prof = t => t <= 0.75 ? lerp(1, 1 / fm.ratio, t / 0.75) : (1 / fm.ratio) * (1 - (t - 0.75) / 0.25);
    for (let b = 1; b < nb; b++) {
      const ts = R(rr, 0.15, 0.45), s = (b % 2 ? 1 : -1) * (rr() < 0.5 ? 1 : -1), hw = wr / 2 * prof(ts);
      const px = -ay, py = ax, B0 = [O[0] + ax * ts * L + s * px * hw * 0.6, O[1] + ay * ts * L + s * py * hw * 0.6];
      const ang = Math.atan2(ay, ax) + s * R(rr, 0.45, 0.9), bax = Math.cos(ang), bay = Math.sin(ang);
      let Lb = L * Math.max(0.3, lens[b] / Math.max(...lens)) * R(rr, 0.75, 0.95) * (1 - ts * 0.6);
      const yt = B0[1] + bay * Lb; if (yt < box.y0) Lb *= Math.max(0.3, (B0[1] - box.y0) / Math.max(1, B0[1] - yt));
      const wb = hw * 2 * R(rr, 0.5, 0.75), bpx = -bay, bpy = bax;
      const w2 = wedge(B0, bax, bay, Lb, wb, [B0[0] + bpx * wb / 2, B0[1] + bpy * wb / 2], [B0[0] - bpx * wb / 2, B0[1] - bpy * wb / 2], sharp);
      if (w2.tip[0] < 2 || w2.tip[0] > W - 2) continue;
      masses.push({ pts: w2.pts, z: b % 2 ? 2 : 0, topPts: null }); tips.push(w2.tip);
    }
    return { masses, seams: [], tips, topCap: topSide };
  }

  // ── 형태마다 매개변수 (K1·K4 표: 위/아래 폭 비는 형태마다 따로) ──
  function formParams(shape, f, kind, F, spec, rr) {
    const o = { shape };
    const g = (key, fn) => { o[key] = f[key] != null ? f[key] : fn(); };
    const H = F.H, tall = F.bh > 0.8 * H, low0 = F.box.y0 <= H * 0.012;
    if (shape === 'bridge') {
      g('build', () => 'parts'); g('head', () => pk(rr, { flat: 30, horn: 25, fork: 15, notch: 15, plate: 15 }));
      g('gap', () => rr() < 0.25 ? R(rr, 0.02, 0.05) : 0); g('tiers', () => o.gap ? (rr() < 0.6 ? 2 : 3) : (rr() < 0.6 ? 1 : 2));
      g('ratio', () => R(rr, 0.8, 1.2)); g('grain', () => rr() < 0.6 ? 'h' : 'v');
      g('foot', () => low0 ? 'cut' : 'edgeFloat'); g('tail', () => pk(rr, { point: 30, fade: 25, buried: 30, dotTrail: 15 }));
    } else if (shape === 'band') {
      g('build', () => 'terrace'); g('head', () => pk(rr, { flat: 35, hook: 25, horn: 20, round: 20 }));
      g('tiers', () => rr() < 0.55 ? 2 : 3); g('ratio', () => R(rr, 0.8, 1.2)); g('grain', () => rr() < 0.5 ? 'h' : 'v'); g('gap', () => 0);
      g('foot', () => 'cut'); g('tail', () => null); g('lean', () => 0);
      o.diag = Math.abs(o.lean) >= 12;                 // 사선 능선(F): 기울기가 크면 대각으로 화면을 가로지르는 띠 벽
      if (o.diag) { o.tiers = f.tiers != null ? f.tiers : (rr() < 0.5 ? 2 : 3); o.head = f.head != null ? f.head : (rr() < 0.6 ? 'flat' : 'eave'); }
    } else if (shape === 'columns') {
      g('build', () => 'parts'); g('n', () => Math.round(R(rr, 2.6, 5.4))); g('ratio', () => R(rr, 0.3, 1.0)); g('grain', () => 'v');
      g('lean', () => (rr() < 0.5 ? 1 : -1) * R(rr, 0, 10)); g('head', () => 'mixed'); g('tiers', () => 1); g('gap', () => 0);
      g('arrange', () => pk(rr, { side: 60, depth: 40 }));
      g('foot', () => tall || low0 ? 'cut' : 'seated'); g('tail', () => o.foot === 'cut' ? null : pk(rr, { buried: 55, fade: 45 }));
    } else if (shape === 'headstem') {
      g('build', () => 'fold'); g('head', () => pk(rr, { eave: 40, mushroom: 30, hook: 30 })); g('ratio', () => o.head === 'mushroom' ? R(rr, 1.35, 1.85) : R(rr, 1.3, 1.8));   // R2: 줄기 폭 = 머리의 0.55~0.77 (K4_05·K1 P3. 예전 1.75~2.6 은 키 큰 바위에서 줄기가 실처럼 가늘었음)
      g('tiers', () => 2); g('grain', () => rr() < 0.6 ? 'v' : 'h'); g('gap', () => 0); g('lean', () => J(rr, 6));
      g('foot', () => tall || low0 ? 'cut' : 'seated'); g('tail', () => o.foot === 'cut' ? null : pk(rr, { buried: 50, fade: 30, point: 20 }));
    } else if (shape === 'hang') {
      g('build', () => 'fold'); g('entry', () => kind === 'ledge' ? 'side' : F.topAttach && rr() < 0.6 ? 'diag' : 'top');
      g('lean', () => o.entry === 'side' ? R(rr, 10, 50) : R(rr, 0, 50)); g('branches', () => +pk(rr, { 1: 40, 2: 35, 3: 25 }));
      g('tiers', () => o.branches); g('ratio', () => R(rr, 2, 3)); g('grain', () => 'v'); g('gap', () => 0); g('head', () => null);
      g('foot', () => 'hang'); g('tail', () => pk(rr, { point: 70, fade: 20, dotTrail: 10 }));
    } else {   // lowmass
      g('build', () => 'parts'); g('tiers', () => +pk(rr, { 1: 50, 2: 35, 3: 15 })); g('head', () => pk(rr, { round: 35, flat: 30, twin: 20, table: 15 }));
      g('ratio', () => R(rr, 0.7, 0.9)); g('grain', () => rr() < 0.7 ? 'h' : 'v'); g('gap', () => 0); g('lean', () => J(rr, 5));
      g('foot', () => low0 ? 'seated' : 'seated'); g('tail', () => pk(rr, { buried: 55, fade: 45 }));
    }
    if (!FOOTS.includes(o.foot)) o.foot = 'seated';
    if (o.tail != null && !TAILS.includes(o.tail)) o.tail = 'fade';
    o.ink = INKS.includes(f.ink) ? f.ink : 'normal';   // R: 먹 변형 (짙은·옅은 바위). 난수를 쓰지 않음
    // 밑 규칙: 테두리에도 땅에도 닿지 않으면 밑 처리를 꼭 둠
    if ((o.foot === 'edgeFloat' || o.foot === 'island' || o.foot === 'hang') && !o.tail) o.tail = 'point';
    return o;
  }

  // ═══ B2: 괴석 다듬기 — 서 있는 바위(D lowmass·headstem·columns, B 기둥)가 매끈한 비석·둥근 판이 되지 않게 ═══
  // 레퍼런스(K4_05·K6_02·K6_07·K7_10): 꺾인 면, 모서리 2~4곳의 어깨·턱·홈, 오목한 허리, 내밀거나 기운 머리, 좌우 비대칭,
  // 큰 바위(≥0.45H)의 깊은 오목이나 구멍, 골에서 내려가는 접힘선. 덩이를 휘고(warpStanding) 외피를 깎아(carveCuts) 냄
  const smoothT = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const polyArea = P => { let A = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; A += a[0] * b[1] - b[0] * a[1]; } return Math.abs(A) / 2; };
  function moveGeo(geo, fn) {                      // geo 의 모든 점을 한 번씩 (같은 배열·같은 점은 한 번)
    const ls = [], seen = new Set();
    for (const m of geo.masses || []) ls.push(m.pts, m.topPts);
    for (const x of (geo.seams || []).concat(geo.ledges || [], geo.unders || [])) ls.push(x.pts);
    ls.push(geo.topCap, geo.tips, geo.joints);
    for (const c of geo.caps || []) ls.push(c);
    for (const l of geo.lines || []) ls.push(l.rp && l.rp.pts);
    for (const l of ls) for (const q of l || []) { if (!q || seen.has(q)) continue; seen.add(q); fn(q); }
  }
  // 허리를 오목하게(한쪽이 더), 머리를 한쪽으로 내밀고, 옆변을 좌우 따로 느리게 출렁이게
  function warpStanding(geo, F, fm, rr) {
    const { box, bw, bh } = F, cx = (box.x0 + box.x1) / 2, sh = fm.shape;
    const vw = R(rr, 0.32, 0.58), sig = R(rr, 0.13, 0.22);
    const wd = sh === 'lowmass' ? R(rr, 0.12, 0.26) : sh === 'headstem' ? R(rr, 0.02, 0.07) : R(rr, 0.08, 0.2);
    const full = rr() < 0.5 ? 1 : -1, asym = R(rr, 0.15, 0.7);
    const lean = (rr() < 0.65 ? F.dir : -F.dir) * bw * R(rr, 0.08, 0.22), v0 = R(rr, 0.35, 0.55);
    const ph = [R(rr, 0, TAU), R(rr, 0, TAU)], am = [R(rr, 0.02, 0.06), R(rr, 0.02, 0.06)], fq = [R(rr, 4, 7), R(rr, 4, 7)];
    fm.warp = { waist: +wd.toFixed(3), lean: +(lean / bw).toFixed(3) };
    moveGeo(geo, q => {
      const v = (q[1] - box.y0) / bh, s = q[0] >= cx ? 1 : 0, b = Math.exp(-(((v - vw) / sig) ** 2));
      const k = (s ? 1 : -1) === full ? 1 : asym, wob = am[s] * Math.sin(v * fq[s] + ph[s]) * smoothT(0, 0.15, v);
      q[0] = cx + (q[0] - cx) * (1 - wd * k * b + wob) + lean * smoothT(v0, 1.05, v);
    });
  }
  // 외피를 깎을 다각형들: 어깨 턱(위 모서리 계단) · 홈(옆변의 처마진 홈) · 깊은 오목(큰 바위 열린 쪽) · 머리 홈(정수리 V). 2~4곳
  function carveCuts(O, F, fm, rr) {
    const { W, H, dir } = F;
    let y0 = 1e9, y1 = -1e9; for (const q of O) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const ya = Math.max(y0, 0), yb = Math.min(y1, H), h = yb - ya;
    if (h < H * 0.12) return null;
    const rk0 = { pts: O }, side = (y, s) => rockSideAt(rk0, y, s);
    const wAt = y => { const a = side(y, -1), b = side(y, 1); return a == null || b == null ? 0 : Math.min(W, b) - Math.max(0, a); };
    const big = h >= 0.45 * H, out = Math.max(W, H) * 0.06, cuts = [], bays = [], used = [], seats = [];   // seats(R): 깎아 낸 턱·홈 바닥 = 받침 자리 후보
    const rough = pts => rpl(pts.map(q => [q[0], q[1], q[2] ?? 1]), rr, F.k * 0.9, F.minL, W, H).pts;
    const free = y => used.every(u => Math.abs(u - y) > h * 0.1);
    // R5 (사용자 첨부 6): 깎은 뒤 남는 폭이 그 위(머리) 폭의 0.6 아래로 가지 않게 오목·홈 깊이를 줄임 (뽑기 수는 그대로)
    const wUp = y => { let m = 0; for (let k = 0; k <= 10; k++) m = Math.max(m, wAt(lerp(y, yb - h * 0.04, k / 10))); return m; };
    const dpCap = (y, w, dp, lo) => Math.max(w * lo, Math.min(dp, w - Math.max(0.6 * wUp(y), 0.16 * h)));   // 남는 폭은 바위 높이의 0.16 이상도
    // 1. 어깨 턱: 위 모서리 한쪽을 계단으로
    if (rr() < (big ? 0.85 : 0.7)) {
      const sc = rr() < 0.6 ? dir : -dir, ys = yb - h * R(rr, 0.07, 0.17), xs = side(ys, sc), w = wAt(ys);
      if (xs != null && w > 10) {
        const ws = w * R(rr, 0.16, 0.32), t = J(rr, h * 0.015);
        cuts.push(rough([[xs + sc * out, yb + out, 0], [xs + sc * out, ys - t, 0], [xs + sc * 2, ys - t * 0.5], [xs - sc * ws, ys + t + J(rr, h * 0.01)], [xs - sc * ws * R(rr, 1, 1.25), yb + out, 0]]));
        used.push(ys); seats.push({ x: xs - sc * ws * 0.45, y: ys, kind: 'ledge', dir: sc, w: ws, cut: cuts[cuts.length - 1] });
      }
    }
    // 2. 깊은 오목: 큰 바위의 열린 쪽(가끔 뒤쪽) 허리께에 굴 같은 오목
    if (big && rr() < 0.7) {
      const sb = rr() < 0.75 ? dir : -dir, y = ya + h * R(rr, 0.3, 0.6), xs = side(y, sb), w = wAt(y);
      if (xs != null && w > 16) {
        const dp = dpCap(y, w, w * R(rr, 0.28, 0.42), 0.1), hb = h * R(rr, 0.08, 0.15), arc = [];
        for (let k = 0; k <= 8; k++) { const th = Math.PI / 2 - Math.PI * k / 8, rj = 1 + J(rr, 0.12);
          arc.push([xs - sb * dp * Math.cos(th) * rj * (th > 0 ? 0.85 : 1), y + hb * 0.5 * Math.sin(th) * rj + (th > 0.3 ? hb * 0.15 : 0)]); }
        const pts = [[xs + sb * out, y + hb * 0.62, 0]].concat(arc, [[xs + sb * out, y - hb * 0.55, 0]]);
        cuts.push(rough(pts)); const cut = cuts[cuts.length - 1];
        bays.push({ x: xs - sb * dp * 0.55, y, dp, hb, side: sb, arc, cut }); seats.push({ x: xs - sb * dp * 0.55, y: y - hb * 0.45, kind: 'notch', dir: sb, w: dp * 0.6, cut });
        used.push(y);
      }
    }
    // 3. 홈: 옆변에 처마진 홈 1~2 (위 입술은 거의 수평, 아래는 비스듬히 나감)
    const nN = big ? (rr() < 0.5 ? 2 : 1) : (rr() < 0.75 ? 1 : 0);
    for (let k = 0, tries = 0; k < nN && tries < 8; tries++) {
      const sn = rr() < 0.55 ? dir : -dir, y = ya + h * R(rr, 0.25, 0.72);
      if (!free(y)) continue;
      const xs = side(y, sn), w = wAt(y); if (xs == null || w < 10) continue;
      const dp = dpCap(y, w, w * R(rr, 0.12, 0.26), 0.06), hg = h * R(rr, 0.035, 0.08);
      cuts.push(rough([[xs + sn * out, y + hg * 0.55, 0], [xs + sn * 2, y + hg * 0.5], [xs - sn * dp * R(rr, 0.75, 0.95), y + hg * 0.1], [xs - sn * dp, y - hg * 0.15], [xs + sn * 2, y - hg * 0.75], [xs + sn * out, y - hg * 0.8, 0]]));
      used.push(y); k++; seats.push({ x: xs - sn * dp * 0.6, y: y - hg * 0.3, kind: 'notch', dir: sn, w: dp * 0.8, cut: cuts[cuts.length - 1] });
    }
    // 4. 머리 홈: 정수리에 V (두 봉우리)
    if (rr() < 0.35 || cuts.length < 2) {
      const a = side(yb - h * 0.04, -1), b = side(yb - h * 0.04, 1);
      if (a != null && b != null && b - a > 14) {
        const x = lerp(a, b, R(rr, 0.3, 0.7)), vw = (b - a) * R(rr, 0.08, 0.16), ty = rockTopAt(rk0, x) ?? yb, d = h * R(rr, 0.03, 0.06);
        cuts.push(rough([[x - vw / 2, yb + out, 0], [x - vw / 2, ty + 1, 1], [x + J(rr, vw * 0.15), ty - d], [x + vw / 2, ty + 1], [x + vw / 2, yb + out, 0]]));
      }
    }
    return { cuts, bays, big, seats };
  }
  // R5: 목 비 = 높이마다 (그 높이의 폭 / 그 위에서 가장 넓은 폭) 의 최솟값 (밑 3%·머리 위 12% 제외). 화면 안만. 폭/높이 0.15 미만도 벌점
  function neckOf(P, H) {
    let y0 = 1e9, y1 = -1e9; for (const q of P) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    y0 = Math.max(0, y0); y1 = Math.min(H, y1); const h = y1 - y0; if (h < 8) return 1;
    const N = 40, ws = [];
    for (let k = 0; k <= N; k++) { const y = y0 + h * k / N, xs = [];
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b); let w = 0; for (let i = 0; i + 1 < xs.length; i += 2) w += xs[i + 1] - xs[i]; ws.push(w); }
    let mn = 1, up = 0, mw = 1e9; for (let k = N; k >= 2; k--) { up = Math.max(up, ws[k]); if (k <= N * 0.88 && up > 0) { mn = Math.min(mn, ws[k] / up); mw = Math.min(mw, ws[k]); } }
    return Math.min(mn, 0.56 * (mw / h) / 0.15);                   // 가장 좁은 폭이 높이의 0.15 아래여도 목이 가는 것으로 셈
  }
  function clipRuns(pts, cuts) {                   // 깎인 곳에 든 점을 빼고 이어진 조각들
    const runs = []; let cur = [];
    for (const q of pts) { if (cuts.some(c => pointInPoly(c, q[0], q[1]))) { if (cur.length >= 2) runs.push(cur); cur = []; } else cur.push(q); }
    if (cur.length >= 2) runs.push(cur);
    return runs;
  }

  // ── 바위 하나 (덩이 다각형들 → 외피) 마무리 ──
  function formRock(geo, F, shape, kind, fm, spec, rr, tone) {
    const { W, H } = F, cs = clamp(Math.min(W, H) / 320, 0.75, 3);
    const polys = geo.masses.map(m => m.pts).filter(p => p.length > 2);
    let pts = unionOutline(polys, cs);
    if (pts.length < 3) pts = polys[0] || [[0, 0], [1, 0], [0, 1]];
    if (geo.carve && pts.length >= 3) {             // B2: 외피 깎기 (면적을 40% 넘게 잃으면 버림)
      const cv = geo.carve(pts);
      if (cv && cv.cuts.length) {
        let p2 = unionOutline(polys, cs, cv.cuts);
        if (p2.length >= 3 && polyArea(p2) > 0.6 * polyArea(pts)) {
          // R5 (사용자 첨부 6): 깎은 외피의 목(어느 높이의 폭 / 그 위 가장 넓은 폭)이 0.56 아래면 목을 가장 많이 살리는 깎기부터 하나씩 되돌림
          let nk = neckOf(p2, H), cuts = cv.cuts, q2 = p2;
          while (nk < 0.56 && cuts.length) {
            let best = null;
            for (const c of cuts) { const cs2 = cuts.filter(x => x !== c), pp = cs2.length ? unionOutline(polys, cs, cs2) : pts, v = pp.length >= 3 ? neckOf(pp, H) : 0; if (!best || v > best.v) best = { c, v, pp }; }
            if (best.v <= nk + 0.01) break;
            cuts = cuts.filter(x => x !== best.c); q2 = best.pp; nk = best.v;
          }
          if (cuts.length < cv.cuts.length) { cv.bays = cv.bays.filter(b => cuts.includes(b.cut)); cv.seats = cv.seats.filter(t => cuts.includes(t.cut)); cv.cuts = cuts; p2 = q2; }
        }
        if (cv.cuts.length && p2.length >= 3 && polyArea(p2) > 0.6 * polyArea(pts)) {
          pts = p2; geo.cutPolys = cv.cuts; geo.bays = cv.bays; geo.big = cv.big; geo.seats = cv.seats;
          geo.seams = (geo.seams || []).flatMap(sm => clipRuns(sm.pts, cv.cuts).map(q => Object.assign({}, sm, { pts: q })));
        }
      }
    }
    const rk = finishRock(pts, rr, shape, 'T1', null, kind === 'ledge' || kind === 'top');
    Object.assign(rk, { kind, edge: F.edge, attach: F.topAttach || F.edge, dir: F.dir, spec, tone, parts: [], occl: [], vis: 1, shelves: [], ledgeRecs: [] });
    rk.form = fm;
    rk.bays = geo.bays || []; rk.carved = !!geo.cutPolys;
    rk.float = fm.foot === 'edgeFloat' || fm.foot === 'island' || fm.foot === 'hang';
    rk.vb = visBox(rk.bb, W, H, rk.pts);
    let sx = 0, sy = 0, sn = 0;
    for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) { const x = rk.vb.x0 + rk.vb.w * (i + 0.5) / 14, y = rk.vb.y0 + rk.vb.h * (j + 0.5) / 14; if (pointInPoly(pts, x, y)) { sx += x; sy += y; sn++; } }
    if (sn) { rk.cx = sx / sn; rk.cy = sy / sn; } else { rk.cx = (rk.vb.x0 + rk.vb.x1) / 2; rk.cy = (rk.vb.y0 + rk.vb.y1) / 2; }
    rk.axis = fm.grain === 'h' || kind === 'low' ? (rr() < 0.5 ? 0 : Math.PI) + J(rr, 0.12) : -Math.PI / 2 + J(rr, 0.15);
    rk.masses = geo.masses.map(m => {
      const tp = m.topPts && m.topPts.length ? m.topPts.filter(q => q[0] > -1 && q[0] < W + 1) : null;
      let top = null;
      if (tp && tp.length) { let a = 1e9, b = -1e9, y = -1e9; for (const q of tp) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); y = Math.max(y, q[1]); } top = { x0: a, x1: b, y }; }
      return { pts: m.pts, top, z: m.z };
    });
    rk.seams = (geo.seams || []).map(s => s.pts);
    rk._seamInfo = geo.seams || [];
    rk.pseed = Math.floor(rr() * 2147483647);
    rk.brush = formBrush(rr, rk, fm);
    rk.tex = FACE_TO_T[rk.brush.face] || 'T1';
    const cr = cornersOf(rk, W, H);
    rk.knees = cr.knees; rk.valleys = cr.valleys;
    return rk;
  }
  function formBrush(rr, rk, fm) {
    const tone = rk.tone, sh = fm.shape;
    const B = {
      outline: 'struct', line: pk(rr, { press: 5, line: 3, dabs: 1.2 }),
      moss: pk(rr, sh === 'hang' ? { saw: 25, bead: 18, blot: 14, cluster: 10, none: 12 } : { saw: 30, bead: 12, cluster: 20, spike: 14, blot: 10, none: 10 }),
      face: pk(rr, sh === 'lowmass' ? { pale: 3, graded: 3, wet: 2, dark: 1 } : sh === 'hang' ? { pale: 3, graded: 4, wet: 2 } : { pale: 4, graded: 4, wet: 1.5 }),
      tex: 'none', lineK: R(rr, 0.85, 1.25), gradX: false,
    };
    if (tone === 'pale' && B.face === 'dark') B.face = 'graded';
    const paleK = tone === 'pale' ? 0.55 : 1;
    B.mossN = Math.round({ saw: R(rr, 8, 22), bead: R(rr, 14, 30), spike: R(rr, 8, 20), cluster: R(rr, 15, 35), blot: R(rr, 3, 5), none: 0 }[B.moss] * paleK);
    B.mossW = { cap: 0.4, knee: 0.25, seam: 0.25, joint: 0.1 };
    B.ink = tone === 'pale' ? 0.42 : tone === 'dark' ? 1.1 : 1;
    B.holes = 0;
    // R 먹 변형 (난수 없이): heavy 는 면을 먹 채움 쪽으로, 태점을 많이. light 는 전체를 옅게
    if (fm.ink === 'heavy') {
      B.face = B.face === 'pale' ? 'graded' : B.face === 'wet' ? 'dark' : B.face;
      B.ink = tone === 'pale' ? 0.8 : 1.12;
      if (B.moss === 'none' || B.moss === 'blot') B.moss = 'saw';
      B.mossN = Math.round(Math.max(B.mossN, 10) * 1.7 + (fm.part ? 0 : 6));
    } else if (fm.ink === 'light') {
      B.face = B.face === 'dark' ? 'pale' : B.face;
      B.ink *= 0.6; B.mossN = Math.round(B.mossN * 0.5);
    }
    return B;
  }
  // 외피를 고르게 다시 뽑아 꺾임(무릎=볼록, 골=오목)을 찾음
  function cornersOf(rk, W, H) {
    const P = rk.pts, n = P.length, size = Math.sqrt(rk.vb.w * rk.vb.h), step = Math.max(3, size * 0.025);
    let A = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
    const sg = A >= 0 ? 1 : -1, S = [];
    let carry = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], l = dist(a, b);
      let s = carry; while (s < l) { const t = s / l; S.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); s += step; }
      carry = s - l;
    }
    const m = S.length, K = 2, info = [];
    for (let i = 0; i < m; i++) {
      const p = S[i], a = S[(i - K + m) % m], c = S[(i + K) % m];
      const t1x = p[0] - a[0], t1y = p[1] - a[1], t2x = c[0] - p[0], t2y = c[1] - p[1];
      const turn = Math.atan2(t1x * t2y - t1y * t2x, t1x * t2x + t1y * t2y) * sg;
      const tx = (c[0] - a[0]) * sg, ty = (c[1] - a[1]) * sg, tl = Math.hypot(tx, ty) || 1;
      info.push({ x: p[0], y: p[1], turn, nx: ty / tl, ny: -tx / tl, i, vis: p[0] > 1 && p[0] < W - 1 && p[1] > 1 && p[1] < H - 1 });
    }
    const knees = [], valleys = [], th = 0.6;
    for (let i = 0; i < m; i++) {
      const q = info[i]; if (!q.vis || Math.abs(q.turn) < th) continue;
      let mx = true; for (let d = -K; d <= K; d++) if (d && Math.abs(info[(i + d + m) % m].turn) > Math.abs(q.turn)) mx = false;
      if (!mx) continue;
      (q.turn > 0 ? knees : valleys).push(q);
    }
    return { knees, valleys, samples: info, step };
  }
  // 골(오목)·열린 쪽 무릎에서 시작해 옆변과 나란히 내려가는 접힘선 (fold)
  function foldLines(rk, n, rr, W, H) {
    const out = [], size = Math.sqrt(rk.vb.w * rk.vb.h), step = Math.max(3, size * 0.03), inside = (x, y) => pointInPoly(rk.pts, x, y);
    const cand = rk.valleys.filter(v => v.y > rk.vb.y0 + rk.vb.h * 0.2).map(v => ({ v, w: 0.7 })).concat(rk.knees.filter(q => q.nx * rk.dir > 0.25 && q.y > rk.vb.y0 + rk.vb.h * 0.35).map(v => ({ v, w: 0.3 })));
    shuffle(cand, rr).sort((a, b) => b.w - a.w);
    for (const { v } of cand) {
      if (out.length >= n) break;
      if (out.some(f => dist(f[0], [v.x, v.y]) < size * 0.15)) continue;
      let dx, dy;
      if (v.ny < -0.3) { dx = -v.nx * 0.7; dy = -v.ny * 0.7 + 0.3; }                         // 아래를 보는 골(갈래 사이): 몸 안쪽 위로
      else { dx = -v.nx * 0.25; dy = -1; }                                                   // 위·옆의 골: 아래로 (옆변과 나란히)
      let l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      let x = v.x - v.nx * size * 0.02, y = v.y - v.ny * size * 0.02;
      if (!inside(x, y)) continue;
      const path = [[x, y]], Lt = rk.vb.h * R(rr, 0.4, 0.85);
      let L = 0;
      while (L < Lt) {
        const a = Math.atan2(dy, dx) + J(rr, 0.12); dx = Math.cos(a); dy = Math.sin(a);
        // 가까운 옆변과 나란하게: 열린 쪽 옆변까지의 거리를 일정하게
        const nx2 = x + dx * step, ny2 = y + dy * step;
        if (!inside(nx2, ny2) || ny2 < 1) break;
        x = nx2; y = ny2; L += step; path.push([x, y]);
      }
      if (path.length >= 3 && L > size * 0.12) out.push(path);
    }
    return out;
  }
  // 구멍: 이음선이 만나는 곳 > 허리. 작은 고리 1~2개, 또는 이음선을 따라 작은 고리 3~4개 사슬
  function holesOf(rk, geo, rr, W, H, big) {
    const size = Math.sqrt(rk.vb.w * rk.vb.h), out = [], hk = big ? 1.9 : 1, inside = (x, y, rad) => { for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; if (!pointInPoly(rk.pts, x + Math.cos(a) * rad, y + Math.sin(a) * rad)) return false; } return true; };
    const cands = (geo.joints || []).slice();
    const vs = (geo.seams || []).filter(s => s.v);
    if (vs.length && !big && rr() < 0.4) {         // 이음선을 따라 사슬 (柱石图 오른쪽 기둥 허리)
      const s = vs[Math.floor(rr() * vs.length)].pts, rad = clamp(size * R(rr, 0.022, 0.035), 2.5, W * 0.03), k0 = Math.floor(s.length * R(rr, 0.55, 0.7));
      const ring = [];
      for (let k = k0, c = 0; k < s.length && c < 4; k += Math.max(1, Math.round(rad * 2.6 / Math.max(1, dist(s[0], s[s.length - 1]) / s.length))), c++) {
        const p = s[k], x = p[0] + rk.dir * rad * 1.1, y = p[1];
        if (inside(x, y, rad * 1.6)) ring.push({ x, y, rad: rad * R(rr, 0.8, 1.15) });
      }
      if (ring.length >= 2) return ring;
    }
    if (!cands.length) {                           // 허리: 가운데 높이에서 가장 잘록한 곳
      let best = null;
      for (let q = 0.35; q <= 0.7; q += 0.05) {
        const y = rk.vb.y0 + rk.vb.h * q, a = rockSideAt(rk, y, -1), b = rockSideAt(rk, y, 1);
        if (a == null || b == null) continue; const w = Math.min(W, b) - Math.max(0, a);
        if (!best || w < best.w) best = { w, x: (Math.max(0, a) + Math.min(W, b)) / 2, y };
      }
      if (best) cands.push([best.x + J(rr, best.w * 0.15), best.y]);
    }
    for (const c of shuffle(cands, rr)) {
      if (out.length >= (rr() < 0.25 ? 2 : 1)) break;
      const rad = clamp(size * R(rr, 0.025, 0.045) * hk, 2.5, W * 0.04 * hk);
      if (inside(c[0], c[1], rad * 1.8)) out.push({ x: c[0], y: c[1], rad });
    }
    return out;
  }
  // 받침 자리 (CONTRACT 6.2). 자리는 윤곽이 꺾이는 곳에서
  function sitesOf(rk, geo, F, fm, rr, extra) {
    const { W, H } = F, dir = rk.dir, vb = rk.vb, size = Math.sqrt(vb.w * vb.h), S = [];
    const ok = (x, y) => x >= W * 0.03 && x <= W * 0.97 && y >= H * 0.01 && y <= H * 0.985;
    const ang = (nx, ny, bx, by, t = 0.5) => Math.atan2(ny * (1 - t) + by * t, nx * (1 - t) + bx * t);
    const near = (x, y) => { let b = null, bd = 1e9; for (const q of rk.samples || []) { const d = (q.x - x) ** 2 + (q.y - y) ** 2; if (d < bd) { bd = d; b = q; } } return b; };
    // R: 자리를 최종 외피(주 바위 + 곁돌·겹 판·조각) 위에 붙임. 깎기·휘기 뒤의 윤곽에서 다시 찾고, 못 찾으면 버림
    const rks = [rk].concat((rk.parts || []).filter(p => p.role !== 'back' && p.pts && p.pts.length > 2));
    const inA = (x, y) => { for (const p of rks) if (pointInPoly(p.pts, x, y)) return true; return false; };
    const dd = Math.ceil(Math.max(3, H * 0.004)), s1 = Math.max(2, size * 0.025);
    const column = (x, y0, y1) => { const b = []; for (let y = y0; y <= y1; y++) b.push(inA(x, y)); return b; };
    // 윗면: 아래 dd 는 안, 위 dd 는 밖인 가장 가까운 곳 (x 를 안쪽으로 조금씩 옮겨 가며)
    const snapUp = (x, y, rad, kx = 1) => {
      let best = null;
      for (const dx of [0, -dir * s1, dir * s1, -dir * s1 * 2, dir * s1 * 2, -dir * s1 * 3, dir * s1 * 3]) {
        const xx = x + dx * kx; if (xx < 1 || xx > W - 1) continue;
        const y0 = Math.floor(y - rad - dd - 1), b = column(xx, y0, Math.ceil(y + rad + dd + 2));
        for (let i = dd + 1; i < b.length - dd - 2; i++) {
          if (!b[i] || b[i + 1] || !b[i - Math.ceil(dd)] || b[i + 1 + Math.ceil(dd)]) continue;
          const yy = y0 + i + 0.5, sc = Math.abs(yy - y) + Math.abs(dx) * 0.6;
          if (!best || sc < best.sc) best = { x: xx, y: yy, sc };
        }
      }
      return best;
    };
    // 아랫면(처마 밑): 위는 안, 아래 3dd 는 밖
    const snapDown = (x, y, rad) => {
      let best = null;
      for (const dx of [0, -dir * s1, dir * s1, -dir * s1 * 2, dir * s1 * 2]) {
        const xx = x + dx; if (xx < 1 || xx > W - 1) continue;
        const y0 = Math.floor(y - rad - dd * 3 - 1), b = column(xx, y0, Math.ceil(y + rad + dd * 3 + 2));
        for (let i = Math.ceil(dd * 3) + 1; i < b.length - Math.ceil(dd * 3) - 1; i++) {
          if (b[i] || !b[i + 1] || !b[i + 1 + Math.ceil(dd)] || b[i - Math.ceil(dd * 3)]) continue;
          const yy = y0 + i + 0.5, sc = Math.abs(yy - y) + Math.abs(dx) * 0.6;
          if (!best || sc < best.sc) best = { x: xx, y: yy, sc };
        }
      }
      return best;
    };
    // 옆면: 열린 쪽(o.dir)으로 안 → 밖이 바뀌는 곳
    const snapSide = (x, y, sd, rad) => {
      let best = null;
      for (let xx = Math.floor(x - rad); xx <= x + rad; xx++) {
        if (inA(xx, y) && !inA(xx + sd, y) && inA(xx - sd * dd * 2, y) && !inA(xx + sd * (dd * 2 + 1), y)) { const sc = Math.abs(xx - x); if (!best || sc < best.sc) best = { x: xx + sd * 0.5, sc }; }
      }
      return best;
    };
    const add = (o) => {
      o = Object.assign({ dir, air: false }, o);
      if (!o.air) {
        const k = o.kind, rad = k === 'top' || k === 'back' ? H * 0.03 : Math.max(H * 0.03, size * 0.08);
        if (k === 'under') { const q = snapDown(o.x, o.y + H * 0.006, rad); if (!q) return; o.x = q.x; o.y = q.y - H * 0.006; }
        else if (k === 'face') { const q = snapSide(o.x, o.y, o.dir, size * 0.12); if (!q) return; o.x = q.x + o.dir * 2; }
        else if (k === 'foot') {
          let x = o.x; const y = o.y, hit = x => inA(x, y) || inA(x, y + dd) || inA(x, y + dd * 2);
          for (let t = 0; t < 40 && hit(x); t++) x += o.dir * Math.max(2, W * 0.006);
          if (hit(x) || x < W * 0.02 || x > W * 0.98) return;
          o.x = x;
        } else { const q = snapUp(o.x, o.y, rad); if (!q) return; o.x = q.x; o.y = q.y; }
      }
      if (!ok(o.x, o.y)) return;
      if (S.some(q => Math.hypot(q.x - o.x, q.y - o.y) < Math.max(H * 0.035, size * 0.08))) return;
      S.push(o);
    };
    const topY = x => { const y = rockTopAt(rk, x); return y == null ? null : y; };
    // 정수리: 가장 높은 덩이 윗면의 열린 쪽 끝 (한가운데가 아님)
    const capOf = pts => { if (!pts || pts.length < 2) return null; const vis = pts.filter(q => q[0] > W * 0.02 && q[0] < W * 0.98); if (!vis.length) return null;
      let a = 1e9, b = -1e9; for (const q of vis) { a = Math.min(a, F.op(q[0])); b = Math.max(b, F.op(q[0])); } return { a: a * dir, b: b * dir, lo: Math.min(a, b), hi: Math.max(a, b) }; };
    const topCap = capOf(geo.topCap);
    if (topCap && fm.shape !== 'hang') {
      const span = topCap.hi - topCap.lo, x = dir * (topCap.lo + span * R(rr, 0.62, 0.82)), y = topY(x);
      if (y != null) { const q = near(x, y); add({ x, y, kind: 'top', open: ang(q ? q.nx : 0, q ? q.ny : 1, dir * 0.5, 1, 0.5), w: Math.max(6, span * 0.4) }); }
    } else if (fm.shape === 'hang' && topCap) {
      const span = topCap.hi - topCap.lo, x = dir * (topCap.lo + span * R(rr, 0.55, 0.8)), y = topY(x);
      if (y != null) add({ x, y, kind: 'top', open: ang(0, 1, dir * 0.6, 1, 0.5), w: Math.max(6, span * 0.3) });
    }
    // 턱: 아래 덩이의 드러난 윗면 (단 사이 + 낮은 기둥 머리 + 앞 판)
    for (const l of (geo.ledges || []).concat(extra.ledges || [])) {
      const c = capOf(l.pts); if (!c) continue;
      const span = c.hi - c.lo, x = dir * (c.lo + span * (l.back ? 0.4 : 0.6)) * (l.back ? 1 : 1), y = topY(x) ?? l.pts[Math.floor(l.pts.length / 2)][1];
      add({ x, y, kind: 'ledge', dir: l.back ? -dir : dir, open: ang(0, 1, (l.back ? -dir : dir) * 0.8, 0.6, 0.5), w: Math.max(6, span) });
    }
    if (geo.caps) {                                // 기둥: 가장 높은 머리 밖의 머리들은 턱
      const hi = Math.max(...geo.heads);
      geo.caps.forEach((cp, i) => { if (geo.heads[i] >= hi - 1e-6) return; const c = capOf(cp); if (!c) return; const span = c.hi - c.lo, x = dir * (c.lo + span * 0.55), y = topY(x);
        if (y != null) add({ x, y, kind: 'ledge', open: ang(0, 1, dir * 0.7, 0.7, 0.5), w: Math.max(6, span) }); });
    }
    // R: 깎아 낸 어깨 턱·굴 바닥·홈 바닥 (실제로 깎인 곳)
    for (const q of geo.seats || []) add({ x: q.x, y: q.y, kind: q.kind, dir: q.dir, open: q.kind === 'ledge' ? ang(0, 1, q.dir * 0.8, 0.6, 0.5) : ang(q.dir, 0.2, q.dir, 0.6, 0.5), w: Math.max(6, q.w) });
    // 처마 밑·혀끝 밑
    for (const u of geo.unders || []) {
      const p = u.pts, e = p.reduce((m, q) => F.op(q[0]) > F.op(m[0]) === !u.back ? q : m, p[0]);
      add({ x: e[0] - (u.back ? -dir : dir) * size * 0.03, y: e[1] - H * 0.006, kind: 'under', dir: u.back ? -dir : dir, open: Math.atan2(-1, (u.back ? -dir : dir) * 0.6), w: Math.max(6, Math.abs(p[0][0] - p[p.length - 1][0])) });
    }
    for (const t of geo.tips || []) add({ x: t[0], y: t[1] - H * 0.008, kind: 'under', open: Math.atan2(-1, dir * 0.3), w: size * 0.12 });
    // 어깨: 위쪽 열린 쪽의 볼록 꺾임
    const kn = (rk.knees || []).filter(q => q.y > vb.y0 + vb.h * 0.45 && (q.nx * dir > 0.15 || q.ny > 0.4)).sort((a, b) => Math.abs(b.turn) - Math.abs(a.turn));
    for (const q of kn.slice(0, 2)) add({ x: q.x, y: q.y, kind: 'shoulder', open: ang(q.nx, q.ny, dir, 0.3, 0.4), w: size * 0.1 });
    // 홈: 열린 쪽 오목 꺾임 (아래를 보는 갈래 사이는 under 와 같이 매달림)
    for (const q of (rk.valleys || []).filter(q => q.nx * dir > 0.1 && q.y > vb.y0 + vb.h * 0.12).slice(0, 3))
      add({ x: q.x, y: q.y, kind: q.ny < -0.4 ? 'under' : 'notch', open: q.ny < -0.4 ? Math.atan2(-1, dir * 0.3) : ang(q.nx, q.ny, dir, 0.1, 0.5), w: size * 0.08 });
    // 옆면: 열린 쪽 옆변 가운데
    for (const f of fm.diag ? [0.25, 0.5, 0.75] : [0.4, 0.6]) {
      const y = vb.y0 + vb.h * f, x = rockSideAt(rk, y, dir);
      if (x != null && fm.shape !== 'lowmass') add({ x: x + dir * 2, y, kind: 'face', open: Math.atan2(0.15, dir), w: vb.h * 0.12 });
    }
    // 뒤: 홀로 선 바위 윗면의 뒤쪽 끝 (뒤 포기가 어깨 뒤에서 솟음)
    if (!F.attached && topCap && fm.shape !== 'hang') {
      const span = topCap.hi - topCap.lo, x = dir * (topCap.lo + span * R(rr, 0.12, 0.25)), y = topY(x);
      if (y != null) add({ x, y, kind: 'back', dir: -dir, open: Math.atan2(1, -dir * 0.4), w: span * 0.3 });
    }
    // 발치: 앉은 바위는 밑 열린 쪽, 잘린 바위는 화면 밑변, 뜬 바위는 밑 끝에서 0.1~0.2H 아래 허공(땅·둔덕)
    const tip = rk.tip;
    if (fm.foot === 'seated') {
      const fy = Math.max(0, rk.bb.y0), x = rockSideAt(rk, fy + Math.max(2, vb.h * 0.05), dir);
      if (x != null) add({ x: x + dir * W * 0.012, y: Math.max(H * 0.012, fy), kind: 'foot', open: Math.atan2(0.5, dir), w: vb.w * 0.25 });
    } else if (fm.foot === 'cut') {
      const x = rockSideAt(rk, H * 0.04, dir);
      if (x != null) add({ x: x + dir * W * 0.015, y: H * 0.015, kind: 'foot', open: Math.atan2(0.5, dir), w: W * 0.12 });
    }
    if (tip && (fm.foot === 'edgeFloat' || fm.foot === 'island' || fm.foot === 'hang')) {
      const dy = H * R(rr, 0.1, 0.2), y = Math.max(H * 0.02, tip[1] - dy);
      if (tip[1] - y > H * 0.04) add({ x: clamp(tip[0] + dir * W * R(rr, 0.01, 0.05), W * 0.04, W * 0.96), y, kind: 'foot', air: true, open: Math.atan2(1, dir * 0.4), w: vb.w * 0.3 });
    }
    return S;
  }
  // 곁돌: 주 바위와 같은 어휘의 작은 덩이. 열린 쪽 발치에 밑을 0.05~0.15H 덮도록 겹쳐 앞에 둠
  function formCompanions(rk, F, fm, rr, n) {
    const { W, H } = F, dir = rk.dir, vb = rk.vb, base = Math.max(0, rk.bb.y0);
    let xo = rockSideAt(rk, base + vb.h * 0.08, dir); if (xo == null) return;
    for (let k = 0; k < n; k++) {
      const big = fm.shape === 'lowmass', w = clamp(vb.w * (big ? R(rr, 0.28, 0.5) : R(rr, 0.15, 0.4)) * (k ? R(rr, 0.5, 0.8) : 1), W * 0.05, W * (big ? 0.4 : 0.3)), h = w * R(rr, 0.38, 0.7);
      const cx = clamp(xo + dir * w * R(rr, -0.15, 0.3) + dir * k * w * 0.7, w * 0.5, W - w * 0.5), y0 = base - h * R(rr, 0.05, 0.25);
      const box = { x0: cx - w / 2, x1: cx + w / 2, y0: Math.max(H * 0.004, y0), y1: Math.max(H * 0.004, y0) + h };
      const tone = rr() < 0.5 ? (rk.tone === 'pale' ? 'normal' : 'dark') : rk.tone;
      const part = buildFormPart(fm.shape === 'columns' && rr() < 0.5 ? 'slab' : 'lowmass', box, dir, tone, rk, rr, W, H);
      if (!part) continue;
      part.role = 'companion';
      rk.parts.push(part); rk.occl.push(part.pts);
    }
  }
  // 곁돌·앞 판·뒤 판·조각: 한 덩이(또는 두 단) 작은 바위
  function buildFormPart(kindP, box, dir, tone, host, rr, W, H, o = {}) {
    const spec = { kind: 'standing', box, open: dir, _part: true };
    const F = formFrame(spec, 'standing', W, H, box);
    F.k = R(rr, 0.06, 0.1);
    let geo;
    if (kindP === 'slab') {
      const head = o.head || pk(rr, { flat: 3, peak: 3, slope: 2 }), fmp = { n: 1, ratio: R(rr, 0.6, 0.95), heads: [head], grain: 'v' };
      geo = columnSet(F, fmp, rr, o.foot || 'seated', null);
    } else {
      const nT = o.tiers || 1, head = o.head || pk(rr, { round: 4, flat: 3, twin: 1 });
      const T = [{ v0: 0, v1: 1, b0: J(rr, 0.04), b1: R(rr, 0.08, 0.2), o0: 1 + J(rr, 0.04), o1: R(rr, 0.8, 0.92) }];
      geo = tierStack(F, T, head, o.foot || 'seated', null, rr);
    }
    const fm = { shape: kindP === 'slab' ? 'columns' : 'lowmass', part: true, foot: o.foot || 'seated', tail: null, grain: 'v', ink: (host && host.form && host.form.ink) || 'normal' };
    const part = formRock(geo, F, kindP, 'standing', fm, spec, rr, tone);
    if (host && host.brush) { const hb = host.brush; Object.assign(part.brush, { line: hb.line, moss: hb.moss === 'blot' ? 'saw' : hb.moss, lineK: hb.lineK * R(rr, 0.85, 1.05) }); part.brush.mossN = Math.round(part.brush.mossN * 0.4); }
    part.seams = []; part._seamInfo = []; part.folds = rr() < 0.4 ? foldLines(part, 1, rr, W, H) : []; part.holes = [];
    part.anchors = { dir, top: null, ledges: [], foot: null, under: [], sites: [] };
    part.topCap = geo.topCap || (geo.caps && geo.caps[0]);
    return part;
  }

  function buildForm(spec, r, W, H) {
    const rr = typeof spec.rng === 'function' ? spec.rng : r;
    const f = typeof spec.form === 'string' ? { shape: spec.form } : Object.assign({}, spec.form);
    const shape = FORM_KINDS[f.shape] ? f.shape : 'lowmass';
    let kind = FORM_KINDS[shape].includes(spec.kind) ? spec.kind : FORM_KINDS[shape][0];
    const b0 = spec.box || { x0: W * 0.3, x1: W * 0.7, y0: 0, y1: H * 0.45 };
    const box = { x0: Math.min(b0.x0, b0.x1), x1: Math.max(b0.x0, b0.x1), y0: Math.min(b0.y0, b0.y1), y1: Math.max(b0.y0, b0.y1) };
    if (box.x1 - box.x0 < 6) box.x1 = box.x0 + 6;
    if (box.y1 - box.y0 < 6) box.y1 = box.y0 + 6;
    let F = formFrame(spec, kind, W, H, box);
    const fm = formParams(shape, f, kind, F, spec, rr);
    // 사선 능선(B2): 띠 폭을 1.4배로 (평행한 가는 두 줄이 아니라 폭 있는 벽)
    if (false && shape === 'band' && fm.diag && F.attached) {   // (정정: F 는 거의 선. 폭을 넓히지 않음)
      const w = box.x1 - box.x0; if (F.gdir > 0) box.x1 = Math.min(F.W * 0.6, box.x0 + w * 1.4); else box.x0 = Math.max(F.W * 0.4, box.x1 - w * 1.4);
      F = formFrame(spec, kind, W, H, box);
    }
    // 잘린 밑: 상자 밑을 화면 밖으로 (높이 0.8H 를 넘는 바위는 cut 이 기본)
    if (fm.foot === 'cut' && box.y0 > -F.pad * 0.5) { box.y0 = -F.pad; F = formFrame(spec, kind, W, H, box); }
    if (fm.foot === 'seated' && box.y0 < H * 0.004) { box.y0 = H * 0.004; F = formFrame(spec, kind, W, H, box); }
    const kk = R(rr, 0.05, 0.09); F.k = kk;
    const tone = spec.tone === 'pale' || spec.tone === 'dark' ? spec.tone : 'normal';
    const ys = (spec.ledges || []).map(Number).filter(Number.isFinite);
    const toV = y => (y - F.box.y0) / F.bh;
    let geo, extra = { ledges: [] };
    if (shape === 'columns') {
      F.tanL = Math.tan((fm.lean || 0) * Math.PI / 180) * (F.attached ? 0 : 1);
      fm.heads = []; for (let i = 0; i < fm.n; i++) fm.heads.push(pk(rr, i === fm.n - 1 ? { flat: 3, slope: 3, peak: 4 } : { flat: 5, slope: 3, peak: 2 }));
      geo = columnSet(F, fm, rr, fm.foot, fm.tail);
    } else if (shape === 'hang') {
      if (fm.entry === 'side' && !F.attached) { F = formFrame(Object.assign({}, spec, { edge: F.topAttach || (box.x0 + box.x1 < W ? 'left' : 'right') }), 'ledge', W, H, box); F.k = kk; kind = 'ledge'; }
      fm.tail = fm.tail || 'point';
      geo = hangSet(F, fm, rr);
    } else {
      // 단 쌓기 형태 (bridge · band · headstem · lowmass)
      let T = [];
      if (shape === 'bridge' || shape === 'band') {
        const nT = shape === 'band' && ys.length ? clamp(ys.length + 1, 2, 4) : fm.tiers;
        const oBot = fm.ratio <= 1 ? 1 : 1 / fm.ratio, oTop = oBot * fm.ratio;
        let cuts = ys.map(toV).filter(v => v > 0.12 && v < 0.9).sort((a, b) => a - b);
        if (shape === 'bridge' || cuts.length !== nT - 1) { cuts = []; for (let j = 1; j < nT; j++) cuts.push((j + J(rr, 0.15)) / nT); }
        const vs = [0].concat(cuts, [1]);
        let o = oBot;
        for (let j = 0; j < nT; j++) {
          const v0 = vs[j], v1 = vs[j + 1], oa = lerp(oBot, oTop, v0), ob = lerp(oBot, oTop, v1);
          const shift = j ? (shape === 'bridge' && fm.head === 'plate' && j === nT - 1 ? -R(rr, 0.08, 0.2) : fm.diag ? R(rr, 0.2, 0.36) : R(rr, 0.1, 0.3)) : 0;
          o = j ? clamp(o - shift, 0.3, 1.25) : oa;
          T.push({ v0, v1, b0: 0, b1: 0, o0: j ? o : oa, o1: j ? clamp(o - (oa - ob), 0.25, 1.25) : ob, dO: j < nT - 1 ? F.bh * R(rr, 0, 0.03) : 0 });
          o = T[j].o1;
        }
      } else if (shape === 'headstem') {
        // R2: 머리는 위 0.25~0.4. 키 큰 바위(≥0.7H)는 줄기를 두 덩이로 (이음 자리에서 허리가 한 번 잘록, 위 덩이는 조금 비껴 섬)
        const vc = fm.head === 'mushroom' ? R(rr, 0.6, 0.72) : R(rr, 0.6, 0.75), ws = Math.max(F.bh > 0.7 * H ? 0.66 : 0.62, clamp(0.22 * F.bh / F.bw, 0, 0.95), 1 / fm.ratio);   // 키 큰 줄기는 머리의 0.66 이상, 가는 상자는 줄기 폭/높이 약 0.2 이상
        // R5 (사용자 첨부 6: 넓은 머리 아래 실처럼 가는 줄기 "말이 안 된다"): 줄기는 상자 폭의 0.62 이상, 목(줄기 위끝)도 0.6 이상
        F.tanL = Math.tan((fm.lean || 0) * Math.PI / 180);
        const sb = fm.head === 'mushroom' ? 0.5 - ws / 2 + J(rr, 0.06) : R(rr, 0.02, 0.15), flare = fm.foot === 'seated' ? R(rr, 1.0, 1.2) : 1;
        const neck = Math.min(1, Math.max(R(rr, 0.82, 0.95), 0.6 / ws)), split = F.bh > 0.7 * H;
        const vm = split ? vc * R(rr, 0.42, 0.6) : vc;
        T.push({ v0: 0, v1: vm, b0: sb - ws * (flare - 1) / 2, o0: sb + ws * (1 + (flare - 1) / 2), b1: sb + ws * (1 - neck) / 2, o1: sb + ws * (1 + neck) / 2 });
        if (split) {
          const w2 = Math.max(0.6, ws * R(rr, 0.86, 0.98)), dx = J(rr, 0.05), b0 = sb + (ws - w2) / 2 + dx - ws * R(rr, 0, 0.05), n2 = Math.min(1, Math.max(R(rr, 0.86, 0.96), 0.6 / w2));
          T.push({ v0: vm, v1: vc, b0, o0: b0 + w2 * R(rr, 1.0, 1.06), b1: b0 + w2 * (1 - n2) / 2 + J(rr, 0.02), o1: b0 + w2 * (1 + n2) / 2 + J(rr, 0.02) });
        }
        fm.tiers = T.length + 1;
        T.push({ v0: vc, v1: 1, b0: fm.head === 'mushroom' ? R(rr, 0, 0.08) : sb - R(rr, 0, 0.06), o0: R(rr, 0.92, 1), b1: fm.head === 'mushroom' ? R(rr, 0.05, 0.15) : sb + R(rr, 0, 0.05), o1: R(rr, 0.85, 1) });
      } else {   // lowmass
        F.tanL = Math.tan((fm.lean || 0) * Math.PI / 180);
        const nT = fm.tiers, vs = [0]; for (let j = 1; j < nT; j++) vs.push((j + J(rr, 0.2)) / nT * R(rr, 0.85, 1)); vs.push(1);
        const wAt = v => 1 - (1 - fm.ratio) * v;
        let c = 0.5;
        for (let j = 0; j < nT; j++) {
          const v0 = vs[j], v1 = vs[j + 1];
          if (j) c += J(rr, 0.16);
          const tbl = fm.head === 'table' && j === nT - 1 ? R(rr, 1.08, 1.2) / wAt(v0) : 1;
          const nw = j ? R(rr, 0.66, 0.82) : 1, w0 = wAt(v0) * nw * tbl, w1 = wAt(v1) * nw * (tbl > 1 ? 1.12 : 1);
          T.push({ v0, v1, b0: c - w0 / 2, o0: c + w0 / 2, b1: c - w1 / 2 + J(rr, 0.03), o1: c + w1 / 2 + J(rr, 0.03) });
        }
      }
      const head = shape === 'lowmass' ? (fm.head === 'table' ? 'round' : fm.head) : fm.head;
      if (shape === 'bridge' && fm.gap) {          // 조각 사슬: 단을 떼어 놓은 조각 2~3개 (각자 떠 있는 밑)
        const gapV = fm.gap * H / F.bh, frags = [];
        for (let j = 0; j < T.length; j++) {
          const t = Object.assign({}, T[j]); t.v0 = j ? t.v0 + gapV / 2 : t.v0; t.v1 = j < T.length - 1 ? t.v1 - gapV / 2 : t.v1; t.dO = 0;
          if (t.v1 - t.v0 < 0.08) continue;
          frags.push(tierStack(F, [t], j === T.length - 1 ? head : pk(rr, { flat: 3, horn: 2, plate: 2 }), 'edgeFloat', j === 0 ? fm.tail : pk(rr, { point: 1, fade: 1 }), rr));
        }
        geo = frags.pop();
        extra.frags = frags;
      } else geo = tierStack(F, T, head, fm.foot, fm.tail, rr);
      if (shape === 'band' && fm.diag) {
        const yT = F.Y(1), tl = Math.tan(Math.min(60, Math.abs(fm.lean)) * Math.PI / 180), seen = new Set();
        const mv = q => { if (!q || seen.has(q)) return; seen.add(q); q[0] += F.dir * tl * Math.max(0, yT - q[1]); };
        const all = l => { for (const q of l || []) mv(q); };
        for (const m of geo.masses) { all(m.pts); all(m.topPts); }
        for (const x of (geo.seams || []).concat(geo.ledges || [], geo.unders || [])) all(x.pts);
        all(geo.topCap);
      }
    }
    // B2: 서 있는 바위(붙지 않은 lowmass·headstem·columns)는 덩이를 휘고 외피를 깎음
    if (!F.attached && (kind === 'standing' || kind === 'low') && (shape === 'lowmass' || shape === 'headstem' || shape === 'columns')) {
      warpStanding(geo, F, fm, rr); geo.carve = O => carveCuts(O, F, fm, rr);
    }
    const rk = formRock(geo, F, shape, kind, fm, spec, rr, tone);
    if (fm.diag) {                                 // 사선 능선(B2): 결·면 획은 비탈을 따라, 면은 열린 쪽(윗변)이 짙게
      const tl = Math.tan(Math.min(60, Math.abs(fm.lean)) * Math.PI / 180);
      rk.axis = Math.atan2(-1, F.dir * tl);
      rk.brush.mossN = Math.max(rk.brush.mossN, Math.round(R(rr, 14, 26)));
      if (rk.brush.moss === 'none' || rk.brush.moss === 'blot') rk.brush.moss = 'saw';
    }
    // 접힘선: fold 짓기는 골에서 1~3줄, 덩이 짓기는 자른 선이 곧 안쪽 선이라 0~1줄. 깎은 바위는 골에서 2~3줄
    rk.folds = foldLines(rk, rk.carved ? Math.round(R(rr, 2, 3.4)) : fm.build === 'fold' ? Math.round(R(rr, 1, 3.4)) : rr() < 0.4 ? 1 : 0, rr, W, H);
    rk.seams = rk.seams.concat([]);
    // 구멍: 약 15% (덩이·접힘 짓기), 매달림은 드묾. 깊은 오목이 없는 큰 깎은 바위(≥0.45H)는 큰 구멍 하나를 꼭
    const bigHole = rk.carved && geo.big && !rk.bays.length;
    rk.holes = bigHole ? holesOf(rk, geo, rr, W, H, true) : rr() < (shape === 'hang' ? 0.05 : shape === 'columns' ? 0.25 : 0.13) ? holesOf(rk, geo, rr, W, H) : [];
    rk.brush.holes = rk.holes.length;
    rk.holePolys = rk.holes.map(h => { const q = []; for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; q.push([h.x + Math.cos(a) * h.rad * 1.0, h.y + Math.sin(a) * h.rad * 0.72]); } return q; });
    rk.unders = (geo.unders || []).map(u => u.pts);
    // 밑 끝 (화면 안 가장 낮은 점)
    // R4: 테두리에서 내민 다리(edgeFloat)는 밑이 테두리 쪽으로 내려가므로, 밑 끝은 열린 쪽 절반에서 (꼬리·발치 자리가 테두리에 붙지 않게)
    const openHalf = F.attached && fm.foot === 'edgeFloat' ? q => F.op(q[0]) >= F.op(lerp(F.edgeX, F.openX, 0.45)) : () => true;
    let tip = null; for (const q of rk.pts) if (q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H && openHalf(q) && (!tip || q[1] < tip[1])) tip = q;
    rk.tip = tip ? [tip[0], tip[1]] : null;
    // 깊이 방향 판: 기둥 다발의 앞 판(아래·열린 쪽, 턱) · 뒤의 옅은 판
    if (shape === 'columns') {
      const want = ys.filter(y => y > F.box.y0 + 0.08 * H && y < F.Y(Math.min(...geo.vt)) - 0.06 * H);
      if (fm.arrange === 'depth' || want.length) {
        const i = fm.n - 1, L = geo.lines[i], Rl = geo.lines[i + 1], yTop = want.length ? want[0] : F.Y(geo.vt[i] * R(rr, 0.35, 0.6));
        let xa = L.rp.pts[0][0], xb = Rl.rp.pts[0][0], w = Math.abs(xb - xa) * R(rr, 0.8, 1.3), cx = lerp(xa, xb, R(rr, 0.55, 0.85));
        // R5 (C5 요청 1b: 테두리에 붙은 기둥의 앞 판이 열린 쪽 밖으로 비어져 나가 종이 틈 너머 떨어진 선 기둥처럼 보임): 붙은 기둥은 앞 판을
        //  주 바위 밑 폭 안쪽에 두어(열린 쪽 끝은 주 바위 끝에서 판 폭의 0.1 안) 앞뒤로 겹쳐 읽히게. 뽑기 수 그대로
        if (F.attached) { const oE = F.op(xb), wMax = Math.abs(xb - xa) * 1.05; w = Math.min(w, wMax); const lim = oE - w * 0.4; if (F.op(cx) > lim) cx = F.dir * lim; }
        const bx = { x0: clamp(cx - w / 2, 0, W), x1: clamp(cx + w / 2, 0, W), y0: Math.max(fm.foot === 'cut' ? -F.pad : H * 0.004, F.box.y0), y1: yTop };
        if (bx.x1 - bx.x0 > 8 && bx.y1 - Math.max(0, bx.y0) > H * 0.05) {
          const fr = buildFormPart('slab', bx, rk.dir, rr() < 0.4 ? 'dark' : rk.tone, rk, rr, W, H, { foot: fm.foot === 'cut' ? 'cut' : 'seated', head: pk(rr, { flat: 3, peak: 2, slope: 2 }) });
          if (fr) { fr.role = 'layer'; rk.parts.push(fr); rk.occl.push(fr.pts); extra.ledges.push({ pts: fr.topCap || [] }); }
        }
      }
      if (!F.attached && rr() < 0.3) {
        const w = F.bw * R(rr, 0.35, 0.6), cx = F.X(R(rr, 0.1, 0.35), 0) - rk.dir * F.bw * R(rr, 0.05, 0.2);
        const hTop = F.Y(1) + H * J(rr, 0.04);
        const bx = { x0: clamp(cx - w / 2, 0, W), x1: clamp(cx + w / 2, 0, W), y0: Math.max(F.box.y0, fm.foot === 'cut' ? -F.pad : H * 0.004), y1: Math.min(H * 0.98, hTop) };
        if (bx.x1 - bx.x0 > 8) {
          const bp = buildFormPart('slab', bx, rk.dir, 'pale', rk, rr, W, H, { foot: fm.foot === 'cut' ? 'cut' : 'seated' });
          if (bp) { bp.role = 'back'; bp.occl = [rk.pts]; rk.parts.unshift(bp); }
        }
      }
    }
    // 조각 사슬의 아래 조각들 (같은 어휘, 떨어져 있음)
    for (const g of extra.frags || []) {
      const fr = formRock(g, F, 'bridge', kind, Object.assign({}, fm, { part: true }), spec, rr, rk.tone);
      Object.assign(fr.brush, { line: rk.brush.line, moss: rk.brush.moss, face: rk.brush.face });
      fr.folds = []; fr.holes = []; fr.unders = (g.unders || []).map(u => u.pts);
      let t2 = null; for (const q of fr.pts) if (q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H && (!t2 || q[1] < t2[1])) t2 = q;
      fr.tip = t2; fr.role = 'chain'; fr.anchors = { dir: rk.dir, top: null, ledges: [], foot: null, under: [], sites: [] };
      rk.parts.push(fr); extra.ledges.push({ pts: g.topCap });
      if (t2 && (!rk.tip || t2[1] < rk.tip[1])) rk.tip = [t2[0], t2[1]];
    }
    // 곁돌 (열린 쪽 발치): 앉은 바위에만. spec.companions 가 있으면 그 수
    let nc = spec.companions;
    if (nc == null) nc = fm.foot === 'seated' ? (shape === 'lowmass' ? (rr() < 0.75 ? +pk(rr, { 1: 3, 2: 2 }) : 0) : (rr() < 0.5 ? 1 : 0)) : 0;
    if (fm.foot !== 'seated' && fm.foot !== 'island') nc = 0;
    if (nc > 0) formCompanions(rk, F, fm, rr, clamp(Math.round(nc), 0, 3));
    fm.companions = rk.parts.filter(p => p.role === 'companion').length;
    // 받침 자리
    rk.samples = cornersOf(rk, W, H).samples;
    const sites = sitesOf(rk, geo, F, fm, rr, extra);
    delete rk.samples;
    const pick = k => sites.filter(s => s.kind === k);
    const topS = pick('top')[0] || null;
    const ledgeS = pick('ledge').concat(pick('notch'));
    let ledges;
    if (ys.length) ledges = ys.map(y => { let b = null; for (const s of ledgeS.concat(pick('shoulder'), pick('face'))) if (!b || Math.abs(s.y - y) < Math.abs(b.y - y)) b = s; return b && Math.abs(b.y - y) < 0.1 * H ? { x: b.x, y: b.y, dir: b.dir } : null; }).filter(Boolean);
    else ledges = ledgeS.map(s => ({ x: s.x, y: s.y, dir: s.dir }));
    const footS = pick('foot')[0];
    rk.anchors = { dir: rk.dir, top: topS ? { x: topS.x, y: topS.y } : null, ledges, foot: footS ? { x: footS.x, y: footS.y, dir: footS.dir } : null,
      under: pick('under').map(s => ({ x: s.x, y: s.y, dir: s.dir })), sites };
    rk.ledgeRecs = [];
    rk.form = Object.assign({}, fm, { heads: undefined });
    delete rk.form.heads;
    // 같은 그림의 다른 바위와 겹치면 앞 돌이 가림 (기존 약속)
    const ref = spec.ref;
    if (ref && ref.pts && ref.bb) {
      const ov = !(rk.bb.x1 < ref.bb.x0 || rk.bb.x0 > ref.bb.x1 || rk.bb.y1 < ref.bb.y0 || rk.bb.y0 > ref.bb.y1);
      if (ov) { const meBack = tone === 'pale' && ref.tone !== 'pale', refBack = ref.tone === 'pale' && tone !== 'pale';
        const front = meBack ? ref : refBack ? rk : (rk.bb.y0 <= ref.bb.y0 ? rk : ref), back = front === rk ? ref : rk; (back.occl = back.occl || []).push(front.pts); }
      if (spec.pair === 'unify' && ref.brush) Object.assign(rk.brush, { line: ref.brush.line || rk.brush.line, moss: ref.brush.moss, face: ref.brush.face === 'dark' && tone === 'pale' ? 'graded' : ref.brush.face });
    }
    return rk;
  }
  // 밑 규칙 (S3): 테두리에도 땅에도 닿지 않으면서 밑 처리도 없으면 안 됨. form 이 없는 바위는 화면 끝·밑변에 닿는지로만
  function footOk(rk, W, H) {
    if (!rk || !rk.bb) return false;
    const b = rk.bb, e = 0.012, edge = b.x0 <= W * e || b.x1 >= W * (1 - e) || b.y1 >= H * (1 - e), ground = b.y0 <= H * 0.06;
    if (edge || ground) return true;
    const f = rk.form; if (!f) return false;
    if (f.foot === 'seated' || f.foot === 'cut') return true;
    return !!f.tail || (rk.parts || []).some(p => p.role === 'companion');
  }

  // ── R: 사선 능선(F) 아래의 땅·바위 덩어리감 (묵란도십곡병 _06·_07) ──
  // 능선 윤곽선 안쪽(아래)으로: 비탈을 따라 내리긋는 짧은 마른 준(皴) 무리 · 능선을 따라 흐려지는 옅은 바림 띠 · 흩어진 점.
  // 모두 스텐실 안(fill)이라 바위 밖으로 나가지 않고, 면을 채우지 않음 (띠 폭은 능선에서 잰 바위 두께의 약 0.1~0.7)
  function diagTexture(C, rk, fill, out, HV) {
    const { g, r, dk, lw, d0, H } = C, P = rk.pts, dir = rk.dir;
    const ax = Math.cos(rk.axis), ay = Math.sin(rk.axis);                 // 비탈 아래 방향
    const ridge = [];
    for (const run of g.runs) for (let k = 0; k < run.m; k++) { const i = run.idx[k]; if (g.ny[i] > 0.2 && g.nx[i] * dir > -0.2) ridge.push(i); }
    if (ridge.length < 3) return;
    // 능선을 따라 일정 간격으로 (간격 약 0.035H), 점마다 안쪽 두께 T
    const sp = Math.max(6, H * 0.035), S = [];
    let acc = sp * 0.5;
    for (let k = 1; k < ridge.length; k++) {
      const a = P[ridge[k - 1]], b = P[ridge[k]], l = dist(a, b);
      if (l > sp * 3) { acc = sp * 0.5; continue; }
      acc += l; if (acc < sp) continue; acc = 0;
      const i = ridge[k], nx = -g.nx[i], ny = -g.ny[i], step = Math.max(2, H * 0.004);
      let T = lw * 2; while (T < H * 0.25 && C.inside(b[0] + nx * T, b[1] + ny * T)) T += step;
      if (T < lw * 4) continue;
      S.push({ x: b[0], y: b[1], nx, ny, T: Math.min(T, H * 0.18) });
    }
    if (S.length < 2) return;
    // 1) 바림 띠: 능선에서 조금 들어와 능선을 따라 1~2 조각 (옅고 마름)
    for (let k = 0, n = S.length > 8 && r() < 0.6 ? 2 : 1; k < n; k++) {
      const a = Math.floor(R(r, 0, 0.35) * S.length), b = Math.min(S.length, a + Math.max(3, Math.floor(S.length * R(r, 0.45, 0.85))));
      const off = R(r, 0.2, 0.35), path = S.slice(a, b).map(q => [q.x + q.nx * q.T * off, q.y + q.ny * q.T * off]).filter(q => C.inside(q[0], q[1]));
      if (path.length < 3) continue;
      const Tm = S.slice(a, b).reduce((m, q) => m + q.T, 0) / (b - a);
      const st = pathOf(C, path, { side: true, maxW: Tm * R(r, 0.5, 0.8), dark: dk(R(r, 0.13, 0.22) * (HV ? 1.5 : 1)), load: 0.9, drain: R(r, 0.8, 1.05), dry: R(r, 0.35, 0.55), pool: 0.06, bristle: R(r, 3, 4.5) }, 3);
      if (st) fill.push(st);
    }
    // 2) 준: 능선 밑에서 비탈을 따라 안쪽으로 비스듬히 내리긋는 짧은 마른 측필 2~4획 무리 (능선 점의 약 55%)
    // R3 (붓터치가 너무 많음): 무리마다 첫 획(큰 결)은 두고 나머지는 약 35% 만 남김. 거르기는 따로 뽑은 난수라 r 의 흐름(뒤 획들)은 그대로
    const rs = mulb(((rk.pseed || 7) * 104723 + 911) | 0);
    for (const q of S) {
      if (r() > (HV ? 0.75 : 0.6)) continue;
      const m = Math.round(R(r, 2, 5.4)), a0 = Math.atan2(ay * 0.9 + q.ny * 0.28, ax * 0.9 + q.nx * 0.28), drop = rs() < 0.3;   // 무리 셋 중 하나쯤은 통째로 비움
      for (let j = 0; j < m; j++) {
        const t = R(r, 0.05, 0.5), x = q.x + q.nx * (lw * 1.2 + q.T * t) + ax * J(r, q.T * 0.3), y = q.y + q.ny * (lw * 1.2 + q.T * t) + ay * J(r, q.T * 0.3);
        if (!C.inside(x, y)) continue;
        const L = Math.min(q.T * R(r, 0.7, 1.4), H * R(r, 0.05, 0.12)), a = a0 + J(r, 0.15);
        const keep = !drop && (j === 0 || rs() < 0.35);
        (keep ? fill : []).push(C.st({ side: true, bx: x, by: y, th0: a, Th: J(r, 0.1), L, maxW: clamp(q.T * R(r, 0.05, 0.09), lw * 0.9, H * 0.016), dark: dk(R(r, 0.18, 0.36) * (1 - t * 0.5) * (HV ? 1.35 : 1)), load: 0.9, drain: R(r, 0.8, 1.05), dry: R(r, 0.55, 0.85), pool: 0.04, bristle: R(r, 3, 5) }));
      }
    }
    // 3) 점: 능선 밑 띠 안에 흩어진 납작한 점 (능선 위 태점과 따로)
    for (let k = 0, n = Math.round(R(r, 8, 16) * (HV ? 1.5 : 1)); k < n; k++) {
      const q = S[Math.floor(r() * S.length)], t = R(r, 0.12, 0.6), x = q.x + q.nx * q.T * t + ax * J(r, q.T * 0.3), y = q.y + q.ny * q.T * t + ay * J(r, q.T * 0.3);
      if (!C.inside(x, y)) continue;
      const dt = dotFlat(C, x, y, d0 * R(r, 0.55, 1.05), rk.axis + J(r, 0.5), dk(R(r, 0.45, 0.8) * (1 - t * 0.4)));
      if (rs() < 0.5) out.push(dt);                                        // R3: 점도 절반만
    }
  }

  // ── R2: 사선 능선(F) 아래 비탈 몸통 (묵란도십곡병 _05·_06·_07) ──
  // 능선 띠 밖, 능선 아래에서 화면 아래·옆 테두리까지. 레퍼런스: 능선과 거의 나란한 옅은 겹 덩이 윤곽 2~3줄(끊기고, 위 끝은 능선 쪽으로 모임),
  // 그 밑에 매달린 마른 측필 결 무리(비탈 방향과 능선 수직 사이), 겹 윤곽을 따라 작은 태점, 아래(깊이)로 갈수록 옅고 성김. 사이사이 흰 바탕을 남김.
  // 스텐실 밖(out) 획이라 직접 화면·능선 아래로 자름. 난수는 따로 (능선·태점 등 기존 획은 그대로)
  function slopeBody(C, rk, HV, LT) {
    const { g, W, H, lw, d0, dk } = C, P = rk.pts, dir = rk.dir;
    const r = mulb(((rk.pseed || 7) * 7919 + 4243) | 0);
    const ax = Math.cos(rk.axis), ay = Math.sin(rk.axis);                // 비탈 아래 방향 (능선을 따라 내려감)
    let nO = [-ay, ax]; if (nO[1] < 0) nO = [ay, -ax];                    // 능선 위(열린 쪽) 법선
    const nI = [-nO[0], -nO[1]];                                           // 능선 아래(몸통 쪽)
    // 능선: 열린 윗변 점을 비탈 방향으로 사영해 칸마다 가장 높은 점
    const cand = [];
    for (let i = 0; i < g.n; i++) if (g.vis[i] && g.ny[i] > 0.2 && g.nx[i] * dir > -0.2) cand.push(P[i]);
    if (cand.length < 4) return [];
    const sOf = q => q[0] * ax + q[1] * ay, hOf = q => q[0] * nO[0] + q[1] * nO[1];
    let s0 = 1e9, s1 = -1e9; for (const q of cand) { const s = sOf(q); s0 = Math.min(s0, s); s1 = Math.max(s1, s); }
    const NB = 28, bins = new Array(NB).fill(null);
    for (const q of cand) { const b = clamp(Math.floor((sOf(q) - s0) / Math.max(1, s1 - s0) * NB), 0, NB - 1); if (!bins[b] || hOf(q) > hOf(bins[b])) bins[b] = q; }
    let ridge = bins.filter(Boolean).map(q => [q[0], q[1]]);
    if (ridge.length < 5) return [];
    ridge = ridge.map((q, k) => { const a = ridge[Math.max(0, k - 1)], b = ridge[Math.min(ridge.length - 1, k + 1)]; return [(a[0] + q[0] * 2 + b[0]) / 4, (a[1] + q[1] * 2 + b[1]) / 4]; });
    const inScr = (x, y, m = 1) => x > m && x < W - m && y > m && y < H - m;
    // 능선 점마다: 띠 두께 T(바위 다각형 안) · 화면 테두리까지 거리 D
    const step = Math.max(2, H * 0.005);
    const S = ridge.map(q => {
      let T = lw; while (T < H * 0.3 && C.inside(q[0] + nI[0] * T, q[1] + nI[1] * T)) T += step;
      let D = T; while (D < H * 0.62 && inScr(q[0] + nI[0] * D, q[1] + nI[1] * D, 0)) D += step * 2;
      return { x: q[0], y: q[1], T, D: Math.min(D, H * 0.6) };
    });
    const out = [], dens = LT ? 0.6 : HV ? 1.15 : 1, dkK = HV ? 1.3 : LT ? 0.7 : 1;
    // 겹 윤곽 줄: 깊이 비율 f (띠 밑에서 테두리까지 사이). 위 끝(능선 시작 쪽)은 능선으로 모임
    const nF = HV ? 3 : r() < 0.55 ? 2 : 3, fr = nF === 2 ? [R(r, 0.28, 0.4), R(r, 0.6, 0.72)] : [R(r, 0.22, 0.3), R(r, 0.46, 0.56), R(r, 0.7, 0.8)];
    const folds = [];                                                      // [{k, pts:[{x,y,u,d,gap}]}]
    for (let k = 0; k < nF; k++) {
      const len = k === 0 ? R(r, 0.7, 1) : R(r, 0.45, 0.85) * (1 - k * 0.12), a = Math.floor((1 - len) * (S.length - 1)), ph = r() * TAU, wl = R(r, 1, 2.2), amp = R(r, 0.1, 0.22);
      const pts = [];
      for (let j = a; j < S.length; j++) {
        const q = S[j], u = (j - a) / Math.max(1, S.length - 1 - a), base = q.T * 1.15, room = Math.max(0, q.D - base);
        if (room < H * 0.03) continue;
        const merge = 0.45 + 0.55 * Math.min(1, u / 0.35);                 // 위 끝: 능선 쪽으로 모임
        const d = base + room * fr[k] * merge * (1 + amp * Math.sin(u * wl * TAU + ph)) + J(r, H * 0.004);
        const x = q.x + nI[0] * d, y = q.y + nI[1] * d;
        if (inScr(x, y, 2) && !C.inside(x, y)) pts.push({ x, y, u, d, gap: room * (k + 1 < nF ? fr[k + 1] - fr[k] : 1 - fr[k]) * merge });
      }
      if (pts.length >= 3) folds.push({ k, pts });
    }
    const fk = k => Math.max(0.35, 1 - 0.25 * k);                          // 깊을수록 옅게
    // 1) 바림 띠: 겹 윤곽 바로 밑을 따라 넓고 옅은 마른 측필 (깊을수록 옅음). 띠 밑(0번 구역)에도 하나
    const zone0 = S.filter(q => q.D - q.T > H * 0.05).map(q => ({ x: q.x + nI[0] * q.T * 1.05, y: q.y + nI[1] * q.T * 1.05, gap: (q.D - q.T) * (folds.length ? fr[0] : 0.5) }));
    const bands = [{ k: -0.5, pts: zone0 }].concat(folds.map(f => ({ k: f.k + 0.5, pts: f.pts })));
    // R3 (사용자 2026-11-28: 붓터치가 너무 많아 지저분함): 바림 띠는 띠 밑과 첫 겹 윤곽 둘만, 그것도 가끔 거름
    for (const b of bands) {
      if (b.pts.length < 3 || b.k > 1 || r() > 0.7) continue;
      const a = Math.floor(R(r, 0, 0.3) * b.pts.length), e = Math.min(b.pts.length, a + Math.max(3, Math.floor(b.pts.length * R(r, 0.4, 0.75))));
      const seg = b.pts.slice(a, e), gm = seg.reduce((m, q) => m + q.gap, 0) / seg.length, off = R(r, 0.15, 0.3);
      const path = seg.map(q => [q.x + nI[0] * gm * off, q.y + nI[1] * gm * off]).filter(q => inScr(q[0], q[1], 2));
      if (path.length < 3) continue;
      const st = pathOf(C, path, { side: true, maxW: clamp(gm * R(r, 0.35, 0.6), lw * 2, H * 0.05), dark: dk(R(r, 0.08, 0.14) * fk(b.k) * dkK), load: 0.9, drain: R(r, 0.85, 1.1), dry: R(r, 0.45, 0.65), pool: 0.04, bristle: R(r, 3, 4.5) }, 3);
      if (st) out.push(st);
    }
    // 2) 결 무리: 겹 윤곽(과 띠 밑)에 매달려 비탈 아래로 비스듬히 내리긋는 넓은 마른 측필 1~3획 (붓털이 갈라져 흰 결이 남는 비백)
    // R3: 획 수를 약 45% 로. 띠마다 큰 결 무리 하나(3~4획) + 작은 무리 몇(1~2획, 짧고 옅음). 흰 구간은 띠마다 둘(합 45~70%)
    for (const b of bands) {
      const pts = b.pts; if (pts.length < 2) continue;
      const nC = Math.max(1, Math.round(pts.length * R(r, 0.06, 0.09) * dens * (b.k < 0 ? 1.1 : fk(b.k))));
      const v0 = r() * 0.7, vw = R(r, 0.25, 0.4), v1 = (v0 + vw + R(r, 0.12, 0.3)) % 1, vw1 = R(r, 0.15, 0.3);   // 흰 바탕으로 남기는 구간 둘
      const big = Math.floor(r() * nC);                                    // 띠마다 큰 무리 하나 (위계)
      for (let c = 0; c < nC; c++) {
        const ui = r(); if ((ui > v0 && ui < v0 + vw) || (ui > v1 && ui < v1 + vw1)) continue;
        const isBig = c === big, q = pts[Math.floor(ui * pts.length)], w = R(r, 0.5, 0.9), vx = ax * w + nI[0] * (1 - w), vy = ay * w + nI[1] * (1 - w), a0 = Math.atan2(vy, vx);
        const m = isBig ? Math.round(R(r, 2.6, 4.4)) : Math.round(R(r, 0.8, 2.4)), sp = R(r, 0.01, 0.02) * H, fan = R(r, 0.04, 0.1), bend = J(r, 0.15), kS = isBig ? 1 : R(r, 0.45, 0.7);
        for (let j = 0; j < m; j++) {
          const t = R(r, 0.02, 0.35), dd = lw * 1.5 + q.gap * t, al = (j - (m - 1) / 2) * sp + J(r, sp * 0.3);     // 무리는 능선 방향으로 늘어섬
          const px = q.x + nI[0] * dd + ax * al, py = q.y + nI[1] * dd + ay * al;
          if (!inScr(px, py, 3) || C.inside(px, py)) continue;
          let L = H * R(r, 0.09, 0.19) * kS * (b.k < 0 ? 1 : fk(b.k) * 0.4 + 0.6) * (1 - t * 0.3) * R(r, 0.75, 1.1);
          const a = a0 + (j - (m - 1) / 2) * fan + J(r, 0.05);
          while (L > H * 0.03 && !inScr(px + Math.cos(a) * L, py + Math.sin(a) * L, 2)) L *= 0.8;
          if (L <= H * 0.03) continue;
          out.push(C.st({ side: true, bx: px, by: py, th0: a, Th: bend + J(r, 0.05), L, maxW: clamp(H * R(r, 0.011, 0.024) * (isBig ? 1.1 : 0.75), lw * 1.5, H * 0.03), dark: dk(R(r, 0.26, 0.42) * (isBig ? 1.08 : 0.8) * (b.k < 0 ? 1 : fk(b.k)) * (1 - t * 0.3) * dkK), load: R(r, 0.8, 0.95), drain: R(r, 0.7, 0.9), dry: R(r, 0.7, 0.88), pool: 0.03, bristle: R(r, 1.8, 2.6) }));
        }
      }
    }
    // 3) 겹 윤곽 선: 끊기는 옅은 마른 선 2~3 조각 (위 끝에서 시작해 아래로)
    for (const f of folds) {
      const pts = f.pts.map(q => [q.x, q.y]), n = pts.length, pieces = n > 10 ? (r() < 0.5 ? 2 : 3) : 1;
      for (let p = 0; p < pieces; p++) {
        if (p && r() < 0.25) continue;
        const a = Math.floor(n * p / pieces), b = Math.min(n, Math.floor(n * (p + 1) / pieces) + (p < pieces - 1 ? 0 : 1) - (r() < 0.5 ? 1 : 0));
        const sub = pts.slice(a, b); if (sub.length < 2) continue;
        const st = pathOf(C, sub, { press: true, tip: 0.35, widthVar: 0.6, bristle: 2, maxW: lw * R(r, 1.1, 1.8) * (0.6 + 0.4 * fk(f.k)), dark: dk(R(r, 0.34, 0.5) * fk(f.k) * dkK), load: 0.9, drain: R(r, 0.7, 1), dry: R(r, 0.45, 0.7) }, 2);
        if (st) out.push(st);
      }
      // 태점: 겹 윤곽 위에 2~3 무리 (작고, 깊을수록 적음)
      for (let c = 0, nc = Math.round(R(r, 0.6, 1.8) * fk(f.k) * dens); c < nc; c++) {
        const q = f.pts[Math.floor(r() * f.pts.length)], m = Math.round(R(r, 2, 3.4));
        for (let j = 0; j < m; j++) {
          const s = (j - (m - 1) / 2) * d0 * R(r, 1.1, 1.6), x = q.x - ax * s + nO[0] * d0 * 0.3 + J(r, d0 * 0.3), y = q.y - ay * s + nO[1] * d0 * 0.3 + J(r, d0 * 0.3);
          if (inScr(x, y, 2)) out.push(dotFlat(C, x, y, d0 * R(r, 0.5, 0.85), rk.axis + J(r, 0.5), dk(R(r, 0.5, 0.78) * fk(f.k) * dkK)));
        }
      }
    }
    // 4) 흩어진 점: 몸통 위쪽에 조금
    for (let k = 0, n = Math.round(R(r, 1, 3) * dens); k < n; k++) {
      const q = S[Math.floor(r() * S.length)], t = R(r, 0.05, 0.4), d = q.T + (q.D - q.T) * t, x = q.x + nI[0] * d, y = q.y + nI[1] * d;
      if (inScr(x, y, 3) && !C.inside(x, y)) out.push(dotFlat(C, x, y, d0 * R(r, 0.4, 0.7), rk.axis + J(r, 0.5), dk(R(r, 0.35, 0.6) * (1 - t))));
    }
    // 5) R5 (사용자: 120 은 능선이 비교적 높은 곳에서 끝나 화면 아래 1/4 이 비어 버려짐. 23·69·100 은 아래까지 차서 비어 보이지 않음):
    //  능선 끝(S 마지막)이 화면 밑에서 0.1H 넘게 떠 있으면, 겹 윤곽을 그 끝에서 비탈 방향으로 화면 밖까지 이어 긋고(끊기는 옅은 선),
    //  띠 밑 바림 하나와 결 무리 둘(큰 것 2~3획, 작은 것 1~2획)을 그 이은 줄에 매달아 능선 끝 아래 몸통도 채움.
    //  난수는 따로(기존 획 불변), 획은 10 개 안팎으로 절제
    const E = S[S.length - 1];
    rk._nSlopeExt = 0;
    if (E.y > H * 0.1) {
      const r5 = mulb(((rk.pseed || 7) * 6151 + 917) | 0), n0 = out.length, stp = H * 0.012;
      const cont = (p0, bend) => {                                         // p0 에서 비탈 방향으로 화면 밖(또는 바위 안)까지. 아래로 조금씩 더 가팔라짐
        const pts = [p0]; let x = p0[0], y = p0[1], vx = ax, vy = ay;
        for (let i = 0; i < 400; i++) {
          const k = Math.min(1, i * stp / (H * 0.5)) * bend, nx = lerp(ax, 0, k), ny = lerp(ay, -1, k), nl = Math.hypot(nx, ny); vx = nx / nl; vy = ny / nl;
          x += vx * stp; y += vy * stp; if (!inScr(x, y, 1) || C.inside(x, y)) break; pts.push([x, y]);
        }
        return pts;
      };
      const lines = [];
      // 이을 시작점: 겹 윤곽 마지막 점들. 겹 윤곽이 없거나 능선 끝까지 오지 않았으면 능선 끝에서 비율 깊이로 새로
      const room = Math.max(0, E.D - E.T * 1.15), fr2 = folds.length ? folds.map(f => fr[f.k]) : [0.32, 0.62];
      fr2.forEach((f, i) => {
        const fd = folds[i], last = fd && fd.pts[fd.pts.length - 1];
        const p0 = last && last.u > 0.9 ? [last.x, last.y] : [E.x + nI[0] * (E.T * 1.15 + room * f), E.y + nI[1] * (E.T * 1.15 + room * f)];
        if (!inScr(p0[0], p0[1], 2) || p0[1] < H * 0.06) return;
        const pts = cont(p0, R(r5, 0.15, 0.45));
        if (pts.length >= 4) lines.push({ k: fd ? fd.k : i, pts });
      });
      // 띠 밑 바림: 능선 끝 바로 아래에서 비탈 방향으로
      const gap0 = room * (fr2[0] || 0.4), b0 = [E.x + nI[0] * (E.T * 1.05 + gap0 * 0.3), E.y + nI[1] * (E.T * 1.05 + gap0 * 0.3)];
      if (inScr(b0[0], b0[1], 2) && r5() < 0.8) {
        const bp = cont(b0, R(r5, 0.1, 0.35));
        if (bp.length >= 4) { const st = pathS(C, bp, { side: true, maxW: clamp(gap0 * R(r5, 0.3, 0.5), lw * 2, H * 0.05), dark: dk(R(r5, 0.08, 0.13) * dkK), load: 0.9, drain: R(r5, 0.85, 1.1), dry: R(r5, 0.5, 0.7), pool: 0.04, bristle: R(r5, 3, 4.5) }, 3, r5() * 100); if (st) out.push(st); }
        lines.push({ k: -0.5, pts: bp, band: true });
      }
      // 이은 겹 윤곽 선: 한두 조각 (두 번째는 가끔 거름)
      for (const l of lines) {
        if (l.band) continue;
        const n = l.pts.length, c1 = Math.floor(n * R(r5, 0.4, 0.6)), c2 = Math.min(n - 2, c1 + Math.max(1, Math.floor(n * R(r5, 0.08, 0.18))));
        const o = { press: true, tip: 0.35, widthVar: 0.6, bristle: 2, maxW: lw * R(r5, 1.1, 1.6) * (0.6 + 0.4 * fk(l.k)), dark: dk(R(r5, 0.3, 0.45) * fk(l.k) * dkK), load: 0.9, drain: R(r5, 0.7, 1), dry: R(r5, 0.5, 0.75) };
        let st = pathS(C, l.pts.slice(0, c1 + 1), o, 2, r5() * 100); if (st) out.push(st);
        if (r5() < 0.7) { st = pathS(C, l.pts.slice(c2), Object.assign({}, o, { dark: o.dark * 0.8 }), 2, r5() * 100); if (st) out.push(st); }
      }
      // 결 무리 둘: 이은 줄에 매달려 비탈 아래로 비스듬히 내리긋는 마른 측필
      const ls = lines.filter(l => l.pts.length >= 4);
      for (let c = 0; c < 2 && ls.length; c++) {
        const l = ls[Math.floor(r5() * ls.length)], q = l.pts[Math.floor(R(r5, 0.15, 0.85) * l.pts.length)], big = c === 0;
        const w = R(r5, 0.5, 0.9), vx = ax * w + nI[0] * (1 - w), vy = ay * w + nI[1] * (1 - w), a0 = Math.atan2(vy, vx);
        const m = big ? Math.round(R(r5, 2, 3.4)) : Math.round(R(r5, 0.8, 2.2)), sp = R(r5, 0.01, 0.02) * H, fan = R(r5, 0.04, 0.1);
        for (let j = 0; j < m; j++) {
          const al = (j - (m - 1) / 2) * sp + J(r5, sp * 0.3), dd = lw * 1.5 + H * R(r5, 0, 0.03);
          const px = q[0] + nI[0] * dd + ax * al, py = q[1] + nI[1] * dd + ay * al;
          if (!inScr(px, py, 3) || C.inside(px, py)) continue;
          let L = H * R(r5, 0.07, 0.15) * (big ? 1 : R(r5, 0.5, 0.7)); const a = a0 + (j - (m - 1) / 2) * fan + J(r5, 0.05);
          while (L > H * 0.03 && !inScr(px + Math.cos(a) * L, py + Math.sin(a) * L, 2)) L *= 0.8;
          if (L <= H * 0.03) continue;
          out.push(stroke({ static: true, seed: r5() * 100, side: true, bx: px, by: py, th0: a, Th: J(r5, 0.15), L, maxW: clamp(H * R(r5, 0.011, 0.022) * (big ? 1.05 : 0.75), lw * 1.5, H * 0.03), dark: dk(R(r5, 0.24, 0.38) * (big ? 1 : 0.8) * dkK), load: R(r5, 0.8, 0.95), drain: R(r5, 0.7, 0.9), dry: R(r5, 0.7, 0.88), pool: 0.03, bristle: R(r5, 1.8, 2.6) }));
        }
      }
      rk._nSlopeExt = out.length - n0;
    }
    // 6) R5: 테두리 쪽 아래 모서리. 능선 점에서 몸통 쪽 법선으로 잰 겹 윤곽은 옆 테두리에서 끊기므로, 능선 위쪽 아래의 화면 밑 모서리
    //  (dir>0 이면 왼쪽 아래)에는 획이 닿지 않음(헤드리스: 아래 1/4 의 빈 칸 대부분이 여기). 그 모서리가 비었고 바위 몸통 아래면,
    //  모서리를 가로지르는 깊은 겹 윤곽 하나(능선과 나란히, 끊기는 옅은 선) + 바림 하나 + 결 무리 하나를 그림. 난수 따로
    {
      const smpOf = st => { if (st.path) return st.path; const L = st.L || 0, q = []; for (let k = 0; k <= 4; k++) q.push([st.bx + Math.cos(st.th0) * L * k / 4, st.by + Math.sin(st.th0) * L * k / 4]); return q; };
      const ex = dir > 0 ? 0 : W, cW = W * 0.24, cH = H * 0.22;
      const inCorner = q => Math.abs(q[0] - ex) < cW && q[1] < cH;
      const c0 = [ex + dir * cW * 0.5, cH * 0.5];
      let under = false; for (let y = c0[1]; y < H; y += H * 0.01) if (C.inside(c0[0], y)) { under = true; break; }
      // 모서리를 2×2 칸으로 나눠 획이 닿은 칸이 둘 이하이면(대개 비었음) 채움
      const cellHit = new Set(); for (const st of out) for (const q of smpOf(st)) if (inCorner(q)) cellHit.add((Math.abs(q[0] - ex) < cW / 2 ? 0 : 1) + (q[1] < cH / 2 ? 0 : 2));
      if (under && !C.inside(c0[0], c0[1]) && cellHit.size <= 2) {
        const r6 = mulb(((rk.pseed || 7) * 4219 + 331) | 0), n1 = out.length, stp = H * 0.012;
        const Q = [ex + dir * W * R(r6, 0.1, 0.18), H * R(r6, 0.09, 0.15)], ph = r6() * TAU, wa = H * R(r6, 0.006, 0.014);
        const walkL = sg => { const pts = []; let x = Q[0], y = Q[1]; for (let i = 1; i < 300; i++) { x += sg * ax * stp; y += sg * ay * stp; if (!inScr(x, y, 1) || C.inside(x, y)) break; pts.push([x, y]); } return pts; };
        const raw = walkL(-1).reverse().concat([Q], walkL(1));
        const line = raw.map((q, i) => [q[0] + nI[0] * wa * Math.sin(i * 0.35 + ph), q[1] + nI[1] * wa * Math.sin(i * 0.35 + ph)]);
        if (line.length * stp > H * 0.12) {
          const kD = 2.2;                                                   // 가장 깊은 겹: 옅게
          if (r6() < 0.75) { const off = H * R(r6, 0.01, 0.025), bp = line.map(q => [q[0] + nI[0] * off, q[1] + nI[1] * off]).filter(q => inScr(q[0], q[1], 2));
            if (bp.length >= 4) { const st = pathS(C, bp, { side: true, maxW: clamp(H * R(r6, 0.025, 0.045), lw * 2, H * 0.05), dark: dk(R(r6, 0.07, 0.11) * dkK), load: 0.9, drain: R(r6, 0.85, 1.1), dry: R(r6, 0.5, 0.7), pool: 0.04, bristle: R(r6, 3, 4.5) }, 3, r6() * 100); if (st) out.push(st); } }
          const n = line.length, c1 = Math.floor(n * R(r6, 0.35, 0.6)), c2 = Math.min(n - 2, c1 + Math.max(1, Math.floor(n * R(r6, 0.1, 0.2))));
          const o = { press: true, tip: 0.35, widthVar: 0.6, bristle: 2, maxW: lw * R(r6, 1, 1.4) * (0.6 + 0.4 * fk(kD)), dark: dk(R(r6, 0.28, 0.42) * fk(kD) * dkK), load: 0.9, drain: R(r6, 0.7, 1), dry: R(r6, 0.55, 0.78) };
          let st = pathS(C, line.slice(0, c1 + 1), o, 2, r6() * 100); if (st) out.push(st);
          if (r6() < 0.6) { st = pathS(C, line.slice(c2), Object.assign({}, o, { dark: o.dark * 0.8 }), 2, r6() * 100); if (st) out.push(st); }
          // 결 무리 하나 (2~3획): 깊은 겹 윤곽에 매달려 비탈 아래로
          const q = line[Math.floor(R(r6, 0.25, 0.75) * n)], w = R(r6, 0.5, 0.9), a0 = Math.atan2(ay * w + nI[1] * (1 - w), ax * w + nI[0] * (1 - w));
          const m = Math.round(R(r6, 1.6, 3.4)), sp = R(r6, 0.01, 0.02) * H, fan = R(r6, 0.04, 0.1);
          for (let j = 0; j < m; j++) {
            const al = (j - (m - 1) / 2) * sp + J(r6, sp * 0.3), dd = lw * 1.5 + H * R(r6, 0, 0.025);
            const px = q[0] + nI[0] * dd + ax * al, py = q[1] + nI[1] * dd + ay * al;
            if (!inScr(px, py, 3) || C.inside(px, py)) continue;
            let L = H * R(r6, 0.06, 0.12); const a = a0 + (j - (m - 1) / 2) * fan + J(r6, 0.05);
            while (L > H * 0.03 && !inScr(px + Math.cos(a) * L, py + Math.sin(a) * L, 2)) L *= 0.8;
            if (L <= H * 0.03) continue;
            out.push(stroke({ static: true, seed: r6() * 100, side: true, bx: px, by: py, th0: a, Th: J(r6, 0.15), L, maxW: clamp(H * R(r6, 0.011, 0.02), lw * 1.5, H * 0.03), dark: dk(R(r6, 0.22, 0.34) * dkK), load: R(r6, 0.8, 0.95), drain: R(r6, 0.7, 0.9), dry: R(r6, 0.72, 0.9), pool: 0.03, bristle: R(r6, 1.8, 2.6) }));
          }
        }
        rk._nSlopeExt += out.length - n1;
      }
    }
    rk._nSlope = out.length;                                               // (검사용) 비탈 몸통 획 수
    if (typeof __R5COV !== 'undefined') __R5COV.push({ rk, out: out.slice() });   // (검사용)
    return out;
  }

  // ── R3: 기둥 판 안의 세로 결 (사용자 2026-11-28: 판이 2~3장으로 줄자 판 안의 세세한 세로 선이 하나로 줄어 질감이 죽음) ──
  // 판(덩이)마다 세로 결 2~5줄. 큰 결 1~2줄은 머리(갓)의 골에서 시작해 길게 내려오며 2~3 조각으로 끊기고, 작은 결은 중턱에서 짧게 성기게.
  // 결은 판의 두 옆변 사이 비율 u 를 따라 내려가 판의 기울기·좁아짐을 따름. 판 수가 적으면(넓은 판) 줄 수가 늘어 결이 줄지 않음.
  // 스텐실 밖(out) 획이라 판 다각형·바위 안으로 직접 자름. 난수는 따로 (기존 획 불변)
  function plateGrain(C, rk, HV, LT, main) {
    const { W, H, lw, sz, dk, B } = C, out = [], fm = rk.form;
    const r = mulb(((rk.pseed || 7) * 15497 + 6007) | 0);
    const ms = (rk.masses || []).filter(m => m.pts && m.pts.length > 3);
    if (!ms.length) return out;
    const nPl = ms.length, dkK = HV ? 1.2 : LT ? 0.72 : 1;
    const topAt = (P, x) => { let b = null; for (let i = 0; i < P.length; i++) { const u = P[i], v = P[(i + 1) % P.length]; if ((u[0] - x) * (v[0] - x) <= 0 && u[0] !== v[0]) { const y = u[1] + (v[1] - u[1]) * (x - u[0]) / (v[0] - u[0]); if (b == null || y > b) b = y; } } return b; };
    const lineStyle = (w, o) => B.line === 'line' ? Object.assign({ line: true, maxW: w * 0.8 }, o) : Object.assign({ press: true, tip: 0.35, widthVar: 0.7, maxW: w, bristle: 1.5 }, o);
    for (const m of ms) {
      const P = m.pts, poly = { pts: P };
      let yHi = -1e9, yLo = 1e9; for (const q of P) { yHi = Math.max(yHi, q[1]); yLo = Math.min(yLo, q[1]); }
      const yTop = Math.min(H - 2, m.top ? m.top.y : yHi), yBot = Math.max(2, yLo), hgt = yTop - yBot;
      if (hgt < H * 0.06) continue;
      const ext = y => { const a = rockSideAt(poly, y, -1), b = rockSideAt(poly, y, 1); return a == null || b == null ? null : [clamp(a, 1, W - 1), clamp(b, 1, W - 1)]; };
      const mid = ext(yBot + hgt * 0.5); if (!mid || mid[1] - mid[0] < lw * 6) continue;
      const wv = mid[1] - mid[0];
      let nL = clamp(Math.round(wv / (sz * R(r, 0.055, 0.08))), 2, 5);
      if (nPl >= 4) nL = Math.min(nL, 3);
      if (fm.part) nL = Math.min(nL, rk.role === 'back' ? 2 : 4);
      // 큰 결 자리: 머리 윤곽이 가장 낮은 곳(골) 근처
      const us = []; for (let k = 0; k < nL; k++) us.push(clamp((k + 0.5 + J(r, 0.32)) / nL, 0.1, 0.9));
      const capY = u => { const e = ext(yTop - hgt * 0.04); if (!e) return yTop; const t = topAt(P, lerp(e[0], e[1], u)); return t == null ? yTop : Math.min(t, H - 2); };
      const order = us.map((u, k) => ({ u, k, y: capY(u) })).sort((a, b) => a.y - b.y);
      const nBig = nL >= 4 ? 2 : 1, bigSet = new Set(order.slice(0, nBig).map(o => o.k));
      const sideSh = r() < (HV ? 0.75 : 0.5);                             // 큰 결 하나 옆에 옅은 그늘 (판 안의 면 나눔)
      for (let k = 0; k < nL; k++) {
        const u = us[k], big = bigSet.has(k);
        const y0 = big ? capY(u) - lw * R(r, 0.6, 1.6) : yTop - hgt * R(r, 0.12, 0.5);
        const len = hgt * (big ? R(r, 0.5, 0.88) : R(r, 0.12, 0.32)), y1 = Math.max(yBot, y0 - len);
        if (y0 - y1 < H * 0.03) continue;
        const ph = r() * TAU, wl = hgt * R(r, 0.25, 0.5), amp = lw * R(r, 0.3, 0.9), drift = J(r, 0.04), step = Math.max(3, H * 0.006);
        const path = [];
        for (let y = y0; y >= y1; y -= step) {
          const e = ext(y); if (!e) { if (path.length) break; else continue; }
          const t = (y0 - y) / Math.max(1, y0 - y1), x = lerp(e[0], e[1], clamp(u + drift * t, 0.06, 0.94)) + amp * Math.sin((y0 - y) / wl * TAU + ph);
          if (!C.inside(x, y) || !pointInPoly(P, x, y)) { if (path.length > 2) break; else continue; }
          path.push([x, y]);
        }
        if (path.length < 3) continue;
        // 끊기: 큰 결은 2~3 조각, 작은 결은 1~2 조각 (사이 틈 3~8%)
        const nP = big ? (path.length > 14 && r() < 0.6 ? 3 : 2) : (path.length > 8 && r() < 0.35 ? 2 : 1);
        let a = 0;
        for (let p = 0; p < nP; p++) {
          const b = p === nP - 1 ? path.length : Math.min(path.length, a + Math.max(3, Math.floor(path.length * R(r, 0.6, 1.2) / nP)));
          const sub = path.slice(a, b), fade = 1 - p * 0.18;
          if (sub.length >= 2) {
            const o = big ? lineStyle(lw * R(r, 0.6, 0.95), { dark: dk(R(r, 0.5, 0.68) * fade * dkK), load: 0.95, drain: R(r, 0.75, 1), dry: R(r, 0.4, 0.62) + p * 0.08 })
                          : lineStyle(lw * R(r, 0.35, 0.6), { dark: dk(R(r, 0.3, 0.46) * fade * dkK), load: 0.85, drain: R(r, 0.9, 1.15), dry: R(r, 0.55, 0.78) });
            const st = pathOf(C, sub, o, 2); if (st) out.push(st);
          }
          a = b + Math.max(1, Math.round(path.length * R(r, 0.03, 0.08)));
          if (a >= path.length - 2) break;
        }
        if (big && sideSh && main) {                                       // 큰 결의 뒤쪽에 옅은 마른 측필 (위에서 짙게 시작해 사라짐)
          const sd = -rk.dir, off = Math.min(wv * 0.12, sz * 0.03), sp = path.slice(0, Math.max(3, Math.floor(path.length * R(r, 0.45, 0.8)))).map(q => [q[0] + sd * off, q[1]]).filter(q => C.inside(q[0], q[1]) && pointInPoly(P, q[0], q[1]));
          const st = sp.length >= 3 && pathOf(C, sp, { side: true, maxW: Math.min(wv * 0.18, sz * R(r, 0.035, 0.055)), dark: dk(R(r, 0.13, 0.2) * dkK), load: 0.9, drain: R(r, 0.8, 1), dry: R(r, 0.45, 0.65), pool: 0.05, bristle: R(r, 2.5, 3.5) }, 3);
          if (st) out.push(st);
        }
      }
    }
    return out;
  }

  // ── 그리기 ──
  // 윤곽: 갓(윗변)을 먼저 짙고 젖게, 옆변은 위→아래로 마르며 옅게, 밑은 열어 둠. 이음선·접힘선은 위(골)에서 아래로
  function paintForm(rk, U, W, H) {
    const r = mulb(rk.pseed || 7), fm = rk.form;
    U = U || H;
    const C = makeCtx(rk, r, U, W, H), fill = [], out = [];
    // B2 덩어리 무게: 주 바위(곁돌·조각 아님)의 바깥 윤곽을 더 굵게 (면은 그대로 옅게)
    const main = !fm.part, HV = fm.ink === 'heavy', LT = fm.ink === 'light';
    if (main) C.lw = clamp(C.sz * 0.024 * (rk.brush.lineK || 1), U * 0.003, U * 0.0125) * (rk.tone === 'pale' ? 0.75 : 1);
    if (HV) C.lw *= main ? 1.4 : 1.25; else if (LT) C.lw *= 0.72;
    const { g, lw, dk, sz, vb } = C, P = rk.pts, dir = rk.dir;
    const hN = y => clamp((y - vb.y0) / Math.max(1, vb.h), 0, 1);
    // 꼬리 fade (R): 공중에서 끝나는 바위만 밑 끝 15~25% 를 흐림. 앉은·잘린 바위는 밑 4~9% 만 (면 절반이 비지 않게)
    const floatF = fm.foot === 'edgeFloat' || fm.foot === 'island' || fm.foot === 'hang';
    let fadeY = fm.tail === 'fade' ? vb.y0 + vb.h * (floatF ? R(r, 0.15, 0.25) : R(r, 0.04, 0.09)) : (fm.foot === 'edgeFloat' || fm.foot === 'island') ? vb.y0 + vb.h * R(r, 0.04, 0.12) : -1e9;
    // R4: 테두리에서 내민 다리는 밑변이 테두리 쪽으로 내려가 맨 아래가 뿌리(테두리)라, 흐림은 뿌리 쪽 끝 5~10% 만 (밑변 대부분이 보이게)
    if (fm.foot === 'edgeFloat' && (rk.kind === 'edge' || rk.kind === 'ledge') && fadeY > -1e8) fadeY = Math.min(fadeY, vb.y0 + vb.h * (0.05 + ((rk.pseed || 7) % 997) / 997 * 0.05));
    const B = rk.brush, lineO = (w, o) => B.line === 'line' ? Object.assign({ line: true, maxW: w * 0.75 }, o) : Object.assign({ press: true, tip: 0.35, widthVar: 0.6, maxW: w, bristle: 2 }, o);
    const pushPath = (path, o, k = 2) => { const st = pathOf(C, path, o, k); if (st) out.push(st); return st; };
    const pushS = (path, o, k, seed) => { const st = pathS(C, path, o, k, seed); if (st) out.push(st); return st; };   // r 를 쓰지 않는 덧붙인 획
    // 면 (스텐실 안): 윤곽이 형태를 이끌도록 옅게. 사선 능선은 면을 거의 비움
    // 면 (스텐실 안). 사선 능선은 거의 선이라 면을 비움 (B2 정정)
    if (!fm.diag) { faceStrokes(C, fill); for (const st of fill) if (st.dark != null) st.dark *= HV ? 0.95 : 0.6; }
    if (fm.diag) diagTexture(C, rk, fill, out, HV);   // R: 사선 능선 아래의 결·점·바림 띠 (선만이 아니라 비탈·벼랑으로 읽히게)
    for (const m of rk.masses || []) {             // 덩이마다 농담을 조금 다르게
      if ((rk.masses.length < 2 && !fm.part) || (r() < 0.35 && !HV) || !m.top) continue;
      const x = (m.top.x0 + m.top.x1) / 2, y0 = m.top.y, mw = Math.abs(m.top.x1 - m.top.x0);
      if (!C.inside(x, y0 - 2) || mw < 4) continue;
      const Lm = Math.min(vb.h, (y0 - vb.y0)) * R(r, 0.5, 0.85), Wm = mw * R(r, 0.35, 0.6), dm = dk(R(r, 0.08, 0.2) * (HV ? 1.7 : 1)), dry0 = R(r, 0.2, 0.4);
      if (Wm <= Lm * 0.8) fill.push(C.st({ side: true, bx: x, by: y0 + sz * 0.02, th0: -Math.PI / 2 + J(r, 0.08), Th: J(r, 0.1), L: Lm, maxW: Wm, dark: dm, load: 0.9, drain: 0.8, dry: dry0, pool: 0.08, bristle: R(r, 2.5, 4) }));
      else for (let j = 0, k = r() < 0.4 ? 3 : 2; j < k; j++) {   // R2: 넓고 납작한 덩이는 좁은 세로 측필 2~3 (한 획이면 머리가 각진 가로 띠로 보임)
        const xj = lerp(m.top.x0, m.top.x1, R(r, 0.12, 0.88)), L = Math.max(Lm, sz * 0.08) * R(r, 0.8, 1.15);
        if (!C.inside(xj, y0 - sz * 0.01)) continue;
        fill.push(C.st({ side: true, bx: xj, by: y0 + sz * 0.01, th0: -Math.PI / 2 + J(r, 0.14), Th: J(r, 0.12), L, maxW: Math.min(Wm / k * 1.2, L * 0.5), dark: dm * R(r, 0.85, 1.05), load: 0.9, drain: 0.85, dry: dry0 + 0.12, pool: 0.06, bristle: R(r, 2.5, 4) }));
      }
    }
    // R5 (C5 요청 1: 테두리에 붙은 기둥의 테두리 쪽 판이 거의 칠해지지 않으면 판 사이 이음선이 바위 끝처럼 보여 떨어진 기둥으로 읽힘):
    //  붙은 columns 의 테두리 쪽 판(덩이 z 0)에 세로 측필 바림 둘 — 판 가운데 넓게 하나, 화면 테두리에 닿게 좁게 하나. 난수 따로
    if (main && fm.shape === 'columns' && (rk.kind === 'edge' || rk.kind === 'ledge') && rk.edge) {
      const m0 = (rk.masses || []).find(m => m.z === 0), ex = rk.edge === 'left' ? 0 : W;
      if (m0) {
        let yT = -1e9, y0 = 1e9; for (const q of m0.pts) { if (q[0] < -1 || q[0] > W + 1) continue; yT = Math.max(yT, q[1]); y0 = Math.min(y0, q[1]); }
        y0 = Math.max(0, y0);
        const yM = lerp(y0, yT, 0.5), xs = rockSideAt({ pts: m0.pts }, yM, C.dir), wv = xs == null ? 0 : Math.abs(clamp(xs, 0, W) - ex);
        if (yT > y0 + H * 0.15 && wv > W * 0.04) {
          const re = mulb(((rk.pseed || 7) * 3571 + 19) | 0), L = (yT - y0) * R(re, 0.75, 0.95);
          const mk = (x, mw, d) => C.inside(x, yT - sz * 0.03) ? stroke({ static: true, seed: re() * 100, side: true, bx: x, by: yT - sz * 0.02, th0: -Math.PI / 2 + J(re, 0.04), Th: J(re, 0.06), L, maxW: mw, dark: d, load: 0.95, drain: R(re, 0.6, 0.85), dry: R(re, 0.25, 0.45), pool: 0.06, bristle: R(re, 3, 4.5) }) : null;
          const d0 = dk(R(re, 0.1, 0.17) * (HV ? 1.5 : LT ? 0.7 : 1));
          const a = mk(lerp(ex, clamp(xs, 0, W), R(re, 0.4, 0.6)), Math.min(wv * R(re, 0.55, 0.75), L * 0.45), d0); if (a) fill.push(a);
          const b = mk(lerp(ex, clamp(xs, 0, W), R(re, 0.08, 0.15)), Math.min(wv * R(re, 0.25, 0.4), L * 0.3), d0 * R(re, 0.8, 1.1)); if (b) fill.push(b);
        }
      }
    }
    for (const s of rk._seamInfo || []) {          // 이음선 한쪽(뒤·그늘) 바림
      if (r() < 0.3 || s.pts.length < 3) continue;
      const pts = s.pts, side = s.h ? -1 : -dir, off = sz * R(r, 0.025, 0.045);
      let path = pts.map(q => s.h ? [q[0], q[1] + side * off] : [q[0] + side * off, q[1]]).filter(q => C.inside(q[0], q[1]));
      if (s.h && !s.joint && path.length > 6) {   // R3: 단 사이 가로 이음선의 그늘도 일부 구간만 (온 폭을 가로지르는 띠 → 막대로 보임)
        // 이음선 점은 뒤(붙은 쪽) → 열린 쪽 순서. 끊긴 선 조각(열린 모서리 가까이)과 겹치게 열린 쪽 절반에서 고름
        const rh = mulb(((rk.pseed || 7) * 6151 + pts.length * 37 + 5) | 0), a = Math.floor(path.length * R(rh, 0.4, 0.55));
        path = path.slice(a, Math.min(path.length - 2, a + Math.max(3, Math.floor(path.length * R(rh, 0.25, 0.4)))));
      }
      if (path.length < 3) continue;
      const st = pathOf(C, path, { side: true, maxW: sz * R(r, 0.05, 0.09), dark: dk(R(r, 0.14, 0.24)), load: 0.95, drain: 0.7, dry: R(r, 0.2, 0.4), pool: 0.1, bristle: 3 }, 3);
      if (st) fill.push(st);
    }
    for (const u of rk.unders || []) {             // 처마 밑·머리 밑 오목은 짙게
      let path = u.map(q => [q[0], q[1] - sz * 0.04]).filter(q => C.inside(q[0], q[1]));
      if (HV && path.length >= 4) {                // R2 heavy: 처마 밑 그늘이 끝이 각진 짙은 가로 띠로 보이지 않게 — 일부 구간만, 좁고 더 마르게
        const n = path.length, a = Math.floor(R(r, 0, 0.3) * n), b = Math.min(n, a + Math.max(3, Math.ceil(n * R(r, 0.55, 0.85))));
        path = path.slice(a, b);
      }
      if (path.length >= 2) { const st = pathOf(C, path, { side: true, maxW: sz * R(r, 0.08, 0.13) * (HV ? 0.7 : 1), dark: dk(R(r, 0.32, 0.5) * (main ? 1.2 : 1) * (HV ? 1.3 : 1)), load: 1.1, drain: HV ? 0.75 : 0.5, dry: R(r, 0.1, 0.25) + (HV ? 0.18 : 0), pool: 0.25, bristle: 3 }, 2); if (st) fill.push(st); }
      const e = u[Math.floor(u.length * R(r, 0.3, 0.7))]; if (e && C.inside(e[0], e[1] - sz * 0.05)) fill.push(blob(C, [e[0], e[1] - sz * 0.05], sz * R(r, 0.06, 0.1), dk(R(r, 0.4, 0.6)), 0.3));
    }
    // B2 오목을 짙게: 깊은 오목(굴) 안쪽 가장자리 · 윤곽의 골(어깨 밑·홈) · 접힘선 한쪽. 면 전체는 밝게 둠
    if (main) {
      for (const b of rk.bays || []) {
        const c = [b.x, b.y], path = b.arc.map(q => { const dx = q[0] - c[0], dy = q[1] - c[1], l = Math.hypot(dx, dy) || 1; return [q[0] + dx / l * sz * 0.035, q[1] + dy / l * sz * 0.035]; }).filter(q => C.inside(q[0], q[1]));
        if (path.length >= 3) { const st = pathOf(C, path, { side: true, maxW: sz * R(r, 0.07, 0.11) * (HV ? 1.4 : 1), dark: dk(R(r, 0.42, 0.6) * (HV ? 1.45 : 1)), load: 1.1, drain: 0.5, dry: R(r, 0.1, 0.25), pool: 0.25, bristle: 3 }, 2); if (st) fill.push(st); }
        const e = b.arc[Math.floor(b.arc.length / 2)], ex = e[0] - b.side * sz * 0.04;
        if (C.inside(ex, e[1])) fill.push(blob(C, [ex, e[1]], sz * R(r, 0.07, 0.1), dk(R(r, 0.5, 0.65)), 0.3));
      }
      let nv = 0;
      for (const q of shuffle((rk.valleys || []).slice(), r)) {
        if (nv >= (HV ? 7 : 4) || q.y < vb.y0 + vb.h * 0.1) continue;
        const a = Math.atan2(-q.ny * 0.6 - 0.4, -q.nx * 0.6), L = sz * R(r, 0.08, 0.16) * (HV ? 1.4 : 1), x = q.x - q.nx * lw, y = q.y - q.ny * lw;
        if (!C.inside(x, y)) continue;
        fill.push(C.st({ side: true, bx: x, by: y, th0: a, Th: J(r, 0.15), L, maxW: sz * R(r, 0.04, 0.07) * (HV ? 1.5 : 1), dark: dk(R(r, 0.36, 0.55) * (HV ? 1.55 : 1)), load: 1.05, drain: 0.7, dry: R(r, 0.15, 0.3), pool: 0.2, bristle: 3 }));
        nv++;
      }
      for (const f of rk.folds || []) {
        if (f.length < 3 || (r() < 0.25 && !HV)) continue;
        const sd = r() < 0.6 ? -dir : dir, path = f.map(q => [q[0] + sd * sz * 0.025, q[1]]).filter(q => C.inside(q[0], q[1]));
        if (path.length >= 3) { const st = pathOf(C, path, { side: true, maxW: sz * R(r, 0.05, 0.08) * (HV ? 1.4 : 1), dark: dk(R(r, 0.2, 0.32) * (HV ? 1.6 : 1)), load: 0.95, drain: 0.9, dry: R(r, 0.25, 0.45), pool: 0.1, bristle: 3 }, 3); if (st) fill.push(st); }
      }
    }
    // R heavy: 그늘 쪽(뒤 옆변 안쪽)을 넓고 짙은 마른 측필 2~3획으로 (김응원·八大山人의 짙은 바위). 획 사이 흰 결이 남음
    if (HV && !fm.diag) {
      const n = Math.round(R(r, 2, 3.4));
      for (let k = 0; k < n; k++) {
        const path = [], inset = sz * R(r, 0.04, 0.1) * (1 + k * 0.8), y0 = vb.y0 + vb.h * R(r, 0.88, 0.98), y1 = vb.y0 + vb.h * R(r, 0.15, 0.45);
        for (let q = 0; q <= 10; q++) { const y = lerp(y0, y1, q / 10), xs = rockSideAt(rk, y, -dir); if (xs == null) continue; const x = clamp(xs + dir * inset, 1, W - 1); if (C.inside(x, y)) path.push([x, y]); }
        if (path.length < 3) continue;
        const st = pathOf(C, path, { side: true, maxW: sz * R(r, 0.1, 0.18), dark: dk(R(r, 0.38, 0.58)), load: 1.05, drain: R(r, 0.6, 0.9), dry: R(r, 0.35, 0.55), pool: 0.12, bristle: R(r, 3, 4.5) }, 3);
        if (st) fill.push(st);
      }
    }
    // 바깥 윤곽: 점마다 갓/열린 옆/뒤 옆/밑으로 나눠 구간마다 한 획
    // 윤곽 방향은 호 길이로 고르게 한 법선으로 가름 (톱니·무릎에서 구간이 잘게 끊기지 않게)
    const clsOf = (nx, ny) => ny > 0.5 ? 'cap' : ny < -0.6 ? 'bot' : nx * dir > -0.25 ? 'open' : 'back';
    const closeBot = fm.foot === 'seated' && r() < 0.15, Dw = sz * 0.07, minSeg = sz * 0.1, efl = fm.foot === 'edgeFloat' && (rk.kind === 'edge' || rk.kind === 'ledge');
    for (const run of g.runs) {
      const idx = run.idx.slice(0, run.closed ? run.m + 1 : run.m), segs = [], cum = [0];
      for (let k = 1; k < idx.length; k++) cum.push(cum[k - 1] + dist(P[idx[k - 1]], P[idx[k]]));
      const cl = idx.map((_, k) => { let sx = 0, sy = 0;
        for (let j = k; j >= 0 && cum[k] - cum[j] <= Dw; j--) { const w = (j > 0 ? cum[j] - cum[j - 1] : 1) + 1; sx += g.nx[idx[j]] * w; sy += g.ny[idx[j]] * w; }
        for (let j = k + 1; j < idx.length && cum[j] - cum[k] <= Dw; j++) { const w = cum[j] - cum[j - 1] + 1; sx += g.nx[idx[j]] * w; sy += g.ny[idx[j]] * w; }
        const l = Math.hypot(sx, sy) || 1; return clsOf(sx / l, sy / l); });
      let cur = null;
      for (let k = 0; k < idx.length; k++) {
        const c = cl[k];
        if (!cur || cur.c !== c) { if (cur) cur.idx.push(idx[k]); cur = { c, idx: [idx[k]], k0: k }; segs.push(cur); } else cur.idx.push(idx[k]);
        cur.len = cum[k] - cum[cur.k0];
      }
      for (let q = segs.length - 1; q > 0; q--) if (segs[q].len < minSeg && segs[q].c !== 'bot') { segs[q - 1].idx.push(...segs[q].idx.slice(1)); segs[q - 1].len += segs[q].len; segs.splice(q, 1); }
      for (const s of segs) {
        if (s.idx.length < 2) continue;
        let path = s.idx.map(i => [P[i][0] - g.nx[i] * lw * 0.5, P[i][1] - g.ny[i] * lw * 0.5]);
        if (s.c === 'bot' && efl) {                // R4: 내민 다리의 비스듬한 밑변 — 들린 끝에서 테두리 쪽으로 끊기는 마른 획, 뿌리 쪽으로 사라짐
          path = path.filter(q => q[1] > fadeY && q[0] > 1 && q[0] < W - 1);
          if (path.length < 3) continue;
          if (F_op(dir, path[0][0]) < F_op(dir, path[path.length - 1][0])) path.reverse();   // 열린 끝 → 테두리
          const re = mulb(((rk.pseed || 7) * 2203 + path.length * 61 + 9) | 0), Lp = path.length, keep = Math.max(3, Math.round(Lp * R(re, 0.5, 0.8))), cut = Math.max(2, Math.round(keep * R(re, 0.45, 0.65)));
          const o = lineO(lw * R(re, 1.2, 2.0), { dark: dk(R(re, 0.62, 0.8) * (HV ? 1.1 : 1)), load: 1, drain: R(re, 0.6, 0.85), dry: R(re, 0.35, 0.55) });
          pushS(path.slice(0, cut), o, 2, re() * 100);
          pushS(path.slice(cut + 1, keep), Object.assign({}, o, { maxW: o.maxW * 0.65, dark: o.dark * 0.7, dry: Math.min(0.9, o.dry + 0.2) }), 2, re() * 100);
          continue;
        }
        if (s.c === 'bot') {
          if (!closeBot) continue;
          pushPath(path, { line: true, maxW: lw * 0.6, dark: dk(R(r, 0.3, 0.45)), load: 0.6, drain: 0.8, dry: 0.8 }); continue;
        }
        path = path.filter(q => q[1] > fadeY);
        if (path.length < 2) continue;
        if (s.c === 'cap') {
          pushPath(path, lineO(lw * R(r, 1.4, 2.2), { dark: dk(R(r, 0.72, 0.9) * (main ? 1.08 : 1) * (HV ? 1.1 : 1)), load: 1.1, drain: R(r, 0.25, 0.45), dry: R(r, 0.15, 0.35), pool: 0.25 }), 2);
        } else {
          if (path[0][1] < path[path.length - 1][1]) path.reverse();                  // 위 → 아래
          const back = s.c === 'back';
          if (back && r() < (fm.diag ? 0.45 : 0.2)) continue;      // 사선 능선: 아래(뒤) 선은 자주 끊기고 옅음 → 평행한 두 줄이 아님
          // 주 바위(B2): 옆변을 2~5 조각의 끊기는 마른 획으로 (조각마다 다시 먹을 찍어 짙게 시작해 마름)
          let Lp = path.length, plen = 0; for (let q = 1; q < Lp; q++) plen += dist(path[q - 1], path[q]);
          const pieces = main ? clamp(Math.round(plen / (sz * R(r, 0.3, 0.5) * (HV ? 0.7 : 1))), 1, HV ? 7 : 5) : Lp > 14 && r() < 0.3 ? 2 : 1;
          for (let q = 0; q < pieces; q++) {
            const gap = main && q < pieces - 1 && Lp > 3 * pieces ? 1 + (r() < 0.5 ? 1 : 0) : (q < pieces - 1 ? 1 : 0);
            const a = Math.floor(Lp * q / pieces), b = Math.min(Lp, Math.floor(Lp * (q + 1) / pieces) + 1 - gap);
            const sub = path.slice(a, b); if (sub.length < 2) continue;
            const h0 = hN(sub[0][1]);
            const bk = back ? (fm.diag ? R(r, 0.4, 0.65) : 0.8) : 1;
            if (main) pushPath(sub, lineO(lw * R(r, 1.5, 2.8) * bk, { dark: dk(R(r, 0.8, 0.95) * (0.84 + 0.16 * h0) * (back && fm.diag ? 0.7 : bk) * (HV ? 1.12 : 1)), load: 1 + 0.15 * h0, drain: R(r, 0.5, 0.8), dry: R(r, 0.3, 0.5) + (1 - h0) * 0.1 + (HV ? 0.12 : 0) }), 2);
            else pushPath(sub, lineO(lw * R(r, 1.6, 2.4) * (back ? 0.8 : 1), { dark: dk(R(r, 0.7, 0.88) * (0.72 + 0.28 * h0) * (back ? 0.75 : 1)), load: 0.95 + 0.2 * h0, drain: R(r, 0.4, 0.65), dry: R(r, 0.22, 0.4) + (1 - h0) * 0.12 }), 2);
          }
        }
      }
    }
    // 이음선 (위 골 → 아래, 끝은 마르며 사라짐)
    for (const s of rk._seamInfo || []) {
      let path = s.pts.filter(q => q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H && q[1] > fadeY);
      if (path.length < 2) continue;
      if (s.v && path[0][1] < path[path.length - 1][1]) path.reverse();
      if (s.h && F_op(dir, path[0][0]) < F_op(dir, path[path.length - 1][0])) path.reverse();   // 가로 이음선은 열린 쪽 모서리에서 뒤로
      const keep = Math.max(2, Math.round(path.length * (s.v ? R(r, 0.65, 1) : R(r, 0.55, 0.95))));
      if (s.h && !s.joint && path.length > 4) {
        // R3 (13 의 짧은 가로 막대): 단 사이 가로 이음선이 턱 모서리에서 자로 그은 듯 곧게 이어져 턱과 한 막대로 보였음.
        //  모서리에서 조금 떨어져 시작하고, 뒤로 가며 살짝 처지고 물결지며, 두 조각으로 끊고, 더 짧게 (따로 뽑은 난수 — r 의 흐름은 그대로)
        const o = lineO(lw * R(r, 0.8, 1.3), { dark: dk(R(r, 0.55, 0.75)), load: 0.9, drain: R(r, 0.8, 1.05), dry: R(r, 0.4, 0.6) });
        r();                                                               // 예전 한 획의 seed 자리 (r 의 흐름 유지)
        const rh = mulb(((rk.pseed || 7) * 7907 + s.pts.length * 131 + 17) | 0), cum = [0];
        o.seed = rh() * 100;
        for (let q = 1; q < path.length; q++) cum.push(cum[q - 1] + dist(path[q - 1], path[q]));
        const Lt = cum[cum.length - 1], skip = Math.min(Lt * 0.3, sz * R(rh, 0.03, 0.07) + lw * 2), Lk = Lt * R(rh, 0.35, 0.7), droop = sz * R(rh, 0.015, 0.045), amp = sz * R(rh, 0.004, 0.01), ph = rh() * TAU, wl = sz * R(rh, 0.12, 0.25);
        const bend = [];
        for (let i = 0; i < path.length; i++) {
          if (cum[i] < skip || cum[i] > skip + Lk) continue;
          const t = (cum[i] - skip) / Math.max(1, Lk), q = [path[i][0], path[i][1] - droop * t * t - amp * Math.sin(cum[i] / wl * TAU + ph)];
          if (C.inside(q[0], q[1])) bend.push(q);
        }
        if (bend.length >= 3) {
          const cut = Math.floor(bend.length * R(rh, 0.4, 0.65)), gapN = Math.max(1, Math.round(bend.length * 0.08));
          pushS(bend.slice(0, cut), Object.assign({}, o, { maxW: o.maxW * 0.9 }), 2, o.seed);
          if (rh() < 0.7) pushS(bend.slice(cut + gapN), Object.assign({}, o, { maxW: o.maxW * 0.7, dark: o.dark * 0.75, dry: Math.min(0.9, (o.dry || 0.5) + 0.15) }), 2, rh() * 100);
        }
        continue;
      }
      pushPath(path.slice(0, keep), lineO(lw * R(r, 0.8, 1.3), { dark: dk(R(r, 0.55, 0.75)), load: 0.9, drain: R(r, 0.8, 1.05), dry: R(r, 0.4, 0.6) }), 2);
    }
    for (const f of rk.folds || []) pushPath(f.filter(q => q[1] > fadeY), lineO(lw * R(r, 0.7, 1.1), { dark: dk(R(r, 0.45, 0.65)), load: 0.85, drain: R(r, 0.85, 1.1), dry: R(r, 0.45, 0.7) }), 2);
    // 구멍: 젖은 고리 + 안쪽 아래 짙은 초승달
    // R3 (25 의 'C' 고리 점): 작은 고리(지름이 획 굵기의 몇 배뿐)는 끝이 벌어진 C 와 안쪽 점이 따로 보였음.
    //  작은 구멍(rad < 2.6lw)은 고리 없이 짙은 젖은 타원 점 하나(깊은 구멍 = 먹이 고인 점). 큰 구멍은 고리를 겹쳐 닫고(윗 테 짙고 굵게, 아랫 테 가늘게),
    //  안쪽을 거의 채우는 옅은 그늘로. (구멍이 있는 바위만 뒤 획의 난수가 바뀜)
    //  이음선을 따라 늘어선 사슬(3~4개)은 같은 크기 고리가 단추처럼 줄지어 보였음 → 위에서 아래로 작아지고(1 → 0.3) 좌우로 조금 어긋나는
    //  고르지 않은 떡점(짙은 젖은 덩이)으로. 이음선 틈에 먹이 고인 자국으로 읽힘
    if (rk.holePolys && !rk._holePolys0) rk._holePolys0 = rk.holePolys;   // (같은 바위를 다시 그려도 처음 목록에서 고름)
    const chain = (rk.holes || []).length >= 3, ringPolys = [], hp0 = rk._holePolys0;   // 면 바림에서 뺄 구멍은 고리로 그린 큰 구멍만 (떡점 둘레에 흰 타원이 남지 않게)
    let hi = 0;
    for (const [hk, h] of (rk.holes || []).entries()) {
      const n = 9, a0 = r() * TAU, rad = []; for (let k = 0; k <= n; k++) rad.push(h.rad * (1 + J(r, 0.15)));
      const mw = lw * R(r, 1.1, 1.6), dkR = R(r, 0.65, 0.85), dryR = R(r, 0.15, 0.35), dkIn = R(r, 0.35, 0.5) * (main ? 1.3 : 1);
      if (chain) {
        const k = [1, 0.62, 0.4, 0.28][Math.min(3, hi)], sx = (hi % 2 ? 1 : -1) * h.rad * R(r, 0.2, 0.6) * (hi ? 1 : 0);
        hi++;
        out.push(...dotBlot(C, h.x + sx, h.y, Math.max(lw * 1.2, h.rad * 1.35 * k), Math.PI / 2 + J(r, 0.35), dk(dkR * (0.75 + 0.25 * k))));
        continue;
      }
      if (h.rad < lw * 2.6) {
        out.push(...dotBlot(C, h.x, h.y, Math.max(lw * 1.6, h.rad * 1.4), J(r, 0.4), dk(dkR * 0.95))); continue;
      }
      const ringAt = (a, rr2) => [h.x + Math.cos(a) * rr2 * 1.15, h.y + Math.sin(a) * rr2 * 0.85];
      const rAt = t => { const u = ((t % 1) + 1) % 1 * n, i = Math.floor(u), f = u - i; return lerp(rad[i], rad[Math.min(n, i + 1)], f * f * (3 - 2 * f)); };
      const up = [], lo = [];                                               // 윗 테: 0.05π → 0.95π 를 지나 조금 겹침. 아랫 테: 나머지
      for (let k = 0; k <= 12; k++) { const t = k / 12, a = lerp(-0.12, Math.PI + 0.12, t); up.push(ringAt(a, rAt((a - a0) / TAU))); }
      for (let k = 0; k <= 10; k++) { const t = k / 10, a = lerp(Math.PI + 0.05, TAU - 0.05, t); lo.push(ringAt(a, rAt((a - a0) / TAU) * 0.97)); }
      pushPath(up, { press: true, tip: 0.3, widthVar: 0.5, maxW: mw * 1.15, dark: dk(dkR), load: 1.05, drain: 0.4, dry: dryR, pool: 0.3, bristle: 2 }, 1);
      out.push(dotRound(C, h.x, h.y + h.rad * 0.1, h.rad * 1.6, dk(dkIn * 0.7)));
      pushPath(lo, { press: true, tip: 0.4, widthVar: 0.6, maxW: mw * 0.6, dark: dk(dkR * 0.7), load: 0.9, drain: 0.7, dry: dryR + 0.25, pool: 0.1, bristle: 2 }, 1);
      if (hp0 && hp0[hk]) ringPolys.push(hp0[hk]);
    }
    if (rk.holes && rk.holes.length) rk.holePolys = ringPolys;
    // 태점: 윗면·턱 0.4 / 무릎 0.25 / 이음선·접힘선 0.25 / 이음매 골 0.1. 밑 1/4·뒤 변에는 없음
    if (B.moss !== 'none' && B.mossN > 0) {
      const lowY = vb.y0 + vb.h * 0.25, cand = { cap: [], knee: [], seam: [], joint: [] };
      for (let i = 0; i < g.n; i++) if (g.vis[i] && (g.ny[i] > 0.55 || (fm.diag && g.ny[i] > 0.25 && g.nx[i] * dir > 0.3)) && P[i][1] > lowY) cand.cap.push({ x: P[i][0], y: P[i][1], nx: g.nx[i], ny: g.ny[i] });
      for (const q of rk.knees || []) if (q.y > lowY && q.nx * dir > -0.3) cand.knee.push(q);
      for (const s of (rk.seams || []).concat(rk.folds || [])) for (const q of s) if (q[1] > lowY && q[0] > 0 && q[0] < W && q[1] < H) cand.seam.push({ x: q[0], y: q[1], nx: 0, ny: 1 });
      for (const q of rk.valleys || []) if (q.y > lowY) cand.joint.push(q);
      const d0 = C.d0, N = B.mossN, mode = B.moss;
      const wts = {}; for (const k in B.mossW) if (cand[k].length) wts[k] = B.mossW[k];
      let placed = 0;
      for (let guard = 0; placed < N && guard < 60 && Object.keys(wts).length; guard++) {
        const t = pk(r, wts), list = cand[t], q = list[Math.floor(r() * list.length)];
        if (t === 'joint') { out.push(...dotBlot(C, q.x - q.nx * d0 * 0.6, q.y - q.ny * d0 * 0.6, d0 * R(r, 0.9, 1.4), J(r, 0.3), dk(R(r, 0.8, 0.95)))); placed += 2; continue; }
        const k = Math.min(N - placed, Math.round(R(r, 2, 5))), ta = Math.atan2(q.nx, -q.ny);
        for (let j = 0; j < k; j++) {
          const s = (j - (k - 1) / 2) * d0 * R(r, 1.2, 1.7), x = q.x + Math.cos(ta) * s + J(r, d0 * 0.3), y = q.y + Math.sin(ta) * s + J(r, d0 * 0.3);
          if (y < lowY) continue;
          const dd = d0 * R(r, 0.75, 1.25);
          if (mode === 'bead' || mode === 'cluster') out.push(dotRound(C, x - q.nx * dd * 0.2, y - q.ny * dd * 0.2, dd * 0.8, dk(R(r, 0.7, 0.95))));
          else if (mode === 'spike') out.push(dotSpike(C, x, y, dd * 0.8, Math.atan2(q.ny * 0.4 + 0.6, q.nx * 0.4) + J(r, 0.15), dk(R(r, 0.75, 0.92))));
          else if (mode === 'blot') { if (j === 0) out.push(...dotBlot(C, x, y, dd * 1.6, J(r, 0.25), dk(R(r, 0.82, 0.95)))); }
          else out.push(dotFlat(C, x, y, dd, (r() < 0.5 ? 0 : Math.PI) + J(r, 0.35), dk(R(r, 0.78, 0.95))));
          placed++;
        }
      }
    }
    // 밑 처리 (꼬리)
    const tip = rk.tip;
    if (tip && !fm.part) {
      const d0 = C.d0;
      if (fm.tail === 'dotTrail') {
        let x = tip[0], y = tip[1] - d0 * 1.2, d = d0 * R(r, 0.9, 1.2);
        for (let k = 0, n = Math.round(R(r, 4, 7)); k < n && y > H * 0.01; k++) { out.push(dotRound(C, x, y, d, dk(R(r, 0.55, 0.85)))); x += dir * d0 * R(r, 0.2, 0.9); y -= d0 * R(r, 1.3, 1.9); d *= R(r, 0.78, 0.92); }
      } else if (fm.tail === 'lineTail') {
        const Lt = H * R(r, 0.06, 0.12), path = [];
        for (let k = 0; k <= 8; k++) { const t = k / 8; path.push([tip[0] + dir * Lt * 0.35 * Math.sin(t * 1.6) + J(r, 1), tip[1] - Lt * t]); }
        pushPath(path.filter(q => q[1] > 0), { line: true, maxW: lw * R(r, 0.5, 0.8), dark: dk(R(r, 0.4, 0.6)), load: 0.7, drain: 0.9, dry: R(r, 0.6, 0.8) }, 1);
      } else if (fm.tail === 'point') {
        pushPath([[tip[0] + dir * lw, tip[1] + vb.h * 0.08], [tip[0], tip[1] + lw * 0.3]], { line: true, maxW: lw * 0.9, dark: dk(0.55), load: 0.6, drain: 1, dry: 0.75 }, 0);
      }
    }
    // 앉은 바위의 땅 (짧은 땅선·땅 점) · 묻힌 밑
    if (!fm.part && (fm.foot === 'seated' || fm.tail === 'buried')) {
      const fy = fm.foot === 'seated' ? Math.max(0, rk.bb.y0) : (tip ? tip[1] : Math.max(0, rk.bb.y0));
      const xa = rockSideAt(rk, fy + Math.max(2, vb.h * 0.04), -1), xb = rockSideAt(rk, fy + Math.max(2, vb.h * 0.04), 1);
      if (xa != null && xb != null && fy > 1) {
        if (r() < 0.55) { const ext = (xb - xa) * R(r, 0.1, 0.3), path = []; for (let k = 0; k <= 8; k++) { const t = k / 8; path.push([lerp(xa - ext * (dir < 0 ? 1.5 : 0.4), xb + ext * (dir > 0 ? 1.5 : 0.4), t), fy + J(r, lw * 0.6) - lw]); }
          const o = { line: true, maxW: lw * R(r, 0.5, 0.8), dark: dk(R(r, 0.35, 0.55)), load: 0.7, drain: 0.6, dry: R(r, 0.6, 0.85) };
          if (main) {
            // R4 (C3 요청 5): 땅선이 밑 전체 폭을 자로 그은 가로선이라 바위가 곧게 잘린 듯 보였음 → 완만히 오르내리고 두세 조각으로 끊김, 바위 밑 가운데는 비움
            const rg = mulb(((rk.pseed || 7) * 5381 + 77) | 0), ph = rg() * TAU, amp = lw * R(rg, 0.8, 1.8), tilt = J(rg, lw * 2);
            const wav = path.map((q, k) => [q[0], q[1] + amp * Math.sin(k / 8 * Math.PI * R(rg, 1.2, 2) + ph) + tilt * (k / 4 - 1)]);
            const g0 = Math.round(R(rg, 2, 3)), g1 = Math.round(R(rg, 5, 6));   // 가운데 [g0, g1] 구간은 비우고 양쪽 조각만
            const st = pathOf(C, wav.slice(0, g0 + 1), o, 1); if (st) out.push(st);
            pushS(wav.slice(g1), Object.assign({}, o, { maxW: o.maxW * R(rg, 0.7, 1), dark: o.dark * R(rg, 0.75, 1) }), 1, rg() * 100);
          } else pushPath(path, o, 1); }
        if (r() < 0.8) out.push(...groundDots(r, dir > 0 ? xb : xa, fy, (xb - xa) * R(r, 0.3, 0.6), H));
        if (fm.tail === 'buried' && r() < 0.6) {     // R4 (C3 요청 2): 포기 밑동 곁(rk.noGrass 구간)이면 풀을 버림 (뽑기는 그대로 해서 뒤 난수 유지)
          const gx = lerp(xa, xb, dir > 0 ? R(r, 0.6, 1) : R(r, 0, 0.4)), gs = grassTufts(r, gx, fy, (xb - xa) * 0.3, vb.h);
          if (!inNoGrass(rk, gx, (xb - xa) * 0.3)) out.push(...gs);
        }
      }
    }
    if (fm.shape === 'columns' && fm.grain !== 'h') out.push(...plateGrain(C, rk, HV, LT, main));   // R3: 기둥 판 안의 세로 결
    if (fm.diag && main) out.push(...slopeBody(C, rk, HV, LT));   // R2: 능선 아래 비탈 몸통 (띠 밖, 화면 테두리까지)
    rk.fill = fill;
    if (window.Brush && Brush.cur && Brush.cur.rock) Brush.rock(rk, fill, out);
    return occlude(rk, out);
  }
  const F_op = (dir, x) => dir * x;
  function formWash(rk) {
    const bb = rk.vb || rk.bb, B = rk.brush, f = rk.form;
    let mode = FACE_MODE[B.face] ?? 0;
    let amt = ({ pale: 1, dark: 1.05, graded: 1.1, wet: 1, mottled: 1, empty: 0.45 }[B.face] ?? 1) * (rk.tone === 'pale' ? 0.7 : rk.tone === 'dark' ? 1.15 : 1);
    if (f.ink === 'heavy') { mode = 1; amt *= f.part ? 1.15 : 1.35; } else if (f.ink === 'light') amt *= 0.6;
    // R: fade 는 공중에서 끝나는 바위의 밑 끝만. 앉은·잘린 바위는 보통 바림 (예전엔 면 전체를 위→아래 그라데이션으로 바꿔 아래 절반이 비었음)
    const floatF = f.foot === 'edgeFloat' || f.foot === 'island' || f.foot === 'hang';
    const fade = floatF && (f.tail === 'fade' || f.foot !== 'hang');
    if (f.diag) {                                  // 사선 능선(B2): 비탈에 수직으로 아래(뒤)는 옅고 윗변(열린 쪽)은 짙게
      const a = rk.axis ?? -Math.PI / 2, nx = Math.sin(a) * -1, ny = Math.cos(a), s = (nx * rk.dir + ny > 0 ? 1 : -1) * Math.min(bb.w, bb.h) * 0.35;
      return { mode: 2, amt: amt * 0.55, g0: [rk.cx - nx * s, rk.cy - ny * s], g1: [rk.cx + nx * s, rk.cy + ny * s], gk: 0.6, dir: a, rsv: 0.45 };
    }
    // 갓(위)이 짙고 밑으로 옅어짐. 매달린 바위는 뿌리(위)가 짙고 끝이 옅음
    // 뜬 바위의 fade: 밑 끝 약 25% 에서만 사라짐 (g1 을 밑에서 0.25h 로. 그 위는 고르게)
    if (fade && mode !== 2) return { mode, amt: amt / 1.3, g0: [rk.cx, bb.y0], g1: [rk.cx, bb.y0 + bb.h * 0.25], gk: 0.9, dir: rk.axis ?? -Math.PI / 2, rsv: 0.3 + 0.5 * ((rk.seed * 7.13) % 1) };
    return { mode, amt, g0: [rk.cx, bb.y0], g1: [rk.cx, bb.y1], gk: f.ink === 'heavy' ? 0.6 : 0.55, dir: rk.axis ?? -Math.PI / 2, rsv: 0.3 + 0.5 * ((rk.seed * 7.13) % 1) };
  }
  Object.assign(SIL_NAMES, FORM_NAMES, { slab: '판석' });
  return { build, paint, washParams, anchorsOf, sampleBrush, SIL_NAMES, visBox, footOk, FORM_NAMES };
})();

// ───────────────────────── 옛 이름: 새 바위로 감쌈 ─────────────────────────
const _rkW = () => (typeof cv !== 'undefined' && cv.width) || 1000, _rkH = () => (typeof cv !== 'undefined' && cv.height) || 1000;
// 화면 가장자리에 붙은 바위 (hang이면 옆에서 튀어나온 턱)
function attachedRock(r, W, H, edge, depth, b0, b1, style, hang) {
  const box = edge === 'left' ? { x0: 0, x1: depth, y0: b0, y1: b1 } : { x0: W - depth, x1: W, y0: b0, y1: b1 };
  return buildRock({ kind: hang ? 'ledge' : 'edge', edge, box }, r, W, H);
}
// 홀로 선 바위: 바닥 중심 (cx, by), 폭 w, 높이 h. low면 낮고 넓적한 돌
function freeRock(r, cx, by, w, h, low, style) {
  return buildRock({ kind: low ? 'low' : 'standing', box: { x0: cx - w / 2, x1: cx + w / 2, y0: by, y1: by + h } }, r, _rkW(), _rkH());
}

// R 흙 비탈 (영역 모드, rk.soil): 바위와 다른 어휘 — 끊기는 가는 땅선 · 땅선 위아래 납작한 점 · 풀포기 · 땅선 밑 짧은 가로 결.
// 단단한 윤곽·면 획은 쓰지 않음. 난수는 비탈 자신의 시드로 (그림 난수 r 를 건드리지 않음)
function soilStrokes(rk, U, W, H) {
  let a = Math.floor(((rk.seed || 1) * 7919.13) % 2147483647) | 0;
  const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const R = (lo, hi) => lo + (hi - lo) * r(), out = [], fill = [], top = rk.topPath || [], bb = rk.bb, depth = Math.max(4, bb.h);
  rk.fill = fill;
  if (top.length < 3) return out;
  const mk = (path, o) => { const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    if (path.length < 2 || cum[cum.length - 1] < 3) return null;
    return stroke(Object.assign({ bx: path[0][0], by: path[0][1], th0: 0, Th: 0, L: cum[cum.length - 1], path, pathCum: cum, static: true, seed: r() * 100 }, o)); };
  // 1) 땅선: 2~4 조각, 사이가 뜨고 가늘고 마름
  const nP = Math.round(R(2, 4.4)), n = top.length;
  for (let k = 0; k < nP; k++) {
    const i0 = Math.floor(n * (k + R(0, 0.25)) / nP), i1 = Math.min(n, Math.floor(n * (k + 1 - R(0.05, 0.3)) / nP) + 1);
    const path = top.slice(i0, i1).map(([x, y]) => [x, y + R(-0.5, 0.5) * U * 0.002]);
    const st = mk(path, { line: true, tip: 0.5, widthVar: 0.8, maxW: U * R(0.0035, 0.0065), dark: R(0.32, 0.52), load: 0.7, drain: 0.7, dry: R(0.65, 0.88) });
    if (st) out.push(st);
  }
  // 2) 땅선 밑 짧은 가로 결 3~6 (옅고 마름, 스텐실 안)
  // R3 (사용자 2026-11-28: 비탈 붓터치가 너무 많음): 아래 2)~6) 의 획 수를 약 45% 로. 큰 결 몇 개 + 작은 획 성기게
  for (let k = 0, m = Math.round(R(1.6, 3.4)); k < m; k++) {
    const i0 = Math.floor(R(0, 0.8) * n), len = Math.max(3, Math.floor(n * R(0.1, 0.28))), off = depth * R(0.12, 0.45);
    const path = top.slice(i0, Math.min(n, i0 + len)).map(([x, y]) => [x, y - off]);
    const st = mk(path, { side: true, maxW: depth * R(0.12, 0.25), dark: R(0.1, 0.2) * (1 - off / depth * 0.8), load: 0.8, drain: 0.8, dry: R(0.6, 0.85), pool: 0.05, bristle: 3 });
    if (st) fill.push(st);
  }
  // 3) 납작한 땅 점: 땅선 위아래로 무리 지어
  const span = Math.abs(top[n - 1][0] - top[0][0]);
  for (let c = 0, nc = r() < 0.35 ? 2 : 1; c < nc; c++) {
    const q = top[Math.floor(R(0.05, 0.95) * n)], ds = groundDots(r, q[0], q[1] - H * 0.004, Math.min(span * 0.2, W * 0.1), H * 0.7);
    out.push(...ds.slice(0, Math.max(5, Math.round(ds.length * (c ? 0.4 : 0.65)))));   // 둘째 무리는 더 성기게
  }
  // 4) 풀포기 한 무리: 포기 3~6개, 갈래 3~5 (예전 grassTufts 6~15포기 × 두 무리는 너무 빽빽)
  // R4 (C3 요청 1): compose 가 단 rk.noGrass([x0,x1] 구간들, 그 비탈 위 포기 밑동 ±0.12W) 안이면 구간 밖 가장 가까운 윗변 점으로 옮김.
  //  옮길 곳이 없으면 그리되 버림 (난수 수는 그대로라 뒤 5)·6) 획은 같음)
  { let q = top[Math.floor(R(0.1, 0.9) * n)], drop = false;
    const sp = Math.min(span * 0.1, W * 0.05), plantH = H * 0.35;
    if (inNoGrass(rk, q[0], sp)) { let best = null; for (const p of top) if (p[0] > 1 && p[0] < W - 1 && !inNoGrass(rk, p[0], sp) && (!best || Math.abs(p[0] - q[0]) < Math.abs(best[0] - q[0]))) best = p; if (best) q = best; else drop = true; }
    for (let k = 0, m = Math.round(R(3, 6.4)); k < m; k++) {
      const x = q[0] + (r() + r() - 1) * sp, h = plantH * R(0.03, 0.06), nb = Math.round(R(3, 5.4)), lean = R(-0.4, 0.4);
      for (let b = 0; b < nb; b++) (drop ? [] : out).push(stroke({ bx: x + R(-1, 1) * h * 0.15, by: q[1] + R(-0.2, 0.2) * h, th0: Math.PI / 2 + lean + (b - nb / 2) * R(0.25, 0.4), Th: R(-0.4, 0.4), L: h * R(0.6, 1.1),
        maxW: h * R(0.08, 0.12), tip: 0, widthVar: 0.6, dark: R(0.4, 0.85), load: 0.9, drain: 0.4, dry: 0.4, static: true, seed: r() * 100 }));
    } }
  // R2 (C 요청: 비탈 아래 경계가 떠 보임): 땅선 아래 다각형 밖으로 화면 밑까지 옅은 바림 띠 2~3 + 가로 결. 아래로 갈수록 옅고 성김
  // (다각형·받침은 그대로. 스텐실 밖 획이라 화면 안으로만 자름. 위 1)~4) 뒤에 뽑아 기존 획은 같음)
  const thAt = x => { const yb = rockBottomAt(rk, x), yt = rockTopAt(rk, x); return yb != null && yt != null ? Math.max(4, yt - yb) : depth * 0.4; };
  const th = top.reduce((m, q) => m + thAt(q[0]), 0) / n, inS = (x, y) => x > 1 && x < W - 1 && y > 2 && y < H - 1;
  for (let j = 1, nb = r() < 0.6 ? 1 : 2; j <= nb; j++) {
    const i0 = Math.floor(n * R(0, 0.3)), i1 = Math.min(n, i0 + Math.max(4, Math.floor(n * R(0.5, 0.95)))), off = th * (0.55 + 0.85 * j) + J2(r, th * 0.15);
    const path = top.slice(i0, i1).map(([x, y]) => [x, y - off]).filter(q => inS(q[0], q[1]));
    const st = path.length >= 3 && mk(path, { side: true, maxW: Math.min(H * 0.06, th * R(0.7, 1.1)), dark: R(0.09, 0.15) * (1 - 0.22 * j), load: 0.9, drain: R(0.85, 1.05), dry: R(0.45, 0.65), pool: 0.04, bristle: R(3, 4.5) });
    if (st) out.push(st);
  }
  for (let k = 0, m = Math.round(R(3, 5.4)); k < m; k++) {
    const big = k < 2, t = Math.pow(r(), 1.6), q = top[Math.floor(R(0.03, 0.97) * n)], off = th * (0.5 + 3.2 * t), x0 = q[0] + J2(r, span * 0.03), y0 = q[1] - off;   // 앞 둘은 큰 결, 나머지는 짧은 결
    const len = Math.min(span * R(0.06, 0.14), W * 0.12) * (1 - t * 0.4) * (big ? 1.25 : 0.6), sgn = r() < 0.5 ? 1 : -1, slope = (top[n - 1][1] - top[0][1]) / Math.max(1, top[n - 1][0] - top[0][0]);
    const path = [[x0, y0], [x0 + sgn * len * 0.5, y0 + sgn * len * 0.5 * slope + J2(r, th * 0.05)], [x0 + sgn * len, y0 + sgn * len * slope]].filter(p => inS(p[0], p[1]));
    const st = path.length >= 2 && mk(sgn > 0 ? path : path.reverse(), { side: true, maxW: Math.min(H * 0.02, th * R(0.18, 0.32)) * (big ? 1.15 : 0.8), dark: R(0.16, 0.28) * (1 - t * 0.6) * (big ? 1.1 : 0.75), load: 0.8, drain: R(0.9, 1.1), dry: R(0.65, 0.88), pool: 0.03, bristle: R(1.8, 2.8) });
    if (st) out.push(st);
  }
  return out;
}
const J2 = (r, a) => (r() * 2 - 1) * a;
// R4: compose 가 단 풀 금지 구간 (rk.noGrass = [[x0, x1], ...], 포기 밑동 ±0.12W). 풀 무리 가운데 x 와 반폭 sp
function inNoGrass(rk, x, sp = 0) { for (const s of (rk && rk.noGrass) || []) if (x + sp > Math.min(s[0], s[1]) && x - sp < Math.max(s[0], s[1])) return true; return false; }
// (예전) 질감 코드별 획 — 지금은 비탈(bank)에만 씀
function rockStrokes(rock, r, U, W, H) {
  const R = (a, b) => a + (b - a) * r();
  const out = [];
  if (rock.tex !== 'bank' || !rock.topPath) return out;
  const top = rock.topPath;
  const a = Math.floor(R(0, 0.3) * top.length), b = Math.min(top.length - 1, a + Math.floor(R(0.5, 0.9) * top.length));
  const path = top.slice(a, b + 1), cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  if (path.length > 1) out.push(stroke({ bx: path[0][0], by: path[0][1], th0: 0, Th: 0, L: cum[cum.length - 1], path, pathCum: cum, tip: 0.4, widthVar: 0.8,
    maxW: H * R(0.012, 0.02), dark: R(0.3, 0.45), load: 0.7, drain: 0.6, dry: 0.85, static: true, seed: r() * 100 }));
  return out;
}
const FILL_CFG = { bank: { n: [2, 3], w: [0.5, 0.8], d: [0.2, 0.32], load: [0.6, 0.8], dry: [0.6, 0.85], fade: true } };
function rockFill(rock, r) {
  const R = (a, b) => a + (b - a) * r(), bb = rock.bb, out = [];
  if (rock.tex !== 'bank' || !rock.topPath) return out;
  const cfg = FILL_CFG.bank, n = Math.round(R(...cfg.n)), top = rock.topPath;
  for (let k = 0; k < n; k++) {
    const w = bb.h * R(...cfg.w), off = k * w * R(0.4, 0.7) + w * 0.3;
    const a = Math.floor(R(0, 0.25) * top.length), b = Math.min(top.length - 1, a + Math.floor(R(0.55, 1) * top.length));
    const path = top.slice(a, b + 1).map(([x, y]) => [x, y - off]), cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    if (path.length > 1) out.push(stroke({ side: true, bx: path[0][0], by: path[0][1], th0: 0, Th: 0, L: cum[cum.length - 1], path, pathCum: cum,
      maxW: w, dark: R(...cfg.d) * (1 - 0.3 * k), load: R(...cfg.load), drain: 0.7, dry: R(...cfg.dry), pool: 0.12, static: true, seed: r() * 100 }));
  }
  return out;
}
// (예전) 선으로 긋는 땅 — 이제는 거의 쓰지 않음
function groundStrokes(r, W, U, x0, x1, yAt, dense, noLine) {
  const R = (a, b) => a + (b - a) * r();
  const out = [];
  let x = noLine ? x1 : x0;
  while (x < x1 - 4) {
    const len = Math.min(x1 - x, W * R(0.15, 0.4));
    const ang = Math.atan2(yAt(x + len) - yAt(x), len);
    out.push(stroke({ bx: x, by: yAt(x) + R(-1, 1) * 0.003 * U, th0: ang + R(-0.04, 0.04), Th: R(-0.06, 0.06), L: len,
      maxW: U * R(0.003, 0.006), line: true, dark: R(0.4, 0.6), load: 0.7, drain: 0.5, dry: 0.85, static: true, seed: r() * 100 }));
    x += len + W * R(0.01, 0.06);
  }
  const nt = Math.round((x1 - x0) / W * R(10, 22) * (dense || 1));
  for (let k = 0; k < nt; k++) {
    const tx = R(x0, x1), ty = yAt(tx), nb = Math.round(R(2, 4));
    for (let b = 0; b < nb; b++)
      out.push(stroke({ bx: tx + R(-1, 1) * 0.004 * U, by: ty, th0: Math.PI / 2 + R(-1.0, 1.0), Th: R(-0.3, 0.3), L: U * R(0.007, 0.02),
        maxW: U * R(0.0018, 0.003), tip: 0, widthVar: 0.5, dark: R(0.55, 0.85), load: 0.9, drain: 0.4, dry: 0.3, static: true, seed: r() * 100 }));
  }
  return out;
}
// 땅 점: 포기 좌우로 납작한 점 8~18개, 한쪽이 두 배 촘촘 (레퍼런스 NMK_218846 등)
function groundDots(r, cx, y, span, H) {
  const R = (a, b) => a + (b - a) * r(), out = [], n = Math.round(R(8, 18)), dense = r() < 0.5 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    let dx = (r() + r() + r() - 1.5) * span * 0.8;
    if (Math.sign(dx) !== dense && r() < 0.5) dx = -dx;
    const d = H * R(0.006, 0.014);
    out.push(stroke({ role: 'dot', dot: true, dotShape: 'round', bx: cx + dx - d / 2, by: y + Math.abs((r() + r() - 1) * 0.02 * H) - 0.004 * H,
      th0: R(-0.25, 0.25), Th: 0, L: d, maxW: d * R(0.4, 0.55), dark: R(0.3, 0.9), pool: 0.15, load: 1, drain: 0.1, dry: 0.1, static: true, seed: r() * 100 }));
  }
  return out;
}
// 작은 풀포기: 3~6갈래 짧은 획을 6~15개 흩뿌림 (강국충)
function grassTufts(r, cx, y, span, plantH) {
  const R = (a, b) => a + (b - a) * r(), out = [], n = Math.round(R(6, 15));
  for (let k = 0; k < n; k++) {
    const x = cx + (r() + r() - 1) * span, h = plantH * R(0.03, 0.06), nb = Math.round(R(3, 6)), lean = R(-0.4, 0.4);
    for (let b = 0; b < nb; b++)
      out.push(stroke({ bx: x + R(-1, 1) * h * 0.15, by: y + R(-0.2, 0.2) * h, th0: Math.PI / 2 + lean + (b - nb / 2) * R(0.25, 0.4), Th: R(-0.4, 0.4), L: h * R(0.6, 1.1),
        maxW: h * R(0.08, 0.12), tip: 0, widthVar: 0.6, dark: R(0.4, 0.85), load: 0.9, drain: 0.4, dry: 0.4, static: true, seed: r() * 100 }));
  }
  return out;
}
// 흙 비탈: 곡선 윗변 + 아래로 흐려지는 바림. 바위 목록에 'bank'로 들어가 셰이더로 칠함
function slopeBank(r, W, H, g, xa, xb, o) {
  const R = (a, b) => a + (b - a) * r(), top = [], m = 24, depth = H * R(0.05, 0.1);
  for (let k = 0; k <= m; k++) { const x = xa + (xb - xa) * k / m; top.push([x, g(x)]); }
  const pts = top.concat(top.slice().reverse().map(([x, y], i) => [x + R(-1, 1) * 2, y - depth * (0.7 + 0.3 * Math.sin(i / m * Math.PI))]));
  const rk = finishRock(pts, r, 'bank', 'bank', [(xa + xb) / 2, g((xa + xb) / 2) - depth * 0.3]);
  rk.topPath = top; rk.parts = []; rk.occl = [];
  if (o && o.soil != null) rk.soil = !!o.soil;     // R: 땅 어휘 표지 (영역 모드). 없으면 Rock.flatten 이 같은 목록에 form 바위가 있을 때 붙임
  return rk;
}

// ───────────────────────── 바위 면 그리기 (WebGL) ─────────────────────────
// 면: 중심(e=0)→윤곽(e=1). u_mode 0 담묵 바림, 1 먹 채움, 2 한쪽 짙고 사라짐(그라데이션), 3 얼룩, 4 젖은 번짐(물 자국 테), 5 빈 면
// 그라데이션 t는 u_g0(옅은 쪽)→u_g1(짙은 쪽). 다른 모드도 u_gk만큼 같은 쪽으로 기움
const VS_WASH = `attribute vec2 a_pos; attribute float a_e; uniform vec2 u_res; varying float v_e; varying vec2 v_p;
void main(){ v_e=a_e; v_p=a_pos; gl_Position = vec4(a_pos/u_res*2.0-1.0, 0.0, 1.0); }`;
const FS_WASH = () => `precision highp float;
varying float v_e; varying vec2 v_p; uniform vec3 u_ink; uniform float u_seed; uniform float u_h; uniform float u_amt;
uniform float u_mode; uniform float u_dir; uniform vec2 u_g0; uniform vec2 u_g1; uniform float u_gk; uniform float u_rsv; uniform float u_cov;
${NOISE_GLSL}
void main(){
  vec2 p = v_p / u_h * 1000.0;
  vec2 dv = vec2(cos(u_dir), sin(u_dir)), nv = vec2(-dv.y, dv.x);
  float along = dot(p, dv), across = dot(p, nv);
  float warp = fbm(p/90.0 + u_seed*5.0) * 40.0;
  float grain = noise(vec2((across + warp)/3.5, along/22.0) + u_seed*3.0);
  float reserve = smoothstep(0.38 + 0.2*u_rsv, 0.66 + 0.2*u_rsv, fbm(p/180.0 + u_seed*7.0) + 0.3*v_e);   // 흰 남김
  vec2 gd = u_g1 - u_g0;
  float t = clamp(dot(v_p - u_g0, gd) / max(1.0, dot(gd, gd)), 0.0, 1.0);
  float soft = 0.55 + 0.9*fbm(p/140.0 + u_seed);
  float body;
  if (u_mode < 0.5) body = 0.075 * soft * reserve;
  else if (u_mode < 1.5) body = 0.17 * soft * mix(1.0, reserve, 0.5) * (0.8 + 0.4*grain);
  else if (u_mode < 2.5) body = (0.015 + 0.22*t*t) * soft * mix(1.0, reserve, 0.5);
  else if (u_mode < 3.5) { float m = fbm(p/55.0 + u_seed*13.0); float blob = smoothstep(0.47, 0.6, m); float ring = 1.0 - smoothstep(0.0, 0.06, abs(m - 0.5));
    body = (0.025 + 0.11*blob + 0.02*ring) * soft; }
  else if (u_mode < 4.5) { float m = fbm(p/130.0 + u_seed*17.0); float tide = 1.0 - smoothstep(0.0, 0.05, abs(m - 0.52));
    body = (0.06 + 0.08*smoothstep(0.35, 0.75, m)) * soft + 0.03*tide; }
  else body = 0.02 * soft * reserve;
  if (u_mode < 1.5 || u_mode > 2.5) body *= mix(1.0, 0.35 + 1.1*t, u_gk);
  float rim = smoothstep(0.82, 1.0, v_e + (noise(p/9.0)-0.5)*0.12);
  float a = clamp(body + 0.05*rim*soft*(u_mode > 1.5 && u_mode < 2.5 ? t : 1.0), 0.0, 1.0);
  a *= (1.0 - smoothstep(0.985, 1.03, v_e)) * u_amt;
  gl_FragColor = u_cov > 0.5 ? vec4(a) : vec4(u_ink*a, a);      // u_cov: 붓 층 덮개 버퍼 (orchid.js INK_COV)
}`;
let _washProg = null, _washBuf = null;
function washGL() { if (!_washProg) { _washProg = compile(VS_WASH, FS_WASH()); _washBuf = gl.createBuffer(); } }
function _washDraw(v) {                            // 정점 (x, y, e) 삼각형 목록을 바림 프로그램으로
  washGL(); gl.useProgram(_washProg);
  gl.bindBuffer(gl.ARRAY_BUFFER, _washBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
  const lp = gl.getAttribLocation(_washProg, 'a_pos'), le = gl.getAttribLocation(_washProg, 'a_e');
  gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 12, 0);
  gl.enableVertexAttribArray(le); gl.vertexAttribPointer(le, 1, gl.FLOAT, false, 12, 8);
  gl.uniform2f(gl.getUniformLocation(_washProg, 'u_res'), cv.width, cv.height);
  gl.drawArrays(gl.TRIANGLES, 0, v.length / 3);
  gl.disableVertexAttribArray(lp); gl.disableVertexAttribArray(le);
}
function _fan(p) { const v = []; for (let i = 1; i < p.length - 1; i++) v.push(p[0][0], p[0][1], 0, p[i][0], p[i][1], 0, p[i + 1][0], p[i + 1][1], 0); return v; }
// 바림 (스텐실은 drawRockFill이 설정)
function drawRockWash(rock) {
  const p = rock.pts, v = [];
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; v.push(rock.cx, rock.cy, 0, a[0], a[1], 1, b[0], b[1], 1); }
  washGL(); gl.useProgram(_washProg);
  const wp = _RK.washParams(rock), U = n => gl.getUniformLocation(_washProg, n);
  gl.uniform3f(U('u_ink'), 0.07, 0.065, 0.06);
  gl.uniform1f(U('u_seed'), rock.seed);
  gl.uniform1f(U('u_amt'), wp.amt * (rock.brushed ? 0.55 : 1));   // 붓 층(brush.rock): 바림을 줄이고 면은 측필 획이 맡음
  gl.uniform1f(U('u_cov'), typeof INK_COV !== 'undefined' ? INK_COV : 0);
  gl.uniform1f(U('u_mode'), wp.mode);
  gl.uniform1f(U('u_dir'), wp.dir);
  gl.uniform2f(U('u_g0'), wp.g0[0], wp.g0[1]);
  gl.uniform2f(U('u_g1'), wp.g1[0], wp.g1[1]);
  gl.uniform1f(U('u_gk'), wp.gk);
  gl.uniform1f(U('u_rsv'), wp.rsv);
  gl.uniform1f(U('u_h'), cv.height);
  _washDraw(v);
}
// 면 그리기: 스텐실 비트0 = 자기 윤곽(짝홀), 비트1 = 앞 돌(occl). 비트가 01인 곳에만 면 획, 그다음 바림을 한 번씩(겹친 부채꼴 이중 칠 방지)
function drawRockFill(rock) {
  const p = rock.pts;
  if (!p || p.length < 3) return;
  gl.enable(gl.STENCIL_TEST);
  gl.stencilMask(0xff); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT);
  gl.colorMask(false, false, false, false);
  gl.stencilFunc(gl.ALWAYS, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
  gl.stencilMask(0x01); _washDraw(_fan(p));
  gl.stencilMask(0x02); for (const q of rock.occl || []) if (q && q.length > 2) _washDraw(_fan(q));
  for (const q of rock.holePolys || []) _washDraw(_fan(q));   // 구멍: 면·바림에서 뺌 (form 바위)
  gl.stencilMask(0xff);
  gl.colorMask(true, true, true, true);
  gl.stencilFunc(gl.EQUAL, 1, 0x03); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
  if (rock.fill && rock.fill.length) drawStrokes(rock.fill);
  gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
  drawRockWash(rock);
  gl.disable(gl.STENCIL_TEST);
}

// ───────────────────────── 공개 인터페이스 (window.Rock) ─────────────────────────
// 구도 계획(engine/compose.js)과 그림 엔진(orchid.js)은 바위·땅을 이 인터페이스로만 다룸.
// 좌표는 캔버스 픽셀, y는 위로(0=아래).
// 받침 자리 다시 계산 (예전 이름)
function rockAnchors(rk, spec, W, H) {
  if (rk.form) return rk.anchors;
  if (spec && spec.open) rk.dir = spec.open;
  rk.vb = rk.vb || _RK.visBox(rk.bb, W, H, rk.pts);
  return _RK.anchorsOf(rk, W, H, rk.ledgeRecs || [], (rk.anchors && rk.anchors.under || []).map(u => [u.x, u.y]));
}
// spec → 바위. kind: edge | ledge | standing | low | top. 자세한 형식은 CONTRACT.md
function buildRock(spec, r, W, H) { return _RK.build(spec, r, W, H); }
window.Rock = {
  build: buildRock,
  topAt: rockTopAt, bottomAt: rockBottomAt, sideAt: rockSideAt, contains: (rk, x, y) => pointInPoly(rk.pts, x, y),
  // 그릴 목록: 바위와 곁돌·겹 돌(parts)을 한 줄로 (뒤 → 앞)
  flatten: list => {
    // R: 영역 모드(같은 목록에 form 바위가 있음)의 흙 비탈은 땅 어휘(soil)로. default 목록에는 form 바위가 없어 그대로
    if (list.some(rk => rk && rk.form)) for (const rk of list) if (rk && rk.tex === 'bank' && rk.soil == null) rk.soil = true;
    return list.flatMap(rk => [rk].concat(rk.parts || []));
  },
  // 붓 획 만들기: 면 획(rk.fill, 스텐실 안)과 윤곽·태점·질감 획(반환값). 곁돌은 각자 paint. U: 붓 굵기 기준 길이
  paint: (rk, r, U, W, H) => _RK.paint(rk, r, U, W, H),
  // 면 그리기 (render 안에서, 획보다 먼저)
  drawFace(rk) { drawRockFill(rk); },
  // 디버그·시험용: 실루엣 이름
  names: _RK.SIL_NAMES,
  // 바위·석란 2차: spec.form 형태 이름, 밑 규칙 (테두리에도 땅에도 닿지 않으면서 밑 처리도 없으면 false)
  formNames: _RK.FORM_NAMES, footOk: (rk, W, H) => _RK.footOk(rk, W, H),
  // 땅
  slopeBank, groundDots, grassTufts, groundStrokes,
  // 옛 이름 (compose.js가 다 옮기기 전까지)
  attachedRock, freeRock,
};
