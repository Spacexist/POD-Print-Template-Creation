function previewDataUrl(source, maxWidth = 160, maxHeight = 100) {
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const scale = Math.min(maxWidth / width, maxHeight / height, 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return { url: canvas.toDataURL("image/jpeg", 0.72), width: canvas.width, height: canvas.height };
}

export function printMap(label, source, metadata = {}) {
  if (!source) {
    console.warn(`[POD MAP] ${label}: unavailable`);
    return;
  }

  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const preview = previewDataUrl(source);
  console.groupCollapsed(`[POD MAP] ${label} · ${width} × ${height}`);
  console.table({ width, height, ...metadata });
  console.log("可检查的原始图像对象：", source);
  console.log(
    "%c ",
    [
      `padding:${Math.round(preview.height / 2)}px ${Math.round(preview.width / 2)}px`,
      `background:url(${preview.url}) center/contain no-repeat`,
      "border:1px solid #36dda8",
    ].join(";"),
  );
  console.groupEnd();
}

export function printPolygon(points) {
  console.groupCollapsed(`[POD MASK] polygon · ${points.length} points`);
  console.table(
    points.map((point, index) => ({
      point: `P${index + 1}`,
      x: Math.round(point.x * 100) / 100,
      y: Math.round(point.y * 100) / 100,
    })),
  );
  console.groupEnd();
}
