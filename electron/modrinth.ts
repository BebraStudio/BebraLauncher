import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";

const API = "https://api.modrinth.com/v2";
const USER_AGENT = "BebraLauncher/1.0.0 (https://github.com/BebraStudio/BebraLauncher)";
const MANIFEST = ".bebra-mods.json";

export type ModrinthLoader = "fabric" | "forge" | "neoforge" | "quilt";
export type ModrinthHit = {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  iconUrl?: string;
};

export type ModrinthProjectDetails = {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  body: string;
  author: string;
  downloads: number;
  followers: number;
  iconUrl?: string;
  gallery: Array<{ url: string; title?: string; description?: string }>;
  categories: string[];
  gameVersions: string[];
  loaders: string[];
  license?: string;
  sourceUrl?: string;
  issuesUrl?: string;
  wikiUrl?: string;
  clientSide?: string;
  serverSide?: string;
  publishedAt?: string;
  updatedAt?: string;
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

export async function searchModrinth(
  query: string,
  gameVersion: string,
  loader: ModrinthLoader,
  sort: "downloads" | "follows" | "updated" | "relevance" = "downloads",
  category?: string
): Promise<ModrinthHit[]> {
  const cleanQuery = String(query || "").trim().slice(0, 100);
  const facets = [["project_type:mod"], [`versions:${gameVersion}`], [`categories:${loader}`]];
  if (category) facets.push([`categories:${category}`]);
  const safeSort = ["downloads", "follows", "updated", "relevance"].includes(sort) ? sort : "downloads";
  const url = `${API}/search?query=${encodeURIComponent(cleanQuery)}&limit=30&index=${safeSort}&facets=${encodeJson(facets)}`;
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

export async function getModrinthProjectDetails(projectId: string): Promise<ModrinthProjectDetails> {
  if (!/^[a-zA-Z0-9]{8,64}$/.test(projectId)) throw new Error("Некорректный идентификатор проекта Modrinth.");
  const project = await api<any>(`${API}/project/${encodeURIComponent(projectId)}`);
  const safeUrl = (value: unknown) => {
    if (typeof value !== "string") return undefined;
    try { const url = new URL(value); return url.protocol === "https:" ? url.toString() : undefined; }
    catch { return undefined; }
  };
  const gallery = Array.isArray(project.gallery) ? project.gallery.slice(0, 12).flatMap((item: any) => {
    const url = safeUrl(item?.url);
    return url ? [{ url, ...(typeof item.title === "string" ? { title: item.title.slice(0, 160) } : {}), ...(typeof item.description === "string" ? { description: item.description.slice(0, 500) } : {}) }] : [];
  }) : [];
  return {
    projectId: String(project.id),
    slug: String(project.slug || ""),
    title: String(project.title || "Без названия"),
    description: String(project.description || ""),
    body: typeof project.body === "string" ? project.body.slice(0, 100_000) : "",
    author: String(project.team || "Неизвестная команда"),
    downloads: Number(project.downloads || 0),
    followers: Number(project.followers || 0),
    ...(safeUrl(project.icon_url) ? { iconUrl: safeUrl(project.icon_url) } : {}),
    gallery,
    categories: Array.isArray(project.categories) ? project.categories.filter((x: unknown) => typeof x === "string").slice(0, 30) : [],
    gameVersions: Array.isArray(project.game_versions) ? project.game_versions.filter((x: unknown) => typeof x === "string").slice(0, 100) : [],
    loaders: Array.isArray(project.loaders) ? project.loaders.filter((x: unknown) => typeof x === "string").slice(0, 20) : [],
    ...(typeof project.license?.id === "string" ? { license: project.license.id } : {}),
    ...(safeUrl(project.source_url) ? { sourceUrl: safeUrl(project.source_url) } : {}),
    ...(safeUrl(project.issues_url) ? { issuesUrl: safeUrl(project.issues_url) } : {}),
    ...(safeUrl(project.wiki_url) ? { wikiUrl: safeUrl(project.wiki_url) } : {}),
    ...(typeof project.client_side === "string" ? { clientSide: project.client_side } : {}),
    ...(typeof project.server_side === "string" ? { serverSide: project.server_side } : {}),
    ...(typeof project.published === "string" ? { publishedAt: project.published } : {}),
    ...(typeof project.updated === "string" ? { updatedAt: project.updated } : {})
  };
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
  return versions.filter(version => Array.isArray(version.files) && version.files.some(file => /^.+\.jar$/i.test(file.filename)))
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

export type ModrinthUpdate = {
  projectId: string;
  title: string;
  currentVersion: string;
  latestVersion: string;
  latestVersionId: string;
};

export async function checkModrinthUpdates(profileDirectory: string, gameVersion: string, loader: ModrinthLoader): Promise<ModrinthUpdate[]> {
  const installed = await listInstalledMods(profileDirectory);
  const updates: ModrinthUpdate[] = [];
  for (const mod of installed) {
    const versions = await getCompatibleVersions(mod.projectId, gameVersion, loader);
    const latest = versions.find(version => version.files?.some(file => /^.+\.jar$/i.test(file.filename)));
    if (latest && latest.id !== mod.versionId) {
      updates.push({
        projectId: mod.projectId,
        title: mod.title,
        currentVersion: mod.versionNumber,
        latestVersion: latest.version_number,
        latestVersionId: latest.id
      });
    }
  }
  return updates;
}

export async function updateInstalledMod(
  profileDirectory: string,
  projectId: string,
  gameVersion: string,
  loader: ModrinthLoader,
  versionId: string
): Promise<InstalledMod[]> {
  const modsDirectory = path.join(profileDirectory, "mods");
  const installed = await readManifest(modsDirectory);
  const current = installed.find(item => item.projectId === projectId);
  if (!current) throw new Error("Мод не найден в манифесте BebraLauncher.");
  const compatible = await getCompatibleVersions(projectId, gameVersion, loader);
  const version = compatible.find(item => item.id === versionId);
  if (!version) throw new Error("Обновление больше не доступно или несовместимо с этой сборкой.");
  const file = version.files?.find(item => item.primary) || version.files?.[0];
  if (!file || path.basename(file.filename) !== file.filename || !/\.jar$/i.test(file.filename)) {
    throw new Error("В новой версии не найден корректный JAR-файл.");
  }

  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "bebra-mod-update-"));
  const stagedPath = path.join(tempDirectory, "verified-mod.jar");
  const oldPath = path.join(modsDirectory, current.fileName);
  const newPath = path.join(modsDirectory, file.filename);
  const backupPath = path.join(tempDirectory, "previous-mod.jar");
  let oldMoved = false;
  let newMoved = false;
  try {
    await downloadAndVerify(file, stagedPath);
    if (path.resolve(oldPath) !== path.resolve(newPath)) {
      const collision = await fs.lstat(newPath).catch(() => null);
      if (collision) throw new Error("Новый файл совпадает с уже существующим JAR. Ничего не заменено.");
    }
    const oldStat = await fs.lstat(oldPath).catch(() => null);
    if (oldStat?.isFile() && !oldStat.isSymbolicLink()) {
      await fs.rename(oldPath, backupPath);
      oldMoved = true;
    } else {
      throw new Error("Старый файл мода не найден. Обновление отменено.");
    }
    await fs.rename(stagedPath, newPath);
    newMoved = true;
    const next = installed.map(item => item.projectId === projectId ? {
      ...item,
      fileName: file.filename,
      versionId: version.id,
      versionNumber: version.version_number,
      installedAt: new Date().toISOString()
    } : item);
    const manifestPath = path.join(modsDirectory, MANIFEST);
    const manifestTemp = `${manifestPath}.tmp-${randomUUID()}`;
    await fs.writeFile(manifestTemp, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
    await fs.rename(manifestTemp, manifestPath);
    await fs.rm(backupPath, { force: true });
    return next;
  } catch (error) {
    if (newMoved) await fs.rm(newPath, { force: true }).catch(() => undefined);
    if (oldMoved) await fs.rename(backupPath, oldPath).catch(() => undefined);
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
