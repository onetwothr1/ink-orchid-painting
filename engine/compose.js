/*
 * 구도 계획 (compose.js, window.Compose) — 그리기 전에 화폭 안의 자리를 먼저 정함 (意在筆先)
 *
 * Compose.make(W, H, lay, r) → plan
 *   세로 족자: 틀(바위 쪽, 단 높이, 화제 자리) → 바위(Rock.build) → 받침 자리(anchors)에 포기 → 잎 끝 겨냥을 화제 자리 밖으로
 *   화첩·가로·두루마리: 예전 계획(레퍼런스 241폭 통계)을 그대로 쓰고, 화제 자리만 그린 뒤 빈 곳으로 정함
 * 좌표: 캔버스 픽셀, y 위로(0=아래). 화제 자리(text.zone)만 화면 좌표(y 아래로).
 * 의존(실행 시점): lay.hand(한 손 style: count·len·sub …), engine/orchid.js 의 P(seed 대체용), KINDS, BOX, pickW, mulberry32, DEG / engine/rock.js 의 Rock
 */
'use strict';
(function () {

// ───────────────────────── 세로 족자: 틀 ─────────────────────────
// 틀은 시드마다 하나(후보 K개가 같은 틀을 씀). 후보끼리 달라지는 것은 크기·자리 같은 연속값뿐이라,
// 점수가 좋은 후보를 고르는 과정이 바위 비율·단 수 같은 분포를 한쪽으로 쏠리게 하지 않음.
// 바위가 있는 비율 73%: pair·hang은 늘 바위(자동 화풍 섞음에서 약 57%), rise·sweep은 40%에 바위 → 전체 약 74%
// 단 수 1/2/3+ = 16/61/22% (SYNTHESIS 1절). 바위 없는 세로 폭은 포기 3~5개 지그재그가 많음
function tallFrame(lay, rs) {
  const F = { side: rs() < 0.5 ? 'left' : 'right' };
  const needRock = !!(KINDS[lay.kind] && KINDS[lay.kind].rock);
  F.rock = !!lay.rock && (needRock || rs() < 0.4);
  if (!F.rock) F.arche = 'zigzag';
  // pair: 절반은 바위가 밑변에 닿지 않는 '가운데 다리형'(rock-middle-bridge, 이하응 병풍)
  else if (lay.kind === 'pair') F.arche = pickW(rs, { edgeFull: 3, edgeBridge: 2, standBridge: 3, standFull: 2 });
  // hang: 위에서 내려오는 혀(hanging-from-top 11폭) : 옆 턱 현애 = 85 : 15 → 세로 폭의 약 8%가 'top'
  else if (lay.kind === 'hang') F.arche = rs() < 0.85 ? 'topHang' : 'ledgeHang';
  else F.arche = rs() < 0.5 ? 'behind' : 'edgeTop';
  let nl = lay.nc;
  if (lay.ncAuto !== false) {
    const x = rs(), p = F.arche === 'zigzag' ? [0.4, 0.66] : lay.kind === 'pair' ? [0, 0.8] : [0.3, 0.84];
    nl = x < p[0] ? 1 : x < p[1] ? 2 : 3;
    if (F.arche === 'zigzag' && nl === 3) nl += (rs() < 0.45 ? 1 : 0) + (rs() < 0.15 ? 1 : 0);   // 3~5개
  }
  if (lay.kind === 'pair') nl = Math.max(2, nl);
  if (lay.ncAuto !== false && lay.kind === 'hang') nl = Math.max(2, nl);   // 현애 한 포기만이면 아래 절반이 빔
  F.nl = nl;
  F.hostUpper = rs() < 0.35;            // 손님이 주보다 위에 있는 경우 65% (STATS tall guest dy 중앙값 +0.35)
  F.textOn = rs() < 0.76;               // 화제 101/134 (75%)
  // 화제 자리: 옆 세로 기둥 59 : 위 채움 50. 한 포기만 있으면 위가 비므로 위 채움, 위에서 내려온 절벽이면 옆 기둥
  const pCol = F.arche === 'zigzag' && nl === 1 ? 0.25 : F.arche === 'topHang' ? 0.85 : 0.55;
  F.role = rs() < pCol ? 'side-column' : 'top-fill';
  // 2겹 바위: 세로 폭의 16% = 바위 있는 폭의 약 22%. 앞의 짙은 쐐기 돌 또는 뒤의 옅은 바위
  F.second = F.rock && F.arche !== 'topHang' && rs() < 0.24 ? (rs() < 0.6 ? 'wedge' : 'pale') : null;
  F.pair = rs() < 0.5 ? 'unify' : 'contrast';
  return F;
}

// ───────────────────────── 세로 족자: 계획 ─────────────────────────
function tall(W, H, lay, r, F) {
  const R = (a, b) => a + (b - a) * r();
  const side = F.side, s = side === 'left' ? 1 : -1;          // s: 바위 쪽에서 화면 안쪽(화제 쪽)으로
  const Y = t => H * (1 - t);                                  // t: 위에서 잰 높이 비율 (0 위 → 1 아래)
  const X = f => side === 'left' ? W * f : W * (1 - f);        // f: 바위 쪽 테두리에서 잰 가로 비율
  const tOf = y => 1 - y / H, fOf = x => side === 'left' ? x / W : 1 - x / W;
  const box = (f0, f1, t0, t1) => ({ x0: Math.min(X(f0), X(f1)), x1: Math.max(X(f0), X(f1)), y0: Math.min(Y(t0), Y(t1)), y1: Math.max(Y(t0), Y(t1)) });
  const rocks = [], extra = [], slots = [];
  const nl = F.nl;
  let main = null;
  const build = spec => Rock.build(spec, r, W, H);
  const topOf = (rk, f) => {                                    // 바위 정상 (없으면 그 x의 윗변)
    const a = rk.anchors && rk.anchors.top;
    if (a) return { x: a.x, y: a.y };
    const x = X(f); return { x, y: Rock.topAt(rk, x) ?? rk.bb.y1 };
  };
  const ledgeAt = (rk, y) => {                                  // 그 높이의 턱 (없으면 열린 쪽 윤곽)
    const l = rk.anchors && rk.anchors.ledges.find(q => Math.abs(q.y - y) < 0.04 * H);
    if (l) return { x: l.x, y: l.y };
    const x = Rock.sideAt(rk, y, s); return { x: x ?? rk.cx, y };
  };
  const slot = (o) => { o.t = tOf(o.y); o.f = fOf(o.x); slots.push(o); return o; };
  const ground = (f, t) => slot({ x: X(f), y: Y(t), at: 'ground', s });
  const TL = () => R(0.83, 0.94);                               // 아래 단: 레퍼런스 0.85 (0.76–0.93)

  // 1. 단(포기 밑동 높이)과 바위. 레퍼런스: 위 밑동 0.40(0.33–0.47), 아래 0.85(0.76–0.93), 3단이면 0.37/0.6/0.93
  //    바위 위 끝 0.36, 아래 끝 0.86(절반은 밑변에 안 닿음). 바위의 67%가 좌우 테두리에 붙음
  const A = F.arche;
  if (A === 'edgeFull' || A === 'edgeBridge') {
    // 테두리 바위. Full: 밑변 밖까지 이어지고 턱마다 포기(tall-rock-column), Bridge: 가운데 떠서 아래 포기와 떨어짐
    const full = A === 'edgeFull', d = full ? R(0.36, 0.55) : R(0.32, 0.5), tr = R(0.3, 0.42), tb = full ? 1.06 : R(0.7, 0.84);
    const tm = nl >= 3 ? (full ? R(0.56, 0.66) : (tr + tb) / 2 + R(-0.04, 0.04)) : null;
    const lowLedge = full && r() < 0.6, tl = lowLedge ? R(0.8, 0.9) : TL();
    const ledges = []; if (tm) ledges.push(Y(tm)); if (lowLedge) ledges.push(Y(tl));
    main = build({ kind: 'edge', edge: side, box: box(0, d, tr, tb), open: s, ledges, tone: 'normal' });
    slot(Object.assign(topOf(main, d * 0.5), { at: 'top', s, allow: { [side]: true } }));
    if (tm) slot(Object.assign(ledgeAt(main, Y(tm)), { at: 'ledge', s }));
    if (lowLedge) slot(Object.assign(ledgeAt(main, Y(tl)), { at: 'ledge', s }));
    else if (full) slot({ x: (Rock.sideAt(main, Y(tl), s) ?? X(d)) + s * W * R(0, 0.1), y: Y(tl), at: 'ground', s });
    else ground(r() < 0.6 ? d * R(0.75, 1.05) + R(0, 0.1) : R(0.1, 0.3), tl);
  } else if (A === 'standBridge' || A === 'standFull') {
    // 홀로 선 돌. Bridge: 0.35~0.8에 떠서 정상 포기와 아래(0.85~0.95) 포기를 잇는 다리
    const bridge = A === 'standBridge', fc = bridge ? R(0.2, 0.36) : R(0.22, 0.4), w = bridge ? R(0.3, 0.46) : R(0.3, 0.48);
    const tr = bridge ? R(0.32, 0.45) : R(0.36, 0.5), tb = bridge ? R(0.7, 0.84) : R(0.95, 1.0);
    const tm = nl >= 3 ? (tr + tb) / 2 + R(-0.04, 0.04) : null;
    const lowLedge = !bridge && r() < 0.5, tl = lowLedge ? R(0.78, 0.88) : bridge ? TL() : tb - R(0, 0.02);
    const ledges = []; if (tm) ledges.push(Y(tm)); if (lowLedge) ledges.push(Y(tl));
    main = build({ kind: 'standing', edge: null, box: box(fc - w / 2, fc + w / 2, tr, tb), open: s, ledges, tone: 'normal' });
    slot(Object.assign(topOf(main, fc), { at: 'top', s }));
    if (tm) slot(Object.assign(ledgeAt(main, Y(tm)), { at: 'ledge', s }));
    if (lowLedge) slot(Object.assign(ledgeAt(main, Y(tl)), { at: 'ledge', s }));
    else if (bridge) ground(fc + R(-0.1, 0.35), tl);
    else slot({ x: (Rock.sideAt(main, Y(tl) + 0.01 * H, s) ?? X(fc + w / 2)) + s * W * R(0, 0.05), y: Y(tl), at: 'ground', s });
  } else if (A === 'topHang') {
    // 위 테두리에서 내려오는 혀 모양 절벽 (개복 145240, 이하응 Honolulu). 혀끝 밑에 포기가 매달림
    // (안정판 Rock은 'top'을 옆 턱으로 대신 그림. edge에는 붙는 모서리 쪽을 줌)
    const fw = R(0.45, 0.68), tt = R(0.3, 0.46);
    main = build({ kind: 'top', edge: side, box: box(0, fw, -0.02, tt), open: s, tone: 'normal' });
    const un = (main.anchors && main.anchors.under) || [];
    const u0 = un[0] || { x: X(fw * 0.7), y: Rock.bottomAt(main, X(fw * 0.7)) ?? Y(tt) };
    slot({ x: u0.x, y: u0.y + 0.004 * H, at: 'under', s, allow: { [side]: true } });
    if (nl >= 3 && un[1]) slot({ x: un[1].x, y: un[1].y + 0.004 * H, at: 'under', s, allow: { [side]: true } });
    if (nl >= 2) { const o = ground(R(0.5, 0.8), TL()); o.s = r() < 0.6 ? -s : s; }   // 아래에서 맞받는 포기
  } else if (A === 'ledgeHang') {
    // 옆 테두리에서 튀어나온 턱(현애). 턱 밑에 매달린 포기 + 턱 위 작은 포기
    const d = R(0.25, 0.42), t0 = R(0.3, 0.42), t1 = t0 + R(0.12, 0.2);
    main = build({ kind: 'ledge', edge: side, box: box(0, d, t0, t1), open: s, tone: 'normal' });
    const un = (main.anchors && main.anchors.under) || [];
    const u0 = un[0] || { x: X(d * 0.7), y: Rock.bottomAt(main, X(d * 0.7)) ?? Y(t1) };
    slot({ x: u0.x, y: u0.y + 0.004 * H, at: 'under', s, allow: { [side]: true } });
    // 둘째 포기는 아래 땅에서 맞받음(드리운 잎과 함께 아래 절반을 채움). 셋이면 턱 위에도 작게
    const withTop = nl >= 3;
    if (withTop) slot(Object.assign(topOf(main, d * 0.5), { at: 'top', s, allow: { [side]: true } }));
    if (nl >= 3 || !withTop) ground(R(0.3, 0.7), TL());
  } else if (A === 'behind') {
    // 주 포기 뒤(바위 쪽)에 선 돌. 바위 머리에 작은 손님 (rise·sweep 勢)
    const fc = R(0.14, 0.3), w = R(0.24, 0.38), tr = nl >= 2 ? R(0.36, 0.5) : R(0.42, 0.58), tb = R(0.93, 1.0);
    const tm = nl >= 3 ? R(0.62, 0.72) : null;
    main = build({ kind: 'standing', edge: null, box: box(fc - w / 2, fc + w / 2, tr, tb), open: s, ledges: tm ? [Y(tm)] : [], tone: 'normal' });
    const g0 = ground(fc + w / 2 + R(-0.06, 0.12), TL());
    if (nl === 1 && r() < 0.5) slot({ x: g0.x + s * W * R(0.12, 0.22), y: g0.y, at: 'comp', s: r() < 0.5 ? -s : s });   // 같은 단의 짝 포기
    if (nl >= 2) slot(Object.assign(topOf(main, fc), { at: 'top', s }));
    if (tm) slot(Object.assign(ledgeAt(main, Y(tm)), { at: 'ledge', s }));
  } else if (A === 'edgeTop') {
    // 테두리 바위 머리에 주 포기, 긴 잎이 위로 (rise·sweep 勢)
    const d = R(0.3, 0.45), tr = R(0.45, 0.62), tm = nl >= 3 ? R(0.68, 0.78) : null;
    main = build({ kind: 'edge', edge: side, box: box(0, d, tr, 1.06), open: s, ledges: tm ? [Y(tm)] : [], tone: 'normal' });
    slot(Object.assign(topOf(main, d * 0.5), { at: 'top', s, allow: { [side]: true } }));
    if (tm) slot(Object.assign(ledgeAt(main, Y(tm)), { at: 'ledge', s }));
    if (nl >= 2) ground(d + R(0, 0.2), TL());
  } else {
    // 바위 없음: 포기 3~5개를 좌우로 엇갈려 계단처럼 쌓음(stacked-clumps 108폭). 한 개면 아래에 크게
    if (nl === 1) {
      const cut = r() < 0.3, f = R(0.25, 0.42), y = cut ? -0.01 * H : Y(R(0.85, 0.95)), allow = cut ? { bottom: true } : {};
      slot({ x: X(f), y, at: cut ? 'cut' : 'ground', s, allow });
      // 같은 높이(같은 단)에 작은 짝 포기: 한 포기의 가운데 띠가 비지 않게 (base side → both 23+21폭)
      if (r() < 0.6) slot({ x: X(Math.max(0.08, f - R(0.12, 0.22))), y, at: 'comp', s: r() < 0.6 ? -s : s, allow });
    } else {
      const tTop = R(0.33, 0.45), tBot = TL();
      for (let i = 0; i < nl; i++) {                            // 위에서부터. 맨 위는 바위 쪽(화제 반대쪽)
        const t = tTop + (tBot - tTop) * i / (nl - 1) + (i && i < nl - 1 ? R(-0.03, 0.03) : 0);
        const f = i % 2 === 0 ? R(0.16, 0.38) : R(0.56, 0.76);
        slot({ x: X(f), y: Y(t), at: i === nl - 1 ? 'ground' : 'zig', s: f < 0.5 ? s : -s });
      }
    }
  }
  if (main) rocks.push(main);

  // 2. 앞의 짙은 쐐기 돌(2겹 바위의 하나): 아래 포기가 그 위에 섬
  if (F.second === 'wedge') {
    const lo = slots.filter(o => o.at === 'ground').sort((a, b) => b.t - a.t)[0];
    if (lo) {
      const w = W * R(0.16, 0.28), cx = lo.x + s * W * R(-0.05, 0.06), y1 = lo.y + H * R(0.0, 0.012);
      const rk = build({ kind: 'low', edge: null, box: { x0: cx - w / 2, x1: cx + w / 2, y0: -0.02 * H, y1 }, open: s, tone: 'dark', ref: main, pair: 'contrast' });
      rocks.push(rk);
      const ty = Rock.topAt(rk, lo.x); if (ty != null) { lo.y = ty - 0.004 * H; lo.t = tOf(lo.y); lo.at = 'wedge'; }
    }
  }

  // 3. 주·손님과 먹 농도. 위·뒤 포기는 담묵(0.55~0.75), 아래·앞 포기는 농묵 (십곡병, 138783, 개복)
  const byT = slots.slice().sort((a, b) => a.t - b.t);
  const lowT = byT[byT.length - 1].t, multi = lowT - byT[0].t > 0.05;          // 단이 둘 이상인가
  const top = byT[0], low = byT.filter(o => o.t > lowT - 0.01).find(o => o.at !== 'comp') || byT[byT.length - 1];
  let host;
  if (A === 'topHang' || A === 'ledgeHang') host = slots.find(o => o.at === 'under');
  else if (A === 'edgeTop') host = top;
  else if (A === 'behind' || A === 'zigzag') host = low;
  else host = F.hostUpper ? top : low;
  for (const o of slots) {
    if (!multi || o.t > lowT - 0.01) o.tone = 1;
    else if (o === top) o.tone = o === host ? R(0.8, 0.92) : R(0.55, 0.75);
    else o.tone = o === host ? 1 : R(0.72, 0.88);
  }
  if (A === 'topHang' || A === 'ledgeHang') { host.tone = 1; for (const o of slots) if (o !== host && o.at === 'top') o.tone = R(0.55, 0.75); }

  // 4. 잎 끝 겨냥(勢의 끝점). 위 포기의 긴 잎은 0.1~0.25까지(long-leaves-reach-top 26폭),
  //    아래 포기는 위 포기 쪽 0.45~0.65까지 올라 단 사이를 메움(빈 띠 0~1칸이 83%), 현애는 아래 절반으로 늘어짐
  //    주 무더기가 아니면 '보조 무더기 크기' 슬라이더를 따름
  const rise = lay.kind === 'rise', sweep = lay.kind === 'sweep';
  const kSub = (0.6 + 0.6 * lay.hand.sub) / 0.93;
  const clampX = x => Math.min(W * 0.95, Math.max(W * 0.05, x));
  const clampY = y => Math.min(H * 0.94, Math.max(H * 0.06, y));
  const ordered = [host].concat(slots.filter(o => o !== host));
  for (const o of ordered) {
    const isHost = o === host, si = o.s, upper = o === top && multi;
    const above = byT.filter(q => q.t < o.t - 0.05).pop();        // 바로 위 단
    let tx, ty;
    if (o.at === 'under') {                                    // 매달려 아래·옆으로 늘어짐
      tx = o.x + si * W * R(0.25, 0.45); ty = o.y - H * R(0.32, 0.48);
      o.axis = (si > 0 ? 0 : Math.PI) - si * R(20, 45) * DEG;
    } else if (o.at === 'comp') {                              // 짝 포기: 작게, 가운데 높이까지
      ty = Y(o.t - R(0.28, 0.42)); tx = o.x + si * W * R(0.12, 0.3);
      o.axis = Math.PI / 2 - si * R(5, 20) * DEG;
    } else if (upper || (o.at === 'top' && slots.length === 1)) {   // 맨 위 포기: 긴 잎이 위로 아치
      // 화제가 없으면 위 띠를 잎이 채움 (위 0.1까지 비워 두는 경우는 18/134뿐)
      const reach = !F.textOn ? R(0.05, 0.11) : isHost ? R(0.08, 0.18) : R(0.1, 0.22);
      ty = Y(Math.min(reach, o.t - 0.12)); tx = o.x + si * W * (isHost ? R(0.25, 0.48) : R(0.15, 0.38));
      o.axis = Math.PI / 2 - si * R(8, 28) * DEG;
    } else if (o.at === 'ledge' || o.at === 'zig') {            // 가운데 턱·계단: 옆으로 비스듬히, 위 단 근처까지
      const up = o.at === 'zig' ? R(0.18, 0.3) : R(0.0, 0.12);
      ty = Y(Math.max(0.08, o.t - up)); tx = o.x + si * W * R(0.3, 0.5);
      o.axis = Math.PI / 2 - si * (o.at === 'zig' ? R(10, 30) : R(30, 55)) * DEG;
    } else if (!isHost && o === low && multi && A !== 'topHang' && A !== 'ledgeHang' && r() < 0.55) {
      // 아래 손님: 옆으로 넘어가 밑동보다 낮게 처지는 잎 (레퍼런스 난 아래 끝 0.95 > 아래 밑동 0.85)
      ty = Y(Math.min(0.97, o.t + R(0.02, 0.07))); tx = o.x + si * W * R(0.4, 0.6);
      o.axis = Math.PI / 2 - si * R(35, 55) * DEG; o.droop = true;
    } else {                                                    // 아래 포기: 위·옆으로 휩쓸림
      const single = !multi, big = isHost ? 1 : 0.75;
      // 한 포기만이면 화풍의 잎 길이(style.len<1)로 줄어드는 만큼 더 높이 겨냥
      const tt = single ? (F.textOn ? R(0.1, 0.24) : R(0.06, 0.16)) : sweep ? R(0.45, 0.6) : rise ? R(0.4, 0.55) : R(0.44, 0.6);
      // 바로 위 단 근처까지 올라 단 사이를 메움
      ty = Y(Math.min(tt + (1 - big) * 0.12, above ? above.t + R(0.0, 0.1) : 1, o.t - 0.12));
      tx = o.x + si * W * (sweep ? R(0.45, 0.62) : R(0.28, 0.52)) * (single ? 1 : big);
      o.axis = Math.PI / 2 - si * (rise ? R(0, 12) : sweep ? R(25, 45) : R(8, 25)) * DEG;
    }
    let T = [o.x + (tx - o.x) * lay.hand.len, o.y + (ty - o.y) * lay.hand.len];
    if (!isHost) T = [o.x + (T[0] - o.x) * kSub, o.y + (T[1] - o.y) * kSub];
    o.T = [clampX(T[0]), clampY(T[1])];
  }

  // 5. 화제 자리: 바위·위 포기 반대쪽(좌우 두 세로 축). 옆 세로 기둥(폭 0.2~0.32W, 0.04~0.6H) 또는 위 띠 채움(0.45~0.65W × ~0.25H).
  //    글씨 먹 위 끝은 0.06 (SYNTHESIS 1절) → 자리 위 끝 0.015~0.035. 화면 좌표 y 아래로. 기둥 높이에 그쪽으로 뻗는 가운데 포기가 있으면 기둥을 줄이고, 위 띠는 그 밑 잎 끝보다 위에서 멈춤
  let zf0, zt0, zt1;
  if (F.role === 'side-column') {
    zf0 = 0.985 - R(0.2, 0.32); zt0 = R(0.015, 0.035); zt1 = R(0.46, 0.6);
    for (const o of slots) if (o !== top && o.t > 0.48 && o.t < 0.84 && (o.f > zf0 - 0.3 || o.s === s)) zt1 = Math.min(zt1, o.t - 0.14);
    zt1 = Math.max(zt1, zt0 + 0.3);
  } else {
    zf0 = 0.985 - R(0.45, 0.65); zt0 = R(0.015, 0.035); zt1 = R(0.22, 0.3);
    for (const o of slots) if (fOf(o.T[0]) > zf0 - 0.05) zt1 = Math.min(zt1, tOf(o.T[1]) - 0.08);
    zt1 = Math.max(zt1, zt0 + 0.14);
  }
  // 글귀가 없으면 관지·인장만 들어갈 작은 위 모서리만 비움 (잎은 나머지 위 띠를 채움)
  if (!F.textOn) { zf0 = Math.max(zf0, 0.985 - R(0.13, 0.2)); zt1 = Math.min(zt1, zt0 + R(0.2, 0.28)); }
  const zone = { x0: Math.min(X(zf0), X(0.985)), x1: Math.max(X(zf0), X(0.985)), y0: H * zt0, y1: H * zt1 };
  const av = { x0: zone.x0 - 0.02 * W, x1: zone.x1 + 0.02 * W, y0: H - zone.y1 - 0.015 * H, y1: H - zone.y0 + 0.02 * H };

  // 6. 뒤의 옅은 바위(2겹 바위의 다른 하나). 화제 자리 아래로
  if (F.second === 'pale') {
    const fc = R(0.35, 0.6), w = R(0.24, 0.38);
    let tr = R(0.45, 0.6);
    if (fc + w / 2 > zf0 - 0.02) tr = Math.max(tr, zt1 + 0.06);
    const rk = build({ kind: 'standing', edge: null, box: box(fc - w / 2, fc + w / 2, tr, R(0.9, 1.0)), open: s, tone: 'pale', ref: main, pair: F.pair });
    rocks.unshift(rk);                                         // 뒤 바위가 먼저 그려짐
  }

  // 7. 잎 끝이 화제 자리 안이면 밖으로 비킴(가로로 안쪽 경계까지, 또는 밑동이 아래면 자리 밑으로. 덜 움직이는 쪽)
  //    휘어 올라가는 잎의 배가 자리 안으로 들지 않게 아래로 비킬 때는 여유를 둠
  const innerX = X(zf0) - s * 0.03 * W;
  const steer = (o, T) => {
    let [tx, ty] = T;
    if (!(tx > av.x0 && tx < av.x1 && ty > av.y0 && ty < av.y1)) return T;
    const below = av.y0 - 0.05 * H, dX = Math.abs(tx - innerX), dY = ty - below;
    if (o.y < av.y0 && dY < dX * 1.2) ty = below; else tx = innerX;
    return [tx, ty];
  };
  const clumps = [];
  let hostLm = 0, wU = 0;
  for (const o of ordered) {
    const isHost = o === host, T = steer(o, o.T);
    const Lm = Math.hypot(T[0] - o.x, T[1] - o.y) * 1.05;
    if (isHost) { hostLm = Lm; wU = Math.min(H * 1.6, Math.max(H * 0.9, Lm / 0.5)); }   // 붓 굵기 기준은 주 무더기에 묶음
    const sc = Math.min(1, Math.max(0.3, Lm / hostLm));
    // 현애의 매달린 포기는 잎을 더 많이·양쪽으로 (드리운 잎이 아래 절반을 채움, drooping-leaves 16폭)
    // 맨 아래 포기는 양쪽으로 펼쳐 처지는 옆 잎이 밑 띠를 채움 (레퍼런스 난 아래 끝 0.95)
    const hang = o.at === 'under', bothP = hang ? 0.6 : o === low && multi ? 0.5 : isHost ? 0.3 : 0.25;
    // 화제가 없는 그림의 위 포기는 잎을 더 둬서 위 띠를 채움
    const n = isHost ? Math.round(lay.hand.count * (hang ? 1.25 : 1)) : Math.max(4, Math.round(lay.hand.count * ((o === top && !F.textOn ? 0.55 : 0.35) + 0.45 * sc)));
    clumps.push({ bx: o.x, by: o.y, s: o.s, axis: o.axis, target: T, Lm, wU, U: wU, scale: 1, sub: !isHost,
      n, maxCross: Math.round(isHost ? R(4, 8) : R(2, 5)),
      role: isHost ? '주' : o.at, at: o.at, both: r() < bothP, allow: o.allow || {}, tone: o.tone, avoid: av, level: +o.t.toFixed(3),
      // 맨 아래 포기(땅·쐐기·낮은 턱)는 바깥 잎 1~3장이 밑동보다 낮게 처짐 (레퍼런스 난 아래 끝 0.95 > 아래 밑동 0.85)
      drape: o.t > lowT - 0.01 && o.at !== 'under' && !o.allow?.bottom && r() < 0.75 ? 1 + Math.floor(r() * 2.5) : 0 });
  }
  // 8. 땅: 받침 없이 선 포기 밑에 가끔 땅 점·풀포기 (레퍼런스 세로 121/134는 땅을 그리지 않음). 계단 포기는 조금 더 자주
  for (const c of clumps) {
    if ((c.at !== 'ground' && c.at !== 'zig') || c.allow.bottom) continue;
    if (rocks.some(rk => Rock.contains(rk, c.bx, c.by - 0.01 * H))) continue;
    const p = c.at === 'zig' ? 0.5 : 0.22;
    if (r() < p) extra.push(...(r() < 0.75 ? Rock.groundDots(r, c.bx, c.by, W * R(0.08, 0.16), H) : Rock.grassTufts(r, c.bx, c.by, W * R(0.08, 0.14), H * 0.4)));
  }
  const hc = clumps[0];
  const topGoal = Math.min(...clumps.map(c => tOf(c.target[1])));
  return { kind: lay.kind, s: hc.s, on: A, rels: clumps.slice(1).map(c => c.role), rocks, extra, clumps,
    text: { on: F.textOn, role: F.role, zone }, bw: Math.abs(hc.target[0] - hc.bx), bh: Math.abs(hc.target[1] - hc.by),
    frame: { arche: A, side, nl, levels: slots.map(o => +o.t.toFixed(2)).sort((a, b) => a - b), role: F.role, textOn: F.textOn, second: F.second, topGoal } };
}

// ───────────────────────── 화첩·가로·두루마리: 예전 계획 ─────────────────────────
// 레퍼런스 241폭 통계에서 온 원칙:
//  화첩·가로: 무더기 1개가 80~96%. 주 무더기 상자 0.7~0.9W × 0.75~0.9H, 가장 긴 잎 약 0.8H. 땅·바위는 대개 그리지 않는다.
//  밑동은 한쪽으로 치우치고 긴 잎은 반대쪽으로 넘어가며, 그 위 모서리가 비어 화제 자리가 된다.
// (예전 makePlan을 그대로 옮김. 바위는 Rock.build로 만들되 난수 순서를 지켜 같은 시드면 예전과 같은 그림)
function classic(W, H, lay, r, rs) {
  const R = (a, b) => a + (b - a) * r();
  const land = W > H, tall = lay.format === 'tall', rocks = [], extra = [], clumps = [];
  const s = r() < 0.5 ? 1 : -1;                    // 勢가 흐르는 쪽 (+1: 오른쪽)
  const back = s > 0 ? 'left' : 'right';           // 勢가 출발하는 쪽 가장자리
  const bw = R(...BOX[lay.format].w) * W, bh = R(...BOX[lay.format].h) * H;
  const Xp = px => s > 0 ? px : W - px;            // 출발 쪽 가장자리에서 px만큼
  const clampX = x => Math.min(W * 0.95, Math.max(W * 0.05, x));
  const clampY = y => Math.min(H * 0.92, Math.max(H * 0.06, y));
  const pickStyle = pMoss => (r() < pMoss ? 'moss' : 'seokpa');     // (예전 인자. 난수 순서를 지키려고 남김)
  const edgeRock = (edge, depth, b0, b1, hang) => Rock.build({ kind: hang ? 'ledge' : 'edge', edge, open: s,
    box: { x0: edge === 'left' ? 0 : W - depth, x1: edge === 'left' ? depth : W, y0: b0, y1: b1 } }, r, W, H);
  const standRock = (cx, by, w, h, low) => Rock.build({ kind: low ? 'low' : 'standing', edge: null, open: s,
    box: { x0: cx - w / 2, x1: cx + w / 2, y0: by, y1: by + h } }, r, W, H);
  const gy = H * (tall ? R(0.04, 0.1) : R(0.04, 0.13));
  // 받침 없는 밑동 (레퍼런스의 80% 이상은 땅을 그리지 않음): 가끔 풀점 몇 개만
  // 땅은 87%의 그림에서 그리지 않음. 그릴 때도 선이 아니라 점이나 작은 풀포기. 돌이 있으면 거의 안 그림
  const baseGround = (x, y) => extra.push(...(r() < 0.6 ? Rock.groundDots(r, x, y, W * R(0.06, 0.14), H) : Rock.grassTufts(r, x, y, W * R(0.08, 0.16), bh)));
  const tufts = (x, y) => { if (r() < (rocks.length ? 0.04 : 0.13)) baseGround(x, y); return y; };
  let support = {}, on, host;
  const pend = [];                                  // 계획 단계에서 미리 정한 손님 자리

  if (lay.kind === 'pair') {
    // 석파식: 가장자리(또는 홀로 선) 바위 하나에 무더기 둘. 하나는 바위 머리, 하나는 바위 발치
    on = 'pair';
    const edge = r() < 0.6, rh = H * (tall ? R(0.45, 0.68) : R(0.35, 0.5));
    let rock, topX, footX;
    if (edge) {
      const depth = Math.min(W * R(0.35, 0.6), rh * 1.2);
      pickStyle(0.25); rock = edgeRock(back, depth, -0.08 * H, rh);
      topX = Xp(depth * R(0.45, 0.75)); footX = Xp(depth * R(0.95, 1.15));
      support.depth = depth;
    } else {
      const w = Math.min(W * R(0.4, 0.62), rh * R(0.6, 0.95)), cx = Xp(W * R(0.3, 0.45)), by = H * R(0.02, 0.05);
      pickStyle(0.4); rock = standRock(cx, by, w, rh, false);
      topX = cx + s * w * R(-0.1, 0.2); footX = cx + s * w * R(0.5, 0.75);
      support.depth = w;
    }
    rocks.push(rock); support.rock = rock;
    const topY = (Rock.topAt(rock, topX) ?? rh) - 0.004 * H;
    const cut = r() < 0.4, footY = cut ? -0.01 * H : tufts(footX, gy);
    const top = { bx: topX, by: topY, s, axis: Math.PI / 2 - s * R(10, 30) * DEG, allow: edge ? { [back]: true } : {} };
    const foot = { bx: clampX(footX), by: footY, s: r() < 0.9 ? s : -s, axis: Math.PI / 2 - s * R(0, 15) * DEG, allow: cut ? { bottom: true } : {} };
    const hostTop = r() < 0.5;
    host = hostTop ? top : foot;
    host.target = hostTop ? [clampX(topX + s * bw * R(0.6, 0.9)), clampY(topY + bh * R(-0.45, 0.2))]
                          : [clampX(foot.bx + foot.s * bw * R(0.4, 0.75)), clampY(footY + bh * R(0.55, 0.95))];
    pend.push(Object.assign(hostTop ? foot : top, { rel: hostTop ? 'foot' : 'top', sc: R(0.4, 0.85) }));
  } else if (lay.kind === 'hang') {
    // 출발 쪽 가장자리에서 튀어나온 절벽 아래에 매달림. 절벽은 화면 위에 닿지 않음
    on = 'cliff';
    const depth = Math.min(W * R(0.2, 0.38), H * R(0.18, 0.3), bw * 0.7);
    const by0 = H * (tall ? R(0.5, 0.7) : R(0.42, 0.55));
    const b0 = by0 - H * R(0.04, 0.1), b1 = Math.min(H * 0.82, by0 + H * R(0.12, 0.22));
    pickStyle(0.25); const rock = edgeRock(back, depth, b0, b1, true);
    rocks.push(rock); support = { rock, depth };
    const bx = Xp(depth * R(0.55, 0.85)), by = (Rock.bottomAt(rock, bx) ?? by0) + 0.004 * H;
    host = { bx, by, s, axis: (s > 0 ? 0 : Math.PI) - s * R(20, 45) * DEG, allow: { [back]: true },
      target: [clampX(bx + s * bw * R(0.6, 0.95)), clampY(by - bh * R(0.6, 1.0))] };
  } else {
    const ons = tall ? (lay.rock ? { rockBehind: 1.2, rockEdge: 1, plain: 0.8, ground: 0.1, bottom: 0.5 }
                                 : { plain: 1.6, bottom: 0.7, slope: 0.3, ground: 0.1, bare: 0.3 })
                     : (lay.rock ? { plain: 2.4, bottom: 0.8, slope: 0.25, ground: 0.1, rockUnder: 0.7, rockBehind: 0.4 }
                                 : { plain: 2.4, bottom: 0.8, slope: 0.25, ground: 0.1, bare: 0.3 });
    if (lay.kind !== 'rise') ons.bare = 0;
    on = pickW(r, ons);
    let bx = Xp(W * (tall ? R(0.2, 0.42) : R(0.25, 0.45)));
    let by = gy, allow = {};
    if (on === 'rockEdge') {                       // 출발 쪽 가장자리에서 솟은 바위 머리
      const depth = Math.min(Math.abs(bx - Xp(0)) * R(1.35, 1.8), W * 0.5);
      const top = H * (tall ? R(0.4, 0.6) : R(0.22, 0.35));
      pickStyle(0.2); const rock = edgeRock(back, depth, -0.08 * H, top);
      rocks.push(rock); support = { rock, depth };
      bx = Xp(depth * R(0.45, 0.75)); by = (Rock.topAt(rock, bx) ?? top) - 0.004 * H;
      allow = { [back]: true };
    } else if (on === 'rockUnder') {               // 밑동 아래 낮고 넓적한 돌 (주 무더기보다 훨씬 작게)
      const w = Math.min(bw * R(0.2, 0.35), W * 0.3), h = Math.min(bh * R(0.08, 0.16), H * 0.14);
      const cx = bx + s * w * R(-0.1, 0.15);
      pickStyle(0.5); const rock = standRock(cx, gy - 0.006 * H, w, h, true);
      rocks.push(rock); support = { rock };
      by = (Rock.topAt(rock, bx) ?? gy + h) - 0.003 * H;
    } else if (on === 'rockBehind') {              // 밑동 뒤(출발 쪽)에 선 돌. 난은 돌 앞에서 뻗음
      const h = tall ? Math.min(bh * R(0.7, 1.2), H * 0.6) : Math.min(bh * R(0.3, 0.55), H * 0.45);
      const w = Math.min(h * R(0.5, 0.8), W * (tall ? 0.45 : 0.25));
      const cx = bx - s * w * R(0.3, 0.55);
      pickStyle(0.5); const rock = standRock(cx, gy - 0.005 * H, w, h, false);
      rocks.push(rock); support = { rock, depth: w, standing: true };
      tufts(bx, gy);
    } else if (on === 'ground') {
      const tilt = R(-0.04, 0.04) * H;
      support.ground = x => gy + tilt * (x / W - 0.5);
      by = support.ground(bx);
    } else if (on === 'slope') {                   // 출발 쪽 가장자리에서 내려오는 흙 비탈
      const y0 = gy + H * (land ? R(0.06, 0.12) : R(0.05, 0.1)), xEnd = Xp(W * R(0.5, 0.85)), ex = R(0.8, 1.4), x0 = Xp(0);
      const g = x => { const t = Math.min(1, Math.max(0, (x - x0) / (xEnd - x0))); return y0 + (gy - y0) * Math.pow(t, ex); };
      support.ground = g;
      bx = Xp(Math.abs(xEnd - x0) * R(0.25, 0.55)); by = g(bx); allow = { [back]: true };
      support.slopeX = [Math.min(x0, xEnd), Math.max(x0, xEnd)];
    } else if (on === 'bottom') { by = -0.01 * H; allow = { bottom: true }; }
    else if (on === 'bare') { by = H * R(0.12, 0.25); }
    else tufts(bx, gy);                            // plain
    const rise = lay.kind === 'rise';
    host = { bx, by, s, allow, axis: Math.PI / 2 - s * (rise ? R(0, 12) : R(10, 30)) * DEG,
      target: [clampX(bx + s * bw * (rise ? R(0.55, 0.85) : R(0.75, 0.95))), clampY(by + bh * (rise ? R(0.6, 0.95) : R(0.15, 0.45)))] };
  }
  host.target = [host.bx + (host.target[0] - host.bx) * lay.hand.len, host.by + (host.target[1] - host.by) * lay.hand.len];
  const Lm = Math.hypot(host.target[0] - host.bx, host.target[1] - host.by) * 1.05;
  const wU = Math.min(H * 1.6, Math.max(H * 0.9, Lm / 0.5));   // 붓 굵기 기준: 화면 높이에 묶어 작은 난도 너무 가늘지 않게
  clumps.push(Object.assign(host, { Lm, wU, U: wU, scale: 1, sub: false, n: lay.hand.count, maxCross: Math.round(R(4, 8)), role: '주',
    both: r() < (tall ? 0.3 : 0.45) }));

  // 손님 무더기. 레퍼런스: 손님은 거의 언제나 주와 같은 쪽으로 휩쓸림(같음 63 : 반대 6).
  // 바위가 있으면 바위 머리·옆 틈·발치에 붙고(떨어져 따로 있는 경우는 거의 없음), 바위 없는 평지에서는 밑동 높이를 맞춤
  const rk0 = support.rock;
  const guestBase = x => {
    if (support.ground) return { by: support.ground(x) + 0.004 * H };
    if (on === 'bottom') return { by: -0.01 * H, allow: { bottom: true } };
    if (on === 'bare') return { by: host.by + H * R(-0.015, 0.015) };
    return { by: tufts(x, gy) + 0.004 * H };          // 받침 없는 평지: 주와 같은 높이(gy)
  };
  const rels = [];
  const hostOnRockTop = rk0 && host.by > rk0.bb.y0 + rk0.bb.h * 0.6;
  let ng = lay.nc - 1;
  if (tall && !rocks.length && ng > 0 && r() < 0.6) ng = 0;            // 바위 없는 세로 족자는 대개 한 포기
  for (let g = 0; g < ng; g++) {
    let cl = pend.shift();
    if (!cl) {
      const opts = lay.kind === 'hang' ? { below: 2, top: rels.includes('top') ? 0 : 0.8 }
        : rk0 ? { top: !hostOnRockTop && !rels.includes('top') && rk0.bb.h > H * 0.15 ? 2 : 0, side: rk0.bb.h > H * 0.2 && !rels.includes('side') ? 1.5 : 0, foot: hostOnRockTop || !rels.includes('foot') ? 1.2 : 0.2 }
        : tall ? { follow: 1, echo: 0.6 } : { follow: 1.2, echo: 1 };
      const rel = pickW(r, opts);
      const same = r() < 0.9 ? s : -s;
      if (rel === 'echo') {          // 勢의 끝 쪽에 작게. 대개 같은 쪽으로 휩쓸림
        const x = clampX(host.bx + s * bw * R(0.55, 0.9)), sg = r() < 0.85 ? s : -s;
        cl = Object.assign({ bx: x, s: sg, axis: Math.PI / 2 - sg * R(5, 25) * DEG }, guestBase(x));
      } else if (rel === 'follow') { // 주 뒤(출발 쪽)에서 같은 방향으로 작게
        const x = clampX(host.bx - s * W * R(0.06, 0.18));
        cl = Object.assign({ bx: x, s, axis: Math.PI / 2 - s * R(-5, 15) * DEG }, guestBase(x));
      } else if (rel === 'side') {   // 바위 옆 틈에서 바깥 위로 비스듬히
        const y = rk0.bb.y0 + rk0.bb.h * R(0.3, 0.7), x = Rock.sideAt(rk0, y, s);
        cl = { bx: x ?? host.bx, by: y, s, axis: Math.PI / 2 - s * R(35, 60) * DEG, allow: support.depth ? { [back]: true } : {} };
      } else if (rel === 'foot' || rel === 'below') {   // 바위 발치(바위에 붙어서) 또는 화면 밑에서
        let x;
        if (rk0) { const xs = Rock.sideAt(rk0, rk0.bb.y0 + Math.max(2, rk0.bb.h * 0.08), s); x = clampX((xs ?? host.bx) + s * W * R(-0.03, 0.06)); }
        else x = clampX(host.bx + s * W * R(0.08, 0.2));
        const cut = rk0 && rk0.bb.y0 < H * 0.03 ? r() < 0.4 : false;
        cl = Object.assign({ bx: x, s: same, axis: Math.PI / 2 - same * R(0, 20) * DEG }, cut ? { by: -0.01 * H, allow: { bottom: true } } : { by: (rk0 ? gy : guestBase(x).by) });
        if (!cut && rk0 && !support.ground) tufts(x, cl.by);
      } else {                       // 바위 머리 위
        const x = rk0.bb.x0 + rk0.bb.w * R(0.3, 0.7), t = Rock.topAt(rk0, x);
        cl = { bx: clampX(x), by: (t ?? H * 0.5) - 0.004 * H, s, axis: Math.PI / 2 - s * R(10, 30) * DEG, allow: support.depth && !support.standing ? { [back]: true } : {} };
      }
      cl.rel = rel; cl.sc = R(0.35, 0.8);
    }
    rels.push(cl.rel);
    const sc = cl.sc * (0.6 + 0.6 * lay.hand.sub);
    const gLm = Lm * sc, phi = R(50, 90) * DEG, a = cl.axis - cl.s * phi;
    cl.target = [clampX(cl.bx + Math.cos(a) * gLm * 0.9), clampY(cl.by + Math.sin(a) * gLm * 0.9)];
    Object.assign(cl, { Lm: gLm, wU, U: wU, scale: 1, sub: true, n: Math.max(4, Math.round(lay.hand.count * (0.35 + 0.45 * sc))), maxCross: Math.round(R(2, 5)),
      allow: cl.allow || {}, role: cl.rel, both: r() < 0.3 });
    clumps.push(cl);
  }
  // 땅: 비탈은 곡선 윗변 + 아래로 흐려지는 바림, 평지는 밑동마다 점이나 풀포기 (가로선은 긋지 않음)
  if (on === 'slope') {
    const [xa, xb] = support.slopeX;
    rocks.unshift(Rock.slopeBank(r, W, H, support.ground, Math.max(0, xa - W * 0.05), Math.min(W, xb + W * R(0, 0.1))));
    if (r() < 0.4) baseGround(host.bx, host.by);
  } else if (on === 'ground') {
    for (const c of clumps) if (!c.allow.bottom) baseGround(c.bx, c.by - 0.004 * H);
  }
  // 화제: 그림의 약 2/3에 글귀(예전 inscribe 자동 모드). 자리는 잎을 다 그은 뒤 가장 크게 빈 곳(findVoid)으로 정함
  // (난수는 그림 난수 r와 따로 둠: 같은 시드면 예전과 같은 그림)
  const text = { on: rs() < 0.66, role: null, zone: null, fit: 'void' };
  return { kind: lay.kind, s, on, rels, rocks, extra, clumps, bw, bh, text, frame: { arche: 'classic' } };
}

// ───────────────────────── 구도 카드 계획 (영역이 default 가 아닐 때만) ─────────────────────────
// 결정 순서 — 앵커 → 주선(主線)의 끝 → 비울 곳 → 대응 무게 → 화제 역할.
// 카드 데이터는 engine/region.js(Region.CARDS). 같은 시드의 후보 K개는 같은 틀 난수(rs)를 써서 카드의 범주 결정(쪽·가장자리·반세·바위·화제)을
// 공유하고, 연속값(r)만 다름. 좌표: y 위로. 화제 자리(zone)만 y 아래로.
// 반환은 tall()과 같은 plan 모양 + plan.card(카드 기록: id·주 勢·반세·비울 곳·가장자리). plan.region·paper 는 make 가 채움
function cardTall(W, H, lay, r, rs, card, reg) {
  const R = (a, b) => a + (b - a) * r(), RS = (a, b) => a + (b - a) * rs();
  const pickRS = o => pickW(rs, o);
  const side = rs() < 0.5 ? 'left' : 'right', s = side === 'left' ? 1 : -1;   // s: 앵커 쪽에서 勢가 흐르는 쪽
  const Y = t => H * (1 - t), X = f => side === 'left' ? W * f : W * (1 - f);
  const tOf = y => 1 - y / H, fOf = x => side === 'left' ? x / W : 1 - x / W;
  const zbox = (f0, f1, t0, t1) => ({ x0: Math.min(X(f0), X(f1)), x1: Math.max(X(f0), X(f1)), y0: H * Math.min(t0, t1), y1: H * Math.max(t0, t1) });   // 화면 좌표(y 아래로)
  const ubox = (f0, f1, t0, t1) => ({ x0: Math.min(X(f0), X(f1)), x1: Math.max(X(f0), X(f1)), y0: Math.min(Y(t0), Y(t1)), y1: Math.max(Y(t0), Y(t1)) });  // y 위로
  const build = spec => Rock.build(spec, r, W, H);
  const rocks = [], extra = [], slots = [], voids = [];
  const edge = pickRS(card.edge), rockRel = lay.rock === false ? 'none' : (lay.rockArch || pickRS(card.rock));   // 석란 원형 (region.js plan:arch)
  const counterOn = card.counter && rs() < card.counter.p ? card.counter.kind : null;
  const heroOn = rs() < card.hero * (reg.grammar ? reg.grammar.hero / 0.85 : 1);
  const textOn = rs() < Math.min(1, (reg.text ? reg.text.prob : 0.75) * (card.textP ?? 1)) && card.text !== 'none';
  const dense = (reg.hand && reg.hand.count || 10) >= 14;               // 덤불(R4)인가: 잎 끝 높이·보조 포기 크기를 조금 달리함
  let role = card.text, zt = null;                                     // zt: 화제 자리 [f0, f1, t0, t1]
  // 앵커 밑동: 가장자리 관계(잘림 = 밑변에서 잘림 / 닿음 = 옆 테두리에 닿음 / 띄움)
  const rootAt = (f0, f1, t0, t1) => {
    if (edge === 'cut') return { x: X(R(f0, f1)), y: -0.01 * H, at: 'cut', allow: { bottom: true } };
    if (edge === 'touch') return { x: X(R(0.015, 0.05)), y: Y(R(t0, t1)), at: 'ground', allow: { [side]: true } };
    return { x: X(R(f0, f1)), y: Y(R(t0, t1)), at: 'ground', allow: {} };
  };
  let hostMark = null;
  const sitRock = o => {                                                // 포기 곁 낮은 돌(C1)·바닥 띠(C2): 주 포기 자리를 돌에 맞춰 옮김
    const ls = lowStone(W, H, lay, r, rs, o, rockRel, s, side, false);
    rocks.push(ls.rk); if (ls.pair) rocks.push(ls.pair);
    hostMark = Object.assign({ site: ls.site }, ls.mark); lowLs = ls; lowHost = o;
  };
  let lowLs = null, lowHost = null;
  const lowArch = rockRel === 'C1' || rockRel === 'C2';
  const S = (o) => { o.t = tOf(o.y); o.f = fOf(o.x); slots.push(o); return o; };
  const A = card.id;
  if (A === 'A' || A === 'H' || A === 'I' || A === 'J') {
    // A 구석 뿌리 + 대각 휩쓸기 / H 글씨와 반분(아래 절반에 그림) / I 글씨 속의 작은 난 / J 표본형(가운데 부채)
    const o = A === 'J' ? { x: X(R(0.4, 0.5)), y: Y(R(0.86, 0.93)), at: 'ground', allow: {} }
      : A === 'I' ? { x: X(R(0.3, 0.45)), y: Y(R(0.72, 0.84)), at: 'ground', allow: {} }
      : rootAt(0.08, 0.3, 0.84, 0.94);
    const foot0 = { y: o.y, at: o.at };                                // 돌에 앉히기 전 땅 (반세 포기 자리, counterFoot)
    if (lowArch) sitRock(o);
    o.host = true; S(o);
    const tt = A === 'H' ? R(0.5, 0.6) : A === 'I' ? R(0.52, 0.62) : A === 'J' ? R(0.3, 0.45) : dense ? R(0.36, 0.52) : R(0.3, 0.48);
    const tf = A === 'I' ? R(0.65, 0.8) : A === 'J' ? R(0.78, 0.92) : R(0.88, 1.04);
    o.T = [X(tf), Y(tt)];
    o.axis = Math.PI / 2 - s * (A === 'J' ? R(0, 10) : R(22, 42)) * DEG;
    if (tf > 0.97) o.allow = Object.assign({}, o.allow, { [side === 'left' ? 'right' : 'left']: true });   // 주선이 반대 테두리를 나감(출구)
    o.both = A === 'J' || counterOn === 'leaves';
    if (counterOn === 'clump') {                                         // 반세: 밑동 가까이 작은 둘째 포기, 반대로 기움
      const f = counterFoot(o, foot0);
      const g = { x: o.x + s * W * R(0.12, 0.24), y: f.at === 'cut' ? -0.01 * H : f.y + H * R(-0.01, 0.01), at: f.at === 'cut' ? 'cut' : 'ground', allow: f.at === 'cut' ? { bottom: true } : {}, s: -s, sc: R(0.3, 0.45) };
      g.T = [g.x - s * W * R(0.2, 0.35), Y(tOf(g.y) - R(0.22, 0.32))]; g.axis = Math.PI / 2 + s * R(10, 30) * DEG;
      const x0 = g.x;
      if (clearOfRocks(g, rocks, s, W, H)) { g.T[0] += g.x - x0; S(g); }   // 돌 속이면 윤곽 밖으로, 못 빼면 반세 포기 없음
    }
    if (A === 'H') zt = [0.04, 0.97, 0.03, Math.max(0.3, tt - 0.08)], role = 'block';
    else if (A === 'I') zt = [0.03, 0.97, 0.03, 0.97], role = 'field';     // 글씨 속의 난: 화면 전체가 글 자리, 줄마다 난의 윤곽에서 끊음 (textfield/OBS.md)
    else if (A === 'J') zt = [0.68, 0.97, 0.03, 0.28], role = 'top';
    else if (role === 'counter') zt = [dense ? RS(0.4, 0.55) : RS(0.5, 0.65), 0.975, 0.025, Math.max(0.28, tt - 0.1)];
    else zt = [0.74, 0.975, 0.025, Math.max(0.35, tt - 0.06)];
    if (A === 'A') voids.push(ubox(0.62, 0.95, 0.74, 0.96));               // 휩쓸린 잎 밑의 삼각 여백
  } else if (A === 'B') {
    // 옆에서 들어온 바위(옆 테두리와 밑변에서 잘림) 머리에 주 포기, 잎은 맞은편 여백으로
    const d = R(0.3, 0.46), tr = R(0.48, 0.62);
    const main = build({ kind: 'edge', edge: side, box: ubox(0, d, tr, 1.06), open: s, ledges: [], tone: 'normal' });
    rocks.push(main);
    const a = main.anchors && main.anchors.top, x = a ? a.x : X(d * 0.5);
    const o = S({ x, y: a ? a.y : (Rock.topAt(main, x) ?? Y(tr)), at: 'top', allow: { [side]: true }, host: true });
    o.T = [X(R(0.86, 1.02)), Y(R(0.3, 0.42))]; o.axis = Math.PI / 2 - s * R(18, 38) * DEG;
    o.both = r() < 0.3;
    if (counterOn === 'clump') {                                          // 바위 발치의 작은 포기
      const xs = Rock.sideAt(main, H * 0.08, s);
      const g = S({ x: (xs ?? X(d)) + s * W * R(0.0, 0.06), y: -0.01 * H, at: 'cut', allow: { bottom: true }, s, sc: R(0.3, 0.5) });
      g.T = [g.x + s * W * R(0.3, 0.45), Y(R(0.62, 0.74))]; g.axis = Math.PI / 2 - s * R(25, 45) * DEG;
    }
    zt = [RS(0.5, 0.62), 0.975, 0.025, 0.27];
    voids.push(ubox(0.62, 0.97, 0.66, 0.95));
  } else if (A === 'C') {
    // 현애: 위 테두리에서 내려온 절벽 밑에 매달려 아래·옆으로 쏟아짐. 아래는 크게 비우거나 작은 둘째 포기
    const fw = R(0.42, 0.62), tt = R(0.26, 0.38);
    const main = build({ kind: 'top', edge: side, box: ubox(0, fw, -0.02, tt), open: s, tone: 'normal' });
    rocks.push(main);
    const un = (main.anchors && main.anchors.under) || [];
    const u0 = un[0] || { x: X(fw * 0.7), y: Rock.bottomAt(main, X(fw * 0.7)) ?? Y(tt) };
    const o = S({ x: u0.x, y: u0.y + 0.004 * H, at: 'under', allow: { [side]: true }, host: true });
    o.T = [X(R(0.8, 0.98)), Y(R(0.62, 0.78))]; o.axis = (s > 0 ? 0 : Math.PI) - s * R(20, 45) * DEG;
    o.both = r() < 0.5;
    if (counterOn === 'clump') {
      const g = S({ x: X(R(0.15, 0.35)), y: Y(R(0.88, 0.95)), at: 'ground', allow: {}, s, sc: R(0.3, 0.5) });
      g.T = [g.x + s * W * R(0.25, 0.4), Y(R(0.62, 0.72))]; g.axis = Math.PI / 2 - s * R(10, 30) * DEG;
    }
    zt = rs() < 0.6 ? [RS(0.66, 0.74), 0.975, 0.025, tOf(o.y) + 0.06] : [0.025, RS(0.26, 0.34), tt + 0.06, 0.78];
    role = 'column';
    voids.push(ubox(0.5, 0.97, 0.84, 0.98));
  } else if (A === 'F') {
    // 낮은 띠 + 큰 하늘: 포기가 아래 1/4에 깔리고 잎은 옆으로 낮게 휩쓸림. 위는 큰 여백이나 큰 글씨 면
    const o = rootAt(0.1, 0.34, 0.9, 0.96); o.host = true;
    if (lowArch) sitRock(o);
    S(o);
    o.T = [X(R(0.86, 1.02)), Y(R(0.58, 0.7))]; o.axis = Math.PI / 2 - s * R(45, 65) * DEG;
    if (fOf(o.T[0]) > 0.97) o.allow = Object.assign({}, o.allow, { [side === 'left' ? 'right' : 'left']: true });
    o.both = r() < 0.4;
    if (counterOn === 'clump') {
      const g = S({ x: X(R(0.55, 0.8)), y: o.at === 'cut' ? -0.01 * H : Y(R(0.9, 0.96)), at: o.at === 'cut' ? 'cut' : 'ground', allow: o.at === 'cut' ? { bottom: true } : {}, s: rs() < 0.6 ? s : -s, sc: R(0.3, 0.5) });
      g.T = [g.x + g.s * W * R(0.15, 0.3), Y(R(0.66, 0.76))]; g.axis = Math.PI / 2 - g.s * R(30, 55) * DEG;
    }
    zt = [0.05, 0.97, 0.04, RS(0.36, 0.46)]; role = 'block';
    voids.push(ubox(0.05, 0.95, 0.47, 0.55));
  } else if (A === 'G') {
    // 아치 덮개: 한두 가닥의 아주 긴 잎이 화면 위를 활처럼 덮고 반대쪽으로 떨어짐. 그 아래가 주 여백
    const o = rootAt(0.1, 0.28, 0.82, 0.92); o.host = true;
    if (lowArch) sitRock(o);
    S(o);
    o.T = [X(R(0.8, 0.96)), Y(R(0.46, 0.6))]; o.axis = Math.PI / 2 - s * R(0, 12) * DEG; o.curl = R(1.4, 1.8);
    o.both = counterOn === 'leaves';
    zt = [RS(0.66, 0.74), 0.975, 0.025, 0.36]; role = 'column';
    voids.push(ubox(0.38, 0.8, 0.62, 0.86));
  } else if (A === 'K') {
    // 두 포기의 대화: 좌우에서 서로를 향해 기욺
    const a0 = { x: X(R(0.1, 0.24)), y: Y(R(0.88, 0.95)), at: 'ground', allow: {}, host: true };
    if (lowArch) sitRock(a0);
    const a = S(a0);
    a.T = [X(R(0.7, 0.85)), Y(R(0.42, 0.55))]; a.axis = Math.PI / 2 - s * R(15, 30) * DEG;
    const b = S({ x: X(R(0.74, 0.9)), y: Y(R(0.78, 0.9)), at: 'ground', allow: {}, s: -s, sc: R(0.5, 0.75) });
    b.T = [X(R(0.2, 0.35)), Y(R(0.5, 0.6))]; b.axis = Math.PI / 2 + s * R(15, 30) * DEG;
    zt = [0.3, 0.7, 0.03, 0.34]; role = 'top';
    voids.push(ubox(0.35, 0.65, 0.62, 0.8));
  }
  if (!slots.length) return null;
  // 낮은 돌 곁 손님 (반세 포기가 없을 때 55%)
  if (lowLs && slots.length < 2 && rs() < 0.75) {
    const g = lowGuest(W, H, r, lowLs, lowHost, s);
    if (g) { guestAim(g, W, H, R, false); if (!g.T) { g.T = [g.x + g.s * W * R(0.12, 0.28), Y(Math.max(0.1, tOf(g.y) - R(0.16, 0.26)))]; g.axis = Math.PI / 2 - g.s * R(10, 30) * DEG; } S(g); }
  }
  // 주·손님. 손님은 담묵, 보조 크기는 '보조 무더기 크기'(영역 손 sub)를 따름
  const host = slots.find(o => o.host) || slots[0];
  const ordered = [host].concat(slots.filter(o => o !== host));
  const clampX = x => Math.min(W * 1.02, Math.max(W * -0.02, x)), clampY = y => Math.min(H * 0.95, Math.max(H * 0.05, y));
  // 화제 자리 (y 아래로)와 잎이 피할 속 자리 (y 위로, 가장자리 20%는 잎이 들어와도 됨: 잎과 글씨가 조금 겹치는 것 허용)
  let zone = null, av = null;
  if (zt) {
    zone = zbox(zt[0], zt[1], zt[2], zt[3]);
    const ix = (zone.x1 - zone.x0) * 0.2, iy = (zone.y1 - zone.y0) * 0.15;
    av = textOn && A !== 'I' ? { x0: zone.x0 + ix, x1: zone.x1 - ix, y0: H - zone.y1 + iy, y1: H - zone.y0 } : null;   // I: 잎은 그대로, 글이 잎을 피함
  }
  const steer = T => {                                                  // 잎 끝이 속 자리 안이면 자리 밑으로
    if (!av) return T;
    const [tx, ty] = T;
    if (tx > av.x0 && tx < av.x1 && ty > av.y0 && ty < av.y1) return [tx, av.y0 - 0.04 * H];
    return T;
  };
  const kSub = (0.6 + 0.6 * lay.hand.sub) / 0.93;
  const clumps = [];
  let hostLm = 0, wU = 0;
  const gt = reg.guestTone || [0.65, 0.85], mc = reg.maxCross || [3, 7];
  for (const o of ordered) {
    const isHost = o === host, si = o.s ?? s;
    let T = steer([clampX(o.T[0]), clampY(o.T[1])]);
    if (!isHost) T = [o.x + (T[0] - o.x) * kSub, o.y + (T[1] - o.y) * kSub];
    const Lm = Math.hypot(T[0] - o.x, T[1] - o.y) * 1.05;
    if (isHost) { hostLm = Lm; wU = Math.min(H * 1.6, Math.max(H * 0.9, Lm / 0.5)); }
    const sc = Math.min(1, Math.max(0.25, Lm / hostLm));
    const n = isHost ? Math.round(lay.hand.count * (A === 'I' ? 0.7 : 1)) : Math.max(3, Math.round(lay.hand.count * (o.sc ?? 0.4) * (0.6 + 0.4 * sc)));
    const cl = { bx: o.x, by: o.y, s: si, axis: o.axis, target: T, Lm, wU, U: wU, scale: 1, sub: !isHost,
      n, maxCross: Math.round(isHost ? R(mc[0], mc[1]) : R(Math.max(1, mc[0] * 0.5), Math.max(2, mc[1] * 0.5))),
      role: isHost ? '주' : 'counter', at: o.at, both: !!o.both, allow: o.allow || {}, tone: isHost ? 1 : +R(gt[0], gt[1]).toFixed(3), avoid: av, level: +o.t.toFixed(3),
      drape: o.at !== 'cut' && o.at !== 'under' && r() < (dense ? 0.75 : 0.35) ? 1 + Math.floor(r() * (dense ? 2.5 : 1.5)) : 0 };
    if (o.curl) cl.curl = o.curl;
    if (o.mark) cl._mark = o.mark;
    clumps.push(cl);
  }
  markClumps(clumps, rocks, hostMark, s, r, W, H);                            // 포기 표지 (바위가 있을 때만, CONTRACT 6.3)
  // 땅: 받침 없이 선 포기 밑에 가끔 땅 점·풀포기
  for (const c of clumps) {
    if (c.at !== 'ground' || c.allow.bottom || rocks.some(rk => Rock.contains(rk, c.bx, c.by - 0.01 * H))) continue;
    if (r() < (rocks.length ? 0.7 : 0.25)) extra.push(...(r() < 0.75 ? Rock.groundDots(r, c.bx, c.by, W * R(0.08, 0.16), H) : tagGrass(Rock.grassTufts(r, c.bx, c.by, W * R(0.08, 0.14), H * 0.4), c.bx, c.by)));   // 바위가 있으면 떨어진 포기에 땅 (B)
  }
  clearGrass(extra, clumps, W, H);                                     // C3: 포기 밑동의 풀포기는 뺌 (풀은 빈 턱·비탈에만)
  const hc = clumps[0], footBad = footBadOf(rocks, clumps, W, H);
  return { kind: lay.kind, s: hc.s, on: 'card' + A, rels: clumps.slice(1).map(c => c.role), rocks, extra, clumps,
    text: A === 'I' ? { on: textOn, role, zone, wrap: true } : { on: textOn, role, zone },
    bw: Math.abs(hc.target[0] - hc.bx), bh: Math.abs(hc.target[1] - hc.by),
    card: { id: A, name: card.name, main: Object.assign({}, card.main), counter: card.counter ? Object.assign({}, card.counter) : null, counterOn,
      weight: card.weight, void: card.void, voids, edge, rock: rockRel, arch: rockRel, pair: lowLs && lowLs.pair ? 'contrast' : null, tiers: 0, footBad, text: card.text, hero: heroOn, side }, footBad,
    frame: { arche: 'card', card: A, arch: rockRel, side, nl: clumps.length, levels: slots.map(o => +o.t.toFixed(2)).sort((a, b) => a - b), role, textOn,
      topGoal: Math.min(...clumps.map(c => tOf(c.target[1]))) } };
}
// ───────────────────────── 석란 원형 (rocks2, 영역 모드만) ─────────────────────────
// 원형(lay.rockArch: A1 짧은 다리, A2 긴 띠, B 기둥, C1 낮은 돌, C2 바닥 띠, D 가운데 큰 바위, E 매달림, F 사선 능선)은
// region.js 가 새 줄기 'plan:arch' 로 고름. 여기서는 원형 → Rock.build 의 kind + spec.form, 그리고 바위의 받침 자리(sites)에 포기를 놓음.
// 난수: 원형의 범주 결정(쪽·쌍석·단 수·밑 처리·모양)은 틀 난수 rs(후보 K개 공통), 크기·자리 같은 연속값은 후보 난수 r,
//       Rock.build 에는 바위마다 새 줄기 spec.rng = 'plan:rock:<i>' (I1 의 form 경로는 이 줄기에서만 뽑음)
const EDGE_GAP = 0.11, EDGE_PAD = 0.13, NARROW = 0.2;              // C5: 선 바위 테두리 여백(이 안이면 붙이거나 옮김)·옮긴 뒤 여백, 상자 폭/높이 하한(px)
const PAIR_P = 0.3;                                                   // 쌍석: 바위가 주인 원형의 0.3 + 낮은 돌(C1) 곁 둘째 돌 → 바위 그림의 약 0.2 (8/43)
const rockRng = (seed, i) => mulberry32(hashKey(seed, 'plan:rock:' + i));
const clampN = (x, a, b) => Math.min(b, Math.max(a, x));
// 원형별로 고를 자리 종류의 무게 (발치는 따로 거의 늘 고름). round_K5 1.1 표, round_K1 4.2
const SITE_W = {
  A1: { top: 3, shoulder: 1, under: 1, ledge: 1, notch: 0.5, face: 0.3 },
  A2: { ledge: 3, top: 2, notch: 1.5, shoulder: 1.5, face: 1 },
  B:  { top: 2, shoulder: 2, ledge: 2, notch: 1.5, face: 0.6, back: 0.5 },
  C1: { top: 1, back: 1.5, shoulder: 0.5 },
  C2: { top: 2, ledge: 1 },
  D:  { back: 2.5, top: 1, shoulder: 1.2, ledge: 0.6, face: 0.9, notch: 0.9, under: 0.6 },
  E:  { under: 3, face: 1.5, notch: 1, top: 0.4 },
  F:  { ledge: 2, face: 2, notch: 2, shoulder: 1, top: 1 },
};

// 바위를 짓고, 앉은 바위(form.foot 'seated')가 상자 밑보다 떠 있으면 같은 줄기로 상자를 내려 다시 지음 (떠 있는 돌 방지, DECISION 1.3)
function buildRock(spec, seed, i, r, W, H) {
  const mk = sp => Rock.build(Object.assign({}, sp, { rng: rockRng(seed, i) }), r, W, H);
  let rk = mk(spec);
  const f = spec.form || {};
  if (f.foot === 'seated' && spec.box && rk.bb) {
    const want = Math.max(0, spec.box.y0), gap = rk.bb.y0 - want;
    if (gap > 0.012 * H) {
      const box = Object.assign({}, spec.box, { y0: spec.box.y0 - gap, y1: spec.box.y1 - gap });
      if (spec.ref && spec.ref.occl) spec.ref.occl = spec.ref.occl.filter(p => p !== rk.pts);   // 버린 바위가 남긴 가림을 지움
      rk = mk(Object.assign({}, spec, { box }));
    }
  }
  return rk;
}
// 받침 자리: rk.anchors.sites (I1, CONTRACT 6.2). form 이 없는 예전 바위는 기존 anchors 로 대신 만듦 (synth: true)
function sitesOf(rk, W, H) {
  const A = rk.anchors || {};
  const ok = q => q && Number.isFinite(q.x) && Number.isFinite(q.y) && q.x > W * 0.02 && q.x < W * 0.98 && q.y < H * 0.97;
  if (Array.isArray(A.sites) && A.sites.length) return A.sites.filter(ok);
  const dir = A.dir || rk.dir || 1, vb = rk.vb || rk.bb, out = [];
  const UP = Math.PI / 2 - dir * 0.45, SIDE = dir > 0 ? 0.1 : Math.PI - 0.1, DOWN = dir > 0 ? -0.7 : -Math.PI + 0.7;
  const add = (x, y, kind, open, w) => { const q = { x, y, kind, dir, open, w, air: false, synth: true }; if (ok(q)) out.push(q); };
  if (A.top) add(A.top.x, A.top.y, 'top', UP, vb.w * 0.3);
  for (const l of A.ledges || []) add(l.x, l.y, 'ledge', UP, vb.w * 0.2);
  for (const q of rk.shelves || []) add(q.x, q.y, 'shoulder', UP, vb.w * 0.15);
  for (const u of A.under || []) add(u.x, u.y, 'under', DOWN, vb.w * 0.2);
  if (rk.kind !== 'top') {
    const y = vb.y0 + vb.h * 0.55, x = Rock.sideAt(rk, y, dir);
    if (x != null) add(x, y, 'face', SIDE, vb.h * 0.2);
  }
  if ((rk.kind === 'standing' || rk.kind === 'low') && A.top) {        // 뒤: 정수리 조금 안쪽, 윤곽 밑 (밑동이 가려짐)
    const x = A.top.x - dir * vb.w * 0.22, t = Rock.topAt(rk, x);
    if (t != null) add(x, t - vb.h * 0.1, 'back', Math.PI / 2, vb.w * 0.3);
  }
  if (A.foot) add(A.foot.x, A.foot.y, 'foot', UP, W * 0.15);
  return out;
}
// 바위 밑 끝 아래 허공(땅·둔덕)의 발치 섬: 밑 끝에서 0.1~0.2H 아래 (DECISION 1.4)
function airFootOf(rk, W, H, R) {
  const b = rk.bb, vb = rk.vb || b;
  if (b.y0 < 0.06 * H) return null;
  const xs = Rock.sideAt(rk, b.y0 + Math.max(2, vb.h * 0.1), rk.dir);
  const x = clampN((xs ?? rk.cx) + rk.dir * W * R(-0.02, 0.07), W * 0.06, W * 0.94);
  return { x, y: Math.max(0.03 * H, b.y0 - H * R(0.1, 0.2)), kind: 'foot', dir: rk.dir, open: Math.PI / 2 - rk.dir * 0.4, w: W * 0.2, air: true, synth: true };
}
// 자리 → 습성 (DECISION 1.4: 윗면은 솟음, 옆면·홈·처마 아래는 옆으로 나와 늘어짐, 현애 아래는 매달림)
function habitOf(q, arch, r) {
  if (q.kind === 'under') return 'hang';
  if (q.kind === 'face' || q.kind === 'notch') return r() < (arch === 'E' || arch === 'F' ? 0.8 : 0.6) ? 'droop' : 'side';
  return 'up';
}
// 자리 → 반쪽(바위 쪽 ±1, 0 온전)·앞뒤. 옆면·테두리·홈 포기의 약 2/3가 반쪽, 온전한 부채는 땅·넓은 머리 한가운데
function markOf(q, arch, r, W) {
  let half = 0, z = 'on';
  if (!q.air) {
    if (q.kind === 'back') half = 0;
    else if (q.kind === 'top') half = q.w > 0.22 * W && r() < 0.5 ? 0 : -q.dir;
    else if (q.kind === 'foot') half = r() < 0.55 ? -q.dir : 0;
    else half = r() < 0.67 ? -q.dir : 0;
  }
  if (q.kind === 'back') z = 'behind';
  else if (q.kind === 'foot' && !q.air) z = (arch === 'D' || arch === 'C1') ? (r() < 0.8 ? 'front' : 'on') : (r() < 0.4 ? 'front' : 'on');
  return { half, z };
}
// ── 밑동을 윤곽에 앉힘 (C 2026-11-28, 사용자 17·20: 바위 위 포기가 공중에 뜸) ──
// 바위 위 자리(top/shoulder/ledge/notch/face)의 포기는 밑동 바로 아래(by-3)는 바위 안, 바로 위(by+3)는 바위 밖이어야 함.
// 자리 둘레(가로 ±0.08W)에서 위를 향한 윤곽(아래 안·위 밖, 다른 바위도 위를 덮지 않음)을 찾아 가장 가까운 점으로 옮김.
// 난수를 쓰지 않음. 못 찾으면 null (부르는 쪽이 다른 자리로 바꿈)
const ON_ROCK = { top: 1, shoulder: 1, ledge: 1, notch: 1, face: 1 };
function seatOn(q, rk, rocks, W, H) {
  if (!rk || !rk.pts || rk.pts.length < 3) return null;
  const p = rk.pts, n = p.length, dir = q.dir || 1, lim = 0.06 * H;
  const others = Rock.flatten(rocks).filter(o => o !== rk && o.pts && o.pts.length > 2);
  const inR = (x, y) => Rock.contains(rk, x, y), inO = (x, y) => others.some(o => Rock.contains(o, x, y));
  let best = null;
  for (let dx = -0.08 * W; dx <= 0.08 * W; dx += 2) {
    const x = q.x + dx, cx = Math.abs(dx) * (dx * dir > 0 ? 1.6 : 1);   // 열린 쪽(허공)으로 옮기는 것은 비싸게
    if (cx > lim || x < W * 0.03 || x > W * 0.97) continue;
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n];
      if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue;
      const yc = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      const cost = cx + Math.abs(yc - q.y);
      if (cost > lim || (best && cost >= best.cost) || yc < H * 0.02 || yc > H * 0.97) continue;
      if (!inR(x, yc - 4) || !inR(x, yc - 8) || inR(x, yc + 2) || inO(x, yc + 2)) continue;
      best = { x, y: yc - 1, cost };
    }
  }
  return best;
}
// 열린 쪽이 다른 덩이·바위로 막힌 자리 (C2, 시드 55 D: 기둥 사이 홈에서 열린 쪽이 옆 기둥이라 꽃이 모두 바위 안).
//  앉힌 점에서 열린 쪽으로 0.06~0.2W, 수평~50° 위 12점 가운데 절반 넘게 바위 안이면 막힘. 난수를 쓰지 않음
function openBlocked(p, dir, rocks, W, H) {
  let n = 0, k = 0;
  for (const d of [0.06, 0.1, 0.15, 0.2]) for (const e of [0, 25, 50]) {
    const a = e * DEG, x = p.x + dir * Math.cos(a) * d * W, y = p.y + Math.sin(a) * d * W;
    if (x < 0 || x > W || y < 0 || y > H) continue;
    n++; if (rocks.some(rk => Rock.contains(rk, x, y))) k++;
  }
  return n >= 4 && k > n / 2;
}
// 포기 앞(열린 쪽·습성 방향)의 빈 정도: 화면 밖과 바위 안은 비지 않은 것으로 셈 (주 포기 = 앞이 가장 넓은 자리)
function frontVoid(o, rocks, W, H) {
  let k = 0;
  const up = o.habit === 'up' || o.habit === 'side';
  for (let i = 1; i <= 6; i++) for (let j = 0; j < 6; j++) {
    const x = o.x + o.dir * W * 0.55 * i / 6, y = up ? o.y + H * (-0.04 + 0.42 * j / 5) : o.y + H * (0.06 - 0.42 * j / 5);
    if (x < 0 || x > W || y < 0 || y > H) continue;
    if (!rocks.some(rk => Rock.contains(rk, x, y))) k++;
  }
  return k / 36;
}
// 밑 규칙(DECISION 1.3): 테두리에도 땅에도 닿지 않으면서 밑 처리(tail·곁돌·앞 포기)도 없으면 나쁨. 나쁜 바위 수
function footBadOf(rocks, clumps, W, H) {
  let bad = 0;
  for (const rk of rocks) {
    if (rk.tone === 'pale' || !rk.bb) continue;
    const b = rk.bb, e = 0.012;
    const touch = b.x0 <= W * e || b.x1 >= W * (1 - e) || b.y1 >= H * (1 - e);
    const ground = b.y0 <= H * (rk.kind === 'standing' || rk.kind === 'low' ? 0.07 : 0.025);
    const f = rk.form || (rk.spec && rk.spec.form) || {};
    const tail = f.tail && f.tail !== 'none';
    const comp = (rk.parts || []).some(p => p.role === 'companion');
    const cover = clumps.some(c => (c.z === 'front' || c.at === 'foot') && Math.abs(c.by - b.y0) < 0.08 * H && c.bx > b.x0 - 0.1 * W && c.bx < b.x1 + 0.1 * W);
    rk.footOk = touch || ground || tail || comp || cover;
    if (!rk.footOk) bad++;
  }
  return bad;
}

