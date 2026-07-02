import {
  createDefaultPolygon,
  createDesignLayer,
  createFitView,
  createMaskCanvas,
  drawBuilderScene,
  drawPreview,

  findPointAt,
  insertPointOnNearestEdge,
  isValidPolygon,
  screenToSource,
} from "./template-builder.js";
import { extractTemplateMaps } from "./surface-map-extractor.js";
import { DisplacementRenderer } from "./displacement-renderer.js";
import { createTemplateId, getTemplate, listTemplates, saveTemplate } from "./templates-idb.js";
import { exportRendererPng } from "./exporter.js";
import { printMap, printPolygon } from "./debug-logger.js";

const byId = (id) => document.getElementById(id);
const elements = {
  modeButtons: [...document.querySelectorAll(".mode-button")],
  panels: [...document.querySelectorAll(".mode-panel")],
  appStatus: byId("appStatus"),
  toast: byId("toast"),

  productInput: byId("productInput"),
  productLabel: byId("productLabel"),
  productMeta: byId("productMeta"),
  blurControl: byId("blurControl"),
  blurValue: byId("blurValue"),
  contrastControl: byId("contrastControl"),
  contrastValue: byId("contrastValue"),
  extractMapsButton: byId("extractMapsButton"),
  mapStatus: byId("mapStatus"),
  mapButtons: [...document.querySelectorAll(".map-preview")],
  productPreview: byId("productPreview"),
  displacementPreview: byId("displacementPreview"),
  shadowPreview: byId("shadowPreview"),
  specularPreview: byId("specularPreview"),
  builderCanvas: byId("builderCanvas"),
  builderStage: byId("builderStage"),
  builderEmpty: byId("builderEmpty"),
  builderCanvasInfo: byId("builderCanvasInfo"),
  resetPolygonButton: byId("resetPolygonButton"),
  templateName: byId("templateName"),
  templateCategory: byId("templateCategory"),
  builderIntensity: byId("builderIntensity"),
  builderIntensityValue: byId("builderIntensityValue"),
  builderShadow: byId("builderShadow"),
  builderShadowValue: byId("builderShadowValue"),
  builderSpecular: byId("builderSpecular"),
  builderSpecularValue: byId("builderSpecularValue"),
  builderShininess: byId("builderShininess"),
  builderShininessValue: byId("builderShininessValue"),
  pointCount: byId("pointCount"),
  pointList: byId("pointList"),
  saveTemplateButton: byId("saveTemplateButton"),

  studioTemplateSelect: byId("studioTemplateSelect"),
  designInput: byId("designInput"),
  designLabel: byId("designLabel"),
  designMeta: byId("designMeta"),
  pipelineProduct: byId("pipelineProduct"),
  pipelineDisplacement: byId("pipelineDisplacement"),
  pipelineShadow: byId("pipelineShadow"),
  pipelineOutput: byId("pipelineOutput"),
  studioPanel: byId("studioPanel"),
  studioStage: byId("studioStage"),
  studioCanvas: byId("studioCanvas"),
  studioEmpty: byId("studioEmpty"),
  webglLabel: byId("webglLabel"),
  studioIntensity: byId("studioIntensity"),
  studioIntensityValue: byId("studioIntensityValue"),
  studioShadow: byId("studioShadow"),
  studioShadowValue: byId("studioShadowValue"),
  studioSpecular: byId("studioSpecular"),
  studioSpecularValue: byId("studioSpecularValue"),
  studioShininess: byId("studioShininess"),
  studioShininessValue: byId("studioShininessValue"),
  detailName: byId("detailName"),
  detailCategory: byId("detailCategory"),
  detailPoints: byId("detailPoints"),
  detailSize: byId("detailSize"),
  exportButton: byId("exportButton"),
};

const builder = {
  productImage: null,
  productName: "",
  maps: null,
  points: [],
  view: null,
  mapView: "product",
  draggingPoint: -1,
};

const studio = {
  template: null,
  images: null,
  designImage: null,
  renderer: null,
  maskCanvas: null,
  designCanvas: null,
  loadToken: 0,
};

let toastTimer = 0;

