// Draws the logo and writes every file that carries it. Run it after changing a measurement below:
//
//   node scripts/brand.ts            writes the files
//   node scripts/brand.ts --check    fails if a file differs from what this script draws
//
// How to use the files, and the rules behind the drawing, are in assets/brand/README.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const ROOT = resolve(import.meta.dirname, "..");
const INK = "#111510";
const PAPER = "#f5f5ef";
const LIME = "#cbfa47";

type Point = readonly [number, number];
type Command = readonly ["M", number, number] | readonly ["L", number, number] | readonly ["A", number, number, 0 | 1, 0 | 1, number, number] | readonly ["Z"];

const short = (value: number): string => String(Math.round(value * 1000) / 1000);

/** A shape made of straight lines and quarter turns, which SVG, Android and the rasteriser below all read. */
class Shape {
  readonly commands: Command[] = [];
  move(x: number, y: number): this {
    this.commands.push(["M", x, y]);
    return this;
  }
  line(x: number, y: number): this {
    this.commands.push(["L", x, y]);
    return this;
  }
  arc(rx: number, ry: number, large: 0 | 1, clockwise: 0 | 1, x: number, y: number): this {
    this.commands.push(["A", rx, ry, large, clockwise, x, y]);
    return this;
  }
  close(): this {
    this.commands.push(["Z"]);
    return this;
  }
  add(...others: Shape[]): this {
    for (const other of others) this.commands.push(...other.commands);
    return this;
  }
  place(scale: number, dx: number, dy: number): Shape {
    const moved = new Shape();
    for (const command of this.commands) {
      if (command[0] === "Z") moved.close();
      else if (command[0] === "A") moved.arc(command[1] * scale, command[2] * scale, command[3], command[4], command[5] * scale + dx, command[6] * scale + dy);
      else if (command[0] === "M") moved.move(command[1] * scale + dx, command[2] * scale + dy);
      else moved.line(command[1] * scale + dx, command[2] * scale + dy);
    }
    return moved;
  }
  get path(): string {
    return this.commands.map((command) => (command[0] === "Z" ? "Z" : command[0] === "A"
      ? `A${short(command[1])} ${short(command[2])} 0 ${command[3]} ${command[4]} ${short(command[5])} ${short(command[6])}`
      : `${command[0]}${short(command[1])} ${short(command[2])}`)).join("");
  }
  /** The outline as straight segments, short enough not to show at this size. */
  segments(): [Point, Point][] {
    const list: [Point, Point][] = [];
    let start: Point = [0, 0];
    let here: Point = [0, 0];
    const to = (next: Point): void => {
      list.push([here, next]);
      here = next;
    };
    for (const command of this.commands) {
      if (command[0] === "M") start = here = [command[1], command[2]];
      else if (command[0] === "L") to([command[1], command[2]]);
      else if (command[0] === "Z") to(start);
      else for (const point of alongArc(here, command)) to(point);
    }
    return list;
  }
}

function alongArc([x0, y0]: Point, [, rx, ry, large, clockwise, x1, y1]: Extract<Command, { readonly 0: "A" }>): Point[] {
  const squash = rx / ry;
  const [ax, ay, bx, by] = [x0, y0 * squash, x1, y1 * squash];
  const half = Math.hypot(bx - ax, by - ay) / 2;
  const radius = Math.max(rx, half);
  const side = (large === clockwise ? -1 : 1) * Math.sqrt(Math.max(0, radius ** 2 - half ** 2)) / (half * 2);
  const [cx, cy] = [(ax + bx) / 2 - side * (by - ay), (ay + by) / 2 + side * (bx - ax)];
  const from = Math.atan2(ay - cy, ax - cx);
  let sweep = Math.atan2(by - cy, bx - cx) - from;
  if (clockwise && sweep < 0) sweep += 2 * Math.PI;
  if (!clockwise && sweep > 0) sweep -= 2 * Math.PI;
  const steps = Math.max(4, Math.ceil(Math.abs(sweep) * 40));
  return Array.from({ length: steps }, (_, index): Point => {
    if (index === steps - 1) return [x1, y1];
    const angle = from + (sweep * (index + 1)) / steps;
    return [cx + radius * Math.cos(angle), (cy + radius * Math.sin(angle)) / squash];
  });
}

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const degrees = (value: number): number => (value * 180) / Math.PI;
const polar = (cx: number, cy: number, radius: number, angle: number): Point => [cx + radius * Math.cos(radians(angle)), cy + radius * Math.sin(radians(angle))];

