function clamp(value, fallback, min, max) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function cropBox(frame, crop) {
  const left = clamp(crop?.x, 0, 0, 1);
  const top = clamp(crop?.y, 0, 0, 1);
  return {
    x: frame.x + left * frame.width,
    y: frame.y + top * frame.height,
    width: clamp(crop?.width, 1 - left, 0, 1 - left) * frame.width,
    height: clamp(crop?.height, 1 - top, 0, 1 - top) * frame.height,
  };
}

function clipEdge(points, axis, edge, sign) {
  const clipped = [];
  for (let i = 0; i < points.length; i++) {
    const from = points[(i + points.length - 1) % points.length];
    const to = points[i];
    const a = sign * (from[axis] - edge);
    const b = sign * (to[axis] - edge);
    if ((a >= 0) !== (b >= 0)) {
      const progress = a / (a - b);
      clipped.push([from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress]);
    }
    if (b >= 0) clipped.push(to);
  }
  return clipped;
}

function visibleOutline({ centerX, centerY, width, height, rotation, crop }) {
  if (!crop.width || !crop.height) return [];
  const radians = rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  let outline = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [
    centerX + x * width / 2 * cos - y * height / 2 * sin,
    centerY + x * width / 2 * sin + y * height / 2 * cos,
  ]);
  // Clip the actual rotated rectangle, not its bounding box, to the crop window.
  outline = clipEdge(outline, 0, crop.x, 1);
  outline = clipEdge(outline, 0, crop.x + crop.width, -1);
  outline = clipEdge(outline, 1, crop.y, 1);
  return clipEdge(outline, 1, crop.y + crop.height, -1);
}

function visibleBounds(paint) {
  const { crop } = paint;
  const outline = visibleOutline(paint);
  if (!outline.length) {
    return { imageX: crop.x, imageY: crop.y, imageWidth: 0, imageHeight: 0 };
  }
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const imageX = Math.min(...xs);
  const imageY = Math.min(...ys);
  return { imageX, imageY, imageWidth: Math.max(...xs) - imageX, imageHeight: Math.max(...ys) - imageY };
}

function cropToFill(outline, frame) {
  if (outline.length < 3) return null;
  const [originX, originY] = outline[0];
  let twiceArea = 0;
  let xMoment = 0;
  let yMoment = 0;
  const edges = outline.map(([x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    const area = (x - originX) * (nextY - originY) - (y - originY) * (nextX - originX);
    twiceArea += area;
    xMoment += (x + nextX - 2 * originX) * area;
    yMoment += (y + nextY - 2 * originY) * area;
    return { x, y, dx: nextX - x, dy: nextY - y };
  });
  if (twiceArea <= 1e-8) return null;
  const x = originX + xMoment / (3 * twiceArea);
  const y = originY + yMoment / (3 * twiceArea);
  let zoom = 1;
  // Fit an axis-aligned cell around the center of the selected pixels. For a
  // rotated photo this also trims blank corners, rather than zooming a bounding box.
  for (const edge of edges) {
    const space = edge.dx * (y - edge.y) - edge.dy * (x - edge.x);
    if (space <= 0) continue; // Duplicate vertices don't form a usable edge.
    const reach = (Math.abs(edge.dy) * frame.width + Math.abs(edge.dx) * frame.height) / 2;
    zoom = Math.max(zoom, reach / space);
  }
  return { x, y, zoom };
}

/** Convert normalized editing controls into a physical transform for the page renderer. */
export function transformPhoto(frame, fitted, edit) {
  const scale = clamp(edit.scale, 1, 0.1, 8);
  const sideways = fitted.rotation === 90;
  const rotation = fitted.rotation + (Number.isFinite(edit.degrees) ? edit.degrees % 360 : 0);
  const sourcePaint = {
    centerX: fitted.imageX + fitted.imageWidth / 2 + clamp(edit.offsetX, 0, -1, 1) * frame.width,
    centerY: fitted.imageY + fitted.imageHeight / 2 + clamp(edit.offsetY, 0, -1, 1) * frame.height,
    width: (sideways ? fitted.imageHeight : fitted.imageWidth) * scale,
    height: (sideways ? fitted.imageWidth : fitted.imageHeight) * scale,
    rotation,
    crop: frame,
  };
  const cropSource = { ...visibleBounds(sourcePaint), rotation, paint: sourcePaint };
  if (!edit.crop) return cropSource;

  const selection = cropBox(frame, edit.crop);
  const cropFocus = cropToFill(visibleOutline({ ...sourcePaint, crop: selection }), frame);
  if (!cropFocus) {
    return { ...cropSource, imageX: selection.x, imageY: selection.y, imageWidth: 0, imageHeight: 0, cropSource };
  }

  // Zoom the selected pixels to cover the padded cell. Center the crop without stretching it.
  const { x, y, zoom } = cropFocus;
  const paint = {
    centerX: frame.x + frame.width / 2 + (sourcePaint.centerX - x) * zoom,
    centerY: frame.y + frame.height / 2 + (sourcePaint.centerY - y) * zoom,
    width: sourcePaint.width * zoom,
    height: sourcePaint.height * zoom,
    rotation,
    crop: frame,
    zoom,
  };
  return { ...visibleBounds(paint), rotation, paint, cropSource };
}
