/*
 * 화면에 걸기 (hang.js) — 그림을 화면 가득 걸어 두고 감상하는 모드 (데스크톱 배경화면 · TV · 미디어월)
 *
 * 들어가는 길
 *   1. 패널의 [화면에 걸기] → 설정 창 → [전체화면으로 감상]  또는  [바탕화면으로 쓰기](배경화면 앱 안내 + 주소 복사)
 *   2. 주소: orchid-generator.html?wallpaper&… (Lively Wallpaper · Wallpaper Engine · Plash). 이 길로 들어오면 조작 막대는 숨김(ui=1 이면 보임)
 *
 * 개념: 시작은 늘 지금 그림. '바뀜'이 나머지를 정함 — 그대로(none) · N분마다 새 그림(min) · 매일 오늘의 난(day)
 *   바뀔 시간은 마지막으로 손댄 때(설정·병풍 편집·멈춤 풀기)부터 다시 셈
 *
 * 화면: 화면 전체가 그림의 바탕(비단·선지). 표구·벽 없음.
 *   - 새 그림은 화면비에 가장 가까운 화폭으로 구도를 잡고 캔버스 비율만 실제 화면비로 (P.aspect, orchid.js regen)
 *   - 비율이 정해진 그림(지금 그림 등)은 가운데 두고 남는 곳은 같은 종이 셰이더(FS_PAPER)로 무늬 좌표를 맞춰 이어 그림
 *   - 정지 화면은 화면이 내부 해상도보다 크면 renderHi 로 다시 그림. 흔들리는 동안은 내부 해상도 그대로(한계)
 *
 * 병풍: 세로 족자 그림일 때만(또는 매일 오늘의 난). 지금 그림이 오른쪽 끝 폭(첫 폭, 2차부터. ?bp=0 은 예전 가운데)에 '처음 그림'으로 고정된 채 시작하고,
 *   나머지 폭은 같은 양식·화풍·바탕으로 새로 그린 형제 그림. 폭을 골라(누르기·←→) 옮기기·다시 그리기·고정·저장.
 *   '모두 새로'·바뀔 시간: 고정하지 않은 폭을 한꺼번에 새로. 편집·한 폭으로 돌아가면 고른 폭이 남음
 *
 * 주소 파라미터 (PR #1 의 interval · wind · fps · format · ins 와 옛 show 도 읽음)
 *   wallpaper  change=none|min|day  every=분(1~720)  wind  layout=one|screen  panels=N  format=auto|tall|album|wide
 *   ins=auto|always|kuan|none  motion=auto|save|normal|max|custom (custom: res=low|mid|high leaves=few|mid|all fps)  bottom=auto|none|bar  fps  ui=1  trans=fade
 *   seeds=S,123,…(병풍 폭 시드, S 는 #state 의 처음 그림)  pins=0,2(고정한 폭)   #state=…(처음 그림 상태, export.js 가 읽음)
 *
 * 바뀌는 방식(transitions): 지금은 교차 페이드, 병풍은 한꺼번에(order 'together'). 붓으로 그리며 바뀌기가 들어오면
 *   transitions.brush 를 더하고 order 'left'·'right'(왼쪽·오른쪽 폭부터 차례로)를 쓸 자리
 *
 * 의존: orchid.js(P, regen, render, renderHi, maxHiScale, FS_PAPER, PAPER_COL, cv, scene, Brush, Region), inscribe.js(Inscribe), export.js(Exporter)
 */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const FROM_URL = Q.has('wallpaper');
const OLD_BP = Q.get('bp') === '0';   // 병풍을 예전 규칙(양식·화풍·바탕만 물려받고 글은 폭마다 설정대로)으로: 비교·확인용
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DPR = () => window.devicePixelRatio || 1;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const clone = o => JSON.parse(JSON.stringify(o));
const PUBLIC_URL = 'https://onetwothr1.github.io/ink-orchid-painting/orchid-generator.html';
const root = document.documentElement;

// ───────── 모양 (화면에 걸기 전용 CSS) ─────────
const CSS = `
:root { --hang-paper:#d3bd99; }
html.hang, html.hang body { overflow:hidden; background:var(--hang-paper); }
html.hang #panel, html.hang-boot #stage > * { display:none; }
html.hang #stage { position:fixed; inset:0; padding:0; display:block; }
html.hang #frame { position:absolute; box-shadow:none; }
html.hang #ov, html.hang #tip, html.hang #todayBadge { display:none !important; }
#hangFsBand, #hangBg, #hangPanels, #hangCover, #hangVig, #hangMsg, #hangBar, #hangPick, #hangSel, #hangMarks, #hangMini, #hangSheet, #hangSave, #hangTip { display:none; }
html.hang #hangBg, html.hang #hangPanels, html.hang #hangCover { display:block; position:absolute; left:0; top:0; }
html.hang #frame #hangHi, html.hang #frame #hangHiT { display:block; position:absolute; left:0; top:0; pointer-events:none; }
html:not(.hang) #frame #hangHi, #frame #hangHi[hidden], html:not(.hang) #frame #hangHiT, #frame #hangHiT[hidden] { display:none !important; }
html.hang [hidden] { display:none !important; }
html.hang #hangVig { display:block; position:fixed; inset:0; pointer-events:none; mix-blend-mode:multiply;
  background:radial-gradient(ellipse 75% 75% at 50% 50%, rgba(70,50,25,0) 55%, rgba(70,50,25,.14) 100%); }
html.hang #hangMsg { display:block; position:fixed; left:50%; top:50%; transform:translate(-50%,-50%); color:rgba(40,32,24,.6); font-size:15px; letter-spacing:.08em; pointer-events:none; z-index:4; }
.hb { background:rgba(30,26,22,.86); color:#f1eadc; backdrop-filter:blur(6px); box-shadow:0 4px 24px rgba(0,0,0,.25); }
.hb button { background:transparent; border:0; color:#f1eadc; font:inherit; font-size:14px; padding:8px 14px; border-radius:999px; cursor:pointer; }
.hb button:hover, .hb button:focus-visible { background:rgba(255,255,255,.13); outline:none; }
.hb button.on { background:rgba(255,255,255,.16); }
html.hang.hang-ui #hangBar { display:flex; position:fixed; left:50%; bottom:28px; transform:translateX(-50%); gap:2px; padding:5px; border-radius:999px; z-index:6; transition:opacity .45s ease; }
#hangBar button[data-a=exit] { padding:8px 13px; color:#cfc5b4; }
html.hang.hang-ui.hang-screen #hangPick { display:block; position:fixed; z-index:2; cursor:pointer; }
html.hang.hang-ui.hang-screen #hangSel { display:block; position:fixed; z-index:3; pointer-events:none; box-shadow:inset 0 0 0 2px rgba(150,60,40,.55); transition:opacity .45s ease, left .2s ease; }
html.hang.hang-ui.hang-screen #hangSel.drop { box-shadow:inset 0 0 0 2px rgba(150,60,40,.35), inset 0 0 0 9999px rgba(150,60,40,.06); }
html.hang.hang-ui.hang-screen #hangMarks { display:block; position:fixed; inset:0; z-index:3; pointer-events:none; transition:opacity .45s ease; }
.hm { position:absolute; font-size:12px; color:rgba(110,40,28,.85); background:rgba(245,236,220,.75); border-radius:6px; padding:2px 7px; }
.hm svg { width:13px; height:13px; vertical-align:-2px; }
html.hang.hang-ui.hang-screen #hangMini { display:flex; position:fixed; z-index:6; transform:translateX(-50%); gap:2px; padding:4px; border-radius:999px; transition:opacity .45s ease; }
#hangMini button { font-size:13px; padding:6px 11px; white-space:nowrap; }
#hangMini { white-space:nowrap; }
html.hang.hang-ui #hangSheet, html.hang.hang-ui #hangSave { display:block; position:fixed; z-index:7; border-radius:12px; padding:12px 14px; font-size:13.5px; transition:opacity .45s ease; }
#hangTip:not([hidden]) { display:block; position:fixed; z-index:200; max-width:250px; font-size:12.5px; line-height:1.5; padding:6px 10px; border-radius:8px; pointer-events:none; }
html.hang.hang-idle, html.hang.hang-idle * { cursor:none !important; }
html.hang.hang-idle #hangBar, html.hang.hang-idle #hangSel, html.hang.hang-idle #hangMarks, html.hang.hang-idle #hangMini,
html.hang.hang-idle #hangSheet, html.hang.hang-idle #hangSave, html.hang.hang-idle #hangTip { opacity:0; pointer-events:none; }
.hi-i { display:inline-flex; align-items:center; justify-content:center; width:15px; height:15px; flex:none; border-radius:50%; border:1px solid currentColor;
  font:600 10px/1 Georgia, serif; font-style:italic; opacity:.65; cursor:help; margin-left:6px; vertical-align:1px; }
.hi-i:hover, .hi-i:focus-visible { opacity:1; outline:none; }
html.hang #hangFsBand:not([hidden]) { display:block; position:fixed; left:0; right:0; top:0; z-index:12; background:rgba(0,0,0,.86); color:#f1eadc;
  text-align:center; font-size:14px; padding:10px 12px; letter-spacing:.02em; pointer-events:none; }
.hs-row { display:flex; align-items:center; gap:10px; margin:10px 0 0; }
.hs-row:first-child { margin-top:0; }
.hs-wrap { flex-wrap:wrap; row-gap:6px; }
.hs-l.hs-lw { width:auto; min-width:56px; }
.hs-q { margin:6px 0 0; }
.hs-sep { border:0; border-top:1px solid rgba(255,255,255,.14); margin:12px 0 2px; }
.hs-q > summary { cursor:pointer; color:#bfb4a2; font-size:12px; }
.hs-q .hs-row { margin-top:7px; padding-left:12px; }
.hs-q .hs-row .hs-l { min-width:88px; }
.hs-l { width:56px; white-space:nowrap; flex:none; color:#bfb4a2; align-self:flex-start; padding-top:3px; }
html[lang=en] .hs-l:not(.hs-lw) { width:92px; }   /* 영어: 이름이 길어 칸을 넓힘 */
#hangBar button { white-space:nowrap; }
.hs-col { display:flex; flex-direction:column; gap:7px; }
.hs-col label { display:flex; align-items:center; gap:7px; cursor:pointer; }
.hs-col input[type=radio], .hd-ch input[type=radio] { margin:0; accent-color:#b8402f; }
.stp { display:inline-flex; align-items:center; border:1px solid rgba(255,255,255,.25); border-radius:7px; overflow:hidden; }
.stp button { padding:1px 9px !important; border-radius:0 !important; font-size:14px !important; }
.stp input { width:42px; text-align:center; background:transparent; color:inherit; border:0; border-left:1px solid rgba(255,255,255,.2); border-right:1px solid rgba(255,255,255,.2); font:inherit; padding:2px 0; -moz-appearance:textfield; }
.stp input::-webkit-inner-spin-button { -webkit-appearance:none; }
.hd-form .stp { border-color:#5a5248; }
.hd-form .stp input { border-color:#3a352e; width:40px; }
.hd-form .stp button { background:#2f2b26; border:0; color:var(--fg); }
.hs-seg { display:inline-flex; border:1px solid rgba(255,255,255,.25); border-radius:8px; overflow:hidden; }
.hs-seg label { cursor:pointer; }
.hs-seg input { position:absolute; opacity:0; pointer-events:none; }
.hs-seg span { display:block; padding:4px 13px; }
.hs-seg label + label span { border-left:1px solid rgba(255,255,255,.2); }
.hs-seg input:checked + span { background:rgba(184,64,47,.75); color:#fff; }
.hs-seg input:focus-visible + span { outline:1px solid #e9dcc5; outline-offset:-3px; }
.bp-beta { font-size:9.5px; letter-spacing:.04em; margin-left:3px; padding:0 4px; border-radius:4px; border:1px solid currentColor; opacity:.7; vertical-align:2px; font-weight:500; }
.hs-seg label.dis, .hs-seg.dis { opacity:.4; cursor:default; }
.hs-mut { color:#a89d8b; font-size:12px; white-space:nowrap; }
#hsWind { width:150px; accent-color:#b8402f; }
.hs-l { white-space:nowrap; }
.hs-hint { color:#bfb4a2; font-size:12px; margin:8px 0 0; line-height:1.45; }
#hangSheet select { background:rgba(255,255,255,.08); color:inherit; border:1px solid rgba(255,255,255,.25); border-radius:7px; padding:2px 6px; font:inherit; font-size:12.5px; }
#hangSheet select option { color:#222; }
#hangSave { padding:4px 0 !important; min-width:240px; }
.sv-row { display:flex; align-items:center; gap:6px; padding:8px 14px; }
.sv-row + .sv-row { border-top:1px solid rgba(255,255,255,.1); }
.sv-row > span { flex:1; }
.sv-row button.chip { padding:2px 9px; font-size:12.5px; border:1px solid rgba(255,255,255,.28); border-radius:7px; }
.sv-row button.wide { flex:1; text-align:left; padding:0; font-size:13.5px; border-radius:0; }
.sv-row button.wide:hover, .sv-row button.wide:focus-visible { background:transparent; text-decoration:underline; }
#todayBadge { position:absolute; left:10px; top:10px; z-index:2; font-size:12px; color:#6e2a1e; background:rgba(245,236,220,.82); border-radius:6px; padding:2px 8px; pointer-events:none; }
#todayBadge[hidden] { display:none; }
/* 설정 창 */
#hangDlg { position:fixed; inset:0; z-index:100; display:flex; align-items:center; justify-content:center; background:rgba(12,10,8,.62); padding:16px; }
#hangDlg[hidden] { display:none; }
.hd-box { display:flex; gap:22px; align-items:flex-start; background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:20px 22px;
  box-shadow:0 12px 60px rgba(0,0,0,.6); width:min(760px, 100%); max-height:calc(100vh - 32px); overflow:auto; box-sizing:border-box; }
.hd-prev { flex:none; width:300px; display:flex; flex-direction:column; align-items:center; position:sticky; top:0; }
.hd-screen { padding:7px; background:#121110; border-radius:6px; box-shadow:0 0 0 1px #3a352e; max-width:100%; box-sizing:content-box; }
.hd-screen canvas { display:block; max-width:100%; }
#hdCap { color:var(--mut); font-size:12px; text-align:center; margin:10px 4px 0; line-height:1.5; }
.hd-form { flex:1; min-width:260px; }
.hd-form h2 { margin:0 0 2px; font-size:17px; font-weight:600; }
.hd-sub { color:var(--mut); font-size:12.5px; margin:0 0 14px; line-height:1.5; }
.hd-sec { margin:0 0 14px; }
.hd-lbl { font-size:12px; color:var(--mut); margin-bottom:6px; }
.hd-ch { display:flex; flex-direction:column; gap:7px; }
.hd-ch label { display:flex; align-items:center; gap:8px; cursor:pointer; font-size:13.5px; }
.hd-drw { display:flex; align-items:center; gap:8px; cursor:pointer; font-size:13.5px; margin-top:9px; }
.hd-drw input, .hs-col input[type=checkbox] { margin:0; accent-color:#b8402f; }
.hd-wind { display:flex; align-items:center; gap:10px; color:var(--mut); font-size:12px; }
.hd-wind input { flex:1; }
.hd-seg { display:inline-flex; border:1px solid var(--line); border-radius:8px; overflow:hidden; vertical-align:middle; }
.hd-seg label { cursor:pointer; }
.hd-seg input { position:absolute; opacity:0; pointer-events:none; }
.hd-seg span { display:block; padding:6px 16px; font-size:13px; }
.hd-seg.sm span { padding:4px 10px; font-size:12.5px; }
.hd-seg label + label span { border-left:1px solid var(--line); }
.hd-seg input:checked + span { background:#4a2a22; color:#fff; }
.hd-seg input:focus-visible + span { outline:1px solid #c9b79a; outline-offset:-3px; }
.hd-seg label.dis { opacity:.4; cursor:default; }
#hdPanels { margin-left:8px; vertical-align:middle; }
.hd-hint { color:var(--mut); font-size:11.5px; margin:5px 0 0; line-height:1.45; }
.hd-more { border-top:1px solid var(--line); margin:4px 0 0; padding-top:8px; }
.hd-more > summary { font-weight:400; color:var(--mut); font-size:12.5px; }
.hd-qd { margin:6px 0 0; }
.hd-qbtn { background:none; border:0; padding:2px 0; color:var(--mut); font:inherit; font-size:12px; cursor:pointer; text-decoration:underline dotted; text-underline-offset:3px; }
.hd-qbox { margin:2px 0 0 10px; padding-left:10px; border-left:2px solid var(--line); }
.hd-qbox .hd-row { margin-top:7px; font-size:12.5px; }
.hd-row { display:flex; justify-content:space-between; align-items:center; gap:10px; margin:10px 0 0; }
.hd-btns { display:flex; flex-wrap:wrap; gap:8px; margin:18px 0 0; }
.hd-btns .p { background:var(--acc); border-color:var(--acc); color:#fff; padding:8px 16px; font-weight:600; }
.hd-btns .p:hover { filter:brightness(1.08); }
.hd-x { margin-left:auto; }
.hd-back { background:transparent; border:0; padding:2px 6px 2px 0; font-size:16px; color:var(--fg); }
.hd-steps { margin:12px 0 0; padding:0; list-style:none; counter-reset:s; }
.hd-steps li { counter-increment:s; display:flex; gap:10px; margin:0 0 11px; font-size:13.5px; line-height:1.55; }
.hd-steps li::before { content:counter(s); flex:none; width:20px; height:20px; border-radius:50%; background:#3a332c; color:#e9dcc5; font-size:12px; display:flex; align-items:center; justify-content:center; margin-top:1px; }
.hd-steps b { font-weight:600; }
.hd-steps a { color:#e0a878; }
.hd-steps button { padding:3px 10px; font-size:12.5px; margin-left:4px; }
.hd-foot { border-top:1px solid var(--line); margin-top:14px; padding-top:12px; display:flex; align-items:center; gap:10px; flex-wrap:wrap; font-size:13px; }
.hd-foot span { color:var(--mut); }
#hdDeskK:not([hidden]) { display:inline-flex; gap:6px; white-space:nowrap; }   /* x1·x2 는 저장 버튼 오른쪽 같은 줄에 */
.hd-foot > span:first-child { flex-basis:100%; }
.hd-foot button { padding:4px 11px; }
@media (max-width:640px) { .hd-box { flex-direction:column; align-items:stretch; padding:16px; } .hd-prev { width:auto; position:static; } }
`;
{ const s = document.createElement('style'); s.id = 'hangCss'; s.textContent = CSS; document.head.appendChild(s); }

// ───────── 설정 ─────────
const DEF = { mix: false, change: 'min', every: 10, wind: 0.45, layout: 'one', panels: 0, format: 'auto', ins: 'auto', motion: 'auto', res: 'mid', leaves: 'mid', bottom: 'auto', paper: 'auto', fps: 0, ui: !FROM_URL, trans: 'fade', draw: false };
const LISTS = { change: ['none', 'min', 'day'], layout: ['one', 'screen'], format: ['auto', 'tall', 'album', 'wide'], ins: ['auto', 'always', 'kuan', 'none'],
  motion: ['auto', 'save', 'normal', 'max', 'custom'], res: ['low', 'mid', 'high'], leaves: ['few', 'mid', 'all'], bottom: ['auto', 'none', 'bar'], paper: ['auto', 'paper', 'silk'], trans: ['fade'] };
