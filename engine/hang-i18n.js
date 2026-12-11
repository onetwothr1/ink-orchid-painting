/*
 * 화면에 걸기(hang.js)의 영어·중국어 문구.
 * hang.js 는 한국어로 그리고, 여기서 화면에 나온 글(글자 마디·title·aria-label·data-tip)을 지금 언어로 바꿈.
 *   - TR: 한국어 문구(앞뒤 공백 뺀 것) → [en, zh-Hans, zh-Hant]
 *   - PAT: 숫자 등이 끼는 문구는 정규식으로
 *   - 문장 속에 <b>·링크가 섞인 안내(바탕화면 앱 설명)는 hang.js 에서 HangI18N.html(키)로 통째로 가져감
 * 한국어(ko)면 아무것도 하지 않음.
 */
(function () {
  const TR = {
    // 이름·막대
    '화면에 걸기': ['Wallpaper mode', '壁纸模式', '桌布模式'],
    '그림을 화면 가득 걸어 두고 감상': ['Show the painting full screen', '让画铺满整个屏幕欣赏', '讓畫鋪滿整個螢幕欣賞'],
    '화면에 걸기 설정': ['Wallpaper mode settings', '壁纸模式设置', '桌布模式設定'],
    '화면에 걸기 조작': ['Wallpaper mode controls', '壁纸模式控制', '桌布模式控制'],
    '화면을 클릭하면 전체화면으로 돌아가요': ['Click the screen to go back to full screen', '点击画面即可回到全屏', '點一下畫面即可回到全螢幕'],
    '멈춤': ['Pause', '暂停', '暫停'],
    '계속': ['Resume', '继续', '繼續'],
    '다음 그림': ['Next', '下一幅', '下一幅'],
    '모두 새로': ['Renew all', '全部换新', '全部換新'],
    '그리는 모습': ['Watch it drawn', '观看绘制', '觀看繪製'],
    '바로 완성': ['Finish now', '立即完成', '立即完成'],
    '설정': ['Settings', '设置', '設定'],
    '저장': ['Save', '保存', '儲存'],
    '편집': ['Edit', '编辑', '編輯'],
    '이 폭 편집': ['Edit this panel', '编辑这一扇', '編輯這一扇'],
    '나가기': ['Exit', '退出', '離開'],
    '나가기 (Esc)': ['Exit (Esc)', '退出 (Esc)', '離開 (Esc)'],
    '이어서 그려요 (Space)': ['Continue drawing (Space)', '继续画 (Space)', '繼續畫 (Space)'],
    '그리던 곳에서 잠시 멈춰요 (Space)': ['Pause the drawing here (Space)', '在此暂停作画 (Space)', '在此暫停作畫 (Space)'],
    '다시 움직여요 (Space)': ['Start moving again (Space)', '重新动起来 (Space)', '重新動起來 (Space)'],
    '그림이 바뀌지 않게 멈춰요 (Space)': ['Stop the paintings from changing (Space)', '暂停换画 (Space)', '暫停換畫 (Space)'],
    '바람과 그림 바뀜을 멈춰요 (Space)': ['Pause the wind and painting changes (Space)', '暂停风和换画 (Space)', '暫停風和換畫 (Space)'],
    '고정한 그림은 그대로 두고 나머지를 새로 그려요.': ['Keeps pinned panels and repaints the rest.', '保留已固定的画，其余重新画。', '保留已固定的畫，其餘重新畫。'],
    '새 그림으로 바꿔요 (→)': ['Change to a new painting (→)', '换一幅新画 (→)', '換一幅新畫 (→)'],
    '고른 폭을 편집기로 가져가요.': ['Opens the selected panel in the editor.', '把选中的一扇带到编辑器。', '把選中的一扇帶到編輯器。'],
    '이 그림을 편집기로 가져가요.': ['Opens this painting in the editor.', '把这幅画带到编辑器。', '把這幅畫帶到編輯器。'],
    '바뀜 · 바람 · 배치': ['Changes · Wind · Layout', '更换 · 风 · 布局', '更換 · 風 · 布局'],
    '다 그린 그림으로 바로 넘어가요.': ['Jumps to the finished painting.', '直接显示画好的画。', '直接顯示畫好的畫。'],
    '이 그림을 빈 종이부터 그려 보여요.': ['Paints this one again from blank paper.', '从白纸开始把这幅画画一遍。', '從白紙開始把這幅畫畫一遍。'],
    '그리는 중이에요': ['Still painting', '正在画', '正在畫'],
    '그리는 중…': ['Painting…', '正在画…', '正在畫…'],
    '저장하는 중…': ['Saving…', '正在保存…', '正在儲存…'],
    '8초 동안 녹화하는 중…': ['Recording for 8 seconds…', '正在录制 8 秒…', '正在錄製 8 秒…'],
    '저장했어요': ['Saved', '已保存', '已儲存'],
    // 병풍 폭
    '고른 폭': ['Selected panel', '选中的一扇', '選中的一扇'],
    '왼쪽으로 옮기기': ['Move left', '向左移', '向左移'],
    '왼쪽으로 옮기기 (Shift+←)': ['Move left (Shift+←)', '向左移 (Shift+←)', '向左移 (Shift+←)'],
    '오른쪽으로 옮기기': ['Move right', '向右移', '向右移'],
    '오른쪽으로 옮기기 (Shift+→)': ['Move right (Shift+→)', '向右移 (Shift+→)', '向右移 (Shift+→)'],
    '다시 그리기': ['Repaint', '重画', '重畫'],
    '이 폭만 새로 그려요.': ['Repaints only this panel.', '只重画这一扇。', '只重畫這一扇。'],
    '고정': ['Pin', '固定', '固定'],
    '고정됨': ['Pinned', '已固定', '已固定'],
    '처음 그림': ['First painting', '最初的画', '最初的畫'],
    "고정돼 있어요. '모두 새로'나 바뀔 시간이 되어도 이 그림은 남아요. 풀면 다음에 바뀔 때 함께 바뀌어요.": [
      "Pinned. It stays through 'Renew all' and scheduled changes. Unpin it to let it change next time.",
      '已固定。按“全部换新”或到了换画时间，这幅也会留下。取消固定后，下次会一起换。',
      '已固定。按「全部換新」或到了換畫時間，這幅也會留下。取消固定後，下次會一起換。'],
    "고정하면 '모두 새로'나 바뀔 시간이 되어도 이 그림은 남아요. 풀면 다음에 바뀔 때 함께 바뀌어요.": [
      "Pin it to keep it through 'Renew all' and scheduled changes. Unpin it to let it change next time.",
      '固定后，按“全部换新”或到了换画时间，这幅也会留下。取消固定后，下次会一起换。',
      '固定後，按「全部換新」或到了換畫時間，這幅也會留下。取消固定後，下次會一起換。'],
    // 설정
    '바뀜': ['Changes', '更换', '更換'],
    '이 그림 그대로': ['Keep this painting', '保持这幅画', '保持這幅畫'],
    '이 병풍 그대로': ['Keep this screen', '保持这架屏风', '保持這座屏風'],
    '분마다 새 그림': ['min per painting', '分钟换一幅', '分鐘換一幅'],
    '간격 줄이기': ['Shorter', '缩短间隔', '縮短間隔'],
    '간격 늘리기': ['Longer', '延长间隔', '延長間隔'],
    '몇 분마다': ['Minutes', '每隔几分钟', '每隔幾分鐘'],
    '매일 오늘의 난': ["Today's orchid, daily", '每天“今日之兰”', '每天「今日之蘭」'],
    '오늘의 난은 날마다 정해진 한 그림이라, 화면 모양에 맞지 않는 화폭으로 나올 수도 있어요. 남는 곳은 같은 종이로 채워요.': [
      "Today's orchid is one fixed painting per day, so its format may not match your screen. Any space left is filled with the same paper.",
      '“今日之兰”每天固定一幅，画幅可能和屏幕形状不合，空出的地方用同样的纸补满。',
      '「今日之蘭」每天固定一幅，畫幅可能和螢幕形狀不合，空出的地方用同樣的紙補滿。'],
    '새 그림은 그려 가며 보여 주기': ['Paint new paintings stroke by stroke', '新画一笔一笔画出来', '新畫一筆一筆畫出來'],
    '화폭': ['Format', '画幅', '畫幅'],
    '화면에 맞춰': ['Fit screen', '配合屏幕', '配合螢幕'],
    '가끔 세로 족자도': ['Mix in scrolls', '偶尔来一幅立轴', '偶爾來一幅立軸'],
    '가끔 세로·가로 족자도': ['Mix in scrolls', '偶尔来一幅立轴或横披', '偶爾來一幅立軸或橫披'],
    '가끔 가로 화첩도': ['Mix in album leaves', '偶尔来一幅册页', '偶爾來一幅冊頁'],
    '가끔 세로 족자가 섞여요. 양옆은 같은 종이로 채워요.': ['Now and then a hanging scroll. The sides are filled with the same paper.', '偶尔夹一幅立轴，两边用同样的纸补满。', '偶爾夾一幅立軸，兩邊用同樣的紙補滿。'],
    '가끔 세로 족자나 가로 족자가 섞여요. 남는 곳은 같은 종이로 채워요.': ['Now and then a hanging or horizontal scroll. Any space left is filled with the same paper.', '偶尔夹一幅立轴或横披，空出的地方用同样的纸补满。', '偶爾夾一幅立軸或橫披，空出的地方用同樣的紙補滿。'],
    '가끔 가로 화첩이 섞여요. 위아래는 같은 종이로 채워요.': ['Now and then an album leaf. Top and bottom are filled with the same paper.', '偶尔夹一幅册页，上下用同样的纸补满。', '偶爾夾一幅冊頁，上下用同樣的紙補滿。'],
    '가끔 세로 족자도 나와요.': ['Now and then a hanging scroll appears.', '偶尔也会出现立轴。', '偶爾也會出現立軸。'],
    '가끔 세로·가로 족자도 나와요.': ['Now and then a hanging or horizontal scroll appears.', '偶尔也会出现立轴或横披。', '偶爾也會出現立軸或橫披。'],
    '가끔 가로 화첩도 나와요.': ['Now and then an album leaf appears.', '偶尔也会出现册页。', '偶爾也會出現冊頁。'],
    '배치': ['Layout', '布局', '布局'],
    '한 폭': ['Single', '单幅', '單幅'],
    '병풍': ['Folding screen', '屏风', '屏風'],
    '시험 중인 기능이에요': ['This feature is still in testing', '这项功能还在测试中', '這項功能還在測試中'],
    '폭 수': ['Panels', '扇数', '扇數'],
    '병풍 폭 수': ['Number of panels', '屏风扇数', '屏風扇數'],
    '바위 기둥이나 가운데 큰 바위가 있는 세로 족자 그림만 병풍으로 걸 수 있어요.': [
      'Only hanging scrolls with a rock pillar or a large central rock can become a folding screen.',
      '只有带石柱或中央大石的立轴，才能挂成屏风。',
      '只有帶石柱或中央大石的立軸，才能掛成屏風。'],
    '바탕': ['Surface', '材质', '材質'],
    '자동': ['Auto', '自动', '自動'],
    '화선지': ['Xuan paper', '宣纸', '宣紙'],
    '비단': ['Silk', '绢本', '絹本'],
    '화제': ['Inscription', '题字', '題字'],
    '자동 (그림에 따라)': ['Auto (by painting)', '自动（按画而定）', '自動（依畫而定）'],
    '글귀·관지·인장 모두': ['Poem, signature and seal', '诗句、落款、印章都有', '詩句、落款、印章都有'],
    '관지·인장만': ['Signature and seal only', '只有落款和印章', '只有落款和印章'],
    '넣지 않음': ['None', '不加', '不加'],
    '폭마다 같은 꼴의 화제 (기본)': ['Matching poem on every panel (default)', '每扇题同样格式的诗（默认）', '每扇題同樣格式的詩（預設）'],
    '왼쪽 끝 폭에만 화제': ['Poem on the leftmost panel only', '只在最左一扇题诗', '只在最左一扇題詩'],
    '왼쪽 끝 폭에만 관지·인장': ['Signature and seal on the leftmost panel only', '只在最左一扇落款钤印', '只在最左一扇落款鈐印'],
    '기본은 폭마다 글자 수와 높이가 같은 화제와 인장을 하나씩 써요. 한 곳에만 쓰고 싶으면 왼쪽 끝 폭(마지막 폭)을 고르세요. 새로 그리는 폭부터 반영돼요.': [
      'By default each panel gets a poem of the same length and height, and a seal. To write it in one place only, choose the leftmost (last) panel. Applies from the next panel painted.',
      '默认每扇题一首字数、高度相同的诗，并钤一方印。若只想题在一处，请选最左一扇（最后一扇）。从新画的那扇开始生效。',
      '預設每扇題一首字數、高度相同的詩，並鈐一方印。若只想題在一處，請選最左一扇（最後一扇）。從新畫的那扇開始生效。'],
    '새로 그리는 그림부터 반영돼요.': ['Applies from the next painting.', '从下一幅新画开始生效。', '從下一幅新畫開始生效。'],
    '아래 여백': ['Bottom margin', '底部留白', '底部留白'],
    '화면 아래 여백': ['Bottom margin', '屏幕底部留白', '螢幕底部留白'],
    '없음': ['None', '无', '無'],
    '작업 표시줄만큼': ['Taskbar height', '任务栏高度', '工作列高度'],
    '작업 표시줄에 그림이 가리지 않게 화면 아래를 비워 둬요. 바꾸면 바로 반영돼요.': [
      'Leaves room at the bottom so the taskbar does not cover the painting. Applies right away.',
      '在屏幕底部留出空间，免得任务栏挡住画。改了立即生效。',
      '在螢幕底部留出空間，免得工作列擋住畫。改了立即生效。'],
    '바탕화면에서 작업 표시줄에 그림이 가리지 않게 아래를 비워 둬요. 비운 곳도 같은 종이예요.': [
      'Leaves room at the bottom so the taskbar does not cover the painting on your desktop. The empty space is the same paper.',
      '在桌面上底部留出空间，免得任务栏挡住画。留白处也是同样的纸。',
      '在桌面上底部留出空間，免得工作列擋住畫。留白處也是同樣的紙。'],
    '바람': ['Wind', '风', '風'],
    '고요': ['Still', '静', '靜'],
    '세게': ['Strong', '强', '強'],
    '바람 세기': ['Wind strength', '风力', '風力'],
    '화질 및 성능': ['Quality & performance', '画质与性能', '畫質與效能'],
    '절전': ['Saver', '省电', '省電'],
    '보통': ['Normal', '普通', '普通'],
    '최대': ['Max', '最高', '最高'],
    '세부 설정': ['Details', '详细设置', '詳細設定'],
    '해상도': ['Resolution', '分辨率', '解析度'],
    '초당 프레임 수(FPS)': ['Frames per second (FPS)', '每秒帧数（FPS）', '每秒影格數（FPS）'],
    '흔들리는 잎': ['Swaying leaves', '摇动的叶子', '搖動的葉子'],
    '적게': ['Few', '少', '少'],
    '모두': ['All', '全部', '全部'],
    '기기에 맞춰 알아서 조절해요.': ['Adjusts itself to your device.', '根据设备自动调节。', '依裝置自動調節。'],
    '해상도와 움직임을 줄여 기기를 아껴요.': ['Lowers resolution and motion to spare your device.', '降低分辨率和动态，减轻设备负担。', '降低解析度和動態，減輕裝置負擔。'],
    '조금 더 선명하게, 큰 잎들이 흔들려요.': ['A little sharper; the large leaves sway.', '更清晰一些，大叶子会摇动。', '更清晰一些，大葉子會搖動。'],
    '가장 선명하게, 모든 잎이 흔들려요.': ['Sharpest; every leaf sways.', '最清晰，所有叶子都摇动。', '最清晰，所有葉子都搖動。'],
    '세부 설정에서 맞춘 값을 써요.': ['Uses the values you set in Details.', '使用详细设置里的数值。', '使用詳細設定裡的數值。'],
    '기기에 맞춰 알아서 조절해요. 가장 좋게 시작해서, 버거우면 흔들리는 잎 수 → 해상도 → FPS 순으로 낮춰요.': [
      'Adjusts itself to your device. Starts at the best quality and, if it struggles, lowers swaying leaves → resolution → FPS, in that order.',
      '根据设备自动调节。从最佳画质开始，吃力时依次降低摇动的叶子数 → 分辨率 → FPS。',
      '依裝置自動調節。從最佳畫質開始，吃力時依序降低搖動的葉子數 → 解析度 → FPS。'],
    '해상도를 낮추고 긴 잎 몇 장만 천천히 흔들어요. 노트북이나 오래 켜 둘 때.': [
      'Lower resolution, and only a few long leaves sway slowly. For laptops or leaving it on.',
      '降低分辨率，只有几片长叶慢慢摇动。适合笔记本或长时间开着。',
      '降低解析度，只有幾片長葉慢慢搖動。適合筆電或長時間開著。'],
    '화면 해상도 그대로, 모든 잎이 부드럽게 흔들려요. 기기 부담이 커요.': [
      'Full screen resolution, every leaf sways smoothly. Heavy on the device.',
      '使用屏幕原始分辨率，所有叶子流畅摇动。设备负担较大。',
      '使用螢幕原始解析度，所有葉子流暢搖動。裝置負擔較大。'],
    '세부 설정에서 직접 맞춘 값을 써요.': ['Uses the values you set yourself in Details.', '使用你在详细设置里调好的数值。', '使用你在詳細設定裡調好的數值。'],
    // 저장 판
    '바탕화면 크기': ['Desktop size', '桌面尺寸', '桌面尺寸'],
    '그림만': ['Painting only', '仅画作', '僅畫作'],
    '이 폭 PNG': ['This panel PNG', '这一扇 PNG', '這一扇 PNG'],
    '이 폭 WebM': ['This panel WebM', '这一扇 WebM', '這一扇 WebM'],
    '이 폭 HTML': ['This panel HTML', '这一扇 HTML', '這一扇 HTML'],
    '병풍 PNG': ['Screen PNG', '屏风 PNG', '屏風 PNG'],
    '병풍 HTML': ['Screen HTML', '屏风 HTML', '屏風 HTML'],
    // 설정 창
    '지금 그림을 화면 가득 걸어 두고 감상해요. 바탕화면이나 TV에 띄워 두기 좋아요.': [
      'Hang the current painting across the whole screen. Nice on a desktop or a TV.',
      '把当前的画铺满整个屏幕欣赏，适合放在桌面或电视上。',
      '把目前的畫鋪滿整個螢幕欣賞，適合放在桌面或電視上。'],
    '더 보기': ['More', '更多', '更多'],
    '전체화면으로 감상': ['View full screen', '全屏欣赏', '全螢幕欣賞'],
    '감상하기': ['View', '欣赏', '欣賞'],
    '바탕화면으로 쓰기': ['Use as wallpaper', '用作桌面壁纸', '用作桌面桌布'],
    '닫기': ['Close', '关闭', '關閉'],
    '뒤로': ['Back', '返回', '返回'],
    '운영체제': ['Operating system', '操作系统', '作業系統'],
    "바탕화면에서도 난이 바람에 흔들리게 하려면 '움직이는 배경화면' 앱이 하나 필요해요. 웹 주소 하나만 넣으면 되는 무료 앱이에요.": [
      'To have the orchid sway on your desktop, you need a live wallpaper app. It is free, and all it needs is one web address.',
      '想让兰花在桌面上随风摇曳，需要一个“动态壁纸”应用。它是免费的，只要填一个网址。',
      '想讓蘭花在桌面上隨風搖曳，需要一個「動態桌布」應用程式。它是免費的，只要填一個網址。'],
    '앱 없이 멈춘 그림으로 쓰려면?': ['Prefer a still image without an app?', '不用应用，只要静止的画？', '不用應用程式，只要靜止的畫？'],
    '화면 크기 PNG 저장': ['Save PNG at screen size', '按屏幕尺寸保存 PNG', '依螢幕尺寸儲存 PNG'],
    '남는 곳은 같은 종이로 이어 채워요.': ['Any space left is filled with the same paper.', '空出的地方用同样的纸接着补满。', '空出的地方用同樣的紙接著補滿。'],
    "바뀜이 '이 그림 그대로'면 새 그림을 그리지 않아요.": ["With 'Keep this painting', no new paintings are made.", '“更换”设为“保持这幅画”时，不会画新画。', '「更換」設為「保持這幅畫」時，不會畫新畫。'],
    '화면을 가득 채우는 그림만 그려요.': ['Only paints paintings that fill the screen.', '只画铺满屏幕的画。', '只畫鋪滿螢幕的畫。'],
    '이 병풍을 그대로 걸어 두어요.': ['Keeps this folding screen as it is.', '这架屏风原样挂着。', '這座屏風原樣掛著。'],
    '지금 그림을 그대로 걸어 두어요.': ['Keeps the current painting as it is.', '当前的画原样挂着。', '目前的畫原樣掛著。'],
    '날마다 바뀌는 오늘의 난을 걸어요. 오늘은 누구에게나 같은 그림이에요.': [
      "Shows Today's orchid, which changes every day. Today it is the same painting for everyone.",
      '挂上每天一换的“今日之兰”。今天每个人看到的都是同一幅。',
      '掛上每天一換的「今日之蘭」。今天每個人看到的都是同一幅。'],
    '주소 복사': ['Copy address', '复制网址', '複製網址'],
    '주소를 복사했어요. 배경화면 앱에 붙여 넣으세요.': ['Address copied. Paste it into your wallpaper app.', '网址已复制，请粘贴到壁纸应用里。', '網址已複製，請貼到桌布應用程式裡。'],
    '병풍 파일이에요.': ['This is a folding screen file.', '这是屏风文件。', '這是屏風檔案。'],
    '병풍으로 걸기': ['Hang as a folding screen', '挂成屏风', '掛成屏風'],
  };
  const PAT = [
    [/^자동 \((\d+)폭\)$/, n => [`Auto (${n})`, `自动（${n} 扇）`, `自動（${n} 扇）`]],
    [/^(\d+)폭$/, n => [`${n} panels`, `${n} 扇`, `${n} 扇`]],
    [/^그리는 중… (\d+) \/ (\d+)$/, (a, b) => [`Painting… ${a} / ${b}`, `正在画… ${a} / ${b}`, `正在畫… ${a} / ${b}`]],
    [/^(낮게|중간|화면 그대로) · (\d+)px$/, (k, px) => { const m = { '낮게': ['Low', '低', '低'], '중간': ['Medium', '中', '中'], '화면 그대로': ['Native', '屏幕原始', '螢幕原始'] }[k]; return m.map(t => `${t} · ${px}px`); }],
    [/^고정하지 않은 폭이 (.+)마다 한꺼번에 새로 그려져요\.$/, t => { const d = dur(t); return [`Unpinned panels are repainted together every ${d[0]}.`, `未固定的各扇每${d[1]}一起重画。`, `未固定的各扇每${d[2]}一起重畫。`]; }],
    [/^지금 그림으로 시작해서 (.+?)마다 새 그림으로 바뀌어요\.(?: (.+))?$/, (t, rest) => {
      const d = dur(t), r = rest ? tr1(rest) : null;
      return [`Starts with the current painting and changes to a new one every ${d[0]}.`, `从当前的画开始，每${d[1]}换一幅新画。`, `從目前的畫開始，每${d[2]}換一幅新畫。`].map((s, i) => (r ? s + ' ' + r[i] : s));
    }],
    [/^(.+) \(공개 사이트 주소로 만들었어요\.\)$/, a => { const r = tr1(a) || [a, a, a]; return [r[0] + ' (Made with the public site address.)', r[1] + '（已改用公开网站的网址。）', r[2] + '（已改用公開網站的網址。）']; }],
    [/^복사하지 못했어요\. 이 주소를 직접 복사하세요: (.+)$/, u => [`Could not copy. Copy this address yourself: ${u}`, `复制失败，请手动复制这个网址：${u}`, `複製失敗，請自行複製這個網址：${u}`]],
  ];
  // fmtMin 결과("10분", "1시간 30분", "2시간") → [en, hans, hant]
  function dur(t) {
    const h = +((/(\d+)시간/.exec(t) || [])[1] || 0), m = +((/(\d+)분/.exec(t) || [])[1] || 0);
    const en = [h ? h + (h > 1 ? ' hours' : ' hour') : '', m ? m + ' min' : ''].filter(Boolean).join(' ');
    const zh = (h ? h + '小时' : '') + (m ? m + '分钟' : ''), zt = (h ? h + '小時' : '') + (m ? m + '分鐘' : '');
    return [en, zh, zt];
  }
  const IDX = { en: 0, 'zh-Hans': 1, 'zh-Hant': 2 };
  const lang = () => (window.I18N ? I18N.lang() : 'ko');
  function tr1(s) { if (TR[s]) return TR[s]; for (const [re, f] of PAT) { const m = re.exec(s); if (m) return f(...m.slice(1)); } return null; }
  function t(s) {
    const i = IDX[lang()]; if (i == null || !s) return s;
    const k = s.trim(), r = tr1(k); if (!r) return s;
    const a = s.slice(0, s.indexOf(k)), b = s.slice(s.indexOf(k) + k.length);
    return a + r[i] + b;
  }
  const ATTR = ['title', 'aria-label', 'data-tip'];
  function walk(root) {
    if (IDX[lang()] == null || !root) return;
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) { if (/[가-힣]/.test(n.nodeValue)) { const v = t(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } }
    const els = root.querySelectorAll ? [root, ...root.querySelectorAll('[title],[aria-label],[data-tip]')] : [];
    for (const e of els) for (const a of ATTR) { const v = e.getAttribute && e.getAttribute(a); if (v && /[가-힣]/.test(v)) { const w = t(v); if (w !== v) e.setAttribute(a, w); } }
  }
  // 바뀌는 대로 바꿈 (마이크로태스크라 그리기 전에 끝남)
  const seen = new WeakSet();
  const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(recs => {
    if (IDX[lang()] == null) return;
    for (const r of recs) walk(r.type === 'characterData' ? r.target.parentNode : r.target);
  }) : null;
  function watch(el) { if (!el || !mo || seen.has(el)) return; seen.add(el); mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR }); walk(el); }

  // 문장 속에 굵은 글씨·링크·단추가 섞인 안내 (바탕화면 앱)
  const COPY = '<button type="button" class="hdCopy">{copy}</button>';
  const HTML = {
    mac: {
      en: `<li><span>Install <b>Plash</b>. <a href="https://apps.apple.com/app/plash/id1494023538" target="_blank" rel="noopener">Open in the App Store ↗</a></span></li>
      <li><span>Copy this painting's address. ${COPY}</span></li>
      <li><span>Click the Plash icon in the menu bar, choose Add Website, and paste the address.</span></li>
      <li><span>The orchid now hangs on your desktop. To change paintings, copy a new address here and replace it.</span></li>`,
      'zh-Hans': `<li><span>安装 <b>Plash</b>。<a href="https://apps.apple.com/app/plash/id1494023538" target="_blank" rel="noopener">在 App Store 中打开 ↗</a></span></li>
      <li><span>复制这幅画的网址。${COPY}</span></li>
      <li><span>点屏幕顶部菜单栏里的 Plash 图标，选“添加网站”（Add Website），粘贴网址。</span></li>
      <li><span>兰花就挂到桌面上了。想换一幅，就在这里重新复制网址替换。</span></li>`,
      'zh-Hant': `<li><span>安裝 <b>Plash</b>。<a href="https://apps.apple.com/app/plash/id1494023538" target="_blank" rel="noopener">在 App Store 中開啟 ↗</a></span></li>
      <li><span>複製這幅畫的網址。${COPY}</span></li>
      <li><span>點螢幕頂端選單列裡的 Plash 圖示，選「加入網站」（Add Website），貼上網址。</span></li>
      <li><span>蘭花就掛到桌面上了。想換一幅，就在這裡重新複製網址替換。</span></li>`,
    },
    win: {
      en: `<li><span>Install <b>Lively Wallpaper</b>. <a href="https://apps.microsoft.com/detail/9ntm2qc6qws7" target="_blank" rel="noopener">Open in the Microsoft Store ↗</a></span></li>
      <li><span>Copy this painting's address. ${COPY}</span></li>
      <li><span>Open Lively, click <b>+</b> (Add wallpaper) at the top, and paste the address.</span></li>
      <li><span>Click the new painting in the list to set it as your wallpaper.</span></li>`,
      'zh-Hans': `<li><span>安装 <b>Lively Wallpaper</b>。<a href="https://apps.microsoft.com/detail/9ntm2qc6qws7" target="_blank" rel="noopener">在 Microsoft Store 中打开 ↗</a></span></li>
      <li><span>复制这幅画的网址。${COPY}</span></li>
      <li><span>打开 Lively，点上方的 <b>+</b>（添加壁纸），把网址粘贴进去。</span></li>
      <li><span>点列表里新出现的画，设为桌面壁纸。</span></li>`,
      'zh-Hant': `<li><span>安裝 <b>Lively Wallpaper</b>。<a href="https://apps.microsoft.com/detail/9ntm2qc6qws7" target="_blank" rel="noopener">在 Microsoft Store 中開啟 ↗</a></span></li>
      <li><span>複製這幅畫的網址。${COPY}</span></li>
      <li><span>開啟 Lively，點上方的 <b>+</b>（新增桌布），把網址貼進去。</span></li>
      <li><span>點清單裡新出現的畫，設為桌面桌布。</span></li>`,
    },
    moreMac: {
      en: 'Wallpaper apps do not show the control bar. Settings such as changes and wind are stored in the address. Calligraphy strokes are loaded from the internet, so stay connected.',
      'zh-Hans': '壁纸应用里不会出现控制栏，更换、风等设置都存在网址里。题字的笔画要从网上加载，请保持联网。',
      'zh-Hant': '桌布應用程式裡不會出現控制列，更換、風等設定都存在網址裡。題字的筆畫要從網路載入，請保持連線。',
    },
    moreWin: {
      en: 'Using Wallpaper Engine (Steam, paid)? Put the same address into <b>Open Wallpaper → Open from URL</b> at the bottom.<br>Wallpaper apps do not show the control bar. Settings such as changes and wind are stored in the address. Calligraphy strokes are loaded from the internet, so stay connected.',
      'zh-Hans': '如果你在用 Wallpaper Engine（Steam，付费），在下方 <b>打开壁纸 → 从 URL 打开</b> 里填同一个网址即可。<br>壁纸应用里不会出现控制栏，更换、风等设置都存在网址里。题字的笔画要从网上加载，请保持联网。',
      'zh-Hant': '如果你在用 Wallpaper Engine（Steam，付費），在下方 <b>開啟桌布 → 從 URL 開啟</b> 裡填同一個網址即可。<br>桌布應用程式裡不會出現控制列，更換、風等設定都存在網址裡。題字的筆畫要從網路載入，請保持連線。',
    },
  };
  const COPY_T = { en: 'Copy address', 'zh-Hans': '复制网址', 'zh-Hant': '複製網址' };
  // 바탕화면 앱 안내: 지금 언어가 ko 면 null (hang.js 의 한국어를 그대로 씀)
  function html(k) { const l = lang(), v = HTML[k] && HTML[k][l]; return v ? v.split('{copy}').join(COPY_T[l]) : null; }

  window.HangI18N = { t, walk, watch, html, lang };
})();
