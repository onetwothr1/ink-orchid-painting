/*
 * 포기 문법 (grammar.js, window.Grammar) — 문법 층. 부채+봉안(기존 growClump) 밖의 부품:
 * 덩이(mass)·바람 띠(wind)·흩은 작은 포기(scatter)·층층 도수(cascade), 그리고 선택 단계인 주인공 잎(hero).
 * cl.part 가 없거나 'fan' 이고 cl.hero 가 없으면 기존 growClump 가 그림(결과 동일).
 *
 * 좌표는 캔버스 픽셀, y 위로(0=아래). 잎은 orchid.js 의 newLeaf 로 만들고 finishLeaf 로 마무리한다(잎 객체 형식 동일).
 * 새 결정은 모두 새 난수 줄기 'give:<포기번호>:<부품>' 에서 뽑는다(계획 후보 난수 r 는 fan 의 growClump 에만 넘김).
 */
(function () {
  'use strict';
  const PARTS = ['fan', 'mass', 'wind', 'scatter', 'cascade'];

  // ── 작은 도구 ──
  const Rn = (g, a, b) => a + (b - a) * g();
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  // 포기 하나에 딸린 다른 밑동: 원래 포기 객체를 원형으로 삼아 bx·by 만 바꿈 (newLeaf·finishLeaf 가 그대로 읽음)
  const at = (cl, x, y, o) => Object.assign(Object.create(cl), { bx: x, by: y }, o || {});
  // 획 하나가 화면 가장자리에 닿기까지의 거리와 닿는 가장자리
  function rayToFrame(x, y, a, W, H) {
    const c = Math.cos(a), s = Math.sin(a);
    let best = 1e9, edge = null;
    if (c > 1e-6) { const t = (W - x) / c; if (t < best) { best = t; edge = 'right'; } }
    if (c < -1e-6) { const t = -x / c; if (t < best) { best = t; edge = 'left'; } }
    if (s > 1e-6) { const t = (H - y) / s; if (t < best) { best = t; edge = 'top'; } }
    if (s < -1e-6) { const t = -y / s; if (t < best) { best = t; edge = 'bottom'; } }
    return { d: Math.max(0, best), edge };
  }
  // 다각형 경계까지의 거리 (점 (x,y)에서 방향 a). 못 만나면 0
  function rayToPoly(x, y, a, pts) {
    const dx = Math.cos(a), dy = Math.sin(a);
    let best = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((p[0] - x) * ey - (p[1] - y) * ex) / den, u = ((p[0] - x) * dy - (p[1] - y) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);   // 가장 먼 교점: 오목한 윤곽에서도 바깥 경계까지
    }
    return best;
  }
  function seedOf(plan) {
    if (plan && plan.seed != null) return plan.seed;
    if (plan && plan.card && plan.card.seed != null) return plan.card.seed;
    return (window.P && P.seed) || 0;
  }
  // 문법 줄기: (시드, 포기번호, 부품) + 후보마다 다른 밑동 자리(같은 시드의 후보 4개가 서로 다르게)
  function giveRng(cl, plan, part) {
    const i = plan && plan.clumps ? plan.clumps.indexOf(cl) : 0;
    const mix = (Math.round(cl.bx * 13.7) * 31 + Math.round(cl.by * 7.3)) | 0;
    return mulberry32((hashKey(seedOf(plan), 'give:' + i + ':' + part) ^ mix) >>> 0);
  }
  function prep(cl) {
    cl.rb = Math.max(2.5, cl.wU * 0.014 * (cl.sub ? 0.8 : 1));
    if (!cl.cross) cl.cross = [];
  }

  // ───────── 주인공 잎 (hero): 다른 잎보다 먼저(그리는 순서), 길게, 주 勢 방향으로 화폭을 가로지르는 1~3가닥 ─────────
  // 모양(mode):
  //   'exit'  — 勢를 따라 곧게 멀리 가서 화면 밖으로 나감 (가장자리 하나만 허용). 전체의 약 25~35%
  //   'arc'   — 솟았다가 크게 휘어 돌아 화면 안에서 끝이 처지거나 되돌아 내려옴 (민영익·추사의 긴 호)
  //   'sweep' — 勢 쪽으로 낮게 길게 뻗고 끝이 처짐
  //   'counter' — 반세: 반대쪽으로 호를 그리며 낮게 휘어 내려옴 (둘째 가닥에 잘 나옴)
  //   'upright' — 높이 솟았다가 끝이 넘어짐 (셋째 가닥)
  // 후보 여러 개 중 고름: 주인공끼리·이미 그은 잎(others)과의 교차 벌점(evalCand), 바위를 뚫으면 큰 벌점, 많이 잘리면 벌점
  const HERO_MODES = [{ exit: 0.26, arc: 0.5, sweep: 0.24 }, { counter: 0.55, arc: 0.3, exit: 0.15 }, { upright: 0.7, arc: 0.3 }];
  function pickMode(g, w) { let x = g() * Object.values(w).reduce((a, b) => a + b, 0); for (const k in w) { x -= w[k]; if (x <= 0) return k; } return Object.keys(w)[0]; }
  function rockHits(lf, rocks) {
    if (!rocks || !rocks.length || !window.Rock) return 0;
    let n = 0;
    for (let i = 4; i <= TSEG; i++) for (const rk of rocks) if (Rock.contains(rk, lf.px[i], lf.py[i])) { n++; break; }
    return n;
  }
  function heroes(cl, g, W, H, nH, others, rocks, modes) {
    const s = cl.s, st = cl.style, out = [];
    const T = cl.target, tipA = Math.atan2(T[1] - cl.by, T[0] - cl.bx);
    const placed = (others || []).slice(), narrow = W / H < 0.7;
    const used = [];
    for (let k = 0; k < Math.min(3, nH); k++) {
      let mode = modes ? modes[k] : pickMode(g, HERO_MODES[k]);
      // 반세 쪽 여백이 좁으면(밑동이 그쪽 테두리 가까이) 반세 대신 솟았다 넘어지는 가닥
      const backRoom = s > 0 ? cl.bx - W * 0.03 : W * 0.97 - cl.bx;
      if (mode === 'counter' && backRoom < W * 0.12) mode = 'upright';
      let best = null;
      for (let t = 0; t < 8; t++) {
        let a, side, Th, q, L, aim = true, exitEdge = null;
        if (mode === 'exit' || mode === 'sweep') {
          a = mode === 'exit' ? tipA + s * Rn(g, -14, 8) * DEG : tipA + s * Rn(g, 8, 30) * DEG;   // sweep: 勢 쪽으로 더 눕게
          const fr = rayToFrame(cl.bx, cl.by, a, W, H);
          if (fr.d < cl.Lm * 0.5) continue;
          side = Math.cos(a) >= 0 ? 1 : -1;
          if (mode === 'exit') { L = Math.min(fr.d * Rn(g, 1.04, 1.2), Math.max(W, H) * 1.1); exitEdge = fr.edge; Th = -side * Rn(g, 0.45, 0.9); q = Rn(g, 1.8, 3.0); }
          else { L = Math.max(fr.d * Rn(g, 0.7, 0.9), cl.Lm * 1.4); Th = -side * Rn(g, 0.9, 1.6); q = Rn(g, 2.0, 3.2); }
        } else {
          // 호: 시작 방향을 정하고 휨을 크게 줘서 화면 안에서 돌아 내려오게. 길이는 화면 안 남은 높이·너비로 제한
          aim = false;
          if (mode === 'counter') { side = -s; const tight = backRoom < W * 0.35;   // 좁으면 높이 솟았다가 반대쪽으로 넘어감
            a = Math.PI / 2 + s * (tight ? Rn(g, 0, 12) : Rn(g, 15, 45)) * DEG; Th = -side * (tight ? Rn(g, 1.1, 1.9) : Rn(g, 1.5, 2.5)); q = Rn(g, 1.1, 1.7); }
          else if (mode === 'upright') { side = g() < 0.75 ? s : -s; a = Math.PI / 2 - side * Rn(g, -5, 15) * DEG; Th = -side * Rn(g, 1.2, 2.2); q = Rn(g, 1.6, 2.6); }
          else if (narrow) { side = s; a = Math.PI / 2 - s * Rn(g, 0, 18) * DEG; Th = -side * Rn(g, 1.8, 2.8); q = Rn(g, 1.6, 2.4); }   // 세로 족자: 높이 솟아 위에서 돌아 내려옴
          else { side = s; a = Math.PI / 2 - s * Rn(g, 5, 35) * DEG; Th = -side * Rn(g, 1.6, 2.7); q = Rn(g, 1.0, 1.6); }
          Th *= clamp(st.arch, 0.7, 1.4);
          const up = Math.max(H * 0.12, H * 0.95 - cl.by), sideRoom = side > 0 ? W * 0.97 - cl.bx : cl.bx - W * 0.03;
          // 호의 높이 ≈ L·0.45~0.6, 옆 폭 ≈ L·0.5: 화면 안에 들 만큼만
          L = Math.min(cl.Lm * Rn(g, 1.9, 3.0), up / Rn(g, 0.45, 0.6) * (narrow ? 1.2 : 1), Math.max(sideRoom, W * 0.12) / (narrow && mode === 'arc' ? Rn(g, 0.3, 0.42) : Rn(g, 0.4, 0.55)), Math.max(W, H) * 1.1);
          L = Math.max(L, cl.Lm * 1.3);
        }
        if (used.some(u => Math.abs(angN(u - a)) < 16 * DEG)) continue;   // 주인공끼리 나란히 가지 않게
        Th = clamp(Th, -2.8, 2.8);
        const o = { th0: aim ? a - side * 0.4 * Th : a, Th, L, q,
          turns: makeTurns(g, g() < 0.5 ? 1 : 2, { turns: Math.max(1, st.turns) }) };
        const lf = newLeaf(cl, g, k === 0 ? 'main' : 'long2', o);
        lf.bx = cl.bx + (g() * 2 - 1) * cl.rb * 0.5; lf.by = cl.by;
        // 꺾임(전절이 크게 꺾인 곳): 화풍의 kink 와 별도로 일부 가닥에
        if (!lf.kinkA && g() < 0.25 + 0.4 * (st.kink || 0)) { lf.kinkU = Rn(g, 0.35, 0.6); lf.kinkA = Math.sign(Th || -s) * Rn(g, 10, 24) * DEG; lf.Th *= 0.7; }
        lf.maxW *= Rn(g, 1.0, 1.15);
        lf.tip = 0;                                    // 끝은 날카롭게 빠짐
        lf.hero = k + 1; lf.heroMode = mode; lf.chord = a;
        if (aim) aimLeaf(lf, [cl.bx + Math.cos(a) * L, cl.by + Math.sin(a) * L]);
        // 화면 밖으로 나가는 것은 'exit' 가닥의 그 가장자리뿐. 다른 가닥은 포기가 허용받은 가장자리라도 안에서 끝냄(밑변은 그대로)
        const allow = exitEdge ? { [exitEdge]: true } : {};
        if (cl.allow && cl.allow.bottom && cl.by < H * 0.04) allow.bottom = true;   // 밑동이 화면 밑에 있을 때만
        finishLeaf(lf, at(cl, cl.bx, cl.by, { allow }), W, H);
        const ev = evalCand(lf, placed, cl, null);
        const hits = rockHits(lf, rocks);
        const ex = lf.px[TSEG], ey = lf.py[TSEG], outT = !exitEdge && (ex < 0 || ex > W || ey < 0 || ey > H);
        const key = ev.score + (lf.shrunk > 3 ? 0.5 * (lf.shrunk - 3) : 0) + hits * 3 + (outT ? 6 : 0);   // 나가지 않을 가닥이 나가면 큰 벌점
        if (!best || key < best.key) best = { lf, ev, key, hits };
        if (key < 0.3) break;
      }
      if (!best || best.hits > 2) continue;              // 바위를 뚫는 가닥밖에 없으면 그 가닥은 뺌
      for (const p of best.ev.xs) cl.cross.push(p);
      best.lf.back = false;
      used.push(best.lf.chord);
      placed.push(best.lf); out.push(best.lf);
    }
    return out;
  }
  // 가닥 모양은 계획 후보와 무관한 줄기에서 정함: 후보 4개가 같은 모양을 쓰므로 후보 고르기(scoreCard 의 가로지름 점수 등)가
  // 화면 밖으로 나가는 가닥만 골라 내는 치우침이 생기지 않음 (exit 비율이 HERO_MODES 의 값대로)
  function heroModes(cl, plan) {
    const i = plan && plan.clumps ? plan.clumps.indexOf(cl) : 0;
    const m = mulberry32(hashKey(seedOf(plan), 'give:' + i + ':heroMode'));
    return HERO_MODES.map(w => pickMode(m, w));
  }
  function rocksOf(plan) {
    try { return plan && plan.rocks && window.Rock ? Rock.flatten(plan.rocks) : []; } catch (e) { return []; }
  }

  // ───────── 부채 + 주인공 잎: 주인공을 먼저 긋고, 나머지는 기존 growClump (조금 짧게, 잎 수는 주인공만큼 덜) ─────────
  // 부채를 먼저 계산하고(잎 수는 주인공만큼 덜, 길이는 0.7~0.85배) 주인공을 부채 잎과의 교차를 보며 고른 뒤,
  // 배열(그리는 순서)에서는 주인공을 앞에 둠
  function fanHero(cl, r, g, W, H, rocks, modes) {
    prep(cl);
    const nH = Math.max(0, Math.min(3, cl.hero | 0));
    const save = { Lm: cl.Lm, target: cl.target, n: cl.n };
    const k = Rn(g, 0.7, 0.85);
    cl.Lm = save.Lm * k;
    cl.target = [cl.bx + (save.target[0] - cl.bx) * k, cl.by + (save.target[1] - cl.by) * k];
    cl.n = Math.max(3, save.n - nH);
    const fan = growClump(cl, r, W, H);              // cl.cross 를 새로 만듦
    cl.Lm = save.Lm; cl.target = save.target;
    const hs = heroes(cl, g, W, H, nH, fan, rocks, modes);
    cl.n = fan.length + hs.length;
    return hs.concat(fan);
  }

  // ───────── 덩이 (mass): 실루엣이 생성을 이끄는 유일한 부품 ─────────
  // cl.shape = { pts: [[x,y],...] } (y 위로) 가 있으면 그 윤곽을, 없으면 勢 쪽으로 기운 둔덕 윤곽을 만듦.
  // 순서: 윤곽 끝까지 닿는 긴 뼈대 잎 → 점점 짧은 채움 잎(길이 순) → 잎집. 밑동은 2~4곳.
  // 농담 층: 뒤(담묵, back + tone 0.7) / 가운데(back) / 앞(농묵). 그리는 순서는 뒤 → 앞.
  function massShape(cl, g, W, H) {
    // 勢 쪽으로 기운 반타원 둔덕: 가로 반지름 Rx, 세로 Ry, 위로 갈수록 勢 쪽으로 밀림(skew). 윗변(arc)이 잎 끝이 닿을 경계
    const s = cl.s, Rx = cl.Lm * Rn(g, 0.8, 1.1), Ry = cl.Lm * Rn(g, 0.55, 0.85), skew = Rn(g, 0.25, 0.6), off = g() * 100;
    const cx = cl.bx + s * Rx * Rn(g, 0.1, 0.3), arc = [];
    for (let i = 0; i <= 24; i++) {
      const t = Math.PI * i / 24, k = 0.85 + 0.3 * noise1(off + i * 0.5);
      const ly = Math.sin(t) * Ry * k, lx = -s * Math.cos(t) * Rx * k;   // 勢 반대쪽 끝(i=0)에서 勢 쪽 끝(i=24)으로
      arc.push([clamp(cx + lx + s * skew * ly, W * 0.02, W * 0.98), clamp(cl.by + ly, H * 0.01, H * 0.97)]);
    }
    if (s < 0) arc.reverse();                                       // 언제나 왼→오
    return { arc, pts: arc.concat([[arc[arc.length - 1][0], cl.by], [arc[0][0], cl.by]]) };
  }
  // 윤곽의 윗변(arc): cl.shape.arc 가 없으면 다각형에서 밑변보다 높은 점들
  function arcOf(shape, by) {
    if (shape.arc) return shape.arc;
    const a = shape.pts.filter(p => p[1] > by + 1);
    return a.length >= 2 ? a.slice().sort((p, q) => p[0] - q[0]) : shape.pts;
  }
  function arcPoint(arc, u) {                          // 윗변을 길이로 매개화한 점
    const cum = [0];
    for (let i = 1; i < arc.length; i++) cum.push(cum[i - 1] + Math.hypot(arc[i][0] - arc[i - 1][0], arc[i][1] - arc[i - 1][1]));
    const sd = u * cum[cum.length - 1];
    let j = 0; while (j < arc.length - 2 && cum[j + 1] < sd) j++;
    const f = (sd - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
    return [arc[j][0] + (arc[j + 1][0] - arc[j][0]) * f, arc[j][1] + (arc[j + 1][1] - arc[j][1]) * f];
  }
  // F1 (사용자 2026-11-29 8·9: 테두리 기둥 옆면 포기가 보이는 윤곽 밖 허공에 밑동을 둠): 덩이 밑동 3~6곳이 가로로 0.25~0.5·Lm 퍼져
  //  옆면(세로 벽)·작은 돌 정수리에서는 대부분 윤곽 밖 허공에 놓였음. 바위 위 자리(허공·땅 발치가 아님) 포기만, 난수 없이:
  //  - 밑동 바로 아래가 바위가 아니면 같은 x 의 앉은 바위 윗변(높이 차 0.03H 안)으로 옮기고, 그것도 없으면 포기 밑동 쪽으로 당김(0.8 → 0 배)
  //  - 옆면·홈(face·notch)은 세로 벽의 틈 하나에서 나오게 밑동을 포기 밑동에서 가로 0.035W 안으로 모음 (벽 속 깊이 박히지 않게)
  //  - 처마 밑(under)은 밑동 바로 위가 바위여야 함 (같은 x 의 밑변으로 옮기거나 당김). 뒤 포기(back)는 밑동이 돌 윤곽 안(가려짐)
  const SEAT_K = { top: 1, shoulder: 1, ledge: 1, notch: 1, face: 1, back: 1, under: 1 };
  let seatRocks = null;                                // _grow 가 바위 아는 포기에만 채움 (뒤 포기는 덩이에 바위를 주지 않으므로 따로)
  function seatBases(cl, bases, rocks, W, H) {
    const st = cl.site;
    rocks = rocks || seatRocks;
    if (!rocks || !rocks.length || !st || st.air || st.ground || !SEAT_K[st.kind]) return;
    const d = Math.max(2, H * 0.003), up = st.kind === 'under', on = (x, y) => inRocks(rocks, x, up ? y + d : y - d);
    const host = hostRock(rocks, st, cl.bx, cl.by), wall = st.kind === 'face' || st.kind === 'notch', lim = 0.035 * W;
    for (const b of bases) {
      if (wall && Math.abs(b[0] - cl.bx) > lim) { const k = lim / Math.abs(b[0] - cl.bx); b[0] = cl.bx + (b[0] - cl.bx) * k; b[1] = cl.by + (b[1] - cl.by) * k; }
      if (on(b[0], b[1])) continue;
      const t = host ? (up ? Rock.bottomAt(host, b[0]) : Rock.topAt(host, b[0])) : null, t1 = t == null ? null : t - 1;   // 윗변 바로 안 / 밑변 바로 아래
      if (t != null && Math.abs(t - b[1]) < 0.03 * H && on(b[0], t1)) { b[1] = t1; continue; }
      let ok = false;
      for (let k = 0.8; k > 0.01 && !ok; k -= 0.2) { const x = cl.bx + (b[0] - cl.bx) * k, y = cl.by + (b[1] - cl.by) * k; if (on(x, y)) { b[0] = x; b[1] = y; ok = true; } }
      if (!ok) { b[0] = cl.bx; b[1] = cl.by; }
    }
  }
  function mass(cl, g, W, H, rocks) {          // rocks: cl.rockAware 일 때만 (바위를 뚫는 잎은 줄이거나 뺌)
    prep(cl);
    // 바위가 있으면 덩이를 빈 쪽(-half, 없으면 flowerSide)으로 기울이고, 윗변 점 가운데 바위 안의 것은 뺌
    const open = rocks ? (cl.half ? -Math.sign(cl.half) : cl.flowerSide || cl.s) : cl.s;
    const s = open, st = cl.style;
    const N = clamp(Math.round(cl.nLeaves || Rn(g, 30, 80)), 12, 100);
    const thin = clamp(Math.sqrt(28 / N), 0.55, 1);                // 잎이 많을수록 가늘게 (R5 머리카락 잎). R4 는 style.width 로 굵게
    const shape = cl.shape && cl.shape.pts ? cl.shape : massShape(rocks ? Object.assign(Object.create(cl), { s: open }) : cl, g, W, H);
    let arc = arcOf(shape, cl.by);
    if (rocks) { const a2 = arc.filter(p => !inRocks(rocks, p[0], p[1])); if (a2.length >= 4) arc = a2; }
    // 밑동 3~6곳: 윤곽 밑변 가운데 쪽 짧은 땅선 위에 (勢 반대쪽에 조금 치우침)
    const xs0 = Math.min(...arc.map(p => p[0])), xs1 = Math.max(...arc.map(p => p[0]));
    const nb = 3 + Math.floor(g() * 4), span = Math.min(cl.Lm * Rn(g, 0.25, 0.5), (xs1 - xs0) * 0.6), bases = [];
    for (let i = 0; i < nb; i++) {
      const u = i / (nb - 1);
      bases.push([cl.bx + s * (u - 0.4) * span + Rn(g, -0.12, 0.12) * span / nb, cl.by + Rn(g, -0.01, 0.01) * cl.Lm]);
    }
    seatBases(cl, bases, rocks, W, H);                // F1: 바위 위 자리면 밑동을 바위 윤곽 위·안으로 (난수 없음)
    const leaves = [];
    const nSk = Math.max(5, Math.round(N * 0.16));
    // 잎 끝이 닿을 윗변 위치 u 를 층을 나눠 고루 뽑음 (뼈대 먼저, 채움은 섞음)
    const us = [];
    for (let i = 0; i < N; i++) us.push(i < nSk ? (i + Rn(g, 0.25, 0.75)) / nSk : (i - nSk + g()) / (N - nSk));
    for (let i = us.length - 1; i > nSk; i--) { const j = nSk + Math.floor(g() * (i - nSk + 1)); [us[i], us[j]] = [us[j], us[i]]; }
    // 길이 몫 f: 뼈대는 윤곽까지(0.92~1.06), 채움은 길이 순으로 줄어듦 (덩이의 짙은 속은 짧은 잎이 만듦)
    for (let i = 0; i < N; i++) {
      const sk = i < nSk;
      const f = sk ? Rn(g, 0.92, 1.06) : clamp(1 - 0.85 * Math.pow((i - nSk) / Math.max(1, N - nSk), 0.7) + Rn(g, -0.12, 0.08), 0.15, 0.95);
      const B = arcPoint(arc, clamp(us[i] + Rn(g, -0.02, 0.02), 0, 1));
      // 밑동: 끝점 쪽 밑동일수록 잘 뽑힘 (잎이 서로 크게 엇갈리지 않게)
      let b = bases[0], bw = -1;
      for (const q of bases) { const w = g() / (1 + Math.abs(q[0] - B[0]) / (span + 1)); if (w > bw) { bw = w; b = q; } }
      const a = Math.atan2(B[1] - b[1], B[0] - b[0]);
      const D = Math.hypot(B[0] - b[0], B[1] - b[1]) * f;
      const role = f > 0.75 ? 'long2' : f > 0.4 ? 'mid' : 'short';
      // 덩이 잎은 모두 勢 쪽으로 휘어 쏠림. 12%는 반대로 조금
      const sx = Math.cos(a) * s > -0.2 ? s : -s;
      let Th = -sx * st.arch * Rn(g, 0.3, 1.1) * (0.4 + f);
      if (g() < 0.12) Th = -Th * 0.4;
      const sub = at(cl, b[0], b[1], { rb: cl.rb * 0.6 });
      const lf = newLeaf(sub, g, role, { th0: a + sx * Rn(g, 4, 14) * DEG, Th, L: D, q: Rn(g, 1, 2), turns: makeTurns(g, f > 0.4 && g() < 0.5 ? 1 : 0, st) });
      lf.maxW *= thin * Rn(g, 0.8, 1.15) * (f < 0.5 ? 1.3 : 1);   // 짧은 속 잎은 굵게: 덩이의 짙은 속
      aimLeaf(lf, [b[0] + Math.cos(a) * D, b[1] + Math.sin(a) * D]);
      finishLeaf(lf, sub, W, H);
      // 농담 층: 뼈대는 주로 앞, 채움은 반쯤 뒤
      const x = g();
      lf.layer = sk ? (x < 0.15 ? 1 : 2) : (x < 0.3 ? 0 : x < 0.6 ? 1 : 2);
      lf.back = lf.layer < 2;
      if (lf.layer === 0) { lf.tone = 0.7; lf.maxW *= 0.85; }
      if (rocks && !offRock(lf, sub, rocks, W, H, true)) continue;
      leaves.push(lf);
    }
    // 잎집: 밑동마다 1~2장
    for (const b of bases) {
      const k = 1 + Math.floor(g() * 2);
      for (let j = 0; j < k; j++) {
        const sub = at(cl, b[0], b[1], { rb: cl.rb * 0.5 });
        const lf = newLeaf(sub, g, 'sheath', { th0: Math.PI / 2 - s * Rn(g, -50, 60) * DEG, Th: -s * Rn(g, -0.3, 0.5), q: 1, L: cl.Lm * Rn(g, 0.04, 0.08) });
        lf.maxW *= Math.max(0.7, thin); lf.layer = 2; lf.back = false;
        leaves.push(finishLeaf(lf, sub, W, H));
      }
    }
    cl.shapeUsed = shape.pts;                          // 디버그(시험 페이지가 윤곽을 그림)
    cl.bases = bases;
    // 그리는 순서: 뒤 층 → 가운데 → 앞 (같은 층 안에서는 긴 잎 먼저)
    return leaves.map((lf, i) => [lf, i]).sort((p, q) => (p[0].layer - q[0].layer) || (p[1] - q[1])).map(p => p[0]);
  }

  // ───────── 무성한 담묵 덩이 (R5 변형, 영역 문법의 massForm 'lush' 일 때만) ─────────
  // 레퍼런스(李方膺 兰草, 36555113, 傳김정희 36549384, 십곡병): 잎 30~80 이 한 뿌리(밑동 2~4곳, 폭 좁게)에서 분수처럼 솟아
  // 바깥 잎은 둥글게 넘어가 밑동 높이 아래까지 늘어짐. 짙은 속(짧은 잎, 앞 농묵) + 옅은 바깥(긴 잎, 뒤 담묵 층)
  // 기존 mass() 는 밑동이 넓게(0.25~0.5 Lm) 퍼져 풀밭처럼 읽혔다(regions_R5_a). 이 함수는 R5 에서만 불림(R4·R9 의 덩이는 그대로)
  function lushShape(cl, s, g, W, H) {
    // 분수 윤곽: 반타원 윗변 + 양끝이 밑동 높이 아래로 처짐. sym 이 클수록 양쪽으로 고루(李方膺), 작을수록 勢 쪽으로 쏠림(36549384)
    const sym = g(), Rx = cl.Lm * Rn(g, 0.6, 0.9), Ry = cl.Lm * Rn(g, 0.7, 0.95), skew = (1 - sym) * Rn(g, 0.2, 0.5), off = g() * 100;
    const lowK = cl.by < H * 0.06 ? 0.25 : 1;                         // 밑동이 화면 밑에 붙으면(F·H 카드) 처짐을 줄임: 처진 잎이 밑변에 깔려 풀밭처럼 됨
    const dropS = Rn(g, 0.15, 0.4) * lowK, dropB = sym * Rn(g, 0.05, 0.3) * lowK;  // 勢 쪽 / 반대쪽 끝의 처짐 (Ry 배)
    const cx = cl.bx + s * Rx * (1 - sym) * Rn(g, 0.1, 0.35), arc = [];
    for (let i = 0; i <= 24; i++) {
      const t = Math.PI * i / 24, k = 0.85 + 0.3 * noise1(off + i * 0.5), c = Math.cos(t);
      // i=0 이 반대쪽 끝(c=1 → -s 쪽), i=24 가 勢 쪽 끝
      const drop = Math.pow(Math.abs(c), 4) * Ry * (c > 0 ? dropB : dropS);
      const ly = Math.sin(t) * Ry * k - drop, lx = -s * c * Rx * k * (c > 0 ? 0.6 + 0.4 * sym : 1);
      arc.push([clamp(cx + lx + s * skew * Math.max(0, ly), W * 0.02, W * 0.98), clamp(cl.by + ly, H * 0.01, H * 0.97)]);
    }
    if (s < 0) arc.reverse();
    return { arc, pts: arc.concat([[arc[arc.length - 1][0], cl.by], [arc[0][0], cl.by]]), sym };
  }
  function massLush(cl, g, W, H, rocks) {
    prep(cl);
    const open = rocks ? (cl.half ? -Math.sign(cl.half) : cl.flowerSide || cl.s) : cl.s;
    const s = open;
    const N = clamp(Math.round(cl.nLeaves || Rn(g, 30, 80)), 20, 100);
    const thin = clamp(Math.sqrt(28 / N), 0.65, 1);
    const shape = cl.shape && cl.shape.pts ? cl.shape : lushShape(cl, s, g, W, H);
    let arc = arcOf(shape, cl.by - cl.Lm);                          // 처진 끝(밑동 아래)도 윗변에 넣음
    if (rocks) { const a2 = arc.filter(p => !inRocks(rocks, p[0], p[1])); if (a2.length >= 4) arc = a2; }
    // 밑동 2~4곳, 좁게 (한 뿌리)
    const nb = 2 + Math.floor(g() * 3), span = cl.Lm * Rn(g, 0.05, 0.12), bases = [];
    for (let i = 0; i < nb; i++) bases.push([cl.bx + s * (i / Math.max(1, nb - 1) - 0.5) * span + Rn(g, -0.15, 0.15) * span / nb, cl.by + Rn(g, -0.01, 0.01) * cl.Lm]);
    seatBases(cl, bases, rocks, W, H);                // F1
    const leaves = [];
    const nSk = Math.max(6, Math.round(N * 0.3));                    // 긴 잎(윤곽까지) 30%
    const us = [];
    for (let i = 0; i < N; i++) us.push(i < nSk ? (i + Rn(g, 0.2, 0.8)) / nSk : g());
    for (let i = 0; i < N; i++) {
      const sk = i < nSk;
      // 길이 몫: 긴 잎 0.9~1.08, 채움은 0.2~0.8 (짧을수록 많음 → 짙은 속)
      const f = sk ? Rn(g, 0.9, 1.08) : clamp(0.35 + 0.55 * Math.pow(g(), 1.2), 0.35, 0.9);
      const B = arcPoint(arc, clamp(us[i] + Rn(g, -0.02, 0.02), 0, 1));
      const b = bases[Math.floor(g() * nb)];
      // 채움 잎은 끝점을 밑동 쪽으로 당김(같은 방향, 짧게)
      const D0 = Math.hypot(B[0] - b[0], B[1] - b[1]), a = Math.atan2(B[1] - b[1], B[0] - b[0]);
      const D = D0 * f;
      const low = B[1] < b[1] + 0.15 * cl.Lm;                        // 처진 바깥 잎: 크게 휘어 넘어감
      const sx = Math.cos(a) >= 0 ? 1 : -1;
      let Th = -sx * cl.style.arch * (low ? Rn(g, 1.3, 2.0) : Rn(g, 0.35, 1.0) * (0.4 + f));
      if (!low && g() < 0.35) Th = -Th * Rn(g, 0.4, 0.9);                     // 속 잎끼리 엇갈려 겹침(분수 빗살 방지)
      const role = f > 0.75 ? 'long2' : f > 0.4 ? 'mid' : 'short';
      const sub = at(cl, b[0], b[1], { rb: cl.rb * 0.5 });
      const lf = newLeaf(sub, g, role, { th0: a + sx * Rn(g, -10, 18) * DEG, Th, L: D * (low ? 1.25 : 1), q: low ? Rn(g, 1.6, 2.4) : Rn(g, 1, 2),
        turns: makeTurns(g, f > 0.4 && g() < 0.5 ? 1 : 0, cl.style) });
      lf.maxW *= thin * Rn(g, 0.8, 1.15) * (f < 0.6 ? 1.4 : 1);
      aimLeaf(lf, [b[0] + Math.cos(a) * D, b[1] + Math.sin(a) * D]);
      finishLeaf(lf, sub, W, H);
      // 농담 층: 짧은 속 잎은 앞(농묵), 긴 바깥 잎은 뒤 담묵 층이 많음
      const x = g();
      lf.layer = f < 0.6 ? (x < 0.75 ? 2 : 1) : sk ? (x < 0.3 ? 0 : x < 0.7 ? 1 : 2) : (x < 0.25 ? 0 : x < 0.6 ? 1 : 2);
      lf.back = lf.layer < 2;
      if (lf.layer === 0) { lf.tone = 0.7; lf.maxW *= 0.85; }
      if (rocks && !offRock(lf, sub, rocks, W, H, true)) continue;
      leaves.push(lf);
    }
    for (const b of bases) {                                          // 잎집: 밑동마다 1~2장
      const k = 1 + Math.floor(g() * 2);
      for (let j = 0; j < k; j++) {
        const sub = at(cl, b[0], b[1], { rb: cl.rb * 0.5 });
        const lf = newLeaf(sub, g, 'sheath', { th0: Math.PI / 2 - s * Rn(g, -50, 60) * DEG, Th: -s * Rn(g, -0.3, 0.5), q: 1, L: cl.Lm * Rn(g, 0.04, 0.08) });
        lf.maxW *= Math.max(0.7, thin); lf.layer = 2; lf.back = false;
        leaves.push(finishLeaf(lf, sub, W, H));
      }
    }
    cl.shapeUsed = shape.pts; cl.bases = bases; cl.massForm = 'lush';
    return leaves.map((lf, i) => [lf, i]).sort((p, q) => (p[0].layer - q[0].layer) || (p[1] - q[1])).map(p => p[0]);
  }
  // 영역 문법의 덩이 꼴 (region.js REGIONS[key].grammar.massForm). 영역 표지(plan.region)가 있을 때만
  function massFormOf(plan) {
    const k = plan && plan.region, R = k && window.Region && Region.REGIONS[k];
    return (R && R.grammar && R.grammar.massForm) || null;
  }

  // ───────── 바람 띠 (wind): 포기 경계 없이 가로 띠로 난 잎이 모두 한쪽으로 기움. 흐름장은 여기서만 ─────────
  // cl.shape = { x0, x1, yAt(x), dir } 가 있으면 그 띠, 없으면 밑동 둘레로 만듦. dir: 잎이 눕는 쪽(+1 오른쪽)
  // 흐름장: 띠를 따라 흐르는 돌풍 세기 gust(x) ∈ [0,1] (noise1). 기울기 = 바람 세기 × (0.5 + 0.8 gust), 긴 잎일수록 더 휨
  function windBand(cl, g, W, H) {
    const s = cl.s, sh = cl.shape || {};
    const dir = sh.dir || s;
    let x0 = sh.x0, x1 = sh.x1;
    if (x0 == null || x1 == null) {
      const wb = Math.min(W * 0.85, cl.Lm * Rn(g, 1.4, 2.4));
      const a = cl.bx - dir * wb * Rn(g, 0.25, 0.45), b = a + dir * wb;
      x0 = clamp(Math.min(a, b), W * 0.03, W * 0.97); x1 = clamp(Math.max(a, b), W * 0.03, W * 0.97);
    }
    const off = g() * 100, yoff = g() * 100;
    const yAt = typeof sh.yAt === 'function' ? sh.yAt : x => cl.by + cl.Lm * 0.05 * (noise1(yoff + x / W * 4) - 0.5);
    return { x0, x1, yAt, dir, gust: x => noise1(off + x / W * 3.2) };
  }
  function wind(cl, g, W, H, rocks) {
    prep(cl);
    const st = cl.style, band = windBand(cl, g, W, H), dir = band.dir;
    const N = clamp(Math.round(cl.nLeaves || Rn(g, 22, 45)), 8, 90);
    const thin = clamp(Math.sqrt(16 / N), 0.55, 1);
    const lean0 = Rn(g, 0.6, 1.0) * (0.6 + 0.4 * Math.min(1.5, st.arch));
    // 포기 경계가 흐린 다발: 띠 위의 다발 중심 몇 곳 + 고르게 흩은 밑동
    const nt = Math.max(3, Math.round(N / Rn(g, 4, 7))), tufts = [];
    for (let i = 0; i < nt; i++) tufts.push(band.x0 + (band.x1 - band.x0) * (i + Rn(g, 0.2, 0.8)) / nt);
    const items = [];
    for (let i = 0; i < N; i++) {
      const x = g() < 0.8 ? tufts[Math.floor(g() * nt)] + Rn(g, -1, 1) * cl.Lm * 0.05 : Rn(g, band.x0, band.x1);
      // 길이: 긴 잎 몇 장이 띠 위로 크게 넘어가고 대부분은 중간 이하
      const hf = Math.pow(g(), 1.6) * 0.8 + 0.2;
      items.push({ x: clamp(x, W * 0.02, W * 0.98), hf });
    }
    items.sort((a, b) => b.hf - a.hf);                 // 긴 획 먼저
    const leaves = [];
    for (const it of items) {
      const gu = band.gust(it.x), lean = lean0 * (0.5 + 0.8 * gu);
      const y = band.yAt(it.x), sub = at(cl, it.x, y, { rb: cl.rb * 0.6 });
      const L = cl.Lm * it.hf * (0.75 + 0.45 * gu) * Rn(g, 0.85, 1.1);
      const role = it.hf > 0.7 ? 'long2' : it.hf > 0.4 ? 'mid' : 'short';
      const th0 = Math.PI / 2 - dir * (Rn(g, -10, 16) + lean * Rn(g, 4, 22)) * DEG;
      let Th = -dir * lean * Rn(g, 0.6, 1.5) * (0.4 + it.hf) * 1.3;
      if (g() < 0.06) Th *= 0.2;                       // 거의 서 있는 잎 몇
      const lf = newLeaf(sub, g, role, { th0, Th: clamp(Th, -2.6, 2.6), L, q: Rn(g, 1.4, 2.4), turns: makeTurns(g, it.hf > 0.5 && g() < 0.5 ? 1 : 0, st) });
      lf.maxW *= thin * Rn(g, 0.8, 1.15);
      finishLeaf(lf, sub, W, H);
      const x = g();
      lf.layer = it.hf > 0.7 ? (x < 0.2 ? 1 : 2) : (x < 0.25 ? 0 : x < 0.55 ? 1 : 2);
      lf.back = lf.layer < 2;
      if (lf.layer === 0) { lf.tone = 0.7; lf.maxW *= 0.85; }
      if (rocks && !offRock(lf, sub, rocks, W, H)) continue;
      leaves.push(lf);
    }
    cl.bandUsed = { x0: band.x0, x1: band.x1, dir, y: [band.yAt(band.x0), band.yAt((band.x0 + band.x1) / 2), band.yAt(band.x1)] };
    return leaves.map((lf, i) => [lf, i]).sort((p, q) => (p[0].layer - q[0].layer) || (p[1] - q[1])).map(p => p[0]);
  }

  // ───────── 흩은 작은 포기 (scatter): 작은 포기 3~6개를 계단·지그재그로, 큰 허공 ─────────
  // cl.shape = { pts: [[x,y],...] } 가 있으면 그 점들이 밑동. 없으면 cl 밑동에서 勢 쪽으로 지그재그 계단
  function subClump(cl, x, y, Lm, n, s, g, W, H, extra) {
    const axis = Math.PI / 2 - s * Rn(g, 0, 25) * DEG, phi = Rn(g, 45, 80) * DEG, a = axis - s * phi;
    return Object.assign({}, cl, { bx: x, by: y, s, axis, Lm, n, sub: true, maxCross: Math.round(Rn(g, 2, 4)), both: g() < 0.3, drape: 0,
      target: [clamp(x + Math.cos(a) * Lm * 0.9, W * 0.04, W * 0.96), clamp(y + Math.sin(a) * Lm * 0.9, H * 0.04, H * 0.96)], cross: [] }, extra || {});
  }
  function scatter(cl, g, W, H, rocks) {
    prep(cl);
    const s = cl.s, out = [];
    let pts = cl.shape && cl.shape.pts;
    if (!pts) {
      const k = 3 + Math.floor(g() * 4);
      const x0 = cl.bx, x1 = clamp(cl.bx + s * W * Rn(g, 0.45, 0.75), W * 0.08, W * 0.92);
      const rise = H * Rn(g, 0.15, 0.4) * (g() < 0.7 ? 1 : -0.3);
      pts = [];
      for (let i = 0; i < k; i++) {
        const u = i / (k - 1);
        pts.push([x0 + (x1 - x0) * u + Rn(g, -0.04, 0.04) * W, clamp(cl.by + rise * u + (i % 2 ? 1 : -1) * H * Rn(g, 0.02, 0.07), H * 0.04, H * 0.8)]);
      }
      pts[0] = [cl.bx, cl.by];
    }
    const subs = [];
    pts.forEach((p, i) => {
      const sc = i === 0 ? Rn(g, 0.45, 0.65) : Rn(g, 0.25, 0.5);
      const sd = g() < 0.85 ? s : -s;
      const sub = subClump(cl, p[0], p[1], cl.Lm * sc, 4 + Math.floor(g() * 5), sd, g, W, H, { hero: 0 });
      const ls = growClump(sub, g, W, H, rocks ? rockOpt(sub, rocks) : undefined);
      cl.cross.push(...sub.cross);
      subs.push({ bx: sub.bx, by: sub.by });
      out.push(...ls);
    });
    cl.subs = subs;
    return out;
  }

  // ───────── 층층 도수 (cascade): 절벽·벽을 따라 2~4단으로 매달린 포기 (鄭燮식) ─────────
  // cl.shape = { pts: [[x,y],...] } 가 있으면 그 점들이 단의 밑동(위에서 아래로). 없으면 cl 밑동에서 아래로 내려가며 놓음
  // rocks (선택): cl.rockAware 이면 단마다 바위 아는 포기(rockFan)로 기름. 단의 자리는 cl.shape.sites, 없으면 가장 가까운 자리
  function cascade(cl, g, W, H, rocks) {
    prep(cl);
    const s = cl.s, out = [];
    if (rocks && cl.rockAware && cl.shape && cl.shape.pts) {
      const subs = [], droopy = cl.habit === 'droop' || cl.habit === 'hang';
      cl.shape.pts.forEach((p, i) => {
        const st = (cl.shape.sites && cl.shape.sites[i]) || nearestSite(rocks, p[0], p[1]) || { x: p[0], y: p[1], kind: 'face', dir: cl.flowerSide || s };
        const habit = st.kind === 'under' ? 'hang' : droopy && st.kind !== 'foot' ? 'droop' : KIND_HABIT[st.kind] || 'up';
        const dir = st.dir || cl.flowerSide || s;
        const sc = i === 0 ? 1 : Rn(g, 0.45, 0.7);                 // 주 단과 객 단(0.4~0.7배)
        const sub = Object.assign({}, cl, { bx: p[0], by: p[1], s: dir, site: st, habit, half: st.kind === 'foot' && st.air ? 0 : -dir, z: 'on',
          Lm: cl.Lm * sc * Rn(g, 0.6, 0.85), n: i === 0 ? Math.max(8, cl.n | 0) : 5 + Math.floor(g() * 6), sub: i > 0, hero: 0, part: 'fan',
          maxCross: Math.round(Rn(g, 2, 5)), cross: [], drape: 0, target: [p[0], p[1] + 1], allow: Object.assign({}, cl.allow || {}) });
        const ls = rockFan(sub, g, g, W, H, rocks, 0, null);
        cl.cross.push(...sub.cross);
        if (i === 0) cl.grown = sub.grown;
        subs.push({ bx: sub.bx, by: sub.by, habit, kind: st.kind });
        if (i > 0) for (const lf of ls) if (lf.role !== 'sheath') lf.back = lf.back || g() < 0.3;
        out.push(...ls);
      });
      cl.subs = subs;
      return out;
    }
    let pts = cl.shape && cl.shape.pts;
    if (!pts) {
      const k = 2 + Math.floor(g() * 3);
      // 밑동이 낮으면(계획이 벽·절벽 자리를 안 준 경우) 勢 반대쪽 벽 위에서 시작
      pts = cl.by > H * 0.45 ? [[cl.bx, cl.by]] : [[clamp(cl.bx - s * W * Rn(g, 0.1, 0.3), W * 0.06, W * 0.94), H * Rn(g, 0.72, 0.88)]];
      for (let i = 1; i < k; i++) {
        const p = pts[i - 1], y = p[1] - H * Rn(g, 0.13, 0.22);
        if (y < H * 0.12) break;
        pts.push([clamp(p[0] + s * W * Rn(g, -0.04, 0.08), W * 0.04, W * 0.96), y]);
      }
    }
    const subs = [];
    pts.forEach((p, i) => {
      const sc = i === 0 ? 1 : Rn(g, 0.55, 0.85);
      const Lm = cl.Lm * sc * Rn(g, 0.55, 0.8);
      // 매달린 포기: 옆·아래로 늘어짐 (compose.js 의 'under' 포기와 같은 방식)
      const axis = (s > 0 ? 0 : Math.PI) - s * Rn(g, 20, 50) * DEG;
      const tx = p[0] + s * Lm * Rn(g, 0.6, 0.85), ty = p[1] - Lm * Rn(g, 0.45, 0.75);
      const sub = Object.assign({}, cl, { bx: p[0], by: p[1], s, axis, Lm, n: 5 + Math.floor(g() * 6), sub: i > 0, maxCross: Math.round(Rn(g, 2, 5)),
        both: g() < 0.6, drape: 0, hero: 0, cross: [], target: [clamp(tx, W * 0.03, W * 0.97), clamp(ty, H * 0.03, H * 0.97)],
        allow: Object.assign({}, cl.allow || {}) });
      const ls = growClump(sub, g, W, H);
      cl.cross.push(...sub.cross);
      subs.push({ bx: sub.bx, by: sub.by });
      if (i > 0) for (const lf of ls) if (lf.role !== 'sheath') lf.back = lf.back || g() < 0.3;   // 아래 단은 담묵이 조금 더
      out.push(...ls);
    });
    cl.subs = subs;
    return out;
  }


  // ───────── 바위 아는 포기 (cl.rockAware) ─────────
  // 계획 층이 cl.site·habit·half·z·flowerSide 를 정하고, 여기서 그 값대로 잎을 기른다. 부채는 growClump 를 감싸 opt 로 고침.
  //  - 잎 중심선이 바위(곁돌 포함) 안을 지나면 벌점, 많이 지나면 버림. z 'front' 는 긴 잎 1~2장이 바위 앞을 가로질러도 됨
  //  - half(±1, 바위 쪽): 그쪽 잎을 비우고 빈 쪽으로만 90~140° 퍼짐 (부채 범위 phiMin·phiMax 를 자름: 잎 수는 그대로라 빈 쪽으로 옮겨감)
  //  - habit: up 솟았다가 빈 쪽으로 휨 / side 옆으로 / droop 옆으로 나와 늘어짐(잎 0.3~0.4H) / hang 아래로 매달림
  //  - 어깨 자리(site.kind 'shoulder'): 긴 잎의 첫 마디를 윤곽 접선으로 두고 어깨 너머로 꺾음(kinkU·kinkA)
  //  - z 'behind': 좁게(60~90°) 곧게 솟고 바위 윤곽 위로 나올 만큼 길게, 잎에 lf.behind = true (그리기는 조율자가 외피 밖에만)
  // 결과는 cl.grown = { s, open, axis, habit, half, z, Lm } 로 남겨 꽃(orchid.js makeFlowers)이 읽음
  const KIND_HABIT = { top: 'up', ledge: 'up', foot: 'up', back: 'up', shoulder: 'side', face: 'droop', notch: 'droop', under: 'hang' };
  const CREV = { top: 1, shoulder: 1, ledge: 1, notch: 1, face: 1 };     // 바위 위·틈 자리 (C: 틈에서 솟는 모양)
  const dirAng = (o, eDeg) => o > 0 ? eDeg * DEG : Math.PI - eDeg * DEG;     // 빈 쪽 o 로, 수평에서 eDeg 올라간 방향
  const _bb = new WeakMap();
  function bbOf(rk) {
    let b = _bb.get(rk);
    if (!b) { b = [1e9, 1e9, -1e9, -1e9]; for (const p of rk.pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } _bb.set(rk, b); }
    return b;
  }
  function inRocks(rocks, x, y) {
    for (const rk of rocks) { const b = bbOf(rk); if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; if (Rock.contains(rk, x, y)) return true; }
    return false;
  }
  // 잎 중심선 점 가운데 바위 안에 든 수 (밑동 가까운 i0 앞은 셈하지 않음: 밑동은 윤곽에 묻혀도 됨)
  function rockPts(lf, rocks, i0) {
    if (!rocks || !rocks.length) return 0;
    let n = 0;
    for (let i = i0 == null ? 5 : i0; i <= TSEG; i++) if (inRocks(rocks, lf.px[i], lf.py[i])) n++;
    return n;
  }
  // 받침 자리: rk.anchors.sites (I1), 없으면 기존 anchors 로 대신 만듦
  function sitesOf(rk) {
    const A = rk.anchors || {};
    if (A.sites && A.sites.length) return A.sites;
    const d = A.dir || rk.dir || 1, out = [];
    const mk = (p, kind, eDeg) => { if (p) out.push({ x: p.x, y: p.y, kind, dir: p.dir || d, open: dirAng(p.dir || d, eDeg), w: 0, air: false, derived: true }); };
    mk(A.top, 'top', 60);
    for (const p of A.ledges || []) mk(p, 'ledge', 45);
    for (const p of A.under || []) mk(p, 'under', -40);
    mk(A.foot, 'foot', 60);
    return out;
  }
  function hullDist2(rk, x, y) { let best = 1e18; for (const p of rk.pts) best = Math.min(best, (p[0] - x) ** 2 + (p[1] - y) ** 2); return best; }
  // 포기가 앉은 바위: 자리 객체를 가진 바위, 없으면 밑동에 가장 가까운 윤곽의 바위
  function hostRock(rocks, site, x, y) {
    if (!rocks || !rocks.length) return null;
    if (site) for (const rk of rocks) if (rk.anchors && rk.anchors.sites && rk.anchors.sites.includes(site)) return rk;
    let best = null, bd = 1e18;
    for (const rk of rocks) { const d = Rock.contains(rk, x, y) ? 0 : hullDist2(rk, x, y); if (d < bd) { bd = d; best = rk; } }
    return best;
  }
  // 윤곽 접선: 자리에서 윤곽을 따라 빈 쪽으로 d, 2.5d 간 점. t1 = 어깨를 지나는 접선(빈 쪽으로), t2 = 그 너머 윤곽 방향
  function tangents(rk, x, y, o, d) {
    const p = rk.pts, n = p.length;
    let i0 = 0, bd = 1e18;
    for (let i = 0; i < n; i++) { const e = (p[i][0] - x) ** 2 + (p[i][1] - y) ** 2; if (e < bd) { bd = e; i0 = i; } }
    const walk = (step, dist) => {
      let j = i0, acc = 0, cx = p[i0][0], cy = p[i0][1];
      for (let t = 0; t < n; t++) {
        const k = (j + step + n) % n, sl = Math.hypot(p[k][0] - cx, p[k][1] - cy);
        if (acc + sl >= dist) { const f = (dist - acc) / (sl || 1); return [cx + (p[k][0] - cx) * f, cy + (p[k][1] - cy) * f]; }
        acc += sl; cx = p[k][0]; cy = p[k][1]; j = k;
      }
      return [cx, cy];
    };
    const A = walk(1, d), B = walk(-1, d), out = o * (A[0] - x) >= o * (B[0] - x) ? 1 : -1;
    const P1 = out > 0 ? A : B, Pin = out > 0 ? B : A, P2 = walk(out, d * 2.5);
    return { t1: Math.atan2(P1[1] - Pin[1], P1[0] - Pin[0]), t2: Math.atan2(P2[1] - P1[1], P2[0] - P1[0]) };
  }

  // 덩이·띠 잎: 바위를 뚫으면(점 3+) 먼저 좌우로 뒤집어 보고(mirror, 덩이), 그다음 0.75배씩 3번까지 줄이고, 그래도 뚫으면 뺌
  function offRock(lf, sub, rocks, W, H, mirror) {
    if (mirror && rockPts(lf, rocks) >= 3) {
      const save = [lf.th0, lf.Th, lf.kinkA], h0 = rockPts(lf, rocks);
      lf.th0 = Math.PI - lf.th0; lf.Th = -lf.Th; if (lf.kinkA) lf.kinkA = -lf.kinkA;
      finishLeaf(lf, sub, W, H);
      if (rockPts(lf, rocks) >= h0) { [lf.th0, lf.Th, lf.kinkA] = save; finishLeaf(lf, sub, W, H); }
    }
    for (let t = 0; t < 3; t++) { if (rockPts(lf, rocks) < 3) return true; lf.L *= 0.75; finishLeaf(lf, sub, W, H); }
    return rockPts(lf, rocks) < 3;
  }
  // 흩은 작은 포기의 growClump 옵션: 바위가 밑동 가까운 방향을 막고, 뚫는 잎은 벌점·버림
  function rockOpt(cl, rocks) {
    const blocked = [];
    for (let ph = -180; ph < 180; ph += 8) {
      const a = cl.axis - cl.s * ph * DEG;
      if ([0.35, 0.6].some(k => inRocks(rocks, cl.bx + Math.cos(a) * cl.Lm * k, cl.by + Math.sin(a) * cl.Lm * k))) blocked.push(ph);
    }
    const opt = { extra: Math.max(4, 2 * (cl.n | 0)), blocked,
      pen: c => { const h = rockPts(c, rocks); return h ? 2 + 0.7 * h : 0; },
      reject: c => { const bad = rockPts(c, rocks) >= 3; if (bad && isFinite(c.phiDeg)) blocked.push(c.phiDeg - 4, c.phiDeg, c.phiDeg + 4); return bad; } };
    return opt;
  }
  function rockFan(cl, r, g, W, H, rocks, nH, modes) {
    const site = cl.site || null, z = cl.z || 'on', behind = z === 'behind', front = z === 'front';
    const half = cl.half > 0 ? 1 : cl.half < 0 ? -1 : 0;
    const o = half ? -half : (cl.flowerSide || (site && site.dir) || cl.s || 1);
    const habit = behind ? 'up' : (cl.habit || (site && KIND_HABIT[site.kind]) || 'up');
    const host = hostRock(rocks, site, cl.bx, cl.by);
    // C (사용자 17): 바위 위·틈 포기는 맨땅의 가지런한 부채가 아니라 틈에서 솟는 모양 (K1·K5 크롭, NMK 묵란도십곡병 06·07)
    //  밑동이 좁게 모이고, 반쪽이면 비스듬히 빈 쪽으로 뻗고, 잎 길이·각이 들쭉날쭉하고, 몇 장은 짧게 꺾임
    const crev = !!(site && !site.air && CREV[site.kind] && !behind && !front), tuft = !!cl.tuft;
    let eAx, eT, Lm = cl.Lm, curl = cl.curl ?? 1, phiMin = null, phiMax = null;
    const S = behind ? Rn(g, 60, 90) : habit === 'up' ? Rn(g, 105, 140) : Rn(g, 90, 140);   // 반쪽 부채의 펼친 각 (정수리·윗면은 넓게: K5 A1 90~130°)
    if (behind) {
      eAx = 90 - Rn(g, 0, 15); eT = eAx - Rn(g, 5, 15);
      phiMin = -S * Rn(g, 0.35, 0.5); phiMax = S + phiMin;
      const top = host ? Rock.topAt(host, cl.bx) : null;            // 바위 윤곽 위로 솟아 보일 만큼
      if (top != null && top > cl.by) Lm = Math.min(Math.max(Lm, (top - cl.by) * Rn(g, 1.6, 2.2)), H * 0.8);
      // 밑동을 바위 윤곽 안쪽으로 낮춰 아래 잎 30~50% 가 바위 뒤로 가려지게 (스텐실은 조율자 drawLeaves). 자리가 윤곽 위면 그대로
      const sink = Lm * Rn(g, 0.12, 0.22);
      if (host && Rock.contains(host, cl.bx, cl.by - sink)) { cl.by -= sink; Lm += sink * 0.6; }
    } else if (habit === 'side') {
      eAx = Rn(g, 15, 35); eT = eAx - Rn(g, 10, 25);
      if (half) { phiMin = -Rn(g, 40, 60); phiMax = S + phiMin; }
    } else if (habit === 'droop') {
      eAx = Rn(g, -10, 15); eT = Rn(g, -40, -15);
      Lm = Math.min(Math.max(Lm, H * Rn(g, 0.3, 0.4) * (cl.sub ? 0.65 : 1)), Math.max(cl.Lm * 2.2, H * 0.2));
      curl *= Rn(g, 1.2, 1.5);
      phiMin = -Rn(g, 40, 60); phiMax = S + phiMin;
    } else if (habit === 'hang') {
      eAx = -Rn(g, 30, 70); eT = eAx - Rn(g, 5, 20);
      phiMin = -Rn(g, 40, 60); phiMax = S + phiMin;
    } else if (crev && half) {                                      // C: 틈·턱에서 비스듬히 뻗어 나옴. 축이 수직에서 28~50° 빈 쪽으로, 바위 쪽(수직 너머) 잎 없음
      const a = Rn(g, 28, 50); eAx = 90 - a; eT = eAx - Rn(g, 5, 25);
      phiMin = -a + Rn(g, -4, 10); phiMax = S + phiMin;
    } else {                                                        // up
      const a = Rn(g, 15, 30); eAx = 90 - a; eT = eAx - Rn(g, 10, 30);
      if (half) { phiMin = -(a + Rn(g, 5, 15)); phiMax = S + phiMin; }
    }
    // C3 (사용자 3F: 비탈 끝 포기가 비탈을 따라 위로 기어오름): 비탈(cl.slope, compose)의 반쪽 포기는 비탈 면의 바깥 법선 둘레로.
    //  빈 쪽에서 잰 법선 고도 en = 90 − 기울기. 바위 쪽 가장 높은 잎은 en + 32° 까지(비탈 방향 en + 90° 와 거리를 둠). 'up' 은 축을 법선 −6~+10° 에
    const slope = cl.slope && half && !behind && !front ? cl.slope : null, eMax = slope ? 90 - slope.ang + 32 : null;
    if (slope) {
      const en = 90 - slope.ang;
      if (habit === 'up') { eAx = Math.min(eAx, en + Rn(g, -6, 10)); eT = Math.min(eT, eAx - Rn(g, 8, 22)); }
      if (phiMin == null) phiMin = -(S * 0.4);
      phiMin = Math.max(phiMin, eAx - eMax); phiMax = S + phiMin;
    }
    const axis = dirAng(o, eAx), al = cl.allow || {};
    // 계획 층의 겨냥(cl.target)이 습성의 띠 안에 있으면 그 방향을 따름(빈 공간·화제를 본 값). 아니면 습성의 방향
    const BAND = { up: [35, 88], side: [-15, 50], droop: [-65, 5], hang: [-90, -15] }[habit] || [35, 88];
    if (cl.target && !behind) {
      const dx = (cl.target[0] - cl.bx) * o, dy = cl.target[1] - cl.by, e = Math.atan2(dy, dx) / DEG;
      if (dx > 0 && e >= BAND[0] && e <= BAND[1]) eT = e;
    }
    if (slope) eT = Math.min(eT, eMax - 12);                          // C3: 겨냥도 비탈 쪽으로 넘어가지 않게
    const ta = dirAng(o, eT);
    const tx = cl.bx + Math.cos(ta) * Lm * 0.95, ty = cl.by + Math.sin(ta) * Lm * 0.95;
    const T = [al.left || al.right ? tx : clamp(tx, W * 0.04, W * 0.96), al.bottom ? ty : clamp(ty, H * 0.04, H * 0.96)];
    const ground = !site || site.kind === 'foot' || site.air;
    const wc = Object.assign(Object.create(cl), { s: o, axis, target: T, Lm, curl, both: !half && !behind,
      drape: habit === 'up' && ground && !behind ? (cl.drape || 0) : 0, maxCross: cl.maxCross || 5 });
    // 바위 벌점
    const hw = new WeakMap();
    const hitsOf = c => { let h = hw.get(c); if (h == null) { h = behind ? 0 : rockPts(c, rocks); hw.set(c, h); } return h; };
    // 앞 포기(D, K5_comp_04): 바위 앞을 가로지르는 잎은 2~3장(긴·중간 잎), 나머지는 빈 쪽. 가로지르는 잎은 바위 밖으로 빠져나가는 것을 고름
    const nCross = front ? 2 + (g() < 0.4 ? 1 : 0) : 0;
    let crossAll = 0;
    const tipIn = c => inRocks(rocks, c.px[TSEG], c.py[TSEG]);
    const may = c => front && crossAll < nCross && c.role !== 'short';
    // 바위가 밑동 가까이(0.35·0.6 Lm) 있는 방향은 처음부터 막힌 방향으로 둠: 빈 방향 채우기가 바위 쪽을 고르지 않음
    const blocked = [];
    if (!behind && !front && rocks.length) for (let ph = -180; ph < 180; ph += 8) {
      const a = axis - o * ph * DEG;
      if ([0.35, 0.6].some(k => inRocks(rocks, cl.bx + Math.cos(a) * Lm * k, cl.by + Math.sin(a) * Lm * k))) blocked.push(ph);
    }
    const opt = {
      extra: Math.max(6, 2 * (cl.n | 0)), blocked,                  // 버린 잎의 방향도 막힌 방향으로 더함
      // 바위를 뚫으면(점 3개 이상) 버림. 앞 포기는 nCross 장까지 벌점 없이(끝이 바위 안이면 조금), 그 밖의 잎도 바위 앞을 지나
      // 바위 밖에서 끝나면 벌점만(바위가 위를 거의 막은 D 의 가운데 앞 포기가 잎을 잃지 않게). 끝이 바위 안이거나 모두 nCross+2 장을 넘으면 버림
      pen: c => { const h = hitsOf(c); return !h ? 0 : may(c) ? (tipIn(c) ? 1 : 0) : front ? 1.5 + 0.2 * h : 2 + 0.7 * h; },
      reject: c => { const bad = hitsOf(c) >= 3 && !may(c) && (!front || tipIn(c) || crossAll >= nCross + 2); if (bad && isFinite(c.phiDeg)) blocked.push(c.phiDeg - 4, c.phiDeg, c.phiDeg + 4); return bad; },
      took: c => { if (hitsOf(c) >= 3) crossAll++; },
      main: c => {                                                  // 대표 잎이 바위를 뚫으면 시작 각을 좌우로 돌려 가장 덜 뚫는 것
        if (!hitsOf(c) || may(c)) return;
        const th00 = c.th0, L0 = c.L;
        let best = { th0: th00, h: hitsOf(c) };
        for (let t = 1; t <= 12 && best.h; t++) {
          c.th0 = th00 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 7 * DEG; c.L = L0;
          finishLeaf(c, wc, W, H);
          const h = rockPts(c, rocks);
          if (h < best.h) best = { th0: c.th0, h };
        }
        c.th0 = best.th0; c.L = L0; finishLeaf(c, wc, W, H); hw.set(c, rockPts(c, rocks));
      },
    };
    if (site && site.kind === 'shoulder' && host && !behind) {     // 어깨: 첫 마디를 윤곽 접선으로, 어깨 너머로 꺾음
      const tg = tangents(host, site.x, site.y, o, Math.max(H * 0.03, Lm * 0.18));
      opt.shape = (c, k) => {
        if (!(c.role === 'main' || c.role === 'long2' || (c.role === 'mid' && g() < 0.3)) || g() > 0.65) return;
        c.th0 = tg.t1 + o * Rn(g, 8, 18) * DEG;
        c.kinkU = Rn(g, 0.15, 0.32);
        c.kinkA = clamp(angN(tg.t2 - tg.t1), -1.4, 1.4) * Rn(g, 0.5, 0.8);
        c.Th *= 0.5;
      };
    }
    // 들쭉날쭉 (C): 채움 잎(k≥3)마다 한 번 정한 길이 배율 0.65~1.3, 시작 각 ±3~11°, 그리고 25~35% 는 짧게 꺾임(길이 0.35~0.6, 마디 0.3~0.55 에서 아래로 25~55°)
    if (crev || tuft) {
      const shoulder = opt.shape, per = new Map(), pBrk = tuft ? 0.2 : Rn(g, 0.25, 0.35);
      let nBrk = 0;
      opt.shape = (c, k) => {
        if (shoulder) shoulder(c, k);
        if (k < 1 || c.role === 'sheath') return;
        let d = per.get(k);
        if (!d) {
          const brk = k >= 3 && nBrk < 3 && g() < pBrk;
          if (brk) nBrk++;
          d = { m: k >= 3 ? Rn(g, 0.65, 1.3) : Rn(g, 0.85, 1.1), j: (g() < 0.5 ? -1 : 1) * Rn(g, 3, 11) * DEG, brk, bL: Rn(g, 0.35, 0.6), bU: Rn(g, 0.3, 0.55), bA: Rn(g, 25, 55) * DEG };
          per.set(k, d);
        }
        c.L *= d.brk ? d.bL : d.m; c.th0 += d.j;
        if (d.brk) { c.kinkU = d.bU; c.kinkA = -o * d.bA; c.Th *= 0.4; c.broken = true; }
      };
    }
    if (phiMin != null) opt.phiMin = phiMin;
    if (phiMax != null) opt.phiMax = phiMax;
    const leaves = growClump(wc, r, W, H, opt);
    if (crev || tuft) {
      // 밑동을 좁게 모음 (틈 하나에서 나옴): 잎 밑동을 포기 밑동 쪽으로 0.35~0.45배
      // 반쪽이면 바위 쪽으로 출발하는 잎(대표 잎 제외)은 빈 쪽으로 뒤집고, 잎집도 빈 쪽으로
      // C2 (뚫음 4.4% → 되돌림): 모으기·뒤집기 뒤에 바위 점(3+)이 늘면 뒤집기를, 그래도 늘면 모으기도 되돌림.
      //  그래도 뚫으면 0.75배씩 3번까지 줄이고, 끝내 뚫는 잎(대표 잎 제외)은 뺌. 난수를 쓰지 않음
      const k = tuft ? 0.35 : 0.45, drop = new Set();
      for (const lf of leaves) {
        const s0 = [lf.bx, lf.by, lf.th0, lf.Th, lf.kinkA, lf.L], h0 = lf.role === 'sheath' ? 0 : rockPts(lf, rocks);
        const put = s => { [lf.bx, lf.by, lf.th0, lf.Th, lf.kinkA, lf.L] = s; finishLeaf(lf, wc, W, H); };
        lf.bx = cl.bx + (lf.bx - cl.bx) * k; lf.by = cl.by + (lf.by - cl.by) * k;
        const s1 = [lf.bx, lf.by, lf.th0, lf.Th, lf.kinkA, lf.L];
        if (half && lf.role !== 'main' && Math.cos(lf.th0) * o < -0.2) { lf.th0 = Math.PI - lf.th0; lf.Th = -lf.Th; if (lf.kinkA) lf.kinkA = -lf.kinkA; }
        finishLeaf(lf, wc, W, H);
        if (lf.role === 'sheath' || !rocks.length) continue;
        let h = rockPts(lf, rocks);
        if (h >= 3 && h > h0) { put(s1); h = rockPts(lf, rocks); }
        if (h >= 3 && h > h0) { put(s0); h = h0; }
        for (let t = 0; t < 3 && h >= 3; t++) { lf.L *= 0.75; finishLeaf(lf, wc, W, H); h = rockPts(lf, rocks); }
        if (h >= 3 && lf.role !== 'main') drop.add(lf);
      }
      if (drop.size) for (let i = leaves.length - 1; i >= 0; i--) if (drop.has(leaves[i])) leaves.splice(i, 1);
    }
    cl.rb = wc.rb; cl.cross = wc.cross;
    const hs = nH ? heroes(wc, g, W, H, nH, leaves, front || behind ? null : rocks, modes) : [];   // 앞·뒤 포기는 주인공 바위 벌점을 끔
    cl.grown = { s: o, open: o, axis, habit, half, z, Lm };
    cl.n = leaves.length + hs.length;
    return hs.concat(leaves);
  }
  // 층층 도수를 바위 턱에: 포기가 앉은 바위의 자리를 위에서 아래로 2~4곳 (단 사이 0.1H 이상)
  function cascadeSites(cl, rocks, W, H) {
    const rk = hostRock(rocks, cl.site, cl.bx, cl.by);
    if (!rk) return null;
    const ss = sitesOf(rk).filter(s => (s.kind !== 'back' && s.kind !== 'top' && (s.kind !== 'foot' || s.air)) || s === cl.site).slice().sort((a, b) => b.y - a.y);
    const first = cl.site || ss[0];
    if (!first) return null;
    const picked = [first];
    for (const s of ss) { if (picked.length >= 4) break; if (s.y < picked[picked.length - 1].y - H * 0.1) picked.push(s); }
    // 자리가 모자라면 열린 쪽 윤곽을 따라 내려가며 옆면 자리를 냄 (단 사이 0.15~0.2H)
    const dir = first.dir || (rk.anchors && rk.anchors.dir) || rk.dir || 1;
    for (let k = 0; picked.length < 3 && k < 3; k++) {
      const y = picked[picked.length - 1].y - H * (k % 2 ? 0.15 : 0.2);
      if (y < H * 0.08) break;
      const x = Rock.sideAt(rk, y, dir);
      if (x == null || x < W * 0.03 || x > W * 0.97) break;
      picked.push({ x, y, kind: 'face', dir, open: dirAng(dir, -10), w: 0, air: false, derived: true });
    }
    return picked.length >= 2 ? { pts: picked.map(s => [s.x, s.y]), sites: picked } : null;
  }
  function nearestSite(rocks, x, y) {
    let best = null, bd = 1e18;
    for (const rk of rocks || []) for (const s of sitesOf(rk)) { const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < bd) { bd = d; best = s; } }
    return best;
  }

  window.Grammar = {
    PARTS,
    handles(cl) { return !!(cl.rockAware || (cl.part && cl.part !== 'fan') || cl.hero > 0); },
    grow(cl, r, W, H, plan) {
      const ls = window.Grammar._grow(cl, r, W, H, plan);
      if (cl.rockAware && cl.z === 'behind') for (const lf of ls) { lf.behind = true; if (lf.role !== 'sheath') lf.back = true; }   // 뒤 포기: 외피 밖에만, 옅게
      return ls;
    },
    _grow(cl, r, W, H, plan) {
      const part = PARTS.includes(cl.part) ? cl.part : 'fan';
      if (cl.rockAware && (part === 'fan' || part === 'cascade')) {
        const rocks = rocksOf(plan), g = giveRng(cl, plan, 'rock:' + part);
        const nH = Math.max(0, Math.min(3, cl.hero | 0)), modes = nH ? heroModes(cl, plan) : null;
        if (part === 'fan') return rockFan(cl, r, g, W, H, rocks, nH, modes);
        if (!cl.shape) { const sh = cascadeSites(cl, rocks, W, H); if (sh) cl.shape = sh; }
        prep(cl); cl.cross = [];
        const body = cascade(cl, g, W, H, rocks);
        const hs = nH ? heroes(cl, g, W, H, nH, body, cl.z === 'front' ? null : rocks, modes) : [];
        cl.n = body.length + hs.length;
        return hs.concat(body);
      }
      const g = giveRng(cl, plan, part);
      const nH = Math.max(0, Math.min(3, cl.hero | 0));
      const rocks = rocksOf(plan), modes = nH ? heroModes(cl, plan) : null;
      if (part === 'fan') return nH ? fanHero(cl, r, g, W, H, rocks, modes) : growClump(cl, r, W, H);
      prep(cl); cl.cross = [];
      // 덩이·띠: 잎이 많아 교차 검사가 뜻이 없으니 주인공을 먼저 정함. 흩음·도수: 몸을 먼저 계산하고 그 잎과의 교차를 보며 주인공을 고름
      const many = part === 'mass' || part === 'wind';
      let hs = many && nH ? heroes(cl, g, W, H, nH, null, rocks, modes) : [];
      const rk = cl.rockAware && cl.z !== 'behind' && rocks.length ? rocks : null;   // 덩이·띠·흩음도 바위를 앎 (표지가 있을 때만)
      seatRocks = cl.rockAware && rocks.length ? rocks : null;              // F1: 덩이 밑동 앉히기 (뒤 포기 포함)
      let body = part === 'mass' ? (massFormOf(plan) === 'lush' ? massLush : mass)(cl, g, W, H, rk) : part === 'wind' ? wind(cl, g, W, H, rk)
        : part === 'scatter' ? scatter(cl, g, W, H, rk) : cascade(cl, g, W, H);
      seatRocks = null;
      if (!many && nH) hs = heroes(cl, g, W, H, nH, body, rocks, modes);
      cl.n = body.length + hs.length;
      // 그리는 순서: (덩이·띠의 뒤 담묵 층) → 주인공 → 나머지. 주인공은 앞 농묵
      if (part === 'mass' || part === 'wind') {
        const back = body.filter(lf => lf.layer === 0);
        return back.concat(hs, body.filter(lf => lf.layer !== 0));
      }
      return hs.concat(body);
    },
    // 시험용으로 내보냄
    _heroes: heroes, _massShape: massShape,
    // 바위 아는 포기 (시험·통계용)
    sitesOf, rockPts, KIND_HABIT, _rockFan: rockFan, _hostRock: hostRock,
  };
})();