const EVERY_MAX = 720;
function fromQuery(q) {
  const c = Object.assign({}, DEF);
  const num = (k, d) => { if (!q.has(k)) return d; const v = parseFloat(q.get(k)); return Number.isFinite(v) && v >= 0 ? v : d; };
  for (const k in LISTS) if (LISTS[k].includes(q.get(k))) c[k] = q.get(k);
  if (q.get('format') === 'scroll') c.format = 'wide';
  const ev = num('every', num('interval', DEF.every));
  if (!q.has('change')) {                                              // 옛 링크(PR #1, 지난 판): show · interval
    const show = q.get('show');
    if (show === 'today') c.change = 'day'; else if (show === 'this' || ev === 0) c.change = 'none';
  }
  c.every = clamp(Math.round(ev) || DEF.every, 1, EVERY_MAX);
  c.wind = Math.min(1.5, num('wind', DEF.wind)); c.fps = num('fps', 0);
  c.panels = clamp(Math.round(num('panels', 0)), 0, 12);
  c.mix = q.get('mix') === '1';
  c.draw = q.get('draw') === '1';
  c.ui = q.has('ui') ? q.get('ui') !== '0' : !FROM_URL;
  if (q.has('seeds')) {
    const tk = q.get('seeds').split(',');
    c.screen = { seeds: tk.map(s => (s === 'S' ? null : (parseInt(s, 10) | 0))), ins: tk.map(s => INS_OF[(/^\d+([a-z])\d?$/.exec(s) || [])[1]] || null),
      vars: tk.map(s => { const v = /^\d+[a-z](\d)$/.exec(s); return v ? +v[1] : null; }),
      pins: (q.get('pins') || '').split(',').filter(s => s !== '').map(Number) };
  }
  return c;
}
// 병풍 폭의 글 몫(Inscribe.O.mode) ↔ 주소의 한 글자 (seeds=123n,S,456w …). 글자가 없는 옛 주소는 자리 규칙으로 정함
const INS_CH = { auto: 'a', always: 'w', kuan: 'k', none: 'n', uni: 'u' };
const INS_OF = { a: 'auto', w: 'always', k: 'kuan', n: 'none', u: 'uni' };
// 화제 설정의 이름: 한 폭일 때와 병풍일 때 (병풍은 한 벌에 화제 한 곳)
const INS_ONE = [['auto', '자동 (그림에 따라)'], ['always', '글귀·관지·인장 모두'], ['kuan', '관지·인장만'], ['none', '넣지 않음']];
const INS_SCREEN = [['auto', '폭마다 같은 꼴의 화제 (기본)'], ['always', '왼쪽 끝 폭에만 화제'], ['kuan', '왼쪽 끝 폭에만 관지·인장'], ['none', '넣지 않음']];
const seedTok = (s, ins, v) => (s == null ? 'S' : s + (INS_CH[ins] || (v != null ? 'a' : '')) + (v != null ? v : ''));   // 123u1: 시드 · 글 몫 · 주제 변형
// 주소의 바탕: 웹에서 열었으면 그 주소(배포된 곳·로컬 서버), 파일(file://)로 열었으면 공개 주소
const baseUrl = () => (/^https?:$/.test(location.protocol) ? location.origin + location.pathname : PUBLIC_URL);
function toLink(c, o = {}) {
  const q = ['wallpaper'], put = (k, v) => q.push(k + '=' + encodeURIComponent(v));
  if (c.change !== DEF.change) put('change', c.change);
  if (c.change === 'min' && c.every !== DEF.every) put('every', c.every);
  if (Math.abs(+c.wind - DEF.wind) > 1e-6) put('wind', (+c.wind).toFixed(2));
  for (const k of ['layout', 'format', 'ins', 'motion', 'bottom', 'paper', 'trans']) if (c[k] !== DEF[k]) put(k, c[k]);
  if (c.layout === 'screen' && c.panels) put('panels', c.panels);
  if (c.fps) put('fps', c.fps);
  if (c.motion === 'custom') { put('res', c.res); put('leaves', c.leaves); }
  if (c.mix && c.layout === 'one') put('mix', 1);
  if (c.draw && c.layout === 'one') put('draw', 1);
  if (o.ui) put('ui', 1);
  if (o.screen) { put('seeds', o.screen.seeds.map((s, i) => seedTok(s, (o.screen.ins || [])[i], (o.screen.vars || [])[i])).join(',')); if (o.screen.pins.length) put('pins', o.screen.pins.join(',')); }
  let url = baseUrl() + '?' + q.join('&');
  if (o.state && (c.change !== 'day' || o.screen)) url += '#state=' + encodeURIComponent(JSON.stringify(o.state));
  return url;
}
const STORE = 'nanhwa.hang';
function loadPref() {
  let p = {}; try { p = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) {}
  const c = Object.assign({}, DEF, p, { ui: true });
  if (!LISTS.change.includes(c.change)) c.change = DEF.change;
  if (!LISTS.paper.includes(c.paper)) c.paper = DEF.paper;
  c.every = clamp(Math.round(+c.every) || DEF.every, 1, EVERY_MAX);
  c.draw = !!c.draw;
  return c;
}
function savePref(c) { try { const o = Object.assign({}, c); delete o.screen; delete o.ui; localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {} }
const fmtMin = n => (n < 60 ? n + '분' : n % 60 ? `${Math.floor(n / 60)}시간 ${n % 60}분` : n / 60 + '시간');
// −/+: 10분 아래는 1분씩, 그 위는 5분씩
const stepEvery = (v, d) => clamp(d > 0 ? (v < 10 ? v + 1 : Math.floor(v / 5) * 5 + 5) : (v <= 10 ? v - 1 : Math.ceil(v / 5) * 5 - 5), 1, EVERY_MAX);

// ───────── 화면비 · 화폭 ─────────
const FMT_R = { tall: 0.42, album: 1.2, wide: 2.0 };
const nearestFormat = r => Object.keys(FMT_R).reduce((a, k) => (Math.abs(Math.log(r / FMT_R[k])) < Math.abs(Math.log(r / FMT_R[a])) ? k : a), 'tall');
// 화폭 섞기(화폭 = 가끔 섞기). 화면에 맞는 화폭이 대부분, 가끔 다른 화폭. 섞인 그림은 두 장 연달아 나오지 않음
//  가로 화면(가로 족자가 맞음) 7 : 세로 족자 1 · 세로 화면(세로 족자) 7 : 화첩 1 · 중간 화면(화첩: 4:3·3:2·패드) 6 : 세로 족자 1 : 가로 족자 1
const screenClass = r => ({ wide: 'land', tall: 'port', album: 'mid' })[nearestFormat(r)];
const MIX_LABEL = { land: '가끔 세로 족자도', mid: '가끔 세로·가로 족자도', port: '가끔 가로 화첩도' };
const MIX_HINT = { land: '가끔 세로 족자가 섞여요. 양옆은 같은 종이로 채워요.', mid: '가끔 세로 족자나 가로 족자가 섞여요. 남는 곳은 같은 종이로 채워요.', port: '가끔 가로 화첩이 섞여요. 위아래는 같은 종이로 채워요.' };
const MIX_CAP = { land: '가끔 세로 족자도 나와요.', mid: '가끔 세로·가로 족자도 나와요.', port: '가끔 가로 화첩도 나와요.' };
function pickFormat(r, mix) {
  const fit = nearestFormat(r);
  if (!mix || H.lastMixed) { H.lastMixed = false; return { fmt: fit, fit: true }; }
  const x = Math.random(), cls = screenClass(r);
  let fmt = fit;
  if (cls === 'land' && x < 1 / 8) fmt = 'tall';
  else if (cls === 'port' && x < 1 / 8) fmt = 'album';
  else if (cls === 'mid') { if (x < 1 / 8) fmt = 'tall'; else if (x < 2 / 8) fmt = 'wide'; }
  H.lastMixed = fmt !== fit;
  return { fmt, fit: fmt === fit };
}
const autoPanels = r => (OLD_BP ? clamp(Math.round(r / 0.44), 2, 12) : clamp(2 * Math.round(r / 0.88), 2, 12));   // 병풍은 짝수 폭이 보통이라 자동은 짝수
function bottomPx(c, fromUrl) {
  if (c.bottom === 'none') return 0;
  if (c.bottom === 'bar') return Math.round(clamp((screen.height - screen.availHeight) || 48, 40, 64));
  return fromUrl && !document.fullscreenElement ? clamp(screen.height - screen.availHeight, 0, 120) : 0;
}
function areaOf(c, fromUrl) { const w = innerWidth, h = Math.max(100, innerHeight - bottomPx(c, fromUrl)); return { w, h, r: w / h }; }
// 오늘의 난: 날짜(지역 시각)로 정한 시드. 같은 날이면 누구에게나 같은 그림
const dayKey = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
// 시드 = 날짜 그대로(20261210). 병풍의 다른 폭은 그 뒤에 두 자리(2026121001, 2026121002 …)
const todaySeed = (i = 0) => (i ? dayKey() * 100 + i : dayKey());
const isTallScene = () => !!(scene && scene.layout && scene.layout.format === 'tall');
// 병풍 베타: 바위 기둥(rockLay B)이 선 세로 족자 그림만 병풍으로 걸 수 있음
const isColumnScene = () => isTallScene() && !!scene.layout.region && scene.layout.rock !== false && BP_ARCHS.includes(scene.layout.rockArch);
const BP_ARCHS = ['B', 'D'];   // 바위 기둥 · 가운데 큰 바위
const BP_ONLY_MSG = '바위 기둥이나 가운데 큰 바위가 있는 세로 족자 그림만 병풍으로 걸 수 있어요.';

// ───────── 화질: 해상도 · 초당 장면 · 흔들리는 잎 (2026-12-11) ─────────
// 해상도 low: 논리 크기(긴 변 1400) 그대로 · mid: 화면 픽셀과의 가운데 · high: 화면 픽셀 그대로 (걸어 두기 한 폭에서만. 편집기·병풍은 늘 low)
// 잎: brush.js 무거운 모드의 heavyN·wet(넘으면 긴 잎만 흔듦)·movers(흔들 잎 수)
const LEAF = { few: { heavyN: 0, wet: 0, movers: 8 }, mid: { heavyN: 40, wet: 0.5, movers: 14 }, all: { heavyN: Infinity, wet: Infinity, movers: Infinity } };
const PRESET = { save: { res: 'low', fps: 20, leaves: 'few' }, normal: { res: 'mid', fps: 30, leaves: 'mid' }, max: { res: 'high', fps: 60, leaves: 'all' } };
// 자동: 가장 좋게 시작해서 버거우면 잎 수 → 해상도 → 초당 장면 차례로 낮춤
const AUTO_STEPS = [{ res: 'high', fps: 30, leaves: 'all' }, { res: 'high', fps: 30, leaves: 'mid' }, { res: 'mid', fps: 30, leaves: 'mid' },
  { res: 'low', fps: 30, leaves: 'few' }, { res: 'low', fps: 20, leaves: 'few' }];
const FPS_LIST = [15, 20, 30, 60];
function motionOf(c) {
  if (c.motion === 'auto') return AUTO_STEPS[Math.min(H.autoStep || 0, AUTO_STEPS.length - 1)];
  if (c.motion === 'custom') return { res: LISTS.res.includes(c.res) ? c.res : 'mid', fps: c.fps > 0 ? c.fps : 30, leaves: LEAF[c.leaves] ? c.leaves : 'mid' };
  return PRESET[c.motion] || PRESET.normal;
}
let motionCfg = null;
function setMotion(c) {
  motionCfg = c;
  const q = motionOf(c), M = Object.assign({ fps: c.motion !== 'custom' && c.fps > 0 ? c.fps : q.fps, res: q.res, leaves: q.leaves }, LEAF[q.leaves]);
  if (c.motion === 'auto') M.onCost = autoCost;
  window.MOTION = M;
  applyLive();
}
// 실시간 해상도: 걸어 두기 한 폭에서만 그림 버퍼를 키움 (orchid.js setLiveScale)
function liveScaleFor(res) {
  if (!H.on || !H.cfg || H.cfg.layout !== 'one' || !H.rect || res === 'low' || !res) return 1;
  const full = H.rect.w * DPR() / cv.width;
  return full <= 1 ? 1 : res === 'high' ? full : 1 + (full - 1) * 0.5;
}
function applyLive() {
  if (typeof setLiveScale !== 'function') return;
  const before = liveScale(), s = setLiveScale(liveScaleFor((window.MOTION || {}).res));
  if (EL && Math.abs(s - before) > 0.01 && !EL.hiT.hidden) liveText(true);
}
// 바람이 부는 동안 화제·인장은 정지 층이라 고화질로 한 번 다시 그려 #ins 위에 얹음
function liveText(on) {
  if (!EL) return;
  const ins = $('ins'), s = typeof liveScale === 'function' ? liveScale() : 1;
  if (!on || s < 1.05 || !Inscribe.renderHi) { EL.hiT.hidden = true; if (ins) ins.style.opacity = ''; return; }
  const p = Inscribe.renderHi(s);
  EL.hiT.width = p.width; EL.hiT.height = p.height; EL.hiT.getContext('2d').drawImage(p, 0, 0);
  EL.hiT.hidden = false; if (ins) ins.style.opacity = '0';
}
const hideHi = () => { EL.hi.hidden = true; liveText(false); };
const COST = { n: 0, ms: 0, slow: 0, last: 0 };
function autoCost(ms, now) {
  const M = window.MOTION, target = 1000 / M.fps;
  if (COST.last) { COST.n++; COST.ms += ms; if (now - COST.last > target * 1.7) COST.slow++; }
  COST.last = now;
  if (COST.n < 90) return;
  const heavy = COST.ms / COST.n > Math.min(14, target * 0.45) || COST.slow / COST.n > 0.3;
  COST.n = COST.ms = COST.slow = 0;
  if (heavy && H.autoStep < AUTO_STEPS.length - 1) { H.autoStep++; setMotion(motionCfg); }
}

// ───────── 상태 ─────────
// cur: 한 폭에 걸린 그림의 상태(Exporter.getState). curFresh: 화면비에 맞춰 새로 그린 그림이면 그 시드(창 크기가 바뀌면 다시 맞춤)
// panels: 병풍 폭들 { seed, state, fresh, first, pinned, bmp }. sel: 고른 폭. sib: 형제 그림이 이어받을 양식·화풍·바탕
const H = { on: false, cfg: null, fromUrl: false, saved: null, savedMisc: null, cur: null, curFresh: null, paused: false, timer: 0, dayTimer: 0,
  panels: [], sel: 0, sib: null, geo: null, rect: null, kind: 'silk', autoStep: 0, wake: null, fs: false, busy: false, token: 0, sizeKey: '', resizePending: false, badgeSeed: null };
window.Hang = H;

// ───────── 화면 요소 ─────────
let EL = null;
const PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4.5l-4 4l-4 1.5l-1.5 1.5l7 7l1.5 -1.5l1.5 -4l4 -4"/><path d="M9 15l-4.5 4.5"/><path d="M14.5 4l5.5 5.5"/></svg>';
function build() {
  if (EL) return EL;
  const st = $('stage');
  const mk = (tag, id, parent, cls) => { const e = document.createElement(tag); e.id = id; if (cls) e.className = cls; (parent || st).appendChild(e); return e; };
  EL = {
    bg: mk('canvas', 'hangBg'), panels: mk('canvas', 'hangPanels'), hi: mk('canvas', 'hangHi', $('frame')), hiT: mk('canvas', 'hangHiT', $('frame')), cover: mk('canvas', 'hangCover'),
    band: mk('div', 'hangFsBand', document.body), vig: mk('div', 'hangVig'), msg: mk('div', 'hangMsg'), pick: mk('div', 'hangPick', document.body), sel: mk('div', 'hangSel', document.body),
    marks: mk('div', 'hangMarks', document.body), mini: mk('div', 'hangMini', document.body, 'hb'), sheet: mk('div', 'hangSheet', document.body, 'hb'),
    save: mk('div', 'hangSave', document.body, 'hb'), bar: mk('div', 'hangBar', document.body, 'hb'), tip: mk('div', 'hangTip', document.body, 'hb'),
  };
  st.insertBefore(EL.bg, st.firstChild);
  EL.band.textContent = '화면을 클릭하면 전체화면으로 돌아가요'; EL.band.hidden = true;
  EL.panels.hidden = EL.cover.hidden = EL.hi.hidden = EL.hiT.hidden = EL.sheet.hidden = EL.save.hidden = EL.tip.hidden = true;
  EL.sheet.setAttribute('role', 'dialog'); EL.sheet.setAttribute('aria-label', '화면에 걸기 설정');
  EL.save.setAttribute('role', 'menu'); EL.save.setAttribute('aria-label', '저장');
  EL.bar.setAttribute('role', 'toolbar');
  barHTML();
  for (const k of ['bar', 'mini', 'sheet', 'save', 'msg', 'band', 'marks', 'tip']) if (window.HangI18N) HangI18N.watch(EL[k]);
  EL.bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b) act(b.dataset.a, b); });
  EL.mini.addEventListener('click', e => { const b = e.target.closest('button'); if (b) miniAct(b.dataset.m); });
  for (const el of [EL.bar, EL.mini, EL.sheet, EL.save]) {
    el.addEventListener('pointerenter', () => { over.add(el); poke(); });
    el.addEventListener('pointerleave', () => { over.delete(el); poke(); });
  }
  // 풍선 도움말: data-tip 이 있는 단추에 마우스를 올리거나 키보드로 서면
  const tipOn = e => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b && (EL.bar.contains(b) || EL.mini.contains(b) || EL.sheet.contains(b) || (DLG && DLG.contains(b)))) showTip(b); };
  const tipOff = e => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b) hideTip(); };
  document.addEventListener('pointerover', tipOn); document.addEventListener('pointerout', tipOff);
  document.addEventListener('focusin', tipOn); document.addEventListener('focusout', tipOff);
  setupPick();
  return EL;
}
const over = new Set();
const INFO = t => `<span class="hi-i" tabindex="0" role="img" aria-label="${t}" data-tip="${t}">i</span>`;
// 도움말 아이콘을 눌러도 옆 라디오가 골라지지 않게
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.hi-i')) e.preventDefault(); }, true);
function showTip(b) {
  if (!EL || !b.dataset.tip) return;
  const t = EL.tip; t.textContent = b.dataset.tip; t.hidden = false;
  const r = b.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
  t.style.top = Math.max(8, r.top - h - 8) + 'px';
}
function hideTip() { if (EL) EL.tip.hidden = true; }

