import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { dialog } from "electron";
import { app } from "electron";

export type SkinModel = "classic" | "slim";
export type SkinEntry = {
  id: string;
  name: string;
  model: SkinModel;
  width: number;
  height: number;
  createdAt: string;
  dataUrl: string;
};

type StoredSkin = Omit<SkinEntry, "dataUrl">;
const skinDirectory = () => path.join(app.getPath("userData"), "skins");
const manifestPath = () => path.join(skinDirectory(), "skins.json");
const activeSkinPath = () => path.join(skinDirectory(), "active-skin.json");
const MAX_SKIN_BYTES = 2 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function readManifest(): Promise<StoredSkin[]> {
  try {
    const value: unknown = JSON.parse(await fs.readFile(manifestPath(), "utf8"));
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is StoredSkin => Boolean(item &&
      typeof item.id === "string" && /^[a-f0-9-]{36}$/i.test(item.id) &&
      typeof item.name === "string" && typeof item.createdAt === "string" &&
      (item.model === "classic" || item.model === "slim") &&
      (item.width === 64 && (item.height === 64 || item.height === 32))));
  } catch { return []; }
}

async function writeManifest(items: StoredSkin[]) {
  await fs.mkdir(skinDirectory(), { recursive: true });
  const temporary = path.join(skinDirectory(), `skins.json.tmp-${randomUUID()}`);
  await fs.writeFile(temporary, JSON.stringify(items, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, manifestPath());
}

async function writeActiveSkin(id: string | null) {
  await fs.mkdir(skinDirectory(), { recursive: true });
  if (id === null) {
    await fs.rm(activeSkinPath(), { force: true });
    return;
  }
  const temporary = path.join(skinDirectory(), `active-skin.tmp-${randomUUID()}`);
  await fs.writeFile(temporary, JSON.stringify({ id }), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, activeSkinPath());
}

export async function getActiveSkinId(): Promise<string | null> {
  try {
    const value: unknown = JSON.parse(await fs.readFile(activeSkinPath(), "utf8"));
    if (!value || typeof value !== "object" || typeof (value as { id?: unknown }).id !== "string") return null;
    const id = (value as { id: string }).id;
    return (await readManifest()).some(item => item.id === id) ? id : null;
  } catch { return null; }
}

export async function getActiveSkinForLaunch(): Promise<{ bytes: Buffer; model: SkinModel } | null> {
  const id = await getActiveSkinId();
  if (!id) return null;

  const item = (await readManifest()).find(entry => entry.id === id);
  if (!item) return null;

  const bytes = await fs.readFile(path.join(skinDirectory(), `${id}.png`));
  inspectPng(bytes);
  return { bytes, model: item.model };
}
export async function setActiveSkinId(id: string): Promise<string> {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Некорректный идентификатор скина.");
  if (!(await readManifest()).some(item => item.id === id)) throw new Error("Скин не найден.");
  await writeActiveSkin(id);
  return id;
}

function inspectPng(bytes: Buffer) {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE) || bytes.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("Файл не является корректным PNG-изображением.");
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width !== 64 || (height !== 64 && height !== 32)) {
    throw new Error("Размер скина должен быть 64×64 или 64×32 пикселя.");
  }
  return { width, height };
}

export async function listSkins(): Promise<SkinEntry[]> {
  const items = await readManifest();
  const result: SkinEntry[] = [];
  for (const item of items) {
    try {
      const bytes = await fs.readFile(path.join(skinDirectory(), `${item.id}.png`));
      inspectPng(bytes);
      result.push({ ...item, dataUrl: `data:image/png;base64,${bytes.toString("base64")}` });
    } catch { /* Повреждённые или отсутствующие файлы не показываем. */ }
  }
  return result;
}

export async function importSkin(): Promise<SkinEntry | null> {
  const choice = await dialog.showOpenDialog({
    title: "Выбери PNG-скин Minecraft",
    properties: ["openFile"],
    filters: [{ name: "PNG skin", extensions: ["png"] }]
  });
  if (choice.canceled || !choice.filePaths[0]) return null;
  const source = choice.filePaths[0];
  const stat = await fs.stat(source);
  if (!stat.isFile() || stat.size > MAX_SKIN_BYTES) throw new Error("Размер PNG-скина не должен превышать 2 МБ.");
  const bytes = await fs.readFile(source);
  const dimensions = inspectPng(bytes);
  await fs.mkdir(skinDirectory(), { recursive: true });
  const id = randomUUID();
  const destination = path.join(skinDirectory(), `${id}.png`);
  await fs.writeFile(destination, bytes, { flag: "wx", mode: 0o600 });
  const current = await readManifest();
  const item: StoredSkin = {
    id,
    name: path.basename(source, path.extname(source)).slice(0, 64) || "Мой скин",
    model: "classic",
    ...dimensions,
    createdAt: new Date().toISOString()
  };
  try {
    await writeManifest([...current, item]);
    await writeActiveSkin(id);
  } catch (error) {
    await fs.rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
  return { ...item, dataUrl: `data:image/png;base64,${bytes.toString("base64")}` };
}

export async function updateSkinModel(id: string, model: SkinModel): Promise<SkinEntry[]> {
  if (!/^[a-f0-9-]{36}$/i.test(id) || (model !== "classic" && model !== "slim")) {
    throw new Error("Некорректные параметры скина.");
  }
  const items = await readManifest();
  const index = items.findIndex(item => item.id === id);
  if (index < 0) throw new Error("Скин не найден.");
  items[index] = { ...items[index], model };
  await writeManifest(items);
  return listSkins();
}

export async function deleteSkin(id: string): Promise<SkinEntry[]> {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Некорректный идентификатор скина.");
  const items = await readManifest();
  if (!items.some(item => item.id === id)) throw new Error("Скин не найден.");
  const wasActive = await getActiveSkinId() === id;
  await fs.rm(path.join(skinDirectory(), `${id}.png`), { force: true });
  await writeManifest(items.filter(item => item.id !== id));
  if (wasActive) await writeActiveSkin(null);
  return listSkins();
}
