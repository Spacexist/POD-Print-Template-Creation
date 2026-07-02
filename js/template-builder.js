const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function boxBlur(values, width, height, radius) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return new Float32Array(values);

  const horizontal = new Float32Array(values.length);
  const output = new Float32Array(values.length);

  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = -r; x <= r; x += 1) {
      sum += values[y * width + clamp(x, 0, width - 1)];
    }
    for (let x = 0; x < width; x += 1) {
      horizontal[y * width + x] = sum / (r * 2 + 1);
      sum -= values[y * width + clamp(x - r, 0, width - 1)];
      sum += values[y * width + clamp(x + r + 1, 0, width - 1)];
    }
  }

  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = -r; y <= r; y += 1) {
      sum += horizontal[clamp(y, 0, height - 1) * width + x];
    }
    for (let y = 0; y < height; y += 1) {
      output[y * width + x] = sum / (r * 2 + 1);
      sum -= horizontal[clamp(y - r, 0, height - 1) * width + x];
      sum += horizontal[clamp(y + r + 1, 0, height - 1) * width + x];
    }
  }

  return output;
}

export function createDefaultPolygon(width, height) {
  const insetX = width * 0.14;
  const insetY = height * 0.14;
  return [
    { x: insetX, y: insetY },
    { x: width - insetX, y: insetY },
    { x: width - insetX, y: height - insetY },
    { x: insetX, y: height - insetY },
  ];
}

export function extractTemplateMaps(productImage, options = {}) {
  const width = productImage.naturalWidth || productImage.width;
  const height = productImage.naturalHeight || productImage.height;
  const productCanvas = makeCanvas(width, height);
  const context = productCanvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(productImage, 0, 0, width, height);

  const source = context.getImageData(0, 0, width, height);
  const luminance = new Float32Array(width * height);
  let mean = 0;

  for (let pixel = 0, index = 0; pixel < source.data.length; pixel += 4, index += 1) {
    const value =
      source.data[pixel] * 0.2126 +
      source.data[pixel + 1] * 0.7152 +
      source.data[pixel + 2] * 0.0722;
    luminance[index] = value;
    mean += value;
  }
  mean /= luminance.length;

  const blurred = boxBlur(luminance, width, height, Number(options.blur ?? 2));
  const contrast = Number(options.contrast ?? 145) / 100;
  const displacementCanvas = makeCanvas(width, height);
  const displacementContext = displacementCanvas.getContext("2d");
  const displacementImage = displacementContext.createImageData(width, height);
  const shadowCanvas = makeCanvas(width, height);
  const shadowContext = shadowCanvas.getContext("2d");
  const shadowImage = shadowContext.createImageData(width, height);

  for (let index = 0, pixel = 0; index < luminance.length; index += 1, pixel += 4) {
    const displaced = clamp(128 + (blurred[index] - mean) * contrast, 0, 255);
    const localDetail = luminance[index] - blurred[index];
    const shadow = clamp(189 + (blurred[index] - mean) * 0.92 + localDetail * 0.45, 38, 245);

    displacementImage.data[pixel] = displaced;
    displacementImage.data[pixel + 1] = displaced;
    displacementImage.data[pixel + 2] = displaced;
    displacementImage.data[pixel + 3] = 255;

    shadowImage.data[pixel] = shadow;
    shadowImage.data[pixel + 1] = shadow;
    shadowImage.data[pixel + 2] = shadow;
    shadowImage.data[pixel + 3] = 255;
  }

  displacementContext.putImageData(displacementImage, 0, 0);
  shadowContext.putImageData(shadowImage, 0, 0);
  return { productCanvas, displacementCanvas, shadowCanvas };
}

export function createMaskCanvas(width, height, points) {
  const canvas = makeCanvas(width, height);
  const context = canvas.getContext("2d");
  if (points.length < 3) return canvas;

  context.fillStyle = "#fff";
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  points.slice(1).forEach((point) => context.lineTo(point.x, point.y));
  context.closePath();
  context.fill();
  return canvas;
}