// ── C3 (사용자 138·166: 포기 자리에 풀이 또 있음) ──
// 풀(grassTufts 획, s.grass 표지)은 포기가 없는 빈 턱·비탈에만. 포기 밑동 둘레 가로 0.12W·세로 0.06H 안의 풀 획을 뺌. 난수를 쓰지 않음
const GRASS_R = 0.12;
//  풀포기 무리의 가운데(gx)가 0.12W 안이면 무리째, 아니면 밑동 0.1W 안의 획만 뺌
function tagGrass(a, cx, cy) { for (const st of a) { st.grass = true; st.gx = cx; st.gy = cy; } return a; }
function nearClump(clumps, x, y, W, H, k) { return clumps.some(c => !c.tuft && Math.abs(c.bx - x) < (k || GRASS_R) * W && Math.abs(c.by - y) < 0.06 * H); }
function clearGrass(extra, clumps, W, H) {
  for (let i = extra.length - 1; i >= 0; i--) {
    const st = extra[i];
    if (st && st.grass && ((st.gx != null && nearClump(clumps, st.gx, st.gy, W, H)) || nearClump(clumps, st.bx, st.by, W, H, 0.1))) extra.splice(i, 1);
  }
}
// 흙 비탈 위 포기 자리: rock.js soilStrokes 의 풀포기가 피할 x 구간 (R 요청). 난수를 쓰지 않음
function markNoGrass(rocks, clumps, W, H) {
  for (const rk of rocks) {
    if (!rk || !rk.soil || !rk.topPath || rk.topPath.length < 2) continue;
    const tp = rk.topPath, xa = Math.min(tp[0][0], tp[tp.length - 1][0]), xb = Math.max(tp[0][0], tp[tp.length - 1][0]);
    rk.noGrass = clumps.filter(c => !c.tuft && c.bx > xa - GRASS_R * W && c.bx < xb + GRASS_R * W && c.by < H * 0.5).map(c => [c.bx - GRASS_R * W, c.bx + GRASS_R * W]);
  }
}
// C3 (사용자 3F: 비탈 끝 포기가 비탈을 따라 기어오름): 자리의 윗변 기울기. 위를 향한 윤곽이 18° 넘게 기울면
//  { up: 오르막 x 방향 ±1, ang: 기울기(도) }. 포기는 내리막 쪽(빈 쪽)으로 열리고, 잎은 비탈 면의 바깥 법선 둘레로 (grammar rockFan). 난수를 쓰지 않음
function slopeOf(rk, x, y, W, H) {
  if (!rk || !rk.pts || (rk.vb || rk.bb).h < 0.25 * H) return null;      // 작은 돌(쌍석·곁돌)의 둥근 머리는 비탈이 아님
  const dx = 0.04 * W, a = Rock.topAt(rk, x - dx), b = Rock.topAt(rk, x + dx);
  if (a == null || b == null || Math.abs(a - y) > 0.08 * H || Math.abs(b - y) > 0.08 * H) return null;
  const ang = Math.atan2(Math.abs(b - a), 2 * dx) / DEG;
  return ang >= 18 ? { up: b > a ? 1 : -1, ang: +ang.toFixed(1) } : null;
}