// ───────── 종이 바탕 ─────────
// 그림과 같은 셰이더(FS_PAPER)를 화면 밖 WebGL 캔버스에서 그려 2D 캔버스에 옮김. 무늬 좌표를 그림의 논리 좌표에 맞춰 이음매가 없게
//  dst: 2D 캔버스, rect: dst 안에서 그림이 놓인 자리(px, 위에서), logical: 그림의 내부 해상도
const BG = { c: null, gl: null, prog: null, buf: null };
function paperTo(dst, kind, rect, logical) {
  const W = dst.width, Hh = dst.height;
  if (!BG.gl) {
    BG.c = document.createElement('canvas');
    const g = BG.gl = BG.c.getContext('webgl', { preserveDrawingBuffer: true });
    if (!g) return false;
    const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; };
    const p = BG.prog = g.createProgram();
    g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos,0.0,1.0); }'));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, FS_PAPER)); g.linkProgram(p);
    BG.buf = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, BG.buf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), g.STATIC_DRAW);
  }
  const g = BG.gl, p = BG.prog; if (!g) return false;
  if (BG.c.width !== W || BG.c.height !== Hh) { BG.c.width = W; BG.c.height = Hh; }
  g.viewport(0, 0, W, Hh); g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, BG.buf);
  const loc = g.getAttribLocation(p, 'a_pos'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  const k = rect.w / logical.w;                                       // 논리 1px 당 캔버스 px
  g.uniform2f(g.getUniformLocation(p, 'u_res'), logical.w, logical.h);
  g.uniform3fv(g.getUniformLocation(p, 'u_col'), PAPER_COL[kind] || PAPER_COL.silk);
  g.uniform1f(g.getUniformLocation(p, 'u_silk'), kind === 'silk' ? 1 : 0);
  g.uniform2f(g.getUniformLocation(p, 'u_off'), -rect.x, -(Hh - rect.y - rect.h));
  g.uniform1f(g.getUniformLocation(p, 'u_sc'), k);
  g.uniform1f(g.getUniformLocation(p, 'u_vig'), 0);
  g.drawArrays(g.TRIANGLES, 0, 6);
  dst.getContext('2d').drawImage(BG.c, 0, 0);
  return true;
}
function setPaperColor(kind) {
  const col = (PAPER_COL[kind] || PAPER_COL.silk).map(v => Math.round(v * 255 * 0.97));
  root.style.setProperty('--hang-paper', `rgb(${col.join(',')})`);
}
// 화면 바탕(#hangBg): 화면 크기(장치 px)
function drawBg(kind, rect, logical) {
  const c = EL.bg, d = DPR();
  c.width = Math.round(innerWidth * d); c.height = Math.round(innerHeight * d);
  c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px';
  paperTo(c, kind, { x: rect.x * d, y: rect.y * d, w: rect.w * d, h: rect.h * d }, logical);
  setPaperColor(kind);
}
const paperKind = () => (window.Brush && scene && scene.plan && Brush.paperOf(scene.plan)) || (scene && scene.paper) || 'silk';
function addVig(g, w, h) {
  const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) / 2);
  gr.addColorStop(0, 'rgba(70,50,25,0)'); gr.addColorStop(1, 'rgba(70,50,25,0.14)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
const contain = (r, aw, ah) => { let w = aw, h = aw / r; if (h > ah) { h = ah; w = ah * r; } return { x: (aw - w) / 2, y: (ah - h) / 2, w, h }; };

// ───────── 그리기 ─────────
const FRESH = { region: 'auto', rockLay: 'auto', plant: 'auto', card: 'auto', rockMode: 'auto', rock: true, paper: 'auto', style: 'auto', template: 'auto',
  nClumps: 0, flower: 'auto', inkMode: 'two', selLegacy: false, debug: false };
// 새 그림: 편집기에서 고정해 둔 선택은 쓰지 않고 모두 자동으로. sib 가 있으면 그 양식·화풍·바탕을 이어받음(병풍 형제 그림)
function fresh(seed, format, aspect, sib) {
  Object.assign(P, FRESH, { seed, format, handOv: {} });
  if (sib) {
    if (sib.paper) P.paper = sib.paper;
    if (sib.style) P.style = sib.style;
    if (sib.region && sib.region !== 'default' && (!window.Region || !Region.mass || Region.mass({ region: sib.region, format, rockLay: 'auto', plant: 'auto' }) > 1e-12)) P.region = sib.region;
    if (sib.hand && !OLD_BP) P.handOv = Object.assign({}, sib.hand);   // 같은 손: 꽃 화파·먹·갈필·잎 굵기 (편집기 '그림 세부'의 고정과 같은 길, region.js shape)
  }
  if (aspect) P.aspect = aspect; else delete P.aspect;
  paperOv();
  if (window.PicEdit) PicEdit.set(null, true);
  Inscribe.O.mode = H.cfg.ins; Inscribe.O.lock = false; Inscribe.O.ov = {};
  if (window.syncRock) syncRock();
}
function useState(st) {
  delete P.aspect; Exporter.applyState(clone(st), true);
  if (!(st.P && st.P.aspect > 0)) delete P.aspect;
  paperOv();
}
// 설정의 바탕(화선지·비단)이 자동이 아니면 그림의 바탕을 덮음
function paperOv() { H.paperBase = P.paper; const v = H.cfg && H.cfg.paper; if (v === 'paper' || v === 'silk') P.paper = v; }
const keepBase = st => { if (st && st.P && H.paperBase !== undefined) st.P.paper = H.paperBase; return st; };   // 상태에는 그림 본래의 바탕을 둠(자동으로 되돌릴 때)
// 바탕을 바꾸면 지금 그림(병풍은 모든 폭)을 같은 그림 그대로 바탕만 바꿔 다시 그림
function setPaperNow() {
  if (H.cfg.layout === 'screen') { for (const p of H.panels) p.bmp = null; show({}); }
  else show({ resize: true });
}
async function waitIns() { await sleep(30); await Promise.race([Promise.resolve(Inscribe.pending).catch(() => {}), sleep(15000)]); }
function needS(cssW, s = 1) { const k = Math.ceil(cssW * DPR() * s / cv.width - 0.15); return clamp(k, 1, Math.min(4, typeof maxHiScale === 'function' ? maxHiScale() : 1)); }
// 지금 장면 한 장(그림 + 화제). S>1 이면 S배로 다시 그림
function picture(S) {
  const pic = document.createElement('canvas');
  if (S > 1 && typeof renderHi === 'function') {
    const p = renderHi(S); pic.width = p.width; pic.height = p.height;
    const g = pic.getContext('2d'); g.drawImage(p, 0, 0);
    if (Inscribe.renderHi) g.drawImage(Inscribe.renderHi(p.width / cv.width), 0, 0);
  } else {
    render(); pic.width = cv.width; pic.height = cv.height;
    const g = pic.getContext('2d'); g.drawImage(cv, 0, 0, pic.width, pic.height); g.drawImage($('ins'), 0, 0, pic.width, pic.height);
  }
  return pic;
}

// 한 폭: 그림(#frame)을 영역 안에 가득(contain), 화면 전체에 종이
function placeOne() {
  const a = areaOf(H.cfg, H.fromUrl), r = cv.width / cv.height;
  let b = contain(r, a.w, a.h); if (Math.abs(r - a.r) / a.r < 0.01) b = { x: 0, y: 0, w: a.w, h: a.h };
  const rect = H.rect = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) };
  const fr = $('frame'); fr.style.left = rect.x + 'px'; fr.style.top = rect.y + 'px';
  for (const c of [cv, $('ins'), $('ov'), EL.hi, EL.hiT]) { c.style.width = rect.w + 'px'; c.style.height = rect.h + 'px'; }
  H.kind = paperKind();
  drawBg(H.kind, rect, { w: cv.width, h: cv.height });
  applyLive();
}
const fillsScreen = () => !!H.rect && H.rect.x === 0 && H.rect.y === 0 && H.rect.w === innerWidth && H.rect.h === innerHeight;
async function hiOverlay() {
  const tok = H.token;
  hideHi();
  if (H.cfg.layout !== 'one' || (window.DrawAnim && DrawAnim.busy())) return;
  if (P.windOn && !H.paused) { liveText(true); return; }   // 바람: 그림은 실시간 해상도로, 화제만 고화질 덮개
  const S = needS(H.rect.w); if (S < 2) return;
  await sleep(60); if (tok !== H.token) return;
  const p = picture(S); if (tok !== H.token || (P.windOn && !H.paused)) return;
  EL.hi.width = p.width; EL.hi.height = p.height; EL.hi.getContext('2d').drawImage(p, 0, 0); EL.hi.hidden = false;
}
async function drawOne(o) {
  const c = H.cfg, a = areaOf(c, H.fromUrl);
  let seed = null, fmt = null, fit = true;
  if (o.next) seed = (Math.random() * 1e6) | 0;
  else if (o.today || (o.first && c.change === 'day')) { seed = todaySeed(0); fmt = 'auto'; fit = false; }   // 오늘의 난: 편집기와 같은 그림(시드가 정한 화폭 그대로)
  else if (o.resize && H.curFresh != null) { seed = H.curFresh; if (!H.curFit) { fmt = H.curFmt; fit = false; } }
  else if (!H.cur) seed = (Math.random() * 1e6) | 0;
  if (seed != null) {
    if (c.format !== 'auto') { fmt = c.format; fit = false; }
    else if (!fmt) { if (o.next || !H.cur) ({ fmt, fit } = pickFormat(a.r, c.mix)); else { fmt = nearestFormat(a.r); fit = true; } }
    fresh(seed, fmt, fit ? +a.r.toFixed(4) : 0);   // 맞는 화폭은 화면비로 꽉 채우고, 아니면 제 비율로 가운데(남는 곳은 같은 종이)
  } else useState(H.cur);
  P.windOn = c.wind > 0 && !H.paused; P.wind = c.wind;
  regen(); await waitIns();
  H.cur = keepBase(Exporter.getState()); H.curFresh = seed; H.curFmt = fmt; H.curFit = fit; H.curTall = isColumnScene();
  EL.panels.hidden = true; $('frame').style.visibility = '';
  placeOne(); render();
  return true;
}

// ───────── 병풍 ─────────
function geoOf() {
  const a = areaOf(H.cfg, H.fromUrl), N = H.cfg.panels || autoPanels(a.r);
  return { a, N, pw: a.w / N, ph: a.h, ratio: (a.w / N) / a.h };
}
const slotRect = (g, i) => ({ x: Math.round(i * g.pw), y: 0, w: Math.round((i + 1) * g.pw) - Math.round(i * g.pw), h: g.ph });
// 폭 하나를 그려 비트맵으로 (s: 저장용 배율). 처음 그림(상태)은 원래 화폭 그대로 가운데 두고 남는 곳은 같은 종이
async function renderPanel(p, g, s = 1) {
  const d = DPR();
  if (p.state && !p.fresh) useState(p.state);
  else {
    // 시드 고르기: 미리 본 쪽은 열에 아홉 넘게 맞음(카드 D·N 등에서 가끔 뒤집힘). 그린 뒤 어긋나면 다음 후보로 두 번까지
    const i = H.panels.indexOf(p);
    if (p.search && H.sib && !OLD_BP && p.var == null && i >= 0) p.var = varAt(i);
    const cand = p.search && H.sib && !OLD_BP ? pickSeed(p, g.ratio) : null;
    p.search = false;
    // (b) 글이면 한 벌의 글 자리(같은 높이·같은 쪽)에 먹이 덜 낀 후보를 함께 봄. 다 어긋나면 가장 나은 후보로 다시 그림
    const tside = p.ins === 'uni' && H.sib && H.sib.uni && H.sib.uni.side;
    let best = null;
    for (let k = 0; ; k++) {
      if (cand) p.seed = cand[k].sd;
      freshPanel(p.seed, g.ratio, p);
      if (p.ins && !OLD_BP) Inscribe.O.mode = p.ins === 'uni' ? 'always' : p.ins;
      P.windOn = false; regen();
      if (!cand) break;
      const sideOk = !cand[k].side || (scene.plan && scene.plan.s < 0 ? 'right' : 'left') === cand[k].side;
      const ink = tside ? textInk(tside) : 0, bad = (sideOk ? 0 : 1) + (ink > 0.03 ? 1 + ink : 0);
      if (!best || bad < best.bad) best = { k, bad };
      if (bad === 0 || k + 1 >= cand.length || cand[k + 1].sc < cand[0].sc - 4) {
        if (bad > best.bad) { p.seed = cand[best.k].sd; freshPanel(p.seed, g.ratio, p); if (p.ins) Inscribe.O.mode = p.ins === 'uni' ? 'always' : p.ins; regen(); }
        break;
      }
    }
  }
  P.windOn = false; if (p.state && !p.fresh) regen();
  // 처음 그림의 화폭 비율이 폭과 많이 다르면(8폭의 가는 폭 등) 같은 시드·같은 선택으로 폭 비율에 맞춰 다시 지음. 그대로 두면 폭 아래쪽에 작게 놓여 형제 폭과 따로 놂 (2차)
  if (p.first && !OLD_BP && Math.abs(cv.width / cv.height - g.ratio) / g.ratio > 0.08) { P.aspect = +g.ratio.toFixed(4); regen(); }
  await waitIns();
  if (p.first || !H.sib) { H.sib = sibOf(); H.sibFrom = p; }
  if (!OLD_BP) await panelText(p);
  const sp = Inscribe.dbg && Inscribe.dbg.spec && Inscribe.dbg.spec();
  p.hasText = !!(sp && sp.text && sp.text.on && (sp.text.id || sp.text.custom));
  p.side = scene.plan && scene.plan.s < 0 ? 'right' : 'left';
  { const L = scene.layout; p.info = { region: L.region && L.region.key, card: L.cardId, arch: L.region ? (L.rock === false ? 'none' : L.rockArch || 'none') : null, flower: scene.plan.flowerType || null,
    d: L.region && L.region.lat ? +L.region.lat.d.toFixed(2) : null, theme: H.sib && H.sib.theme ? H.sib.theme.key : null, var: p.var ?? null, text: sp && sp.text && sp.text.on ? sp.text.id : null }; }   // 확인용(개발): 이 폭이 실제로 뽑은 것
  p.state = keepBase(Exporter.getState());
  const out = document.createElement('canvas'); out.width = Math.round(g.pw * d * s); out.height = Math.round(g.ph * d * s);
  const r = cv.width / cv.height, gx = out.getContext('2d');
  if (Math.abs(r - out.width / out.height) / r < 0.01) gx.drawImage(picture(needS(g.pw, s)), 0, 0, out.width, out.height);
  else {
    const b = contain(r, out.width, out.height);
    if (b.y > 0) b.y = scene.layout.kind === 'hang' ? 0 : out.height - b.h;   // 남는 세로는 한쪽에만: 현애는 위 경계에, 나머지는 아래 경계에 붙임
    paperTo(out, paperKind(), b, { w: cv.width, h: cv.height });
    gx.drawImage(picture(needS(b.w / d)), b.x, b.y, b.w, b.h);
  }
  return out;
}
// 형제 폭: 처음 그림에서 물려받은 것(H.sib) + 이 폭의 주제 변형(p.var)을 P 에 실음
function freshPanel(seed, ratio, p) {
  fresh(seed, 'tall', +ratio.toFixed(4), H.sib);
  const th = H.sib && H.sib.theme;
  if (!OLD_BP && BP_COLUMN_ONLY && (!p || p.var == null || !th)) {   // 처음 그림 없는 병풍(오늘의 난)의 첫 폭, 다시 그린 폭도 바위 기둥
    P.rockLay = mulberry32(hashKey(seed | 0, 'screen:arch'))() < 0.5 ? 'B' : 'D';
    if (window.Region && Region.mass && P.region !== 'auto' && !(Region.mass({ region: P.region, format: 'tall', rockLay: P.rockLay, plant: 'auto' }) > 1e-12)) P.region = 'auto';
    if (window.syncRock) syncRock();
    return;
  }
  if (OLD_BP || !p || p.var == null || !th) return;
  const v = th.v[p.var % th.v.length];
  P.rockLay = v.rockLay;
  // 물려받은 양식으로 그 바위를 그릴 수 없으면(조합 확률 0) 양식만 풂. 화풍·손·바탕은 그대로
  if (window.Region && Region.mass && P.region !== 'auto' && !(Region.mass({ region: P.region, format: 'tall', rockLay: P.rockLay, plant: 'auto' }) > 1e-12)) P.region = 'auto';
  if (window.syncRock) syncRock();
}

// ── 한 벌로 묶기 (2차 설계) ──
// 형제 폭이 물려받는 것: 양식·화풍·바탕 + 같은 손(꽃 화파·먹 농담 방식·먹 양·갈필·잎 굵기) + 주제(모티프와 반복 규칙) + 빽빽함 + 처음 그림의 勢 쪽 + 화제 꼴
const rockCls = a => (!a || a === 'none' ? 'none' : window.Region && Region.BIG && Region.BIG.includes(a) ? 'big' : 'small');
// 주제: 처음 그림의 바위 원형에서 읽음. v: 변형들(폭마다 차례로 돌아감, 처음 그림 = v[0]). 勢 쪽은 모든 주제에서 폭마다 번갈아(거울)
// 베타(2026-12-11 사용자 결정): 처음 그림과 상관없이 형제 폭은 늘 '바위 기둥'(B). 사선 능선·현애 번갈이 등은 다양성은 있으나 아직 어색해 뺌.
// 다시 살리려면 BP_COLUMN_ONLY 를 false 로
const BP_COLUMN_ONLY = true;
function themeOf(arch) {
  if (BP_COLUMN_ONLY) {
    // 처음 그림의 배치(B 바위 기둥 / D 가운데 큰 바위)를 따름. 한 벌 넷 가운데 하나(25%)는 둘을 번갈아 섞음
    const own = arch === 'D' ? 'D' : 'B', other = own === 'D' ? 'B' : 'D';
    const mix = mulberry32(hashKey(P.seed | 0, 'screen:mix'))() < 0.25;
    const name = { B: '바위 기둥', D: '가운데 큰 바위' };
    return mix ? { key: 'mixBD', label: name[own] + (own === 'B' ? '과 ' : '와 ') + name[other] + ' 번갈이', v: [{ rockLay: own }, { rockLay: other }] }
      : { key: own === 'B' ? 'column' : 'center', label: name[own] + ', 좌우 번갈이', v: [{ rockLay: own }] };
  }
  if (arch === 'A1' || arch === 'A2') return { key: 'edge', label: '테두리에서 들어온 바위, 좌우 번갈이', v: [{ rockLay: 'A' }] };
  if (arch === 'F') return { key: 'ridge', label: '사선 능선 바위, 좌우 번갈이', v: [{ rockLay: 'F' }] };
  if (arch === 'B') return { key: 'column', label: '바위 기둥, 좌우 번갈이', v: [{ rockLay: 'B' }] };
  if (arch === 'D') return { key: 'center', label: '가운데 큰 바위 반복', v: [{ rockLay: 'D' }] };
  if (arch === 'E') return { key: 'hang', label: '현애와 테두리 바위의 난 번갈이', v: [{ rockLay: 'E' }, { rockLay: 'A' }] };
  return { key: 'ground', label: arch === 'none' ? '땅의 난과 현애 번갈이' : '돌 곁의 난과 현애 번갈이', v: [{ rockLay: arch === 'C1' || arch === 'C2' ? arch : 'none' }, { rockLay: 'E' }] };
}
function sibOf() {
  const L = scene.layout, h = L.hand || {}, hand = {};
  for (const k of ['inkMode', 'ink', 'dry', 'width']) if (h[k] != null && h[k] !== 'auto') hand[k] = h[k];
  if (scene.plan && scene.plan.flowerType && scene.leaves.some(l => l.role === 'stalk')) hand.flower = scene.plan.flowerType;
  const arch = L.region ? (L.rock === false ? 'none' : L.rockArch || 'none') : (scene.rocks && scene.rocks.length ? 'C1' : 'none');
  const dense = L.region && L.region.lat ? L.region.lat.d >= 0.5 : true;
  const theme = themeOf(arch);
  theme.label = (dense ? '무성한 난 · ' : '성근 난 · ') + theme.label;
  return { region: (L.region && L.region.key) || 'auto', style: L.style, paper: paperKind(), hand, rock: rockCls(arch), arch, dense, theme,
    side: scene.plan && scene.plan.s < 0 ? 'right' : 'left', uni: uniOf() };
}
// 勢 쪽(앵커·바위가 붙는 쪽) 미리 보기: 영역 카드 계획(compose.js cardTall·stonePlan·cardLegacy)은 모두 틀 난수 'plan:frame' 의 첫 값으로 쪽을 정함
const frameSide = sd => (mulberry32(hashKey(sd, 'plan:frame'))() < 0.5 ? 'left' : 'right');
// 자리 i 의 주제 변형: 처음 그림(바탕 폭)에서 몇 폭 떨어졌는가로 돌아감
function varAt(i) { const fi = H.panels.indexOf(H.sibFrom), th = H.sib && H.sib.theme; return th ? Math.abs(i - Math.max(0, fi)) % th.v.length : 0; }
// 자리 i 에서 바라는 것: 쪽은 처음 그림에서 한 폭마다 번갈아(맞닿은 두 폭이 거울), 빽빽함은 처음 그림과 같게
function wantOf(i) {
  const L = H.panels, ref = H.sib || {}, fi = Math.max(0, L.indexOf(H.sibFrom)), s0 = ref.side || 'left';
  let side = Math.abs(i - fi) % 2 ? (s0 === 'left' ? 'right' : 'left') : s0;
  // 현애 변형은 쪽을 정하지 않음: 매달린 포기가 위를 차지하므로 글 자리(한 벌에 한 쪽)를 비우는 쪽이 먼저 (renderPanel 의 글 자리 확인)
  const p = L[i], th = ref.theme;
  if (p && p.var != null && th && th.v[p.var % th.v.length].rockLay === 'E' && p.ins === 'uni') side = null;
  return { side, dense: ref.dense !== false };
}
// 시드 고르기: decide()(카드·바위 원형·영역 커널만 정함, 장면은 짓지 않음)로 후보를 보고 바라는 것에 가장 맞는 시드. 후보는 원래 시드에서 정해진 차례라 오늘의 난도 같은 병풍
//  바위 원형은 주제 변형이 P.rockLay 로 고정함(freshPanel). 여기서는 쪽 4 · 글과 다투는 카드(H 글씨와 반분·I 글씨 속의 난) 피하기 3 · 빽빽함 1
function pickSeed(p, ratio) {
  const i = H.panels.indexOf(p);
  if (i < 0 || typeof decide !== 'function' || typeof hashKey !== 'function') return [{ sd: p.seed, sc: 0, side: null }];
  const w = wantOf(i);
  freshPanel(p.seed, ratio, p);
  const top = [];                                                      // 점수 높은 차례로 몇 개 (그린 뒤 쪽이 어긋나면 다음 것으로, renderPanel)
  for (let k = 0; k < 200; k++) {
    const sd = k ? (mulberry32(hashKey(p.seed, 'screen:' + k))() * 1e6) | 0 : p.seed;
    let dec; try { dec = decide(sd, P); } catch (e) { continue; }
    const L = dec.card; if (!L.region || L.format !== 'tall') continue;
    const dd = dec.region.lat ? dec.region.lat.d : 0.5;
    const sc = (!w.side || frameSide(sd) === w.side ? 4 : 0) + (!['H', 'I'].includes(L.cardId) ? 3 : 0) + ((w.dense ? dd >= 0.5 : dd < 0.5) ? 1 : 0);
    top.push({ sd, sc, side: w.side }); top.sort((x, y) => y.sc - x.sc); if (top.length > 6) top.length = 6;
    if (top.length === 6 && top[5].sc >= 8) break;
  }
  return top.length ? top : [{ sd: p.seed, sc: 0, side: w.side }];
}