function setStatus(message, kind = "ready") {
  elements.appStatus.dataset.kind = kind;
  elements.appStatus.querySelector("span").textContent = message;
}

function showToast(message, kind = "success") {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.dataset.kind = kind;
  elements.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 3200);
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("读取图片失败。"));
    reader.readAsDataURL(file);
  });
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片解码失败。"));
    image.src = source;
  });
}

function canvasToDataUrl(canvas) {
  return canvas.toDataURL("image/png");
}

function eventPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

function sourceDimensions(source) {
  return {
    width: source?.naturalWidth || source?.width || 1,
    height: source?.naturalHeight || source?.height || 1,
  };
}

function selectedBuilderSource() {
  if (builder.mapView === "displacement") return builder.maps?.displacementCanvas;
  if (builder.mapView === "shadow") return builder.maps?.shadowCanvas;
  if (builder.mapView === "specular") return builder.maps?.specularCanvas;
  return builder.productImage;
}

function resizeBuilderCanvas() {
  const rect = elements.builderStage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  elements.builderCanvas.width = Math.round(rect.width * ratio);
  elements.builderCanvas.height = Math.round(rect.height * ratio);
  drawBuilder();
}

function drawBuilder() {
  if (!builder.productImage) {
    const context = elements.builderCanvas.getContext("2d");
    context.clearRect(0, 0, elements.builderCanvas.width, elements.builderCanvas.height);
    return;
  }
  const { width, height } = sourceDimensions(builder.productImage);
  builder.view = createFitView(
    width,
    height,
    elements.builderCanvas.width,
    elements.builderCanvas.height,
    30 * Math.min(window.devicePixelRatio || 1, 2),
  );
  drawBuilderScene(
    elements.builderCanvas,
    selectedBuilderSource(),
    builder.points,
    builder.view,
  );
}

function updatePointInspector() {
  elements.pointCount.textContent = `${builder.points.length} 点`;
  if (!builder.points.length) {
    elements.pointList.innerHTML = "<p>尚未设置边界</p>";
    return;
  }
  elements.pointList.innerHTML = builder.points
    .map(
      (point, index) =>
        `<div><span>P${index + 1}</span><code>${Math.round(point.x)}, ${Math.round(point.y)}</code></div>`,
    )
    .join("");
}

function updateBuilderReadyState() {
  const ready =
    builder.productImage &&
    builder.maps &&
    isValidPolygon(builder.points) &&
    elements.templateName.value.trim();
  elements.saveTemplateButton.disabled = !ready;
}

function updateMapPreviews() {
  drawPreview(elements.productPreview, builder.productImage);
  drawPreview(elements.displacementPreview, builder.maps?.displacementCanvas);
  drawPreview(elements.shadowPreview, builder.maps?.shadowCanvas);
  drawPreview(elements.specularPreview, builder.maps?.specularCanvas);
}

function extractMaps() {
  if (!builder.productImage) return;
  elements.mapStatus.textContent = "处理中";
  setStatus("正在提取位移与光影贴图", "working");
  window.requestAnimationFrame(() => {
    try {
      builder.maps = extractTemplateMaps(builder.productImage, {
        blur: Number(elements.blurControl.value),
        contrast: Number(elements.contrastControl.value),
      });
      updateMapPreviews();
      printMap("displacement map", builder.maps.displacementCanvas, { blur: Number(elements.blurControl.value), contrast: Number(elements.contrastControl.value) });
      printMap("shadow map", builder.maps.shadowCanvas, { blendMode: "multiply" });
      drawBuilder();
      elements.mapStatus.textContent = "已提取";
      setStatus("位移与光影贴图已生成");
      updateBuilderReadyState();
    } catch (error) {
      elements.mapStatus.textContent = "提取失败";
      setStatus("贴图提取失败", "error");
      showToast(error.message, "error");
    }
  });
}

