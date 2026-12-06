/*
 * 영역 (region.js, window.Region) — 계획 층. 화풍 지역(R1~R10)을 고르고 구도 카드·한 손·문법·붓·화제 표지의 값을 정함.
 * 'default' 영역은 기존 동작 그대로(고정 시드 회귀 135/135 기준). 이 파일의 무엇도 'default' 에서는 불리지 않음.
 *
 * 흐름: decide(seed, P) → Region.pick (영역을 고르고 축을 상관 있게 뽑음) → Region.shape (구도 카드·화폭·화풍 바탕을 layout 에 실음)
 *       → makeScene 이 lay.hand 를 영역의 손으로 덮음 → Compose.make 가 카드에 따라 계획(Compose 의 card 계획)
 * 난수: 모두 새 이름의 줄기 mulberry32(hashKey(seed, 'plan:…')). 기존 줄기에서는 한 번도 뽑지 않음.
 */
(function () {
'use strict';

// ───────────────────────── 손잡이 ─────────────────────────
// 결합 세기: 영역의 호환 카드가 받는 몫 (DEBATE 합의 1, C 의 출발점 70%). 나머지는 그 화폭에서 그릴 수 있는 다른 카드에 고르게.
const COUPLE = 0.7;
// 취향 기울기: 작품 단위로 센 좋아함·싫어함 (taste.json × C_regions.json 예시 이름 대조, manifest.json 의 work 로 묶음, 2026-11-27).
// 무게 = exp(TILT × (좋아함 − 싫어함)), 0.6~2.5 로 자름. 均等에 가깝게 두고 조금만 기울임.
// 주의: 예시 이름과 맞는 파일만 셌다(좋아함 95 중 약 70). 강국충 화첩처럼 쪽마다 work 가 다른 묶음은 여러 번 셈.
const TASTE = { R1: [12, 1], R2: [5, 0], R3: [2, 0], R4: [3, 1], R5: [7, 1], R6: [5, 1], R7: [1, 1], R8: [1, 2], R9: [1, 0], R10: [7, 0] };
const TILT = 0.12;
const tasteW = k => { const t = TASTE[k] || [0, 0]; return Math.min(2.5, Math.max(0.6, Math.exp(TILT * (t[0] - t[1])))); };
// '자동' 영역에서 기존 엔진(default)이 대신 맡는 영역. 예전에는 R7(바위 기둥 층층)을 default 가 맡았으나
// R7 이 준비된 영역이 되어(2026-11-28, 카드 S·B·E·C) 비었다. 그래서 '자동'은 default 를 뽑지 않는다(기존 엔진은 '기존'으로 고를 때만).
const LEGACY_COVERS = [];

// ───────────────────────── 구도 카드 A~M (B_composition.md 3절) ─────────────────────────
// anchor: 앵커(가장 진한 덩어리)가 붙는 곳.  main: 주 勢 { dir, reach: 주선이 가로지를 화면 폭 비율 }
// counter: 반세 { p: 켤 확률, kind: 'leaves'(반대로 뻗는 잎) | 'clump'(작은 둘째 포기) } 또는 null
// weight: 대응 무게(앵커의 대각·반대편에 놓는 것): 'text' | 'clump' | 'rock' | 'seal'
// void: 비울 곳(보호 여백)의 이름. 실제 사각형은 compose.js 카드 계획이 화면에 맞춰 정함
// edge: 앵커와 가장자리의 관계 가중치 { cut: 잘림, touch: 닿음, free: 확실히 띄움 }
// text: 화제 역할 'counter'(대각 대응) | 'column'(기둥) | 'block'(면·반분) | 'field'(둘러싸기) | 'row'(가로띠) | 'top' | 'none'
// textP: 화제를 쓸 확률 배율(영역의 확률에 곱함).  hero: 주인공 잎을 켤 확률(선택 단계, 사용자 결정 2026-11-26)
// rock: 석란 원형 가중치 (rocks2, 2026-11-27). 키는 ARCH 의 원형 기호 또는 none(바위 없음). 아래 ARCH 표 참고.
//   화첩·가로에서는 C1·C2·D 만 남김(Region.archWeights). needRock 카드는 none 이 없음
// formats: 이 카드가 맞는 화폭.  ready: 카드 계획(compose.js)이 그릴 수 있는가.  legacy: 기존 세로 틀(tallFrame arche)로 그림
// kind: 정보 표시·꽃 등에 쓰는 기존 勢 이름(KINDS)
const CARDS = {
  A: { id: 'A', name: '구석 뿌리 + 대각 휩쓸기', anchor: 'corner', main: { dir: 'diag-up', reach: 0.75 }, counter: { p: 0.5, kind: 'leaves' },
       weight: 'text', void: 'under-sweep', edge: { cut: 0.35, touch: 0.3, free: 0.35 }, text: 'counter', textP: 1, hero: 0.85,
       rock: { none: 0.32, C1: 0.45, C2: 0.23 }, formats: ['tall', 'album', 'wide'], ready: true, kind: 'sweep' },
  B: { id: 'B', name: '옆에서 들어온 바위 + 맞은편 잎', anchor: 'side-rock', main: { dir: 'sweep', reach: 0.7 }, counter: { p: 0.55, kind: 'clump' },
       weight: 'text', void: 'opposite-low', edge: { cut: 1 }, text: 'counter', textP: 1, hero: 0.6,
       rock: { A1: 0.23, A2: 0.32 }, needRock: true, formats: ['tall'], ready: true, kind: 'rise' },
  C: { id: 'C', name: '현애: 위에서 쏟아짐', anchor: 'top', main: { dir: 'fall', reach: 0.6 }, counter: { p: 0.6, kind: 'clump' },
       weight: 'clump', void: 'bottom', edge: { cut: 1 }, text: 'column', textP: 1, hero: 0.5,
       rock: { E: 1 }, needRock: true, formats: ['tall'], ready: true, kind: 'hang' },
  D: { id: 'D', name: '지그재그 계단', anchor: 'stack', main: { dir: 'zigzag', reach: 0.5 }, counter: null,
       weight: 'text', void: 'side', edge: { free: 1 }, text: 'top', textP: 1, hero: 0,
       rock: { none: 1 }, formats: ['tall'], ready: true, legacy: 'zigzag', kind: 'rise' },
  E: { id: 'E', name: '중앙 기둥 바위', anchor: 'center-column', main: { dir: 'rise', reach: 0.5 }, counter: { p: 1, kind: 'clump' },
       weight: 'clump', void: 'side', edge: { free: 1 }, text: 'column', textP: 1, hero: 0.3,
       rock: { B: 1 }, needRock: true, formats: ['tall'], ready: true, kind: 'pair' },
  F: { id: 'F', name: '낮은 띠 + 큰 하늘', anchor: 'low-band', main: { dir: 'sweep', reach: 0.7 }, counter: { p: 0.5, kind: 'clump' },
       weight: 'text', void: 'sky', edge: { cut: 0.5, free: 0.5 }, text: 'block', textP: 1, hero: 0.5,
       rock: { none: 0.35, C2: 0.44, C1: 0.21 }, formats: ['tall', 'album', 'wide'], ready: true, kind: 'sweep' },
  G: { id: 'G', name: '긴 잎이 활처럼 덮음', anchor: 'side', main: { dir: 'arch', reach: 0.7 }, counter: { p: 0.3, kind: 'leaves' },
       weight: 'text', void: 'under-arch', edge: { free: 0.6, cut: 0.4 }, text: 'column', textP: 1, hero: 1,
       rock: { none: 0.5, C1: 0.5 }, formats: ['tall', 'album', 'wide'], ready: true, kind: 'rise' },
  H: { id: 'H', name: '글씨와 반분', anchor: 'lower-half', main: { dir: 'diag-up', reach: 0.7 }, counter: { p: 0.5, kind: 'clump' },
       weight: 'text', void: 'none', edge: { cut: 0.4, free: 0.6 }, text: 'block', textP: 1.3, hero: 0.6,
       rock: { none: 0.4, C1: 0.4, C2: 0.2 }, formats: ['tall', 'album', 'wide'], ready: true, kind: 'rise' },
  I: { id: 'I', name: '글씨 속의 난', anchor: 'embedded', main: { dir: 'diag-up', reach: 0.4 }, counter: null,
       weight: 'text', void: 'none', edge: { free: 1 }, text: 'field', textP: 2, hero: 0,
       rock: { none: 1 }, formats: ['tall', 'album'], ready: true, kind: 'rise' },
  J: { id: 'J', name: '가운데 한 포기 부채꼴', anchor: 'center-bottom', main: { dir: 'fan', reach: 0.45 }, counter: { p: 1, kind: 'leaves' },
       weight: 'seal', void: 'top', edge: { free: 1 }, text: 'top', textP: 0.4, hero: 0,
       rock: { none: 0.3, C1: 0.53, C2: 0.17 }, formats: ['tall', 'album', 'wide'], ready: true, kind: 'rise' },
  K: { id: 'K', name: '두 포기의 대화', anchor: 'two-sides', main: { dir: 'facing', reach: 0.6 }, counter: { p: 1, kind: 'clump' },
       weight: 'clump', void: 'between', edge: { free: 0.6, cut: 0.4 }, text: 'top', textP: 1, hero: 0.3,
       rock: { none: 0.65, C1: 0.35 }, formats: ['tall', 'album', 'wide'], ready: true, kind: 'sweep' },
  // 석란 카드 (rocks2): N 가운데 큰 바위(원형 D, 앞뒤 포기), S 다단 석란 묶음(R7: 긴 띠·기둥·사선 벽에 포기 2~3단)
  N: { id: 'N', name: '가운데 큰 바위 + 앞뒤 포기', anchor: 'center-rock', main: { dir: 'rise', reach: 0.5 }, counter: { p: 1, kind: 'clump' },
       weight: 'rock', void: 'top', edge: { free: 1 }, text: 'top', textP: 1, hero: 0.4,
       rock: { D: 1 }, needRock: true, formats: ['tall', 'album', 'wide'], ready: true, kind: 'pair' },
  S: { id: 'S', name: '다단 석란 (층층 턱)', anchor: 'stack-rock', main: { dir: 'cascade', reach: 0.55 }, counter: { p: 1, kind: 'clump' },
       weight: 'text', void: 'side', edge: { cut: 1 }, text: 'column', textP: 1, hero: 0.3,
       rock: { A2: 0.33, B: 0.29, F: 0.38 }, needRock: true, tiers: true, formats: ['tall'], ready: true, kind: 'pair' },
  L: { id: 'L', name: '연속 병풍·두루마리', anchor: 'series', main: { dir: 'ridge', reach: 1 }, counter: null,
       weight: 'rock', void: 'none', edge: { cut: 1 }, text: 'column', textP: 1, hero: 0,
       rock: { cut: 1 }, formats: [], ready: false, kind: 'pair' },          // 여러 폭 세트는 만들지 않음(사용자 결정 U2)
  M: { id: 'M', name: '선면(부채)', anchor: 'fan-arc', main: { dir: 'arc', reach: 0.8 }, counter: null,
       weight: 'text', void: 'none', edge: { free: 1 }, text: 'row', textP: 1, hero: 0.3,
       rock: { none: 1 }, formats: [], ready: false, kind: 'sweep' },        // 부채 화폭이 아직 없음
};

// ───────────────────────── 석란 원형 (rocks2 DECISION 1.5, K5_comp·round_K5 재집계 43작품) ─────────────────────────
// 원형 → Rock.build 의 kind + spec.form.shape (compose.js 가 실제 상자·foot·tail 을 정함)
// tall: 0.45H 이상 큰 바위가 되는 원형인가 (바위 비율의 절반 목표를 셀 때)
const ARCH = {
  A1: { name: '짧은 다리 (측면 돌출, 공중에서 끝남)', kind: 'edge', shape: 'bridge', flat: false, big: false },
  A2: { name: '긴 띠 (아래 잘림, 턱 2~3단)', kind: 'edge', shape: 'band', flat: false, big: true },
  B:  { name: '기둥·입석', kind: 'standing', shape: 'columns|headstem', flat: false, big: true },
  C1: { name: '난 곁 낮은 돌', kind: 'low', shape: 'lowmass', flat: true, big: false },
  C2: { name: '바닥 띠·비탈', kind: 'low', shape: 'lowmass', flat: true, big: false },
  D:  { name: '가운데 큰 바위', kind: 'standing', shape: 'lowmass|headstem|columns', flat: true, big: true },
  E:  { name: '매달림', kind: 'top|ledge', shape: 'hang', flat: false, big: false },
  F:  { name: '사선 능선', kind: 'edge', shape: 'band', flat: false, big: true },
};

// ───────────────────────── 영역 ─────────────────────────
// 축 커널: 영역 안의 숨은 값 두 개(d: 밀도·무게, v: 기세·빠르기)를 먼저 뽑고, 모든 축을 그 둘의 함수로 정함.
//   값 = lo + (hi − lo) × clamp01(0.5 + cd·(d − 0.5) + cv·(v − 0.5) + sd·잡음)
//   [lo, hi, cd, cv, sd, int?]  — 잎 수·굵기·먹·속도·화제 크기를 따로 뽑지 않아 어느 화가도 안 그린 조합을 피함
// ready: 렌더러(계획·문법·붓 층)가 이 영역을 그릴 수 있는가. 아니면 비중 0.
const REGIONS = {
  default: { key: 'default', name: '기존' },
  R1: {
    // 화보·교본형: 잎 10~15, 고른 아치, 느리고 고른 붓, 농담 두 가지, 땅선·작은 돌, 화제는 없거나 인장만 (강국충 화란도책, 묵란화첩 등)
    key: 'R1', name: '고르게 휜 단정한 포기', ready: true, paper: 'silk', baseStyle: { ming: 1, seokpa: 1 },
    formatW: { tall: 0.42, album: 0.48, wide: 0.1 },                  // 화폭 자동 비율 (사용자 2026-11-29: 전체 세로 56 / 가로 화첩 33 / 가로 족자 11 에 맞춤). 교본 화보는 화첩이 많음
    cards: { J: 2.6, A: 1.2, N: 2.2, S: 1.2, E: 0.6 },                // 화보·중국 화첩 쪽: C1 이 주력(J·A), 가운데 큰 바위 N
    hand: {
      count: [10, 15, 1.0, 0, 0.15, 1], len: [0.85, 1.05, -0.3, 0.2, 0.15], width: [0.85, 1.1, 0.4, 0, 0.15],
      widthVar: [0.45, 0.7, 0, 0.2, 0.2], tip: [0.1, 0.25, 0, 0, 0.2], turns: [1, 2, 0, 0.3, 0.3, 1],
      arch: [1.0, 1.4, 0, 0.3, 0.15], droop: [0.4, 0.7, 0.3, 0, 0.2], kink: [0, 0.08, 0, 0, 0.3],
      ink: [0.85, 1.0, 0.4, 0, 0.15], dry: [0.15, 0.35, 0, 0.4, 0.15], sub: [0.35, 0.6, 0.6, 0, 0.2],
      inkMode: 'two', flower: 'auto',
    },
    grammar: { parts: { fan: 1 }, hero: 0.15, heroN: [1, 1] },
    brush: { deplete: [0.25, 0.45, 0, 0.3, 0.15], dip: [6, 9, 0.4, 0, 0.2, 1], press: [0.4, 0.55, 0.3, 0, 0.15],
             speed: [0.25, 0.45, 0, 1.0, 0.15], darkWins: true, rock: true, wet: 0 },
    text: { prob: 0.35, script: { kai: 0.8, flow: 0.2 }, size: [0.026, 0.04, 0.2, 0.2, 0.3], flow: [0.3, 0.55, 0, 0.6, 0.2], sealVary: [0.1, 0.35, 0, 0.5, 0.2] },
    cover: [0.08, 0.24],
    maxCross: [3, 6], guestTone: [0.6, 0.8],
  },
  R2: {
    key: 'R2', name: '긴 호의 성근 포기', ready: true, paper: 'silk', baseStyle: { chusa: 1, unmi: 1 },
    formatW: { tall: 0.55, album: 0.3, wide: 0.15 },
    cards: { A: 2.6, G: 1.6, F: 1, B: 3.4, S: 2, E: 0.8 },           // 호환 카드(합이 COUPLE 몫을 나눠 가짐). 조선 말 쪽: B(A1 짧은 다리)
    hand: {
      count: [5, 10, 1.0, 0, 0.15, 1], len: [1.05, 1.35, -0.6, 0.3, 0.15], width: [0.75, 1.05, 0.5, -0.3, 0.15],
      widthVar: [0.55, 0.9, 0, 0.4, 0.2], tip: [0.0, 0.15, 0, -0.5, 0.2], turns: [1, 2, 0, 0.6, 0.3, 1],
      arch: [0.85, 1.3, -0.3, 0.5, 0.2], droop: [0.3, 0.6, 0.3, -0.2, 0.2], kink: [0, 0.1, 0, 0, 0.3],
      ink: [0.8, 0.95, 0.4, -0.2, 0.15], dry: [0.3, 0.55, -0.2, 0.8, 0.15], sub: [0.3, 0.55, 0.6, 0, 0.2],
      inkMode: 'two', flower: 'auto',
    },
    grammar: { parts: { fan: 1 }, hero: 0.85, heroN: [1, 2] },
    // 붓 층 제안(layers/brush.md) 중심: deplete 0.5, dip 6, press 0.35, speed 0.7, wet 0
    brush: { deplete: [0.4, 0.6, -0.2, 0.6, 0.15], dip: [5, 7, 0.6, 0, 0.2, 1], press: [0.28, 0.42, 0.4, -0.3, 0.15],
             speed: [0.6, 0.8, 0, 1.0, 0.15], darkWins: true, rock: true, wet: 0 },
    text: { prob: 0.8, script: { kai: 0.55, flow: 0.45 }, size: [0.026, 0.056, 0.2, 0.15, 0.55],   // 화제 크기: 작게~크게 고루 (사용자 2026-11-27)
            flow: [0.4, 0.75, 0, 0.8, 0.2], sealVary: [0.2, 0.45, 0, 0.5, 0.2] },
    cover: [0.05, 0.26],                                   // 먹이 닿은 칸 비율(32×32)의 목표 범위 (여백은 크게~보통으로 고루)
    maxCross: [2, 4], guestTone: [0.6, 0.8],
  },
  R3: {
    // 잎 3~7가닥, 꺾이고 도는 획, 비수(굵기 부풂)가 셈, 화제가 무거움 (추사 불이선란·난맹첩 2, 김옥균 등)
    key: 'R3', name: '꺾인 잎 몇 가닥', ready: true, paper: 'paper', baseStyle: { chusa: 1 },
    formatW: { tall: 0.45, album: 0.45, wide: 0.1 },                  // 난맹첩 같은 화첩
    cards: { A: 2, H: 1.8, I: 1, B: 2.2, N: 1.6, S: 1.4 },
    hand: {
      count: [3, 7, 1.0, 0, 0.2, 1], len: [0.85, 1.15, -0.3, 0.3, 0.2], width: [0.95, 1.35, 0.4, 0.2, 0.15],
      widthVar: [0.8, 1.0, 0, 0.3, 0.2], tip: [0.15, 0.4, 0, 0.4, 0.2], turns: [2, 3, 0, 0.6, 0.3, 1],
      arch: [0.5, 0.95, 0, -0.3, 0.25], droop: [0.2, 0.5, 0.2, 0, 0.2], kink: [0.45, 0.85, 0, 0.5, 0.25],
      ink: [0.9, 1.1, 0.5, 0, 0.15], dry: [0.45, 0.75, -0.2, 0.8, 0.15], sub: [0.2, 0.45, 0.6, 0, 0.2],
      inkMode: 'two', flower: 'auto',
    },
    grammar: { parts: { fan: 1 }, hero: 0.4, heroN: [1, 1] },
    brush: { deplete: [0.5, 0.75, 0, 0.5, 0.15], dip: [3, 5, 0.5, 0, 0.2, 1], press: [0.55, 0.8, 0.4, 0.2, 0.15],
             speed: [0.55, 0.85, 0, 1.0, 0.15], darkWins: true, rock: true, wet: [0, 0.15, 0.4, -0.3, 0.2] },
    text: { prob: 1, script: { flow: 0.6, kai: 0.4 }, size: [0.042, 0.07, 0.3, 0.3, 0.45], flow: [0.45, 0.85, 0, 0.8, 0.2], sealVary: [0.3, 0.7, 0, 0.5, 0.2] },
    cover: [0.05, 0.2],
    maxCross: [1, 4], guestTone: [0.6, 0.85],
  },
  R4: {
    key: 'R4', name: '검고 넓은 잎 덤불', ready: true, paper: 'paper', baseStyle: { seokpa: 1 },
    formatW: { tall: 0.6, album: 0.32, wide: 0.08 },
    cards: { A: 1.4, H: 0.8, B: 2.8, E: 1.2, S: 2, N: 0.6 },                // 석파 쪽(조선 말): A1 짧은 다리·기둥·다단
    hand: {
      // 문법 층 요청(layers/grammar.md): 잎 15~20, 굵기 2.0~2.4, 비수 ~0.5, 끝 ~0.3 / 붓 층 제안 굵기 1.6~2.2 → 1.9~2.3. 덩이면 cl.nLeaves 18~30
      count: [15, 20, 1.0, 0, 0.12, 1], len: [0.95, 1.2, -0.4, 0.2, 0.15], width: [1.9, 2.3, -0.3, 0.3, 0.15],
      widthVar: [0.42, 0.6, 0, 0.3, 0.2], tip: [0.22, 0.38, 0, -0.4, 0.2], turns: [1, 2, 0, 0.5, 0.3, 1],
      arch: [0.7, 1.1, 0, 0.4, 0.2], droop: [0.35, 0.7, 0.4, 0, 0.2], kink: [0.05, 0.2, 0, 0.3, 0.3],
      ink: [1.0, 1.2, 0.5, 0, 0.15], dry: [0.2, 0.45, -0.3, 0.8, 0.15], sub: [0.45, 0.75, 0.6, 0, 0.2],
      inkMode: 'two', flower: 'auto',
    },
    grammar: { parts: { fan: 0.75, mass: 0.25 }, hero: 0.6, heroN: [1, 2], massLeaves: [18, 30], massWidth: 2.0 },
    // 붓 층 제안 중심: deplete 0.7, dip 4, press 0.8, speed 0.4, wet 0.3
    brush: { deplete: [0.6, 0.8, -0.3, 0.5, 0.15], dip: [3, 5, 0.6, 0, 0.2, 1], press: [0.72, 0.88, 0.5, 0, 0.15],
             speed: [0.32, 0.5, 0, 1.0, 0.15], darkWins: true, rock: true, wet: [0.2, 0.4, 0.5, -0.3, 0.2] },
    text: { prob: 0.95, script: { flow: 0.85, kai: 0.15 }, size: [0.045, 0.065, 0.5, 0.4, 0.2], flow: [0.6, 0.95, 0.2, 0.7, 0.2], sealVary: [0.45, 0.8, 0, 0.5, 0.2] },
    cover: [0.16, 0.4],
    maxCross: [8, 14], guestTone: [0.75, 0.92],
  },
  R5: {
    // 잎 30~80 의 가늘고 옅은 잎이 층을 이룬 덩이 실루엣 (십곡병 36550223, 傳김정희 36549384, 36558132_10, 李方膺 兰草, 36555113, 郑燮 兰石轴, 孫克弘 懈谷清芬)
    // 주 포기는 문법 층 덩이(mass, cl.nLeaves 30~80). 손님 포기는 같은 손의 가는 부채(잎 수는 count 로).
    // 판형: 예시 가운데 세로(십곡병·李方膺·36555113·郑燮), 화첩(36549384), 가로(두루마리 조각 36558132_10·孫克弘) → 세로 위주
    // 바위: 십곡병처럼 바위와 함께면 석란 카드(S·B·E)를 그대로 쓰고 덩이가 바위 자리에 앉음
    key: 'R5', name: '가는 담묵 잎의 무성한 덩이', ready: true, paper: 'paper', baseStyle: { ming: 1, unmi: 1 },
    formatW: { tall: 0.6, album: 0.22, wide: 0.18 },
    cards: { A: 2, F: 1.6, H: 1, J: 0.8, S: 1.2, B: 0.8, E: 0.6 },
    hand: {
      count: [12, 18, 1.0, 0, 0.15, 1], len: [0.9, 1.15, -0.2, 0.3, 0.15], width: [0.65, 0.9, 0.4, -0.2, 0.15],
      widthVar: [0.3, 0.55, 0, 0.3, 0.2], tip: [0.15, 0.35, 0, 0.3, 0.2], turns: [0, 1, 0, 0.5, 0.3, 1],
      arch: [0.85, 1.3, 0, 0.4, 0.2], droop: [0.45, 0.85, 0.3, 0.2, 0.2], kink: [0, 0.06, 0, 0.3, 0.3],
      ink: [0.68, 0.88, 0.4, 0, 0.15], dry: [0.2, 0.45, 0, 0.6, 0.15], sub: [0.5, 0.8, 0.5, 0, 0.2],
      inkMode: { two: 0.75, pale: 0.25 }, flower: 'auto',             // 담묵 지배(李方膺·1826) 25%, 앞 농묵 + 뒤 담묵 층 75%
    },
    grammar: { parts: { mass: 1 }, hero: 0.3, heroN: [1, 1], massLeaves: [30, 80], massForm: 'lush' },   // massForm: grammar.js massLush (한 뿌리 분수, 짙은 속·옅은 바깥)
    brush: { deplete: [0.4, 0.6, 0, 0.4, 0.15], dip: [6, 10, 0.4, 0, 0.2, 1], press: [0.25, 0.4, 0.4, 0, 0.15],
             speed: [0.4, 0.7, 0, 1.0, 0.15], darkWins: true, rock: true, wet: [0, 0.15, 0.3, -0.3, 0.2] },
    text: { prob: 0.8, script: { flow: 0.6, kai: 0.4 }, size: [0.026, 0.045, 0.2, 0.2, 0.4], flow: [0.4, 0.75, 0, 0.8, 0.2], sealVary: [0.2, 0.5, 0, 0.5, 0.2] },
    cover: [0.12, 0.35],
    maxCross: [6, 14], guestTone: [0.55, 0.8],
  },
  R6: {
    // 모든 잎이 한쪽으로 쏠린 이어진 띠, 포기 경계가 흐림 (문법 층 바람 띠 wind)
    key: 'R6', name: '바람에 쏠린 띠와 풀밭', ready: true, paper: 'silk', baseStyle: { unmi: 1, chusa: 1 },
    formatW: { tall: 0.5, album: 0.35, wide: 0.15 },
    cards: { A: 1, F: 1.6, K: 0.8, S: 2.2, N: 1.4 },
    hand: {
      count: [12, 22, 1.0, 0, 0.15, 1], len: [0.9, 1.2, -0.2, 0.4, 0.15], width: [0.6, 0.9, 0.3, -0.2, 0.15],
      widthVar: [0.5, 0.8, 0, 0.3, 0.2], tip: [0.15, 0.35, 0, 0.4, 0.2], turns: [1, 2, 0, 0.5, 0.3, 1],
      arch: [1.1, 1.6, 0, 0.5, 0.2], droop: [0.5, 0.9, 0.2, 0.3, 0.2], kink: [0, 0.12, 0, 0.3, 0.3],
      ink: [0.75, 0.95, 0.4, 0, 0.15], dry: [0.3, 0.6, 0, 0.7, 0.15], sub: [0.3, 0.55, 0.6, 0, 0.2],
      inkMode: 'two', flower: 'auto',
    },
    grammar: { parts: { wind: 0.8, fan: 0.2 }, hero: 0.3, heroN: [1, 1] },
    brush: { deplete: [0.4, 0.6, 0, 0.5, 0.15], dip: [5, 8, 0.5, 0, 0.2, 1], press: [0.3, 0.45, 0.4, 0, 0.15],
             speed: [0.6, 0.85, 0, 1.0, 0.15], darkWins: true, rock: true, wet: 0 },
    text: { prob: 0.75, script: { kai: 0.5, flow: 0.5 }, size: [0.028, 0.05, 0.2, 0.2, 0.45], flow: [0.4, 0.75, 0, 0.8, 0.2], sealVary: [0.2, 0.5, 0, 0.5, 0.2] },
    cover: [0.1, 0.3],
    maxCross: [4, 10], guestTone: [0.6, 0.8],
  },
  R7: {
    // 세로 폭, 테두리 절벽·기둥 바위에 포기 2~3단, 화제는 옆 기둥 (석파 병풍 CMA 2015.138·2001.72·153003, 김응원 LACMA·144833·225515, 1826, 1846, 36556759)
    // 카드: S(다단, A2·B·F) 주력, B(옆 바위: A2, A1 소량), E(기둥: B), C(현애: E). 원형 몫 ≈ B 32% · A2 28% · F 16% · E 14% · A1 10% (호환 70% 안에서)
    // 손: 석파 병풍의 보통 굵기 잎, 포기당 10~16(바위 무성함 규칙이 주 포기를 1.3~1.6배), 끝이 처지고 빠른 마른 붓, 농담 두 가지
    key: 'R7', name: '바위 기둥·절벽에 층층이 붙은 포기', ready: true, paper: 'silk', baseStyle: { seokpa: 2, unmi: 1 }, formats: ['tall'],
    cards: { S: 3, B: 1.6, E: 1.4, C: 1 }, couple: 0.88,              // 바위 기둥·절벽이 이 영역의 정의라 호환 카드 몫을 88%로(나머지 12%는 다른 카드)
    hand: {
      count: [12, 18, 1.0, 0, 0.15, 1], len: [0.95, 1.2, -0.3, 0.3, 0.15], width: [0.8, 1.05, 0.4, -0.2, 0.15],
      widthVar: [0.55, 0.85, 0, 0.3, 0.2], tip: [0.05, 0.25, 0, 0.3, 0.2], turns: [1, 2, 0, 0.5, 0.3, 1],
      arch: [0.95, 1.35, 0, 0.4, 0.2], droop: [0.45, 0.8, 0.3, 0.2, 0.2], kink: [0, 0.1, 0, 0.3, 0.3],
      ink: [0.82, 1.0, 0.4, 0, 0.15], dry: [0.3, 0.55, 0, 0.7, 0.15], sub: [0.35, 0.6, 0.6, 0, 0.2],
      inkMode: 'two', flower: 'auto',
    },
    grammar: { parts: { fan: 1 }, hero: 0.35, heroN: [1, 1] },
    brush: { deplete: [0.45, 0.65, 0, 0.5, 0.15], dip: [5, 8, 0.5, 0, 0.2, 1], press: [0.35, 0.5, 0.4, 0, 0.15],
             speed: [0.55, 0.8, 0, 1.0, 0.15], darkWins: true, rock: true, wet: 0 },
    text: { prob: 0.85, script: { flow: 0.7, kai: 0.3 }, size: [0.028, 0.048, 0.2, 0.2, 0.4], flow: [0.45, 0.8, 0, 0.8, 0.2], sealVary: [0.2, 0.5, 0, 0.5, 0.2] },
    cover: [0.1, 0.3],
    maxCross: [4, 9], guestTone: [0.6, 0.85],
  },
  R8: {
    // 작은 포기 3~6개가 지그재그·계단으로 흩어지고 여백이 큼 (문법 층 흩은 포기 scatter)
    key: 'R8', name: '흩어진 작은 포기들의 리듬', ready: true, paper: 'silk', baseStyle: { chusa: 1, unmi: 1 },
    formatW: { tall: 0.5, album: 0.35, wide: 0.15 },
    cards: { D: 2.6, F: 1, S: 3, C: 0.8, N: 1.2 },
    hand: {
      count: [3, 6, 1.0, 0, 0.15, 1], len: [0.6, 0.85, -0.2, 0.2, 0.15], width: [0.65, 0.95, 0.3, 0, 0.15],
      widthVar: [0.5, 0.8, 0, 0.3, 0.2], tip: [0.1, 0.3, 0, 0.3, 0.2], turns: [1, 2, 0, 0.4, 0.3, 1],
      arch: [0.8, 1.3, 0, 0.4, 0.2], droop: [0.3, 0.6, 0.2, 0, 0.2], kink: [0, 0.12, 0, 0.3, 0.3],
      ink: [0.8, 1.0, 0.4, 0, 0.15], dry: [0.25, 0.5, 0, 0.6, 0.15], sub: [0.3, 0.55, 0.6, 0, 0.2],
      inkMode: 'two', flower: 'auto',
    },
    grammar: { parts: { scatter: 0.85, fan: 0.15 }, hero: 0, heroN: [1, 1] },
    brush: { deplete: [0.35, 0.55, 0, 0.4, 0.15], dip: [4, 7, 0.5, 0, 0.2, 1], press: [0.3, 0.5, 0.4, 0, 0.15],
             speed: [0.45, 0.75, 0, 1.0, 0.15], darkWins: true, rock: true, wet: 0 },
    text: { prob: 0.8, script: { kai: 0.55, flow: 0.45 }, size: [0.026, 0.045, 0.2, 0.2, 0.45], flow: [0.35, 0.7, 0, 0.8, 0.2], sealVary: [0.2, 0.5, 0, 0.5, 0.2] },
    cover: [0.05, 0.18],
    maxCross: [1, 3], guestTone: [0.6, 0.85],
  },
  R9: {
    // 젖은 먹 대사의: 짙고 큰 덩이 바위(D·B·낮은 덩이), 굵고 적은 젖은 잎, 큰 꽃, 큰 행초 (徐渭 兰香图, 八大 兰石, 董寿平 兰花, 刘力上 兰石图,
    // 허련 140262, 187287_02~04, 39577_02). 번짐 시뮬레이션은 없음(사용자: 필묵에 더 공들이지 않음) → 기존 wet·pool·선지 1차 번짐 + 바위 heavy 변형으로만.
    // 판형: 예시 9폭 가운데 세로 7(1.5~2.9), 가로 2(董寿平 兰花 0.66, 39577_02 0.67). 화첩은 없지만 가로와 가까운 꼴로 조금
    key: 'R9', name: '젖은 먹의 굵고 대담한 붓', ready: true, paper: 'paper', baseStyle: { chusa: 1, unmi: 1 },
    formatW: { tall: 0.72, album: 0.12, wide: 0.16 },                  // 화폭 '자동'일 때만 (세로를 고정하면 세로)
    cards: { N: 2.6, E: 1.4, B: 1.2, F: 1.8, H: 1.4, A: 0.8 }, couple: 0.85,   // 가운데 큰 바위 N(D)·기둥 E(B)·옆 바위 B, 낮은 덩이 띠 F(187287), 글씨 반분 H
    archTilt: { none: 0.35, C2: 1.4, D: 1.3, C1: 0.6 },              // 바위 없는 폭과 작은 곁돌을 줄이고 낮은 덩이(C2)·가운데 큰 바위(D) 쪽으로
    hand: {
      count: [5, 10, 1.0, 0, 0.15, 1], len: [0.95, 1.25, -0.3, 0.3, 0.15], width: [1.7, 2.3, 0.5, 0, 0.15],
      widthVar: [0.5, 0.8, 0, 0.3, 0.2], tip: [0.2, 0.4, 0.3, -0.3, 0.2], turns: [1, 2, 0, 0.5, 0.3, 1],
      arch: [0.75, 1.15, 0, 0.4, 0.2], droop: [0.4, 0.8, 0.4, 0, 0.2], kink: [0.05, 0.2, 0, 0.4, 0.3],
      ink: [1.05, 1.25, 0.5, 0, 0.15], dry: [0.04, 0.18, -0.3, 0.5, 0.2], sub: [0.45, 0.7, 0.5, 0, 0.2],
      inkMode: 'two', flower: { chusa: 0.55, min: 0.45 },              // 큰 꽃: 추사식 춘란(0.15~0.22) 또는 운미식(0.06~0.14)
    },
    grammar: { parts: { fan: 0.85, mass: 0.15 }, hero: 0.5, heroN: [1, 2], massLeaves: [12, 18], massWidth: 1.8 },
    // 젖은 먹: wet 0.55~0.85 (0.5 넘으면 무거운 모드, 사용자 결정 U3), 느리고 눌러 긋고, 적게 마름. 바위도 같은 붓(rock)
    brush: { deplete: [0.25, 0.45, 0.3, 0.3, 0.15], dip: [3, 5, 0.5, 0, 0.2, 1], press: [0.72, 0.92, 0.5, 0, 0.15],
             speed: [0.2, 0.45, 0, 1.0, 0.15], darkWins: true, rock: true, wet: [0.55, 0.85, 0.5, -0.3, 0.2], blot: [0.5, 0.9, 0.6, 0, 0.2] },
    text: { prob: 0.85, script: { flow: 0.75, kai: 0.25 }, size: [0.05, 0.075, 0.4, 0.3, 0.3], flow: [0.55, 0.9, 0.2, 0.7, 0.2], sealVary: [0.4, 0.8, 0, 0.5, 0.2] },
    cover: [0.14, 0.4],
    maxCross: [3, 8], guestTone: [0.65, 0.88],
  },
  R10: {
    // 근현대 빠른 사의 포기: 잎 7~20, 빠른 붓(한 획 안에서 먹이 줄고 끝이 갈라짐), 흐트러진 춘란 송이, 바위는 적거나 낮은 비탈,
    // 큰 행초 화제 (白蕉 幽兰图2·3·兰花5·幽兰3, 董寿平 墨兰, 刘力上 兰花蝴蝶, 吴小道 兰石). 白蕉의 성근 회색 포기를 중심에 둠(사용자 요청)
    // 판형: 예시 7폭 가운데 화첩 4(0.78~1.11 → 1.2 화첩), 가로 2, 세로 1
    key: 'R10', name: '빠른 붓의 성긴 포기', ready: true, paper: 'paper', baseStyle: { unmi: 1, chusa: 1 },
    formatW: { album: 0.7, wide: 0.12, tall: 0.18 },
    cards: { A: 2.4, G: 1.4, H: 1.8, J: 1.2, F: 1.2, K: 0.6 }, couple: 0.88,   // 큰 바위 카드(N·E·B·S)가 30% 몫으로 끼지 않게. 대각 휩쓸기·아치, 글씨와 반분(白蕉 큰 화제), 표본형(兰花5), 낮은 비탈(幽兰图2)
    archTilt: { none: 2.2, C2: 1.3, C1: 0.8, D: 0.35, B: 0.3, A1: 0.4, A2: 0.4, E: 0.4, F: 0.4 },   // 바위는 적게, 있으면 낮은 비탈
    hand: {
      // 시트 v1: 잎이 실처럼 가늘고 포기가 작았음 → 굵기 0.7~1.05 → 1.0~1.4, 길이 조금 늘림 (白蕉 잎은 중간 굵기 회색 리본)
      count: [8, 18, 1.0, 0, 0.15, 1], len: [1.05, 1.4, -0.4, 0.3, 0.15], width: [1.0, 1.4, 0.5, -0.2, 0.15],
      widthVar: [0.65, 0.95, 0, 0.4, 0.2], tip: [0.0, 0.12, 0, -0.5, 0.2], turns: [1, 3, 0, 0.6, 0.3, 1],
      arch: [0.9, 1.4, 0, 0.5, 0.2], droop: [0.3, 0.65, 0.3, 0, 0.2], kink: [0.1, 0.35, 0, 0.5, 0.3],
      ink: [0.72, 0.95, 0.5, 0, 0.15], dry: [0.5, 0.85, -0.2, 0.7, 0.15], sub: [0.3, 0.55, 0.5, 0, 0.2],
      inkMode: 'two', flower: { chusa: 0.5, qgz: 0.35, sun: 0.15 },    // 흐트러진 춘란 한 송이씩(추사식 큰 송이·강국충식 varyPose·손극홍식). v1 은 꽃이 너무 작아 추사식을 늘림
    },
    grammar: { parts: { fan: 0.88, wind: 0.12 }, hero: 0.85, heroN: [1, 2] },
    // 빠른 붓: speed 0.75~0.95, 먹 소진 크게(한 번 적셔 여러 잎 → 뒤 잎일수록 옅고 마름), 가볍게 누름, 마른 먹
    brush: { deplete: [0.6, 0.85, -0.2, 0.5, 0.15], dip: [3, 6, 0.5, 0, 0.2, 1], press: [0.3, 0.55, 0.4, 0, 0.15],
             speed: [0.75, 0.95, 0, 1.0, 0.15], darkWins: true, rock: true, wet: [0, 0.2, 0.4, -0.4, 0.2] },
    // 화제: 白蕉·董寿平은 큰 행초 몇 줄. v1 은 작은 글자가 길게 → 크게(0.045~0.075)
    text: { prob: 0.9, script: { flow: 0.85, kai: 0.15 }, size: [0.045, 0.075, 0.2, 0.3, 0.45], flow: [0.65, 0.95, 0, 0.8, 0.2], sealVary: [0.3, 0.7, 0, 0.5, 0.2] },
    cover: [0.06, 0.24],
    maxCross: [3, 9], guestTone: [0.55, 0.8],
  },
};
const ORDER = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10'];

// 영역 비중 (자동): 균등 × 취향 기울기 × 준비됨. LEGACY_COVERS 의 영역은 'default' 로 모음
//  fmt: 화폭을 따로 골랐으면(auto 아님) 베이즈 역산 P(양식|화폭) ∝ P(양식)·P(화폭|양식) (사용자 2026-11-29).
//       P(화폭|양식) = formatDist (formatWeights 를 합 1로). R7 은 세로만이라 가로·화첩에서는 0.
const R7_SHARE = 0.15;
function weights(fmt, rockOn = true) {
  const w = { default: 0 };
  for (const k of ORDER) {
    const tw = tasteW(k);
    if (REGIONS[k].ready) w[k] = tw;
    else if (LEGACY_COVERS.includes(k)) w.default += tw;
  }
  // 사용자 2026-11-29: 자동에서 석란 다단(R7) 비중 15% 고정 (사전 확률)
  if (w.R7 > 0) { const rest = Object.keys(w).reduce((a, k) => a + (k === 'R7' ? 0 : w[k]), 0); w.R7 = rest * R7_SHARE / (1 - R7_SHARE); }
  if (fmt && fmt !== 'auto') {
    const f = fmt === 'scroll' ? 'wide' : fmt;                          // 옛 두루마리 = 가로
    for (const k of ORDER) if (w[k] > 0) w[k] *= formatDist(k, rockOn)[f] || 0;
  }
  return w;
}
// P(화폭|양식): formatWeights 를 합 1로. formatW 가 없으면 세로 1
function formatDist(key, rockOn = true) {
  const fw = formatWeights(key, rockOn) || { tall: 1 };
  const s = Object.values(fw).reduce((a, b) => a + b, 0), out = {};
  for (const f in fw) out[f] = fw[f] / s;
  return out;
}

// ───────────────────────── 뽑기 ─────────────────────────
const stream = (seed, name) => mulberry32(hashKey(seed, name));    // orchid.js 의 함수 (실행 시점에 있음)
const clamp01 = x => Math.min(1, Math.max(0, x));
const tri = r => (r() + r()) / 2;                                    // 가운데로 몰린 0..1
function pickKey(r, obj) {
  const ks = Object.keys(obj).filter(k => obj[k] > 0);
  let x = r() * ks.reduce((a, k) => a + obj[k], 0);
  for (const k of ks) { x -= obj[k]; if (x <= 0) return k; }
  return ks[ks.length - 1];
}
// 축 하나: [lo, hi, cd, cv, sd, int]
function axis(spec, lat, r) {
  if (!Array.isArray(spec)) return spec;
  const [lo, hi, cd = 0, cv = 0, sd = 0.15, int = 0] = spec;
  const z = (r() + r() + r()) / 1.5 - 1;                            // 대략 −1..1, 가운데로 몰림
  const u = clamp01(0.5 + cd * (lat.d - 0.5) + cv * (lat.v - 0.5) + sd * z);
  const x = lo + (hi - lo) * u;
  return int ? Math.round(x) : +x.toFixed(4);
}
function sampleObj(o, lat, r) {
  const out = {};
  // 배열은 축 커널, 문자열·수는 그대로, 객체 { 값: 무게 } 는 그 가운데 하나를 뽑음(R5 inkMode 등. 객체가 있을 때만 난수를 더 씀)
  for (const k in o) out[k] = o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? pickKey(r, o[k]) : axis(o[k], lat, r);
  return out;
}

// ───────────────────────── 고르는 축: 양식 · 바위 배치 · 난 배치 · 화폭 (A안, 사용자 2026-11-30) ─────────────────────────
// 예전 '구도'(카드 A~S)는 세로 큰 바위(A1·A2·B·D·E·F)에서 compose 가 stonePlan 으로 가 카드 설계를 무시해 이름과 그림이 어긋났음.
// 그래서 고르는 축을 그림 배치를 실제로 정하는 두 칸으로 나눔. 카드·원형 가중치 데이터(CARDS·ARCH·cardWeights·archWeights)는 그대로 씀.
//  바위 배치(src.rockLay): 원형 집합. 'auto' 는 양식에 맡김
//  난 배치(src.plant): 카드(바위 없거나 작을 때의 포기 배치) 또는 큰 바위에서의 포기 변형. 'auto' 는 바위·양식에 맡김
// 뽑기: 고른 것 C 에 대해 P(양식·화폭·카드·원형 | C) ∝ P(…)·1[C] (베이즈 역산, 화폭 고정에서 하던 것을 넓힘).
//  자동 모형(그대로)에서 뽑아 C 에 맞으면 받고(첫 시도 = 예전 줄기 그대로 → 모두 자동이면 예전과 같은 그림, 뽑힌 값을 고정해도 같은 그림),
//  아니면 새 줄기 'plan:region#t'… 로 다시 뽑음(최대 TRIES 번). 그래도 없으면 전체 표(table)에서 정확한 조건부 확률로 'plan:sel' 줄기.
//  거절 뽑기는 조건부 분포를 그대로 따르므로 두 경로 모두 같은 분포.
const BIG = ['A1', 'A2', 'B', 'D', 'E', 'F'];                         // 바위가 포기 자리를 정하는 원형 (compose.js makeCard 의 rockLed)
const ROCK_LAY = {
  none: ['none'], any: ['C1', 'C2', 'A1', 'A2', 'B', 'D', 'E', 'F'],
  C1: ['C1'], C2: ['C2'], A: ['A1', 'A2'], A1: ['A1'], A2: ['A2'], B: ['B'], D: ['D'], E: ['E'], F: ['F'],
};
const ROCK_LAY_ORDER = ['none', 'any', 'C1', 'C2', 'A', 'A1', 'A2', 'B', 'D', 'E', 'F'];
// 난 배치: 시험 함수 (c 카드, a 원형, f 화폭). 큰 바위 쪽은 바위가 자리를 정하므로 '바위 따라'(rock)와 그 안의 뜻 있는 변형만
//  S  층층 턱 포기(다단): compose stonePlan 의 단(tiers) 조건 = 세로 && (카드 S || 원형 A2·F). 카드 S 의 성격을 여기로 흡수
//  dfront·dboth 가운데 큰 바위(원형 D)의 앞뒤 포기 / 좌우로 뻗는 포기(plan:dboth, 세로만). 고르면 compose 에 lay.dbothForce 로 알림
const PLANT = {
  A: { test: c => c === 'A' }, G: { test: c => c === 'G' }, K: { test: c => c === 'K' }, F: { test: c => c === 'F' },
  D: { test: c => c === 'D' }, J: { test: c => c === 'J' }, H: { test: c => c === 'H' }, I: { test: c => c === 'I' },
  rock: { test: (c, a) => BIG.includes(a) },
  S: { test: (c, a, f) => f === 'tall' && BIG.includes(a) && (c === 'S' || a === 'A2' || a === 'F') },
  dfront: { test: (c, a) => a === 'D', dboth: false },
  dboth: { test: (c, a, f) => a === 'D' && f === 'tall', dboth: true },
};
const PLANT_ORDER = ['A', 'G', 'K', 'F', 'D', 'J', 'H', 'I', 'rock', 'S', 'dfront', 'dboth'];
const DBOTH_P = 0.3;                                                  // compose stonePlan: 세로 D 의 30% 가 좌우 포기 (표의 확률에만 씀)
const TRIES = 48;
// 옛 방식(예전 shape·pick 그대로)으로 그리는 경우: 옛 저장 파일을 그린 그대로 다시 열 때(src.selLegacy), 개발용 FORCE.card·arch
const legacyMode = src => !!(src && src.selLegacy) || !!(window.FORCE && (window.FORCE.card || window.FORCE.arch));
// 고른 것 → 제약. 예전 칸(rockMode·rock·card)도 읽음(새 칸이 'auto' 일 때만)
function cons(src) {
  src = src || {};
  const C = { region: src.region && src.region !== 'auto' ? src.region : null, format: null, arches: null, plant: null, card: null, dboth: null };
  if (src.format && src.format !== 'auto') C.format = src.format === 'scroll' ? 'wide' : src.format;
  if (src.rockLay && src.rockLay !== 'auto' && ROCK_LAY[src.rockLay]) C.arches = ROCK_LAY[src.rockLay];
  else if (src.rockMode === 'off' || (src.rockMode !== 'on' && src.rock === false)) C.arches = ['none'];
  else if (src.rockMode === 'on') C.arches = ROCK_LAY.any;
  if (src.plant && src.plant !== 'auto' && PLANT[src.plant]) { C.plant = src.plant; if (PLANT[src.plant].dboth != null) C.dboth = PLANT[src.plant].dboth; }
  if (src.card && src.card !== 'auto' && CARDS[src.card]) C.card = src.card;
  return C;
}
const isFree = C => !C.arches && !C.plant && !C.card;
function match(c, a, f, C, k) {
  if (C.region && k && k !== C.region) return false;
  if (C.format && f !== C.format) return false;
  if (C.arches && !C.arches.includes(a)) return false;
  if (C.card && c !== C.card) return false;
  if (C.plant && !PLANT[C.plant].test(c, a, f)) return false;
  return true;
}
// 자동 모형 전체 표: [양식, 화폭, 카드, 원형, 좌우 포기, 확률]. P(양식) = weights('auto'), P(화폭|양식) = formatDist,
//  P(카드|양식·화폭) = cardWeights, P(원형|카드·화폭·양식) = archWeights(+archTilt). 화면의 막힌 선택지·분포 보고에 씀
let TABLE = null;
function table() {
  if (TABLE) return TABLE;
  const rows = [], w = weights('auto'), ks = ORDER.filter(k => w[k] > 0), S = ks.reduce((a, k) => a + w[k], 0);
  for (const k of ks) {
    const fd = formatDist(k, true);
    for (const f in fd) if (fd[f] > 0) for (const r of rowsOf(k, f)) { r[5] *= w[k] / S * fd[f]; rows.push(r); }
  }
  return (TABLE = rows);
}
// 양식 k · 화폭 f 하나의 행 (확률은 그 안에서만): 양식·화폭을 둘 다 고정했을 때
function rowsOf(k, f) {
  const rows = [], cw = cardWeights(k, f, true), cs = Object.keys(cw).reduce((a, c) => a + (cw[c] > 0 ? cw[c] : 0), 0);
  for (const c in cw) {
    if (!(cw[c] > 0)) continue;
    const aw = archWeights(CARDS[c], f, true, (REGIONS[k] || {}).archTilt), as = Object.values(aw).reduce((a, b) => a + (b > 0 ? b : 0), 0);
    for (const a in aw) {
      if (!(aw[a] > 0)) continue;
      const p = cw[c] / cs * aw[a] / as;
      if (a === 'D' && f === 'tall') { rows.push([k, f, c, a, true, p * DBOTH_P]); rows.push([k, f, c, a, false, p * (1 - DBOTH_P)]); }
      else rows.push([k, f, c, a, false, p]);
    }
  }
  return rows;
}
const rowOk = (r, C) => match(r[2], r[3], r[1], C, r[0]) && (C.dboth == null || r[4] === C.dboth);
// 고른 것(src 모양: region·format·rockLay·plant·card·rockMode)에 맞는 표의 확률 합. 화면이 막을 선택지를 정할 때 (0 이면 그릴 수 없음)
function mass(src) { const C = cons(src); let s = 0; for (const r of table()) if (rowOk(r, C)) s += r[5]; return s; }
// 고른 것에 맞는 분포 { 축: { 값: 확률 } } (축: region·format·card·arch·rockLay(원형)·plant(표시용))
function dist(src) {
  const C = cons(src), out = { region: {}, format: {}, card: {}, arch: {}, plant: {} };
  let s = 0;
  for (const r of table()) {
    if (!rowOk(r, C)) continue;
    s += r[5];
    const add = (ax, v) => { out[ax][v] = (out[ax][v] || 0) + r[5]; };
    add('region', r[0]); add('format', r[1]); add('card', r[2]); add('arch', r[3]); add('plant', plantOf(r[2], r[3], r[1], r[4]));
  }
  if (s > 0) for (const ax in out) for (const v in out[ax]) out[ax][v] /= s;
  out.mass = s;
  return out;
}
// 그려진 것의 난 배치 이름 (자동일 때 상자에 보이는 값): 작은 바위·없음이면 카드, 큰 바위면 층층(S)·앞뒤·좌우(D)·바위 따라
function plantOf(c, a, f, dboth, tiers) {
  if (!BIG.includes(a)) return c;
  if (a === 'D') return dboth && f === 'tall' ? 'dboth' : 'dfront';
  if (tiers != null ? tiers > 0 : PLANT.S.test(c, a, f)) return 'S';
  return 'rock';
}
// 새 방식 뽑기: { key, format, card, arch, tries, exact?, relaxed? }
function select(seed, src) {
  let C = cons(src);
  const once = t => {
    const sx = t ? '#' + t : '';
    const key = C.region || pickKey(stream(seed, 'plan:region' + sx), weights(C.format || 'auto', true));
    const fw = C.format ? null : formatWeights(key, true);
    const f = C.format || (fw ? pickKey(stream(seed, 'plan:format' + sx), fw) : 'tall');
    const card = pickKey(stream(seed, 'plan:card' + sx), cardWeights(key, f, true));
    const arch = pickKey(stream(seed, 'plan:arch' + sx), archWeights(CARDS[card], f, true, (REGIONS[key] || {}).archTilt));
    return { key, format: f, card, arch, tries: t + 1 };
  };
  if (isFree(C)) return once(0);
  for (let t = 0; t < TRIES; t++) { const o = once(t); if (match(o.card, o.arch, o.format, C, o.key)) return o; }
  // 드문 조합: 표에서 정확히. 양식·화폭을 둘 다 고정했으면 그 둘의 행만 새로 셈(예전처럼 양식이 잘 안 그리는 화폭도 그 화폭 그대로)
  const src0 = C.region && C.format ? rowsOf(C.region, C.format) : table();
  let relaxed = false;
  for (let k = 0; k < 3; k++) {
    const rows = src0.filter(r => rowOk(r, C));
    if (rows.length) {
      const tot = rows.reduce((a, r) => a + r[5], 0);
      let x = stream(seed, 'plan:sel')() * tot, pk = rows[rows.length - 1];
      for (const r of rows) { x -= r[5]; if (x <= 0) { pk = r; break; } }
      return { key: pk[0], format: pk[1], card: pk[2], arch: pk[3], tries: TRIES, exact: true, relaxed };
    }
    // 그릴 수 없는 조합(화면은 막음. 옛 파일 등): 난 배치 → 바위 배치 순으로 풂
    relaxed = true;
    if (C.plant || C.card) C = Object.assign({}, C, { plant: null, card: null, dboth: null });
    else C = Object.assign({}, C, { arches: null });
  }
  return Object.assign(once(0), { relaxed: true });
}

// Region.pick(seed, src, rng) → dec.region
//  src.region: 'default' | 'auto' | 'R1'~'R10'(준비된 것) (그 밖의 키는 준비되지 않았으면 'default')
//  새 방식이면 양식·화폭·카드·원형을 함께 뽑아 dec.region.sel 에 둠 (shape 가 씀)
function pick(seed, src, rng) {
  let key = (src && src.region) || 'default', sel = null;
  const okKey = key === 'auto' || (REGIONS[key] && REGIONS[key].ready && key !== 'default');
  if (okKey && !legacyMode(src)) {
    sel = select(seed, src || {});
    key = sel.key;
  } else if (key === 'auto') key = pickKey(stream(seed, 'plan:region'), weights(src && src.format, !(src && (src.rockMode === 'off' || (src.rockMode == null && src.rock === false)))));
  const R = REGIONS[key];
  if (!R || key === 'default' || !R.ready) return { key: 'default', rng };
  const r = stream(seed, 'plan:kernel');
  const lat = { d: tri(r), v: tri(r) };                              // 숨은 값: 밀도·무게, 기세·빠르기
  const hand = sampleObj(R.hand, lat, r);
  const brush = sampleObj(R.brush, lat, r);
  const tx = R.text, rt = stream(seed, 'plan:text');
  const script = pickKey(rt, tx.script);
  const text = { prob: tx.prob, script, size: axis(tx.size, lat, r),
    flow: script === 'flow' ? axis(tx.flow, lat, r) : +(0.15 * lat.v).toFixed(3), sealVary: axis(tx.sealVary, lat, r) };
  const hn = R.grammar.heroN;
  const grammar = { parts: Object.assign({}, R.grammar.parts), hero: R.grammar.hero, heroN: hn[0] + Math.floor(r() * (hn[1] - hn[0] + 1)) };
  if (R.grammar.massLeaves) { const m = R.grammar.massLeaves; grammar.massLeaves = Math.round(m[0] + (m[1] - m[0]) * clamp01(lat.d + 0.2 * (r() - 0.5))); grammar.massWidth = R.grammar.massWidth; }
  return { key, name: R.name, paper: R.paper, cards: null, hand, grammar, brush, text, rng, lat, sel,
    baseStyle: pickKey(r, R.baseStyle), cover: R.cover, maxCross: R.maxCross, guestTone: R.guestTone };
}

// 카드 가중치: 호환 카드에 COUPLE, 나머지(그 화폭에서 그릴 수 있는 카드)에 1−COUPLE 을 고르게. 바위를 끄면 바위가 꼭 있는 카드는 0
function cardWeights(key, format, rockOn) {
  const R = REGIONS[key] || {}, compat = R.cards || {};
  const fk = format === 'scroll' ? 'wide' : format;                     // 두루마리: 가로 화폭 카드로 그림 (두루마리 전용 카드가 없음, UI 2026-11-29)
  const ok = id => { const c = CARDS[id]; return c.ready && c.formats.includes(fk) && (rockOn || !c.needRock); };
  const ids = Object.keys(CARDS).filter(ok);
  const cIds = ids.filter(id => compat[id] > 0), oIds = ids.filter(id => !(compat[id] > 0));
  const cSum = cIds.reduce((a, id) => a + compat[id], 0);
  const w = {};
  for (const id of Object.keys(CARDS)) w[id] = 0;
  const cp = R.couple ?? COUPLE;                                        // 영역마다 결합 세기를 따로 줄 수 있음(R7: 바위가 정의라 더 세게)
  const kc = cSum ? (oIds.length ? cp : 1) : 0, ko = oIds.length ? (cSum ? 1 - cp : 1) : 0;
  const big = id => format === 'tall' && CARDS[id].needRock ? 1.4 : 1;   // 세로: 큰 바위 카드(옆 바위·현애·기둥·가운데·다단)를 더 자주 (B 2026-11-28)
  const cSum2 = cIds.reduce((a, id) => a + compat[id] * big(id), 0);
  for (const id of cIds) w[id] = kc * compat[id] * big(id) / cSum2;
  for (const id of oIds) w[id] = ko / oIds.length;
  return w;
}

// 원형 가중치: 카드의 rock 필드에서 화폭에 맞는 원형만 (화첩·가로는 C1·C2·D, 레퍼런스 13작품에 A·B 가 0). 바위를 끄면 none 만
//  tilt: 영역의 원형 기울기 { 원형: 배율 } (R9·R10 의 archTilt. 없으면 그대로)
function archWeights(card, format, rockOn, tilt) {
  const w = {};
  for (const k in card.rock || { none: 1 }) {
    if (k !== 'none' && (!rockOn || !ARCH[k])) continue;
    if (k !== 'none' && format !== 'tall' && !ARCH[k].flat) continue;
    w[k] = card.rock[k] * (k === 'none' && format !== 'tall' ? 0.75 : 1);   // 화첩·가로: 레퍼런스 석란 화첩은 바위가 화면 0.3~0.6 (K4)
    if (format === 'tall' && k === 'C1') w[k] *= 0.5;                      // 세로: 작은 곁돌은 레퍼런스 세로 석란에서 드묾(2/25). 큰 바위 카드 쪽으로 (B 2026-11-28)
    if (tilt && tilt[k] > 0) w[k] *= tilt[k];
  }
  if (!Object.keys(w).some(k => w[k] > 0)) w.none = 1;
  return w;
}

// 화폭 무게: 영역의 formatW 가운데 그 화폭을 그릴 수 있는 것만 (영역 formats 제한, 호환 카드 가운데 그 화폭을 그리는 카드가 있어야 함)
//  호환 카드 = 영역 cards 에 무게가 있는 카드. 바위를 끄면 바위가 꼭 있는 카드는 셈에서 뺌. 남는 화폭이 없으면 null(세로)
function formatWeights(key, rockOn = true) {
  const R = REGIONS[key] || {};
  if (!R.formatW) return null;
  const w = {};
  for (const f in R.formatW) {
    if (R.formats && !R.formats.includes(f)) continue;
    const ok = Object.keys(R.cards || {}).some(id => R.cards[id] > 0 && CARDS[id] && CARDS[id].ready && CARDS[id].formats.includes(f) && (rockOn || !CARDS[id].needRock));
    if (ok || f === 'tall') w[f] = R.formatW[f];
  }
  return Object.keys(w).length ? w : null;
}
// 바위 '포함'(src.rockMode 'on'): 바위 원형이 있는 카드만, 원형에서 none 을 뺌. 그런 카드가 없으면 그대로(자동과 같음)
function rockOnly(w, format) {
  const out = {};
  for (const id in w) if (w[id] > 0 && Object.keys(archWeights(CARDS[id], format, true)).some(k => k !== 'none')) out[id] = w[id];
  return Object.keys(out).length ? out : w;
}

// Region.shape(dec, src): 영역이 정해진 뒤 layout(= 구도 카드)에 영역·카드·화폭·화풍 바탕을 실음 (decide 끝에서 부름)
//  새 방식: pick 이 함께 뽑은 dec.region.sel(양식·화폭·카드·원형)을 실음. 모두 자동이면 예전 shape 와 같은 줄기·같은 값
function shape(dec, src) {
  const reg = dec.region, lay = dec.card;
  if (!reg || reg.key === 'default') return;
  if (!reg.sel || legacyMode(src)) return shapeLegacy(dec, src);
  const RD = REGIONS[reg.key] || {}, sel = reg.sel, C = cons(src);
  if (C.arches && C.arches.length === 1 && C.arches[0] === 'none') lay.rock = false;   // '바위 없음': 예전 '불포함'처럼 바위를 아예 끔 (예비 계획에서도)
  lay.format = sel.format;
  if (!src.style || src.style === 'auto') lay.style = reg.baseStyle;
  if (src.handOv) Object.assign(reg.hand, src.handOv);
  lay.count = reg.hand.count;
  reg.cards = cardWeights(reg.key, lay.format, true);                   // 정보용 (이 양식·화폭의 카드 무게)
  lay.cardId = sel.card;
  lay.rockArch = lay.rock === false ? 'none' : sel.arch;
  if (C.dboth != null) lay.dbothForce = C.dboth;                        // 난 배치 '앞뒤'·'좌우' 포기 (compose stonePlan 의 plan:dboth 를 덮음)
  lay.kind = CARDS[sel.card].kind;
  lay.region = reg;
  if (src.paper === 'silk' || src.paper === 'paper') reg.paper = src.paper;
  else if (stream(dec.seed, 'plan:paper')() >= 0.7) reg.paper = reg.paper === 'silk' ? 'paper' : 'silk';
  dec.paper.kind = reg.paper;
}
// 예전 shape (옛 저장 파일을 그린 그대로·개발용 FORCE). 카드 강제: src.card('A'~'M') 또는 window.FORCE.card
function shapeLegacy(dec, src) {
  const reg = dec.region, lay = dec.card;
  if (!reg || reg.key === 'default') return;
  const RD = REGIONS[reg.key] || {};
  if (src.rockMode === 'off') lay.rock = false;
  // 화폭 '자동': 영역의 화폭 무게(formatWeights: 그 화폭을 그리는 호환 카드가 있는 것만) 새 줄기 plan:format 으로, 없으면 세로.
  //   전체 자동 = 세로 56 / 가로 화첩 33 / 가로 족자 11 (사용자 2026-11-29). 옛 두루마리(scroll)는 가로로 읽음
  if (!src.format || src.format === 'auto') { const fw = formatWeights(reg.key, lay.rock !== false); lay.format = fw ? pickKey(stream(dec.seed, 'plan:format'), fw) : 'tall'; }
  else if (lay.format === 'scroll') lay.format = 'wide';
  if (!src.style || src.style === 'auto') lay.style = reg.baseStyle;
  if (src.handOv) Object.assign(reg.hand, src.handOv);               // 사용자가 '그림 세부'에서 고정한 손 값(잎 수·굵기·먹 …)이 양식 값을 덮음 (UI 2026-11-29)
  lay.count = reg.hand.count;
  reg.cards = cardWeights(reg.key, lay.format, lay.rock !== false);
  const rockForce = src.rockMode === 'on' && lay.rock !== false;      // 바위 '포함': 바위 원형만 (UI 2026-11-29)
  if (rockForce) reg.cards = rockOnly(reg.cards, lay.format);
  const F = window.FORCE || {};
  let id = (F.card && CARDS[F.card]) ? F.card : (src.card && CARDS[src.card]) ? src.card : null;
  // 원형 강제(개발용): FORCE.arch / src.arch. 카드를 따로 강제하지 않았으면 그 원형을 가진 카드 가운데서 고름
  const fArch = (F.arch && (ARCH[F.arch] || F.arch === 'none')) ? F.arch : (src.arch && (ARCH[src.arch] || src.arch === 'none')) ? src.arch : null;
  if (!id && fArch) {
    const cw = {};
    for (const k in reg.cards) if (archWeights(CARDS[k], lay.format, lay.rock !== false)[fArch] > 0) cw[k] = reg.cards[k] || 0;
    for (const k in CARDS) if (!(cw[k] > 0) && CARDS[k].ready && CARDS[k].formats.includes(lay.format) && archWeights(CARDS[k], lay.format, lay.rock !== false)[fArch] > 0) cw[k] = 0.05;
    if (Object.keys(cw).some(k => cw[k] > 0)) id = pickKey(stream(dec.seed, 'plan:card'), cw);
  }
  if (!id) id = pickKey(stream(dec.seed, 'plan:card'), reg.cards);
  lay.cardId = id;
  // 석란 원형 (새 줄기 plan:arch). compose.js 가 lay.rockArch 로 바위를 지음
  const aw = archWeights(CARDS[id], lay.format, lay.rock !== false, RD.archTilt);
  if (rockForce && Object.keys(aw).some(k => k !== 'none' && aw[k] > 0)) delete aw.none;
  lay.rockArch = fArch && (fArch === 'none' || aw[fArch] > 0 || F.arch) ? fArch : pickKey(stream(dec.seed, 'plan:arch'), aw);
  lay.kind = CARDS[id].kind;
  lay.region = reg;
  // 바탕: 화면에서 고르면(silk|paper) 그대로, '자동'이면 영역의 선호 바탕 70% / 반대 30% (사용자 2026-11-27)
  if (src.paper === 'silk' || src.paper === 'paper') reg.paper = src.paper;
  else if (stream(dec.seed, 'plan:paper')() >= 0.7) reg.paper = reg.paper === 'silk' ? 'paper' : 'silk';
  dec.paper.kind = reg.paper;
}

window.Region = { REGIONS, CARDS, ARCH, ORDER, COUPLE, TASTE, LEGACY_COVERS, weights, cardWeights, archWeights, formatWeights, formatDist, pick, shape, axis, tasteW,
  BIG, ROCK_LAY, ROCK_LAY_ORDER, PLANT, PLANT_ORDER, cons, match, table, mass, dist, plantOf, select, legacyMode };
})();