// ── 글 ──
// 두 방식 (사용자 2026-12-11): (b) 폭마다 같은 꼴의 화제(같은 글자 수·줄 수·높이) + 인장 — 기본('자동')
//                              (a) 왼쪽 끝 폭에만 화제(또는 관지·인장), 다른 폭은 글·인장 없음 — '모두'·'관지·인장만'
// 폭의 글 몫 p.ins: 'uni'(b) | 'always'·'kuan'(a 의 끝 폭) | 'none'
function assignIns() {
  if (OLD_BP) return;
  const L = H.panels, m = H.cfg.ins;
  const free = [...L.keys()].filter(i => !L[i].first && L[i].ins == null);
  if (m === 'auto' || m === 'none') { free.forEach(i => { L[i].ins = m === 'auto' ? 'uni' : 'none'; }); return; }
  const holder = L.some((q, i) => !q.first && !free.includes(i) && (q.ins === 'always' || q.ins === 'kuan'));
  free.forEach((i, k) => { L[i].ins = k === 0 && !holder ? m : 'none'; });
}
// (b) 의 꼴: 줄마다 글자 수가 같은 시구 가운데 두 줄 5자(또는 4자)를 바탕 폭의 시드로 하나. 7자 두 줄·네 줄은 가는 폭에서 그림과 너무 다퉈 뺌. 글씨체는 바탕 폭의 해서체
function uniOf() {
  const lib = (window.Calli && Calli.textLib) || [];
  const shape = t => { const ls = t.text.split('/').filter(Boolean); return ls.length >= 2 && ls.length <= 4 && ls.every(l => l.length === ls[0].length) ? ls.length + 'x' + ls[0].length : null; };
  const by = {};
  for (const t of lib) { const k = shape(t); if (k && ['2x4', '2x5'].includes(k)) (by[k] = by[k] || []).push(t); }
  const ks = Object.keys(by).filter(k => by[k].length >= 12).sort();
  if (!ks.length) return null;
  const r = mulberry32(hashKey(P.seed | 0, 'screen:uni'));
  const key = ks.includes('2x5') && r() < 0.6 ? '2x5' : ks[Math.floor(r() * ks.length)];
  const pool = by[key].slice().sort((a, b) => (b.orchid ? 1 : 0) - (a.orchid ? 1 : 0) || String(a.id).localeCompare(String(b.id))).map(t => t.id);
  const sp = Inscribe.dbg.spec(), presets = Calli.CALLI_PRESETS || {};
  let hand = sp && sp.hand; if (!presets[hand] || /흘린|행초|행서/.test(hand)) hand = presets['손글씨 해서'] ? '손글씨 해서' : Object.keys(presets)[0];
  const [k, m] = key.split('x').map(Number);
  // 인장은 한 벌에 하나: 바탕 폭(처음 그림)의 인장(글귀·백문/주문·꼴·찍기)을 모든 폭에
  const sl = (sp && sp.seal) || {}, seal = { phrase: sl.phrase, kind: sl.kind, shape: sl.shape, seed: sl.seed, opts: Object.assign({}, sl.opts) };
  return { key, k, m, pool, hand, seal };
}
// (b) 의 글 상자 꼴: 글자 크기는 화폭 높이의 3.6%(폭이 좁으면 폭의 40% 안으로), 위 끝은 높이의 5%, 테두리에서 폭의 7%
function uniBox(u, W, Hh) {
  const prm = Object.assign({}, Calli.CALLI_DEFAULT, Calli.CALLI_PRESETS[u.hand], { flow: 0, size: 1 });
  let cs = Hh * 0.036;
  const wOf = q => (u.k * prm.colGap + 0.3) * q, hOf = q => (u.m * prm.gap + 0.3) * q / 0.92;
  if (wOf(cs) > W * 0.4) cs = W * 0.4 / (u.k * prm.colGap + 0.3);
  const bw = wOf(cs), bh = hOf(cs), mg = W * 0.07;
  return { prm, cs, bw, bh, y: Hh * 0.05, xL: mg, xR: W - mg - bw };
}
// 지금 그림(글씨 층 빼고)에서 (b) 글 상자 자리(조금 넓힌 것)의 먹 낀 픽셀 비율. 잎·꽃·바위 모두 셈. side: 'L'|'R'
function textInk(side) {
  const u = H.sib && H.sib.uni; if (!u) return 0;
  const W = cv.width, Hh = cv.height, b = uniBox(u, W, Hh), x0 = side === 'L' ? b.xL : b.xR;
  render();
  const k = 0.25, sm = document.createElement('canvas'); sm.width = Math.max(1, Math.round(W * k)); sm.height = Math.max(1, Math.round(Hh * k));
  const sg = sm.getContext('2d', { willReadFrequently: true }); sg.drawImage(cv, 0, 0, sm.width, sm.height);
  const px = sg.getImageData(0, 0, sm.width, sm.height).data, lum = i => px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
  const a = []; for (let i = 0; i < px.length; i += 4 * 97) a.push(lum(i)); a.sort((m, n) => m - n);
  const ref = a[Math.floor(a.length * 0.7)];                                  // 종이 밝기
  const pad = b.cs * 0.5; let n = 0, t = 0;
  for (let yy = Math.max(0, Math.floor((b.y - pad) * k)); yy < Math.min(sm.height, (b.y + b.bh + pad) * k); yy++)
    for (let xx = Math.max(0, Math.floor((x0 - pad) * k)); xx < Math.min(sm.width, (x0 + b.bw + pad) * k); xx++) { t++; if (lum((yy * sm.width + xx) * 4) < ref - 28) n++; }
  return t ? n / t : 0;
}
// 폭의 글을 규칙대로: (b) 같은 꼴의 상자를 모든 폭에서 같은 높이·같은 쪽에 · (a)·없음 의 다른 폭은 글·인장을 지움
async function panelText(p) {
  const sp = Inscribe.dbg && Inscribe.dbg.spec && Inscribe.dbg.spec(); if (!sp) return;
  const m = H.cfg.ins, mode = p.first ? (m === 'auto' ? 'uni' : m === 'none' ? 'none' : 'strip') : p.ins;
  if (mode === 'none' || mode === 'strip') { sp.text.on = false; sp.kuan.on = false; sp.seal.on = false; await Inscribe.rebuild(); return; }
  if (mode !== 'uni') return;
  const u = H.sib && H.sib.uni; if (!u) return;
  // 한 벌의 글 쪽: 바탕 폭(처음 그림)에서 먹이 덜 낀 쪽. 같으면 오른쪽(첫 줄이 오른쪽에서 시작하는 세로쓰기)
  if (!u.side) { const l = textInk('L'), r = textInk('R'); u.side = l + 0.01 < r ? 'L' : 'R'; }
  const c = $('ins'), W = c.width, Hh = c.height, b = uniBox(u, W, Hh), x = u.side === 'L' ? b.xL : b.xR;
  p.dbgText = { side: u.side, ink: +textInk(u.side).toFixed(3) };
  // 글: 꼴이 같은 글 가운데 폭 시드로 하나. 다른 폭과 겹치지 않게
  const used = new Set(H.panels.filter(q => q !== p && q.info && q.info.text).map(q => q.info.text));
  const seed = p.first ? (P.seed | 0) : (p.seed | 0);
  let j = Math.floor(mulberry32(hashKey(seed, 'screen:text'))() * u.pool.length);
  for (let t = 0; t < u.pool.length && used.has(u.pool[j]); t++) j = (j + 1) % u.pool.length;
  Object.assign(sp.text, { on: true, id: u.pool[j], custom: '', flow: 'verse' });
  sp.kuan.on = false; sp.seal.on = true; sp.seal.pos = null; sp.seal.size = null;
  if (u.seal && u.seal.phrase) Object.assign(sp.seal, { phrase: u.seal.phrase, kind: u.seal.kind, shape: u.seal.shape, seed: u.seal.seed, opts: Object.assign({}, u.seal.opts) });
  sp.hand = u.hand; sp.prm = b.prm; sp.g = null; sp.el = null;
  sp.box = { x: x / W, y: b.y / Hh, w: b.bw / W, h: b.bh / Hh };
  await Inscribe.rebuild();
}
// 폭 그림을 병풍 밖(한 폭·편집기)으로
function outOfPanel(p) { return clone(p.state); }   // 폭 비율(P.aspect)을 지우면 구도가 달라져 다른 그림이 되므로 그대로 둠
// 폭 목록 만들기: 지금 그림이 오른쪽 끝 폭(읽는 차례로 첫 폭)에 '처음 그림'(고정), 나머지는 형제 그림
function makePanels(g, spec) {
  const c = H.cfg, list = [];
  if (spec && spec.seeds) {
    // 주소·병풍 파일의 시드는 이미 고른 것이라 그대로(search 없음). 글 몫·주제 변형이 적혀 있으면 그대로, 없으면(옛 주소) 자리 규칙으로
    // 바탕화면 주소(?wallpaper)로 열면 고정 없이: 바뀔 때 모든 폭이 새로 (처음 그림도). 화면에 걸기 안·병풍 파일은 고정 그대로
    const pin = i => !H.fromUrl && spec.pins.includes(i);
    spec.seeds.forEach((s, i) => list.push(s == null && H.cur ? { state: H.cur, first: true, pinned: pin(i) }
      : { seed: s == null ? (Math.random() * 1e6) | 0 : s, fresh: true, search: s == null, ins: (spec.ins || [])[i] || null, var: (spec.vars || [])[i] ?? null, pinned: pin(i) }));
    while (list.length < g.N) list.unshift({ seed: (Math.random() * 1e6) | 0, fresh: true, search: true });
    if (list.length > g.N) list.splice(0, list.length - g.N);
  } else {
    const firstOk = H.cur && H.curTall && c.change !== 'day';
    for (let i = 0; i < g.N; i++) {
      if (firstOk && i === g.N - 1 && !OLD_BP) list.push({ state: H.cur, first: true, pinned: !H.fromUrl });
      else if (firstOk && OLD_BP && i === Math.floor((g.N - 1) / 2)) list.push({ state: H.cur, first: true, pinned: true });
      else list.push({ seed: c.change === 'day' ? todaySeed(i) : (Math.random() * 1e6) | 0, fresh: true, search: true });
    }
  }
  H.sel = Math.max(0, list.findIndex(p => p.first));
  return list;
}
// 폭 수가 바뀌면(창 크기·폭 수 설정): 처음 그림·고정한 폭은 남기고 왼쪽 끝에서 더하거나 뺌 (처음 그림이 오른쪽 끝에 남게)
function fitPanels(N) {
  const L = H.panels;
  while (L.length > N) { const i = [...L.keys()].find(k => !L[k].first && !L[k].pinned); L.splice(i == null ? 0 : i, 1); }
  while (L.length < N) L.unshift({ seed: H.cfg.change === 'day' ? todaySeed(L.length) : (Math.random() * 1e6) | 0, fresh: true, search: true });
  H.sel = clamp(H.sel, 0, N - 1);
}
async function drawScreen(o) {
  const g = H.geo = geoOf(), tok = H.token;
  if (!H.panels.length || o.rebuild) { H.sib = null; H.sibFrom = null; H.panels = makePanels(g, o.screen); }
  else fitPanels(g.N);
  // 다시 그리는 폭: 새 시드를 자리 규칙으로 다시 고름(search). '모두 새로'는 글 몫도 다시, '다시 그리기'(한 폭)는 글 몫을 그대로
  if (o.renew) for (const p of H.panels) if (!p.pinned) { p.seed = o.day ? todaySeed(H.panels.indexOf(p)) : (Math.random() * 1e6) | 0; p.fresh = true; p.first = false; p.state = null; p.bmp = null; p.search = true; p.ins = null; p.hasText = false; }
  if (o.only != null) { const p = H.panels[o.only]; if (p.first) p.ins = H.cfg.ins === 'auto' ? 'uni' : 'none';   // 처음 그림 폭을 다시 그리면 형제 폭처럼 글 몫을 줌
    p.seed = (Math.random() * 1e6) | 0; p.fresh = true; p.first = false; p.state = null; p.bmp = null; p.search = true; p.hasText = false; }
  // 처음 그림이 없는 병풍(오늘의 난 등): 형제 그림의 바탕이던 폭을 다시 그리면 바탕도 새로(먼저 그리는 폭이 바탕이 됨)
  //  한 폭만 다시 그릴 때는 한 벌의 바탕(양식·손·인장·화제 꼴)을 그대로 둠
  if (o.only == null && H.sibFrom && !H.sibFrom.first && (!H.sibFrom.state || !H.panels.includes(H.sibFrom))) { H.sib = null; H.sibFrom = null; }
  const key = g.N + '|' + Math.round(g.pw) + 'x' + Math.round(g.ph) + '|' + DPR();
  for (const p of H.panels) if (p.key !== key) p.bmp = null;
  $('frame').style.visibility = 'hidden';
  // 처음 그림(형제 그림의 바탕)을 먼저
  const order = [...H.panels.keys()].sort((i, j) => (H.panels[j].first ? 1 : 0) - (H.panels[i].first ? 1 : 0) || (OLD_BP ? i - j : j - i));   // 처음 그림이 없으면 오른쪽 끝(첫 폭)부터
  let n = 0, insDone = false; const todo = order.filter(i => !H.panels[i].bmp).length;
  for (const i of order) {
    const p = H.panels[i]; if (p.bmp) continue;
    if (!p.first && !insDone) { assignIns(); insDone = true; }   // 글 몫은 처음 그림을 그려 화제가 있는지 안 뒤에
    if (todo > 1 && !o.silent) msg(`그리는 중… ${++n} / ${todo}`);
    p.bmp = await renderPanel(p, g); p.key = key;
    if (tok !== H.token || (o.silent && H.pre && H.pre.abort)) return false;
  }
  if (!o.silent) msg('');
  if (o.noCompose) return true;
  composeScreen();
  return true;
}
// 비트맵들을 화면 한 장으로 + 접힌 자리
function composeScreen(scale = 1, bmps) {
  const g = H.geo, d = DPR() * scale, out = scale === 1 ? EL.panels : document.createElement('canvas');
  out.width = Math.round(g.a.w * d); out.height = Math.round(g.a.h * d);
  out.style.width = g.a.w + 'px'; out.style.height = g.a.h + 'px';
  const gx = out.getContext('2d');
  H.panels.forEach((p, i) => { const b = (bmps || [])[i] || p.bmp, x0 = Math.round(i * g.pw * d), x1 = Math.round((i + 1) * g.pw * d); gx.drawImage(b, x0, 0, x1 - x0, out.height); });
  for (let i = 0; i < g.N; i++) {
    const x0 = i * g.pw * d, w = g.pw * d;
    if (i % 2) { gx.fillStyle = 'rgba(70,52,30,0.03)'; gx.fillRect(x0, 0, w, out.height); }
    if (i) {
      const s = Math.max(6, w * 0.035), gr = gx.createLinearGradient(x0 - s, 0, x0 + s, 0), dark = i % 2 ? 'rgba(60,44,24,0.10)' : 'rgba(60,44,24,0.06)';
      gr.addColorStop(0, 'rgba(60,44,24,0)'); gr.addColorStop(0.5, dark); gr.addColorStop(1, 'rgba(60,44,24,0)');
      gx.fillStyle = gr; gx.fillRect(x0 - s, 0, 2 * s, out.height);
      gx.fillStyle = 'rgba(60,44,24,0.16)'; const lw = Math.max(1, d * 0.5); gx.fillRect(Math.round(x0) - lw / 2, 0, lw, out.height);
    }
  }
  if (scale !== 1) return out;
  out.hidden = false; hideHi();
  H.rect = slotRect(g, 0);
  H.kind = H.sib ? H.sib.paper : paperKind();
  drawBg(H.kind, { x: 0, y: 0, w: g.a.w, h: g.a.h }, { w: Math.round(g.a.w), h: Math.round(g.a.h) });
  syncScreenUI();
  return out;
}
// 고른 폭 테두리 · 처음 그림 · 고정 표시 · 폭 아래 작은 막대
function syncScreenUI() {
  if (!EL) return;
  const on = H.on && H.cfg.layout === 'screen' && H.panels.length && H.geo;
  root.classList.toggle('hang-screen', !!on);
  if (!on) return;
  const g = H.geo, s = slotRect(g, H.sel);
  Object.assign(EL.pick.style, { left: '0px', top: '0px', width: g.a.w + 'px', height: g.a.h + 'px' });
  Object.assign(EL.sel.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h + 'px' });
  EL.marks.innerHTML = H.panels.map((p, i) => {
    const r = slotRect(g, i);
    return (p.first ? `<span class="hm" style="left:${r.x + 8}px;top:${r.y + 8}px">처음 그림</span>` : '') +
      (p.pinned ? `<span class="hm" style="left:${r.x + r.w - 30}px;top:${r.y + 8}px" aria-label="고정됨">${PIN_SVG}</span>` : '');
  }).join('');
  const p = H.panels[H.sel], pb = EL.mini.querySelector('[data-m=pin]');
  pb.textContent = p.pinned ? '고정됨' : '고정'; pb.classList.toggle('on', !!p.pinned); pb.setAttribute('aria-pressed', p.pinned ? 'true' : 'false');
  pb.dataset.tip = p.pinned ? '고정돼 있어요. \'모두 새로\'나 바뀔 시간이 되어도 이 그림은 남아요. 풀면 다음에 바뀔 때 함께 바뀌어요.'
    : '고정하면 \'모두 새로\'나 바뀔 시간이 되어도 이 그림은 남아요. 풀면 다음에 바뀔 때 함께 바뀌어요.';
  EL.mini.querySelector('[data-m=left]').disabled = H.sel === 0;
  EL.mini.querySelector('[data-m=right]').disabled = H.sel === H.panels.length - 1;
  const mw = EL.mini.offsetWidth || 300;   // 양 끝 폭이면 화면 밖으로 밀리며 글자가 세로로 접히지 않게 안쪽으로
  EL.mini.style.left = clamp(s.x + s.w / 2, mw / 2 + 8, innerWidth - mw / 2 - 8) + 'px'; EL.mini.style.top = '';
  EL.mini.style.bottom = (innerHeight - g.a.h + 90) + 'px';
}
// 폭 고르기 · 끌어서 옮기기
function setupPick() {
  let down = null;
  const slotAt = x => (H.geo ? clamp(Math.floor(x / H.geo.pw), 0, H.panels.length - 1) : 0);
  EL.pick.addEventListener('pointerdown', e => { if (H.busy) return; down = { x: e.clientX, i: slotAt(e.clientX), drag: false }; EL.pick.setPointerCapture(e.pointerId); });
  EL.pick.addEventListener('pointermove', e => {
    if (!down) return;
    if (!down.drag && Math.abs(e.clientX - down.x) > 12) { down.drag = true; dragging = true; }
    if (down.drag) { const j = slotAt(e.clientX), r = slotRect(H.geo, j); Object.assign(EL.sel.style, { left: r.x + 'px', width: r.w + 'px' }); EL.sel.classList.add('drop'); }
  });
  const end = e => {
    if (!down) return;
    const j = slotAt(e.clientX), d0 = down; down = null; dragging = false; EL.sel.classList.remove('drop');
    if (d0.drag && j !== d0.i) movePanel(d0.i, j); else selectPanel(d0.drag ? d0.i : j);
  };
  EL.pick.addEventListener('pointerup', end); EL.pick.addEventListener('pointercancel', () => { down = null; dragging = false; EL.sel.classList.remove('drop'); syncScreenUI(); });
}
function selectPanel(i) { if (!H.panels.length) return; H.sel = clamp(i, 0, H.panels.length - 1); syncScreenUI(); }
function movePanel(i, j) {
  if (H.busy || !H.panels.length) return;
  j = clamp(j, 0, H.panels.length - 1); if (i === j) return selectPanel(i);
  const [p] = H.panels.splice(i, 1); H.panels.splice(j, 0, p); H.sel = j;
  composeScreen(); touch();
}
async function miniAct(m) {
  if (!H.on || H.busy) { if (H.busy) flash('그리는 중이에요'); return; }
  const i = H.sel, p = H.panels[i];
  if (m === 'left') movePanel(i, i - 1);
  else if (m === 'right') movePanel(i, i + 1);
  else if (m === 'pin') { p.pinned = !p.pinned; syncScreenUI(); touch(); const b = EL.mini.querySelector('[data-m=pin]'); if (document.activeElement === b || b.matches(':hover')) showTip(b); }
  else if (m === 'redraw') show({ only: i });
  else if (m === 'save') togglePop(EL.save, EL.mini.querySelector('[data-m=save]'), () => renderSave('panel'), EL.mini);
}