// 원형이 정한 바위를 짓고 받침 자리에 포기를 놓음: 세로 A1·A2·B·D·E·F, 화첩·가로 D. 반환은 cardTall 과 같은 plan 모양
function stonePlan(W, H, lay, r, rs, card, reg, arch) {
  const seed = (lay.seed ?? P.seed) | 0, flat = lay.format !== 'tall';
  const R = (a, b) => a + (b - a) * r(), RS = (a, b) => a + (b - a) * rs();
  const side = rs() < 0.5 ? 'left' : 'right', s = side === 'left' ? 1 : -1;   // s: 바위가 붙은 쪽에서 화면 안쪽(열린 쪽)으로
  const Y = t => H * (1 - t), X = f => side === 'left' ? W * f : W * (1 - f);
  const tOf = y => 1 - y / H, fOf = x => side === 'left' ? x / W : 1 - x / W;
  const zbox = (f0, f1, t0, t1) => ({ x0: Math.min(X(f0), X(f1)), x1: Math.max(X(f0), X(f1)), y0: H * Math.min(t0, t1), y1: H * Math.max(t0, t1) });
  const ubox = (f0, f1, t0, t1) => ({ x0: Math.min(X(f0), X(f1)), x1: Math.max(X(f0), X(f1)), y0: Math.min(Y(t0), Y(t1)), y1: Math.max(Y(t0), Y(t1)) });
  const rocks = [], extra = [], voids = [];
  let ri = 0;
  const build = spec => buildRock(spec, seed, ri++, r, W, H);
  // 단(R7 다단 묶음): 위 0.35±0.08, (가운데 0.6), 아래 0.87±0.05. 3단은 계단·사선 벽·긴 띠에서만 (DECISION 1.5)
  const tiers = !flat && (card.tiers || arch === 'A2' || arch === 'F') ? (rs() < 0.3 ? 3 : 2) : 0;
  let tierT = tiers === 3 ? [RS(0.27, 0.43), RS(0.55, 0.66), RS(0.82, 0.92)] : tiers === 2 ? [RS(0.27, 0.43), RS(0.82, 0.92)] : null;
  const lowOnRock = tiers ? (rs() < 1 / 3 || arch === 'F') : false;    // 아래 포기의 2/3는 땅·둔덕. 사선 능선은 능선 위 여러 곳 (C, NMK 묵란도십곡병 06·07)
  // 사선 능선(F) 낮춤 (C 2026-11-28): 능선 위끝을 화면 아래 1/2~2/3 안(t 0.36~0.5)에 두고 위 여백·화제 자리를 넓힘.
  //  단은 능선 위끝 바로 밑, (가운데), 아래. 기울기 30~44° 로 화면 폭을 거의 다 가로지름. 새 줄기 'plan:ridge'
  const rf = arch === 'F' && tierT ? mulberry32(hashKey(seed, 'plan:ridge')) : null, RF = (a, b) => a + (b - a) * rf();
  let ridgeTop = rf ? RF(0.3, 0.44) : null, ridgeLeanMax = 90;   // C2: 십곡병 05·07 의 능선 위끝 0.3~0.35 (전 0.36~0.5)
  // C3 (사용자 120: 능선이 너무 높음): 완만한 능선(기울기 값이 큰 띠)은 화면 폭을 다 가도 0.34~0.41H 만 내려가 능선 끝이 0.7H 위에서 끝남.
  //  같은 줄기의 기울기 뽑기를 미리 보고(rf 와 같은 순서), 능선 끝(먼 테두리)이 0.78 아래로 오게 위끝을 내림. 0.48 을 넘지 않음.
  //  측정(588×1400, F 36개): 떨어짐 ≈ 0.58 − 0.0176·(기울기 − 30.4). 가파른 능선(69·100·138·166 등)은 그대로
  if (rf) {
    const pk = mulberry32(hashKey(seed, 'plan:ridge'));
    for (let i = 0, n = 2 + (tiers === 3 ? 2 : 1); i < n; i++) pk();
    const leanP = 30 + 14 * pk(), drop = 0.58 - 0.0176 * (leanP - 30.4);
    ridgeTop = Math.min(0.48, Math.max(ridgeTop, 0.78 - drop));
    // C5 (사용자 120: 능선 아래 끝이 0.76H 라 아래 1/4 이 빔. 23·69·100 처럼 밑까지): 위끝은 그대로 두고 기울기만 세워 능선 끝이 0.9H 아래(또는 밑 테두리)로.
    //  능선 띠는 높이 1 내려갈 때 tan(기울기) 만큼 옆으로 감 (rock.js band diag). 먼 테두리까지 가로 ≈ 0.8W → 떨어짐 ≈ 0.8·(W/H)/tan.
    //  가파른 능선(69·100, 끝 0.91~0.93)은 그대로. 뽑기 수는 같음
    const need = 0.9 - ridgeTop, span = 0.8 * W / H;
    ridgeLeanMax = need > 0 ? Math.max(24, Math.atan(span / need) / DEG) : 90;
  }
  if (rf) { const t0 = ridgeTop + RF(0.03, 0.07); tierT = tiers === 3 ? [t0, t0 + (0.9 - t0) * RF(0.4, 0.55), RF(0.84, 0.92)] : [t0, RF(0.74, 0.88)]; }
  // 무성함 (C, 사용자: 바위 더미에서 자란 석란은 더 무성): 긴 띠·기둥·큰 바위·사선 능선(쌓인 덩이)은 포기 3~5, 주 포기 잎 1.3~1.6배, 빈 턱마다 풀포기·짧은 잎 무더기. 새 줄기 'plan:lush'
  const rl = mulberry32(hashKey(seed, 'plan:lush')), RL = (a, b) => a + (b - a) * rl();
  // 짙은 먹 변형 (C → R 이 rock.js 에서 spec.form.ink 를 읽음): 세로 큰 바위(A1·A2·B·D·E)의 약 30% 'heavy', 10% 'light'. 영역마다 조금 다름. 새 줄기 'plan:ink'
  const INK_P = { R1: [0.26, 0.14], R2: [0.3, 0.12], R3: [0.36, 0.08], R4: [0.42, 0.05], R6: [0.3, 0.12], R8: [0.32, 0.1], R9: [0.75, 0], R10: [0.1, 0.4] }[reg.key] || [0.3, 0.1];
  const inkU = mulberry32(hashKey(seed, 'plan:ink'))();
  const inkV0 = flat || !['A1', 'A2', 'B', 'D', 'E'].includes(arch) ? null : inkU < INK_P[0] ? 'heavy' : inkU > 1 - INK_P[1] ? 'light' : 'normal';
  let inkV = inkV0;
  // F1 (사용자 2026-11-29 11: 짙게 칠하고 윤곽이 굵은 바위 기둥이 "정말 멋있음", 더 자주): 기둥류(B·D 의 columns·headstem)는 heavy 몫을 1.65배(0.85 까지).
  //  영역 성격은 그대로(R10 0.17, R1 0.43, R4 0.69, R9 0.85). 같은 inkU 를 다시 나눠 뽑기 수는 그대로
  const PILLAR = { columns: 1, headstem: 1 }, pH = Math.min(0.85, INK_P[0] * 1.65);
  const inkOf = sh => !inkV0 || !PILLAR[sh] || !(arch === 'B' || arch === 'D') ? inkV0 : inkU < pH ? 'heavy' : inkU > 1 - INK_P[1] ? 'light' : 'normal';
  const buildMain = spec => { const v = spec.form ? inkOf(spec.form.shape) : inkV; if (v && v !== 'normal' && spec.form) spec.form.ink = v; inkV = v; return build(spec); };
  // C5 (테두리 여백): 선 바위의 실제 윤곽이 옆 테두리에서 EDGE_GAP 안(닿음 포함)이면 안쪽으로 옮길 거리(px). 반대쪽 여백도 0.13W 를 남기고, 둘 다 안 되면 가운데로
  const edgeShift = rk => {
    const v = rk.vb || rk.bb, gl = v.x0 / W, gr = 1 - v.x1 / W;
    if (gl >= EDGE_GAP && gr >= EDGE_GAP) return 0;
    let d = gl < gr ? EDGE_PAD - gl : -(EDGE_PAD - gr);
    if (d > 0 && gr - d < EDGE_PAD) d = Math.max(0, (gr - gl) / 2);
    if (d < 0 && gl + d < EDGE_PAD) d = Math.min(0, (gr - gl) / 2);
    return d * W;
  };
  const shiftBox = (b, dx) => dx ? Object.assign({}, b, { x0: b.x0 + dx, x1: b.x1 + dx }) : b;
  //  같은 바위 줄기 번호 idx 로 다시 지으며 3번까지 맞춤. 윤곽이 0.74W 보다 넓으면 상자를 가운데 기준으로 좁힘. { rk, spec } 를 돌려줌
  const placeIn = (rk, spec, idx) => {
    for (let k = 0; k < 3; k++) {
      const v = rk.vb || rk.bb, vw = (v.x1 - v.x0) / W, b = spec.box;
      let nb = null;
      if (vw > 1 - 2 * EDGE_PAD) { const f = (1 - 2 * EDGE_PAD) / vw * 0.97, c = (b.x0 + b.x1) / 2, hw = (b.x1 - b.x0) / 2 * f; nb = Object.assign({}, b, { x0: c - hw, x1: c + hw }); }
      else { const dx = edgeShift(rk); if (dx) nb = shiftBox(b, dx); }
      if (!nb) break;
      if (spec.ref && spec.ref.occl) spec.ref.occl = spec.ref.occl.filter(p => p !== rk.pts);
      spec = Object.assign({}, spec, { box: nb });
      rk = buildRock(spec, seed, idx, r, W, H);
    }
    return { rk, spec };
  };
  const pairOn = rs() < PAIR_P, echo = rs() < 0.35;
  const textOn = rs() < Math.min(1, (reg.text ? reg.text.prob : 0.75) * (card.textP ?? 1));
  const heroOn = rs() < card.hero * (reg.grammar ? reg.grammar.hero / 0.85 : 1);
  let nWant = tiers ? tiers : arch === 'B' ? (rs() < 0.1 ? 4 : rs() < 0.5 ? 3 : 2) : (rs() < 0.6 ? 2 : 3);
  const midLedges = tierT ? tierT.slice(1, -1).map(Y).concat(lowOnRock ? [Y(tierT[tierT.length - 1])] : []) : [];

  // 1. 주 바위
  let main, form, zt = null, role = card.text === 'none' ? 'none' : 'column', dboth = false;
  if (arch === 'A1') {                                                 // 짧은 다리: 0.2~0.4H, 중심 0.4~0.65, 공중에서 끝남
    const d = R(0.38, 0.62), tc = RS(0.4, 0.6), hh = R(0.26, 0.44);   // 과감하게(B): 화면 안으로 0.4~0.6W, 높이 0.26~0.44H
    // C3 (사용자 20: 바위 기둥이 하늘에 뜸): 공중에서 끝나는 다리에 '묻힌 밑'(buried)은 맞지 않음 → 뾰족·사라짐·점 꼬리.
    //  위가 더 내밀고(ratio 1.1~1.35) 밑은 테두리 쪽으로 물러남 (K5_comp_02 김응원·03: 머리가 내민 선반, 밑동이 테두리로 좁아져 들어감).
    //  조각 사슬(gap)은 떨어지는 블록으로 읽혀 쓰지 않음(41·185). 머리는 rock.js 가 고름(plate 를 주면 단 1개·윤곽 획 6개로 납작해졌음, 20). 새 줄기 'plan:bridge'
    const rb = mulberry32(hashKey(seed, 'plan:bridge'));
    //  뾰족 꼬리(point)는 위가 넓은 다리에서 밑이 아래로 뾰족한 칼날(종유석)이 되어 뺌(20·41). 사라짐 0.6 / 점 꼬리 0.4
    form = { shape: 'bridge', foot: 'edgeFloat', tail: pickW(rs, { fade: 0.6, dotTrail: 0.4 }), ratio: +(1.1 + 0.25 * rb()).toFixed(3), gap: 0 };
    main = buildMain({ kind: 'edge', edge: side, box: ubox(0, d, tc - hh / 2, tc + hh / 2), open: s, ledges: [], tone: 'normal', companions: 0, form });
    zt = [RS(0.56, 0.68), 0.975, 0.025, Math.max(0.3, tc - hh / 2 - 0.02)];
  } else if (arch === 'A2') {                                          // 긴 띠: 아래 잘림, 턱 2~3단
    const d = R(0.3, 0.5), tr = tierT[0] - R(0.01, 0.05);
    form = { shape: 'band', foot: 'cut', tiers, grain: rs() < 0.6 ? 'h' : 'v' };
    main = buildMain({ kind: 'edge', edge: side, box: ubox(0, d, tr, 1.06), open: s, ledges: midLedges, tone: 'normal', companions: 0, form });
    zt = [RS(0.58, 0.7), 0.975, 0.025, RS(0.45, 0.58)];
  } else if (arch === 'B') {                                           // 기둥·입석: 폭 0.25~0.5, 높이 0.5~0.9, 0.8H 넘으면 아래 잘림
    let sh = pickW(rs, { columns: 0.55, headstem: 0.45 }), w = R(0.3, 0.5), fc = R(0.2, 0.34), ht = R(0.55, 0.92);
    const cut = ht > 0.8 || rs() < 0.15, tb = cut ? 1.04 : R(0.93, 0.98), tr = tierT ? tierT[0] - R(0.0, 0.04) : (cut ? 1.0 : tb) - ht;
    // C2 (사용자 2026-11-28: 25·32 같은 기둥도 13 처럼 테두리에서 시작해도 됨. 符铸·정학교 PMA·李方膺): B 의 약 40% 는 옆 테두리에 붙은 기둥.
    //  화면 옆에서 들어와 아래가 잘리고, 결은 세로(columns). 안쪽 폭 0.4~0.6W, 높이 0.6~0.95H. 새 줄기 'plan:bedge'
    const re = mulberry32(hashKey(seed, 'plan:bedge')), RE = (a, b) => a + (b - a) * re();
    const edgeB = re() < 0.4;
    if (edgeB) {
      const d = RE(0.4, 0.6), he = RE(0.6, 0.95), tre = tierT ? tierT[0] - RE(0.0, 0.04) : 1.0 - he;
      form = { shape: 'columns', foot: 'cut', grain: 'v', n: re() < 0.55 ? 2 : 3 };   // 판 2~3장 (넓은 판이라야 기둥 덩이로 읽힘. 4~5장이면 말뚝 울타리)
      if (tiers) form.tiers = tiers;
      main = buildMain({ kind: 'edge', edge: side, box: ubox(0, d, tre, 1.06), open: s, ledges: midLedges, tone: 'normal', companions: 0, form });
      main.edgeB = true;
      zt = [Math.max(d + 0.08, RS(0.6, 0.7)), 0.975, 0.025, RS(0.42, 0.55)];
    } else {
      // C2 (R 요청 B2): 0.8H 넘는 머리 무거운 형은 줄기가 실처럼 가늘어지니 기둥 다발로, 잘린 0.85H+ 기둥은 폭 0.35W 이상
      if (sh === 'headstem' && ht > 0.8) sh = 'columns';
      if (cut && ht > 0.85) w = Math.max(w, 0.35);
      // C5 (사용자 첨부 6: 실처럼 가는 기둥은 "말이 안 된다"): 상자 폭/높이(px)가 0.2 아래로 뽑히지 않게. 세로 족자에서만
      if (!flat) w = Math.max(w, NARROW * (tb - tr) * H / W);
      if (sh === 'headstem' && w * W < 0.3 * (tb - tr) * H) sh = 'columns';   // R5 요청: 폭/높이 0.3 미만 머리 무거운 형은 줄기가 가늘어짐 → 기둥 다발
      form = { shape: sh, foot: cut ? 'cut' : 'seated' };
      if (sh === 'columns') form.grain = 'v';
      if (tiers) form.tiers = tiers;
      main = buildMain({ kind: 'standing', edge: null, box: ubox(fc - w / 2, fc + w / 2, tr, tb), open: s, ledges: midLedges, tone: 'normal', form });
      zt = [Math.max(fc + w / 2 + 0.06, RS(0.6, 0.7)), 0.975, 0.025, RS(0.42, 0.55)];
      // C5 (사용자 첨부 1·2·3·7: 테두리 가까이 선 기둥은 여백이 애매함): 상자나 실제 윤곽이 옆 테두리에서 0.11W 안이면(일부만 닿아도)
      //  plan:bedge 처럼 테두리에 붙은 기둥(kind 'edge', 판 2~3장, 아래 잘림)으로 다시 지음. 위끝·안쪽 끝은 그대로. 여백이 넉넉하면 그대로 (첨부 4·5).
      //  같은 바위 줄기 번호(0)로 다시 짓고, 판 수는 'plan:bedge' 줄기의 다음 뽑기
      const v0 = main.vb || main.bb, gS = side === 'left' ? v0.x0 / W : 1 - v0.x1 / W;
      // 사용자 2026-11-28: 테두리에서 떨어져 선 기둥도 10~20% 남김 → 테두리 가까운 B 의 25%(새 줄기 plan:bfree)는 붙이지 않고 안쪽으로 옮겨 여백 0.13W
      const bfree = mulberry32(hashKey(seed, 'plan:bfree'))() < 0.25;
      if (!flat && bfree && (gS < EDGE_GAP || fc - w / 2 < EDGE_GAP)) {
        main = placeIn(main, { kind: 'standing', edge: null, box: ubox(fc - w / 2, fc + w / 2, tr, tb), open: s, ledges: midLedges, tone: 'normal', form }, ri - 1).rk; main.freeB = true;
      } else if (!flat && (gS < EDGE_GAP || fc - w / 2 < EDGE_GAP)) {
        const d = Math.max(fc + w / 2, fOf(side === 'left' ? v0.x1 : v0.x0));
        form = { shape: 'columns', foot: 'cut', grain: 'v', n: re() < 0.55 ? 2 : 3 };
        if (tiers) form.tiers = tiers;
        ri--;
        main = buildMain({ kind: 'edge', edge: side, box: ubox(0, d, tr, 1.06), open: s, ledges: midLedges, tone: 'normal', companions: 0, form });
        main.edgeB = true; main.nearEdge = true;
        zt[0] = Math.max(d + 0.08, zt[0]);
      }
    }
  } else if (arch === 'D') {                                           // 가운데 큰 바위: 세로 x 0.3~0.8, 화첩·가로 폭 0.25~0.45W
    let sh = pickW(rs, { lowmass: 0.5, headstem: 0.3, columns: 0.2 }), island = rs() < (flat ? 0.07 : 0.02);
    let w = flat ? R(0.25, 0.45) : R(0.4, 0.62), fc = flat ? R(0.36, 0.56) : R(0.38, 0.55);
    let ht = flat ? R(0.4, 0.62) : R(0.5, 0.72), tb = island ? R(0.76, 0.84) : R(0.9, 0.97);
    // C5 (사용자 선택 5, NMK_187183 전 민영익·NMK_36556759 _01): 가운데 큰 기둥의 좌우 어깨·옆면에서 각각 바깥쪽으로 뻗는 포기 2~4개.
    //  세로 D 의 30% (섬 제외). 새 줄기 'plan:dboth' 에서만 뽑고, 위의 뽑기 수는 그대로. 기둥은 x 0.3~0.7, 머리 위 빈 곳이 화제 자리
    const rdb = mulberry32(hashKey(seed, 'plan:dboth')), RDB = (a, b) => a + (b - a) * rdb();
    const uDb = rdb();                                                 // 가운데 0.3 구간: 사용자가 본 시트의 D(17·22·24)는 그대로 두려고
    dboth = !flat && !island && uDb >= 0.35 && uDb < 0.65;
    // A안 (사용자 2026-11-30): 난 배치에서 '앞뒤 포기'·'좌우 포기'를 고르면 region.js 가 lay.dbothForce 로 덮음 (뽑기 수는 그대로)
    if (lay.dbothForce != null && !flat) { dboth = !!lay.dbothForce; if (dboth) island = false; }
    if (dboth) {
      fc = RDB(0.47, 0.53); w = RDB(0.34, 0.44); ht = RDB(0.5, 0.64); tb = RDB(0.91, 0.96);
      if (sh === 'lowmass') sh = rdb() < 0.6 ? 'headstem' : 'columns';
    }
    if (sh === 'headstem' && w * W < 0.3 * ht * H) sh = 'columns';   // R5 요청 (가는 줄기 방지)
    form = { shape: sh, foot: island ? 'island' : 'seated' };
    if (island) form.tail = pickW(rs, { fade: 1, dotTrail: 1 });
    main = buildMain({ kind: 'standing', edge: null, box: ubox(fc - w / 2, fc + w / 2, tb - ht, tb), open: s, ledges: [], tone: 'normal', form });
    // C5 (테두리 여백): 가운데 큰 바위가 옆 테두리 0.11W 안이면(일부만 닿아도) 안쪽으로 옮겨 여백 0.13W 를 둠 (같은 줄기로 다시 지음)
    let dx = 0;
    if (!flat) { const b0 = ubox(fc - w / 2, fc + w / 2, tb - ht, tb), pm = placeIn(main, { kind: 'standing', edge: null, box: b0, open: s, ledges: [], tone: 'normal', form }, ri - 1); main = pm.rk; dx = (pm.spec.box.x0 + pm.spec.box.x1 - b0.x0 - b0.x1) / 2; }
    if (rs() < 0.3 && !dboth) {                                        // 뒤의 옅은 판 (K3 2겹): 바위 쪽으로 비껴 조금 더 높게 (C5: 양쪽 포기 변형은 판 없음)
      const pw = w * R(0.55, 0.8), pc = fc - w * R(0.25, 0.45);
      const pspec = { kind: 'standing', edge: null, box: shiftBox(ubox(pc - pw / 2, pc + pw / 2, tb - ht - R(0.04, 0.1), tb - R(0, 0.03)), dx), open: s, tone: 'pale', ref: main, pair: 'unify', companions: 0, form: { shape: 'columns', foot: 'seated', grain: 'v' } };
      // C5: 판 폭/높이(px) 0.2 이상, 테두리 여백도 같은 규칙 (판은 큰 바위 쪽으로 옮김)
      if (!flat) { const bw = pspec.box.x1 - pspec.box.x0, bh = pspec.box.y1 - pspec.box.y0, k = NARROW * bh - bw; if (k > 0) { pspec.box.x0 -= k / 2; pspec.box.x1 += k / 2; } }
      const pi = ri;
      let plate = build(pspec);
      if (!flat) plate = placeIn(plate, pspec, pi).rk;
      rocks.push(plate);
    }
    zt = flat ? null : [RS(0.6, 0.7), 0.975, 0.025, Math.max(0.16, tb - ht - 0.16)];   // 바위 머리(뒤 옅은 판 포함) 위
    if (dboth) { const tTop = tOf((main.vb || main.bb).y1); zt = [0.25, 0.75, 0.025, Math.max(0.14, tTop - 0.12)]; }   // C5: 기둥 머리 위 가운데
    role = 'top';
  } else if (arch === 'E') {                                           // 매달림: 위(85%)나 옆에서, 기울기 0~50°, 갈래 1~3
    const top = rs() < 0.85, lean = +RS(0, 50).toFixed(2);              // 도(°), I1 formParams 와 같은 단위
    if (top) {
      const fw = R(0.5, 0.72), tt = R(0.36, 0.56);
      form = { shape: 'hang', foot: 'hang', tail: 'point', entry: 'top', lean };
      main = buildMain({ kind: 'top', edge: side, box: ubox(0, fw, -0.02, tt), open: s, tone: 'normal', form });
      zt = [RS(0.55, 0.66), 0.975, tt + 0.1, RS(0.72, 0.82)];          // 바위 밑의 빈 아래 절반 (W30)
    } else {
      const d = R(0.3, 0.5), t0 = R(0.18, 0.32), t1 = t0 + R(0.15, 0.25);
      form = { shape: 'hang', foot: 'hang', tail: 'point', entry: 'side', lean };
      main = buildMain({ kind: 'ledge', edge: side, box: ubox(0, d, t0, t1), open: s, tone: 'normal', form });
      zt = [RS(0.6, 0.7), 0.975, 0.025, Math.max(0.3, t0 - 0.02)];
    }
  } else {                                                             // F 사선 능선: 위 한쪽에서 대각으로 내려가는 벽, 턱 2~3단
    form = { shape: 'band', lean: +(RS(25, 45) * (rs() < 0.5 ? 1 : -1)).toFixed(2), grain: 'h', foot: 'cut', tiers };   // 도(°)
    let tr = tierT[0] - R(0.06, 0.12);
    if (rf) { tr = ridgeTop; form.lean = +(Math.min(RF(30, 44), ridgeLeanMax) * Math.sign(form.lean || 1)).toFixed(2); }   // C: 능선을 아래로 (C5: 끝이 0.9H 아래로 오게 기울기 상한)
    main = build({ kind: 'edge', edge: side, box: ubox(0, R(0.15, 0.3), tr, 1.06), open: s, ledges: midLedges, tone: 'normal', companions: 0, form });   // 상자 폭 0.15~0.3W (I1 권장, |lean|≥12° 면 rk.form.diag)
    zt = [RS(0.4, 0.55), 0.975, 0.025, Math.max(0.14, tr - 0.04)];       // 능선 위의 빈 위 띠
    role = 'top';
  }
  rocks.push(main);
  const mvb = main.vb || main.bb;

  // 2. 쌍석: 큰 것 하나와 작은 것 하나. 둘째는 반대쪽·대각선의 낮은 자리, 방향 대비(세로 ↔ 가로). 메아리는 같은 테두리·같은 어휘·크기만 1/1.9
  let pair = null;
  if (pairOn && (arch === 'F' || dboth)) {
    // C5 (사용자 138·166: 좌하단 작은 돌과 풀은 "있으면 그냥 어색하다"): 사선 능선 아래쪽은 능선 몸통(비탈)이라 쌍석을 두지 않음.
    //  다른 결정이 그대로이게 같은 난수만 씀(자리 R, 먹 rs, 크기 R×3, 바위 줄기 번호). 쌍석 포기 수(무성함 −1)도 그대로 셈
    R(0, 1); rs(); R(0, 1); R(0, 1); R(0, 1); ri++;
  } else if (pairOn) {
    if (!flat && echo && (arch === 'A1' || arch === 'E')) {
      const k = 1 / R(1.6, 2.2), t0 = Math.min(0.88, tOf(mvb.y0) + R(0.1, 0.18)), hh = Math.max(0.06, (mvb.h / H) * k);
      pair = build({ kind: 'edge', edge: side, box: ubox(0, Math.max(0.12, (mvb.w / W) * k), t0, Math.min(0.97, t0 + hh)), open: s, tone: 'normal', ref: main, pair: 'unify', companions: 0,
        form: { shape: arch === 'E' ? 'bridge' : form.shape, foot: 'edgeFloat', tail: form.tail || 'point' } });
      pair.echo = true;
    } else {
      const vertical = mvb.h > mvb.w * 1.1, inner = fOf(main.cx) > 0.45;    // 바위가 안쪽에 있으면 둘째는 바위 쪽 테두리 가까이
      const fc = inner ? R(0.1, 0.24) : R(0.66, 0.86);
      const tone = rs() < 0.35 ? 'dark' : 'normal';
      if (flat) { const w = R(0.1, 0.18), h = R(0.08, 0.16), tb = R(0.96, 1.0);       // 화첩·가로: 낮은 곁 돌
        pair = build({ kind: 'low', edge: null, box: ubox(fc - w / 2, fc + w / 2, tb - h, tb), open: -s, tone, ref: main, pair: 'contrast', companions: 0, form: { shape: 'lowmass', foot: 'seated' } });
      } else if (vertical) { const w = R(0.22, 0.34), h = R(0.05, 0.1), tb = R(0.97, 1.01);
        pair = build({ kind: 'low', edge: null, box: ubox(fc - w / 2, fc + w / 2, tb - h, tb), open: -s, tone, ref: main, pair: 'contrast', companions: 0, form: { shape: 'lowmass', foot: 'seated' } });
      } else { const w = R(0.1, 0.18), h = R(0.16, 0.28), tb = R(0.95, 0.99);
        pair = build({ kind: 'standing', edge: null, box: ubox(fc - w / 2, fc + w / 2, tb - h, tb), open: -s, tone, ref: main, pair: 'contrast', companions: 0, form: { shape: 'columns', foot: 'seated', grain: 'v' } });
      }
    }
    rocks.push(pair);
  }

  // 3. 자리 고르기: 바위 하나에 2~3곳, 하나는 거의 늘 발치. 단이 있으면 단 높이에 가장 가까운 자리
  const ms = sitesOf(main, W, H);
  const picks = [];
  const far = q => picks.every(p => Math.abs(p.y - q.y) > 0.09 * H || Math.abs(p.x - q.x) > 0.22 * W);
  const openX = s > 0 ? mvb.x1 : mvb.x0;                           // 바위 열린 쪽 끝 (떨어진 포기는 이 아래 가까이)
  const groundFoot = () => ({ x: clampN(openX + s * W * R(-0.16, 0.04), W * 0.08, W * 0.92), y: Y(R(0.86, 0.94)), kind: 'foot', dir: s, open: Math.PI / 2 - s * 0.4, w: W * 0.25, air: true, synth: true });
  if (tierT) {
    tierT.forEach((t, k) => {
      const y = Y(t), last = k === tierT.length - 1;
      if (last && !lowOnRock) {                                        // 아래 단: 바위 발치에 닿은 땅 (떨어뜨리지 않음, B 2026-11-28)
        const xs = Rock.sideAt(main, Math.max(y, mvb.y0 + 2), s);
        if (xs == null) { picks.push(Object.assign(groundFoot(), { y })); return; }
        picks.push({ x: clampN(xs + s * W * R(-0.01, 0.03), W * 0.06, W * 0.94), y, kind: 'foot', dir: s, open: Math.PI / 2 - s * 0.4, w: W * 0.2, air: false, ground: true, synth: true });
        return;
      }
      let best = null;
      for (const q of ms) if (q.kind !== 'foot' && q.kind !== 'back' && !picks.includes(q)) { const d = Math.abs(q.y - y); if (!best || d < best.d) best = { q, d }; }
      // C5 (120: 기울기를 세우니 능선 위끝 자리가 첫 단 높이에서 0.07H 넘게 떨어져 주 포기가 능선 중턱으로 감): 사선 능선의 첫 단은 위끝(top) 자리를 0.1H 안이면 씀
      if (rf && k === 0) { const tq = ms.find(q => q.kind === 'top' && !picks.includes(q) && Math.abs(q.y - y) < 0.1 * H); if (tq) best = { q: tq, d: 0 }; }
      if (best && best.d < 0.07 * H && far(best.q)) picks.push(best.q);
      else {
        const x = Rock.sideAt(main, y, s);
        if (x != null) picks.push({ x: x - s * 2, y, kind: k === 0 ? 'top' : 'ledge', dir: s, open: Math.PI / 2 - s * 0.6, w: W * 0.12, air: false, synth: true });
        else if (k === 0 && main.anchors && main.anchors.top) picks.push({ x: main.anchors.top.x, y: main.anchors.top.y, kind: 'top', dir: s, open: Math.PI / 2 - s * 0.45, w: W * 0.15, air: false, synth: true });
      }
    });
  } else if (dboth) {
    // C5 양쪽 포기: 기둥 가운데 선 기준 왼쪽 자리는 왼쪽으로, 오른쪽 자리는 오른쪽으로 (자리 사본, dir 바깥). 머리 아래 0.12~0.6 높이의 어깨·턱·홈·옆면.
    //  자리가 없으면 그 높이의 옆변에서 만듦(밑동 앉히기가 위를 향한 윤곽을 찾음). 셋째(50%)는 발치 앞, 넷째(25%)는 정수리
    const rdb = mulberry32(hashKey(seed, 'plan:dboth:site')), RDB = (a, b) => a + (b - a) * rdb();
    const cxm = (mvb.x0 + mvb.x1) / 2, hh = mvb.y1 - mvb.y0, SIDE_K = { shoulder: 1, ledge: 1, notch: 1, face: 1, top: 1 };
    for (const d of rdb() < 0.5 ? [-1, 1] : [1, -1]) {
      const yW = mvb.y1 - hh * RDB(0.15, 0.45);
      const cand = ms.filter(q => SIDE_K[q.kind] && (q.x - cxm) * d > 0.04 * W && q.y < mvb.y1 - 0.12 * hh && q.y > mvb.y1 - 0.6 * hh)
        .sort((a, b) => Math.abs(a.y - yW) - Math.abs(b.y - yW));
      let q = cand[0] ? Object.assign({}, cand[0]) : null;
      if (!q) { const x = Rock.sideAt(main, yW, d); if (x != null) q = { x: x - d * 2, y: yW, kind: 'shoulder', air: false, synth: true, w: W * 0.12 }; }
      if (q) picks.push(Object.assign(q, { dir: d, dside: d, open: Math.PI / 2 - d * 0.5 }));
    }
    if (rdb() < 0.5) { const f = ms.find(q => q.kind === 'foot' && !q.air); if (f) picks.push(Object.assign({}, f, { dir: f.x < cxm ? -1 : 1 })); }
    if (rdb() < 0.25) { const t = ms.find(q => q.kind === 'top'); if (t && far(t)) picks.push(t); }
  } else {
    // 발치 (0.9): 바위에 붙은 발치 / 0.1~0.2H 아래 허공 / 아래 땅. 매달린 바위는 아래 땅
    if (rs() < 0.9) {
      const feet = ms.filter(q => q.kind === 'foot'), af = arch === 'E' ? null : (ms.find(q => q.kind === 'foot' && q.air) || airFootOf(main, W, H, R));
      // 떨어진 아래 포기는 공중에서 끝나는 바위(A1 짧은 다리, E 매달림, 섬)에서만: A1 절반, E 1/3. 바닥에 닿은 바위는 발치에 붙임 (레퍼런스 세로 석란 약 1/3, B 2026-11-28)
      const floating = mvb.y0 > 0.06 * H, onFeet = feet.filter(q => !q.air);
      let f = null;
      if (floating) {
        const pSep = arch === 'E' ? 0.35 : arch === 'A1' ? 0.5 : 0.3;
        if (rs() < pSep) f = arch === 'E' || !af || tOf(af.y) <= 0.8 ? groundFoot() : af;   // C: 떨어진 포기는 0.2H 아래 (비탈이 완만하게 아래 테두리로)
        else f = onFeet[0] || null;
      } else {
        f = onFeet[0] || null;
        if (!f && af) f = Object.assign({}, af, { x: clampN((Rock.sideAt(main, mvb.y0 + 2, s) ?? af.x) + s * W * R(-0.01, 0.03), W * 0.06, W * 0.94), y: Math.max(0.03 * H, mvb.y0), air: false, ground: true });
      }
      if (f && flat && f.air && f.y < 0.04 * H) f.y = 0.04 * H;
      if (f) picks.push(f);
    }
    const w0 = SITE_W[arch] || {};
    for (let g = 0; g < 8 && picks.length < nWant; g++) {
      const cand = ms.filter(q => !picks.includes(q) && far(q) && (w0[q.kind] || 0) > 0);
      if (!cand.length) break;
      let x = r() * cand.reduce((a, q) => a + w0[q.kind], 0), pick = cand[cand.length - 1];
      for (const q of cand) { x -= w0[q.kind]; if (x <= 0) { pick = q; break; } }
      picks.push(pick);
    }
    if (!picks.length) picks.push(main.anchors && main.anchors.top ? { x: main.anchors.top.x, y: main.anchors.top.y, kind: 'top', dir: s, open: Math.PI / 2, w: W * 0.2, synth: true } : groundFoot());
  }
  // 무성함 (C): 쌓인 바위(긴 띠·기둥·큰 바위·사선 능선, 덩이 3+)는 포기 3~5. 모자란 만큼 바위 위 자리에서 더 고름 (새 줄기 rl)
  const lush = !flat && !['R9', 'R10'].includes(reg.key) && (['A2', 'B', 'D', 'F'].includes(arch) || ((main.masses || []).length >= 3 && arch !== 'E'));
  const nLush = dboth ? 0 : lush ? (rl() < 0.4 ? 3 : rl() < 0.75 ? 4 : 5) - (pair || (pairOn && arch === 'F') ? 1 : 0) : 0;   // C5: 양쪽 포기 변형은 2~4개 그대로
  if (lush) {
    const w0 = SITE_W[arch] || SITE_W.B;
    for (let g = 0; g < 12 && picks.length < nLush; g++) {
      const cand = ms.filter(q => !picks.includes(q) && far(q) && (w0[q.kind] || 0) > 0 && q.kind !== 'foot');
      if (!cand.length) break;
      let x = rl() * cand.reduce((a, q) => a + w0[q.kind], 0), pick = cand[cand.length - 1];
      for (const q of cand) { x -= w0[q.kind]; if (x <= 0) { pick = q; break; } }
      picks.push(pick);
    }
  }
  // 쌍석에도 한 포기 (정수리나 발치). 자리가 모자라면 더하고, 아니면 아래 포기를 옮김
  const hostOfSite = new Map();
  if (pair) {
    const ps = sitesOf(pair, W, H);
    let q = ps.find(z => z.kind === (pair.echo ? 'top' : rs() < 0.5 ? 'top' : 'foot')) || ps.find(z => z.kind === 'top') || ps[0];
    // C3 (사용자 138·166): 쌍석 포기가 가까운 옆 테두리(0.25W 안)를 보면 잎이 테두리에 몰려 짧은 잎이 풀 무더기처럼 보임. 화면 안쪽으로 돌림 (사본, 난수 없음)
    if (q && !pair.echo) { const dq = q.dir || -s, room = dq > 0 ? W - q.x : q.x; if (room < 0.25 * W) q = Object.assign({}, q, { dir: -dq, open: Math.PI - (q.open ?? Math.PI / 2) }); }
    if (q) {
      hostOfSite.set(q, pair);
      if (picks.length < (lush ? 5 : 3)) picks.push(q);
      else { let lo = 0; picks.forEach((p, i) => { if (p.y < picks[lo].y) lo = i; }); picks[lo] = q; }
    }
  }
  // 밑동을 윤곽에 앉힘 (C): 바위 위 자리는 위를 향한 윤곽 위 가장 가까운 점으로 옮기고, 없으면 같은 바위의 다른 바위 위 자리로, 그것도 없으면 뺌
  for (let i = picks.length - 1; i >= 0; i--) {
    const q = picks[i];
    // F1 (사용자 2026-11-29 8·9: 허공에 뜬 밑동): 처마 밑(under) 자리는 윤곽 밑 0.01~0.015W 아래 허공에 있었음 → 바로 위 밑변(같은 x 에서 위로 가장 가까운 윤곽, 0.03H 안)에 붙임. 난수 없음
    if (q.kind === 'under' && !q.air) {
      const rk = hostOfSite.get(q) || main, p = rk.pts || [];
      let yc = null;
      for (let j = 0; j < p.length; j++) { const a = p[j], b = p[(j + 1) % p.length]; if ((a[0] - q.x) * (b[0] - q.x) > 0 || a[0] === b[0]) continue; const y = a[1] + (b[1] - a[1]) * (q.x - a[0]) / (b[0] - a[0]); if (y >= q.y && (yc == null || y < yc)) yc = y; }
      if (yc != null && yc - q.y < 0.03 * H && Rock.contains(rk, q.x, yc + 3)) q.y = yc - 1;
      continue;
    }
    if (q.air || q.ground || !ON_ROCK[q.kind]) continue;
    const rk = hostOfSite.get(q) || main, flatR = Rock.flatten(rocks);
    // C5 양쪽 포기(q.dside): 앉힌 점이 기둥 가운데 선의 제 쪽(0.03W 밖)에 있어야 하고, 대신할 자리도 같은 쪽에서만 (사본, 바깥 방향)
    const dS = q.dside || 0, cxM = (mvb.x0 + mvb.x1) / 2;
    const seatOpen = z => { const p = seatOn(dS ? Object.assign({}, z, { dir: dS }) : z, rk, rocks, W, H); if (p && dS && (p.x - cxM) * dS < 0.03 * W) return null; return p && !openBlocked(p, dS || z.dir || s, flatR, W, H) ? p : null; };
    let p = seatOpen(q), qq = q;
    if (!p) {
      const pool = (rk === main ? ms : sitesOf(rk, W, H)).filter(z => z !== q && !z.air && ON_ROCK[z.kind] && !picks.includes(z) && (!dS || (z.x - cxM) * dS > 0))
        .sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y));
      for (const z of pool) { if (!picks.every((o, j) => j === i || Math.abs(o.y - z.y) > 0.06 * H || Math.abs(o.x - z.x) > 0.15 * W)) continue; p = seatOpen(z); if (p) { qq = dS ? Object.assign({}, z, { dir: dS, dside: dS, open: q.open }) : z; break; } }
    }
    if (!p) { picks.splice(i, 1); continue; }
    qq.x = p.x; qq.y = p.y; qq.seated = true;
    if (qq !== q) { picks[i] = qq; if (hostOfSite.has(q)) hostOfSite.set(qq, rk); }
  }
  if (!picks.length) picks.push(groundFoot());
  // C5 양쪽 포기: 한쪽 어깨·옆면에 앉지 못했으면 그쪽 발치 땅에서 바깥으로 (기둥 판이 곧아 위를 향한 윤곽이 없는 columns 에서 생김)
  if (dboth) {
    const cxM = (mvb.x0 + mvb.x1) / 2;
    for (const d of [-1, 1]) {
      if (picks.some(q => (q.dir || s) === d && (q.x - cxM) * d > 0.03 * W && q.kind !== 'top')) continue;
      const y = Math.max(mvb.y0, 0.03 * H), xs = Rock.sideAt(main, y + 0.02 * H, d);
      if (xs != null) picks.push({ x: clampN(xs + d * W * 0.01, W * 0.06, W * 0.94), y, kind: 'foot', dir: d, dside: d, open: Math.PI / 2 - d * 0.4, w: W * 0.2, air: false, ground: true, synth: true });
    }
  }

  // 4. 자리 → 포기 표지 (습성·반쪽·앞뒤·꽃 쪽)
  const slots = picks.map(q => {
    const m = markOf(q, arch, r, W), habit = q.kind === 'back' ? 'up' : habitOf(q, arch, r);
    const o = { x: q.x, y: q.y, t: tOf(q.y), dir: q.dir || s, site: q, habit, half: m.half, z: m.z, at: q.kind };
    // C3 (사용자 3F): 비탈 윗변(18°+)의 포기는 내리막 쪽(빈 쪽)으로 열고, 오르막 쪽(바위)을 비운 반쪽. 비탈을 따라 기어오르는 잎이 없게
    //  내리막이 열린 쪽과 반대이고 그쪽 테두리까지 0.22W 가 안 되면(기둥 머리가 테두리 쪽으로 기운 경우) 그대로 둠
    const sl = !q.air && ON_ROCK[q.kind] && m.z !== 'behind' ? slopeOf(hostOfSite.get(q) || main, q.x, q.y, W, H) : null;
    const slRoom = sl ? (sl.up < 0 ? W - q.x : q.x) : 0;
    if (sl && (-sl.up === o.dir || (!dboth && slRoom >= 0.22 * W))) { o.dir = -sl.up; o.half = sl.up; o.slope = sl; }   // C5: 양쪽 포기는 바깥 방향을 뒤집지 않음
    return o;
  });
  // 주 포기: 앞의 빈 공간이 가장 넓은 자리 (뒤 포기는 주가 되지 않음)
  //  C: 떨어진 포기(허공 발치)는 손님이 기본(작게, 잎 5~10). 주 포기는 바위 위 자리를 앞세움(바위 위 +0.08, 허공 −1)
  let host = slots[0], hv = -1e9;
  for (const o of slots) { if (o.z === 'behind') continue; const v = frontVoid(o, rocks, W, H) + (o.at === 'foot' ? 0.03 : 0) + (o.site && o.site.air ? -1 : ON_ROCK[o.at] ? 0.08 : 0); if (v > hv) { hv = v; host = o; } }
  // C2 (F, NMK 묵란도십곡병 05~07): 능선 위끝의 포기가 주인. 크고 빽빽한 온전한 부채(잎이 양쪽으로 늘어짐)
  if (rf) {
    const tops = slots.filter(o => o.z !== 'behind' && !(o.site && o.site.air)).sort((a, b) => a.t - b.t);
    if (tops.length) { host = tops[0]; if (ON_ROCK[host.at]) { host.half = 0; host.habit = 'up'; } }
  }
  // C5 양쪽 포기: 주 포기는 어깨·옆면 포기 가운데 앞이 가장 빈 것 (발치·정수리가 주가 되면 좌우로 벌어지는 모양이 약해짐)
  if (dboth) { let bv = -1e9; for (const o of slots) if (o.site && o.site.dside && o.at !== 'foot' && o.z !== 'behind') { const v = frontVoid(o, rocks, W, H); if (v > bv) { bv = v; host = o; } } }
  const ordered = [host].concat(slots.filter(o => o !== host));

  // 5. 잎 끝 겨냥 (습성별). 손님은 주 포기의 0.4~0.7배
  for (const o of ordered) {
    const d = o.dir, isHost = o === host;
    let tx, ty;
    if (o.habit === 'hang') { tx = o.x + d * W * R(0.25, 0.45); ty = o.y - H * R(0.3, 0.45); o.axis = (d > 0 ? 0 : Math.PI) - d * R(20, 45) * DEG; }
    else if (o.habit === 'droop') { tx = o.x + d * W * R(0.45, 0.62); ty = o.y - H * R(0.14, 0.24); o.axis = Math.PI / 2 - d * R(62, 85) * DEG; }
    else if (o.habit === 'side') { tx = o.x + d * W * R(0.42, 0.6); ty = o.y + H * R(0.0, 0.1); o.axis = Math.PI / 2 - d * R(50, 70) * DEG; }
    else if (o.z === 'behind') { tx = o.x + d * W * R(0.05, 0.18); ty = o.y + H * R(0.22, 0.35); o.axis = Math.PI / 2 - d * R(0, 12) * DEG; }
    else {
      const reach = isHost ? R(0.32, 0.5) : R(0.2, 0.32);
      ty = Y(Math.max(textOn ? 0.1 : 0.06, o.t - reach)); tx = o.x + d * W * (isHost ? R(0.28, 0.5) : R(0.15, 0.32));
      if (flat) { ty = Math.min(H * 0.94, o.y + H * (isHost ? R(0.55, 0.8) : R(0.35, 0.5))); tx = o.x + d * W * (isHost ? R(0.25, 0.42) : R(0.12, 0.25)); }
      o.axis = Math.PI / 2 - d * (arch === 'B' && o.at !== 'foot' ? R(5, 18) : R(15, 40)) * DEG;
    }
    o.T = [tx, ty];
  }
  // 화제 자리가 실제 바위(겹 돌 포함)와 겹치면: 바위 머리 위로 줄이고(0.14 이상), 그래도 겹치면 바위 바깥 쪽으로 밂
  if (zt) for (const rk of rocks) {
    const v = rk.vb || rk.bb, f0 = Math.min(fOf(v.x0), fOf(v.x1)), f1 = Math.max(fOf(v.x0), fOf(v.x1)), tTop = tOf(v.y1), tBot = tOf(v.y0);
    if (f1 <= zt[0] || f0 >= zt[1] || tTop >= zt[3] || tBot <= zt[2]) continue;
    if (tTop - 0.04 >= 0.14 && tTop > zt[2] + 0.1) zt[3] = Math.min(zt[3], tTop - 0.04);
    else if (f1 + 0.04 < 0.8) zt[0] = Math.max(zt[0], f1 + 0.04);
  }
  // 화제 자리 (y 아래로)와 잎이 피할 속 자리 (y 위로, 가장자리 20%는 들어와도 됨)
  let zone = null, av = null;
  if (zt) {
    zone = zbox(zt[0], zt[1], zt[2], zt[3]);
    const ix = (zone.x1 - zone.x0) * 0.2, iy = (zone.y1 - zone.y0) * 0.15;
    av = textOn ? { x0: zone.x0 + ix, x1: zone.x1 - ix, y0: H - zone.y1 + iy, y1: H - zone.y0 } : null;
  }
  const steer = T => (av && T[0] > av.x0 && T[0] < av.x1 && T[1] > av.y0 && T[1] < av.y1) ? [T[0], av.y0 - 0.04 * H] : T;
  const clampX = x => Math.min(W * 1.02, Math.max(W * -0.02, x)), clampY = y => Math.min(H * 0.95, Math.max(H * 0.05, y));

  // 떨어진 포기 밑의 땅: 테두리까지 이어진 흙 비탈(50%, A1 75%) / 같은 어휘의 낮은 둔덕 돌(25%, A1 0) / 땅 점+풀(25%)
  // C (사용자 20): 비탈은 화면 테두리까지 이어진 둔덕. 바위 쪽으로는 옆 테두리까지 완만히 오르고(바위 밑 0.03H 아래에서 멈춤),
  // 열린 쪽으로는 아래 테두리까지 내려감. 포기 밑동은 윗변 안쪽(양 끝에서 떨어진 곳). 흙 비탈 표지 {soil:true} (R)
  const soilBank = (o, d, y0) => {
      const edgeX = d > 0 ? 0 : W, L1 = Math.abs(o.x - edgeX), sl = R(0.03, 0.09);
      const run = Math.min(W * 0.7, Math.max(W * 0.2, y0 * R(1.3, 1.8), L1 * R(0.6, 0.9))), xFar = o.x + d * run;
      const cap = mvb.y0 - 0.03 * H, x0r = mvb.x0 - 0.02 * W, x1r = mvb.x1 + 0.02 * W;
      // C2: 다른 바위(쌍석·메아리 돌) 위 포기를 비탈이 덮지 않게, 그 바위 자리에서는 바위 키의 절반 아래로 (포기 밑동 둘레 0.03W 는 그대로)
      const lowR = Rock.flatten(rocks).filter(rk => rk !== main && rk.bb && rk.tex !== 'bank').map(rk => [rk.bb.x0 - 0.01 * W, rk.bb.x1 + 0.01 * W, rk.bb.y0 + (rk.bb.y1 - rk.bb.y0) * 0.5]);
      const g0 = x => {
        const t = (x - o.x) * d;
        if (t >= 0) { const v = Math.min(1, t / run); return y0 * (1 - Math.pow(v, 1.4)) - 0.012 * H * v; }
        const y = y0 - t * sl;
        return x > x0r && x < x1r ? Math.max(y0, Math.min(y, cap)) : y;
      };
      const g = x => { let y = g0(x); if (Math.abs(x - o.x) > 0.03 * W) for (const q of lowR) if (x > q[0] && x < q[1]) y = Math.min(y, Math.max(0, q[2])); return y; };
      rocks.unshift(Rock.slopeBank(r, W, H, g, Math.min(edgeX, xFar), Math.max(edgeX, xFar), { soil: true }));   // R 요청: 흙 비탈 명시 표지
      return g;
  };
  const groundUnder = o => {
    const u = r(), d = o.dir || s, y0 = o.y + 0.004 * H;
    if (u < (arch === 'A1' ? 0.75 : 0.5)) {
      const g = soilBank(o, d, y0);
      // C3: 풀은 포기 밑동에서 떨어진 비탈 아래쪽에 (전: 밑동 0.02~0.1W 곁). 같은 난수 수
      if (r() < 0.5) { const gx = o.x + d * W * (0.15 + 1.5 * R(0.02, 0.1)); extra.push(...tagGrass(Rock.grassTufts(r, gx, g(gx), W * R(0.05, 0.1) * 0.7, H * 0.4), gx, g(gx))); }
    } else if (u < 0.75) {
      const w = W * R(0.14, 0.24), h = H * R(0.04, 0.07), cx = o.x + d * w * R(-0.1, 0.25);
      rocks.unshift(build({ kind: 'low', edge: null, box: { x0: cx - w / 2, x1: cx + w / 2, y0: y0 - h, y1: y0 }, open: d, tone: 'pale', ref: main, pair: 'unify', companions: 0, form: { shape: 'lowmass', foot: 'seated' } }));
    } else {
      const g = soilBank(o, d, y0);                                      // C2 (R2 요청, 20): 땅 점·풀만이면 손님이 떠 보임. 늘 흙 비탈 위에
      extra.push(...Rock.groundDots(r, o.x, y0, W * R(0.1, 0.18), H));
      const gx = o.x + d * W * (0.2 + R(-0.04, 0.08));                   // C3: 풀은 밑동에서 0.16~0.28W 떨어진 비탈 위 (전: 밑동 곁)
      extra.push(...tagGrass(Rock.grassTufts(r, gx, g(gx), W * R(0.06, 0.12) * 0.6, H * 0.4), gx, g(gx)));
    }
  };
  // 6. 포기
  const clumps = [], gt = reg.guestTone || [0.65, 0.85], mc = reg.maxCross || [3, 7];
  const hostN = lay.hand.count;
  let hostLm = 0, wU = 0;
  for (const o of ordered) {
    const isHost = o === host;
    let T = [o.x + (o.T[0] - o.x) * lay.hand.len, o.y + (o.T[1] - o.y) * lay.hand.len];
    T = steer([clampX(T[0]), clampY(T[1])]);
    let Lm = Math.hypot(T[0] - o.x, T[1] - o.y) * 1.05;
    // C2 (17·93·146 D: 바위 정수리 포기가 풀처럼 작음): 바위 위 자리 포기의 Lm 하한. 주 0.22H(F 0.28H), 높은 정수리 객 0.2H, 그 밖 객 0.13H (겨냥을 같은 방향으로 늘임). 난수를 쓰지 않음
    const floorLm = () => {
      if (flat || !ON_ROCK[o.at] || o.z === 'behind') return;
      const lo = H * (isHost ? (rf ? 0.28 : 0.22) : o.at === 'top' && o.t < 0.5 ? 0.2 : 0.13);   // F 능선 위끝 주 포기 0.28H, 높은 정수리 객 0.2H
      if (Lm < lo && Lm > 1) { const k = lo / Lm; T = [o.x + (T[0] - o.x) * k, o.y + (T[1] - o.y) * k]; Lm = lo; }
    };
    if (isHost) { floorLm(); hostLm = Lm; wU = Math.min(H * 1.6, Math.max(H * 0.9, Lm / 0.5)); }
    else {
      const sideB = dboth && o.site && o.site.dside;                      // C5: 양쪽 포기의 맞은편 포기(앉지 못해 발치로 간 것 포함)는 주와 맞먹게 (0.54~0.95배)
      const want = hostLm * R(0.4, 0.7) * (rf && o.t < 0.78 ? 1.2 : sideB ? 1.35 : 1), k = Lm > want ? want / Lm : 1;   // 객: 주의 0.4~0.7배 (F 능선 중턱은 0.48~0.84배: 십곡병 둘째 포기도 큼)
      T = [o.x + (T[0] - o.x) * k, o.y + (T[1] - o.y) * k]; Lm *= k;
      floorLm();
    }
    let n = isHost ? (lush ? Math.round(hostN * RL(1.3, 1.6)) : hostN) : Math.min(Math.max(hostN, 5), clampN(Math.round(hostN * R(0.45, 0.7)), 5, 10));
    if (!isHost && dboth && o.site && o.site.dside) n = Math.min(14, Math.round(n * 1.4));
    const tone = o.z === 'behind' ? +R(0.6, 0.75).toFixed(3) : isHost ? 1 : o.t < host.t - 0.05 ? +R(gt[0], gt[1]).toFixed(3) : +R(Math.max(gt[1], 0.85), 1).toFixed(3);
    const allow = {};
    if ((main.kind === 'edge' || main.kind === 'top' || main.kind === 'ledge') && fOf(o.x) < 0.2) allow[side] = true;
    if (o.y < 0.02 * H) allow.bottom = true;
    const cl = { bx: o.x, by: o.y, s: o.dir, axis: o.axis, target: T, Lm, wU, U: wU, scale: 1, sub: !isHost,
      n, maxCross: Math.round(isHost ? R(mc[0], mc[1]) : R(Math.max(1, mc[0] * 0.5), Math.max(2, mc[1] * 0.5))),
      role: isHost ? '주' : o.at, at: o.at, both: o.half === 0, allow, tone, avoid: av, level: +o.t.toFixed(3),
      drape: o.habit === 'droop' ? 1 + Math.floor(r() * 2) : (o.at === 'foot' && r() < 0.5 ? 1 : 0),
      // 포기 표지 (CONTRACT 6.3, I3 의 grammar 가 읽음)
      site: o.site, habit: o.habit, half: o.half, z: o.z, flowerSide: o.dir, rockAware: true,
      flowers: isHost ? Math.round(R(3, 5.49)) : (r() < 0.5 ? 0 : Math.round(R(1, 2.49))) };
    if (o.slope) cl.slope = o.slope;                                   // C3: 비탈 기울기 (grammar rockFan 이 잎 부채를 바깥 법선 둘레로)
    clumps.push(cl);
    if (o.site && o.site.air) groundUnder(o);                        // 떨어진 포기는 늘 비탈·둔덕·땅 위에 (빈 종이에 뜨지 않음)
    else if (o.site && o.site.ground) {                                // 바위 발치 땅: 화면 밑에서 떠 있으면(0.04H 위) 흙 비탈을 깖 (C2, R2 요청)
      if (o.y > 0.04 * H && !isHost) soilBank(o, o.dir || s, o.y + 0.004 * H);
      if (r() < 0.7) extra.push(...Rock.groundDots(r, o.x, o.y, W * R(0.06, 0.12), H));
    }
  }
  // 무성함 (C): 포기가 앉지 않은 빈 턱(위를 향한 윤곽에 앉을 수 있는 정수리·어깨·턱·홈)마다 작은 풀포기(획) 또는 짧은 잎 무더기(잎 3~5). 최대 3곳
  if (lush) {
    let k = 0;
    const near = (x, y) => clumps.some(c => Math.abs(c.bx - x) < GRASS_R * W && Math.abs(c.by - y) < 0.06 * H);   // C3: 0.1 → 0.12W
    for (const q of ms.slice().sort((a, b) => b.y - a.y)) {
      if (k >= 3 || picks.includes(q) || q.air || !(q.kind === 'ledge' || q.kind === 'shoulder' || q.kind === 'top' || q.kind === 'notch') || rl() > 0.65) continue;
      const p = seatOn(q, main, rocks, W, H);
      if (!p || near(p.x, p.y) || openBlocked(p, q.dir || s, Rock.flatten(rocks), W, H)) continue;
      k++;
      const slT = slopeOf(main, p.x, p.y, W, H), d = slT ? -slT.up : q.dir || s;   // C3: 비탈 위 무더기도 내리막(빈 쪽)으로
      // C3: 풀포기는 포기 밑동에서 0.17W(0.12W + 풀 폭) 밖에서만. 가까우면 짧은 잎 무더기로
      if (rl() < 0.5 && !nearClump(clumps, p.x, p.y, W, H, GRASS_R + 0.05)) { extra.push(...tagGrass(Rock.grassTufts(rl, p.x + d * W * 0.01, p.y, W * RL(0.025, 0.05), H * RL(0.3, 0.45)), p.x, p.y)); continue; }
      const Lm = H * RL(0.05, 0.1), ea = RL(35, 70) * DEG, T = [p.x + d * Math.cos(ea) * Lm, p.y + Math.sin(ea) * Lm];
      const site = Object.assign({}, q, { x: p.x, y: p.y, seated: true });
      clumps.push({ bx: p.x, by: p.y, s: d, axis: Math.PI / 2 - d * RL(20, 45) * DEG, target: T, Lm, wU, U: wU, scale: 1, sub: true,
        n: 3 + Math.floor(rl() * 3), maxCross: 2, role: 'tuft', at: q.kind, both: false, allow: {}, tone: +RL(0.7, 0.95).toFixed(3), avoid: av, level: +tOf(p.y).toFixed(3), drape: 0,
        site, habit: 'up', half: -d, z: 'on', flowerSide: d, rockAware: true, flowers: 0, tuft: true });
      if (slT) clumps[clumps.length - 1].slope = slT;
    }
  }
  clearGrass(extra, clumps, W, H);                                     // C3: 포기 밑동 0.12W 안의 풀 획을 뺌
  markNoGrass(rocks, clumps, W, H);                                    // C3: 흙 비탈 위 포기 자리 (rock.js 풀포기가 피함, R 요청)
  const hc = clumps[0], footBad = footBadOf(rocks, clumps, W, H);
  const cardRec = { id: card.id, name: card.name, main: Object.assign({}, card.main), counter: card.counter ? Object.assign({}, card.counter) : null, counterOn: clumps.length > 1 ? 'clump' : null,
    weight: card.weight, void: card.void, voids, edge: tiers ? 'cut' : 'free', rock: arch, arch, pair: pair ? (pair.echo ? 'echo' : 'contrast') : null, tiers, footBad, text: card.text, hero: heroOn, side, ink: inkV, lush, dboth };
  return { kind: lay.kind, s: hc.s, on: 'card' + card.id, rels: clumps.slice(1).map(c => c.role), rocks, extra, clumps,
    text: zone ? { on: textOn, role, zone } : { on: textOn, role: null, zone: null, fit: 'void' },
    bw: Math.abs(hc.target[0] - hc.bx), bh: Math.abs(hc.target[1] - hc.by), card: cardRec, footBad,
    frame: { arche: 'card', card: card.id, arch, side, nl: clumps.length, levels: slots.map(o => +o.t.toFixed(2)).sort((a, b) => a - b), role, textOn,
      topGoal: Math.min(...clumps.map(c => tOf(c.target[1]))) } };
}

