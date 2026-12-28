/*
 * 생성기의 '그리는 모습' 화면 (drawui.js, window.DrawUI) — 엔진은 drawanim.js, 여기는 단추와 설정만
 *
 *  · 패널 '그림' 맨 위: '새 그림마다 그려 가며 보여 주기'(체크, localStorage nanhwa.drawNew) + '지금 그림 그려 보기' 단추
 *  · 그림 오른쪽 아래 붓 단추: 평소엔 그림 위에 마우스를 올릴 때만 붓 아이콘. 처음 세 번 들어올 때는 글자까지 보였다가
 *    마우스가 그림 밖이면 4초 뒤 아이콘으로 줄며 사라짐 (올리면 다시 나타나는 것을 보고 익히게)
 *  · 그리는 중: 그림 아래 가운데 '바로 완성' 하나 (폰에서는 패널의 '지금 그림 그려 보기' 단추가 '바로 완성'으로 바뀜). 그림을 누르거나 Esc 를 눌러도 바로 완성. 메뉴를 만지는 것은 끊지 않음
 *  · 화면에 걸기(html.hang) 중에는 여기 단추를 감추고 hang.js 가 맡음 (막대 단추가 '바로 완성'으로 바뀜. 다른 누름으로는 끝내지 않음)
 * 생성기에서 새 그림·시드 바꿈·이전 그림이 DrawUI.onNew() 를 부름
 */
