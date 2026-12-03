import { cutGuides } from './cut-guides.js';

const mmPerInch = 25.4;
const maxCanvasPixels = 16_000_000;
const maxCanvasSide = 8192;

function pixelSize(width, height, dpi) {
  const scale = Math.min(dpi / mmPerInch, maxCanvasSide / Math.max(width, height),
    Math.sqrt(maxCanvasPixels / (width * height)));
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))];
}

function drawPhoto(ctx, placement) {
  const { image, imageX, imageY, imageWidth, imageHeight, rotation, paint } = placement;
  if (paint) {
    if (!imageWidth || !imageHeight) return;
    const { centerX, centerY, width, height, crop } = paint;
    ctx.save();
    ctx.beginPath();
    ctx.rect(crop.x, crop.y, crop.width, crop.height);
    ctx.clip();
    ctx.translate(centerX, centerY);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.drawImage(image.source, -width / 2, -height / 2, width, height);
    ctx.restore();
    return;
  }
  if (!rotation) {
    ctx.drawImage(image.source, imageX, imageY, imageWidth, imageHeight);
    return;
  }
  ctx.save();
  ctx.translate(imageX + imageWidth, imageY);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(image.source, 0, 0, imageHeight, imageWidth);
  ctx.restore();
}

function drawHeader(ctx, { text, x, y, width, height }) {
  ctx.font = `${Math.min(2, height * 0.85)}px system-ui, sans-serif`;
  ctx.fillStyle = '#303030';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = text.replace(/\s+/g, ' ');
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  // Draw above the guides, with a white outline to keep the small text legible.
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 0.3;
  ctx.strokeText(label, centerX, centerY, width);
  ctx.fillText(label, centerX, centerY, width);
}

function shorten(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  const letters = Array.from(text);
  let low = 0;
  let high = letters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const sample = `${letters.slice(0, middle).join('')}…`;
    if (ctx.measureText(sample).width <= width) low = middle;
    else high = middle - 1;
  }
  return `${letters.slice(0, low).join('')}…`;
}

function drawCaption(ctx, { title, timestamp, lines, x, y, width, height }) {
  ctx.font = '2.2px system-ui, sans-serif';
  ctx.fillStyle = '#303030';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const centerX = x + width / 2;
  if (lines === 2) {
    ctx.fillText(shorten(ctx, title, width), centerX, y + height / 4, width);
    ctx.fillText(timestamp, centerX, y + height * 3 / 4, width);
  } else {
    const suffix = timestamp ? ` · ${timestamp}` : '';
    const text = shorten(ctx, title, width - ctx.measureText(suffix).width) + suffix;
    ctx.fillText(text, centerX, y + height / 2, width);
  }
}

/** Paint one planned page. Coordinates below are in millimetres. */
export function drawPage(canvas, plan, pageIndex, { dpi = 120, cropSource } = {}) {
  const page = plan.pages[pageIndex];
  if (!page) throw new Error('That page does not exist.');
  if (!Number.isFinite(dpi) || dpi <= 0) throw new Error('Resolution must be greater than zero.');
  const [width, height] = pixelSize(plan.pageWidth, plan.pageHeight, dpi);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('This browser could not create the page preview.');
  ctx.setTransform(width / plan.pageWidth, 0, 0, height / plan.pageHeight, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, plan.pageWidth, plan.pageHeight);
  ctx.imageSmoothingQuality = 'high';
  const placements = cropSource ? page.placements.map(placement =>
    placement.image === cropSource && placement.cropSource ? { ...placement, ...placement.cropSource } : placement)
    : page.placements;
  for (const placement of placements) drawPhoto(ctx, placement);

  if (plan.guides) {
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    for (const { fromX, fromY, toX, toY } of cutGuides({ ...page, placements }, plan.pageWidth, plan.pageHeight)) {
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(toX, toY);
    }
    ctx.stroke();
  }
  for (const caption of page.captions) drawCaption(ctx, caption);
  if (page.header) drawHeader(ctx, page.header);
}

function pageJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) reject(new Error('The browser could not encode a PDF page.'));
      else resolve(blob);
    }, 'image/jpeg', 0.96);
  });
}

async function* jpegPages(plan, dpi) {
  const canvas = document.createElement('canvas');
  try {
    for (let index = 0; index < plan.pages.length; index += 1) {
      drawPage(canvas, plan, index, { dpi });
      const jpeg = new Uint8Array(await (await pageJpeg(canvas)).arrayBuffer());
      yield { index, jpeg, pixelWidth: canvas.width, pixelHeight: canvas.height };
    }
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}

export async function exportPdf(plan, { dpi = 300, onProgress } = {}) {
  if (!plan.pages.length) throw new Error('Add pictures before exporting a PDF.');
  const { jsPDF } = await import('jspdf');
  const { pageWidth, pageHeight } = plan;
  const format = [pageWidth, pageHeight];
  const orientation = pageWidth > pageHeight ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ unit: 'mm', format, orientation, compress: true });
  pdf.setProperties({ title: 'Photo Grid' });
  for await (const { index, jpeg } of jpegPages(plan, dpi)) {
    if (index) pdf.addPage(format, orientation);
    pdf.addImage(jpeg, 'JPEG', 0, 0, pageWidth, pageHeight, `page-${index}`);
    onProgress?.(index + 1, plan.pages.length);
  }
  return pdf.output('blob');
}

function setJpegDensity(jpeg, xDpi, yDpi) {
  // Canvas exports may carry a default density unrelated to the page's actual size.
  const app0 = Uint8Array.of(0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0);
  const density = dpi => Math.max(1, Math.min(65535, Math.round(dpi)));
  const hasJfif = app0.slice(0, 9).every((byte, index) => (index === 2 || index === 3) || jpeg[index + 2] === byte);
  if (hasJfif) {
    const header = new DataView(jpeg.buffer, jpeg.byteOffset);
    header.setUint8(13, 1);
    header.setUint16(14, density(xDpi));
    header.setUint16(16, density(yDpi));
    return jpeg;
  }
  const header = new DataView(app0.buffer);
  header.setUint16(12, density(xDpi));
  header.setUint16(14, density(yDpi));
  const updated = new Uint8Array(jpeg.length + app0.length);
  updated.set(jpeg.subarray(0, 2));
  updated.set(app0, 2);
  updated.set(jpeg.subarray(2), 2 + app0.length);
  return updated;
}

/** Bundle one printable JPEG per page into a single download. */
export async function exportJpgs(plan, { dpi = 300, onProgress } = {}) {
  const total = plan.pages.length;
  if (!total) throw new Error('Add pictures before exporting JPG pages.');
  const { zipSync } = await import('fflate');
  const files = Object.create(null);
  const digits = Math.max(3, String(total).length);
  for await (const { index, jpeg, pixelWidth, pixelHeight } of jpegPages(plan, dpi)) {
    const pageNumber = String(index + 1).padStart(digits, '0');
    files[`page-${pageNumber}.jpg`] = setJpegDensity(jpeg, pixelWidth / plan.pageWidth * mmPerInch, pixelHeight / plan.pageHeight * mmPerInch);
    onProgress?.(index + 1, total);
  }
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' });
}