/** Rounded corners in the order top left, top right, bottom right, bottom left. */
function block(x: number, y: number, width: number, height: number, [tl, tr, br, bl]: readonly [number, number, number, number]): Shape {
  return new Shape().move(x + tl, y).line(x + width - tr, y).arc(tr, tr, 0, 1, x + width, y + tr).line(x + width, y + height - br).arc(br, br, 0, 1, x + width - br, y + height)
    .line(x + bl, y + height).arc(bl, bl, 0, 1, x, y + height - bl).line(x, y + tl).arc(tl, tl, 0, 1, x + tl, y).close();
}

// ---------------------------------------------------------------- the icon, 32 units wide

const TILE = block(0, 0, 32, 32, [9.6, 9.6, 9.6, 1.6]);

interface Link {
  outer: number;
  stroke: number;
  apart: number;
  gap: number;
  channel: number;
  tilt: number;
}

const LINK: Link = { outer: 8, stroke: 4.16, apart: 4, gap: 1.1, channel: 3.1, tilt: -38 };
/** Below 24 pixels the gaps would blur, so the rings are drawn larger and further apart. */
const LINK_SMALL: Link = { outer: 8.7, stroke: 4.6, apart: 4.35, gap: 1.35, channel: 3.7, tilt: -40 };

/** One ring of the pair: closed except where it opens towards the other. The second is this one turned half way round. */
function halfLink({ outer, stroke, apart, gap, channel, tilt }: Link, turned: boolean): Shape {
  const inner = outer - stroke;
  const [ax, ay, bx, by] = [16 + apart, 16 - apart, 16 - apart, 16 + apart];
  const distance = Math.hypot(bx - ax, by - ay);
  const along: Point = [(bx - ax) / distance, (by - ay) / distance];
  const across: Point = [along[1], -along[0]];
  const nextToOther = (radius: number): Point => {
    const reach = (radius ** 2 - (outer + gap) ** 2 + distance ** 2) / (2 * distance);
    const rise = Math.sqrt(radius ** 2 - reach ** 2);
    return [ax + reach * along[0] + rise * across[0], ay + reach * along[1] + rise * across[1]];
  };
  const direction = polar(0, 0, 1, tilt);
  const edge: Point = [16 + (direction[1] * channel) / 2, 16 - (direction[0] * channel) / 2];
  const onChannel = (radius: number): Point => {
    const from: Point = [edge[0] - ax, edge[1] - ay];
    const middle = from[0] * direction[0] + from[1] * direction[1];
    const step = -middle - Math.sqrt(middle ** 2 - (from[0] ** 2 + from[1] ** 2 - radius ** 2));
    return [edge[0] + step * direction[0], edge[1] + step * direction[1]];
  };
  const put = ([x, y]: Point): Point => (turned ? [32 - x, 32 - y] : [x, y]);
  const start = put(nextToOther(outer));
  return new Shape().move(...start).arc(outer, outer, 1, 0, ...put(onChannel(outer))).line(...put(onChannel(inner)))
    .arc(inner, inner, 1, 1, ...put(nextToOther(inner))).arc(outer + gap, outer + gap, 0, 1, ...start).close();
}

const rings = (link: Link): Shape => new Shape().add(halfLink(link, false), halfLink(link, true));

// ---------------------------------------------------------------- the word: 0 is the top of a small letter, 100 its foot