async function handleProductUpload(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("请选择 PNG、JPG 或 WebP 图片。", "error");
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    showToast("产品照片请控制在 25 MB 以内。", "error");
    return;
  }

  setStatus("正在读取产品照片", "working");
  try {
    const dataUrl = await fileToDataUrl(file);
    builder.productImage = await loadImage(dataUrl);
    builder.productName = file.name;
    const { width, height } = sourceDimensions(builder.productImage);
    builder.points = createDefaultPolygon(width, height);
    builder.mapView = "product";
    elements.mapButtons.forEach((button) =>
      button.classList.toggle("is-active", button.dataset.mapView === "product"),
    );
    elements.productLabel.textContent = file.name;
    elements.productMeta.textContent = `${width} × ${height} · ${formatBytes(file.size)}`;
    elements.templateName.value ||= file.name.replace(/\.[^.]+$/, "");
    elements.builderCanvasInfo.textContent = `${width} × ${height}px · ${builder.points.length} 个顶点`;
    elements.builderEmpty.classList.add("is-hidden");
    elements.extractMapsButton.disabled = false;
    elements.resetPolygonButton.disabled = false;
    updatePointInspector();
    resizeBuilderCanvas();
    extractMaps();
  } catch (error) {
    setStatus("产品照片读取失败", "error");
    showToast(error.message, "error");
  }
}

function resetPolygon() {
  if (!builder.productImage) return;
  const { width, height } = sourceDimensions(builder.productImage);
  builder.points = createDefaultPolygon(width, height);
  updatePointInspector();
  updateBuilderReadyState();
  drawBuilder();
}

function buildTemplateRecord() {
  const { width, height } = sourceDimensions(builder.productImage);
  const now = new Date().toISOString();
  const name = elements.templateName.value.trim();
  return {
    version: 1,
    id: createTemplateId(name),
    name,
    category: elements.templateCategory.value.trim() || "未分类",
    images: {
      product: canvasToDataUrl(builder.maps.productCanvas),
      displacement: canvasToDataUrl(builder.maps.displacementCanvas),
      shadow: canvasToDataUrl(builder.maps.shadowCanvas),
      specular: canvasToDataUrl(builder.maps.specularCanvas),
    },
    sourceSize: { width, height },
    designArea: {
      type: "polygon",
      points: builder.points.map((point) => ({
        x: Math.round(point.x * 100) / 100,
        y: Math.round(point.y * 100) / 100,
      })),
    },
    displacement: {
      intensity: Number(elements.builderIntensity.value),
      blur: Number(elements.blurControl.value),
      contrast: Number(elements.contrastControl.value),
    },
    shadow: {
      blendMode: "multiply",
      opacity: Number(elements.builderShadow.value) / 100,
    },
    specular: {
      opacity: Number(elements.builderSpecular.value) / 100,
      shininess: Number(elements.builderShininess.value),
    },
    export: { mockupSize: { width, height } },
    createdAt: now,
    updatedAt: now,
  };
}

async function handleSaveTemplate() {
  if (elements.saveTemplateButton.disabled) return;
  setStatus("正在保存模板", "working");
  try {
    const record = await saveTemplate(buildTemplateRecord());
    await refreshTemplateSelect(record.id);
    setStatus("模板已保存");
    showToast(`“${record.name}”已保存到本地模板库`);
  } catch (error) {
    setStatus("模板保存失败", "error");
    showToast(error.message, "error");
  }
}

async function refreshTemplateSelect(selectedId = elements.studioTemplateSelect.value) {
  const templates = await listTemplates();
  elements.studioTemplateSelect.innerHTML = [
    '<option value="">请选择模板</option>',
    ...templates.map(
      (template) =>
        `<option value="${template.id}">${template.name} · ${template.category}</option>`,
    ),
  ].join("");
  if (templates.some((template) => template.id === selectedId)) {
    elements.studioTemplateSelect.value = selectedId;
  }
}

function setPipelineState(hasTemplate, hasDesign, rendered = false) {
  elements.pipelineProduct.classList.toggle("is-ready", hasTemplate);
  elements.pipelineDisplacement.classList.toggle("is-ready", hasTemplate);
  elements.pipelineShadow.classList.toggle("is-ready", hasTemplate);
  elements.pipelineOutput.classList.toggle("is-ready", hasTemplate && hasDesign && rendered);
}

async function ensureRenderer() {
  if (!studio.renderer) {
    studio.renderer = await DisplacementRenderer.create(elements.studioCanvas);
  }
  return studio.renderer;
}

