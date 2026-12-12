import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";

export type CurseForgeLoader = "fabric" | "forge" | "neoforge";
const GAME_ID = 432;
const MOD_CLASS_ID = 6;
const MANIFEST = ".bebra-curseforge-mods.json";
const API = "https://api.curseforge.com/v1";
const MAX_FILE_SIZE = 300 * 1024 * 1024;

type ApiEnvelope<T> = { data: T; pagination?: { totalCount?: number } };
type CurseForgeFile = {
  id: number; modId: number; displayName?: string; fileName: string;
  fileDate?: string; fileLength?: number; downloadCount?: number;
  downloadUrl?: string | null; isAvailable?: boolean;
  hashes?: Array<{ value: string; algo: number }>;
  gameVersions?: string[]; releaseType?: number;
};
type CurseForgeMod = {
  id: number; name: string; slug: string; summary?: string; downloadCount?: number;
  authors?: Array<{ name: string }>;
  logo?: { thumbnailUrl?: string; url?: string } | null;
  links?: { websiteUrl?: string };
};

export type CurseForgeSearchHit = {
  projectId: string; slug: string; title: string; description: string;
  author: string; downloads: number; iconUrl?: string; websiteUrl?: string;
};
export type CurseForgeVersionOption = {
  id: string; displayName: string; fileName: string; date: string;
  downloads: number; releaseType: "release" | "beta" | "alpha";
};

type InstalledCurseForgeMod = {
  projectId: string; title: string; fileId: string; fileName: string;
  versionName: string; installedAt: string;
};

function loaderType(loader: CurseForgeLoader): number {
  return loader === "forge" ? 1 : loader === "fabric" ? 4 : 6;
}

async function apiRequest<T>(apiKey: string, endpoint: string): Promise<T> {
  const response = await fetch(`${API}${endpoint}`, {
    headers: { accept: "application/json", "x-api-key": apiKey },
    signal: AbortSignal.timeout(30_000)
  });
  if (!response.ok) {
    if (response.status === 403) throw new Error("CurseForge отклонил API-ключ (403). Проверь доступ ключа к Minecraft.");
    if (response.status === 404) throw new Error("Объект CurseForge не найден (404).");
    if (response.status === 429) throw new Error("CurseForge временно ограничил запросы. Попробуй позже.");
    throw new Error(`Ошибка CurseForge API: HTTP ${response.status}.`);
  }
  const body = await response.json() as ApiEnvelope<T>;
  return body.data;
}

function safeModId(value: string): number {
  if (!/^\d{1,12}$/.test(value)) throw new Error("Некорректный идентификатор мода CurseForge.");
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Некорректный идентификатор мода CurseForge.");
  return id;
}

export async function verifyCurseForgeApiKey(apiKey: string): Promise<void> {
  const game = await apiRequest<{ id: number; name: string }>(apiKey, `/games/${GAME_ID}`);
  if (game.id !== GAME_ID) throw new Error("API-ключ не имеет доступа к Minecraft в CurseForge.");
}

export async function searchCurseForge(apiKey: string, query: string, gameVersion: string, loader: CurseForgeLoader): Promise<CurseForgeSearchHit[]> {
  const params = new URLSearchParams({
    gameId: String(GAME_ID), classId: String(MOD_CLASS_ID),
    gameVersion, modLoaderType: String(loaderType(loader)),
    searchFilter: query.slice(0, 100), sortField: "2", sortOrder: "desc",
    index: "0", pageSize: "30"
  });
  const mods = await apiRequest<CurseForgeMod[]>(apiKey, `/mods/search?${params.toString()}`);
  return mods.map(mod => ({
    projectId: String(mod.id), slug: mod.slug, title: mod.name,
    description: mod.summary || "Описание отсутствует.",
    author: mod.authors?.[0]?.name || "Неизвестен",
    downloads: Number(mod.downloadCount || 0),
    ...(mod.logo?.thumbnailUrl || mod.logo?.url ? { iconUrl: mod.logo.thumbnailUrl || mod.logo.url } : {}),
    ...(mod.links?.websiteUrl ? { websiteUrl: mod.links.websiteUrl } : {})
  }));
}

export async function listCurseForgeVersions(apiKey: string, projectId: string, gameVersion: string, loader: CurseForgeLoader): Promise<CurseForgeVersionOption[]> {
  const modId = safeModId(projectId);
  const params = new URLSearchParams({
    gameVersion, modLoaderType: String(loaderType(loader)), index: "0", pageSize: "50"
  });
  const files = await apiRequest<CurseForgeFile[]>(apiKey, `/mods/${modId}/files?${params.toString()}`);
  return files.filter(file => file.isAvailable !== false && /^.+\.jar$/i.test(file.fileName) &&
    Array.isArray(file.gameVersions) && file.gameVersions.includes(gameVersion))
    .map(file => ({
      id: String(file.id), displayName: file.displayName || file.fileName,
      fileName: file.fileName, date: file.fileDate || "",
      downloads: Number(file.downloadCount || 0),
      releaseType: file.releaseType === 3 ? "alpha" : file.releaseType === 2 ? "beta" : "release"
    }));
}

