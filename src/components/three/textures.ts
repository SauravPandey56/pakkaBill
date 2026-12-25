import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import type { DocumentView } from "@/modules/documents/view";
import { LEAF } from "./paper";

const WIDTH = 1024;
const HEIGHT = 1448;
const INK = "#232840";
const MUTED = "#3d4259";
const RULE = "#d3d5de";
const ROSE = "#a92f52";

/** Draws the sample invoice on a canvas, using the same figures the HTML preview shows. */
export function drawInvoice(view: DocumentView, paper: string, fontFamily: string, label: string): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  const ctx = canvas.getContext("2d")!;
  const write = (text: string, x: number, y: number, size: number, weight = 400, color = INK, align: CanvasTextAlign = "left") => {
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  const rule = (y: number, color = RULE, height = 2, x = 72, width = WIDTH - 144) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  const right = WIDTH - 72;

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  // The perforation each leaf tears along.
  ctx.fillStyle = "#23284066";
  for (let x = 10; x < WIDTH; x += 22) ctx.fillRect(x, 22, 11, 4);
  write(view.seller.name, 72, 130, 40, 800);
  view.seller.lines.forEach((line, i) => write(line, 72, 172 + i * 36, 27, 600, MUTED));
  write(view.title, right, 138, 62, 800, INK, "right");
  write(label, right, 182, 27, 600, MUTED, "right");
  view.meta.slice(0, 3).forEach((row, i) => {
    write(row.value, right, 228 + i * 36, 27, 600, INK, "right");
    write(row.label, right - 215, 228 + i * 36, 27, 600, MUTED, "right");
  });
  rule(352, INK, 5);
  write(view.customer.heading, 72, 412, 27, 600, MUTED);
  write(view.customer.name, 72, 454, 34, 800);
  view.customer.lines.forEach((line, i) => write(line, 72, 490 + i * 32, 27, 600, MUTED));

  const columns = [560, 770, right];
  write("Item", 72, 590, 27, 600);
  ["Qty", "GST", "Amount"].forEach((head, i) => write(head, columns[i]!, 590, 27, 600, INK, "right"));
  rule(612, INK, 4);
  view.rows.forEach((row, i) => {
    const y = 668 + i * 84;
    write(row.name, 72, y, 30, 800);
    write(row.quantity, columns[0]!, y, 30, 600, INK, "right");
    write(row.rate, columns[1]!, y, 30, 600, INK, "right");
    write(row.total, columns[2]!, y, 30, 600, INK, "right");
    rule(y + 30);
  });

  const top = 668 + view.rows.length * 84 + 44;
  const totals = view.totals.slice(-3);
  totals.forEach((row, i) => {
    write(row.label, 500, top + i * 46, 30, 600, MUTED);
    write(row.value, right, top + i * 46, 30, 600, INK, "right");
  });
  const total = top + totals.length * 46;
  rule(total - 12, INK, 6, 500, right - 500);
  write(view.grandTotal.label, 500, total + 50, 38, 800);
  write(view.grandTotal.value, right, total + 48, 44, 800, INK, "right");
  write("Amount in words", 72, total + 130, 27, 600, MUTED);
  write(view.words, 72, total + 168, 26, 600);
  write(`For ${view.signatory.forName}`, right, 1260, 26, 400, INK, "right");
  write("Authorised signatory", right, 1356, 27, 600, MUTED, "right");
  return canvas;
}

/** Where the rubber stamp lands on the invoice, in canvas pixels and in leaf units. */
const MARK = { x: 292, y: 1296, turn: -0.12 };
export const MARK_AT = { x: (MARK.x / WIDTH - 0.5) * LEAF.width, y: (0.5 - MARK.y / HEIGHT) * LEAF.height, turn: -MARK.turn };

