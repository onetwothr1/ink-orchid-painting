# 묵란 생성기

[English](README.md) · 한국어 · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md)

![가로 족자 위에서 바람에 흔들리는 묵란](assets/readme/wind.webp)

묵란도(墨蘭圖) 생성기입니다. 랜덤하게 화면의 배치, 바위와 난의 구성을 정한 뒤 붓과 먹을 흉내 내어 그리고, 그림에 어울리는 한시를 화제로 써 낙관을 찍습니다.

**[▶ 해 보기](https://onetwothr1.github.io/ink-orchid-painting/) · [✦ 제작기](https://onetwothr1.github.io/ink-orchid-painting/making-of/index.ko.html)**

## 예시

![세 폭의 세로 족자](assets/readme/vertical.webp)

![다섯 면의 화첩](assets/readme/albums.webp)

## 작동 방식

[![그림이 그려지는 과정: 구도, 바위, 그리고 한 획씩 그어지는 난 잎](assets/readme/making-of.webp)](https://onetwothr1.github.io/ink-orchid-painting/making-of/index.ko.html)

**[더 자세한 작동 방식 및 제작기 보러 가기](https://onetwothr1.github.io/ink-orchid-painting/making-of/index.ko.html)**

- 번지고 옅어지고 마르는 먹의 성질을 흉내냈으며 화선지와 비단에서 서로 다르게 모델링되었습니다.
- 붓의 눌리고 꺾이고 떠오르는 움직임을 따릅니다. 
- 먼저 화면의 배치를 구성하고 양식에 따라 바위와 난을 칩니다.
- 그림에 맞는 화제를 고릅니다. 예를 들어 바위가 있는 그림에는 돌(石, 巖 등)을 읊은 시가, 꽃이 많은 그림에는 향기(香 등)를 읊은 시가 자주 선택됩니다.
- 화풍에 맞는 서체로 붓글씨를 씁니다. 서체마다 흘림의 정도, 먹의 양 등이 달라집니다.
- 시와 관지, 인장을 알맞은 빈자리에 놓습니다. 인장도 돌의 깨짐, 잉크의 찍힘 등을 랜덤하게 흉내냅니다.

## 사용법

- `새 그림`을 누르면 다른 그림을 그립니다. 그림마다 시드가 있어서 마음에 든 그림으로 다시 돌아갈 수 있습니다.
- 양식, 바위 배치, 난 구도, 화폭은 직접 고르거나 자동으로 둘 수 있습니다.
- 화면의 난, 바위, 화제, 인장을 눌러 옮기거나 크기를 바꾸거나 뒤집거나 지울 수 있습니다. 텍스트도 직접 수정할 수 있습니다.
- PNG(최대 4200 px), 동영상(Webm)로 저장하거나, 나중에 다시 열 수 있게 HTML로 저장합니다.

### 배경화면으로 쓰기

주소 뒤에 `?wallpaper`를 붙이면 표구한 그림만 어두운 벽에 걸어 보여 줍니다. 난이 바람에 흔들리고, 몇 분마다 새 그림으로 천천히 바뀌며, 그림 위의 편집은 꺼집니다. [Lively Wallpaper](https://www.rocksdanister.com/lively/)(Windows) 같은 앱에 웹 배경화면으로 넣거나 브라우저 전체 화면으로 띄우면 됩니다.

`https://onetwothr1.github.io/ink-orchid-painting/?wallpaper`

옵션(예: `?wallpaper&interval=5&format=tall`): `interval` 새 그림 간격(분, 기본 10, 0이면 바꾸지 않음), `wind` 바람 세기(기본 0.45, 0이면 멈춤), `fps` 바람 애니메이션 프레임 상한(기본 30), `format` 화폭 `auto` · `tall` · `album` · `wide`, `ins` 화제 `auto` · `always` · `kuan`(관지·인장만) · `none`.

## 라이선스

- 소스 코드: [PolyForm Noncommercial 1.0.0](LICENSE).
- 이 프로그램으로 만든 이미지: [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). 출처를 밝히면 비영리 목적으로 자유롭게 쓸 수 있습니다. 영리 목적으로 쓰시려면 연락해 주세요.

외부 자료:
- 글자 획 데이터는 [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data)를 거쳐 [Make Me a Hanzi](https://github.com/skishore/makemeahanzi)의 것을 쓰며(Arphic Public License), 실행할 때 jsDelivr에서 불러옵니다.
- 인장 글꼴 「崇羲篆體」는 Academia Sinica 小學堂(CC BY-ND 3.0 TW)의 것으로, 원본 파일을 그대로 넣었고, 빨리 불러오도록 이 앱이 쓰는 글자만 추린 부분 글꼴도 함께 넣었습니다.
- 시는 고전 텍스트이며, 출처에는 Wikisource와 한국고전종합DB(ITKC) 등이 있습니다. 각 시의 출처는 앱에 표시됩니다.

## 알림

저는 동양화 전문가가 아니며 AI가 예술을 대신할 수 있다고 생각하지 않습니다.
