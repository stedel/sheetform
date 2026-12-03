const markLength = 3;
const clearance = 0.1;

/** Return crop marks in mm, from blank paper to the actual photo corners. */
export function cutGuides(page, pageWidth, pageHeight) {
  const photos = page.placements.filter(({ imageWidth, imageHeight }) => imageWidth > 0 && imageHeight > 0)
    .map(({ imageX, imageY, imageWidth, imageHeight }) => ({
      left: imageX, top: imageY, right: imageX + imageWidth, bottom: imageY + imageHeight,
    }));
  const obstacles = [...photos, ...(page.captions ?? []).map(({ x, y, width, height }) => ({
    left: x, top: y, right: x + width, bottom: y + height,
  }))];
  const marks = [];

  function addMark(photo, x, y, dx, dy) {
    const horizontal = dx !== 0;
    const direction = horizontal ? dx : dy;
    const start = horizontal ? x : y;
    const across = horizontal ? y : x;
    const edge = direction < 0 ? start : (horizontal ? pageWidth : pageHeight) - start;
    let length = Math.min(markLength, edge);
    if (length <= 0) return;
    for (const other of obstacles) {
      if (other === photo) continue;
      const acrossMin = horizontal ? other.top : other.left;
      const acrossMax = horizontal ? other.bottom : other.right;
      if (across < acrossMin - clearance || across > acrossMax + clearance) continue;
      const alongMin = horizontal ? other.left : other.top;
      const alongMax = horizontal ? other.right : other.bottom;
      const near = direction > 0 ? alongMin - start : start - alongMax;
      const far = direction > 0 ? alongMax - start : start - alongMin;
      if (far > 0) length = Math.min(length, near - clearance);
      if (length <= 0) return;
    }
    marks.push({ fromX: x + dx * length, fromY: y + dy * length, toX: x, toY: y });
  }

  for (const photo of photos) {
    for (const [x, dx] of [[photo.left, -1], [photo.right, 1]]) {
      for (const [y, dy] of [[photo.top, -1], [photo.bottom, 1]]) {
        addMark(photo, x, y, dx, 0);
        addMark(photo, x, y, 0, dy);
      }
    }
  }
  return marks;
}
