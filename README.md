# Ink Orchid Painting Generator

English · [한국어](README.ko.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md)

![An ink orchid on a horizontal scroll, swaying in the wind](assets/readme/wind.webp)

A generator that paints ink orchids (墨蘭) in the East Asian literati tradition. Each painting starts from a random layout of rocks and orchids, and is drawn with simulated brush and ink, with no pre-made assets. It then picks a classical poem that suits the painting and writes it in as an inscription, with a signature and a seal.

**[▶ Try it](https://onetwothr1.github.io/ink-orchid-painting/) · [✦ How it's made](https://onetwothr1.github.io/ink-orchid-painting/making-of/)**

## Examples

![Three hanging scrolls](assets/readme/vertical.webp)

![Five album leaves](assets/readme/albums.webp)

## How it works

[![A painting being made: composition, rock, then orchid leaves stroke by stroke](assets/readme/making-of.webp)](https://onetwothr1.github.io/ink-orchid-painting/making-of/)

**[Curious how it works? Come see how it's made](https://onetwothr1.github.io/ink-orchid-painting/making-of/)**

- Imitates how ink spreads, fades and runs dry, modeled differently on xuan paper and on silk, and how a brush presses, turns and lifts.
- Plans the composition first: where the weight sits and where the empty space stays.
- Draws rocks and orchids according to a chosen style.
- Chooses a poem that fits the painting (e.g. a painting with rocks leans toward poems about stone, one full of flowers toward poems about fragrance).
- Writes it in with a brush, in a calligraphy style matched to the painting: every character's size, spacing, and ink load vary as a hand would, and some strokes are joined by the faint threads of a moving brush. Each calligraphy style differs in how much it flows and how much ink it carries.
- Places the poem, a signature and a carved seal into a suitable empty area. The seal impression varies too, with chipped stone edges and uneven seal paste.

## Using it

- `New painting` draws another one. Every painting has a seed, so you can return to one you liked.
- Pick a style, rock layout, orchid layout or format, or leave them on auto.
- Click any orchid, rock, inscription or seal on the canvas to move, resize, flip or delete it. The text can be edited directly too.
- Save as PNG (up to 4200 px), as a WebM video, or as HTML to reopen and keep editing later.

### As a desktop wallpaper

Add `?wallpaper` to the address to show just the mounted painting on a dark wall, swaying in the wind and slowly fading into a new painting every few minutes. Editing on the canvas is turned off. Use it as a web wallpaper in an app such as [Lively Wallpaper](https://www.rocksdanister.com/lively/) (Windows), or full screen in a browser.

`https://onetwothr1.github.io/ink-orchid-painting/?wallpaper`

Options (e.g. `?wallpaper&interval=5&format=tall`): `interval` minutes between paintings (default 10, 0 keeps one), `wind` strength (default 0.45, 0 is still), `fps` cap for the wind animation (default 30), `format` `auto` · `tall` · `album` · `wide`, `ins` inscription `auto` · `always` · `kuan` (signature and seal only) · `none`.

## License

- Source code: [PolyForm Noncommercial 1.0.0](LICENSE).
- Images made with this program: [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Free for non-commercial use with credit. For commercial use, please get in touch.

Third-party material:
- Character stroke data from [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) via [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) (Arphic Public License), loaded from jsDelivr at runtime.
- Seal font 「崇羲篆體」 by Academia Sinica 小學堂 (CC BY-ND 3.0 TW), original file included; a smaller subset of the characters used is also included for faster loading.
- Poems are classical texts; sources include Wikisource and the Korean Classics Database (ITKC). Each poem's source is shown in the app.

## A note

I love old ink painting, but I am not an expert, so there will be things it gets wrong. In addition, I don't believe AI can replace art.
