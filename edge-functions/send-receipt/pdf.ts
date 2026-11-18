// Draws the one-page A5 receipt with pdf-lib. pdf-lib is passed in (the Edge Function imports npm:pdf-lib), so this
// file has no imports of its own and can be tried outside Deno too.
//
// Look: white page, navy words, gold rules, the MCI seal in its own maroon and cream (maroon appears nowhere else).
// The PDF's built-in fonts cannot draw the cedi sign, so ₵ is drawn by hand: a C with a stroke through it.

import { COLORS, INN, pdfSafe, type ReceiptData } from "./core.ts";

/* Just the parts of pdf-lib used here. */
interface Color { readonly type?: unknown }
interface Font { widthOfTextAtSize(text: string, size: number): number }
interface Page {
  drawText(text: string, o: { x: number; y: number; size: number; font: Font; color: Color }): void;
  drawRectangle(o: { x: number; y: number; width: number; height: number; color?: Color; borderColor?: Color; borderWidth?: number }): void;
  drawCircle(o: { x: number; y: number; size: number; color: Color }): void;
  drawLine(o: { start: { x: number; y: number }; end: { x: number; y: number }; thickness: number; color: Color }): void;
  drawSvgPath(path: string, o: { x: number; y: number; scale: number; color: Color }): void;
}
interface Doc {
  addPage(size: [number, number]): Page;
  embedFont(name: string): Promise<Font>;
  setTitle(t: string): void;
  setAuthor(t: string): void;
  setCreator(t: string): void;
  setProducer(t: string): void;
  setCreationDate(d: Date): void;
  save(): Promise<Uint8Array>;
}
export interface PdfLib {
  PDFDocument: { create(): Promise<Doc> };
  StandardFonts: { Helvetica: string; HelveticaBold: string; TimesRomanBold: string; TimesRomanItalic: string };
  rgb(r: number, g: number, b: number): Color;
}

const A5: [number, number] = [419.53, 595.28];

