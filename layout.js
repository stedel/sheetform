import { transformPhoto } from './photo-transform.js';

const tolerance = 1e-8;
const collectionHeight = 2;
const captionSideInsets = 1.2;
const captionInset = 0.25;
const maxTimestampLength = '0000-00-00 00:00 (?)'.length;

const captionHeight = lines => 2.5 * lines;
const captionMinWidth = (length, lines) => length ? (lines === 1 ? 8 : 1) + length * 1.25 : 6;
const roundDownMm = value => Math.floor((value + tolerance) * 1000) / 1000;

function length(value, label, min) {
  if (!Number.isFinite(value) || value < min || value > 5000) {
    throw new Error(`${label} must be between ${min} and 5000 mm.`);
  }
  return value;
}

function gridFor(availableWidth, availableHeight, cellWidth, cellHeight, gap) {
  const columns = Math.max(0, Math.floor((availableWidth + gap + tolerance) / (cellWidth + gap)));
  const rows = Math.max(0, Math.floor((availableHeight + gap + tolerance) / (cellHeight + gap)));
  return { rows, columns, cellWidth, cellHeight, capacity: columns * rows };
}

function fitImage(image, x, y, width, height, padding, autoRotate) {
  const innerWidth = width - 2 * padding;
  const innerHeight = height - 2 * padding;
  const scale = Math.min(innerWidth / image.width, innerHeight / image.height);
  const sidewaysScale = Math.min(innerWidth / image.height, innerHeight / image.width);
  const turned = autoRotate && sidewaysScale > scale * (1 + tolerance);
  const imageWidth = turned ? image.height * sidewaysScale : image.width * scale;
  const imageHeight = turned ? image.width * sidewaysScale : image.height * scale;

  const frame = { x: x + padding, y: y + padding, width: innerWidth, height: innerHeight };
  const fitted = {
    image, x, y, width, height, rotation: turned ? 90 : 0,
    imageX: x + (width - imageWidth) / 2,
    imageY: y + (height - imageHeight) / 2,
    imageWidth, imageHeight,
  };
  return { ...fitted, frame, ...(image.edit ? transformPhoto(frame, fitted, image.edit) : {}) };
}

function fitCaption(cell, above, below, pageHeight, headerEnd, guides) {
  const { title, date, time, fromExif } = cell.image.details ?? {};
  if (!title) return null;
  const timestamp = date ? `${date}${time ? ` ${time}` : ''}${fromExif === false ? ' (?)' : ''}` : '';
  const bottom = cell.imageY + cell.imageHeight;
  // Split each gap between the two photos that could use it.
  const upper = Math.max(headerEnd, above ? (above.imageY + above.imageHeight + cell.imageY) / 2 : 0);
  const lower = below ? (bottom + below.imageY) / 2 : pageHeight;
  const cellWidth = cell.width - captionSideInsets;
  const photoWidth = cell.imageWidth - captionSideInsets;
  const widths = guides && photoWidth < cellWidth ? [photoWidth, cellWidth] : [cellWidth];
  for (const width of widths) {
    for (const lines of timestamp ? [1, 2] : [1]) {
      // Allow room for the whole timestamp and a short title, even when truncating it.
      const minimumWidth = captionMinWidth(timestamp.length, lines);
      if (width < minimumWidth) continue;
      const height = captionHeight(lines);
      const x = cell.x + (cell.width - width) / 2;
      if (lower - bottom >= height + 2 * captionInset - tolerance) {
        return { title, timestamp, lines, x, y: bottom + captionInset, width, height };
      }
      if (cell.imageY - upper >= height + 2 * captionInset - tolerance) {
        return { title, timestamp, lines, x, y: cell.imageY - captionInset - height, width, height };
      }
    }
  }
  return null;
}

/** Size a single photo box for the page without changing margins, padding, or gaps. */
export function fitPictureToPage(settings, { keepText = true } = {}) {
  const pageWidth = length(settings.pageWidth, 'Page width', 1);
  const pageHeight = length(settings.pageHeight, 'Page height', 1);
  const margin = length(settings.margin, 'Page margin', 0);
  const padding = length(settings.padding, 'Picture padding', 0);
  const gap = length(settings.gap, 'Space between pictures', 0);
  const availableWidth = pageWidth - 2 * margin;
  const availableHeight = pageHeight - 2 * margin;
  const pictureWidth = roundDownMm(availableWidth);
  let blankHeight = keepText && settings.collectionText?.trim() ? collectionHeight : 0;
  if (keepText && settings.showPhotoDetails && (margin > 0 || padding > 0)) {
    const captionWidth = pictureWidth - captionSideInsets;
    if (captionWidth < captionMinWidth(maxTimestampLength, 2)) {
      throw new Error('The printable area is too narrow for picture details. Use a larger page or fit without text.');
    }
    const lines = captionWidth >= captionMinWidth(maxTimestampLength, 1) ? 1 : 2;
    blankHeight = Math.max(blankHeight, captionHeight(lines) + 2 * captionInset);
  }
  // The box is centered. Only leave extra room when margins and padding don't already provide it.
  const pictureHeight = roundDownMm(availableHeight - 2 * Math.max(0, blankHeight - margin - padding));
  if (Math.min(pictureWidth, pictureHeight) < 1 || Math.min(pictureWidth, pictureHeight) <= 2 * padding) {
    throw new Error('Not enough printable area for a picture. Use a larger page or reduce the margin or padding.');
  }
  const upright = gridFor(availableWidth, availableHeight, pictureWidth, pictureHeight, gap);
  const sideways = settings.autoRotate && gridFor(availableWidth, availableHeight, pictureHeight, pictureWidth, gap);
  if (upright.capacity !== 1 || sideways?.capacity > 1) {
    throw new Error('Not enough room for one picture and the text. Use a larger page or fit without text.');
  }
  return { pictureWidth, pictureHeight };
}