// 포기 곁 낮은 돌(C1)·바닥 띠(C2): 포기 중심 카드(A·F·G·H·J·K)가 쓰는 바위. o 는 주 포기 자리(y 위로)이고, 그 자리를 바위에 맞춰 옮김
//  C1: 돌 앞 발치(앞 포기) / 돌 뒤(밑동이 가려짐) / 돌 위.  C2: 바닥 띠 위 (온전한 부채)
function lowStone(W, H, lay, r, rs, o, arch, s, side, flat) {
  const seed = (lay.seed ?? P.seed) | 0, R = (a, b) => a + (b - a) * r();
  const X = f => side === 'left' ? W * f : W * (1 - f);
  const cutRoot = o.at === 'cut';
  let rk, site, mark;
  if (arch === 'C2') {
    const vis = flat ? R(0.3, 0.45) : R(0.55, 0.9), h = H * (flat ? R(0.14, 0.26) : R(0.1, 0.2));
    const x0 = side === 'left' ? -W * 0.15 : W - W * vis, x1 = side === 'left' ? W * vis : W * 1.15;
    rk = Rock.build({ kind: 'low', edge: null, box: { x0, x1, y0: -0.04 * H, y1: h }, open: s, tone: 'normal', companions: 0, rng: rockRng(seed, 0),
      form: { shape: 'lowmass', foot: 'cut' } }, r, W, H);
    const fx = Math.min(Math.max(o.x, Math.min(x0, x1) + W * 0.06, W * 0.08), Math.max(x0, x1) - W * 0.06, W * 0.92);   // C2: 화면 안 0.08~0.92W (시드 167 밑동이 0.98W)
    const ty = Rock.topAt(rk, fx);
    o.x = fx; o.y = (ty ?? h) - 0.004 * H; o.at = 'top'; o.allow = {};
    site = { x: o.x, y: o.y, kind: 'top', dir: s, open: Math.PI / 2, w: W * 0.3, air: false, synth: true };
    mark = { habit: 'up', half: 0, z: 'on' };
  } else {
    const rel = pickW(rs, { front: 0.45, behind: 0.35, top: 0.2 });
    const w = W * (flat ? R(0.25, 0.45) : R(0.26, 0.42)), h = H * (flat ? R(0.16, 0.34) : R(0.09, 0.2));
    const cx = rel === 'front' ? o.x - s * (w / 2) * R(0.7, 1.05) : rel === 'behind' ? o.x + s * w * R(-0.12, 0.22) : o.x - s * w * R(0.05, 0.3);
    const y0 = cutRoot ? -0.04 * H : o.y - H * R(0.01, 0.03);
    rk = buildRock({ kind: 'low', edge: null, box: { x0: cx - w / 2, x1: cx + w / 2, y0, y1: y0 + h }, open: s, tone: 'normal',
      form: { shape: 'lowmass', foot: cutRoot ? 'cut' : 'seated' } }, seed, 0, r, W, H);
    if (rel === 'behind') {
      const ty = Rock.topAt(rk, o.x);
      if (ty != null) { o.y = ty - h * R(0.15, 0.35); o.at = 'back'; o.allow = {}; }
      site = { x: o.x, y: o.y, kind: 'back', dir: s, open: Math.PI / 2, w: w * 0.5, air: false, synth: true };
      mark = { habit: 'up', half: 0, z: 'behind' };
    } else if (rel === 'top') {
      const ty = Rock.topAt(rk, o.x);
      if (ty != null) { o.y = ty - 0.004 * H; o.at = 'top'; o.allow = {}; }
      site = { x: o.x, y: o.y, kind: 'top', dir: s, open: Math.PI / 2 - s * 0.3, w: w * 0.6, air: false, synth: true };
      mark = { habit: 'up', half: 0, z: 'on' };
    } else {
      site = { x: o.x, y: o.y, kind: 'foot', dir: s, open: Math.PI / 2 - s * 0.4, w: W * 0.2, air: false, synth: true };
      mark = { habit: 'up', half: r() < 0.6 ? -s : 0, z: 'front' };
    }
  }
  // 곁 둘째 돌 (C1 쌍석, 强国忠 9·6): 작게(0.3~0.5배), 포기 맞은편(열린 쪽)에 더 낮게, 35%는 더 짙게
  let pair = null;
  if (arch === 'C1' && rs() < 0.3) {
    const pw = (rk.vb || rk.bb).w * R(0.3, 0.5), ph = pw * R(0.4, 0.7), px = o.x + s * (pw / 2 + W * R(0.06, 0.16));
    const py0 = cutRoot ? -0.04 * H : Math.max(-0.04 * H, o.y - H * R(0.02, 0.05));
    if (px > pw / 2 && px < W - pw / 2) pair = buildRock({ kind: 'low', edge: null, box: { x0: px - pw / 2, x1: px + pw / 2, y0: py0, y1: py0 + ph }, open: -s,
      tone: rs() < 0.35 ? 'dark' : 'normal', ref: rk, pair: 'contrast', companions: 0, form: { shape: 'lowmass', foot: cutRoot ? 'cut' : 'seated' } }, seed, 1, r, W, H);
  }
  // I1 의 sites 가 있으면 같은 종류의 가장 가까운 자리로 맞춤
  const ss = rk.anchors && rk.anchors.sites;
  if (Array.isArray(ss) && ss.length) {
    let best = null;
    // C2: 가장자리(밖 0.06W) 자리로는 맞추지 않음
    for (const q of ss) if (q.kind === site.kind && q.x > W * 0.06 && q.x < W * 0.94) { const d = Math.hypot(q.x - site.x, q.y - site.y); if (!best || d < best.d) best = { q, d }; }
    if (best && best.d < 0.12 * H) { site = best.q; o.x = site.x; o.y = site.kind === 'back' ? o.y : site.y; }
  }
  return { rk, pair, site, mark };
}
// 낮은 돌 곁 손님 포기 (바위 하나에 2~3곳): 주 포기가 돌 앞 발치면 돌 위에, 아니면 돌의 다른 쪽 발치에 작게
function lowGuest(W, H, r, ls, o, s) {
  const R = (a, b) => a + (b - a) * r(), rk = ls.rk, vb = rk.vb || rk.bb;
  // I1 의 옆면·홈·처마 아래·어깨 자리가 주 포기에서 떨어져 있으면 45% 는 거기에 (옆으로 나와 늘어지는 손님)
  const ss = (rk.anchors && rk.anchors.sites || []).filter(q => ['face', 'notch', 'under', 'shoulder'].includes(q.kind) && Math.abs(q.x - o.x) > 0.1 * W && q.y > 0.04 * H);
  if (ss.length && r() < 0.45) {
    const q = ss[Math.floor(r() * ss.length)], d = q.dir || -s, habit = habitOf(q, 'C1', r);
    return { x: q.x, y: q.y, at: q.kind, allow: {}, s: d, sc: R(0.3, 0.45), mark: { site: q, habit, half: r() < 0.67 ? -d : 0, z: 'on' } };
  }
  if (ls.mark.z === 'front' || ls.mark.z === 'behind') {
    const x = Math.min(vb.x1 - vb.w * 0.15, Math.max(vb.x0 + vb.w * 0.15, rk.cx - s * vb.w * R(0.05, 0.3))), ty = Rock.topAt(rk, x);
    if (ty == null || Math.abs(x - o.x) < 0.08 * W) return null;
    const site = { x, y: ty - 0.004 * H, kind: 'top', dir: -s, open: Math.PI / 2 + s * 0.3, w: vb.w * 0.4, air: false, synth: true };
    return { x, y: site.y, at: 'top', allow: {}, s: -s, sc: R(0.3, 0.45), mark: { site, habit: 'up', half: r() < 0.6 ? s : 0, z: 'on' } };
  }
  const xs = Rock.sideAt(rk, Math.max(0, vb.y0) + vb.h * 0.15, -s);
  if (xs == null) return null;
  const x = Math.min(W * 0.95, Math.max(W * 0.05, xs - s * W * R(0.01, 0.05))), y = Math.max(-0.01 * H, Math.max(0, vb.y0) + 0.004 * H);
  const site = { x, y, kind: 'foot', dir: -s, open: Math.PI / 2 + s * 0.4, w: W * 0.15, air: false, synth: true };
  return { x, y, at: y < 0.01 * H ? 'cut' : 'ground', allow: y < 0.01 * H ? { bottom: true } : {}, s: -s, sc: R(0.3, 0.45), mark: { site, habit: 'up', half: r() < 0.6 ? s : 0, z: r() < 0.5 ? 'front' : 'on' } };
}
// 옆·처마 손님의 겨냥 (습성이 up 이면 부르는 쪽이 정함)
function guestAim(g, W, H, R, flat) {
  const h = g.mark && g.mark.habit, d = g.s, k = flat ? 0.7 : 1;
  if (h === 'droop') { g.T = [g.x + d * W * R(0.25, 0.4) * k, g.y - H * R(0.06, 0.14) * k]; g.axis = Math.PI / 2 - d * R(62, 85) * DEG; }
  else if (h === 'side') { g.T = [g.x + d * W * R(0.25, 0.4) * k, g.y + H * R(0.0, 0.08) * k]; g.axis = Math.PI / 2 - d * R(50, 70) * DEG; }
  else if (h === 'hang') { g.T = [g.x + d * W * R(0.18, 0.3) * k, g.y - H * R(0.15, 0.25) * k]; g.axis = (d > 0 ? 0 : Math.PI) - d * R(20, 45) * DEG; }
  if (g.T) g.T[1] = Math.max(0.03 * H, g.T[1]);
}
// ── 반세(둘째) 포기의 땅 (사용자 2026-12-10 '허공 난': 작은 바위 옆 허공에 포기가 뜸, 시드 18495·132232·535228·20261212) ──
// lowStone 이 주 포기를 돌 위·뒤(top/back)로 옮기면 o.y 가 돌 정수리가 되는데, 반세 포기는 그 높이를 땅으로 여겨 돌 곁 허공에 섰음.
// 반세 포기는 돌에 앉히기 전 주 포기의 땅(foot0)에 둠. 주 포기가 땅에 그대로 있으면(ground·cut) 예전과 같음
function counterFoot(o, foot0) { return o.at === 'ground' || o.at === 'cut' ? { y: o.y, at: o.at } : foot0; }
// 땅 포기의 밑동이 돌(곁돌 포함) 속이면 그 돌의 윤곽 밖으로 (먼저 dir 쪽, 안 되면 반대쪽). 난수를 쓰지 않음. 못 빼면 false
function clearOfRocks(g, rocks, dir, W, H) {
  const all = Rock.flatten(rocks).filter(q => q && q.pts && q.pts.length > 2);
  const hs = [0.01, 0.03, 0.06].map(k => Math.max(0, g.y) + k * H);
  const hit = x => all.find(q => hs.some(y => Rock.contains(q, x, y)));
  if (!hit(g.x)) return true;
  for (const d of [dir, -dir]) {
    let x = g.x, q;
    for (let k = 0; k < 6 && (q = hit(x)); k++) {
      let e = null;
      for (const y of hs) { const xs = Rock.sideAt(q, y, d); if (xs != null && (e === null || (d > 0 ? xs > e : xs < e))) e = xs; }
      if (e === null) break;
      x = e + d * W * 0.025;
    }
    if (!hit(x) && x > W * 0.05 && x < W * 0.95) { g.x = x; return true; }
  }
  return false;
}
// 바위가 있는 그림의 포기에 표지를 실음: 바위 자리에 앉은 포기는 그 자리의 값, 나머지(땅·반세 포기)는 온전한 부채
function markClumps(clumps, rocks, hostMark, s, r, W, H) {
  if (!rocks.length) return;
  clumps.forEach((cl, i) => {
    const m = cl._mark || (i === 0 && hostMark ? hostMark : null);
    delete cl._mark;
    Object.assign(cl, { site: m ? m.site : null, habit: m ? m.habit : 'up', half: m ? m.half : 0, z: m ? m.z : 'on',
      flowerSide: cl.s ?? s, rockAware: true, flowers: i === 0 ? 3 + Math.floor(r() * 3) : Math.floor(r() * 2.5) });
    if (m && m.z === 'behind') cl.tone = Math.min(cl.tone ?? 1, 0.72);
    cl.both = cl.half === 0 ? cl.both : false;
    // 밑동을 윤곽에 앉힘 (C): 낮은 돌 위 자리도 위를 향한 윤곽 위로 (난수 없음, 못 찾으면 그대로)
    const q = cl.site;
    if (q && !q.air && ON_ROCK[q.kind] && cl.z !== 'behind') {
      const rk = rocks.find(o => o.anchors && o.anchors.sites && o.anchors.sites.includes(q)) || rocks.find(o => Rock.contains(o, cl.bx, cl.by - 4)) || rocks[0];
      const p = seatOn({ x: cl.bx, y: cl.by, dir: q.dir }, rk, rocks, W, H);
      if (p) { const dx = p.x - cl.bx, dy = p.y - cl.by; cl.bx = p.x; cl.by = p.y; if (cl.target) cl.target = [cl.target[0] + dx, cl.target[1] + dy]; q.x = p.x; q.y = p.y; q.seated = true; }
    }
  });
}

