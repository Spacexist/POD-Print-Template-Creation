const STORAGE_KEY = "pod-mockup-editor.templates.v1";

function readAll() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function listTemplates() {
  return readAll().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function getTemplate(id) {
  return readAll().find((template) => template.id === id) || null;
}

export function createTemplateId(name = "template") {
  const slug =
    name
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || "template";
  return `${slug}-${Date.now().toString(36)}`;
}

export function saveTemplate(template) {
  const templates = readAll();
  const index = templates.findIndex((item) => item.id === template.id);
  if (index >= 0) templates[index] = template;
  else templates.push(template);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
  } catch (error) {
    if (error?.name === "QuotaExceededError") {
      throw new Error("图片过大，浏览器本地存储空间不足。请先压缩产品照片后再保存。");
    }
    throw error;
  }
  return template;
}