/** Plan a fixed-size grid in millimetres, independent of display or export DPI. */
export function planGrid(images, settings) {
  const pageWidth = length(settings.pageWidth, 'Page width', 1);
  const pageHeight = length(settings.pageHeight, 'Page height', 1);
  const pictureWidth = length(settings.pictureWidth, 'Picture width', 1);
  const pictureHeight = length(settings.pictureHeight, 'Picture height', 1);
  const margin = length(settings.margin, 'Page margin', 0);
  const padding = length(settings.padding, 'Picture padding', 0);
  const gap = length(settings.gap, 'Space between pictures', 0);
  const text = (settings.collectionText ?? '').trim();
  const availableWidth = pageWidth - 2 * margin;
  const availableHeight = pageHeight - 2 * margin;

  if (padding * 2 >= Math.min(pictureWidth, pictureHeight)) {
    throw new Error('Picture padding leaves no room for the image. Reduce the padding or increase the picture size.');
  }

  let grid = gridFor(availableWidth, availableHeight, pictureWidth, pictureHeight, gap);
  if (settings.autoRotate) {
    const sideways = gridFor(availableWidth, availableHeight, pictureHeight, pictureWidth, gap);
    if (sideways.capacity > grid.capacity) grid = sideways;
  }
  const { rows, columns, cellWidth, cellHeight, capacity } = grid;
  if (!capacity) {
    throw new Error('No pictures fit. Use a larger page or reduce the picture size or margins.');
  }

  const gridWidth = columns * cellWidth + (columns - 1) * gap;
  const gridHeight = rows * cellHeight + (rows - 1) * gap;
  const startX = margin + (availableWidth - gridWidth) / 2;
  const startY = margin + (availableHeight - gridHeight) / 2;
  const headerHeight = Math.min(collectionHeight, pageHeight);
  // Favor the top margin, borrowing from it when the first row is too close.
  const header = text ? {
    text, x: margin, y: Math.min(margin, Math.max(0, startY + padding - headerHeight)),
    width: availableWidth, height: headerHeight,
  } : null;
  const headerEnd = header ? header.y + header.height : 0;

  const captionsEnabled = settings.showPhotoDetails && (padding > 0 || margin > 0);
  const guides = Boolean(settings.guides);
  let omittedCaptions = 0;
  const pages = [];
  for (let first = 0; first < images.length; first += capacity) {
    const placements = images.slice(first, first + capacity).map((image, slot) => {
      if (!Number.isFinite(image.width) || !Number.isFinite(image.height) || image.width <= 0 || image.height <= 0) {
        throw new Error(`Could not read the dimensions of ${image.name || 'a picture'}.`);
      }
      const x = startX + (slot % columns) * (cellWidth + gap);
      const y = startY + Math.floor(slot / columns) * (cellHeight + gap);
      return fitImage(image, x, y, cellWidth, cellHeight, padding, settings.autoRotate);
    });
    const captions = [];
    if (captionsEnabled) {
      for (const [index, cell] of placements.entries()) {
        const caption = fitCaption(cell, placements[index - columns], placements[index + columns], pageHeight, headerEnd, guides);
        if (caption) captions.push(caption);
        else omittedCaptions++;
      }
    }
    pages.push({ placements, header, captions });
  }
  return { pageWidth, pageHeight, rows, columns, cellWidth, cellHeight, pages, guides, omittedCaptions };
}

/** Pack included images for export and append excluded images only to the preview. */
export function planOutput(images, settings) {
  const included = [];
  const excluded = [];
  for (const image of images) (image.excluded ? excluded : included).push(image);

  const output = planGrid(included, settings);
  if (!excluded.length) return { output, preview: output, excludedCount: 0 };

  const holdingPages = planGrid(excluded, settings).pages.map(page => ({ ...page, excluded: true }));
  const preview = { ...output, pages: [...output.pages, ...holdingPages] };
  return { output, preview, excludedCount: excluded.length };
}
