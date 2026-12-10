// 배경화면 모드: orchid-generator.html?wallpaper (Lively Wallpaper·Wallpaper Engine 같은 웹 배경화면 앱, 또는 브라우저 전체 화면용)
//  패널을 숨기고 그림만 표구해 어두운 벽에 겁니다. 난은 바람에 흔들리고, 몇 분마다 새 그림으로 천천히 바뀝니다.
//  그림 위의 편집(테두리·끌기)은 막습니다. 주소에 wallpaper 가 없으면 아무것도 하지 않음
//  옵션: ?wallpaper&interval=10&wind=0.45&fps=30&format=auto&ins=auto
//    interval  새 그림 간격(분). 0 이면 바꾸지 않음
//    wind      바람 세기 (0 이면 멈춤)
//    fps       바람 애니메이션 프레임 상한 (배경화면은 늘 떠 있으므로 기본 30)
//    format    auto | tall | album | wide (화폭)
//    ins       auto | always | kuan | none (화제. auto 는 엔진 기본대로 약 2/3 만)
(() => {
  const q = new URLSearchParams(location.search);
  if (!q.has('wallpaper')) return;
  const num = (k, d) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) && v >= 0 ? v : d; };
  const pick = (k, list) => (list.includes(q.get(k)) ? q.get(k) : list[0]);
  const C = {
    interval: num('interval', 10), wind: num('wind', 0.45), fps: num('fps', 30),
    format: pick('format', ['auto', 'tall', 'album', 'wide']), ins: pick('ins', ['auto', 'always', 'kuan', 'none']),
  };
  // 첫 그림(아래 인라인 스크립트의 resize)이 그려지기 전에 맞춰 둠: 화면 배치(CSS)와 그림 설정
  document.documentElement.classList.add('wallpaper');
  Object.assign(P, { windOn: C.wind > 0, wind: C.wind, format: C.format });
  Inscribe.O.mode = C.ins;

  // 바람 애니메이션 프레임 상한: frame 루프는 requestAnimationFrame(frame) 으로 자기를 다시 부르므로 전역 frame 을 감쌈
  if (C.fps > 0 && C.fps < 60) {
    const inner = window.frame, minMs = 1000 / C.fps - 1;
    let last = 0;
    window.frame = now => {
      if (now - last < minMs) { requestAnimationFrame(window.frame); return; }
      last = now; inner(now);
    };
  }

  // 새 그림: 천천히 사라졌다가, 화제 글씨까지 다 쓴 뒤 다시 나타남
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const frameEl = document.getElementById('frame');
  async function reveal() {
    await sleep(50);
    await Promise.race([Promise.resolve(Inscribe.pending).catch(() => {}), sleep(15000)]);   // 글자 획은 jsDelivr 에서 받아 옴
    frameEl.classList.remove('wp-hide');
  }
  async function next() {
    frameEl.classList.add('wp-hide');
    await sleep(2600);
    document.getElementById('bSeed').click();
    await reveal();
  }
  frameEl.classList.add('wp-hide');
  addEventListener('load', () => {
    reveal();
    if (C.interval > 0) setInterval(next, C.interval * 60000);
  });
})();