// ───────────────────────── 화첩·가로: 카드 계획 (rocks2) ─────────────────────────
// 예전에는 classic 으로 떨어져 카드를 무시했음(K7 지적 4). 레퍼런스 화첩·가로 13작품은 모두 C1·C2·D 이고(round_K5 S6),
// 바위가 화면의 0.3~0.6(K4), 난 높이는 바위의 1.3~3.5배(K3). 그래서 원형은 C1·C2·D 만(region.js archWeights), 바위 폭 0.25~0.45W.
// 주 무더기 상자는 BOX(화첩 0.6~0.85W × 0.62~0.88H, 가로 0.45~0.7W × 0.68~0.9H)를 따름. 화제 자리는 그린 뒤 빈 곳(findVoid)
function cardFlat(W, H, lay, r, rs, card, reg, arch) {
  const R = (a, b) => a + (b - a) * r();
  const side = rs() < 0.5 ? 'left' : 'right', s = side === 'left' ? 1 : -1;
  const Y = t => H * (1 - t), X = f => side === 'left' ? W * f : W * (1 - f);
  const tOf = y => 1 - y / H, fOf = x => side === 'left' ? x / W : 1 - x / W;
  const ubox = (f0, f1, t0, t1) => ({ x0: Math.min(X(f0), X(f1)), x1: Math.max(X(f0), X(f1)), y0: Math.min(Y(t0), Y(t1)), y1: Math.max(Y(t0), Y(t1)) });
  const rocks = [], extra = [], slots = [], voids = [];
  const edge = pickW(rs, card.edge);
  const counterOn = card.counter && rs() < card.counter.p ? card.counter.kind : null;
  const heroOn = rs() < card.hero * (reg.grammar ? reg.grammar.hero / 0.85 : 1);
  const textOn = rs() < Math.min(1, (reg.text ? reg.text.prob : 0.75) * (card.textP ?? 1)) && card.text !== 'none';
  const B = BOX[lay.format] || BOX.album, bw = R(B.w[0], B.w[1]), bh = R(B.h[0], B.h[1]);
  const A = card.id, dirM = card.main && card.main.dir;
  const center = A === 'J' || A === 'I';
  const cut = edge === 'cut' && !center;
  const o = { x: X(center ? R(0.4, 0.52) : R(0.16, 0.36)), y: cut ? -0.01 * H : Y(R(0.9, 0.96)), at: cut ? 'cut' : 'ground', allow: cut ? { bottom: true } : {}, s, host: true };
  let hostMark = null, lowLs = null;
  const foot0 = { y: o.y, at: o.at };                                  // 돌에 앉히기 전 땅 (반세 포기 자리, counterFoot)
  if (arch === 'C1' || arch === 'C2') {
    const ls = lowStone(W, H, lay, r, rs, o, arch, s, side, true);
    rocks.push(ls.rk); if (ls.pair) rocks.push(ls.pair);
    hostMark = Object.assign({ site: ls.site }, ls.mark); lowLs = ls;
  }
  const sx = A === 'K' ? 0.55 : 1;
  // 주 勢: 카드의 주선 방향 (diag-up 대각으로 높이, sweep 옆으로 낮게, arch 활처럼, fan 위로 부채, facing 마주 봄)
  if (dirM === 'sweep') { o.T = [o.x + s * W * bw * R(0.85, 1.05), o.y + H * bh * R(0.35, 0.55)]; o.axis = Math.PI / 2 - s * R(40, 62) * DEG; }
  else if (dirM === 'arch') { o.T = [o.x + s * W * bw * R(0.8, 1.0), o.y + H * bh * R(0.5, 0.7)]; o.axis = Math.PI / 2 - s * R(0, 12) * DEG; o.curl = R(1.4, 1.8); }
  else if (dirM === 'fan') { o.T = [o.x + s * W * R(0.08, 0.2), o.y + H * bh * R(0.8, 0.95)]; o.axis = Math.PI / 2 - s * R(0, 10) * DEG; o.both = true; }
  else { o.T = [o.x + s * W * bw * sx * R(0.7, 0.95), o.y + H * bh * R(0.7, 0.92)]; o.axis = Math.PI / 2 - s * R(18, 38) * DEG; }
  if (A === 'I') o.T = [o.x + (o.T[0] - o.x) * 0.6, o.y + (o.T[1] - o.y) * 0.6];
  if (fOf(o.T[0]) > 0.97) o.allow = Object.assign({}, o.allow, { [side === 'left' ? 'right' : 'left']: true });
  if (!o.both) o.both = counterOn === 'leaves';
  o.t = tOf(o.y); slots.push(o);
  if (A === 'K' || counterOn === 'clump') {                            // 둘째 포기: K 는 맞은편에서 마주 봄, 나머지는 밑동 가까이 작게 반대로
    const k = A === 'K', f = counterFoot(o, foot0);
    const g = k ? { x: X(R(0.7, 0.86)), y: Y(R(0.88, 0.95)), at: 'ground', allow: {}, s: -s, sc: R(0.5, 0.75) }
      : { x: o.x + s * W * R(0.14, 0.26), y: f.at === 'cut' ? -0.01 * H : Math.max(0.03 * H, f.y + H * R(-0.02, 0.01)), at: f.at === 'cut' ? 'cut' : 'ground', allow: f.at === 'cut' ? { bottom: true } : {}, s: -s, sc: R(0.3, 0.45) };
    if (rocks.length && Rock.contains(rocks[0], g.x, g.y + 0.01 * H)) g.x = o.x - s * W * R(0.1, 0.18);   // 돌 속이면 반대쪽으로
    g.T = k ? [X(R(0.25, 0.4)), g.y + H * bh * R(0.5, 0.7)] : [g.x - s * W * R(0.15, 0.3), g.y + H * bh * R(0.35, 0.5)];
    g.axis = Math.PI / 2 + s * R(10, 30) * DEG; g.t = tOf(g.y);
    const x0 = g.x;
    if (clearOfRocks(g, rocks, k ? -s : s, W, H)) { g.T[0] += g.x - x0; slots.push(g); }   // 그래도 돌 속이면 윤곽 밖으로, 못 빼면 반세 포기 없음
  }
  if (lowLs && slots.length < 2 && rs() < 0.75) {                    // 낮은 돌 곁 손님
    const g = lowGuest(W, H, r, lowLs, o, s);
    if (g) { guestAim(g, W, H, R, true); if (!g.T) { g.T = [g.x + g.s * W * R(0.08, 0.2), g.y + H * bh * R(0.3, 0.45)]; g.axis = Math.PI / 2 - g.s * R(10, 30) * DEG; } g.t = tOf(g.y); slots.push(g); }
  }
  // 비울 곳: 주선 밑 (勢 끝 쪽 아래)
  voids.push(ubox(0.62, 0.95, 0.62, 0.92));
  const clampX = x => Math.min(W * 1.02, Math.max(W * -0.02, x)), clampY = y => Math.min(H * 0.95, Math.max(H * 0.05, y));
  const kSub = (0.6 + 0.6 * lay.hand.sub) / 0.93;
  const gt = reg.guestTone || [0.65, 0.85], mc = reg.maxCross || [3, 7];
  const clumps = [];
  let hostLm = 0, wU = 0;
  for (const q of slots) {
    const isHost = q === o, si = q.s ?? s;
    let T = [q.x + (q.T[0] - q.x) * lay.hand.len, q.y + (q.T[1] - q.y) * lay.hand.len];
    T = [clampX(T[0]), clampY(T[1])];
    if (!isHost) T = [q.x + (T[0] - q.x) * kSub, q.y + (T[1] - q.y) * kSub];
    const Lm = Math.hypot(T[0] - q.x, T[1] - q.y) * 1.05;
    if (isHost) { hostLm = Lm; wU = Math.min(H * 1.6, Math.max(H * 0.9, Lm / 0.5)); }
    const sc = Math.min(1, Math.max(0.25, Lm / hostLm));
    const n = isHost ? Math.round(lay.hand.count * (A === 'I' ? 0.7 : 1)) : Math.max(3, Math.round(lay.hand.count * (q.sc ?? 0.4) * (0.6 + 0.4 * sc)));
    const cl = { bx: q.x, by: q.y, s: si, axis: q.axis, target: T, Lm, wU, U: wU, scale: 1, sub: !isHost,
      n, maxCross: Math.round(isHost ? R(mc[0], mc[1]) : R(Math.max(1, mc[0] * 0.5), Math.max(2, mc[1] * 0.5))),
      role: isHost ? '주' : 'counter', at: q.at, both: !!q.both, allow: q.allow || {}, tone: isHost ? 1 : +R(gt[0], gt[1]).toFixed(3), avoid: null, level: +q.t.toFixed(3),
      drape: q.at !== 'cut' && r() < 0.35 ? 1 : 0 };
    if (q.curl) cl.curl = q.curl;
    if (q.mark) cl._mark = q.mark;
    clumps.push(cl);
  }
  markClumps(clumps, rocks, hostMark, s, r, W, H);
  // 땅: 받침 없이 선 포기 밑에 가끔 땅 점·풀포기 (돌이 있으면 드물게)
  for (const c of clumps) {
    if (c.at !== 'ground' || c.allow.bottom || rocks.some(rk => Rock.contains(rk, c.bx, c.by - 0.01 * H))) continue;
    if (r() < (rocks.length ? 0.15 : 0.3)) extra.push(...(r() < 0.75 ? Rock.groundDots(r, c.bx, c.by, W * R(0.08, 0.16), H) : tagGrass(Rock.grassTufts(r, c.bx, c.by, W * R(0.08, 0.14), H * 0.4), c.bx, c.by)));
  }
  clearGrass(extra, clumps, W, H);                                     // C3: 포기 밑동의 풀포기는 뺌
  const hc = clumps[0], footBad = footBadOf(rocks, clumps, W, H);
  return { kind: lay.kind, s: hc.s, on: 'card' + A, rels: clumps.slice(1).map(c => c.role), rocks, extra, clumps,
    text: A === 'I' ? { on: textOn, role: 'field', zone: { x0: 0.03 * W, x1: 0.97 * W, y0: 0.04 * H, y1: 0.96 * H }, wrap: true }   // 글씨 속의 난: 화면 전체를 감쌈
      : { on: textOn, role: null, zone: null, fit: 'void' },
    bw: Math.abs(hc.target[0] - hc.bx), bh: Math.abs(hc.target[1] - hc.by), footBad,
    card: { id: A, name: card.name, main: Object.assign({}, card.main), counter: card.counter ? Object.assign({}, card.counter) : null, counterOn,
      weight: card.weight, void: card.void, voids, edge, rock: arch, arch, pair: lowLs && lowLs.pair ? 'contrast' : null, tiers: 0, footBad, text: card.text, hero: heroOn, side, flat: true },
    frame: { arche: 'cardFlat', card: A, arch, side, nl: clumps.length, levels: slots.map(q => +q.t.toFixed(2)).sort((a, b) => a - b), textOn } };
}