const RING = 50;
const STROKE = 26;
const HOLE = RING - STROKE;
const TOP = 1.5;
const FOOT = 100 - TOP;
const SOFT = 11;
const HEEL = 1.6;
const END = 6.5;
const DOT = 31;
const DOT_LIFT = 14;
const RISE = 33;
const ARCH = RING + 6;
const SPACE = { cr: 15, ri: 12, it: 12, to: 6, or: 14, in: 20, no: 13 } as const;

const OUTER_TURN = degrees(Math.asin(END / (RING - END)));
const INNER_TURN = degrees(Math.asin(END / (HOLE + END)));
const OUTER_REACH = (RING - END) * Math.cos(radians(OUTER_TURN));
const INNER_REACH = (HOLE + END) * Math.cos(radians(INNER_TURN));

function letterC(x: number): Shape {
  const [cx, open] = [x + RING, 41];
  const spot = (radius: number, angle: number): Point => polar(cx, 50, radius, angle);
  return new Shape().move(...spot(OUTER_REACH, 360 - open)).arc(END, END, 0, 0, ...spot(RING, 360 - open - OUTER_TURN)).arc(RING, RING, 1, 0, ...spot(RING, open + OUTER_TURN))
    .arc(END, END, 0, 0, ...spot(OUTER_REACH, open)).line(...spot(INNER_REACH, open)).arc(END, END, 0, 0, ...spot(HOLE, open + INNER_TURN))
    .arc(HOLE, HOLE, 1, 1, ...spot(HOLE, 360 - open - INNER_TURN)).arc(END, END, 0, 0, ...spot(INNER_REACH, 360 - open)).close();
}

const letterO = (x: number): Shape => new Shape().move(x + 100, 50).arc(RING, RING, 1, 1, x, 50).arc(RING, RING, 1, 1, x + 100, 50).close()
  .move(x + RING + HOLE, 50).arc(HOLE, HOLE, 1, 0, x + STROKE, 50).arc(HOLE, HOLE, 1, 0, x + RING + HOLE, 50).close();

const NOTCH = 50 - Math.sqrt(RING ** 2 - (ARCH - STROKE) ** 2);
const stemTop = (x: number): Shape => new Shape().move(x + SOFT, TOP).line(x + STROKE - 3, TOP).arc(3, 3, 0, 1, x + STROKE, TOP + 3).line(x + STROKE, NOTCH);
const stemFoot = (shape: Shape, x: number): Shape => shape.arc(ARCH - STROKE, HOLE, 0, 0, x + STROKE, 50).line(x + STROKE, FOOT - SOFT).arc(SOFT, SOFT, 0, 1, x + STROKE - SOFT, FOOT)
  .line(x + HEEL, FOOT).arc(HEEL, HEEL, 0, 1, x, FOOT - HEEL).line(x, TOP + SOFT).arc(SOFT, SOFT, 0, 1, x + SOFT, TOP).close();

const ARM = 304;
function letterR(x: number): Shape {
  const spot = (radius: number, angle: number): Point => polar(x + ARCH, 50, radius, angle);
  return stemFoot(stemTop(x).arc(RING, RING, 0, 1, ...spot(RING, ARM - OUTER_TURN)).arc(END, END, 0, 1, ...spot(OUTER_REACH, ARM)).line(...spot(INNER_REACH, ARM))
    .arc(END, END, 0, 1, ...spot(HOLE, ARM - INNER_TURN)).arc(HOLE, HOLE, 0, 0, x + ARCH, 50 - HOLE), x);
}

function letterN(x: number): Shape {
  const [left, right] = [x + ARCH + HOLE, x + ARCH + RING];
  return stemFoot(stemTop(x).arc(RING, RING, 0, 1, right, 50).line(right, FOOT - SOFT).arc(SOFT, SOFT, 0, 1, right - SOFT, FOOT).line(left + HEEL, FOOT).arc(HEEL, HEEL, 0, 1, left, FOOT - HEEL)
    .line(left, 50).arc(HOLE, HOLE, 0, 0, x + ARCH, 50 - HOLE), x);
}