function updateTemplateDetails(template = null) {
  elements.detailName.textContent = template?.name || "—";
  elements.detailCategory.textContent = template?.category || "—";
  elements.detailPoints.textContent = template ? `${template.designArea.points.length} 点` : "—";
  const size = template?.export?.mockupSize;
  elements.detailSize.textContent = size ? `${size.width} × ${size.height}` : "—";
}

function previewSize() {
  if (!studio.template) return { width: 1, height: 1 };
  const rect = elements.studioStage.getBoundingClientRect();
  const source = studio.template.sourceSize;
  const ratio = Math.min(
    Math.max(1, window.devicePixelRatio || 1),
    2,
  );
  const availableWidth = Math.max(1, rect.width - 42) * ratio;
  const availableHeight = Math.max(1, rect.height - 42) * ratio;
  const scale = Math.min(availableWidth / source.width, availableHeight / source.height, 1);
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  };
}

function resizeStudioRenderer() {
  if (!studio.renderer || !studio.template) return;
  const size = previewSize();
  const source = studio.template.sourceSize;
  studio.renderer.resize(size.width, size.height);
  const rect = elements.studioStage.getBoundingClientRect();
  const cssScale = Math.min(
    Math.max(1, rect.width - 42) / source.width,
    Math.max(1, rect.height - 42) / source.height,
  );
  elements.studioCanvas.style.width = `${Math.round(source.width * cssScale)}px`;
  elements.studioCanvas.style.height = `${Math.round(source.height * cssScale)}px`;
  renderStudio();
}

function renderStudio() {
  const ready =
    studio.renderer &&
    studio.template &&
    studio.images &&
    studio.designImage &&
    studio.designCanvas &&
    studio.maskCanvas;
  elements.exportButton.disabled = !ready;
  elements.studioEmpty.classList.toggle("is-hidden", Boolean(ready));
  setPipelineState(Boolean(studio.template), Boolean(studio.designImage), Boolean(ready));
  if (!ready) {
    elements.webglLabel.textContent = studio.template
      ? "模板已载入，等待印花"
      : "等待模板与印花";
    return;
  }

  studio.renderer.render({
    intensity: Number(elements.studioIntensity.value),
    shadowOpacity: Number(elements.studioShadow.value) / 100,
    specularOpacity: Number(elements.studioSpecular.value) / 100,
    specularShininess: Number(elements.studioShininess.value),
  });
  elements.webglLabel.textContent = `${studio.template.sourceSize.width} × ${studio.template.sourceSize.height} · 位移 + 光影已混合`;
}

function rebuildStudioLayers() {
  if (!studio.template) return;
  const { width, height } = studio.template.sourceSize;
  const points = studio.template.designArea.points;
  studio.maskCanvas = createMaskCanvas(width, height, points);
  printPolygon(points);
  printMap("mask area", studio.maskCanvas, { points: points.length });
  studio.designCanvas = createDesignLayer(studio.designImage, width, height, points);
}

function uploadStudioTextures() {
  if (!studio.renderer || !studio.template || !studio.images) return;
  rebuildStudioLayers();
  studio.renderer.setSources(
    {
      product: studio.images.product,
      design: studio.designCanvas,
      displacement: studio.images.displacement,
      shadow: studio.images.shadow,
      mask: studio.maskCanvas,
      specular: studio.images.specular,
    },
    studio.template.sourceSize,
  );
  resizeStudioRenderer();
}

