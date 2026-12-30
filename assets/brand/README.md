# The Critorino logo

Two rings linked to each other, open to each other, with nothing in between: the customer and the seller. The two
rings are also the two letters "o" in the name.

| File | Use it for |
| --- | --- |
| [logo.svg](./logo.svg) | The logo on a light background |
| [logo-on-dark.svg](./logo-on-dark.svg) | The logo on a dark background |
| [logo-black.svg](./logo-black.svg), [logo-white.svg](./logo-white.svg) | One colour: stamps, engraving, a partner's page |
| [icon.svg](./icon.svg), [icon-1024.png](./icon-1024.png) | The icon alone, where the name is already nearby |
| [avatar-1024.png](./avatar-1024.png) | Profile pictures. The site or app cuts its own shape |
| [banner.svg](./banner.svg) | A wide header |

The picture shown when a page is shared is [`share.png`](../../apps/web/public/icons/share.png), 1200 by 630. Emails use
[`logo-email.png`](../../apps/web/public/icons/logo-email.png), the logo on ink at twice its size, because mail programs do not draw SVG.

## Rules

- **Name:** "Critorino" in text, with a capital. The logo is the only place it is written small.
- **Colours:** lime `#cbfa47`, ink `#111510`, paper `#f5f5ef`. The rings are ink on lime. In the word, the two dots
  are lime on a dark background and ink on a light one, because lime on white is hard to see.
- **Space:** keep a quarter of the icon's height free on every side.
- **Smallest size:** 20 pixels high for the logo, 16 for the icon.
- **Do not** tilt it, stretch it, add a shadow, change the colours or type the name in another font beside the icon.

## The drawing

[`scripts/brand.ts`](../../scripts/brand.ts) draws every file from one set of measurements, including the icons of
the site, the Windows program and the Android app. Change a measurement, then run:

```bash
node scripts/brand.ts
```

What holds the family together:

- Strokes are 26% of a ring's width, in the icon and in every letter.
- Corners are round except the bottom left one, on the icon, on the feet of the letters, on the dots and on the
  cards of the interface.
- Below 24 pixels the rings are drawn larger and further apart, so that the gaps stay open.