const letterI = (x: number): Shape => block(x, TOP, STROKE, FOOT - TOP, [SOFT, SOFT, SOFT, HEEL]);
const dotOver = (x: number): Shape => block(x + (STROKE - DOT) / 2, -DOT_LIFT - DOT, DOT, DOT, [10, 10, 10, HEEL]);

const BAR = { left: 16, right: 24, height: STROKE * 0.92, bend: 21, tail: 11 } as const;
function letterT(x: number): Shape {
  const [stem, side, turn] = [x + BAR.left, x + BAR.left + STROKE, x + BAR.left + STROKE / 2 + BAR.bend];
  const [middle, inner, outer, end] = [FOOT - STROKE / 2 - BAR.bend, BAR.bend - STROKE / 2, BAR.bend + STROKE / 2, turn + BAR.tail];
  const [far, under] = [side + BAR.right, TOP + BAR.height];
  return new Shape().move(stem + SOFT, -RISE).line(side - SOFT, -RISE).arc(SOFT, SOFT, 0, 1, side, -RISE + SOFT).line(side, TOP).line(far - SOFT, TOP).arc(SOFT, SOFT, 0, 1, far, TOP + SOFT)
    .line(far, under - SOFT).arc(SOFT, SOFT, 0, 1, far - SOFT, under).line(side, under).line(side, middle).arc(inner, inner, 0, 0, turn, middle + inner).line(end - SOFT, middle + inner)
    .arc(SOFT, SOFT, 0, 1, end, middle + inner + SOFT).line(end, FOOT - SOFT).arc(SOFT, SOFT, 0, 1, end - SOFT, FOOT).line(turn, FOOT).arc(outer, outer, 0, 1, stem, middle).line(stem, under)
    .line(x + HEEL, under).arc(HEEL, HEEL, 0, 1, x, under - HEEL).line(x, TOP + SOFT).arc(SOFT, SOFT, 0, 1, x + SOFT, TOP).line(stem, TOP).line(stem, -RISE + SOFT).arc(SOFT, SOFT, 0, 1, stem + SOFT, -RISE).close();
}

const WIDTHS = {
  c: RING + RING * Math.cos(radians(47)), r: ARCH + RING * Math.cos(radians(ARM)), i: STROKE, t: BAR.left + STROKE + BAR.right, o: 100, n: ARCH + RING,
} as const;

const WORD = ((): { letters: Shape; dots: Shape; width: number; top: number } => {
  const [letters, dots] = [new Shape(), new Shape()];
  const draw = { c: letterC, r: letterR, i: letterI, t: letterT, o: letterO, n: letterN };
  let x = 0;
  const name = "critorino" as const;
  for (const [index, letter] of ([...name] as (keyof typeof draw)[]).entries()) {
    letters.add(draw[letter](x));
    if (letter === "i") dots.add(dotOver(x));
    x += WIDTHS[letter] + (SPACE[`${letter}${name[index + 1] ?? ""}` as keyof typeof SPACE] ?? 0);
  }
  return { letters, dots, width: x, top: -DOT_LIFT - DOT };
})();

// ---------------------------------------------------------------- icon and word together

const LETTER = 0.124;
const LOGO_GAP = 9;
const LOGO_WIDTH = 32 + LOGO_GAP + WORD.width * LETTER + 0.4;
const inLogo = (shape: Shape): Shape => shape.place(LETTER, 32 + LOGO_GAP, 16 - 50 * LETTER + 0.9);

type Layer = readonly [Shape, string];
const icon = (link = LINK): Layer[] => [[TILE, LIME], [rings(link), INK]];
const logo = (word: string, dots: string, tile = LIME, ring = INK): Layer[] => [[TILE, tile], [rings(LINK), ring], [inLogo(WORD.letters), word], [inLogo(WORD.dots), dots]];

const svg = (box: string, layers: readonly Layer[]): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" role="img" aria-label="Critorino"><title>Critorino</title>${layers.map(([shape, fill]) => `<path fill="${fill}" d="${shape.path}"/>`).join("")}</svg>\n`;
const LOGO_BOX = `0 0 ${short(LOGO_WIDTH)} 32`;