// 카드 D: 기존 세로 틀(tall)을 그 원형(arche)으로 강제해 그림 (틀 결정은 카드 난수 rs 로)
function cardLegacy(W, H, lay, r, rs, card, reg) {
  const F = { side: rs() < 0.5 ? 'left' : 'right', rock: card.legacy !== 'zigzag' && lay.rock !== false, arche: card.legacy };
  if (!F.rock) F.arche = 'zigzag';
  F.nl = F.arche === 'zigzag' ? 3 + (rs() < 0.4 ? 1 : 0) : rs() < 0.5 ? 2 : 3;
  F.hostUpper = rs() < 0.35;
  F.textOn = rs() < (reg.text ? reg.text.prob : 0.75);
  F.role = card.text === 'top' ? 'top-fill' : 'side-column';
  F.second = null; F.pair = rs() < 0.5 ? 'unify' : 'contrast';
  const plan = tall(W, H, lay, r, F);
  // C3: 예전 틀(tall, default 와 같은 함수)이 포기 밑동에 둔 풀포기(점이 아닌 extra 획, 무리 가운데가 밑동)를 영역 모드에서만 뺌
  plan.extra = (plan.extra || []).filter(st => st.dot || !plan.clumps.some(c => Math.abs(c.bx - st.bx) < 0.25 * W && Math.abs(c.by - st.by) < 0.06 * H));
  plan.on = 'card' + card.id;
  plan.card = { id: card.id, name: card.name, main: Object.assign({}, card.main), counter: card.counter ? Object.assign({}, card.counter) : null,
    counterOn: card.counter ? 'clump' : null, weight: card.weight, void: card.void, voids: [], edge: 'free', rock: F.rock ? 'sit' : 'none',
    text: card.text, hero: rs() < card.hero, side: F.side };
  return plan;
}
// 영역의 표지를 포기마다 실음: cl.style(영역 손 + brush 사본), cl.part(주 포기만 영역 문법에서), cl.hero(카드가 켰을 때 주 포기만)
function tagRegion(plan, lay, reg, rs) {
  const gr = reg.grammar || {};
  plan.clumps.forEach((cl, i) => {
    cl.style = Object.assign({}, lay.hand, { brush: Object.assign({}, reg.brush) });
    cl.part = i === 0 && gr.parts ? pickW(rs, gr.parts) : 'fan';
    if (cl.rockAware && cl.site && !cl.site.air && cl.part !== 'mass') cl.part = 'fan';   // 바위 자리 포기는 부채(반쪽·습성은 문법 층이 표지대로)
    cl.hero = i === 0 && plan.card && plan.card.hero ? (gr.heroN || 1) : 0;
    if (cl.part === 'mass') {                                             // 덩이: 잎 수와 굵기는 문법 층 요청대로 (cl.nLeaves, 한 손 width)
      cl.nLeaves = gr.massLeaves || cl.n;
      if (gr.massWidth) cl.style.width = gr.massWidth;
    }
  });
  plan.seed = (lay.seed ?? P.seed) | 0;                                   // 문법 층 난수 줄기의 시드
  plan.region = reg.key;
  plan.paper = reg.paper;
  const tx = reg.text || {};
  Object.assign(plan.text, { script: tx.script || 'kai', size: tx.size || 0.04, flow: tx.flow ?? 0, sealVary: tx.sealVary ?? 0 });
  return plan;
}