async function handleTemplateSelection(id) {
  studio.loadToken += 1;
  const token = studio.loadToken;
  if (!id) {
    studio.template = null;
    studio.images = null;
    updateTemplateDetails();
    setPipelineState(false, Boolean(studio.designImage));
    renderStudio();
    return;
  }

  const template = await getTemplate(id);
  if (!template) {
    showToast("找不到这个模板，它可能已被清除。", "error");
    await refreshTemplateSelect();
    return;
  }

  setStatus("正在载入模板贴图", "working");
  try {
    const [renderer, product, displacement, shadow, specular] = await Promise.all([
      ensureRenderer(),
      loadImage(template.images.product),
      loadImage(template.images.displacement),
      loadImage(template.images.shadow),
      loadImage(template.images.specular || template.images.shadow),
    ]);
    if (token !== studio.loadToken) return;
    studio.renderer = renderer;
    studio.template = template;
    studio.images = { product, displacement, shadow, specular };
    printMap("template displacement map", displacement);
    printMap("template shadow map", shadow);
    printMap("template specular map", specular);
    elements.studioIntensity.value = template.displacement.intensity;
    elements.studioShadow.value = Math.round(template.shadow.opacity * 100);
    elements.studioSpecular.value = Math.round((template.specular?.opacity ?? 0.5) * 100);
    elements.studioShininess.value = template.specular?.shininess ?? 4.0;
    elements.studioIntensityValue.textContent = elements.studioIntensity.value;
    elements.studioShadowValue.textContent = `${elements.studioShadow.value}%`;
    elements.studioSpecularValue.textContent = `${elements.studioSpecular.value}%`;
    elements.studioShininessValue.textContent = Number(elements.studioShininess.value).toFixed(1);
    updateTemplateDetails(template);
    uploadStudioTextures();
    setStatus("模板贴图已载入");
  } catch (error) {
    setStatus("模板载入失败", "error");
    elements.webglLabel.textContent = error.message;
    showToast(error.message, "error");
  }
}

async function handleDesignUpload(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("请选择一张印花图片。", "error");
    return;
  }
  try {
    studio.designImage = await loadImage(await fileToDataUrl(file));
    const { width, height } = sourceDimensions(studio.designImage);
    elements.designLabel.textContent = file.name;
    elements.designMeta.textContent = `${width} × ${height} · ${formatBytes(file.size)}`;
    if (studio.template && studio.images) uploadStudioTextures();
    else renderStudio();
    setStatus("印花图案已载入");
  } catch (error) {
    setStatus("印花图案读取失败", "error");
    showToast(error.message, "error");
  }
}

async function handleExport() {
  if (elements.exportButton.disabled) return;
  elements.exportButton.disabled = true;
  elements.exportButton.textContent = "正在导出…";
  setStatus("正在生成高分辨率 PNG", "working");
  try {
    await exportRendererPng(
      studio.renderer,
      {
        intensity: Number(elements.studioIntensity.value),
        shadowOpacity: Number(elements.studioShadow.value) / 100,
        specularOpacity: Number(elements.studioSpecular.value) / 100,
        specularShininess: Number(elements.studioShininess.value),
      },
      studio.template.export.mockupSize,
      studio.template.name,
    );
    resizeStudioRenderer();
    setStatus("Mockup PNG 已导出");
    showToast("Mockup PNG 已生成");
  } catch (error) {
    setStatus("导出失败", "error");
    showToast(error.message, "error");
  } finally {
    elements.exportButton.textContent = "导出 Mockup PNG";
    elements.exportButton.disabled = false;
  }
}

async function switchMode(mode) {
  elements.modeButtons.forEach((button) =>
    button.classList.toggle("is-active", button.dataset.mode === mode),
  );
  elements.panels.forEach((panel) =>
    panel.classList.toggle("is-active", panel.dataset.panel === mode),
  );
  if (mode === "builder") window.requestAnimationFrame(resizeBuilderCanvas);
  else {
    await refreshTemplateSelect();
    const selectedId = elements.studioTemplateSelect.value;
    if (selectedId && studio.template?.id !== selectedId) handleTemplateSelection(selectedId);
    else window.requestAnimationFrame(resizeStudioRenderer);
  }
}

