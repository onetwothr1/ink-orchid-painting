/*
 * 전서 인장 엔진 (seal.js) — 전서(小篆) 글자로 백문·주문 인장을 새기고 '찍는 과정'을 흉내 내 인영을 만듦
 *
 * 글꼴: 中央研究院 「崇羲篆體」 v1.00 (說文解字·常用字表 11,596자, CC BY-ND 3.0 TW). 楷書 코드포인트에 小篆 자형.
 *   fonts/chongxi_seal_subset.otf (쓰는 글자만 남긴 부분 글꼴) — 없는 글자가 나오면 fonts/chongxi_seal.otf (전체본, CC BY-ND 3.0 TW. 출처: 中央研究院 小學堂)를 그때 불러옴
 * 인면: 글자를 칸에 맞춰 늘려 새김(4자 右上→右下→左上→左下, 2자 오른쪽부터, 3자 오른쪽 한 자 길게), 굵기·테·여백
 * 찍기: 돌 깨진 조각 × 손 압력의 쏠림·휨 × 인면 인주 막 얼룩 × 종이 섬유 결 × 전역 잡음 → 인주가 묻은 정도
 *
 * 쓰는 법: <script src="engine/seal.js"></script> → 전역 Seal
 *   await Seal.loadFont()
 *   const canvas = Seal.make('空谷幽蘭', 140, { kind: 'bai' }, seed)   // 투명 배경 2D 캔버스
 *   opts.vary (0..1): 0 이면 그대로, 올릴수록 크기·모양·인주 묻음·찍힌 각도·이지러짐이 달라짐 (새 난수 줄기 seal:vary)
 */
