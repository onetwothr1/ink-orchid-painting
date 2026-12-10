# 墨兰生成器

[English](README.md) · [한국어](README.ko.md) · 简体中文 · [繁體中文](README.zh-Hant.md)

![横披上随风摇曳的墨兰](assets/readme/wind.webp)

画墨兰的生成器。先随机定下画面布局与石、兰的组合，不用任何现成的图片素材，全凭模拟的笔墨一笔笔画成；再选一首与画意相合的古诗题在画上，落款钤印。

**[▶ 试用](https://onetwothr1.github.io/ink-orchid-painting/) · [✦ 制作过程（英文）](https://onetwothr1.github.io/ink-orchid-painting/making-of/)**

## 示例

![三幅立轴](assets/readme/vertical.webp)

![五开册页](assets/readme/albums.webp)

## 工作方式

[![一幅画的绘制过程：构图、山石，再一笔一笔画出兰叶](assets/readme/making-of.webp)](https://onetwothr1.github.io/ink-orchid-painting/making-of/)

**[想知道更多？进来看看（英文）](https://onetwothr1.github.io/ink-orchid-painting/making-of/)**

- 墨：模拟墨的洇开、变淡与枯干，宣纸与绢本分别建模。笔：模拟笔的按、转、提。
- 构图：先定下重心落在何处、留白在何处。
- 风格：按所选风格画石与兰。
- 选诗：选与画面相合的诗。例如有石的画，多选咏石（石、巖等）之作；花多的画，多选咏香（香等）之作。这只是其中两例，并非全部，选诗时会综合考虑画面的多个方面。
- 书体：以与画面相称的书体题写，如毛笔书写一般。字的大小、间距、墨色浓淡各有变化，部分笔画之间还连着行笔时的游丝。各书体的连笔程度与用墨多少也各不相同。
- 落款：诗、落款与印章，安放在合适的空白处。印章也会随机模拟石面残破与印泥的着色。

## 使用方法

- 点“换一幅”，再画一幅。每幅画都有种子，可以回到喜欢的那一幅。
- 风格、石的布局、兰的构图、画幅，可以自己选，也可以都交给自动。
- 点画面上的兰、石、题字或印章，可移动、缩放、翻转或删除。文字也可以直接修改。
- 可保存为 PNG（最大 4200 px）、视频（WebM），也可保存为 HTML，日后重新打开继续修改。

### 用作桌面壁纸

在网址后加上 `?wallpaper`，便只显示装裱好的画挂在暗色墙上：兰叶随风摇曳，每隔几分钟缓缓换成一幅新画，画面上的编辑功能关闭。可在 [Lively Wallpaper](https://www.rocksdanister.com/lively/)（Windows）等软件中设为网页壁纸，或在浏览器中全屏显示。

`https://onetwothr1.github.io/ink-orchid-painting/?wallpaper`

选项（如 `?wallpaper&interval=5&format=tall`）：`interval` 换画间隔（分钟，默认 10，0 为不换），`wind` 风力（默认 0.45，0 为静止），`fps` 风动画帧率上限（默认 30），`format` 画幅 `auto` · `tall` · `album` · `wide`，`ins` 题字 `auto` · `always` · `kuan`（仅款识与印章）· `none`。

## 许可

- 源代码：[PolyForm Noncommercial 1.0.0](LICENSE)。
- 用本程序生成的图像：[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。署名后可免费用于非商业用途。如需商业使用，请与我联系。

第三方材料：
- 汉字笔画数据来自 [Make Me a Hanzi](https://github.com/skishore/makemeahanzi)，经由 [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) 提供（Arphic Public License），运行时从 jsDelivr 加载。
- 印章字体「崇羲篆體」由中央研究院“小學堂”提供（CC BY-ND 3.0 TW），原字体文件原样收录；为加快加载，另附仅含本程序所用字符的子集。
- 诗均为古典文献；来源包括维基文库（Wikisource）和韩国古典综合数据库（ITKC）。每首诗的出处都会显示在应用中。

## 附言

我喜欢古代水墨画，但并非行家，难免有谬误之处。另外，我不认为 AI 能取代艺术。