function hex(lib: PdfLib, h: string): Color {
  const n = parseInt(h.slice(1), 16);
  return lib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** The window grid of the logo's buildings, [x, y, w, h] in the 100-unit seal (same as src/components/shared/Wordmark.tsx). */
const WINDOWS: [number, number, number, number][] = [
  ...[35.4, 43, 50.2].flatMap((y) => [38.3, 44.1, 50].map((x) => [x, y, 4, 4.2] as [number, number, number, number])),
  ...[39.7, 46.2, 53].flatMap((y) => [58.2, 63.6].map((x) => [x, y, 3.3, 3.8] as [number, number, number, number])),
];
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y} h${w} v${h} h${-w} Z`;

/** The MCI seal, drawn as vector at (left, top) with the given diameter. Colours fixed: maroon seal, cream drawing. */
function drawSeal(lib: PdfLib, page: Page, serif: Font, left: number, top: number, size: number) {
  const maroon = hex(lib, COLORS.logoMaroon);
  const cream = hex(lib, COLORS.logoCream);
  const s = size / 100;
  page.drawCircle({ x: left + size / 2, y: top - size / 2, size: size / 2, color: maroon });
  const creamPath = [
    "M35.2 31 L55.4 23.2 V65 H35.2 Z",
    rect(55.4, 35.2, 13.6, 29.8),
    "M29.35 65.1 H73.25 A0.95 0.95 0 0 1 73.25 67 H29.35 A0.95 0.95 0 0 1 29.35 65.1 Z",
  ].join(" ");
  page.drawSvgPath(creamPath, { x: left, y: top, scale: s, color: cream });
  const maroonPath = [rect(55.2, 35.2, 0.4, 29.8), ...WINDOWS.map(([x, y, w, h]) => rect(x, y, w, h)), rect(42.2, 57.5, 7.5, 7.5)].join(" ");
  page.drawSvgPath(maroonPath, { x: left, y: top, scale: s, color: maroon });
  // "MCI" in serif, letter-spaced, centred on x = 50.6, baseline y = 86
  const fs = 12.2 * s;
  const gap = 1.7 * s;
  const letters = ["M", "C", "I"];
  const width = letters.reduce((w, l) => w + serif.widthOfTextAtSize(l, fs), 0) + gap * (letters.length - 1);
  let x = left + 50.6 * s - width / 2;
  for (const l of letters) {
    page.drawText(l, { x, y: top - 86 * s, size: fs, font: serif, color: cream });
    x += serif.widthOfTextAtSize(l, fs) + gap;
  }
}

/** Width of text as drawn (₵ is drawn as a C). */
const measure = (font: Font, text: string, size: number) => font.widthOfTextAtSize(text.replace(/₵/g, "C"), size);

/** Draws text, handling the cedi sign. */
function draw(page: Page, text: string, x: number, y: number, size: number, font: Font, color: Color) {
  const bits = text.split("₵");
  let cx = x;
  bits.forEach((bit, i) => {
    if (bit) {
      page.drawText(bit, { x: cx, y, size, font, color });
      cx += font.widthOfTextAtSize(bit, size);
    }
    if (i < bits.length - 1) {
      const cw = font.widthOfTextAtSize("C", size);
      page.drawText("C", { x: cx, y, size, font, color });
      const mid = cx + cw * 0.52;
      page.drawLine({ start: { x: mid, y: y - size * 0.1 }, end: { x: mid, y: y + size * 0.8 }, thickness: Math.max(0.6, size * 0.075), color });
      cx += cw;
    }
  });
}

/** Fits text into a width: shrinks to minSize, then cuts with "...". Returns the text and size to use. */
function fit(font: Font, text: string, size: number, maxWidth: number, minSize = 8): { text: string; size: number } {
  let s = size;
  while (s > minSize && measure(font, text, s) > maxWidth) s -= 0.5;
  if (measure(font, text, s) <= maxWidth) return { text, size: s };
  let t = text;
  while (t.length > 1 && measure(font, `${t}...`, s) > maxWidth) t = t.slice(0, -1);
  return { text: `${t.trimEnd()}...`, size: s };
}

export async function buildReceiptPdf(lib: PdfLib, d: ReceiptData, createdAt = new Date()): Promise<Uint8Array> {
  const doc = await lib.PDFDocument.create();
  doc.setTitle(`${d.title} ${d.receiptNo}`);
  doc.setAuthor(INN.name);
  doc.setCreator(INN.name);
  doc.setProducer(INN.name);
  doc.setCreationDate(createdAt);

  const page = doc.addPage(A5);
  const [W, H] = A5;
  const M = 34;
  const sans = await doc.embedFont(lib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(lib.StandardFonts.TimesRomanBold);
  const italic = await doc.embedFont(lib.StandardFonts.TimesRomanItalic);
  const navy = hex(lib, COLORS.navy);
  const gold = hex(lib, COLORS.gold);
  const goldInk = hex(lib, COLORS.goldInk);
  const ink = hex(lib, COLORS.ink);
  const muted = hex(lib, COLORS.muted);
  const rule = hex(lib, COLORS.rule);
  const wash = hex(lib, COLORS.wash);
  const right = (text: string, y: number, size: number, font: Font, color: Color) =>
    draw(page, text, W - M - measure(font, text, size), y, size, font, color);

  // Header: seal, name, descriptor
  let y = H - M;
  const seal = 56;
  drawSeal(lib, page, serif, M, y, seal);
  const tx = M + seal + 12;
  draw(page, INN.name, tx, y - 24, 17, serif, navy);
  draw(page, INN.descriptor, tx, y - 38, 8.5, sans, muted);
  draw(page, INN.site, tx, y - 50, 8.5, sans, muted);
  y -= seal + 14;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.6, color: gold });

  // Title row
  y -= 30;
  draw(page, d.title, M, y, 20, serif, navy);
  right(pdfSafe(d.receiptNo), y + 4, 12, bold, navy);
  right("RECEIPT NO.", y + 18, 7, bold, goldInk);
  y -= 16;
  if (d.when) draw(page, pdfSafe(d.when), M, y, 9.5, sans, muted);

  // The amount, large, on a pale panel with a gold edge
  y -= 18;
  const panelH = 62;
  page.drawRectangle({ x: M, y: y - panelH, width: W - 2 * M, height: panelH, color: wash });
  page.drawRectangle({ x: M, y: y - panelH, width: 3, height: panelH, color: gold });
  draw(page, d.amountLabel.toUpperCase(), M + 16, y - 20, 7.5, bold, goldInk);
  draw(page, d.amount, M + 16, y - 48, 26, bold, navy);
  y -= panelH + 14;

  // The facts, label left, value right
  const valueMax = W - 2 * M - 112;
  for (const line of d.lines) {
    const v = fit(bold, pdfSafe(line.value), 10, valueMax);
    y -= 20;
    draw(page, pdfSafe(line.label), M, y, 9.5, sans, muted);
    right(v.text, y, v.size, bold, ink);
    page.drawLine({ start: { x: M, y: y - 7 }, end: { x: W - M, y: y - 7 }, thickness: 0.6, color: rule });
  }

  // Where the bill stands
  if (d.totals.length) {
    y -= 22;
    const rowH = 18;
    const boxH = d.totals.length * rowH + 10;
    page.drawRectangle({ x: M, y: y - boxH, width: W - 2 * M, height: boxH, borderColor: rule, borderWidth: 0.8 });
    let ty = y - 18;
    d.totals.forEach((t, i) => {
      const last = i === d.totals.length - 1;
      if (last) page.drawLine({ start: { x: M + 12, y: ty + 12 }, end: { x: W - M - 12, y: ty + 12 }, thickness: 0.6, color: rule });
      draw(page, pdfSafe(t.label), M + 12, ty, last ? 10.5 : 9.5, last ? bold : sans, last ? navy : muted);
      const size = last ? 11.5 : 10;
      draw(page, t.value, W - M - 12 - measure(last ? bold : sans, t.value, size), ty, size, last ? bold : sans, last ? navy : ink);
      ty -= rowH;
    });
    y -= boxH;
  }

  if (d.note) {
    y -= 18;
    draw(page, pdfSafe(d.note), M, y, 9, sans, muted);
  }

  // Footer
  const fy = M + 30;
  page.drawLine({ start: { x: M, y: fy + 16 }, end: { x: W - M, y: fy + 16 }, thickness: 0.8, color: gold });
  const tag = INN.tagline;
  draw(page, tag, (W - measure(italic, tag, 13)) / 2, fy - 2, 13, italic, goldInk);
  const contact = `${INN.phones.join("  /  ")}   ${INN.site}`;
  draw(page, contact, (W - measure(sans, contact, 8)) / 2, fy - 18, 8, sans, muted);

  return await doc.save();
}