function makeCard(W, H, lay, r) {
  const reg = lay.region, seed = (lay.seed ?? P.seed) | 0;
  const rs = mulberry32(hashKey(seed, 'plan:frame'));                  // 카드의 범주 결정 (후보 K개 공통)
  const card = Region.CARDS[lay.cardId] || Region.CARDS.A;
  let plan = null;
  // 석란 원형: 바위가 주인 원형(A1·A2·B·D·E·F)은 바위부터 짓고 그 자리에 포기를 놓음, 포기가 주인 원형(C1·C2·없음)은 카드 계획에 돌을 곁들임
  const arch = lay.rock === false ? 'none' : (lay.rockArch || 'none');
  const rockLed = ['A1', 'A2', 'B', 'D', 'E', 'F'].includes(arch);
  if (lay.format === 'tall') plan = rockLed ? stonePlan(W, H, lay, r, rs, card, reg, arch) : card.legacy ? cardLegacy(W, H, lay, r, rs, card, reg) : cardTall(W, H, lay, r, rs, card, reg);
  else plan = arch === 'D' ? stonePlan(W, H, lay, r, rs, card, reg, arch) : cardFlat(W, H, lay, r, rs, card, reg, arch);
  if (!plan) {                                                          // 세로 족자가 아닌 화폭: 아직 카드 계획이 없어 기존 계획에 표지만 실음
    plan = lay.format === 'tall' ? tall(W, H, lay, r, tallFrame(lay, rs)) : classic(W, H, lay, r, rs);
    plan.card = { id: card.id, name: card.name, main: Object.assign({}, card.main), counter: null, counterOn: null, voids: [], hero: rs() < card.hero, fallback: true };
  }
  // 영역 모드에서 바위가 있는데 표지가 빠진 경로(예전 틀로 떨어진 계획 등)도 표지를 채움 (I3 요청)
  if (plan.rocks && plan.rocks.length && plan.clumps.some(c => !c.habit)) {
    const mr = mulberry32(hashKey(seed, 'plan:mark'));
    for (const c of plan.clumps) if (!c.habit) Object.assign(c, { site: null, habit: c.at === 'under' ? 'hang' : 'up', half: 0, z: 'on', flowerSide: c.s ?? plan.s, rockAware: true,
      flowers: c === plan.clumps[0] ? 3 + Math.floor(mr() * 3) : Math.floor(mr() * 2.5) });
  }
  return tagRegion(plan, lay, reg, mulberry32(hashKey(seed, 'plan:part')));
}

