/*
 * 붓·먹 (brush.js, window.Brush) — 붓·먹·종이 층. 연속 붓 상태(누름·각도·먹 양·마름), 붓을 적신 단위의 먹 소진,
 * 꽃·바위를 같은 손으로, 무거운 모드 바람 제한.
 * 획의 손(st)에 brush 표지가 없으면 기존 brushInk 가 먹을 정함(결과 동일).
 *
 * 표지 cl.style.brush = { deplete, dip, press, speed, darkWins, rock, wet }   (모두 선택, 아래 DEF 가 기본값)
 *   deplete 0..1  먹 소진 세기 (0 이면 한 번 적신 붓이 끝까지 같음)
 *   dip     1..20 한 번 적셔 긋는 획 수
 *   press   0..1  누름 기본값 (높을수록 눌러 들어가는 기필·배부른 중간·넓은 측필)
 *   speed   0..1  빠르기 (빠를수록 끝 날림·갈필이 일찍, 떨림은 적게)
 *   darkWins bool 겹친 곳에서 짙은 먹이 이김 (렌더에서 덮개 버퍼 + 최댓값 합성)
 *   rock    bool  바위 윤곽·준·태점·면 획에도 같은 붓 상태와 먹 소진
 *   wet     0..1  젖은 먹 (먹 고임↑ 갈필↓, 0.5 넘으면 무거운 모드: 바람은 긴 잎만)
 *   heavyN  수     무거운 모드로 넘어가는 잎 수 (기본 40)
 *   blot    0..1  (R9 영역만, 2026-11-28) 젖은 먹 덩이. 없으면 아무것도 안 함. 새 셰이더·번짐 없이 기존 값만 옮김:
 *                 잎·꽃잎 먹 고임(pool)↑ 갈필↓, 바위 면 측필이 짙고 젖음, 큰 바위의 바림을 rock.js 의 기존 'heavy' 먹 변형으로(light 는 지움)
 *
 * 획에 붙이는 연속 붓 상태 lf.bs (붓 층만 읽음):
 *   k: 'leaf'|'line'|'side'|'petal'|'dot'   획 종류 (leaf 만 폭 프로파일을 새로 만들고, 나머지는 기존 폭에 누름 봉투를 곱함)
 *   eIn 0..1  기필 (0 露鋒 가늘게 들어감 ↔ 1 눌러 들어감·釘頭),  e: 들어가는 길이(u)
 *   nu, nk    목(잘록한 곳) 위치·깊이,   bu, bl: 배(螳螂肚) 위치·크기
 *   lift, fly 붓을 들기 시작하는 u, 끝 날림 지수,   ang -1..1 측필 기울기(전절마다 뒤집힘)
 *   wet0, wet1 획 처음·끝 먹 양 배율,  dryU, dryK: 갈필이 시작되는 u 와 세기,  trem: 손 떨림
 */
