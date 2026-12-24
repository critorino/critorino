# The fonts

| Font | Used for | Files |
| --- | --- | --- |
| [Gabarito](https://github.com/naipefoundry/gabarito) | Headings and large amounts | `gabarito.woff2`, weight 600 |
| [Figtree](https://github.com/erikdkennedy/figtree) | All other text | `figtree.woff2`, weights 400 to 700 |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | Addresses, order numbers, figures in tables, code | `jetbrains-mono.woff2`, weights 400 to 700 |

All three use the SIL Open Font License; the texts are next to the files. They come from the same site as the page, so no
other company learns who visits it. Together they weigh 43 KB and are downloaded once. The `-ext` files hold the letters
of Polish, Czech, Turkish and other languages, and a browser asks for them only when a page has such a letter.

`apps/android/fonts/` has the same three as TTF, for the app's own screens.

## Changing or adding letters

The files are cut from the variable fonts in [google/fonts](https://github.com/google/fonts/tree/main/ofl) with
[fontTools](https://github.com/fonttools/fonttools) 4.63:

```bash
pip install fonttools brotli
LATIN="U+0020-007E,U+00A0-00FF,U+0131,U+0152,U+0153,U+2013,U+2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+20AC,U+2212,U+2248"
fonttools varLib.instancer "Gabarito[wght].ttf" wght=600 -o cut.ttf
fonttools subset cut.ttf --unicodes="$LATIN" --layout-features=kern,ccmp,locl,mark,tnum --no-hinting --name-IDs=0,1,2,3,4,5,6,13,14 --flavor=woff2 --output-file=gabarito.woff2
fonttools varLib.instancer "Figtree[wght].ttf" wght=400:700 -o cut.ttf
fonttools subset cut.ttf --unicodes="$LATIN" --layout-features=kern,ccmp,locl,mark,tnum --no-hinting --name-IDs=0,1,2,3,4,5,6,13,14 --flavor=woff2 --output-file=figtree.woff2
```

- The `-ext` files use `U+0100-0130,U+0132-0151,U+0154-017F,U+0218-021B,U+1E9E`.
- JetBrains Mono keeps only `ccmp,locl,mark`. Its joined symbols are left out on purpose: they would draw `->` or `==` in a
  link or an address as a different sign.
- After changing the letters, change `unicode-range` in `../styles/fonts.css` too.
