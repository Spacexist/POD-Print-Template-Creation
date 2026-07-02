function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("无法生成 PNG 文件。"));
    }, "image/png");
  });
}

function safeFilename(name) {
  return (
    name
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "mockup"
  );
}

export async function exportRendererPng(renderer, renderOptions, size, templateName) {
  const previous = { width: renderer.canvas.width, height: renderer.canvas.height };
  renderer.resize(size.width, size.height);
  renderer.render(renderOptions);

  const blob = await canvasToBlob(renderer.canvas);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  link.href = url;
  link.download = `${safeFilename(templateName)}-${timestamp}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  renderer.resize(previous.width, previous.height);
  renderer.render(renderOptions);
}