(function () {
'use strict';
const KEY = 'nanhwa.drawNew', SEEN = 'nanhwa.drawChipSeen';
const $ = id => document.getElementById(id);
const T = (k, d) => (window.I18N ? I18N.t(k) : d);
const hanging = () => document.documentElement.classList.contains('hang');
const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

function pref() { try { const v = localStorage.getItem(KEY); return v == null ? false : v === '1'; } catch (e) { return false; } }
function setPref(on) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {} }

const css = document.createElement('style');
css.textContent = `
#daChip, #daFin { position:absolute; z-index:3; border:0; border-radius:999px; background:rgba(30,26,22,.78); color:#efe7d6;
  font:inherit; font-size:12.5px; display:flex; align-items:center; gap:6px; cursor:pointer; }
#daChip { right:10px; bottom:10px; padding:6px 9px; opacity:0; pointer-events:none; transition:opacity .25s ease; }
#daChip .t { max-width:0; overflow:hidden; white-space:nowrap; transition:max-width .35s ease; }
#daChip svg { width:15px; height:15px; flex:none; }
#frame:hover #daChip, #daChip:focus-visible, #daChip.show { opacity:1; pointer-events:auto; }
#daChip.show .t { transition:max-width .9s cubic-bezier(.2,.7,.2,1); }
#daChip:hover .t, #daChip:focus-visible .t, #daChip.intro .t { max-width:12em; }
#daChip.fade { transition:opacity 1.2s ease; }
#daChip.fade .t { transition:max-width .6s ease; }
#daFin { left:50%; bottom:14px; transform:translateX(-50%); padding:7px 16px; display:none; }
#daFin:hover { background:rgba(30,26,22,.9); }
#frame.da-on #daFin { display:flex; }
/* 폰(compact, 눕히면 lying): 그림을 가리지 않게 붓 단추는 뺌. 메뉴의 '지금 그림 그려 보기'로 */
#frame.da-on #daChip, html.hang #daChip, html.hang #daFin, html.compact #daChip, html.lying #daChip { display:none; }
#daNowRow { margin:2px 0 6px 22px; }
#daNowRow button { display:inline-flex; align-items:center; gap:6px; }
#daNowRow svg { width:14px; height:14px; }
/* 폰: 그림 위 '바로 완성'은 그림을 가리므로 빼고, 그리는 동안 메뉴의 이 단추가 '바로 완성'으로 바뀜 (사용자 2026-12-29). 두 글자를 겹쳐 두어 단추 크기는 그대로 */
#bDrawNow .lb { display:inline-grid; } #bDrawNow .lb > span { grid-area:1/1; text-align:center; } #bDrawNow .fin { visibility:hidden; }
html.compact #frame #daFin, html.lying #frame #daFin { display:none; }
html.compact.drawing #bDrawNow .go, html.lying.drawing #bDrawNow .go { visibility:hidden; }
html.compact.drawing #bDrawNow svg, html.lying.drawing #bDrawNow svg { visibility:hidden; }
html.compact.drawing #bDrawNow .fin, html.lying.drawing #bDrawNow .fin { transform:translateX(-10px); }   /* 아이콘 자리만큼 당겨 가운데로 */
html.compact.drawing #bDrawNow .fin, html.lying.drawing #bDrawNow .fin { visibility:visible; }
html.compact.drawing #bDrawNow, html.lying.drawing #bDrawNow { border-color:var(--acc); }
`;
document.head.appendChild(css);

// 붓 아이콘 (그림 위·패널 단추 같은 모양)
const BRUSH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M20 4c-3.5 1.6-7.6 5.6-10 9l1.9 1.9c3.4-2.4 7.4-6.5 8.1-10.9z"/><path d="M9.2 13.8c-2 .1-3.6 1.6-3.7 3.7-.1 1.4-.9 2.3-2.5 2.5 3 1.5 7.5.6 8.1-2.9z"/></svg>';

let chip, fin;
function build() {
  const frame = $('frame'); if (!frame) return;
  chip = document.createElement('button'); chip.type = 'button'; chip.id = 'daChip';
  chip.innerHTML = BRUSH + '<span class="t"></span>';
  fin = document.createElement('button'); fin.type = 'button'; fin.id = 'daFin';
  frame.append(chip, fin);
  chip.addEventListener('click', e => { e.stopPropagation(); play(); });
  fin.addEventListener('click', e => { e.stopPropagation(); finish(); });
  const cb = $('drawNew'), now = $('bDrawNow');
  if (cb) { cb.checked = pref(); cb.addEventListener('change', () => setPref(cb.checked)); }
  if (now) { now.insertAdjacentHTML('afterbegin', BRUSH); now.addEventListener('click', () => (drawing() && phone() ? finish() : play())); }
  label();
  intro(frame);
}
function label() {
  if (!chip) return;
  const t = T('draw.chip', '그리는 모습 보기');
  chip.querySelector('.t').textContent = t; chip.setAttribute('aria-label', t); chip.title = t;
  fin.textContent = T('draw.finish', '바로 완성'); fin.title = T('draw.finish.title', '그림을 누르거나 Esc 를 눌러도 바로 완성돼요');
}
// 처음 세 번: 글자까지 보이다가, 그림 밖에 마우스가 있으면 4초 뒤 아이콘으로 줄며 사라짐
function intro(frame) {
  let n = 0; try { n = +localStorage.getItem(SEEN) || 0; localStorage.setItem(SEEN, String(n + 1)); } catch (e) { n = 9; }
  if (n >= 3) return;
  chip.classList.add('show');                 // 붓 아이콘만 먼저 나타났다가 왼쪽으로 펼쳐지며 글자
  setTimeout(() => chip.classList.add('intro'), 700);
  let timer = 0, over = false;
  const out = () => { clearTimeout(timer); timer = setTimeout(() => { if (over) return; chip.classList.add('fade'); chip.classList.remove('intro', 'show'); setTimeout(() => chip.classList.remove('fade'), 1300); }, 4000); };
  frame.addEventListener('mouseenter', () => { over = true; });
  frame.addEventListener('mouseleave', () => { over = false; if (chip.classList.contains('intro')) out(); });
  out();
}

function play() {
  if (!window.DrawAnim) return;
  chip && chip.classList.remove('intro', 'show');
  DrawAnim.start();
}
function finish() { if (window.DrawAnim && DrawAnim.busy()) DrawAnim.skip(); }

// 그리는 동안 메뉴를 만지거나 밀어 봐도 그리기는 이어짐 (사용자 2026-12-29). 끝나는 때:
//  · 그림을 누름, '바로 완성', Esc·스페이스  · 완성된 그림이 있어야 하는 일(이미지·영상 저장, 화면에 걸기, 화제 고치기, 편집 단축키)
//  · 설정을 바꿔 그림이 실제로 달라짐 (drawanim.js 의 tick 이 새 장면을 보고 끝냄. 다시 지어도 같은 그림이면 이어 감)
const phone = () => /\b(compact|lying)\b/.test(document.documentElement.className);
const drawing = () => !!(window.DrawAnim && DrawAnim.busy()) && !hanging();
const within = (e, q) => !!(e.target.closest && e.target.closest(q));
// 그림 위를 누른 것은 편집 선택으로 넘기지 않음
document.addEventListener('pointerdown', e => {
  if (!drawing() || e.target === fin || !within(e, '#frame')) return;
  finish(); e.preventDefault(); e.stopPropagation();
}, { capture: true, passive: false });
document.addEventListener('keydown', e => {
  if (!drawing() || within(e, 'textarea, input[type=text], .dd-list, #saveMenu')) return;   // 글 넣는 중, 열린 목록 안
  const stopKey = e.key === 'Escape' || (e.key === ' ' && (!within(e, 'button, input, select, summary, a') || within(e, '#bDrawNow')));
  if (stopKey) { finish(); e.preventDefault(); e.stopPropagation(); return; }
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
  const undo = (e.ctrlKey || e.metaKey) && ['z', 'y'].includes((e.key || '').toLowerCase());
  if (undo || (window.Inscribe && Inscribe.sel && Inscribe.sel.get())) finish();             // 되돌리기, 고른 것 지우기·옮기기·반전
}, true);
document.addEventListener('click', e => {
  if (!drawing()) return;
  const s = e.target.closest && e.target.closest('#saveMenu [data-s]');
  if ((s && s.dataset.s !== 'html') || within(e, '#bHang, #insPanel button')) finish();
}, true);
for (const ev of ['input', 'change']) document.addEventListener(ev, e => { if (drawing() && within(e, '#insPanel') && e.target.tagName !== 'TEXTAREA') finish(); });   // 올라오는 차례에: 스크롤하다 닿은 슬라이더의 헛값은 생성기가 앞에서 걸러 냄

function onEnd(ev) { const f = $('frame'), on = ev === 'start' && !hanging(); if (f) f.classList.toggle('da-on', on); document.documentElement.classList.toggle('drawing', on); }

// 새 그림·시드 바꿈 뒤 (생성기에서 부름): 켜 두었으면 빈 종이부터
function onNew() { if (!hanging() && pref()) play(); }   // 같은 차례에 바로: 다 된 그림이 한 프레임 비치지 않게

function init() {
  build();
  if (window.DrawAnim) DrawAnim.on(onEnd);
  const prevLang = window.onLangChange;
  window.onLangChange = l => { if (prevLang) prevLang(l); label(); };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

window.DrawUI = { onNew, play, finish, pref, setPref, reduced };
})();
