/*
 * 생성기의 '그리는 모습' 화면 (drawui.js, window.DrawUI) — 엔진은 drawanim.js, 여기는 단추와 설정만
 *
 *  · 패널 '그림' 맨 위: '새 그림마다 그려 가며 보여 주기'(체크, localStorage nanhwa.drawNew) + '지금 그림 그려 보기' 단추
 *  · 그림 오른쪽 아래 붓 단추: 평소엔 그림 위에 마우스를 올릴 때만 붓 아이콘. 처음 세 번 들어올 때는 글자까지 보였다가
 *    마우스가 그림 밖이면 4초 뒤 아이콘으로 줄며 사라짐 (올리면 다시 나타나는 것을 보고 익히게)
 *  · 그리는 중: 그림 아래 가운데 '바로 완성' 하나. 그림을 누르거나 아무 키·패널 조작을 해도 바로 완성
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
  if (now) { now.insertAdjacentHTML('afterbegin', BRUSH); now.addEventListener('click', play); }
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

// 그리는 중 아무 조작 → 바로 완성. 그림 위를 누른 것은 편집 선택으로 넘기지 않음
function guard(e) {
  if (!window.DrawAnim || !DrawAnim.busy() || hanging()) return;
  if (e.target === fin) return;
  // 손가락으로 메뉴를 밀어 볼 때: 단추·칸이 아닌 곳이면 그리는 모습을 끊지 않음
  if (e.pointerType === 'touch' && e.target.closest && e.target.closest('#panel') && !e.target.closest('button, input, select, textarea, label, summary, a')) return;
  // 새 그림·이전·시드 칸: 지금 그림을 완성하지 않음 (곧 새 그림이 빈 종이부터 그려지거나 바로 나타남)
  if (e.target.closest && e.target.closest('#bSeed, #bPrev, #seedIn')) return;
  if (e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
  finish();
  const f = $('frame');
  if (f && f.contains(e.target) || (e.type === 'keydown' && (e.key === 'Escape' || e.key === ' '))) { e.preventDefault(); e.stopPropagation(); }
}
for (const ev of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(ev, guard, { capture: true, passive: false });

function onEnd(ev) { const f = $('frame'); if (f) f.classList.toggle('da-on', ev === 'start' && !hanging()); }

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