/** Presses the mark into a drawn invoice, slightly uneven, the way ink takes on paper. */
export function inkMark(canvas: HTMLCanvasElement, fontFamily: string): void {
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  ctx.translate(MARK.x, MARK.y);
  ctx.rotate(MARK.turn);
  ctx.globalAlpha = 0.86;
  ctx.globalCompositeOperation = "multiply";
  ctx.strokeStyle = ctx.fillStyle = ROSE;
  ctx.lineWidth = 9;
  ctx.strokeRect(-196, -68, 392, 136);
  ctx.lineWidth = 3;
  ctx.strokeRect(-181, -53, 362, 106);
  ctx.font = `800 74px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.fillText("Pakka bill", 0, 25);
  ctx.restore();
}

const canvasOf = (width: number, height: number) => {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return { canvas, ctx: canvas.getContext("2d")! };
};

export function textureOf(canvas: HTMLCanvasElement, anisotropy = 1): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** A soft shadow in the brown that yellow paper turns in shade. The rectangle itself is drawn off the canvas. */
export function drawShade(): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(256, 362);
  ctx.shadowColor = "#6b500094";
  ctx.shadowBlur = 46;
  ctx.shadowOffsetX = 512;
  ctx.fillRect(64 - 512, 90, 128, 182);
  return canvas;
}

/** The face of a small tax tag. */
export function drawTag(label: string, value: string, fontFamily: string, ground: string): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(512, 208);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, 512, 208);
  ctx.fillStyle = "#fdfdfb";
  ctx.font = `600 42px ${fontFamily}`;
  ctx.fillText(label, 44, 78);
  ctx.font = `800 84px ${fontFamily}`;
  ctx.fillText(value, 44, 164);
  return canvas;
}

/** Cloth tape across the top of the book, with the product's name on it. */
export function drawBinding(name: string, fontFamily: string): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(1024, 128);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = "#ffffff09";
  for (let x = 0; x < 1024; x += 6) ctx.fillRect(x, 0, 2, 128);
  ctx.fillStyle = "#f5db49";
  ctx.font = `800 62px ${fontFamily}`;
  ctx.textBaseline = "middle";
  ctx.fillText(name, 56, 70);
  ctx.font = `600 34px ${fontFamily}`;
  ctx.textAlign = "right";
  ctx.fillText("Bill book", 968, 70);
  return canvas;
}

/** The cut edge of the book: white, pink and yellow leaves, over and over. */
export function edgeTexture(): CanvasTexture {
  const { canvas, ctx } = canvasOf(8, 96);
  ["#fbfaf4", "#eeb3bf", "#f0d24c"].forEach((paper, i) => {
    ctx.fillStyle = paper;
    ctx.fillRect(0, i * 32, 8, 32);
    ctx.fillStyle = "#23284040";
    ctx.fillRect(0, i * 32 + 27, 8, 5);
  });
  const texture = textureOf(canvas, 4);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** Copies the next section's rough chit from the page, so the leaf that lands on it always matches. */
export function drawChit(chit: HTMLElement): HTMLCanvasElement {
  const sheet = chit.firstElementChild as HTMLElement;
  const { canvas, ctx } = canvasOf(sheet.offsetWidth * 2, sheet.offsetHeight * 2);
  ctx.scale(2, 2);
  ctx.fillStyle = getComputedStyle(sheet).backgroundColor;
  ctx.fillRect(0, 0, sheet.offsetWidth, sheet.offsetHeight);
  ctx.textBaseline = "middle";
  for (const line of sheet.querySelectorAll("p")) {
    const style = getComputedStyle(line);
    const middle = line.offsetTop + line.offsetHeight / 2;
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.fontStretch = "semi-condensed";
    ctx.fillStyle = style.color;
    ctx.fillText(line.textContent, line.offsetLeft, middle);
    if (style.textDecorationLine.includes("line-through")) ctx.fillRect(line.offsetLeft, middle - 1, ctx.measureText(line.textContent).width, 2);
  }
  return canvas;
}
