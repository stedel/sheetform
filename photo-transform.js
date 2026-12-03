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

function visibleBounds({ centerX, centerY, width, height, rotation, crop }) {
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
  outline = clipEdge(outline, 1, crop.y + crop.height, -1);
  if (!outline.length || !crop.width || !crop.height) {
    return { imageX: crop.x, imageY: crop.y, imageWidth: 0, imageHeight: 0 };
  }
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const imageX = Math.min(...xs);
  const imageY = Math.min(...ys);
  return { imageX, imageY, imageWidth: Math.max(...xs) - imageX, imageHeight: Math.max(...ys) - imageY };
}

/** Convert normalized editing controls into a physical transform for the page renderer. */
export function transformPhoto(frame, fitted, edit) {
  const scale = clamp(edit.scale, 1, 0.1, 8);
  const sideways = fitted.rotation === 90;
  const rotation = fitted.rotation + (Number.isFinite(edit.degrees) ? edit.degrees % 360 : 0);
  const paint = {
    centerX: fitted.imageX + fitted.imageWidth / 2 + clamp(edit.offsetX, 0, -1, 1) * frame.width,
    centerY: fitted.imageY + fitted.imageHeight / 2 + clamp(edit.offsetY, 0, -1, 1) * frame.height,
    width: (sideways ? fitted.imageHeight : fitted.imageWidth) * scale,
    height: (sideways ? fitted.imageWidth : fitted.imageHeight) * scale,
    rotation,
    crop: cropBox(frame, edit.crop),
  };
  return { ...visibleBounds(paint), rotation, paint };
}