/** One colour, with the rings cut out of the tile. */
const plain = (colour: string): string => {
  const word = `${inLogo(WORD.letters).path}${inLogo(WORD.dots).path}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_BOX}" role="img" aria-label="Critorino"><title>Critorino</title><path fill="${colour}" fill-rule="evenodd" d="${TILE.path}${rings(LINK).path}"/><path fill="${colour}" d="${word}"/></svg>\n`;
};

/** A wide picture: the word, and the rings so large that they run off the edge. */
function poster(width: number, height: number, ink: string, dots: string): Layer[] {
  const scale = height / 20;
  const letters = (width * 0.38) / WORD.width;
  const word = (shape: Shape): Shape => shape.place(letters, height * 0.12, height * 0.54 - 50 * letters);
  return [[rings(LINK).place(scale, width - height * 0.34 - 16 * scale, height / 2 - 16 * scale), dots], [word(WORD.letters), ink], [word(WORD.dots), dots]];
}

// ---------------------------------------------------------------- pixels

const channels = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));

/** A side of an outline cut at the edges of the picture: what lies left of it counts at the edge, what lies right of it not at all. */
function inside([[ax, ay], [bx, by]]: [Point, Point], width: number): [Point, Point][] {
  const cuts = [0, width].map((edge) => (edge - ax) / (bx - ax)).filter((at) => at > 0 && at < 1).sort((one, other) => one - other);
  const stops = [0, ...cuts, 1].map((at): Point => [ax + (bx - ax) * at, ay + (by - ay) * at]);
  return stops.slice(1).flatMap((end, index): [Point, Point][] => {
    const start = stops[index]!;
    const middle = (start[0] + end[0]) / 2;
    if (middle >= width) return [];
    return [[[Math.max(0, start[0]), start[1]], [Math.max(0, end[0]), end[1]]]];
  });
}

/** How much of every pixel a shape covers, from the exact area under its outline. */
function coverage(shape: Shape, width: number, height: number): Float32Array {
  const stride = width + 2;
  const area = new Float32Array(stride * height);
  const add = (index: number, value: number): void => {
    area[index] = area[index]! + value;
  };
  for (const [[ax, ay], [bx, by]] of shape.segments().flatMap((side) => inside(side, width))) {
    if (ay === by) continue;
    const down = ay < by;
    const [x0, y0, x1, y1] = down ? [ax, ay, bx, by] : [bx, by, ax, ay];
    const slope = (x1 - x0) / (y1 - y0);
    let x = y0 < 0 ? x0 - y0 * slope : x0;
    for (let row = Math.max(0, Math.floor(y0)); row < Math.min(height, Math.ceil(y1)); row += 1) {
      const step = Math.min(row + 1, y1) - Math.max(row, y0);
      const next = x + slope * step;
      const weight = down ? step : -step;
      const [low, high] = x < next ? [x, next] : [next, x];
      const [first, last] = [Math.floor(low), Math.ceil(high)];
      const at = row * stride + first;
      if (last <= first + 1) {
        const inside = (x + next) / 2 - first;
        add(at, weight * (1 - inside));
        add(at + 1, weight * inside);
      } else {
        const per = 1 / (high - low);
        const [enter, leave] = [0.5 * per * (1 - (low - first)) ** 2, 0.5 * per * (high - last + 1) ** 2];
        add(at, weight * enter);
        if (last === first + 2) add(at + 1, weight * (1 - enter - leave));
        else {
          const second = per * (1.5 - (low - first));
          add(at + 1, weight * (second - enter));
          for (let cell = first + 2; cell < last - 1; cell += 1) add(row * stride + cell, weight * per);
          add(row * stride + last - 1, weight * (1 - (second + (last - first - 3) * per) - leave));
        }
        add(row * stride + last, weight * leave);
      }
      x = next;
    }
  }
  const cover = new Float32Array(width * height);
  for (let row = 0; row < height; row += 1) {
    let sum = 0;
    for (let column = 0; column < width; column += 1) {
      sum += area[row * stride + column]!;
      cover[row * width + column] = Math.min(1, Math.abs(sum));
    }
  }
  return cover;
}

