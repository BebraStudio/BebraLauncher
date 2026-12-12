import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";

const API = "https://api.modrinth.com/v2";
const USER_AGENT = "BebraLauncher/0.7.0 (https://github.com/BebraStudio/BebraLauncher)";
const MANIFEST = ".bebra-mods.json";

export type ModrinthLoader = "fabric" | "forge" | "neoforge";
export type ModrinthHit = {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  iconUrl?: string;
};

export type InstalledMod = {
  projectId: string;
  title: string;
  fileName: string;
  versionId: string;
  versionNumber: string;
  installedAt: string;
};

async function api<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "User-Agent": USER_AGENT, "Accept": "application/json" } });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Modrinth вернул ошибку ${response.status}: ${body.slice(0, 240)}`);
  }
  return response.json() as Promise<T>;
}

function encodeJson(value: unknown) {
  return encodeURIComponent(JSON.stringify(value));
}

export async function searchModrinth(query: string, gameVersion: string, loader: ModrinthLoader): Promise<ModrinthHit[]> {
  const cleanQuery = String(query || "").trim().slice(0, 100);
  const facets = [["project_type:mod"], [`versions:${gameVersion}`], [`categories:${loader}`]];
  const url = `${API}/search?query=${encodeURIComponent(cleanQuery)}&limit=30&index=relevance&facets=${encodeJson(facets)}`;
  const data = await api<{ hits?: Array<any> }>(url);
  return (data.hits || []).map(hit => ({
    projectId: String(hit.project_id),
    slug: String(hit.slug || ""),
    title: String(hit.title || "Без названия"),
    description: String(hit.description || ""),
    author: String(hit.author || "Неизвестный автор"),
    downloads: Number(hit.downloads || 0),
    ...(typeof hit.icon_url === "string" && /^https:\/\//i.test(hit.icon_url) ? { iconUrl: hit.icon_url } : {})
  })).filter(hit => /^[a-zA-Z0-9]{8,64}$/.test(hit.projectId));
}

type ModrinthFile = { url: string; filename: string; primary?: boolean; hashes?: { sha1?: string; sha512?: string } };
type ModrinthVersion = {
  id: string;
  version_number: string;
  files: ModrinthFile[];
  dependencies?: Array<{ version_id?: string | null; project_id?: string | null; dependency_type: string }>;
};
type DownloadItem = { projectId: string; title: string; version: ModrinthVersion; file: ModrinthFile; tempPath: string };

export type ModrinthVersionOption = {
  id: string;
  versionNumber: string;
  name: string;
  datePublished: string;
  versionType: string;
};

export async function listModrinthVersions(projectId: string, gameVersion: string, loader: ModrinthLoader): Promise<ModrinthVersionOption[]> {
  if (!/^[a-zA-Z0-9]{8,64}$/.test(projectId)) throw new Error("Некорректный идентификатор проекта Modrinth.");
  const versions = await getCompatibleVersions(projectId, gameVersion, loader);
  return versions.filter(version => Array.isArray(version.files) && version.files.some(file => /^.+\\.jar$/i.test(file.filename)))
    .map(version => ({
      id: version.id,
      versionNumber: version.version_number,
      name: String((version as any).name || version.version_number),
      datePublished: String((version as any).date_published || ""),
      versionType: String((version as any).version_type || "release")
    }));
}


async function readManifest(modsDirectory: string): Promise<InstalledMod[]> {
  try {
    const raw = JSON.parse(await fs.readFile(path.join(modsDirectory, MANIFEST), "utf8"));
    if (!Array.isArray(raw)) return [];
    return raw.filter((item: any) => item && typeof item.projectId === "string" && typeof item.fileName === "string" &&
      path.basename(item.fileName) === item.fileName && typeof item.versionId === "string");
  } catch (error: any) {
    if (error?.code === "ENOENT") return [];
    throw new Error("Манифест установленных модов повреждён. Файлы в папке mods не изменены; проверь .bebra-mods.json вручную.");
  }
}

export async function listInstalledMods(profileDirectory: string): Promise<InstalledMod[]> {
  const modsDirectory = path.join(profileDirectory, "mods");
  await fs.mkdir(modsDirectory, { recursive: true });
  return readManifest(modsDirectory);
}

async function getCompatibleVersions(projectId: string, gameVersion: string, loader: ModrinthLoader): Promise<ModrinthVersion[]> {
  const url = `${API}/project/${encodeURIComponent(projectId)}/version?game_versions=${encodeJson([gameVersion])}&loaders=${encodeJson([loader])}`;
  return api<ModrinthVersion[]>(url);
}

async function resolveVersion(versionId: string): Promise<ModrinthVersion> {
  return api<ModrinthVersion>(`${API}/version/${encodeURIComponent(versionId)}`);
}

async function projectTitle(projectId: string): Promise<string> {
  const project = await api<{ title?: string }>(`${API}/project/${encodeURIComponent(projectId)}`);
  return String(project.title || projectId);
}

async function downloadAndVerify(file: ModrinthFile, destination: string) {
  if (!/^https:\/\//i.test(file.url)) throw new Error("Modrinth вернул небезопасный адрес файла.");
  const response = await fetch(file.url, { signal: AbortSignal.timeout(120_000), headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) throw new Error(`Не удалось скачать мод (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 300 * 1024 * 1024) throw new Error("Размер файла мода недопустим (максимум 300 МБ).");
  const expected = file.hashes?.sha512 || file.hashes?.sha1;
  if (!expected) throw new Error("Modrinth не предоставил хэш файла. Для безопасности загрузка отменена.");
  if (expected) {
    const algorithm = file.hashes?.sha512 ? "sha512" : "sha1";
    const actual = createHash(algorithm).update(bytes).digest("hex");
    if (actual.toLowerCase() !== expected.toLowerCase()) throw new Error(`Проверка ${algorithm.toUpperCase()} не пройдена для ${file.filename}.`);
  }
  await fs.writeFile(destination, bytes, { flag: "wx" });
}