// ───────── 보이기 · 바뀌기 ─────────
function msg(t) { if (EL) { EL.msg.textContent = t; EL.msg.hidden = !t; } }
let flashT = 0;
function flash(t) { if (!EL) return; clearTimeout(flashT); msg(t); if (t) flashT = setTimeout(() => msg(''), 1600); }
// 바뀌는 방식: 앞 화면을 덮개로 떠 두고 새 화면을 다 그린 뒤 천천히 걷어 냄(교차 페이드).
//  order: 'together'(병풍 폭을 한꺼번에). 붓으로 그리며 바뀌기를 넣을 때 'left'·'right'(폭 차례로)를 받을 자리
const transitions = {
  async fade(change, o) {
    const cov = EL.cover;
    if (o.first) { cov.hidden = true; await change(); return; }
    snapshot(cov); cov.style.transition = 'none'; cov.style.opacity = '1'; cov.hidden = false;
    const ok = await change(); if (ok === false) return;
    await sleep(30); cov.style.transition = 'opacity 2.4s ease'; cov.style.opacity = '0';
    await sleep(2500); if (cov.style.opacity === '0') cov.hidden = true;
  },
  // 붓으로 그리며 바뀌기 (한 폭만): 새 그림을 지은 뒤 빈 종이부터 (drawanim.js)
  //  화제를 짓는 동안 새 그림이 비치지 않게 앞 화면을 덮어 두었다가, 빈 종이에서 시작한 뒤 걷어 냄
  async draw(change) {
    const cov = EL.cover;
    snapshot(cov); cov.style.transition = 'none'; cov.style.opacity = '1'; cov.hidden = false;
    const ok = await change(); if (ok === false) { cov.hidden = true; return; }
    drawNow();
    await sleep(30); cov.style.transition = 'opacity .8s ease'; cov.style.opacity = '0';
    await sleep(850); if (cov.style.opacity === '0') cov.hidden = true;
  },
};
// 빈 종이부터 그리기. 끝나면(다 그림·바로 완성) 고해상도 덮개를 다시
function drawNow() {
  hideHi();
  if (DrawAnim.start() === false) return;
  syncBar();
  const off = DrawAnim.on(ev => { off(); syncBar(); if (H.on && ev !== 'abort') { H.token++; hiOverlay(); } });
}
H.transitions = transitions;
// 지금 보이는 화면 한 장 (덮개·저장용)
function snapshot(out, scale = 1) {
  const d = DPR() * scale; out = out || document.createElement('canvas');
  out.width = Math.round(innerWidth * d); out.height = Math.round(innerHeight * d);
  out.style.width = innerWidth + 'px'; out.style.height = innerHeight + 'px';
  const g = out.getContext('2d');
  g.drawImage(EL.bg, 0, 0, out.width, out.height);
  if (!EL.panels.hidden) g.drawImage(EL.panels, 0, 0, Math.round(H.geo.a.w * d), Math.round(H.geo.a.h * d));
  else if (H.rect) {
    const r = H.rect, x = r.x * d, y = r.y * d, w = r.w * d, h = r.h * d;
    if (!EL.hi.hidden) g.drawImage(EL.hi, x, y, w, h); else { g.drawImage(cv, x, y, w, h); const ins = $('ins'), da = $('daIns'); g.drawImage(ins.style.visibility === 'hidden' && da ? da : ins, x, y, w, h); }
  }
  return out;
}
const sizeKey = () => innerWidth + 'x' + innerHeight;
async function show(o = {}) {
  if (H.pre && H.pre.running) { H.pre.abort = true; await H.pre.promise; }   // 미리 그리던 것은 멈추고 이것부터
  if (H.busy) return; H.busy = true; const tok = ++H.token; H.sizeKey = sizeKey();
  try {
    if (window.DrawAnim && DrawAnim.busy()) DrawAnim.blank();   // 그리던 그림은 빈 종이로 (완성본·화제가 비치지 않게). 새 그림이 지어지면 저절로 끝남
    const drawIt = H.cfg.draw && H.cfg.layout === 'one' && !o.first && !o.resize && window.DrawAnim;
    const tr = drawIt ? transitions.draw : transitions[H.cfg.trans] || transitions.fade;
    await tr(async () => (H.cfg.layout === 'screen' ? drawScreen(o) : drawOne(o)), { first: !!o.first, order: 'together' });
    if (tok === H.token) hiOverlay();
  } finally { H.busy = false; }
  syncBar();
  if (H.resizePending) { H.resizePending = false; if (H.on && sizeKey() !== H.sizeKey) { show({ resize: true }); return; } }
  schedule();
}
// 바뀔 시간: 마지막으로 손댄 때부터 다시 셈 (touch)
function schedule() {
  clearTimeout(H.timer); clearInterval(H.dayTimer); clearTimeout(H.preTimer);
  if (H.pre && !H.pre.running) H.pre = null;   // 손대면 미리 그려 둔 것은 버림 (고정·폭 수가 바뀌었을 수 있음)
  if (!H.on || H.paused) return;
  const c = H.cfg;
  if (c.change === 'min') {
    H.timer = setTimeout(() => tick(false), c.every * 60000);
    if (c.layout === 'screen') { const ms = c.every * 60000; H.preTimer = setTimeout(prebuild, Math.max(ms * 0.5, ms - 60000)); }   // 바뀌기 1분 전(짧으면 절반)에 미리
  }
  if (c.change === 'day') { const k = dayKey(); H.dayTimer = setInterval(() => { if (dayKey() !== k) tick(true); }, 60000); }
}
const touch = () => schedule();
// 병풍이 저절로 바뀔 때 '그리는 중…'이 보이지 않게, 바뀔 시간 전에 다음 벌을 미리 그려 둠
//  지금 폭 목록을 잠시 새 목록으로 바꿔 끼워 그리고(고정 폭은 그대로 함께), 다 그리면 원래대로 돌려놓음. 화면은 지금 그림 그대로
async function prebuild() {
  if (!H.on || H.busy || H.paused || H.cfg.layout !== 'screen' || !H.panels.length) return;
  const old = { panels: H.panels, sib: H.sib, sibFrom: H.sibFrom, sel: H.sel, geo: H.geo };
  const pre = H.pre = { running: true, abort: false };
  let ok = false;
  pre.promise = (async () => {
    H.busy = true;
    try {
      H.panels = old.panels.map(p => (p.pinned ? p : Object.assign({}, p)));
      ok = await drawScreen({ renew: true, silent: true, noCompose: true });
    } catch (e) { ok = false; }
    finally {
      if (ok && !pre.abort) Object.assign(pre, { panels: H.panels, sib: H.sib, sibFrom: H.sibFrom, sel: H.sel, geo: H.geo });
      H.panels = old.panels; H.sib = old.sib; H.sibFrom = old.sibFrom; H.sel = old.sel; H.geo = old.geo;
      pre.running = false; H.busy = false;
      if (!ok || pre.abort) H.pre = null;
    }
  })();
  await pre.promise;
}
function tick(day) {
  if (!H.on) return;
  if (H.busy) { H.timer = setTimeout(() => tick(day), 5000); return; }
  if (H.cfg.layout === 'screen' && !day && H.pre && H.pre.panels) {   // 미리 그려 둔 벌로 바로 바꿈
    const pr = H.pre; H.pre = null;
    H.panels = pr.panels; H.sib = pr.sib; H.sibFrom = pr.sibFrom; H.sel = pr.sel;
    show({}); return;
  }
  if (H.cfg.layout === 'screen') show({ renew: true, day }); else show(day ? { today: true } : { next: true });
}