async function readManifest(modsDirectory: string): Promise<InstalledCurseForgeMod[]> {
  try {
    const value: unknown = JSON.parse(await fs.readFile(path.join(modsDirectory, MANIFEST), "utf8"));
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is InstalledCurseForgeMod => Boolean(item &&
      typeof item.projectId === "string" && /^\d+$/.test(item.projectId) &&
      typeof item.title === "string" && typeof item.fileId === "string" &&
      typeof item.fileName === "string" && path.basename(item.fileName) === item.fileName &&
      typeof item.versionName === "string" && typeof item.installedAt === "string"));
  } catch { return []; }
}

async function writeManifest(modsDirectory: string, items: InstalledCurseForgeMod[]) {
  const file = path.join(modsDirectory, MANIFEST);
  const temporary = `${file}.tmp-${randomUUID()}`;
  await fs.writeFile(temporary, JSON.stringify(items, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, file);
}

export async function listInstalledCurseForgeMods(profileDirectory: string) {
  return readManifest(path.join(profileDirectory, "mods"));
}

export async function installCurseForgeFile(
  apiKey: string, profileDirectory: string, projectId: string, fileId: string,
  gameVersion: string, loader: CurseForgeLoader
) {
  const modId = safeModId(projectId);
  if (!/^\d{1,12}$/.test(fileId)) throw new Error("Некорректный идентификатор файла CurseForge.");
  const numericFileId = Number(fileId);
  if (!Number.isSafeInteger(numericFileId) || numericFileId <= 0) throw new Error("Некорректный идентификатор файла CurseForge.");
  const versions = await listCurseForgeVersions(apiKey, projectId, gameVersion, loader);
  const selected = versions.find(item => item.id === fileId);
  if (!selected) throw new Error("Выбранный файл не подходит для этой версии Minecraft или загрузчика.");

  const file = await apiRequest<CurseForgeFile>(apiKey, `/mods/${modId}/files/${numericFileId}`);
  const mod = await apiRequest<CurseForgeMod>(apiKey, `/mods/${modId}`);
  if (file.modId !== modId || file.id !== numericFileId || file.isAvailable === false ||
      path.basename(file.fileName) !== file.fileName || !/^.+\.jar$/i.test(file.fileName)) {
    throw new Error("CurseForge вернул неподходящий файл. Установка отменена.");
  }
  if (!Array.isArray(file.gameVersions) || !file.gameVersions.includes(gameVersion)) {
    throw new Error("Файл не совместим с выбранной версией Minecraft.");
  }
  const sha1 = file.hashes?.find(hash => hash.algo === 1)?.value;
  if (!sha1 || !/^[a-f0-9]{40}$/i.test(sha1)) throw new Error("У файла отсутствует корректная SHA-1 контрольная сумма.");

  const downloadUrl = await apiRequest<string>(apiKey, `/mods/${modId}/files/${numericFileId}/download-url`);
  const parsedUrl = new URL(downloadUrl);
  if (parsedUrl.protocol !== "https:") throw new Error("CurseForge вернул небезопасную ссылку. Установка отменена.");

  const modsDirectory = path.join(profileDirectory, "mods");
  await fs.mkdir(modsDirectory, { recursive: true });
  const existing = await readManifest(modsDirectory);
  if (existing.some(item => item.projectId === projectId)) throw new Error("Этот мод уже установлен через каталог CurseForge.");
  const destination = path.join(modsDirectory, file.fileName);
  if (await fs.lstat(destination).catch(() => null)) {
    throw new Error(`Файл ${file.fileName} уже существует. BebraLauncher не будет его перезаписывать.`);
  }

  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "bebra-curseforge-"));
  const tempFile = path.join(tempDirectory, "download.jar");
  try {
    const response = await fetch(downloadUrl, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`Не удалось скачать мод (HTTP ${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_FILE_SIZE) throw new Error("Размер файла превышает лимит 300 МБ или файл пустой.");
    const actualHash = createHash("sha1").update(bytes).digest("hex");
    if (actualHash.toLowerCase() !== sha1.toLowerCase()) throw new Error("SHA-1 файла не совпадает с CurseForge. Файл не установлен.");
    await fs.writeFile(tempFile, bytes, { flag: "wx" });
    await fs.rename(tempFile, destination);
    const installed: InstalledCurseForgeMod = {
      projectId, title: mod.name || `CurseForge mod ${projectId}`,
      fileId, fileName: file.fileName, versionName: selected.displayName,
      installedAt: new Date().toISOString()
    };
    try { await writeManifest(modsDirectory, [...existing, installed]); }
    catch (error) { await fs.rm(destination, { force: true }).catch(() => undefined); throw error; }
    return { installed: [...existing, installed] };
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function removeCurseForgeMod(profileDirectory: string, projectId: string) {
  const modsDirectory = path.join(profileDirectory, "mods");
  const existing = await readManifest(modsDirectory);
  const target = existing.find(item => item.projectId === projectId);
  if (!target) throw new Error("Мод не найден в списке установленных через CurseForge.");
  const filePath = path.join(modsDirectory, target.fileName);
  const stat = await fs.lstat(filePath).catch(() => null);
  if (stat?.isSymbolicLink() || stat && !stat.isFile()) throw new Error("Файл мода изменён или имеет неожиданный тип. Удаление отменено.");
  if (stat) await fs.rm(filePath);
  const next = existing.filter(item => item.projectId !== projectId);
  await writeManifest(modsDirectory, next);
  return next;
}