export async function installModrinthProject(
  profileDirectory: string,
  projectId: string,
  gameVersion: string,
  loader: ModrinthLoader,
  selectedVersionId?: string
): Promise<{ installed: InstalledMod[]; added: number }> {
  if (!/^[a-zA-Z0-9]{8,64}$/.test(projectId)) throw new Error("Некорректный идентификатор проекта Modrinth.");
  const modsDirectory = path.join(profileDirectory, "mods");
  await fs.mkdir(modsDirectory, { recursive: true });
  const existing = await readManifest(modsDirectory);
  if (existing.some(item => item.projectId === projectId)) throw new Error("Этот мод уже установлен через BebraLauncher.");

  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "bebra-modrinth-"));
  const staged: DownloadItem[] = [];
  const movedFiles: string[] = [];
  const visited = new Set<string>();
  const resolveProject = async (id: string, preferredVersionId?: string | null, titleHint?: string): Promise<void> => {
    if (visited.has(id)) return;
    if (visited.size >= 40) throw new Error("У мода слишком много обязательных зависимостей. Установка остановлена.");
    visited.add(id);
    if (existing.some(item => item.projectId === id)) return;
    let version: ModrinthVersion;
    if (preferredVersionId) {
      version = await resolveVersion(preferredVersionId);
    } else {
      const compatible = await getCompatibleVersions(id, gameVersion, loader);
      version = compatible.find(item => item.files?.length) || compatible[0];
      if (!version) throw new Error(`Не найдена совместимая версия обязательной зависимости ${id} для Minecraft ${gameVersion} / ${loader}.`);
    }
    const file = version.files?.find(item => item.primary) || version.files?.[0];
    if (!file || typeof file.filename !== "string" || path.basename(file.filename) !== file.filename || !/\.jar$/i.test(file.filename)) {
      throw new Error(`У мода ${titleHint || id} не найден подходящий JAR-файл.`);
    }
    const tempPath = path.join(tempDirectory, `${staged.length}-${randomUUID()}.jar`);
    await downloadAndVerify(file, tempPath);
    staged.push({ projectId: id, title: titleHint || await projectTitle(id), version, file, tempPath });
    for (const dependency of version.dependencies || []) {
      if (dependency.dependency_type !== "required") continue;
      if (dependency.version_id) {
        const depVersion = await resolveVersion(dependency.version_id);
        const depProjectId = (depVersion as any).project_id;
        if (typeof depProjectId === "string") await resolveProject(depProjectId, dependency.version_id);
      } else if (dependency.project_id) {
        await resolveProject(dependency.project_id);
      }
    }
  };

  try {
    if (selectedVersionId) {
      const compatible = await getCompatibleVersions(projectId, gameVersion, loader);
      if (!compatible.some(version => version.id === selectedVersionId)) throw new Error("Выбранная версия не совместима с этой сборкой.");
    }
    await resolveProject(projectId, selectedVersionId);
    const plannedNames = new Set<string>();
    for (const item of staged) {
      const name = item.file.filename.toLowerCase();
      if (plannedNames.has(name)) throw new Error(`Несколько зависимостей используют одинаковое имя файла: ${item.file.filename}.`);
      plannedNames.add(name);
      const destination = path.join(modsDirectory, item.file.filename);
      const stat = await fs.lstat(destination).catch(() => null);
      if (stat) throw new Error(`Файл ${item.file.filename} уже существует в папке mods. BebraLauncher не будет его перезаписывать.`);
    }

    const installedNow: InstalledMod[] = [];
    for (const item of staged) {
      const destination = path.join(modsDirectory, item.file.filename);
      await fs.rename(item.tempPath, destination);
      movedFiles.push(destination);
      installedNow.push({
        projectId: item.projectId,
        title: item.title,
        fileName: item.file.filename,
        versionId: item.version.id,
        versionNumber: item.version.version_number,
        installedAt: new Date().toISOString()
      });
    }
    const next = [...existing, ...installedNow];
    const manifestPath = path.join(modsDirectory, MANIFEST);
    const manifestTemp = `${manifestPath}.tmp-${randomUUID()}`;
    await fs.writeFile(manifestTemp, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
    await fs.rename(manifestTemp, manifestPath);
    return { installed: next, added: installedNow.length };
  } catch (error) {
    for (const filePath of movedFiles) {
      await fs.rm(filePath, { force: true }).catch(() => undefined);
    }
    throw error;
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function removeInstalledMod(profileDirectory: string, projectId: string): Promise<InstalledMod[]> {
  const modsDirectory = path.join(profileDirectory, "mods");
  const installed = await readManifest(modsDirectory);
  const target = installed.find(item => item.projectId === projectId);
  if (!target) throw new Error("Этот мод не найден в списке установленных BebraLauncher модов.");
  const filePath = path.join(modsDirectory, target.fileName);
  const stat = await fs.lstat(filePath).catch(() => null);
  if (stat?.isFile() && !stat.isSymbolicLink()) await fs.rm(filePath);
  const next = installed.filter(item => item.projectId !== projectId);
  const manifestPath = path.join(modsDirectory, MANIFEST);
  const temp = `${manifestPath}.tmp-${randomUUID()}`;
  await fs.writeFile(temp, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temp, manifestPath);
  return next;
}