// ───────── 들어가기 · 나가기 ─────────
async function enter(c, opt = {}) {
  if (H.on) return;
  build(); closeDlg();
  H.cfg = Object.assign({}, c); delete H.cfg.screen;
  H.fromUrl = !!opt.fromUrl; H.on = true; H.paused = false; H.autoStep = 0; H.panels = []; H.sel = 0; H.sib = null; H.sibFrom = null; over.clear();
  if (opt.fullscreen && root.requestFullscreen) { try { await root.requestFullscreen({ navigationUI: 'hide' }); H.fs = true; } catch (e) { H.fs = false; } }
  H.saved = Exporter.getState();
  H.savedMisc = { windOn: P.windOn, wind: P.wind, insMode: Inscribe.O.mode, insLock: Inscribe.O.lock };
  H.cur = opt.noState ? null : H.saved; H.curFresh = null; H.curTall = isColumnScene();
  const keep = H.keep && H.cfg.layout === 'screen' && !opt.screen && H.keep.pj === pKey() ? H.keep : null;
  if (keep) { H.panels = keep.panels; H.sel = keep.sel; H.sib = keep.sib; H.sibFrom = keep.sibFrom; }
  if (H.cfg.layout === 'screen' && !canScreen() && !opt.screen && !keep) H.cfg.layout = 'one';
  root.classList.add('hang'); root.classList.toggle('hang-ui', !!H.cfg.ui);
  window.PAPER_VIG = 0;
  setMotion(H.cfg); syncBar(); wake(true);
  msg('그리는 중…');
  await show({ first: true, rebuild: !keep, screen: opt.screen });
  msg('');
  if (H.cfg.ui) poke();
}
// 편집기 그림의 열쇠(바람은 빼고): 같으면 아까 보던 병풍을 다시 씀
const pKey = () => { const o = Object.assign({}, P); delete o.windOn; delete o.wind; return JSON.stringify(o); };
const canScreen = () => H.cfg.change === 'day' || !!H.curTall;
function exit(toEdit) {
  if (!H.on) return;
  if (H.pre && H.pre.running) { H.pre.abort = true; H.pre.promise.then(() => exit(toEdit)); return; }   // 미리 그리던 폭을 마친 뒤 나감 (편집기 상태를 덮지 않게)
  clearTimeout(H.preTimer); H.pre = null;
  H.on = false; H.fsLost = false; if (EL) EL.band.hidden = true; H.token++; clearTimeout(H.timer); clearInterval(H.dayTimer); clearTimeout(idleT);
  closePops(); hideTip();
  if (window.DrawAnim) DrawAnim.stop();
  editorMotion(); window.PAPER_VIG = 1; wake(false);
  root.classList.remove('hang', 'hang-ui', 'hang-idle', 'hang-screen');
  for (const k of ['panels', 'hi', 'hiT', 'cover', 'msg']) EL[k].hidden = true;
  { const i = $('ins'); if (i) i.style.opacity = ''; }
  $('frame').style.visibility = ''; $('frame').style.left = $('frame').style.top = '';
  EL.hi.style.width = EL.hi.style.height = ''; EL.hi.width = EL.hi.height = 0;
  if (H.fs && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  H.fs = false;
  if (H.fromUrl) { const u = new URL(location.href); history.replaceState(null, '', u.pathname); H.fromUrl = false; }
  // 편집으로: 지금 걸린 그림(병풍이면 고른 폭)을 편집기로. 아니면 들어오기 전 상태로
  // 한 폭: 걸어 둔 동안 새 그림으로 바뀌었으면 마지막에 보던 그림으로 (Esc 로 나와도)
  let st = H.cfg.layout !== 'screen' && H.curFresh != null && H.cur ? H.cur : H.saved;
  if (toEdit) st = H.cfg.layout === 'screen' && H.panels.length ? outOfPanel(H.panels[H.sel]) : H.cur;
  delete P.aspect;
  if (st) Exporter.applyState(clone(st), true);
  if (!(st && st.P && st.P.aspect > 0)) delete P.aspect;
  const w = H.savedMisc || {};
  if (toEdit) { P.wind = H.cfg.wind; P.windOn = H.cfg.wind > 0; } else { P.windOn = w.windOn; P.wind = w.wind; Inscribe.O.mode = w.insMode; Inscribe.O.lock = w.insLock; }
  const wo = $('windOn'); if (wo) wo.checked = !!P.windOn;
  if (window.syncFormat) syncFormat();
  if (H.cfg.layout === 'screen' && H.panels.length) H.keep = { panels: H.panels, sel: H.sel, sib: H.sib, sibFrom: H.sibFrom };
  H.panels = [];
  resize();
  if (H.keep) H.keep.pj = pKey();
}
H.enter = enter; H.exit = exit;

async function wake(on) {
  try {
    if (!on) { if (H.wake) await H.wake.release(); H.wake = null; return; }
    if (navigator.wakeLock && document.visibilityState === 'visible') H.wake = await navigator.wakeLock.request('screen');
  } catch (e) { H.wake = null; }
}
document.addEventListener('visibilitychange', () => { if (H.on && document.visibilityState === 'visible') wake(true); });
// 브라우저는 파일을 받을 때 전체화면을 풀기도 함(Chrome). 저장 직후에 풀린 것이면 감상은 그대로 두고 창으로
document.addEventListener('fullscreenchange', () => {
  if (!H.on) return;
  if (document.fullscreenElement) { H.fs = true; H.fsLost = false; EL.band.hidden = true; return; }
  if (!H.fs) return;
  H.fs = false;
  if (H.fsLost || Date.now() - (H.saveAt || 0) < 15000) {   // 저장 때문에 풀림 → 감상은 그대로
    H.fsLost = true;
    // 저장 단추를 누른 '사용자 동작'이 아직 살아 있으면(Chrome 약 5초) 곧바로 다시 전체화면. 지났으면 다음 클릭·키에서
    if (navigator.userActivation && navigator.userActivation.isActive) setTimeout(refullscreen, 300);
    setTimeout(() => { if (H.on && H.fsLost && !document.fullscreenElement) EL.band.hidden = false; }, 700);
    return;
  }
  exit(false);
});

// ───────── 막대 ─────────
function barHTML() {
  EL.bar.setAttribute('aria-label', '화면에 걸기 조작');
  EL.bar.innerHTML = '<button data-a="pause"></button><button data-a="next"></button><button data-a="draw">그리는 모습</button><button data-a="set" aria-haspopup="dialog">설정</button>' +
    '<button data-a="save" aria-haspopup="menu">저장</button><button data-a="edit"></button><button data-a="exit" aria-label="나가기" data-tip="나가기 (Esc)">✕</button>';
  EL.mini.setAttribute('role', 'toolbar'); EL.mini.setAttribute('aria-label', '고른 폭');
  EL.mini.innerHTML = '<button data-m="left" aria-label="왼쪽으로 옮기기" data-tip="왼쪽으로 옮기기 (Shift+←)">←</button><button data-m="redraw" data-tip="이 폭만 새로 그려요.">다시 그리기</button>' +
    '<button data-m="pin"></button><button data-m="save" aria-haspopup="menu">저장</button><button data-m="right" aria-label="오른쪽으로 옮기기" data-tip="오른쪽으로 옮기기 (Shift+→)">→</button>';
}
function syncBar() {
  if (!EL || !H.cfg) return;
  const c = H.cfg, scr = c.layout === 'screen', q = a => EL.bar.querySelector(`[data-a=${a}]`);
  const pb = q('pause'), moving = (!scr && c.wind > 0) || c.change !== 'none';
  const drawingNow = !!(window.DrawAnim && DrawAnim.busy()), drawStop = drawingNow && !DrawAnim.state().playing;
  pb.hidden = !moving && !drawingNow;
  if (drawingNow) {                                                   // 그리는 동안: 멈춤은 그리기를 잠시 멈춤
    pb.textContent = drawStop ? '계속' : '멈춤';
    pb.dataset.tip = drawStop ? '이어서 그려요 (Space)' : '그리던 곳에서 잠시 멈춰요 (Space)';
  } else {
    pb.textContent = H.paused ? '계속' : '멈춤';
    pb.dataset.tip = H.paused ? '다시 움직여요 (Space)' : scr ? '그림이 바뀌지 않게 멈춰요 (Space)' : '바람과 그림 바뀜을 멈춰요 (Space)';
  }
  q('next').textContent = scr ? '모두 새로' : '다음 그림';
  q('next').dataset.tip = scr ? '고정한 그림은 그대로 두고 나머지를 새로 그려요.' : '새 그림으로 바꿔요 (→)';
  q('edit').textContent = scr ? '이 폭 편집' : '편집';
  q('edit').dataset.tip = scr ? '고른 폭을 편집기로 가져가요.' : '이 그림을 편집기로 가져가요.';
  q('set').dataset.tip = '바뀜 · 바람 · 배치';
  q('draw').hidden = scr || !window.DrawAnim;
  const drawing = !!(window.DrawAnim && DrawAnim.busy());   // 그리는 동안은 '바로 완성' (다른 곳을 눌러도 계속 그림)
  q('draw').textContent = drawing ? '바로 완성' : '그리는 모습';
  q('draw').dataset.tip = drawing ? '다 그린 그림으로 바로 넘어가요.' : '이 그림을 빈 종이부터 그려 보여요.';
  syncScreenUI();
}
async function act(a, btn) {
  if (!H.on) return;
  if (a === 'pause' && window.DrawAnim && DrawAnim.busy()) {
    const st = DrawAnim.state(); if (st.playing) DrawAnim.pause(); else DrawAnim.play();
    syncBar(); flash(st.playing ? '멈춤' : ''); touch();
  } else if (a === 'pause') {
    H.paused = !H.paused; P.windOn = H.cfg.layout === 'one' && H.cfg.wind > 0 && !H.paused;
    H.token++; hiOverlay();
    syncBar(); schedule(); flash(H.paused ? '멈춤' : '');
  } else if (a === 'next') {
    if (H.busy) return flash('그리는 중이에요');
    H.paused = false; P.windOn = H.cfg.layout === 'one' && H.cfg.wind > 0;
    show(H.cfg.layout === 'screen' ? { renew: true } : { next: true });
  } else if (a === 'draw') { if (window.DrawAnim && DrawAnim.busy()) { DrawAnim.skip(); return; } if (H.busy || H.cfg.layout !== 'one' || !window.DrawAnim) return; closePops(); drawNow(); touch(); }
  else if (a === 'set') togglePop(EL.sheet, btn, renderSheet);
  else if (a === 'save') togglePop(EL.save, btn, renderSave);
  else if (a === 'edit') exit(true);
  else if (a === 'exit') exit(false);
}
// 막대 위 작은 판(설정·저장): 한 번에 하나
let popBtn = null;
const anyPop = () => EL && (!EL.sheet.hidden || !EL.save.hidden);
function closePops() { if (!EL) return; EL.sheet.hidden = EL.save.hidden = true; over.delete(EL.sheet); over.delete(EL.save); for (const b of EL.bar.querySelectorAll('button')) b.classList.remove('on'); if (H.panels.length) syncScreenUI(); popBtn = null; }
function togglePop(el, btn, render, anchor = EL.bar) {
  const open = el.hidden; closePops(); if (!open) return;
  render(); el.hidden = false; btn.classList.add('on'); popBtn = btn;
  const r = btn.getBoundingClientRect(), br = anchor.getBoundingClientRect(), w = el.offsetWidth;
  el.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
  el.style.bottom = (innerHeight - br.top + 10) + 'px';
  const f = el.querySelector('input:checked, button, input'); if (f && document.activeElement === btn) f.focus();
  poke();
}
document.addEventListener('pointerdown', e => {
  if (!H.on || !anyPop()) return;
  if (EL.sheet.contains(e.target) || EL.save.contains(e.target) || EL.bar.contains(e.target) || EL.mini.contains(e.target)) return;
  closePops();
}, true);

// 설정 판: 바뀜 · 바람 · 배치. 바꾸면 바로 적용하고 다음에도 그 값으로
const TODAY_TIP = '오늘의 난은 날마다 정해진 한 그림이라, 화면 모양에 맞지 않는 화폭으로 나올 수도 있어요. 남는 곳은 같은 종이로 채워요.';
function changeRadios(name, c, scr) {
  return `<label><input type="radio" name="${name}" value="none"${c.change === 'none' ? ' checked' : ''}> ${scr ? '이 병풍 그대로' : '이 그림 그대로'}</label>
  <label><input type="radio" name="${name}" value="min"${c.change === 'min' ? ' checked' : ''}> <span class="stp"><button type="button" data-d="-1" aria-label="간격 줄이기">−</button><input type="number" min="1" max="${EVERY_MAX}" step="1" value="${c.every}" aria-label="몇 분마다"><button type="button" data-d="1" aria-label="간격 늘리기">+</button></span> 분마다 새 그림</label>
  <label><input type="radio" name="${name}" value="day"${c.change === 'day' ? ' checked' : ''}> 매일 오늘의 난${INFO(TODAY_TIP)}</label>`;
}
// −/+·입력 칸: 고르면 'N분마다'도 함께 고름
function wireStepper(box, onChange) {
  const inp = box.querySelector('.stp input'), radio = box.querySelector('input[value=min]');
  const set = v => { inp.value = clamp(Math.round(+v) || 1, 1, EVERY_MAX); radio.checked = true; onChange(); };
  box.querySelectorAll('.stp button').forEach(b => b.addEventListener('click', e => { e.preventDefault(); set(stepEvery(+inp.value || 10, +b.dataset.d)); }));
  inp.addEventListener('change', () => set(inp.value));
  inp.addEventListener('focus', () => { radio.checked = true; });
  inp.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set(stepEvery(+inp.value || 10, e.key === 'ArrowUp' ? 1 : -1)); } else if (e.key === 'Enter') { e.preventDefault(); set(inp.value); } });
}
function renderSheet() {
  const c = H.cfg, scr = c.layout === 'screen', allow = scr || H.curTall || c.change === 'day';
  const auto = autoPanels(areaOf(c, H.fromUrl).r);
  EL.sheet.innerHTML = `
  <div class="hs-row"><span class="hs-l">바뀜</span><div class="hs-col">${changeRadios('hsCh', c, scr)}${scr || !window.DrawAnim ? '' : `<label><input type="checkbox" id="hsDraw"${c.draw ? ' checked' : ''}> 새 그림은 그려 가며 보여 주기</label>`}</div></div>
  ${scr ? '' : `<div class="hs-row"><span class="hs-l">화폭</span><span class="hs-seg${c.change === 'none' ? ' dis' : ''}" role="radiogroup" aria-label="화폭">
    <label><input type="radio" name="hsMix" value="0"${c.mix ? '' : ' checked'}${c.change === 'none' ? ' disabled' : ''}><span>화면에 맞춰</span></label>
    <label><input type="radio" name="hsMix" value="1"${c.mix ? ' checked' : ''}${c.change === 'none' ? ' disabled' : ''}><span>${MIX_LABEL[screenClass(areaOf(c, H.fromUrl).r)]}</span></label></span></div>`}
  <div class="hs-row"><span class="hs-l">배치</span><span class="hs-seg" role="radiogroup" aria-label="배치">
    <label><input type="radio" name="hsLay" value="one"${scr ? '' : ' checked'}><span>한 폭</span></label>
    <label class="${allow ? '' : 'dis'}" title="${BP_ONLY_MSG}"><input type="radio" name="hsLay" value="screen"${scr ? ' checked' : ''}${allow ? '' : ' disabled'}><span>병풍<sup class="bp-beta" title="시험 중인 기능이에요">beta</sup></span></label></span>
    ${scr ? `<select id="hsPanels" aria-label="폭 수"><option value="0">자동 (${auto}폭)</option>${[2, 3, 4, 5, 6, 8, 10, 12].map(n => `<option value="${n}"${c.panels === n ? ' selected' : ''}>${n}폭</option>`).join('')}</select>` : ''}</div>
  <div class="hs-row"><span class="hs-l">바탕</span><span class="hs-seg" role="radiogroup" aria-label="바탕">${[['auto', '자동'], ['paper', '화선지'], ['silk', '비단']].map(([v, t]) => `<label><input type="radio" name="hsPaper" value="${v}"${c.paper === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</span></div>
  <div class="hs-row"><span class="hs-l">화제</span><select id="hsIns" aria-label="화제">${(scr && !OLD_BP ? INS_SCREEN : INS_ONE).map(([v, t]) => `<option value="${v}"${c.ins === v ? ' selected' : ''}>${t}</option>`).join('')}</select>${INFO(scr && !OLD_BP ? '기본은 폭마다 글자 수와 높이가 같은 화제와 인장을 하나씩 써요. 한 곳에만 쓰고 싶으면 왼쪽 끝 폭(마지막 폭)을 고르세요. 새로 그리는 폭부터 반영돼요.' : '새로 그리는 그림부터 반영돼요.')}</div>
  <div class="hs-row"><span class="hs-l">아래 여백</span><select id="hsBottom" aria-label="화면 아래 여백">${[['auto', '자동'], ['none', '없음'], ['bar', '작업 표시줄만큼']].map(([v, t]) => `<option value="${v}"${c.bottom === v ? ' selected' : ''}>${t}</option>`).join('')}</select>${INFO('작업 표시줄에 그림이 가리지 않게 화면 아래를 비워 둬요. 바꾸면 바로 반영돼요.')}</div>
  ${scr ? '' : '<hr class="hs-sep">'}
  ${scr ? '' : `<div class="hs-row"><span class="hs-l">바람</span><span class="hs-mut">고요</span><input type="range" id="hsWind" min="0" max="1.2" step="0.05" value="${c.wind}" aria-label="바람 세기"><span class="hs-mut">세게</span></div>`}
  ${scr ? '' : qualityRows(c)}`;
  const s = EL.sheet, apply = () => sheetChanged();
  wireStepper(s, apply);
  s.querySelectorAll('input[name=hsCh], input[name=hsLay], input[name=hsMix], input[name=hsPaper]').forEach(x => x.addEventListener('change', apply));
  const w = s.querySelector('#hsWind'); if (w) w.addEventListener('input', apply);
  for (const id of ['#hsPanels', '#hsIns', '#hsBottom', '#hsDraw']) { const x = s.querySelector(id); if (x) x.addEventListener('change', apply); }
  wireQuality(s);
}
// 전체 화면 설정의 '화질 및 성능' (설정 창과 같은 값·같은 규칙)
function qualityRows(c) {
  const v = motionOf(c), full = Math.round(Math.max(screen.width || innerWidth, screen.height || innerHeight) * DPR()), lo = Math.min(1400, full), mid = Math.round(lo + (Math.max(full, lo) - lo) * 0.5);
  const opt = (list, cur) => list.map(([k, t]) => `<option value="${k}"${String(cur) === String(k) ? ' selected' : ''}>${t}</option>`).join('');
  return `<div class="hs-row hs-wrap"><span class="hs-l hs-lw">화질 및 성능</span><span class="hs-seg" role="radiogroup" aria-label="화질 및 성능">
    ${[['auto', '자동'], ['save', '절전'], ['normal', '보통'], ['max', '최대']].map(([k, t]) => `<label><input type="radio" name="hsMot" value="${k}"${c.motion === k ? ' checked' : ''}><span>${t}</span></label>`).join('')}</span></div>
  <p class="hs-hint" id="hsMotHint">${QHINT_S[c.motion] || ''}</p>
  <details class="hs-q"><summary>세부 설정</summary>
    <div class="hs-row"><span class="hs-l hs-lw">해상도</span><select id="hsRes" aria-label="해상도">${opt([['low', `낮게 · ${lo}px`], ['mid', `중간 · ${mid}px`], ['high', `화면 그대로 · ${full}px`]], v.res)}</select></div>
    <div class="hs-row"><span class="hs-l hs-lw">FPS</span><select id="hsFps" aria-label="초당 프레임 수(FPS)">${opt(FPS_LIST.map(f => [f, f]), v.fps)}</select></div>
    <div class="hs-row"><span class="hs-l hs-lw">흔들리는 잎</span><select id="hsLeaves" aria-label="흔들리는 잎">${opt([['few', '적게'], ['mid', '보통'], ['all', '모두']], v.leaves)}</select></div>
  </details>`;
}
function wireQuality(s) {
  const c = H.cfg, set = (patch, refill) => {
    Object.assign(c, patch); H.autoStep = 0; setMotion(c);
    savePref(Object.assign(loadPref(), { motion: c.motion, fps: c.fps, res: c.res, leaves: c.leaves }));
    const h = s.querySelector('#hsMotHint'); if (h) h.textContent = QHINT_S[c.motion] || '';
    if (refill) { const v = motionOf(c); s.querySelector('#hsRes').value = v.res; s.querySelector('#hsFps').value = String(v.fps); s.querySelector('#hsLeaves').value = v.leaves; }
    touch();
  };
  s.querySelectorAll('input[name=hsMot]').forEach(i => i.addEventListener('change', () => set({ motion: i.value, fps: 0 }, true)));
  for (const id of ['#hsRes', '#hsFps', '#hsLeaves']) { const x = s.querySelector(id); if (x) x.addEventListener('change', () => {
    s.querySelectorAll('input[name=hsMot]').forEach(i => { i.checked = false; });
    set({ motion: 'custom', res: s.querySelector('#hsRes').value, fps: +s.querySelector('#hsFps').value || 30, leaves: s.querySelector('#hsLeaves').value });
  }); }
}
function sheetChanged() {
  const s = EL.sheet, c = H.cfg, old = Object.assign({}, c);
  c.change = s.querySelector('input[name=hsCh]:checked').value;
  c.every = clamp(+s.querySelector('.stp input').value || c.every, 1, EVERY_MAX);
  const w = s.querySelector('#hsWind'); if (w) c.wind = +w.value;
  const lay = s.querySelector('input[name=hsLay]:checked').value;
  const pn = s.querySelector('#hsPanels'); if (pn) c.panels = +pn.value || 0;
  const mx = s.querySelector('input[name=hsMix]:checked'); if (mx) c.mix = mx.value === '1';
  c.ins = s.querySelector('#hsIns').value; c.bottom = s.querySelector('#hsBottom').value;
  const dr = s.querySelector('#hsDraw'); if (dr) c.draw = dr.checked;
  const pp = s.querySelector('input[name=hsPaper]:checked'); if (pp) c.paper = pp.value;
  savePref(Object.assign(loadPref(), { change: c.change, every: c.every, wind: c.wind, panels: c.panels, layout: lay, ins: c.ins, bottom: c.bottom, mix: c.mix, draw: c.draw, paper: c.paper }));
  if (c.wind !== old.wind && c.layout === 'one') {
    P.wind = c.wind; P.windOn = c.wind > 0 && !H.paused;
    H.token++; hiOverlay();
  }
  if (lay !== c.layout) {                                          // 배치 바꾸기: 한 폭 → 병풍은 지금 그림을 가운데 처음 그림으로, 병풍 → 한 폭은 고른 폭을
    if (lay === 'one') { const p = H.panels[H.sel]; H.cur = outOfPanel(p); H.curFresh = null; H.curTall = !!(p.first ? H.curTall : p.info && BP_ARCHS.includes(p.info.arch)); H.panels = []; }
    c.layout = lay; closePops(); show({ rebuild: true }); return;
  }
  if (c.layout === 'screen' && c.panels !== old.panels) { show({}); renderSheet(); return; }
  if (c.bottom !== old.bottom) { show({ resize: true }); return; }
  if (c.paper !== old.paper) { setPaperNow(); syncBar(); touch(); return; }
  // 화제·화폭: 새로 그리는 그림부터 (지금 걸린 그림은 그대로)
  if (c.change === 'day' && old.change !== 'day') { show(c.layout === 'screen' ? { renew: true, day: true } : { today: true }); syncBar(); return; }
  if (c.change !== old.change) renderSheet();   // '그대로'면 화폭 칸을 막음
  syncBar(); touch();
}
// 저장 판
function renderSave(only) {
  const scr = H.cfg.layout === 'screen';
  const chips = (act, ks) => ks.map(k => `<button type="button" class="chip" data-s="${act}:${k}" role="menuitem">x${k}</button>`).join('');
  const wide = (act, t) => `<div class="sv-row"><button type="button" class="wide" data-s="${act}" role="menuitem">${t}</button></div>`;
  const panel = `<div class="sv-row"><span>${only ? 'PNG' : '이 폭 PNG'}</span>${chips('panel', [1, 2, 3])}</div>${wide('pwebm', only ? 'WebM' : '이 폭 WebM')}${wide('phtml', only ? 'HTML' : '이 폭 HTML')}`;
  EL.save.innerHTML = only ? panel : scr
    ? `<div class="sv-row"><span>병풍 PNG</span>${chips('screen', [1, 2])}</div>${wide('screenhtml', '병풍 HTML')}${panel}`
    : `${fillsScreen() ? '' : `<div class="sv-row"><span>바탕화면 크기</span>${chips('desk', [1, 2])}</div>`}
       <div class="sv-row"><span>${fillsScreen() ? 'PNG' : '그림만'}</span>${chips('pic', [1, 2, 3])}</div>${wide('webm', 'WebM')}${wide('html', 'HTML')}`;
  EL.save.onclick = e => { const b = e.target.closest('[data-s]'); if (b) { closePops(); doSave(b.dataset.s); } };
  EL.save.onkeydown = e => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const bs = [...EL.save.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    bs[clamp(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1), 0, bs.length - 1)].focus(); poke();
  };
}
const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };
function download(name, canvasOrBlob) {
  H.saveAt = Date.now();
  const go = b => { const a = document.createElement('a'); a.download = name; a.href = URL.createObjectURL(b); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  if (canvasOrBlob instanceof Blob) go(canvasOrBlob); else canvasOrBlob.toBlob(go, 'image/png');
}
async function doSave(s) {
  const [what, k0] = s.split(':'), k = +k0 || 1;
  if (H.busy) return flash('그리는 중이에요');
  H.saveAt = Date.now();
  if (what === 'pic') { if (k > 1) { msg('저장하는 중…'); await sleep(30); await Exporter.savePNGHi(k); } else Exporter.savePNG(); flash('저장했어요'); }
  else if (what === 'webm') { msg('8초 동안 녹화하는 중…'); await Exporter.saveWebM(); P.windOn = H.cfg.layout === 'one' && H.cfg.wind > 0 && !H.paused; flash('저장했어요'); }
  else if (what === 'html') { Exporter.saveHTML(); flash('저장했어요'); }
  else if (what === 'desk') { msg('저장하는 중…'); await sleep(30); download(`orchid-${P.seed}-${stamp()}-desktop${k > 1 ? '-x' + k : ''}.png`, await deskImage(k)); flash('저장했어요'); }
  else if (what === 'panel') savePanel(H.sel, k);
  else if (what === 'screen') {
    H.busy = true; msg('저장하는 중…');
    try {
      let img;
      if (k === 1) img = EL.panels;
      if (k > 1) { const bm = []; for (const p of H.panels) bm.push(await renderPanel(p, H.geo, k)); img = composeScreen(k, bm); composeScreen(); }
      const t = document.createElement('canvas'); t.width = img.width; t.height = img.height;
      const g = t.getContext('2d'); g.drawImage(img, 0, 0); addVig(g, t.width, t.height);
      download(`orchid-folding-${H.panels.map(p => p.seed ?? 'S').join('_').slice(0, 40)}-${stamp()}${k > 1 ? '-x' + k : ''}.png`, t);
    } finally { H.busy = false; }
    flash('저장했어요');
  } else if (what === 'screenhtml') saveScreenHTML();
  else if (what === 'pwebm' || what === 'phtml') await panelExport(H.sel, what);
  H.saveAt = Date.now();
}
// 한 폭: 바탕화면 크기(화면 그대로, 남는 곳 종이 포함)
async function deskImage(k) {
  if (k === 1 && EL.hi.hidden === false) { const t = snapshot(null, 1); addVig(t.getContext('2d'), t.width, t.height); return t; }
  const d = DPR() * k, t = document.createElement('canvas'); t.width = Math.round(innerWidth * d); t.height = Math.round(innerHeight * d);
  const r = H.rect, rect = { x: r.x * d, y: r.y * d, w: r.w * d, h: r.h * d };
  paperTo(t, H.kind, rect, { w: cv.width, h: cv.height });
  t.getContext('2d').drawImage(picture(needS(r.w, k)), rect.x, rect.y, rect.w, rect.h);
  addVig(t.getContext('2d'), t.width, t.height);
  if (H.cfg.layout === 'one') render();
  return t;
}
// 이 폭 WebM·HTML: 그 폭 그림을 엔진에 올려 편집기와 같은 방식으로 (병풍 화면은 비트맵이라 그대로)
async function panelExport(i, what) {
  const p = H.panels[i]; if (!p) return;
  H.busy = true; msg(what === 'pwebm' ? '8초 동안 녹화하는 중…' : '저장하는 중…');
  try {
    useState(p.state); P.windOn = false; regen(); await waitIns();
    if (what === 'pwebm') { H.saveAt = Date.now(); await Exporter.saveWebM(); P.windOn = false; } else Exporter.saveHTML();
  } finally { H.busy = false; }
  flash('저장했어요');
}
async function savePanel(i, k) {
  if (H.busy) return flash('그리는 중이에요');
  const p = H.panels[i]; if (!p) return;
  H.busy = true; msg('저장하는 중…');
  try {
    useState(p.state); P.windOn = false; regen(); await waitIns();
    download(`orchid-${p.state.P.seed}-${stamp()}${k > 1 ? '-x' + k : ''}.png`, picture(k > 1 ? k : 1));
  } finally { H.busy = false; }
  flash('저장했어요');
}
// 병풍 HTML: 화면 그림 + 다시 걸 수 있는 정보(처음 그림 상태 + 폭 시드·고정). 생성기의 '열기'로 열면 처음 그림이 열리고 '병풍으로 걸기'를 권함
function screenSpec() { return { seeds: H.panels.map(p => (p.first ? null : p.seed)), ins: H.panels.map(p => (p.first ? null : p.ins || null)), vars: H.panels.map(p => (p.first ? null : p.var ?? null)), pins: H.panels.map((p, i) => (p.pinned ? i : -1)).filter(i => i >= 0) }; }
function saveScreenHTML() {
  const f = H.panels.find(p => p.first) || H.panels[0], spec = screenSpec();
  if (!H.panels.some(p => p.first)) spec.seeds[0] = f.seed;
  const st = Object.assign(clone(f.state), { screen: Object.assign({ panels: H.panels.length }, spec) });
  const link = toLink(Object.assign({}, H.cfg, { layout: 'screen', panels: H.panels.length }), { state: f.first ? f.state : null, screen: spec, ui: true });
  const t = snapshot(null, 1); addVig(t.getContext('2d'), t.width, t.height);
  const img = t.toDataURL('image/png'), json = JSON.stringify(st).replace(/</g, '\\u003c');
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>묵란 병풍</title>
<style>html,body{margin:0;height:100%;background:#1b1916;color:#e9e2d4;font:13px system-ui,"Malgun Gothic",sans-serif}
body{display:flex;align-items:center;justify-content:center}img{max-width:96vw;max-height:92vh;box-shadow:0 6px 40px rgba(0,0,0,.55)}
#bar{position:fixed;left:0;right:0;bottom:0;padding:8px 14px;background:rgba(27,25,22,.85);font-size:12px}a{color:#d9a26b}</style></head>
<body><img alt="묵란 병풍" src="${img}">
<div id="bar">묵란 생성기로 만든 병풍이에요. <a href="${link.replace(/"/g, '&quot;')}">병풍으로 다시 걸기</a></div>
<script type="application/json" id="nanhwa-state">${json}</script>
</body></html>`;
  download(`orchid-folding-${stamp()}.html`, new Blob([html], { type: 'text/html' }));
  flash('저장했어요');
}

// ───────── 숨기기: 막대 밖 2초, 막대·판 위 5초 ─────────
let idleT = 0, dragging = false;
function poke() {
  if (!H.on) return;
  root.classList.remove('hang-idle');
  clearTimeout(idleT);
  const near = over.size > 0 || anyPop() || (EL && [EL.bar, EL.mini, EL.sheet, EL.save].some(e => e.contains(document.activeElement)));
  idleT = setTimeout(() => {
    if (dragging) return poke();
    closePops(); hideTip(); root.classList.add('hang-idle');
    if (document.activeElement && document.activeElement.blur && EL.bar.contains(document.activeElement)) document.activeElement.blur();
  }, near ? 5000 : 2000);
}
for (const ev of ['mousemove', 'pointerdown', 'wheel', 'touchstart', 'input']) addEventListener(ev, () => { if (H.on) poke(); }, { passive: true });
// 저장 때문에 풀린 전체화면은 다음 클릭·키(사용자 동작)에서 되돌림
function refullscreen() {
  if (!H.on || !H.fsLost || document.fullscreenElement || !root.requestFullscreen) return;
  root.requestFullscreen({ navigationUI: 'hide' }).then(() => { H.fs = true; H.fsLost = false; }).catch(() => {});
}
addEventListener('pointerup', refullscreen, true);
// 키: Esc 판 닫기·나가기 · Space 멈춤 · 한 폭: → 다음 그림 / 병풍: ←→ 폭 고르기, Shift+←→ 옮기기, Enter 작은 막대로, N 모두 새로
addEventListener('keydown', e => {
  if (!H.on) return;
  poke();
  const k = e.key, t = e.target, scr = H.cfg.layout === 'screen';
  const inField = t && t.closest && t.closest('#hangSheet input[type=number], #hangSheet select, #hangSheet input[type=range]');
  if (k !== 'Escape') refullscreen();
  if (k === 'Escape') { H.fsLost = false; e.preventDefault(); e.stopPropagation(); if (anyPop()) { const b = popBtn; closePops(); if (b) b.focus(); } else exit(false); return; }
  if (k === 'Tab') { e.stopPropagation(); return; }
  if (inField && k !== ' ') { e.stopPropagation(); return; }
  const inUI = t && t.closest && t.closest('#hangBar, #hangMini, #hangSave, #hangSheet');
  if ((k === 'Enter' || k === ' ') && inUI && (t.tagName === 'BUTTON' || t.tagName === 'INPUT')) { e.stopPropagation(); return; }
  if (inUI && t.closest('#hangSave, #hangSheet')) { e.stopPropagation(); return; }
  if (scr && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); const d = k === 'ArrowLeft' ? -1 : 1; if (e.shiftKey) movePanel(H.sel, H.sel + d); else selectPanel(H.sel + d); }
  else if (scr && k === 'Enter') { e.preventDefault(); const b = EL.mini.querySelector('button:not(:disabled)'); if (b && H.cfg.ui) b.focus(); }
  else if (k === 'ArrowRight' || k === 'PageDown' || k === 'MediaTrackNext' || k === 'n' || k === 'N') { e.preventDefault(); act('next'); }
  else if (k === ' ' || k === 'MediaPlayPause' || k === 'p' || k === 'P') { e.preventDefault(); act('pause'); }
  else if (k === 'Enter' || k === 'ArrowUp') { e.preventDefault(); const b = EL.bar.querySelector('button:not([hidden])'); if (b && H.cfg.ui) b.focus(); }
  else if (k === 'Backspace' || k === 'BrowserBack' || k === 'GoBack') { e.preventDefault(); exit(false); }
  else if (!(e.ctrlKey || e.metaKey) && !/^F\d+$/.test(k)) e.preventDefault();
  e.stopPropagation();
}, true);
// 창 크기가 바뀌면 같은 그림으로 화면에 다시 맞춤. 편집기의 resize(regen)는 걸어 둔 동안 받지 않음
let rsT = 0;
addEventListener('resize', e => {
  if (!H.on) return;
  e.stopImmediatePropagation();
  clearTimeout(rsT);
  rsT = setTimeout(() => { if (!H.on || sizeKey() === H.sizeKey) return; if (H.busy) H.resizePending = true; else show({ resize: true }); }, 350);
});