(function () {
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const gs = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
  const nz = x => { const h = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; };
  const DEF = { deplete: 0.6, dip: 5, press: 0.5, speed: 0.5, darkWins: true, rock: true, wet: 0, heavyN: 40 };
  const FLOWER = { petal: 1, bract: 1, pedicel: 1, stalk: 1, dot: 1 };

  function norm(b) {
    const o = Object.assign({}, DEF, b === true ? {} : b);
    o.deplete = clamp01(+o.deplete || 0); o.dip = Math.max(1, Math.min(20, Math.round(+o.dip || 1)));
    o.press = clamp01(+o.press); o.speed = clamp01(+o.speed); o.wet = clamp01(+o.wet || 0);
    o.darkWins = !!o.darkWins; o.rock = !!o.rock;
    if (o.blot != null) o.blot = clamp01(+o.blot || 0);      // 표지가 있을 때만 (다른 영역의 plan.brush 는 그대로)
    return o;
  }
  function seedOf() { return (typeof P !== 'undefined' && P && P.seed) | 0; }
  const rngOf = (name, salt) => mulberry32((hashKey(seedOf(), name) ^ (salt | 0)) >>> 0);

  // 붓 상태 하나 (획 종류·남은 먹 res·붓 표지 b·난수 rr)
  function stateOf(k, res, b, rr) {
    const dryness = 1 - res, sp = b.speed;
    const bs = { k, ts: rr() * 100 };
    bs.eIn = clamp01(b.press * 1.3 - 0.35 + (rr() - 0.5) * 0.7);
    bs.e = (0.05 + 0.08 * rr()) * (1.6 - bs.eIn);
    bs.nu = 0.1 + 0.08 * rr(); bs.nk = (0.18 + 0.32 * rr()) * (1 - 0.4 * bs.eIn);
    bs.bu = 0.28 + 0.22 * rr(); bs.bl = (0.12 + 0.55 * b.press) * (0.6 + 0.8 * rr());
    bs.lift = 0.42 + 0.2 * rr() - 0.14 * sp; bs.fly = 0.85 + 0.6 * rr() - 0.3 * sp;
    bs.ang = (rr() * 2 - 1) * (0.15 + 0.45 * b.press);
    bs.wet0 = 1.04 + 0.12 * b.wet;
    bs.wet1 = Math.max(0.25, 1 - (0.3 + 0.45 * sp) * (0.45 + 0.55 * dryness) * (1 - 0.5 * b.wet));
    bs.dryU = 1 - (0.18 + 0.55 * sp) * (0.35 + 0.65 * dryness) * (0.7 + 0.6 * rr());
    bs.dryK = (0.3 + 1.3 * sp) * (0.3 + 1.1 * dryness) * (1 - 0.75 * b.wet);
    bs.trem = (0.04 + 0.12 * (1 - sp)) * (0.7 + 0.6 * rr());
    return bs;
  }

  // 잎 폭: 기필 → 목 → 배 → 전절(잘록) → 들어 올림·끝 날림 (u: 0 밑동 → 1 끝)
  function leafWidth(u, lf, st) {
    const bs = lf.bs, wv = lf.widthVar ?? st.widthVar, tip = lf.tip ?? st.tip;
    const thin = 0.14 + 0.86 * sm(0, bs.e, u);                                  // 露鋒: 가늘게 들어감
    const nail = (0.85 + 0.15 * sm(0, 0.012, u)) * (1 + 0.38 * gs(u, 0.018, 0.022));   // 눌러 들어감: 釘頭
    let p = thin + (nail - thin) * bs.eIn;
    p *= 1 - bs.nk * gs(u, bs.nu, 0.05);
    p *= 1 + bs.bl * gs(u, bs.bu, 0.17);
    for (const t of lf.turns) p *= 1 - 0.55 * gs(u, t, 0.024);
    p = 0.8 + (p - 0.8) * (0.35 + 0.65 * wv);                                    // 비수(widthVar)가 작으면 고르게
    const fly = Math.pow(1 - sm(bs.lift, 1, u), bs.fly);
    const blunt = 1 - Math.pow(sm(0.9, 1, u), 3) * 0.85;
    p *= fly * (1 - tip) + blunt * tip;
    p *= 1 + bs.trem * (nz(u * lf.L / (lf.maxW * 4 + 1) + bs.ts) - 0.5) * 2;
    return Math.max(0, p) * lf.maxW;
  }
  // 잎이 아닌 획(선·측필·꽃잎·점)에 곱하는 누름 봉투
  function envelope(u, lf) {
    const bs = lf.bs;
    if (bs.k === 'dot') return 1;
    let e = 1 + 0.3 * bs.eIn * gs(u, 0.03, 0.04);
    e *= 0.55 + 0.45 * sm(0, bs.e, u) + 0.45 * bs.eIn * (1 - sm(0, bs.e, u));
    if (bs.k === 'line') e *= 1 - 0.55 * Math.pow(sm(bs.lift, 1, u), bs.fly);
    e *= 1 + bs.trem * (nz(u * lf.L / (lf.maxW * 4 + 1) + bs.ts) - 0.5) * 2;
    return Math.max(0, e);
  }

  // 그은 순서대로 먹이 줄어드는 붓 (적시기 단위). tone 이 바뀌면(농묵↔담묵 접시) 다시 적심
  function Pot(b, rr) {
    const o = { res: 0, k: 0, tone: null, dips: 0 };
    o.take = (tone, cost) => {
      if (tone !== o.tone || o.k >= b.dip || o.res < 0.1) { o.tone = tone; o.res = 0.93 + 0.12 * rr(); o.k = 0; o.dips++; }
      const r0 = o.res;
      o.res -= b.deplete * 0.85 / b.dip * cost; o.k++;
      return clamp01(r0);
    };
    o.redip = () => { o.k = 1e9; };
    return o;
  }

  const Brush = {
    cur: null, DEF,
    // 장면마다 buildScene 이 부름: 포기의 style.brush 가 있으면 켬 (없으면 cur=null → 꽃·바위도 기존 그대로)
    handles(plan) {
      let b = null;
      for (const cl of plan.clumps || []) if (cl.style && cl.style.brush) { b = cl.style.brush; break; }
      Brush.cur = b ? norm(b) : null;
      if (Brush.cur) plan.brush = Brush.cur;
      return !!Brush.cur;
    },
    paperOf(plan) { const p = plan && plan.paper; return p === 'paper' || p === 'xuan' ? 'paper' : p === 'silk' ? 'silk' : null; },

    // 잎의 먹: brush 표지가 있는 잎은 붓 적시기 단위로, 없는 잎은 기존 brushInk
    ink(leaves, r, Lref, plan) {
      // 먼저 기존 brushInk 를 모든 잎에 돌림: 계획 난수 r 을 기존과 똑같이 소비해서, 뒤의 꽃·바위 기하가 default 와 같게 (1:1 짝 비교)
      brushInk(leaves, r, Lref);
      const mine = leaves.filter(lf => lf.st && lf.st.brush);
      if (!mine.length) return;
      const rr = rngOf('brush:ink');
      const Lavg = mine.reduce((s, lf) => s + lf.L, 0) / mine.length || 1;
      // 긋는 순서: 포기별로, 주인공 잎 → 농묵(앞) 긴 잎부터 → 담묵(뒤) 긴 잎부터, 잎집은 끝
      const groups = new Map();
      for (const lf of mine) { if (!groups.has(lf.st)) groups.set(lf.st, []); groups.get(lf.st).push(lf); }
      const pot = Pot(Brush.cur || norm({}), rr);
      let order = 0;
      for (const [st, ls] of groups) {
        const b = norm(st.brush);
        // 덩이(문법 층)의 lf.layer 0/1/2(뒤→앞)는 농담 층: 층이 바뀌면 다시 찍음. 0 담묵, 1 중묵, 2 농묵
        const want = lf => st.inkMode === 'pale' ? 'pale' : lf.layer != null ? ['pale', 'mid', 'dark'][Math.max(0, Math.min(2, lf.layer | 0))] : lf.back ? 'pale' : 'dark';
        const TR = { dark: 0, mid: 1, pale: 2 };
        const rank = lf => (lf.hero ? 0 : 1) * 10 + TR[want(lf)] * 2 + (lf.role === 'sheath' ? 7 : 0);
        const seq = ls.map((lf, i) => ({ lf, i })).sort((a, c) => rank(a.lf) - rank(c.lf) || c.lf.L - a.lf.L || a.i - c.i).map(o => o.lf);
        pot.redip();
        for (const lf of seq) {
          const tone = want(lf) + (lf.layer != null ? ':' + lf.layer : ''), res = pot.take(tone, Math.pow(Math.min(2, lf.L / Lavg), 0.8));
          const dryness = 1 - res, tn = want(lf);
          const dk0 = lf.hero ? 0.97 : tn === 'dark' ? 0.94 : tn === 'mid' ? 0.68 : st.inkMode === 'pale' ? 0.5 : 0.46;
          lf.dark = dk0 * (1 - 0.4 * b.deplete * dryness);
          if (lf.tone != null && lf.tone !== 1) lf.dark *= lf.tone;
          lf.pool = (tn === 'pale' ? 0.3 : 0.14) + 0.25 * b.wet;
          lf.load = st.ink * (0.72 + 0.42 * res);
          lf.drain = 0.15 + 0.2 * b.speed;
          lf.dry = st.dry * (0.3 + 1.1 * dryness) * (0.6 + 0.8 * b.speed) * (1 - 0.7 * b.wet);
          // 주인공 잎: 첫 붓 (가장 짙고 빠름: 들어갈 때 가늘고 끝이 일찍 날림)
          lf.bs = stateOf('leaf', res, lf.hero ? Object.assign({}, b, { speed: Math.min(1, b.speed + 0.25) }) : b, rr);
          lf.order = order++;
          if (b.blot) { lf.pool += 0.22 * b.blot; lf.dry *= 1 - 0.5 * b.blot; lf.bs.dryK *= 1 - 0.5 * b.blot; }   // R9 젖은 먹 덩이 (난수 없음)
        }
      }
    },

    // 꽃: 꽃대 하나가 한 번 적심(담묵), 점심은 마지막에 새로 적신 농묵
    flowers(list) {
      const b = Brush.cur; if (!b) return;
      const rr = rngOf('brush:flower'), pot = Pot(b, rr);
      for (const lf of list) {
        if (!(lf.st && lf.st.brush)) continue;
        if (lf.role === 'stalk') pot.redip();
        const tone = lf.role === 'dot' ? 'dot' : 'pale';
        const res = pot.take(tone, lf.role === 'dot' ? 0.3 : lf.role === 'stalk' ? 1.2 : 0.5), dryness = 1 - res;
        lf.dark *= 1 - 0.3 * b.deplete * dryness;
        lf.dry = (lf.dry || 0) + 0.5 * dryness * b.speed * (1 - b.wet);
        if (lf.role === 'dot') lf.pool = Math.min(0.6, lf.pool + 0.2 * b.wet);
        lf.bs = stateOf(lf.role === 'dot' ? 'dot' : lf.role === 'stalk' || lf.role === 'pedicel' ? 'line' : 'petal', res, b, rr);
        if (lf.role === 'petal') { lf.bs.dryU = Math.max(lf.bs.dryU, 0.6); lf.bs.trem *= 0.6; }
        if (b.blot && lf.role === 'petal') { lf.pool = Math.max(lf.pool || 0, 0.3 + 0.35 * b.blot); lf.dry *= 1 - 0.6 * b.blot; }   // R9: 젖은 큰 꽃잎
      }
    },

    // 바위: 면(측필) 한 번 적심 → 윤곽·준 한 번 → 태점 새로 적심. 바위 형태는 그대로, 획의 먹·붓 상태와 점 크기만
    rock(rk, fill, out) {
      const b = Brush.cur; if (!b) return;
      const rr = rngOf('brush:rock', Math.round((rk.seed || 0) * 1e4)), pot = Pot(b, rr);
      const one = (lf, kind, tone, cost) => {
        const res = pot.take(tone, cost), dryness = 1 - res;
        lf.dark *= 1 - 0.35 * b.deplete * dryness;
        lf.dry = Math.min(0.95, (lf.dry || 0) * (0.7 + 0.6 * dryness) + 0.35 * dryness * b.speed * (1 - b.wet));
        lf.load = (lf.load || 1) * (0.8 + 0.3 * res);
        lf.bs = stateOf(kind, res, b, rr);
        if (kind === 'side') { lf.bs.dryU = Math.min(lf.bs.dryU, 0.85 - 0.3 * b.speed); lf.bs.dryK *= 1.3; }
        if (b.blot) {                              // R9 젖은 먹 덩이: 면 측필은 짙고 젖게, 윤곽·준도 덜 마르게
          const k = kind === 'side' ? 1 : 0.5;
          lf.dark = Math.min(0.96, lf.dark * (1 + 0.55 * k * b.blot));
          lf.dry *= 1 - 0.65 * k * b.blot; lf.bs.dryK *= 1 - 0.7 * k * b.blot;
          lf.pool = Math.max(lf.pool || 0, (0.25 + 0.3 * b.blot) * k);
          lf.load *= 1 + 0.25 * k * b.blot;
        }
      };
      // R9: 주 바위(곁돌 아님)의 바림을 rock.js 의 기존 먹 변형 'heavy' 로 (formWash 가 그릴 때 읽음. 획·형태는 그대로)
      if (b.blot >= 0.5 && rk.form && !rk.form.part && rk.tone !== 'pale') rk.form.ink = 'heavy';
      else if (b.blot && rk.form && rk.form.ink === 'light') rk.form.ink = 'normal';
      for (const lf of fill) one(lf, 'side', 'face', 1.4);
      const dots = [], lines = [];
      for (const lf of out) (lf.dot || lf.role === 'dot' ? dots : lines).push(lf);
      pot.redip();
      for (const lf of lines) one(lf, lf.side ? 'side' : 'line', 'line', lf.path ? Math.min(2, (lf.L || 1) / Math.max(1, rk.bb ? rk.bb.h * 0.3 : 100)) : 0.8);
      pot.redip();
      for (const lf of dots) {                    // 태점: 크기 제각각 (구슬 줄처럼 같은 크기로 늘어서지 않게)
        const sz = 0.65 + 0.75 * rr() * rr() + 0.15 * rr();
        lf.maxW *= sz; lf.L *= 0.8 + 0.4 * sz;
        lf.dark = Math.min(0.97, lf.dark * (0.85 + 0.2 * rr()));
        one(lf, 'dot', 'moss', 0.35);
      }
      rk.brushed = true;
    },

    // 폭: orchid.js widthAt 이 lf.bs 가 있을 때 부름. w0: 기존 폭 함수
    width(u, lf, st, w0) { return lf.bs.k === 'leaf' ? leafWidth(u, lf, st) : w0(u, lf) * envelope(u, lf); },
    // 정점마다 먹 양·마름 (buildStrokes)
    loadAt(u, lf) { const bs = lf.bs; return bs.wet0 + (bs.wet1 - bs.wet0) * u; },
    dryAt(u, lf) { const bs = lf.bs; return bs.dryK * sm(bs.dryU, 1, u); },
    // 측필 기울기: 전절마다 붓이 뒤집혀 넓은 쪽이 바뀜 (−1..1, 좌/우 반폭 배율에 씀)
    angAt(u, lf) {
      const bs = lf.bs; if (!bs.ang || bs.k !== 'leaf') return 0;
      let f = 0; for (const t of lf.turns) f += sm(t - 0.03, t + 0.03, u);
      return bs.ang * Math.cos(Math.PI * f) * (0.3 + 0.7 * sm(0, 0.15, u)) * (1 - sm(0.8, 1, u));
    },

    // 무거운 모드(사용자 결정 U3): 잎이 많거나 젖은 먹이면 긴 잎만 흔들고 나머지(덤불·바위·꽃)는 정지 층으로 구움
    heavyOf(sc) {
      const b = sc && sc.plan && sc.plan.brush; if (!b) return null;
      // window.MOTION (걸어 두기의 움직임 단계, engine/hang.js): heavyN·wet(넘으면 무거운 모드)·movers(흔들 잎 수)를 덮음. 없으면 기본값
      const M = window.MOTION || {}, mk = [M.heavyN, M.wet, M.movers].join('|');
      if (sc._heavy !== undefined && sc._heavyKey === mk) return sc._heavy;
      sc._heavyKey = mk;
      const leaves = sc.leaves.filter(lf => !FLOWER[lf.role] && !lf.static);
      if (!(leaves.length > (M.heavyN ?? b.heavyN ?? 40) || b.wet > (M.wet ?? 0.5))) return (sc._heavy = null);
      const Lmax = Math.max(...leaves.map(lf => lf.L));
      const movers = leaves.filter(lf => lf.L >= 0.55 * Lmax).sort((a, c) => c.L - a.L).slice(0, M.movers ?? 14);
      const ms = new Set(movers);
      for (const lf of sc.leaves) if (!ms.has(lf)) { lf.phi = 0; lf.phv = 0; lf.flut = 0; }
      return (sc._heavy = { movers, frozen: sc.leaves.filter(lf => !ms.has(lf)) });
    },
  };
  window.Brush = Brush;
})();