// 화제 자리 이름 (findVoid로 찾은 직사각형을 레퍼런스 분류로)
function roleOf(z, W, H) {
  if (!z) return null;
  const w = (z.x1 - z.x0) / W, h = (z.y1 - z.y0) / H, cy = (z.y0 + z.y1) / 2 / H;
  if (cy > 0.62) return 'bottom';
  if (h * H > w * W * 1.4 && w < 0.42) return 'side-column';
  if (z.y0 < 0.15 * H) return 'top-fill';
  return 'balance';
}

window.Compose = {
  make(W, H, lay, r) {
    // 영역(engine/region.js)이 있으면 구도 카드에 따라 계획 (default 영역은 아래 기존 경로 그대로)
    if (lay.region) return makeCard(W, H, lay, r);
    // 틀 난수: 시드마다 하나 (후보 K개 공통)
    const rs = mulberry32(((lay.seed ?? P.seed) | 0) * 6151 + 29);
    const plan = lay.format === 'tall' ? tall(W, H, lay, r, tallFrame(lay, rs)) : classic(W, H, lay, r, rs);
    // 포기마다 제 style 객체 (지금은 모두 한 손(lay.hand)의 사본. 뒤에 영역별로 달라질 자리)
    for (const cl of plan.clumps) cl.style = Object.assign({}, lay.hand);
    return plan;
  },
  roleOf,
};
})();