// ───────── 설정 창 ─────────
let DLG = null, cur = null, lastFocus = null;
function dialog() {
  if (DLG) return DLG;
  const d = DLG = document.createElement('div');
  d.id = 'hangDlg'; d.hidden = true;
  d.innerHTML = `<div class="hd-box" role="dialog" aria-modal="true" aria-labelledby="hdTitle">
  <div class="hd-prev"><div class="hd-screen"><canvas id="hdPrev"></canvas></div><p id="hdCap"></p></div>
  <div class="hd-form" id="hdMain">
    <h2 id="hdTitle">화면에 걸기</h2>
    <p class="hd-sub">지금 그림을 화면 가득 걸어 두고 감상해요. 바탕화면이나 TV에 띄워 두기 좋아요.</p>
    <div class="hd-sec"><div class="hd-lbl" id="hdChL">바뀜</div><div class="hd-ch" role="radiogroup" aria-labelledby="hdChL" id="hdCh"></div>
      <label id="hdDrawRow" class="hd-drw"><input type="checkbox" id="hdDraw"> 새 그림은 그려 가며 보여 주기</label></div>
    <div class="hd-sec" id="hdMixSec"><div class="hd-lbl" id="hdMixL">화폭</div>
      <div class="hd-seg" role="radiogroup" aria-labelledby="hdMixL">
        <label><input type="radio" name="hdMix" value="0"><span>화면에 맞춰</span></label>
        <label><input type="radio" name="hdMix" value="1"><span id="hdMixT"></span></label>
      </div><p class="hd-hint" id="hdMixHint"></p></div>
    <div class="hd-sec"><div class="hd-lbl" id="hdLayL">배치</div>
      <div class="hd-seg" role="radiogroup" aria-labelledby="hdLayL">
        <label><input type="radio" name="hdLay" value="one"><span>한 폭</span></label>
        <label><input type="radio" name="hdLay" value="screen"><span>병풍<sup class="bp-beta" title="시험 중인 기능이에요">beta</sup></span></label>
      </div><select id="hdPanels" aria-label="병풍 폭 수"></select>
      <p class="hd-hint" id="hdLayHint"></p></div>
    <details class="hd-more"><summary>더 보기</summary>
      <div class="hd-row"><span id="hdPaperL">바탕</span><div class="hd-seg sm" role="radiogroup" aria-labelledby="hdPaperL">
        ${[['auto', '자동'], ['paper', '화선지'], ['silk', '비단']].map(([v, t]) => `<label><input type="radio" name="hdPaper" value="${v}"><span>${t}</span></label>`).join('')}</div></div>
      <div class="hd-row"><span id="hdMotL">화질 및 성능</span><div class="hd-seg sm" role="radiogroup" aria-labelledby="hdMotL">
        ${[['auto', '자동'], ['save', '절전'], ['normal', '보통'], ['max', '최대']].map(([v, t]) => `<label><input type="radio" name="hdMot" value="${v}"><span>${t}</span></label>`).join('')}</div></div>
      <p class="hd-hint" id="hdMotHint"></p>
      <div class="hd-qd"><button type="button" class="hd-qbtn" id="hdQBtn" aria-expanded="false" aria-controls="hdQBox">세부 설정</button>
        <div class="hd-qbox" id="hdQBox" hidden>
          <div class="hd-row"><label for="hdRes">해상도</label><select id="hdRes"></select></div>
          <div class="hd-row"><label for="hdFps">초당 프레임 수(FPS)</label><select id="hdFps">${FPS_LIST.map(f => `<option value="${f}">${f}</option>`).join('')}</select></div>
          <div class="hd-row"><label for="hdLeaves">흔들리는 잎</label><select id="hdLeaves"><option value="few">적게</option><option value="mid">보통</option><option value="all">모두</option></select></div>
        </div></div>
      <div class="hd-row"><span>화면 아래 여백</span><select id="hdBottom"><option value="auto">자동</option><option value="none">없음</option><option value="bar">작업 표시줄만큼</option></select></div>
      <p class="hd-hint">바탕화면에서 작업 표시줄에 그림이 가리지 않게 아래를 비워 둬요. 비운 곳도 같은 종이예요.</p>
    </details>
    <div class="hd-btns">
      <button type="button" class="p" id="hdGo">전체화면으로 감상</button>
      <button type="button" id="hdDesk">바탕화면으로 쓰기</button>
      <button type="button" id="hdClose" class="hd-x">닫기</button>
    </div>
  </div>
  <div class="hd-form" id="hdDeskView" hidden>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
      <h2><button type="button" class="hd-back" id="hdBack" aria-label="뒤로">←</button> 바탕화면으로 쓰기</h2>
      <div class="hd-seg sm" role="radiogroup" aria-label="운영체제"><label><input type="radio" name="hdOs" value="win"><span>Windows</span></label><label><input type="radio" name="hdOs" value="mac"><span>Mac</span></label></div>
    </div>
    <p class="hd-sub" style="margin-top:8px">바탕화면에서도 난이 바람에 흔들리게 하려면 '움직이는 배경화면' 앱이 하나 필요해요. 웹 주소 하나만 넣으면 되는 무료 앱이에요.</p>
    <ol class="hd-steps" id="hdSteps"></ol>
    <p class="hd-hint" id="hdDeskNote" aria-live="polite"></p>
    <p class="hd-hint" id="hdDeskMore"></p>
    <div class="hd-foot"><span>앱 없이 멈춘 그림으로 쓰려면?</span><button type="button" id="hdDeskPng" aria-expanded="false">화면 크기 PNG 저장</button><span id="hdDeskK" hidden><button type="button" class="hdDeskPng" data-k="1">x1</button> <button type="button" class="hdDeskPng" data-k="2">x2</button></span></div>
  </div>
</div>`;
  document.body.appendChild(d);
  if (window.HangI18N) HangI18N.watch(d);
  const q = s => d.querySelector(s);
  // 화질: 단계를 고르면 세부 값이 그 단계 값으로, 세부 값을 만지면 '직접'(단계 단추는 모두 풀림)
  d.querySelectorAll('input[name=hdMot]').forEach(i => i.addEventListener('change', () => fillQ(motionOf({ motion: i.value }))));
  for (const id of ['#hdRes', '#hdFps', '#hdLeaves']) q(id).addEventListener('change', () => d.querySelectorAll('input[name=hdMot]').forEach(i => { i.checked = false; }));
  q('#hdQBtn').addEventListener('click', () => { const b = q('#hdQBox'), on = b.hidden; b.hidden = !on; q('#hdQBtn').setAttribute('aria-expanded', String(on)); });
  q('#hdMain').addEventListener('change', sync); q('#hdMain').addEventListener('input', sync);
  d.addEventListener('mousedown', e => { if (e.target === d) closeDlg(); });
  d.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); if (!q('#hdDeskView').hidden) deskView(false); else closeDlg(); }
    else if (e.key === 'Tab') {
      const f = [...d.querySelectorAll('input,select,button,summary,a')].filter(x => x.offsetParent && !x.disabled);
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
    e.stopPropagation();
  });
  q('#hdClose').onclick = closeDlg;
  q('#hdGo').onclick = () => { const c = read(); savePref(c); enter(c, { fullscreen: true }); };
  q('#hdDesk').onclick = () => deskView(true);
  q('#hdBack').onclick = () => deskView(false);
  d.querySelectorAll('input[name=hdOs]').forEach(x => x.addEventListener('change', renderSteps));
  q('#hdDeskPng').onclick = () => { const k = q('#hdDeskK'), b = q('#hdDeskPng'); k.hidden = !k.hidden; b.setAttribute('aria-expanded', String(!k.hidden)); if (!k.hidden) k.querySelector('button').focus(); };
  d.querySelectorAll('.hdDeskPng').forEach(b => b.onclick = async () => { const k = +b.dataset.k; b.disabled = true; try { download(`orchid-${P.seed}-${stamp()}-desktop${k > 1 ? '-x' + k : ''}.png`, await editorDeskImage(k)); } finally { b.disabled = false; } });
  return d;
}
function openDlg() {
  build(); const d = dialog(); cur = loadPref(); lastFocus = document.activeElement;
  const q = s => d.querySelector(s);
  q('#hdCh').innerHTML = changeRadios('hdChR', cur, false);
  wireStepper(q('#hdCh'), sync);
  q(`input[name=hdLay][value=${cur.layout}]`).checked = true;
  q('#hdBottom').value = cur.bottom;
  d.querySelectorAll('input[name=hdPaper]').forEach(i => { i.checked = i.value === (cur.paper || 'auto'); });
  q(`input[name=hdMix][value="${cur.mix ? 1 : 0}"]`).checked = true;
  d.querySelectorAll('input[name=hdMot]').forEach(i => { i.checked = i.value === cur.motion; });
  fillQ(cur.motion === 'custom' ? motionOf(cur) : motionOf({ motion: cur.motion }));
  q('#hdDraw').checked = !!cur.draw;
  deskView(false); d.hidden = false; sync();
  q('input[name=hdChR]:checked').focus();
}
function closeDlg() { if (!DLG || DLG.hidden) return; DLG.hidden = true; if (lastFocus && lastFocus.focus && !H.on) lastFocus.focus(); }
function read() {
  const q = s => DLG.querySelector(s);
  return Object.assign({}, cur, {
    change: q('input[name=hdChR]:checked').value, every: clamp(+q('#hdCh .stp input').value || 10, 1, EVERY_MAX), wind: P.windOn ? +P.wind : 0,
    mix: q('input[name=hdMix]:checked').value === '1',
    layout: q('input[name=hdLay]:checked').value, panels: +q('#hdPanels').value || 0,
    ...readQ(q), bottom: q('#hdBottom').value, paper: (q('input[name=hdPaper]:checked') || { value: 'auto' }).value, ui: true, format: 'auto', draw: q('#hdDraw').checked,
  });
}
// ── 화질 대화상자 거들기 ──
const QHINT = {
  auto: '기기에 맞춰 알아서 조절해요. 가장 좋게 시작해서, 버거우면 흔들리는 잎 수 → 해상도 → FPS 순으로 낮춰요.',
  save: '해상도를 낮추고 긴 잎 몇 장만 천천히 흔들어요. 노트북이나 오래 켜 둘 때.',
  normal: '조금 더 선명하게, 큰 잎들이 흔들려요.',
  max: '화면 해상도 그대로, 모든 잎이 부드럽게 흔들려요. 기기 부담이 커요.',
  custom: '세부 설정에서 직접 맞춘 값을 써요.',
};
// 전체 화면 설정용 짧은 설명 (설정 판 너비가 늘지 않게)
const QHINT_S = { auto: '기기에 맞춰 알아서 조절해요.', save: '해상도와 움직임을 줄여 기기를 아껴요.', normal: '조금 더 선명하게, 큰 잎들이 흔들려요.', max: '가장 선명하게, 모든 잎이 흔들려요.', custom: '세부 설정에서 맞춘 값을 써요.' };
function fillQ(v) { const q = x => DLG.querySelector(x); if (!q('#hdRes').options.length) resLabels(q); q('#hdRes').value = v.res; q('#hdFps').value = String(v.fps); q('#hdLeaves').value = v.leaves; }
function readQ(q) {
  const m = q('input[name=hdMot]:checked');
  if (m) return { motion: m.value, fps: 0 };
  return { motion: 'custom', res: q('#hdRes').value, fps: +q('#hdFps').value || 30, leaves: q('#hdLeaves').value };
}
// 해상도 고르기에 대략의 긴 변 픽셀을 붙임 (화면 긴 변 × 기기 배율)
function resLabels(q) {
  const sel = q('#hdRes'), v = sel.value;
  const full = Math.round(Math.max(screen.width || innerWidth, screen.height || innerHeight) * DPR());
  const lo = Math.min(1400, full), mid = Math.round(lo + (Math.max(full, lo) - lo) * 0.5);
  sel.innerHTML = [['low', '낮게', lo], ['mid', '중간', mid], ['high', '화면 그대로', full]].map(([k, t, px]) => `<option value="${k}">${t} · ${px}px</option>`).join('');
  sel.value = v || 'mid';
}
const screenR = () => (screen.width && screen.height ? screen.width / screen.height : innerWidth / innerHeight);
function sync() {
  const q = s => DLG.querySelector(s), c = read(), R = screenR(), auto = autoPanels(R);
  const allow = isColumnScene() || c.change === 'day', scr = q('input[name=hdLay][value=screen]');
  scr.disabled = !allow; scr.parentElement.classList.toggle('dis', !allow);
  if (!allow && scr.checked) { q('input[name=hdLay][value=one]').checked = true; c.layout = 'one'; }
  const ps = q('#hdPanels'), pv = ps.value;
  ps.innerHTML = `<option value="0">자동 (${auto}폭)</option>` + [2, 3, 4, 5, 6, 8, 10, 12].map(n => `<option value="${n}">${n}폭</option>`).join('');
  ps.value = [...ps.options].some(o => o.value === pv) ? pv : String(cur.panels || 0);
  ps.hidden = c.layout !== 'screen'; c.panels = +ps.value || 0;
  q('#hdLayHint').textContent = !allow ? BP_ONLY_MSG
    : c.layout === 'screen' ? (OLD_BP ? '지금 그림을 가운데 폭에 두고, 나머지 폭은 같은 결의 그림으로 새로 그려요. 병풍은 바람 없이 가만히 걸려요.'
      : BP_ONLY_MSG + ' 병풍은 바람 없이 가만히 걸려요.') : '남는 곳은 같은 종이로 이어 채워요.';
  q('#hdMotHint').textContent = QHINT[c.motion] || '';
  resLabels(q);
  const cls = screenClass(R), noNew = c.change === 'none';
  q('#hdMixSec').hidden = c.layout === 'screen';
  q('#hdDrawRow').hidden = c.layout === 'screen' || !window.DrawAnim;
  q('#hdMixT').textContent = MIX_LABEL[cls];
  q('#hdMixSec .hd-seg').querySelectorAll('label').forEach(l => { l.classList.toggle('dis', noNew); l.querySelector('input').disabled = noNew; });
  q('#hdMixHint').textContent = noNew ? '바뀜이 \'이 그림 그대로\'면 새 그림을 그리지 않아요.' : c.mix ? MIX_HINT[cls] : '화면을 가득 채우는 그림만 그려요.';
  q('#hdCap').textContent = c.change === 'none' ? (c.layout === 'screen' ? '이 병풍을 그대로 걸어 두어요.' : '지금 그림을 그대로 걸어 두어요.')
    : c.change === 'day' ? '날마다 바뀌는 오늘의 난을 걸어요. 오늘은 누구에게나 같은 그림이에요.'
    : c.layout === 'screen' ? `고정하지 않은 폭이 ${fmtMin(c.every)}마다 한꺼번에 새로 그려져요.` : `지금 그림으로 시작해서 ${fmtMin(c.every)}마다 새 그림으로 바뀌어요.` + (c.mix ? ' ' + MIX_CAP[cls] : '');
  q('#hdGo').textContent = document.fullscreenEnabled ? '전체화면으로 감상' : '감상하기';
  preview(c, R);
}
// 미리보기: 화면 모양의 종이에 지금 그림. 병풍이면 가운데 폭에 지금 그림, 나머지는 먹선 자리표시
function preview(c, R) {
  const cvp = DLG.querySelector('#hdPrev'), box = DLG.querySelector('.hd-screen');
  const Hh = Math.round(clamp(300 / R, 120, 420)), Wd = Math.round(Hh * R), d = DPR();
  cvp.width = Wd * d; cvp.height = Hh * d; cvp.style.width = Wd + 'px'; cvp.style.height = Hh + 'px'; box.style.width = Wd + 'px';
  const g = cvp.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
  const col = (PAPER_COL[paperKind()] || PAPER_COL.silk).map(v => Math.round(v * 255));
  g.fillStyle = `rgb(${col.join(',')})`; g.fillRect(0, 0, Wd, Hh);
  const ah = Hh - (c.bottom === 'bar' ? Hh * 0.045 : 0), r = cv.width / cv.height;
  const put = (x, y, w, h) => { const b = contain(r, w, h); g.drawImage(cv, x + b.x, y + b.y, b.w, b.h); g.drawImage($('ins'), x + b.x, y + b.y, b.w, b.h); };
  if (c.layout === 'screen' && !(c.change === 'day')) {
    const N = c.panels || autoPanels(R), pw = Wd / N, mid = OLD_BP ? Math.floor((N - 1) / 2) : N - 1;
    for (let i = 0; i < N; i++) {
      if (i % 2) { g.fillStyle = 'rgba(70,52,30,0.05)'; g.fillRect(i * pw, 0, pw, ah); }
      if (i) { g.fillStyle = 'rgba(60,44,24,0.22)'; g.fillRect(i * pw - 0.5, 0, 1, ah); }
      if (i === mid) put(i * pw, 0, pw, ah); else sketch(g, i * pw + pw * 0.5, ah * 0.92, Math.min(pw * 0.9, ah * 0.5), i);
    }
  } else if (c.layout === 'screen') {
    const N = c.panels || autoPanels(R), pw = Wd / N;
    for (let i = 0; i < N; i++) { if (i) { g.fillStyle = 'rgba(60,44,24,0.22)'; g.fillRect(i * pw - 0.5, 0, 1, ah); } sketch(g, i * pw + pw * 0.5, ah * 0.92, Math.min(pw * 0.9, ah * 0.5), i); }
  } else if (c.change === 'day') sketch(g, Wd * 0.5, ah * 0.9, Math.min(Wd * 0.55, ah * 0.85), 0);
  else put(0, 0, Wd, ah);
  addVig(g, Wd, Hh);
}
function sketch(g, x, y, s, k) {
  g.save(); g.strokeStyle = 'rgba(30,26,22,0.38)'; g.lineCap = 'round';
  [[-1.0, -0.55, 0.9], [-0.35, -1.0, 1], [0.15, -0.95, 0.8], [0.7, -0.6, 0.75], [1.05, -0.2, 0.55]].forEach(([dx, dy, l]) => {
    const f = k % 2 ? -1 : 1; g.lineWidth = Math.max(1, s * 0.018);
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * s * 0.12 * f, y + dy * s * 0.75 * l, x + dx * s * 0.5 * l * f, y + dy * s * 0.9 * l); g.stroke();
  });
  g.restore();
}
// 바탕화면으로 쓰기 안내
const isMac = () => /mac/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
function deskView(on) {
  const q = s => DLG.querySelector(s);
  q('#hdMain').hidden = on; q('#hdDeskView').hidden = !on;
  if (on) {
    q(`input[name=hdOs][value=${isMac() ? 'mac' : 'win'}]`).checked = true;
    q('#hdDeskNote').textContent = ''; q('#hdDeskK').hidden = true; q('#hdDeskPng').setAttribute('aria-expanded', 'false'); renderSteps(); q('#hdBack').focus();
  }
}
function renderSteps() {
  const q = s => DLG.querySelector(s), mac = q('input[name=hdOs]:checked').value === 'mac';
  const HL = window.HangI18N ? HangI18N.html : () => null;
  q('#hdSteps').innerHTML = HL(mac ? 'mac' : 'win') || (mac
    ? `<li><span><b>Plash</b>를 설치해요. <a href="https://apps.apple.com/app/plash/id1494023538" target="_blank" rel="noopener">App Store에서 열기 ↗</a></span></li>
       <li><span>이 그림의 주소를 복사해요. <button type="button" class="hdCopy">주소 복사</button></span></li>
       <li><span>화면 위 메뉴 막대에서 Plash 아이콘을 눌러 웹사이트 추가(Add Website)를 고르고, 주소를 붙여 넣어요.</span></li>
       <li><span>바탕화면에 난이 걸려요. 다른 그림으로 바꾸려면 여기서 주소를 다시 복사해 바꿔 넣으면 돼요.</span></li>`
    : `<li><span><b>Lively Wallpaper</b>를 설치해요. <a href="https://apps.microsoft.com/detail/9ntm2qc6qws7" target="_blank" rel="noopener">Microsoft Store에서 열기 ↗</a></span></li>
       <li><span>이 그림의 주소를 복사해요. <button type="button" class="hdCopy">주소 복사</button></span></li>
       <li><span>Lively를 열고 위쪽의 <b>+</b>(배경화면 추가)를 눌러, 주소 칸에 붙여 넣어요.</span></li>
       <li><span>목록에 생긴 그림을 눌러 바탕화면으로 정해요.</span></li>`);
  q('#hdDeskMore').innerHTML = HL(mac ? 'moreMac' : 'moreWin') || (mac ? '배경화면 앱에서는 조작 막대가 나오지 않아요. 바뀜·바람 같은 설정은 주소에 담겨 있어요. 글씨 획을 인터넷에서 받아 오니 연결돼 있어야 해요.'
    : 'Wallpaper Engine(Steam, 유료)을 쓰고 있다면 아래쪽 <b>배경화면 열기 → URL에서 열기</b>에 같은 주소를 넣으면 돼요.<br>배경화면 앱에서는 조작 막대가 나오지 않아요. 바뀜·바람 같은 설정은 주소에 담겨 있어요. 글씨 획을 인터넷에서 받아 오니 연결돼 있어야 해요.');
  q('#hdSteps').querySelectorAll('.hdCopy').forEach(b => b.onclick = copyLink);
}
async function copyLink() {
  const c = read(); savePref(c);
  const url = toLink(c, { state: Exporter.getState() });
  let ok = false; try { await navigator.clipboard.writeText(url); ok = true; } catch (e) {}
  if (!ok) { const t = document.createElement('textarea'); t.value = url; DLG.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (e) {} t.remove(); }
  DLG.querySelector('#hdDeskNote').textContent = ok ? '주소를 복사했어요. 배경화면 앱에 붙여 넣으세요.' : '복사하지 못했어요. 이 주소를 직접 복사하세요: ' + url;
  if (!/^https?:/.test(location.protocol)) DLG.querySelector('#hdDeskNote').textContent += ' (공개 사이트 주소로 만들었어요.)';
}
// 편집기에서(걸기 전에) 화면 크기 PNG: 화면 해상도에 지금 그림을 가운데, 남는 곳은 같은 종이
async function editorDeskImage(k = 1) {
  const d = DPR() * k, W = Math.round((screen.width || innerWidth) * d), Hh = Math.round((screen.height || innerHeight) * d);
  const t = document.createElement('canvas'); t.width = W; t.height = Hh;
  const b = contain(cv.width / cv.height, W, Hh), rect = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) };
  window.PAPER_VIG = 0;
  try {
    paperTo(t, paperKind(), rect, { w: cv.width, h: cv.height });
    const S = clamp(Math.ceil(rect.w / cv.width - 0.15), 1, Math.min(4, maxHiScale()));   // 화면 px 에 맞춰 다시 그림(x2 면 두 배)
    t.getContext('2d').drawImage(picture(S), rect.x, rect.y, rect.w, rect.h);
  } finally { window.PAPER_VIG = 1; render(); }
  addVig(t.getContext('2d'), W, Hh);
  return t;
}
H.open = openDlg;

