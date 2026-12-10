# 墨蘭生成器

[English](README.md) · [한국어](README.ko.md) · [简体中文](README.zh-Hans.md) · 繁體中文

![橫披上隨風搖曳的墨蘭](assets/readme/wind.webp)

畫墨蘭的生成器。先隨機定下畫面布局與石、蘭的組合，不用任何現成的圖片素材，全憑模擬的筆墨一筆筆畫成；再選一首與畫意相合的古詩題在畫上，落款鈐印。

**[▶ 試用](https://onetwothr1.github.io/ink-orchid-painting/) · [✦ 製作過程（英文）](https://onetwothr1.github.io/ink-orchid-painting/making-of/)**

## 範例

![三幅立軸](assets/readme/vertical.webp)

![五開冊頁](assets/readme/albums.webp)

## 運作方式

[![一幅畫的繪製過程：構圖、山石，再一筆一筆畫出蘭葉](assets/readme/making-of.webp)](https://onetwothr1.github.io/ink-orchid-painting/making-of/)

**[想知道更多？進來看看（英文）](https://onetwothr1.github.io/ink-orchid-painting/making-of/)**

- 墨：模擬墨的洇開、變淡與枯乾，宣紙與絹本分別建模。筆：模擬筆的按、轉、提。
- 構圖：先定下重心落在何處、留白在何處。
- 風格：依所選風格畫石與蘭。
- 選詩：選與畫面相合的詩。例如有石的畫，多選詠石（石、巖等）之作；花多的畫，多選詠香（香等）之作。這只是其中兩例，並非全部，選詩時會綜合考量畫面的多個面向。
- 書體：以與畫面相稱的書體題寫，如毛筆書寫一般。字的大小、間距、墨色濃淡各有變化，部分筆畫之間還連著行筆時的遊絲。各書體的連筆程度與用墨多寡也各不相同。
- 落款：詩、落款與印章，安放在合適的空白處。印章也會隨機模擬石面殘破與印泥的著色。

## 使用方式

- 按「換一幅」，再畫一幅。每幅畫都有種子碼，可以回到喜歡的那一幅。
- 風格、石的布局、蘭的構圖、畫幅，可以自己選，也可以都交給自動。
- 點選畫面上的蘭、石、題字或印章，可移動、縮放、翻轉或刪除。文字也可以直接修改。
- 可儲存為 PNG（最大 4200 px）、影片（WebM），也可儲存為 HTML，日後重新開啟繼續修改。

### 當作桌面桌布

在網址後加上 `?wallpaper`，便只顯示裝裱好的畫掛在暗色牆上：蘭葉隨風搖曳，每隔幾分鐘緩緩換成一幅新畫，畫面上的編輯功能關閉。可在 [Lively Wallpaper](https://www.rocksdanister.com/lively/)（Windows）等軟體中設為網頁桌布，或在瀏覽器中全螢幕顯示。

`https://onetwothr1.github.io/ink-orchid-painting/?wallpaper`

選項（如 `?wallpaper&interval=5&format=tall`）：`interval` 換畫間隔（分鐘，預設 10，0 為不換），`wind` 風力（預設 0.45，0 為靜止），`fps` 風動畫影格率上限（預設 30），`format` 畫幅 `auto` · `tall` · `album` · `wide`，`ins` 題字 `auto` · `always` · `kuan`（僅款識與印章）· `none`。

## 授權

- 原始碼：[PolyForm Noncommercial 1.0.0](LICENSE)。
- 以本程式產生的圖像：[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。標示出處後，可免費用於非商業用途。如需商業使用，請與我聯繫。

第三方資料：
- 漢字筆畫資料來自 [Make Me a Hanzi](https://github.com/skishore/makemeahanzi)，經由 [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) 提供（Arphic Public License），執行時從 jsDelivr 載入。
- 印章字型「崇羲篆體」由中央研究院「小學堂」提供（CC BY-ND 3.0 TW），原字型檔原樣收錄；為加快載入，另附僅含本程式所用字元的子集。
- 詩均為古典文獻；來源包括維基文庫（Wikisource）與韓國古典綜合資料庫（ITKC）。每首詩的出處都會顯示在應用程式中。

## 後記

我喜歡古代水墨畫，但並非行家，難免有謬誤之處。另外，我不認為 AI 能取代藝術。
