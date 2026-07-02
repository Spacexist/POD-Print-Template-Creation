const LEGACY_STORAGE_KEY = "pod-mockup-editor.templates.v1";
const DATABASE_NAME = "pod-mockup-editor";
const DATABASE_VERSION = 1;
const TEMPLATE_STORE = "templates";

let databasePromise = null;
let migrationPromise = null;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener("error", () => reject(request.error), { once: true });
  });
}

function transactionFinished(transaction) {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", resolve, { once: true });
    transaction.addEventListener("abort", () => reject(transaction.error), { once: true });
    transaction.addEventListener("error", () => reject(transaction.error), { once: true });
  });
}

function openDatabase() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.addEventListener(
      "upgradeneeded",
      () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(TEMPLATE_STORE)) {
          database.createObjectStore(TEMPLATE_STORE, { keyPath: "id" });
        }
      },
      { once: true },
    );
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener("error", () => reject(request.error), { once: true });
    request.addEventListener("blocked", () => {
      reject(new Error("模板数据库升级被其他页面阻止，请关闭旧页面后重试。"));
    });
  });
  return databasePromise;
}

function readLegacyTemplates() {
  try {
    const value = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

async function ensureMigrated() {
  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    const legacyTemplates = readLegacyTemplates();
    if (!legacyTemplates.length) return;

    const database = await openDatabase();
    const transaction = database.transaction(TEMPLATE_STORE, "readwrite");
    const store = transaction.objectStore(TEMPLATE_STORE);
    legacyTemplates.forEach((template) => store.put(template));
    await transactionFinished(transaction);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  })();
  return migrationPromise;
}

export async function listTemplates() {
  await ensureMigrated();
  const database = await openDatabase();
  const transaction = database.transaction(TEMPLATE_STORE, "readonly");
  const templates = await requestResult(transaction.objectStore(TEMPLATE_STORE).getAll());
  return templates.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function getTemplate(id) {
  await ensureMigrated();
  const database = await openDatabase();
  const transaction = database.transaction(TEMPLATE_STORE, "readonly");
  return (await requestResult(transaction.objectStore(TEMPLATE_STORE).get(id))) || null;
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

export async function saveTemplate(template) {
  try {
    await ensureMigrated();
    const database = await openDatabase();
    const transaction = database.transaction(TEMPLATE_STORE, "readwrite");
    transaction.objectStore(TEMPLATE_STORE).put(template);
    await transactionFinished(transaction);
    return template;
  } catch (error) {
    if (error?.name === "QuotaExceededError") {
      throw new Error("浏览器磁盘空间不足，无法保存模板。请释放磁盘空间后重试。");
    }
    throw error;
  }
}