// ───────── 편집기 패널의 '움직임' (바람 아래). 화면에 걸기와 같은 값을 씀 ─────────
const MOT_HINT = {
  ko: { auto: '기기에 맞춰 알아서 조절해요.', save: '긴 잎 몇 장만 천천히 흔들려요. 노트북·오래 켜 둘 때.', normal: '큰 잎들이 흔들려요.', max: '모든 잎이 흔들려요. 기기 부담이 커요.', custom: '화면에 걸기의 세부 설정에서 직접 맞춘 값을 써요.' },
  en: { auto: 'Adjusts itself to your device.', save: 'Only a few long leaves sway, slowly. For laptops or leaving it on.', normal: 'The large leaves sway.', max: 'Every leaf sways. Heavy on the device.', custom: 'Uses the values you set in Wallpaper mode detail settings.' },
  'zh-Hans': { auto: '根据设备自动调节。', save: '只有几片长叶慢慢摇动。适合笔记本或长时间开着。', normal: '大叶子会摇动。', max: '所有叶子都摇动。设备负担较大。', custom: '使用在“壁纸模式”详细设置中自定的值。' },
  'zh-Hant': { auto: '依裝置自動調節。', save: '只有幾片長葉慢慢搖動。適合筆電或長時間開著。', normal: '大葉子會搖動。', max: '所有葉子都搖動。裝置負擔較大。', custom: '使用在「桌布模式」詳細設定中自訂的值。' },
};
const MOT_T = {
  ko: ['움직임', '자동', '절전', '보통', '최대'], en: ['Motion', 'Auto', 'Saver', 'Normal', 'Full'],
  'zh-Hans': ['动态', '自动', '省电', '普通', '最大'], 'zh-Hant': ['動態', '自動', '省電', '普通', '最大'],
};
function editorMotion() { const p = loadPref(); H.autoStep = 0; setMotion({ motion: p.motion, fps: p.motion === 'custom' ? p.fps : 0, res: p.res, leaves: p.leaves }); syncMotRow(); }
function motRow() {
  const w = $('windOn'); if (!w || $('motRow')) return;
  const row = document.createElement('div'); row.className = 'chk'; row.id = 'motRow';
  w.parentElement.after(row);
  row.addEventListener('change', e => { if (e.target.name !== 'motE') return; savePref(Object.assign(loadPref(), { motion: e.target.value, fps: 0 })); editorMotion(); });
  syncMotRow();
}
function syncMotRow() {
  const row = $('motRow'); if (!row) return;
  const L = MOT_T[window.I18N ? I18N.lang() : 'ko'] || MOT_T.ko, m = loadPref().motion;
  row.innerHTML = `<span style="margin-right:8px">${L[0]}</span><span class="hd-seg sm" role="radiogroup" aria-label="${L[0]}">` +
    ['auto', 'save', 'normal', 'max'].map((v, i) => `<label><input type="radio" name="motE" value="${v}"${v === m ? ' checked' : ''}><span>${L[i + 1]}</span></label>`).join('') + '</span>';
  let h = $('motHint');
  if (!h) { h = document.createElement('p'); h.id = 'motHint'; h.className = 'hint'; h.style.cssText = 'margin:2px 0 8px;font-size:11.5px;line-height:1.45'; row.after(h); }
  const lang = window.I18N ? I18N.lang() : 'ko'; h.textContent = (MOT_HINT[lang] || MOT_HINT.ko)[m];
}

// ───────── 오늘의 난: 그날 처음 들어올 때 ─────────
function firstVisitSeed() {
  if (FROM_URL || location.hash.startsWith('#state=')) return null;
  try { const k = String(dayKey()); if (localStorage.getItem('nanhwa.todayVisit') === k) return null; localStorage.setItem('nanhwa.todayVisit', k); } catch (e) { return null; }
  return (H.badgeSeed = todaySeed(0));
}
H.firstVisitSeed = firstVisitSeed; H.todaySeed = todaySeed;
function badgeText() {
  const d = new Date(), m = d.getMonth() + 1, day = d.getDate(), lang = window.I18N ? I18N.lang() : 'ko';
  if (lang === 'en') return `Today's orchid · ${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}`;
  if (lang === 'zh-Hans') return `今日之兰 · ${m}月${day}日`;
  if (lang === 'zh-Hant') return `今日之蘭 · ${m}月${day}日`;
  return `오늘의 난 · ${m}월 ${day}일`;
}
function syncBadge() {
  const b = $('todayBadge'); if (!b) return;
  b.hidden = H.on || H.badgeSeed == null || P.seed !== H.badgeSeed || P.aspect > 0;
  if (!b.hidden) b.textContent = badgeText();
}
// 병풍 HTML 을 '열기'로 열었을 때: 처음 그림은 편집기에 열렸고, 병풍으로 다시 걸기를 권함
function offerScreen(st) {
  const n = $('note'); if (!n || !st.screen) return;
  n.textContent = '병풍 파일이에요. ';
  const b = document.createElement('button'); b.type = 'button'; b.textContent = '병풍으로 걸기'; b.style.cssText = 'padding:2px 9px;font-size:12px;margin-left:4px';
  b.onclick = () => { const c = Object.assign(loadPref(), { layout: 'screen', panels: st.screen.panels || 0 }); enter(c, { fullscreen: true, screen: { seeds: st.screen.seeds, ins: st.screen.ins || [], vars: st.screen.vars || [], pins: st.screen.pins || [] } }); n.textContent = ''; };
  n.appendChild(b);
}
H.offerScreen = offerScreen;

// ───────── 패널 버튼 · 주소로 시작 ─────────
// 언어를 바꾸면 화면에 걸기의 글을 한국어 원문으로 되돌려 다시 씀 (HangI18N 감시가 지금 언어로 바꿈)
function relabel() {
  const b = $('bHang'); if (b) { b.remove(); addButton(); }
  if (DLG && DLG.hidden) { DLG.remove(); DLG = null; }
  if (EL) { barHTML(); syncBar(); EL.band.textContent = '화면을 클릭하면 전체화면으로 돌아가요'; EL.sheet.setAttribute('aria-label', '화면에 걸기 설정'); EL.save.setAttribute('aria-label', '저장'); }
}
function addButton() {
  const ref = $('bSeed'); if (!ref || $('bHang')) return;
  const b = document.createElement('button'); b.id = 'bHang'; b.type = 'button'; b.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;margin-right:5px"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/></svg>화면에 걸기'; b.title = '그림을 화면 가득 걸어 두고 감상';
  b.onclick = openDlg;
  ref.parentElement.appendChild(b);
  if (window.HangI18N) HangI18N.watch(b);
}
if (FROM_URL) root.classList.add('hang', 'hang-boot');   // 편집 화면이 잠깐 비치지 않게
addEventListener('DOMContentLoaded', () => {
  addButton(); motRow(); if (!FROM_URL) editorMotion();
  const bd = document.createElement('div'); bd.id = 'todayBadge'; bd.hidden = true; $('frame').appendChild(bd); if (window.placeLayout) placeLayout();
  { const osr = window.onSceneReady; window.onSceneReady = sc => { if (osr) osr(sc); syncBadge(); }; }
  { const olc = window.onLangChange; window.onLangChange = () => { if (olc) olc(); syncBadge(); syncMotRow(); relabel(); }; }
  syncBadge();
  if (FROM_URL) {
    const c = fromQuery(Q), st = Exporter.initialState;
    enter(c, { fromUrl: true, noState: !st, screen: c.screen }).then(() => root.classList.remove('hang-boot'));
  }
});
})();