function paint(width: number, height: number, layers: readonly Layer[], ground?: string): Uint8Array {
  const pixels = new Float64Array(width * height * 4);
  if (ground) for (let at = 0; at < pixels.length; at += 4) pixels.set([...channels(ground), 1], at);
  for (const [shape, colour] of layers) {
    const cover = coverage(shape, width, height);
    const rgb = channels(colour);
    for (let index = 0; index < width * height; index += 1) {
      const over = cover[index]!;
      if (over < 1 / 512) continue;
      const at = index * 4;
      const under = pixels[at + 3]! * (1 - over);
      const total = over + under;
      for (let channel = 0; channel < 3; channel += 1) pixels[at + channel] = (rgb[channel]! * over + pixels[at + channel]! * under) / total;
      pixels[at + 3] = total;
    }
  }
  return Uint8Array.from(pixels, (value, index) => Math.round(index % 4 === 3 ? value * 255 : value));
}

function png(width: number, height: number, layers: readonly Layer[], ground?: string): Buffer {
  const pixels = paint(width, height, layers, ground);
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const frame = Buffer.alloc(8);
    frame.writeUInt32BE(data.length, 0);
    frame.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: height }, (_, row) => Buffer.concat([Buffer.from([0]), pixels.subarray(row * width * 4, (row + 1) * width * 4)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const scaled = (layers: readonly Layer[], scale: number, dx = 0, dy = dx): Layer[] => layers.map(([shape, colour]) => [shape.place(scale, dx, dy), colour]);
const iconPng = (size: number): Buffer => png(size, size, scaled(icon(size < 24 ? LINK_SMALL : LINK), size / 32));
/** Lime to the edges, for places that cut their own shape: phones, Telegram, GitHub. */
const fullPng = (size: number, share: number): Buffer => png(size, size, scaled([[rings(LINK), INK]], (size * share) / 32, (size * (1 - share)) / 2), LIME);
const posterPng = (width: number, height: number): Buffer => png(width, height, poster(width, height, INK, INK), LIME);

function ico(sizes: readonly number[]): Buffer {
  const images = sizes.map(iconPng);
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  images.forEach((image, index) => {
    const at = 6 + 16 * index;
    head.set([sizes[index]! % 256, sizes[index]! % 256, 0, 0, 1, 0, 32, 0], at);
    head.writeUInt32LE(image.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  return Buffer.concat([head, ...images]);
}

// ---------------------------------------------------------------- the files

const drawable = (view: number, shape: Shape, colour: string): string => `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${view}dp" android:height="${view}dp" android:viewportWidth="${view}" android:viewportHeight="${view}">
    <path android:fillColor="${colour}" android:pathData="${shape.path}" />
</vector>
`;
/** Android cuts the icon to any shape inside a circle two thirds wide; the rings stay within it. */
const launcher = rings(LINK).place(2.2, 54 - 16 * 2.2, 54 - 16 * 2.2);

/** The drawings as pages use them: coloured by class, so that they follow light and dark. */
const NAV_SCALE = 30 / 32;
const part = (shape: Shape, name = ""): string => `<path${name && ` class="${name}"`} d="${shape.path}"/>`;
const ICON_PARTS = `${part(TILE, "logo-tile")}${part(halfLink(LINK, false), "logo-ring")}${part(halfLink(LINK, true), "logo-ring")}`;
const WORD_PARTS = `${part(inLogo(WORD.letters))}${part(inLogo(WORD.dots), "logo-dots")}`;
const page = (box: string, name: string, parts: string, width?: number, height?: number): string =>
  `<svg class="${name}" viewBox="${box}"${width && height ? ` width="${width.toFixed(1)}" height="${height}"` : ""} aria-hidden="true" focusable="false">${parts}</svg>`;

const FILES: Record<string, string | Buffer> = {
  "assets/brand/logo.svg": svg(LOGO_BOX, logo(INK, INK)),
  "assets/brand/logo-on-dark.svg": svg(LOGO_BOX, logo(PAPER, LIME)),
  "assets/brand/logo-black.svg": plain("#000000"),
  "assets/brand/logo-white.svg": plain("#ffffff"),
  "assets/brand/icon.svg": svg("0 0 32 32", icon()),
  "assets/brand/icon-1024.png": iconPng(1024),
  "assets/brand/banner.svg": svg("0 0 960 240", [[block(0, 0, 960, 240, [28, 28, 28, 5]), INK]]).replace("</svg>", `<clipPath id="edge"><path d="${block(0, 0, 960, 240, [28, 28, 28, 5]).path}"/></clipPath><g clip-path="url(#edge)">${poster(960, 240, PAPER, LIME).map(([shape, fill]) => `<path fill="${fill}" d="${shape.path}"/>`).join("")}</g></svg>`),
  "assets/brand/avatar-1024.png": fullPng(1024, 0.84),
  "apps/web/public/favicon.svg": svg("0 0 32 32", icon()),
  "apps/web/public/favicon.ico": ico([16, 32, 48]),
  "apps/web/public/icons/icon-192.png": iconPng(192),
  "apps/web/public/icons/icon-512.png": iconPng(512),
  "apps/web/public/icons/icon-maskable-512.png": fullPng(512, 0.8),
  "apps/web/public/icons/apple-touch-icon.png": fullPng(180, 0.92),
  "apps/web/public/icons/share.png": posterPng(1200, 630),
  "apps/web/public/icons/logo-email.png": png(Math.ceil(LOGO_WIDTH * 2), 64, scaled(logo(PAPER, LIME), 2, 0), INK),
  "fastlane/metadata/android/en-US/images/icon.png": fullPng(512, 0.84),
  "fastlane/metadata/android/en-US/images/featureGraphic.png": posterPng(1024, 500),
  "integrations/woocommerce/assets/banner-1544x500.png": posterPng(1544, 500),
  "integrations/woocommerce/assets/banner-772x250.png": posterPng(772, 250),
  "integrations/woocommerce/assets/icon-256x256.png": iconPng(256),
  "integrations/woocommerce/assets/icon-128x128.png": iconPng(128),
  "apps/server/icon.ico": ico([16, 24, 32, 48, 64, 256]),
  "apps/android/res/drawable/ic_launcher_rings.xml": drawable(108, launcher, INK),
  "apps/android/res/drawable/ic_watch.xml": drawable(24, rings(LINK).place(0.83, 12 - 16 * 0.83, 12 - 16 * 0.83), "#FFFFFFFF"),
  "apps/web/src/lib/logo.ts": `// Written by scripts/brand.ts. The classes take their colours from components.css.
export const LOGO = '${page(LOGO_BOX, "logo", `${ICON_PARTS}${WORD_PARTS}`, LOGO_WIDTH * NAV_SCALE, 32 * NAV_SCALE)}';
export const WORD = '${page(`${32 + LOGO_GAP} 5 ${short(LOGO_WIDTH - 32 - LOGO_GAP)} 18.3`, "word", WORD_PARTS)}';
export const LINKED = '${page("0 0 32 32", "linked", ICON_PARTS, 56, 56)}';
`,
};

const same = (path: string, content: string | Buffer): boolean => existsSync(path) && readFileSync(path).equals(Buffer.from(content));
const changed = Object.entries(FILES).filter(([name, content]) => !same(join(ROOT, name), content));
if (process.argv.includes("--check")) {
  if (changed.length) {
    console.error(`These files differ from scripts/brand.ts; run it again:\n${changed.map(([name]) => `  ${name}`).join("\n")}`);
    process.exitCode = 1;
  }
} else {
  for (const [name, content] of changed) {
    mkdirSync(dirname(join(ROOT, name)), { recursive: true });
    writeFileSync(join(ROOT, name), content);
  }
  console.log(changed.length ? `Wrote ${changed.map(([name]) => name).join(", ")}` : "Everything is up to date.");
}
