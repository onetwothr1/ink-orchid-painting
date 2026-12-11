# Ink Orchid Painting Generator

English · [한국어](README.ko.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md)

![An ink orchid on a horizontal scroll, swaying in the wind](assets/readme/wind.webp)

A generator that paints ink orchids (墨蘭) in the East Asian literati tradition. Each painting starts from a random layout of rocks and orchids, and is drawn with simulated brush and ink, with no pre-made assets. It then picks a classical poem that suits the painting and writes it in as an inscription, with a signature and a seal. Paint an orchid you like, then save it or keep it on your desktop.

**[▶ Start painting](https://onetwothr1.github.io/ink-orchid-painting/) · [✦ How it works & how it's made](https://onetwothr1.github.io/ink-orchid-painting/making-of/)**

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
- Composes the signature line from the date it was painted, combining the year's name in the sixty-year cycle, the month, a nearby solar term, and a time and place such as under the lamp or by a rainy window (e.g. "Painted under the lamp in early winter").
- Writes it in with a brush, in a calligraphy style matched to the painting: every character's size, spacing, and ink load vary as a hand would, and some strokes are joined by the faint threads of a moving brush. Each calligraphy style differs in how much it flows and how much ink it carries.
- Places the poem, a signature and a carved seal into a suitable empty area. The seal impression varies too, with chipped stone edges and uneven seal paste.

## How to enjoy it

![The painting as a live desktop wallpaper, swaying in the wind; then a folding screen; then a new painting drawn on blank paper](assets/readme/desktop.webp)

- **Wallpaper mode**: click `Wallpaper mode` to hang the painting full screen, swaying in the wind, and let it change to a new one every few minutes or to "Today's orchid" each day. Paste its URL into Lively Wallpaper, Wallpaper Engine or Plash to use it as a live wallpaper, or save a PNG sized to your screen.
- **Folding screen (beta)**: line up four or more hanging scrolls side by side, painted in the same hand.
- **Watch it paint**: see rocks, leaves, flowers and the poem appear on blank paper, one stroke at a time.
- `New painting` draws another one at random. Every painting has a seed, so you can return to one you liked.
- Pick a style, rock layout, orchid layout or format, or leave them on auto.
- Click any orchid, rock, inscription or seal on the canvas to move, resize, flip or delete it. The text can be edited directly too.
- Save as PNG (up to 4200 px, or twice your screen resolution), as a WebM video, or as HTML to reopen and keep editing later.

## License

### Source code

[PolyForm Noncommercial 1.0.0](LICENSE)  
You may use, modify, and distribute it freely for noncommercial purposes.

### Generated images

[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)  
You may use them freely for noncommercial purposes with attribution. Please credit as follows:

> Ink Orchid Painting © onetwothr1 · CC BY-NC 4.0 · github.com/onetwothr1/ink-orchid-painting

When sharing online, please include a [link to this repository](https://github.com/onetwothr1/ink-orchid-painting).

For commercial use, please contact kimdenya1@gmail.com.

### Public projects

If you use this in an exhibition, performance, publication, media art project, or similar, I'd appreciate hearing about it, whether or not it's commercial. I'm happy to help where I can.

### Versions

Each version of the program, and the images generated with it, are covered by the license included in that version. Licenses for future versions may change.

### Third-party materials

The following materials are under their own licenses. See [THIRD_PARTY.md](THIRD_PARTY.md) for details.

- **Character stroke data:** [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) (Arphic Public License), loaded at runtime from jsDelivr via [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data).
- **Seal font 「崇羲篆體」:** Academia Sinica 小學堂 (CC BY-ND 3.0 TW). The original file is included unmodified, along with a subset containing only the characters the app uses, for faster loading.
- **Poems:** Classical texts, sourced from Wikisource, the Korean Classics Database (ITKC), and others. Each poem's source is shown in the app.

## Note

I love old ink painting, but I'm not an expert in it. And I don't believe AI can replace art. If anything in the paintings looks off, please let me know by opening an [issue](https://github.com/onetwothr1/ink-orchid-painting/issues). Thank you.
