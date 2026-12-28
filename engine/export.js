/*
 * 저장·불러오기 (export.js) — PNG, HTML(다시 열어 이어서 편집), 동영상(WebM)
 *
 * HTML: 그림 한 장(PNG)과 생성 상태(그림 매개변수·시드·화제 사양)를 담은 작은 파일.
 *   열면 생성기(index.html)가 있던 자리에서 그 상태로 다시 열고(바람·편집 가능), 생성기를 못 찾으면 그림만 보여 줌.
 *   생성기의 '불러오기'로 이 파일(또는 JSON)을 다시 읽을 수도 있음.
 * WebM: 브라우저 내장 MediaRecorder. (GIF 저장은 화면에 없어 2026-12-06 코드에서 뺌)
 * 고화질 PNG: 계획은 1400px 그대로, 그리기만 2·3배 (orchid.js renderHi 조각 렌더 + Inscribe.renderHi). UI_report.md 11
 * 의존: index.html(#cv, #ins), engine/orchid.js(P, regen, render, renderHi, frame 루프), engine/inscribe.js(Inscribe), engine/i18n.js(I18N)
 */
(function () {
'use strict';
const $ = id => document.getElementById(id);
// done: 끝난 알림. 좁은 화면에서는 단추 위 한 줄을 차지하므로 6초 뒤 지움
let busyT = 0;
const busy = (msg, done) => {
  const b = $('busy'); if (!b) return; b.textContent = msg || ''; clearTimeout(busyT);
  if (done && document.documentElement.classList.contains('compact')) busyT = setTimeout(() => { b.textContent = ''; }, 6000);
};
const T = (k, v) => (window.I18N ? I18N.t(k, v) : k);
// 내보낸 HTML 의 '이어서 편집하기' 는 늘 공개 생성기로 (사용자 2026-12-07: 만든 컴퓨터의 로컬 경로가 파일에 남거나 다른 컴퓨터에서 깨지지 않게)
const GEN_URL = 'https://onetwothr1.github.io/ink-orchid-painting/orchid-generator.html';
const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };

function compositeCanvas(maxW) {
  if (typeof render === 'function') render();
  const cv = $('cv'), ins = $('ins'), k = maxW ? Math.min(1, maxW / cv.width) : 1;
  const t = document.createElement('canvas'); t.width = Math.round(cv.width * k); t.height = Math.round(cv.height * k);
  const g = t.getContext('2d'); g.drawImage(cv, 0, 0, t.width, t.height); if (ins) g.drawImage(ins, 0, 0, t.width, t.height);
  return t;
}
function download(name, href) { const a = document.createElement('a'); a.download = name; a.href = href; document.body.appendChild(a); a.click(); a.remove(); }

// pic: 그림 편집(포기·꽃·바위를 옮기고 키우고 지운 것, orchid.js PicEdit). 없으면 편집 없음 (옛 파일)
function getState() { return { v: 1, P: Object.assign({}, P), ins: window.Inscribe ? Inscribe.getState() : null, pic: window.PicEdit ? PicEdit.get() : null }; }
function applyState(st, noRegen) {
  if (!st || !st.P) return false;
  Object.assign(P, st.P);
  if (P.format === 'scroll') P.format = 'wide';   // 두루마리 화폭은 없앰(사용자 2026-11-29): 옛 파일은 가로 족자로 읽음
  if (window.PicEdit) PicEdit.set(st.pic || null, true);   // 다음 그림(이 상태로 그린 장면)에 붙임
  if (!('rockMode' in st.P)) P.rockMode = st.P.rock === false ? 'off' : 'auto';   // 옛 저장 파일: 바위 체크박스(rock) → 자동/불포함
  if (window.syncRock) syncRock(); if (window.syncFormat) syncFormat();
  if (window.Inscribe && st.ins) Inscribe.setState(st.ins);
  // 저장된 슬라이더 값을 화풍 기본값으로 덮지 않도록, 이 시드·화풍은 이미 적용된 것으로 표시
  appliedStyleKey = pickLayout().style + '|' + P.seed;
  for (const id of ['inkMode', 'paper', 'style', 'format', 'template', 'nClumps', 'flower', 'windOn', 'rockMode', 'debug', 'region', 'card']) {
    const el = $(id); if (!el) continue; if (el.type === 'checkbox') el.checked = !!P[id]; else el.value = P[id];
  }
  if (typeof inputs !== 'undefined') for (const k in inputs) { inputs[k].inp.value = P[k]; inputs[k].show(); }
  if (!noRegen) regen();
  return true;
}

function savePNG() { download(`orchid-${P.seed}-${stamp()}.png`, compositeCanvas().toDataURL('image/png')); }
// 고화질: 같은 장면을 S배로 다시 그림 (바람에 흔들린 그 순간의 모양). 캔버스 최대 크기를 넘으면 배율을 낮춤
async function savePNGHi(S) {
  S = Math.max(2, S | 0 || 2);
  if (typeof renderHi !== 'function') return savePNG();
  busy(T('exp.hiBusy', { s: S }));
  await new Promise(r => setTimeout(r, 30));                       // 안내 문구가 먼저 보이게
  try {
    const pic = renderHi(S), t = document.createElement('canvas'); t.width = pic.width; t.height = pic.height;
    const g = t.getContext('2d'); g.drawImage(pic, 0, 0);
    if (window.Inscribe && Inscribe.renderHi) g.drawImage(Inscribe.renderHi(pic.width / $('cv').width), 0, 0);
    const blob = await new Promise(r => t.toBlob(r, 'image/png'));
    download(`orchid-${P.seed}-${stamp()}-x${pic.width / $('cv').width}.png`, URL.createObjectURL(blob));
    busy(T('exp.hiDone', { s: pic.width / $('cv').width, w: t.width, h: t.height }), true);
  } catch (e) { busy(T('exp.hiFail', { msg: e.message }), true); }
}
function saveHTML() {
  const img = compositeCanvas().toDataURL('image/png'), st = JSON.stringify(getState()).replace(/</g, '\\u003c');
  const html = `<!doctype html>
<html lang="${window.I18N ? I18N.lang() : 'ko'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${T('exp.html.title', { seed: P.seed })}</title>
<style>html,body{margin:0;height:100%;background:#1b1916;color:#e9e2d4;font:13px system-ui,"Malgun Gothic",sans-serif}
body{display:flex;align-items:center;justify-content:center}img{max-width:96vw;max-height:92vh;box-shadow:0 6px 40px rgba(0,0,0,.55)}
#bar{position:fixed;left:0;right:0;bottom:0;padding:8px 14px;background:rgba(27,25,22,.85);font-size:12px}a{color:#d9a26b}</style></head>
<body><img alt="${T('exp.html.alt')}" src="${img}">
<div id="bar">${T('exp.html.bar')} <a id="open" href="#">${T('exp.html.open')}</a></div>
<script type="application/json" id="nanhwa-state">${st}</script>
<script>
document.getElementById('open').href = ${JSON.stringify(GEN_URL)} + '#state=' + encodeURIComponent(document.getElementById('nanhwa-state').textContent);
</script></body></html>`;
  download(`orchid-${P.seed}-${stamp()}.html`, URL.createObjectURL(new Blob([html], { type: 'text/html' })));
}
function loadFile(file) {
  const rd = new FileReader();
  rd.onload = () => {
    let txt = String(rd.result), st = null;
    const m = txt.match(/<script type="application\/json" id="nanhwa-state">([\s\S]*?)<\/script>/);
    try { st = JSON.parse(m ? m[1] : txt); } catch (e) { busy(T('exp.loadFail'), true); return; }
    if (applyState(st)) busy(T('exp.loaded'), true);
  };
  rd.readAsText(file);
}
async function saveWebM() {
  if (!window.MediaRecorder) { busy(T('exp.noRec'), true); return; }
  const cv = $('cv'), comp = document.createElement('canvas'); comp.width = cv.width; comp.height = cv.height;
  const g = comp.getContext('2d'), wasWind = P.windOn; P.windOn = true;
  let on = true; const draw = () => { if (!on) return; g.drawImage(cv, 0, 0, comp.width, comp.height); if ($('ins')) g.drawImage($('ins'), 0, 0, comp.width, comp.height); requestAnimationFrame(draw); }; draw();
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(comp.captureStream(30), { mimeType: mime, videoBitsPerSecond: 6e6 }), chunks = [];
  rec.ondataavailable = e => chunks.push(e.data);
  const done = new Promise(r => rec.onstop = r);
  rec.start(); busy(T('exp.rec'));
  await new Promise(r => setTimeout(r, 8000));
  rec.stop(); await done; on = false; P.windOn = wasWind;
  download(`orchid-${P.seed}-${stamp()}.webm`, URL.createObjectURL(new Blob(chunks, { type: 'video/webm' })));
  busy('');
}

window.Exporter = { savePNG, savePNGHi, saveHTML, saveWebM, loadFile, getState, applyState, say: busy };
// 주소에 #state=… 가 있으면 그 상태로 시작 (저장한 HTML에서 넘어온 경우)
window.Exporter.initialState = (() => {
  const m = location.hash.match(/^#state=(.*)$/);
  if (!m) return null;
  try { const st = JSON.parse(decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search); return st;  } catch (e) { return null; }   // ?wallpaper… 는 남김 (engine/hang.js)
})();
})();