export function createDesignLayer(designImage, width, height, points) {
  const canvas = makeCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!designImage || points.length < 3) return canvas;

  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const areaWidth = Math.max(1, maxX - minX);
  const areaHeight = Math.max(1, maxY - minY);
  const imageWidth = designImage.naturalWidth || designImage.width;
  const imageHeight = designImage.naturalHeight || designImage.height;
  const scale = Math.max(areaWidth / imageWidth, areaHeight / imageHeight);
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;
  const drawX = minX + (areaWidth - drawWidth) / 2;
  const drawY = minY + (areaHeight - drawHeight) / 2;

  context.save();
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  points.slice(1).forEach((point) => context.lineTo(point.x, point.y));
  context.closePath();
  context.clip();
  context.drawImage(designImage, drawX, drawY, drawWidth, drawHeight);
  context.restore();
  return canvas;
}

export function createFitView(sourceWidth, sourceHeight, displayWidth, displayHeight, padding = 28) {
  const scale = Math.min(
    (displayWidth - padding * 2) / sourceWidth,
    (displayHeight - padding * 2) / sourceHeight,
  );
  const safeScale = Math.max(0.0001, scale);
  return {
    scale: safeScale,
    x: (displayWidth - sourceWidth * safeScale) / 2,
    y: (displayHeight - sourceHeight * safeScale) / 2,
  };
}

export function sourceToScreen(point, view) {
  return { x: view.x + point.x * view.scale, y: view.y + point.y * view.scale };
}

export function screenToSource(point, view, width, height) {
  return {
    x: clamp((point.x - view.x) / view.scale, 0, width),
    y: clamp((point.y - view.y) / view.scale, 0, height),
  };
}

export function findPointAt(points, screenPoint, view, radius = 13) {
  let match = -1;
  let best = radius * radius;
  points.forEach((point, index) => {
    const screen = sourceToScreen(point, view);
    const distance = (screen.x - screenPoint.x) ** 2 + (screen.y - screenPoint.y) ** 2;
    if (distance <= best) {
      best = distance;
      match = index;
    }
  });
  return match;
}

function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (!dx && !dy) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

export function insertPointOnNearestEdge(points, sourcePoint) {
  let edgeIndex = 0;
  let distance = Number.POSITIVE_INFINITY;
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    const candidate = distanceToSegment(sourcePoint, point, next);
    if (candidate < distance) {
      distance = candidate;
      edgeIndex = index;
    }
  });
  points.splice(edgeIndex + 1, 0, { ...sourcePoint });
  return edgeIndex + 1;
}

export function polygonArea(points) {
  return Math.abs(
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2,
  );
}

export function isValidPolygon(points) {
  return Array.isArray(points) && points.length >= 4 && polygonArea(points) > 64;
}

export function drawBuilderScene(canvas, source, points, view) {
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#11151c";
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (!source) return;

  const sourceWidth = source.naturalWidth || source.width;
  const sourceHeight = source.naturalHeight || source.height;
  context.drawImage(source, view.x, view.y, sourceWidth * view.scale, sourceHeight * view.scale);

  if (points.length < 3) return;
  const screenPoints = points.map((point) => sourceToScreen(point, view));
  context.save();
  context.fillStyle = "rgba(54, 221, 168, .12)";
  context.strokeStyle = "#36dda8";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(screenPoints[0].x, screenPoints[0].y);
  screenPoints.slice(1).forEach((point) => context.lineTo(point.x, point.y));
  context.closePath();
  context.fill();
  context.stroke();

  screenPoints.forEach((point, index) => {
    context.fillStyle = "#0d1117";
    context.strokeStyle = "#7ef2ce";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(point.x, point.y, 7, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#f2fff9";
    context.font = "600 10px system-ui";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(index + 1), point.x, point.y);
  });
  context.restore();
}

export function drawPreview(targetCanvas, source) {
  const context = targetCanvas.getContext("2d");
  context.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  context.fillStyle = "#161b24";
  context.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
  if (!source) return;

  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const scale = Math.max(targetCanvas.width / width, targetCanvas.height / height);
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  context.drawImage(
    source,
    (targetCanvas.width - drawWidth) / 2,
    (targetCanvas.height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}