(function () {
'use strict';
const SCRIPT_URL = (document.currentScript && document.currentScript.src) || location.href;
// 화제·인장 글씨 엔진 (난화 본체와 같은 먹 셰이더)
// 획 데이터: Make Me a Hanzi (hanzi-writer-data, Arphic 글꼴 기반) — 글자마다 획 순서·중심선·윤곽
// 방식: 획 중심선을 따라, 윤곽에서 잰 폭으로, 붓 획을 한 획씩 그음. 그 위에 굵기·대비·기필·기울기·흔들림·먹 변화를 매개변수로
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash1(i) * (1 - u) + hash1(i + 1) * u; }
function n2(x, y) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash1(a * 157.3 + b * 311.7); return (h(ix, iy) * (1 - ux) + h(ix + 1, iy) * ux) * (1 - uy) + (h(ix, iy + 1) * (1 - ux) + h(ix + 1, iy + 1) * ux) * uy; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
// ───────────────────────── 전서 인장 (崇羲篆體) ─────────────────────────
// 글꼴: 中央研究院 「崇羲篆體」 v1.00 (說文解字 + 常用字表 11,596자, CC BY-ND 3.0 TW). 楷書 코드포인트에 小篆 자형이 들어 있음
// 획 데이터가 아니라 글꼴 윤곽을 칸에 맞춰 늘려 새기고, 굵기(침식/팽창)·인주 얼룩·가장자리 깨짐을 입힘
const SEAL_FONT = 'ChongxiSeal';
const SEAL_VARIANTS = { '淸': '清', '爲': '為' };
let sealFontReady = null, sealFullReady = null, sealFullOk = false;
const SUBSET_CHARS = new Set([...'一丁七丈三上下不丑且世丘丙並中串丹主乃久之乍乎乏乖乘乙九乞也乾亂了予事二于云互五井些亡交亥亦享京亭人仁仄仇今介仍仕他付仙仞代令以仰仲任仿伊伍伏伐休伯伴伶似但佇位低住佐佔何余佛作佩佯佳併使來侈侍供依侯侵侶便係俄俗俛俜保信修俯俱個倍倏倒倔倘候倚借倡倦倩值偃假偏偕做停健側偶偷傍傖備催傲傳傴傷傾僂僅僊像僕僧僮價儉儒儔儘優儵儷儼兀允元兄充先光免兒兕入內全兩八公六兮共其具兼冀冉再冒冠冥冬冰冶冷凋凌凍凜凝几凡凰出函分切刈列初別利刪到制刺刻則剋前剖剛剡剩剪副割劃劇劍力功加劣助劫勁勃勉動勖務勝勞勢勤勳勵勸勾勿匏化北匝匠匡匣匹區十千升午卉半卒協南博占卯印危即卷卻卿厄厓厚原厥厭厲去參又及友反叔取受叢口古句叨叩只召可史右吁各合吉同名吐向君吞吟否吩含吳吸吹吾呆告周味呵呼命和咐咫咬咸咽哀品哂哆哉哭哺唇唐唯唱商問啜啟啻啼啾善喚喜喟喧喬喻嗅嗔嗚嗜嗟嗣嘆嘉嘗嘯嘻噫噴嚴嚼囊囚四回因困固圃國園圓圖團土在圭地均坐坡坤坳垂垢垣埃埋城埴執培基堂堅堤堪報場堵塊塔塘塞塢填塵墀境墓墜增墨墮壁壇壑壓壞壤士壬壯壹壺壽夏夕外夙多夜夢大天太夫夬夭央失夷夸夾奇奈奉奎奏契奔奕奚奠奧奪奮女奴好如妃妄妍妒妖妙妝妨妻妾始姑姓委姞姣姬姿娑娛娜娟娥娩婀婆婉婚婦婪媒媚媲媾嫁嫉嫋嫌嫠嫩嬌子孔字存孝孟季孤孫孰學宇守安宋完宗官宙定宛宜客宣室宦宮害宴宵家宸容宿寂寄寅密富寐寒寓寞察寤寥實寧審寫寬寵寶寸寺封射將專尊尋對小少尖尚尤就尹尺尼尾局居屈屋屏展層履屬山岌岐岑岡岫岳岸峨峭峰島峻峽崇崎崔崖崢崩嵎嵐嵒嵩嵯嶄嶇嶷嶸嶺嶼巒巖川州巡巢工左巧巨巫差己已巳巴巵巾市布帆希帖帙帛帝帨師席帳帶帷常幃幅幬干平年并幸幹幻幼幽幾床序底店庚府度座庭庵庶康庸廑廟廡廢廣廬延建弁弄弈弓弔引弗弟弦張強彈彌彗彝形彩彭影彷役彼彿往征待徊律後徐徑徒得徘從御徨復循徬微德徹徽心必忌忍志忘忙忝忠快念忻忽怊怒怕思怡急性怨怪怯怳恃恆恍恐恕恙恥恧恨恩息恰悄悅悉悔悟悠患悱悲悴悵悶悼悽情惆惋惑惚惜惟惠惡想惹惻愀愁愈愉意愛愜感愧愴慆慇態慍慎慕慚慢慣慨慰慶慷憂憐憑憔憚憩憶憺應懊懲懷懸懼懽戀戊戌戎成我或戚戛戟戲戶房所扁扇扈扉手才打托扣扶承把抑投折披抱抵抹抽拂拄拈拊拋拍拓拔拙招拱拳拾持挂指挑振挹挺挽挾捉捐捕捨捲掀掃掇掌排掠採探接推掩掬揆描提插揖揚換握揭揮援損搔搖摧摩摭摵摸摹撇撞撥撫播撲撼擁擅擇擊操擎擔擠擢擥擬擯擷擺攀攏攙攜攝攬支收攸改放政故效敗敘教敢散敬敲整敷數斂文斑斗料斜斥斯新斷方於施旁旅旋旌旎族旖旗既日旨早旭昂昃昇昊明昏易昔星映春昧昨昭是時晉晏晚晝晞晤晦晨景晴晶智暇暈暉暑暖暗暢暫暮曄曉曖曙曠曰曲更曷書曹曾替最會月有朋服朕朗望朝期木未末本札朱朵李杏材村杖杜束杭杯東杳松板枉析枕林枝枯架枹柏染柔柮柯柰柱柳柴栗株根格栽桂桃案桑桓梁梅條梢梧梨梵棄棘棟棠森棱棲棹植椒楊楓楚楣楫業極楷概榆榛榭榮槃構槳樂樊樓標模樣樧樵樸樹樽橈橋橑機橫檀檻櫂櫋櫺欒欠次欣欲欸欺欽款歃歇歌歎歟歡止正此步武歧歲歷歸死殆殊殘殤段殷殺殿毀毋母每毓比毗毛毫氏民氛氣氤氳水永氾汀求汜汝江池汩汲決汾沃沅沈沉沐沒沓沖沙沛河治沼沾況泄泉泊法泛泝泠波泣泥注泫泬泰泱泳洄洋洌洒洗洛洞津洪洲活派流浣浥浦浩浪浮浴海消涉涓涕涯液涵涸涼淅淆淇淋淑淒淚淡淤淨淪淫淮深淵混淹淺添清渚減渝渠渡渭渴游渺渾湊湍湖湘湛湧湯湲溉源溘溟溢溥溪溫溯溷溼滁滄滅滋滌滎滑滴滿漁漓漙漚漠漢漣漪漫漲漳漸漿潔潘潛潤潦潭潮潯潺澄澆澗澤澧澨澳澹激濁濃濕濛濟濡濤濯濱濺瀋瀛瀝瀟瀾灌灑灤火灰炊炎炫為烈烏烝烽焉焚無然煉煌煙煦照煨煩熊熏熙熟熹燈燒燕營燠燥燦燭燮爐爛爪爭父爽爾牀牆片牘牙牛牡牧物特犀犁犬犯狀狂狎狠狸狹猒猖猗猛猜猶猷猿獨獲獵獻玄率玉王玕玩珍珠珥珮琅理琚琛琪琱琳琴瑕瑞瑟瑤瑱璆璚璜璧璫環瓊瓜瓣瓶瓷甌甍甘甚生用甫田由甲申男町畏畔留畛畝畢畦畫異當畹疇疊疏疑病痕痛瘁瘠瘦瘴癡癸登發白百皆皇皋皎皓皚皴盆盈益盍盎盛盟盡盤目盲直相省眄眇眉看真眠眩眷眼眾睇睡睢督睨睹瞥瞬瞻矚矢矣知短矮矯石砂砌砥破硯碎碧碩磅磊磨磴礙礫社祇祓祖神祠祥祭祿禁禋禍禎福禪禮禹禽秀私秉秋租秦移稀程稚稜稟種稱稽穀穆積穗穢穩穫穴究空穿窅窈窕窗窟窠窮竄竊立竟章竢童竦竭端競竹竽竿笆笏笑笙笛笠第筆等筍筐答策筠筵箋箕管箭節篁篇築篋篤篸簀簇簑簜簡簪簫簷簾簿籌籍籟籠籬米粉粗粟粲粹粼精糊糞系約紅紆紈紉紊納紗紙紛素索紫累細紳紺終絃組絇結絓絕絲絹絺綃經綠綢綣綬維網綴綺綻緇緊緒緗緣緤編緩緬練縈縑縞縫縱縷總繁繆繚繞繡繩繫繭繼繽繾纂續纍纔纕纖纚缸缽罅罔罕罪置罵罷罹罾羅羈羊羌美羞群羨義羲羽翁翅翎習翔翠翡翦翰翳翹翻翼耀老考者而耕耘耦耳耶耿聆聊聖聘聚聞聯聲聳職聽肅肆肇肉肌肖肘肚肥肩肯育肴背胎胚胡胤胭能脂脈脩脫腐腕腰腳腴腸腹膏膝膽臂臆臘臚臣臥臧臨自臭至致臺臼臾舅與興舉舊舌舍舒舛舞舟般舳舷舸船艦良艱色艸艾芊芒芙芝芟芥芬芭芰花芳芸芻芽苑苓苔苕苗苞苟若苦英苾茁茂茅茗茝茞茨茫茱茲茶茸荃荄草荊荒荔荷荼莎莓莖莛莠莫莽菁菅菉菊菌菜華菱菲萃萊萋萌萍萎萬萸萼落葆葉著葛葦葩葭葵葺蒂蒔蒙蒜蒲蒸蒹蒻蒼蒿蓀蓄蓉蓋蓬蓮蔓蔗蔚蔞蔣蔥蔭蔽蕃蕊蕙蕤蕩蕪蕭薄薋薌薑薜薠薦薪薰薺藉藎藏藐藜藝藤藥藪藹藻蘆蘇蘊蘋蘚蘭蘺蘿虎處虛虞號虧虫虯蛟蛸蜀蜂蜉蜓蜩蜻蝦蝴蝶融螳蟄蟲蠟蠡蠶蠹行街衛衝衡衢衣表衫衰衷衽袁袂袍袖袞被裁裂裊裏裔裙裛補裳裹製複褋褐褻襟襯襲西要覆見規覓視覘親覯覺覽觀角解觥觴觸言計訊託記訝訣訪設許訴詎詒詞詠試詩詰話詳誅誇認誕誘語誠誤誦說誰課誶誼調談諉請諒論諦諫諸謀謂謙謝謨謬謹謾譁證譏識譜警議護譽讀變讒讓谷谿豁豆豈豊豐豔豚象豪豹貌貞負財貢貧貪貫貴買貸費貽貿資賈賒賓賜賞賢賣賤賦質賴購贈贊赤赬赭走起趁超越趙趠趣趨足跡路踏踐踞踟蹁蹇蹊蹤躁躅躊躍躡身躬車軍軒軟軺較載輒輕輝輟輩輪輸輿轉轍辛辟辦辭辯辰辱農迂迎近返迥迫述迴迷迸迹追退送逃逅逍透逐逑途逕逗通逝造逢連進逸逼逾遁遂遄遇遊運遍過遏遐遑遒道達違遙遞遠遣遨適遭遮遯遲遷選遺遽避邀邂邃還邇邊邑邢那郁郊郎郢郵都鄂鄉鄭鄰鄴酉酌配酒酣酪酬酲酷醉醒醜醞醢醪醫醴釀釆采里重野量金釘釣釦釵鉏鉤銅銖銘銜銳銷鋒鋤錄錐錘錢錦錫錯鍾鎮鏘鏤鐘鐮鐵鑑長門閉開閏閑閒間閟閣閨閬閭閱閶閻閽闃闊闌闔闕關闥阜阡阮阻阿陂附陋陌降限陔院陣除陬陰陳陵陶陸陽隅隈階隔隕際障隨險隰隱隸雀雁雄雅集雕雖雙雛雜雞離難雨雪雲零雷電需霄霅震霏霑霜霞霧霪霰露霽靄靈青靖靚靜非面鞏鞦鞵韁韆韋韓韜音韶韻響頂頃順須頓頗領頭頷頸頹頻題顏顑願顛類顧顯顰風颯颸颺飄飆飛食飢飧飯飲飽飾養餐餘館餱饑饒饞首香馥馨馬馮馳馴駒駕駟駢駭騁騎騏騑騖騫騰騷驂驚驛驟驥驪骨骸體高髫髮髴鬆鬐鬢鬣鬥鬯鬱鬼魂魏魔魚魯鮑鮫鮮鯨鱓鱗鳥鳧鳩鳳鳴鴈鴣鴨鴻鵜鵡鵬鵲鶩鶴鶻鷓鷗鷲鷺鸚鸞鹹鹽鹿麋麓麗麝麥麻黃黍黎黑默點黨黯黷鼎鼓鼠鼻齊齋齒龍']);   // fonts/chongxi_seal_subset.otf 에 든 글자 (make_public.py 가 채움)
const SEAL_FULL = 'ChongxiSealFull';
function loadSealFont(url = new URL('../fonts/chongxi_seal_subset.otf', SCRIPT_URL).href) {
  if (!sealFontReady) sealFontReady = new FontFace(SEAL_FONT, `url(${url})`).load().then(f => { document.fonts.add(f); return true; });
  return sealFontReady;
}
// 부분 글꼴에 없는 글자(직접 입력한 인장 글귀)가 나오면 전체 글꼴을 한 번만 불러오고, 끝나면 'seal-fullfont' 이벤트로 다시 찍게 함
function loadSealFull() {
  if (!sealFullReady) sealFullReady = new FontFace(SEAL_FULL, `url(${new URL('../fonts/chongxi_seal.otf', SCRIPT_URL).href})`).load()
    .then(f => { document.fonts.add(f); sealFullOk = true; window.dispatchEvent(new Event('seal-fullfont')); return true; });
  return sealFullReady;
}
// 인장에 쓰는 글귀 (閑章·齋號 풍. 사람 이름이 아닌 것)
const SEAL_PHRASES = ['空谷幽蘭', '香祖', '蘭室', '清芬', '幽蘭', '同心', '王者香', '國香', '芝蘭', '君子', '墨緣', '遊戲翰墨', '寫意', '自得', '清風', '閑雲', '一片冰心', '長樂', '幽香', '蘭言', '心畫', '樂天', '無我', '如蘭', '蘭亭', '清賞', '雅玩', '靜觀'];
// 글자 하나를 잘 맞는 크기로 그린 뒤 실제 잉크 영역만 잘라냄
const _glyphCache = {};
function sealGlyph(ch) {
  ch = SEAL_VARIANTS[ch] || ch;
  if (_glyphCache[ch]) return _glyphCache[ch];
  const needFull = !SUBSET_CHARS.has(ch);
  if (needFull && !sealFullOk) { loadSealFull(); return { c: document.createElement('canvas'), x0: 0, y0: 0, w: 1, h: 1 }; }   // 전체 글꼴이 올 때까지 빈 칸 (캐시 안 함)
  const N = 256, c = document.createElement('canvas'); c.width = N; c.height = N; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${N * 0.8}px "${SEAL_FONT}", "${SEAL_FULL}"`;
  g.fillText(ch, N / 2, N / 2);
  const d = g.getImageData(0, 0, N, N).data; let x0 = N, y0 = N, x1 = 0, y1 = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[(y * N + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return (_glyphCache[ch] = { c, x0, y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) });
}
// 찍기 모델 값 (보정 페이지에서 맞춤). wear는 이전 반점 방식에서만 씀
const SEALZ_DEFAULT = { kind: 'bai', shape: 'square', weight: 0.0, wear: 0.45, border: 0.05, gap: 0.04, tilt: 0.012, stretch: 1.0,
  tiltP: 0.35, pNoise: 0.3, pScale: 0.3,          // 압력: 한쪽 쏠림, 완만한 휨의 세기·크기(인장 크기 대비)
  film: 0.55, filmScale: 0.09, fine: 0.3, fineScale: 0.035,   // 인주 막 두께 얼룩: 굵은·고운
  fiber: 0.5, fiberScale: 0.8,                   // 종이 섬유 결 세기·촘촘함(픽셀)
  t0: 0.6, soft: 0.22,                            // 찍힘 문턱(높을수록 많이 빠짐)·경계 부드러움
  grain: 0.3, grainScale: 0.45, pin: 0.4,         // 전역 잡음 세기·크기, 작은 빈 점
  chips: 5, chipSize: 0.035, chipEdge: 0.65,      // 돌 깨짐: 개수·크기·테두리 비율
  halo: 0.12, densVar: 0.25, alpha: 0.93, color: [176, 40, 32],
  vary: 0 };                                      // 인장 변화 0..1 (varyOpts). 0 이면 위 값 그대로
// 글자 배치: 4자는 오른쪽 위부터 세로로(右上→右下→左上→左下), 2자는 오른쪽부터 또는 위아래, 3자는 오른쪽 한 자가 길게
function sealCells(n, S, m, shape) {
  const I = S - 2 * m;
  if (n === 1) return [[m, m, I, I]];
  if (n === 2) return shape === 'tall' ? [[m, m, I, I / 2], [m, m + I / 2, I, I / 2]] : [[m + I / 2, m, I / 2, I], [m, m, I / 2, I]];
  if (n === 3) return [[m + I / 2, m, I / 2, I], [m, m, I / 2, I / 2], [m, m + I / 2, I / 2, I / 2]];
  if (n === 4) return [[m + I / 2, m, I / 2, I / 2], [m + I / 2, m + I / 2, I / 2, I / 2], [m, m, I / 2, I / 2], [m, m + I / 2, I / 2, I / 2]];
  // 5~6자: 오른쪽부터 세 줄 × 두 칸
  const cols = 3, rows = Math.ceil(n / cols), cells = [];
  for (let k = 0; k < n; k++) { const cx = cols - 1 - Math.floor(k / rows), cy = k % rows; cells.push([m + cx * I / cols, m + cy * I / rows, I / cols, I / rows]); }
  return cells;
}
function makeSealZ(text, S, o, seed) {
  o = Object.assign({}, SEALZ_DEFAULT, o);
  const vx = varyOpts(o, seed);                                        // opts.vary > 0 이면 o 를 흔들고 모양 변화값을 돌려줌
  const r = mulberry32(seed * 7 + 3), chars = [...text];
  const H = o.shape === 'tall' ? Math.round(S * 1.45) : S, W = S;        // 'tall': 세로로 긴 인장(引首印 풍)
  // 1) 글자 마스크
  const mk = document.createElement('canvas'); mk.width = W; mk.height = H; const mg = mk.getContext('2d');
  const m = S * (o.kind === 'bai' ? 0.09 : 0.11);
  const cells = o.shape === 'tall' ? (chars.length === 1 ? [[m, m, W - 2 * m, H - 2 * m]] : chars.map((_, k) => [m, m + k * (H - 2 * m) / chars.length, W - 2 * m, (H - 2 * m) / chars.length])) : sealCells(chars.length, S, m, o.shape);
  chars.forEach((ch, k) => {
    const gl = sealGlyph(ch), [cx, cy, cw, ch2] = cells[k], gp = S * o.gap / 2;
    mg.drawImage(gl.c, gl.x0, gl.y0, gl.w, gl.h, cx + gp, cy + gp, cw - 2 * gp, ch2 - 2 * gp);   // 칸에 꽉 차게 늘림 (인장 글자의 특징)
  });
  // 2) 굵기: 흐린 뒤 문턱값을 옮겨 팽창(+)/침식(−)
  let A = alphaOf(mg, W, H);
  A = blurA(A, W, H, Math.max(1, Math.round(S * 0.012)));
  const th = 0.5 - o.weight * 0.35;
  for (let i = 0; i < A.length; i++) A[i] = smooth(th - 0.12, th + 0.12, A[i]);
  // 3) 틀(사각·타원)과 합치기
  const F = new Float32Array(W * H), bw = S * o.border;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let inShape, ring;
    if (o.shape === 'oval') { const dx = (x - W / 2) / (W * 0.47), dy = (y - H / 2) / (H * 0.49), d = Math.hypot(dx, dy); inShape = d < 1; ring = d < 1 && d > 1 - bw / (W * 0.47); }
    else if (vx) {                                       // 변화: 둥근 모서리 + 들쭉날쭉한 돌 테두리
      const hx = W / 2 - S * 0.02, hy = H / 2 - S * 0.02, R = vx.round * S, px = Math.abs(x + 0.5 - W / 2) - (hx - R), py = Math.abs(y + 0.5 - H / 2) - (hy - R);
      const e = -(Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - R) + vx.wob * S * (n2(x / (S * 0.13) + vx.sd, y / (S * 0.13)) - 0.5) * 2;
      inShape = e > 0; ring = e > 0 && e < bw;
    }
    else { const e = Math.min(x, y, W - 1 - x, H - 1 - y) - S * 0.02; inShape = e > 0; ring = e > 0 && e < bw; }
    const i = y * W + x;
    F[i] = o.kind === 'bai' ? (inShape ? 1 - A[i] : 0) : (ring || (inShape && A[i] > 0) ? Math.max(ring ? 1 : 0, A[i]) : 0);
  }
  const B = blurA(F, W, H, 2), out = document.createElement('canvas'); out.width = W; out.height = H;
  const og = out.getContext('2d'), img = og.createImageData(W, H), d = img.data;
  if (o.stamp !== 'speckle') {
    // 4') 찍기 모델: 인면(돌)의 깨진 조각 × 손으로 누른 압력의 쏠림 × 인면에 묻은 인주 두께 × 종이 섬유 결 × 전역 잡음
    //     값은 모두 o의 매개변수
    const chips = [], nChip = Math.round(o.chips * (0.6 + 0.8 * r()));
    for (let k = 0; k < nChip; k++) {                      // 돌이 떨어져 나간 자리 (chipEdge 비율만큼 테두리·모서리)
      let cx, cy;
      if (r() < o.chipEdge) { const t = r() * 4, s0 = t % 1, side = Math.floor(t); cx = side === 0 ? s0 * W : side === 1 ? W : side === 2 ? (1 - s0) * W : 0; cy = side === 0 ? 0 : side === 1 ? s0 * H : side === 2 ? H : (1 - s0) * H; }
      else { cx = W * (0.15 + 0.7 * r()); cy = H * (0.15 + 0.7 * r()); }
      chips.push({ cx, cy, rad: S * o.chipSize * (0.4 + 1.2 * r()), sd: r() * 100 });
    }
    const ang = r() * 6.28, ca = Math.cos(ang), sa = Math.sin(ang);
    const ps = S * o.pScale, fs = S * o.filmScale, fs2 = S * o.fineScale;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (F[i] <= 0.01) continue;
      let g = F[i];
      for (const c of chips) {                               // 깨진 조각: 가장자리가 들쭉날쭉한 덩어리
        const dx = x - c.cx, dy = y - c.cy, dd = Math.hypot(dx, dy), aa = Math.atan2(dy, dx);
        if (dd < c.rad * (0.6 + 0.8 * noise1(aa * 2.5 + c.sd))) g = 0;
      }
      if (!g) continue;
      const P = 1 + o.tiltP * 2 * ((x / W - 0.5) * ca + (y / H - 0.5) * sa) + o.pNoise * (n2(x / ps + seed, y / ps) - 0.5);          // 압력
      const I = 1 + o.film * (n2(x / fs + seed * 3, y / fs) - 0.5) + o.fine * (n2(x / fs2 + seed * 5, y / fs2) - 0.5);             // 인주 막
      const T = 0.55 * n2(x * o.fiberScale + seed, y * o.fiberScale * 0.15) + 0.45 * n2(x * o.fiberScale * 0.15 + 7, y * o.fiberScale + seed);   // 종이 섬유
      const contact = P * I + o.fiber * (T - 0.5);
      let a = g * smooth(o.t0 - o.soft * 0.55, o.t0 + o.soft * 0.45, contact);
      // 전역 잡음: 잘 찍힌 곳도 인쇄처럼 깨끗하지 않게, 인면 전체에 약하게
      const g1 = n2(x * o.grainScale + seed * 11, y * o.grainScale), g2 = n2(x * o.grainScale * 2.3 + 5, y * o.grainScale * 2.3 + seed);
      a *= 1 - o.grain * (0.6 * smooth(0.45, 0.85, g1) + 0.4 * smooth(0.55, 0.9, g2));
      if (o.pin > 0 && hash1(i * 0.731 + seed) < o.pin * 0.08) a *= 0.35;   // 인주가 안 묻은 아주 작은 점
      const edge = 1 - Math.abs(B[i] - 0.5) * 2;              // 인면 가장자리에 인주가 몰려 조금 진함
      const dens = Math.min(1, 1 - o.densVar + o.densVar * (0.5 + (contact - o.t0)) + o.halo * edge);
      const col = o.color;
      d[i * 4] = col[0] * (0.92 + 0.08 * dens); d[i * 4 + 1] = col[1] + 22 * (1 - dens); d[i * 4 + 2] = col[2] + 12 * (1 - dens);
      d[i * 4 + 3] = Math.max(0, Math.min(1, a * (1 - o.densVar * 0.5 + o.densVar * 0.5 * dens))) * 255 * o.alpha;
    }
  } else
  // 4) (이전 방식) 반점: 가장자리 근처일수록 노이즈로 깎음, 큰 얼룩, 작은 빈 점, 모서리 이지러짐
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (F[i] <= 0.01) continue;
    const edge = 1 - Math.abs(B[i] - 0.5) * 2;                          // 가장자리 근처 1
    const fine = n2(x * 0.45 + seed, y * 0.45), big = n2(x / 16 + seed * 3, y / 16), corner = n2(x / 6 + seed * 9, y / 6);
    let a = F[i];
    if (edge > 0.2 && fine < 0.25 + 0.35 * o.wear * edge) a *= 0.1;     // 가장자리 깨짐
    if (n2(x * 0.9 + seed * 2, y * 0.9) < 0.06 + 0.12 * o.wear) a *= 0.25; // 인주가 안 묻은 작은 점
    a *= 0.72 + 0.28 * big - 0.12 * o.wear * (1 - big);                 // 인주 농담
    const dEdge = Math.min(x, y, W - 1 - x, H - 1 - y);
    if (dEdge < S * 0.06 && corner < 0.2 + 0.25 * o.wear) a *= 0.15;   // 바깥 테 이지러짐
    d[i * 4] = 170 + 20 * big; d[i * 4 + 1] = 32 + 14 * big; d[i * 4 + 2] = 28; d[i * 4 + 3] = Math.max(0, Math.min(1, a)) * 235;
  }
  og.putImageData(img, 0, 0);
  // 5) 살짝 기울여 찍힘
  const fin = document.createElement('canvas'); fin.width = W; fin.height = H; const fg = fin.getContext('2d');
  fg.translate(W / 2, H / 2); fg.rotate((r() - 0.5) * 2 * o.tilt);
  if (vx) fg.scale(vx.sx, vx.sy);                      // 변화: 크기·가로세로 비 (캔버스 크기는 그대로라 놓는 자리는 안 바뀜)
  fg.drawImage(out, -W / 2, -H / 2);
  return fin;
}
// 인장 변화 opts.vary (0..1). 0 이면 아무것도 바꾸지 않음(null). 올릴수록 크기·모양·인주 묻음·찍힌 각도·이지러짐이 달라짐
// 난수는 따로 줄기 'seal:vary' 에서 뽑아 기존 찍기 난수(seed*7+3)는 그대로
function varyOpts(o, seed) {
  const v = Math.max(0, Math.min(1, +o.vary || 0));
  if (!v) return null;
  let h = 2166136261; for (const c of 'seal:vary:' + seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rv = mulberry32(h >>> 0), sg = () => rv() * 2 - 1;
  o.weight += 0.25 * v * sg();                          // 획 굵기 (새김 깊이)
  o.border *= 1 + 0.6 * v * sg();                       // 테 두께
  o.tilt += 0.06 * v * rv();                            // 찍힌 각도
  o.tiltP += 0.5 * v * rv(); o.pNoise += 0.2 * v * rv();   // 한쪽으로 쏠린 누름
  o.t0 += 0.12 * v * sg();                              // 인주 묻음: + 덜 묻음, − 많이 묻음
  o.film += 0.3 * v * rv(); o.grain += 0.2 * v * rv();
  o.chips = o.chips * (1 + 1.6 * v * rv()); o.chipSize *= 1 + 0.9 * v * rv();   // 이지러짐
  // 색: 바랜 주홍~벽돌색 쪽으로, 조금 옅게
  const fade = 0.75 * v * rv(), warm = sg() * v, c = o.color;
  o.color = [c[0] - 22 * fade + 10 * warm, c[1] + 26 * fade + 22 * Math.max(0, warm), c[2] + 22 * fade];
  o.alpha *= 1 - 0.22 * v * rv();
  const scale = 1 - 0.2 * v * rv(), asp = 1 + 0.16 * v * sg();
  return { sx: scale * Math.min(1, asp), sy: scale * Math.min(1, 1 / asp), round: 0.16 * v * rv(), wob: 0.03 * v * rv(), sd: rv() * 100 };
}
function alphaOf(g, W, H) { const d = g.getImageData(0, 0, W, H).data, A = new Float32Array(W * H); for (let i = 0; i < W * H; i++) A[i] = d[i * 4 + 3] / 255; return A; }
function blurA(A, W, H, rad) {                // 가로·세로 상자 흐림
  const T = new Float32Array(W * H), O = new Float32Array(W * H), n = 2 * rad + 1;
  for (let y = 0; y < H; y++) { let s = 0; for (let x = -rad; x <= rad; x++) s += A[y * W + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) { T[y * W + x] = s / n; s += A[y * W + Math.min(W - 1, x + rad + 1)] - A[y * W + Math.max(0, x - rad)]; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -rad; y <= rad; y++) s += T[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) { O[y * W + x] = s / n; s += T[Math.min(H - 1, y + rad + 1) * W + x] - T[Math.max(0, y - rad) * W + x]; } }
  return O;
}


window.Seal = { loadFont: loadSealFont, make: makeSealZ, PHRASES: SEAL_PHRASES, DEFAULT: SEALZ_DEFAULT, cells: sealCells };
})();