elements.modeButtons.forEach((button) =>
  button.addEventListener("click", () => switchMode(button.dataset.mode)),
);
elements.productInput.addEventListener("change", () =>
  handleProductUpload(elements.productInput.files[0]),
);
elements.extractMapsButton.addEventListener("click", extractMaps);
elements.resetPolygonButton.addEventListener("click", resetPolygon);
elements.saveTemplateButton.addEventListener("click", handleSaveTemplate);
elements.templateName.addEventListener("input", updateBuilderReadyState);
elements.blurControl.addEventListener("input", () => {
  elements.blurValue.textContent = `${Number(elements.blurControl.value).toFixed(1)} px`;
});
elements.contrastControl.addEventListener("input", () => {
  elements.contrastValue.textContent = `${elements.contrastControl.value}%`;
});
elements.builderIntensity.addEventListener("input", () => {
  elements.builderIntensityValue.textContent = elements.builderIntensity.value;
});
elements.builderShadow.addEventListener("input", () => {
  elements.builderShadowValue.textContent = `${elements.builderShadow.value}%`;
});
elements.builderSpecular.addEventListener("input", () => {
  elements.builderSpecularValue.textContent = `${elements.builderSpecular.value}%`;
});
elements.builderShininess.addEventListener("input", () => {
  elements.builderShininessValue.textContent = Number(elements.builderShininess.value).toFixed(1);
});

elements.mapButtons.forEach((button) =>
  button.addEventListener("click", () => {
    builder.mapView = button.dataset.mapView;
    elements.mapButtons.forEach((item) => item.classList.toggle("is-active", item === button));
    drawBuilder();
  }),
);

elements.builderCanvas.addEventListener("pointerdown", (event) => {
  if (!builder.view) return;
  const index = findPointAt(builder.points, eventPoint(event, elements.builderCanvas), builder.view);
  if (index < 0) return;
  builder.draggingPoint = index;
  elements.builderCanvas.setPointerCapture(event.pointerId);
});
elements.builderCanvas.addEventListener("pointermove", (event) => {
  if (builder.draggingPoint < 0 || !builder.productImage) return;
  const { width, height } = sourceDimensions(builder.productImage);
  builder.points[builder.draggingPoint] = screenToSource(
    eventPoint(event, elements.builderCanvas),
    builder.view,
    width,
    height,
  );
  updatePointInspector();
  updateBuilderReadyState();
  drawBuilder();
});
elements.builderCanvas.addEventListener("pointerup", () => {
  builder.draggingPoint = -1;
});
elements.builderCanvas.addEventListener("pointercancel", () => {
  builder.draggingPoint = -1;
});
elements.builderCanvas.addEventListener("dblclick", (event) => {
  if (!builder.view || !builder.productImage) return;
  const { width, height } = sourceDimensions(builder.productImage);
  const sourcePoint = screenToSource(
    eventPoint(event, elements.builderCanvas),
    builder.view,
    width,
    height,
  );
  insertPointOnNearestEdge(builder.points, sourcePoint);
  updatePointInspector();
  updateBuilderReadyState();
  drawBuilder();
});
elements.builderCanvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  if (!builder.view || builder.points.length <= 4) return;
  const index = findPointAt(builder.points, eventPoint(event, elements.builderCanvas), builder.view);
  if (index < 0) return;
  builder.points.splice(index, 1);
  updatePointInspector();
  updateBuilderReadyState();
  drawBuilder();
});

elements.studioTemplateSelect.addEventListener("change", () =>
  handleTemplateSelection(elements.studioTemplateSelect.value),
);
elements.designInput.addEventListener("change", () =>
  handleDesignUpload(elements.designInput.files[0]),
);
elements.studioIntensity.addEventListener("input", () => {
  elements.studioIntensityValue.textContent = elements.studioIntensity.value;
  renderStudio();
});
elements.studioShadow.addEventListener("input", () => {
  elements.studioShadowValue.textContent = `${elements.studioShadow.value}%`;
  renderStudio();
});
elements.studioSpecular.addEventListener("input", () => {
  elements.studioSpecularValue.textContent = `${elements.studioSpecular.value}%`;
  renderStudio();
});
elements.studioShininess.addEventListener("input", () => {
  elements.studioShininessValue.textContent = Number(elements.studioShininess.value).toFixed(1);
  renderStudio();
});
elements.exportButton.addEventListener("click", handleExport);

new ResizeObserver(resizeBuilderCanvas).observe(elements.builderStage);
new ResizeObserver(() => {
  if (elements.studioPanel.classList.contains("is-active")) resizeStudioRenderer();
}).observe(elements.studioStage);

setPipelineState(false, false);
await refreshTemplateSelect();
resizeBuilderCanvas();
setStatus("准备就绪");
