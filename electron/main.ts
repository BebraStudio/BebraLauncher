import { app, BrowserWindow, ipcMain, dialog, shell, type IpcMainInvokeEvent } from "electron";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID, createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { Client, Authenticator } from "minecraft-launcher-core";
import { autoUpdater } from "electron-updater";
import { searchModrinth, getModrinthProjectDetails, installModrinthProject, listInstalledMods, removeInstalledMod, listModrinthVersions, checkModrinthUpdates, updateInstalledMod, type ModrinthLoader } from "./modrinth";
import { listSkins, importSkin, updateSkinModel, deleteSkin, getActiveSkinId, setActiveSkinId, getActiveSkinForLaunch } from "./skins";

let mainWindow: BrowserWindow | null = null;
type GameSession = {
  id: string;
  nickname: string;
  profileName: string;
  client: InstanceType<typeof Client>;
  process: ChildProcessWithoutNullStreams | null;
  finished: boolean;
};
const gameSessions = new Map<string, GameSession>();
const execFileAsync = promisify(execFile);

type LauncherSettings = {
  minecraftDirectory?: string;
  javaPath?: string;
  minRam?: number;
  maxRam?: number;
};

type GameProfile = {
  id: string;
  name: string;
  version: string;
  loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown";
  loaderVersion?: string;
  loaderProfileId?: string;
  directory: string;
  createdAt: string;
};

type RuntimeSettings = {
  javaPath: string;
  javaVersion: string;
  minRam: number;
  maxRam: number;
  totalRam: number;
};

const LOG_DIRECTORY = () => path.join(app.getPath("userData"), "logs");
const LOG_FILE = () => path.join(LOG_DIRECTORY(), "launcher.log");
const MAX_LOG_SIZE = 2 * 1024 * 1024;
let logQueue: Promise<void> = Promise.resolve();

function writeLog(level: "INFO" | "WARN" | "ERROR", message: string) {
  const line = `[${new Date().toISOString()}] [${level}] ${message.replace(/[\r\n]+/g, " ")}\n`;
  logQueue = logQueue.then(async () => {
    await fs.mkdir(LOG_DIRECTORY(), { recursive: true });
    try {
      const stat = await fs.stat(LOG_FILE());
      if (stat.size >= MAX_LOG_SIZE) {
        const previous = await fs.readFile(LOG_FILE(), "utf8").catch(() => "");
        await fs.writeFile(LOG_FILE(), previous.slice(-Math.floor(MAX_LOG_SIZE / 2)), "utf8");
      }
    } catch { /* Файл будет создан appendFile. */ }
    await fs.appendFile(LOG_FILE(), line, "utf8");
  }).catch(error => { console.error("Не удалось записать лог:", error); });
}

function send(channel: string, payload: unknown) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function defaultMinecraftDirectory() {
  return path.join(app.getPath("appData"), ".minecraft");
}

async function readSettings(): Promise<LauncherSettings> {
  try {
    const raw: unknown = JSON.parse(await fs.readFile(path.join(app.getPath("userData"), "settings.json"), "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const value = raw as Record<string, unknown>;
    return {
      ...(typeof value.minecraftDirectory === "string" ? { minecraftDirectory: value.minecraftDirectory } : {}),
      ...(typeof value.javaPath === "string" ? { javaPath: value.javaPath } : {}),
      ...(Number.isInteger(value.minRam) ? { minRam: Number(value.minRam) } : {}),
      ...(Number.isInteger(value.maxRam) ? { maxRam: Number(value.maxRam) } : {})
    };
  } catch {
    return {};
  }
}

async function writeSettings(settings: LauncherSettings) {
  const file = path.join(app.getPath("userData"), "settings.json");
  const temporary = `${file}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(temporary, JSON.stringify(settings, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, file);
}

function assertTrustedSender(event: IpcMainInvokeEvent) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error("Отклонён недоверенный IPC-вызов.");
  }
}

function publishGameSessions() {
  send("minecraft:sessions", Array.from(gameSessions.values())
    .filter(session => !session.finished)
    .map(session => ({ id: session.id, nickname: session.nickname, profileName: session.profileName, status: session.process ? "running" : "starting" })));
}

function finishGame(sessionId: string, code: number | null, reason: string) {
  const session = gameSessions.get(sessionId);
  if (!session || session.finished) return;
  session.finished = true;
  gameSessions.delete(sessionId);
  const message = code === 0
    ? `Minecraft (${session.nickname}) завершил работу.`
    : `Minecraft (${session.nickname}) завершил работу (${reason}, код ${code ?? "неизвестен"}).`;
  writeLog(code === 0 ? "INFO" : "WARN", message);
  publishGameSessions();
  send("minecraft:status", { status: "closed", message, sessionId });
}

const totalRamGb = () => Math.max(1, Math.floor(os.totalmem() / (1024 ** 3)));

function javawFromPath(candidate: string) {
  if (process.platform !== "win32") return candidate;
  const parsed = path.parse(candidate);
  if (parsed.base.toLowerCase() === "java.exe") return path.join(parsed.dir, "javaw.exe");
  return candidate;
}

async function inspectJava(candidate: string) {
  if (!path.isAbsolute(candidate)) throw new Error("Путь к Java должен быть абсолютным.");
  const candidateName = path.basename(candidate).toLowerCase();
  const allowedNames = process.platform === "win32" ? ["java.exe", "javaw.exe"] : ["java"];
  if (!allowedNames.includes(candidateName)) {
    throw new Error("Можно выбирать только java.exe или javaw.exe из установленной Java.");
  }
  const normalized = javawFromPath(candidate);
  const stat = await fs.stat(normalized).catch(() => null);
  if (!stat?.isFile()) throw new Error("Не найден javaw.exe. Выбери java.exe или javaw.exe из папки bin установленной Java.");
  // javaw.exe не показывает консольный вывод, поэтому версию читаем через соседний java.exe.
  const parsed = path.parse(normalized);
  const versionExecutable = process.platform === "win32" && parsed.base.toLowerCase() === "javaw.exe"
    ? path.join(parsed.dir, "java.exe")
    : normalized;
  try {
    const result = await execFileAsync(versionExecutable, ["-version"], { windowsHide: true, timeout: 8000 });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`;
    const match = output.match(/version \"?([^\"\s]+)\"?/i);
    return { path: normalized, version: match?.[1] || "Версия не определена" };
  } catch (error: any) {
    const output = `${error?.stdout || ""}\n${error?.stderr || ""}`;
    const match = output.match(/version \"?([^\"\s]+)\"?/i);
    if (match) return { path: normalized, version: match[1] };
    throw new Error("Не удалось проверить Java. Убедись, что выбран корректный java.exe/javaw.exe.");
  }
}

async function findJavaPath() {
  const candidates: string[] = [];
  if (process.env.JAVA_HOME) candidates.push(path.join(process.env.JAVA_HOME, "bin", process.platform === "win32" ? "javaw.exe" : "java"));
  if (process.platform === "win32") {
    for (const base of ["C:\\Program Files\\Java", "C:\\Program Files\\Eclipse Adoptium", "C:\\Program Files\\Microsoft\\jdk"]) {
      const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
      for (const entry of entries.filter(item => item.isDirectory())) candidates.push(path.join(base, entry.name, "bin", "javaw.exe"));
    }
    for (const segment of (process.env.PATH || "").split(path.delimiter).filter(Boolean)) candidates.push(path.join(segment, "javaw.exe"));
  } else {
    for (const segment of (process.env.PATH || "").split(path.delimiter).filter(Boolean)) candidates.push(path.join(segment, "java"));
  }
  for (const candidate of candidates) {
    try { return await inspectJava(candidate); } catch { /* Проверяем следующий вариант. */ }
  }
  return null;
}

async function getRuntimeSettings(): Promise<RuntimeSettings> {
  const saved = await readSettings();
  let java = null as { path: string; version: string } | null;
  if (saved.javaPath) {
    try { java = await inspectJava(saved.javaPath); }
    catch { writeLog("WARN", "Сохранённый путь Java недоступен; выполняется автоматический поиск."); }
  }
  if (!java) java = await findJavaPath();
  const totalRam = totalRamGb();
  const maxAllowed = Math.max(1, totalRam - 1);
  const minRam = Math.min(maxAllowed, Math.max(1, Math.floor(saved.minRam ?? 1)));
  const maxRam = Math.min(maxAllowed, Math.max(minRam, Math.floor(saved.maxRam ?? Math.min(4, maxAllowed))));
  return { javaPath: java?.path || "", javaVersion: java?.version || "Java не найдена", minRam, maxRam, totalRam };
}

async function currentMinecraftDirectory() {
  const settings = await readSettings();
  return settings.minecraftDirectory || defaultMinecraftDirectory();
}

const PROFILE_FILE = () => path.join(app.getPath("userData"), "profiles.json");
const INSTANCE_DIRECTORY = () => path.join(app.getPath("userData"), "instances");
let pendingImportSource: string | null = null;

async function readProfiles(): Promise<GameProfile[]> {
  try {
    const raw: unknown = JSON.parse(await fs.readFile(PROFILE_FILE(), "utf8"));
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is GameProfile => Boolean(
      item && typeof item === "object" &&
      typeof item.id === "string" && (item.id === "legacy-vanilla-profile" || /^[a-f0-9-]{20,40}$/i.test(item.id)) &&
      typeof item.name === "string" && typeof item.version === "string" &&
      /^\d+\.\d+(\.\d+)?$/.test(item.version) &&
      typeof item.loader === "string" && ["vanilla", "fabric", "forge", "neoforge", "unknown"].includes(item.loader) &&
      (item.loaderProfileId === undefined || (typeof item.loaderProfileId === "string" && isSafeVersionFolderName(item.loaderProfileId))) && typeof item.directory === "string" &&
      path.isAbsolute(item.directory) &&
      (item.id === "legacy-vanilla-profile" || path.resolve(item.directory) === path.resolve(path.join(INSTANCE_DIRECTORY(), item.id))) &&
      typeof item.createdAt === "string"
    ));
  } catch {
    return [];
  }
}

async function writeProfiles(profiles: GameProfile[]) {
  const file = PROFILE_FILE();
  const temporary = `${file}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(temporary, JSON.stringify(profiles, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, file);
}

async function ensureProfiles(): Promise<GameProfile[]> {
  const profiles = await readProfiles();
  if (profiles.length) return profiles;
  // Мигрируем стартовый профиль на прежнюю .minecraft, не перемещая и не удаляя миры.
  const legacy: GameProfile = {
    id: "legacy-vanilla-profile",
    name: "Чистый Minecraft",
    version: "1.20.4",
    loader: "vanilla",
    directory: await currentMinecraftDirectory(),
    createdAt: new Date().toISOString()
  };
  await writeProfiles([legacy]);
  return [legacy];
}

async function getProfileById(profileId: string): Promise<GameProfile> {
  if (typeof profileId !== "string" || !/^[a-f0-9-]{20,40}$/i.test(profileId) && profileId !== "legacy-vanilla-profile") {
    throw new Error("Некорректный идентификатор сборки.");
  }
  const profiles = await ensureProfiles();
  const profile = profiles.find(item => item.id === profileId);
  if (!profile) throw new Error("Сборка не найдена. Обнови список сборок.");
  return profile;
}

async function syncActiveSkinToProfile(directory: string) {
  const skinDirectory = path.join(directory, "config", "bebraskinmod");
  await fs.mkdir(skinDirectory, { recursive: true });

  const activeSkin = await getActiveSkinForLaunch();
  const skinPath = path.join(skinDirectory, "skin.png");
  const modelPath = path.join(skinDirectory, "model.txt");

  if (!activeSkin) {
    await Promise.all([
      fs.rm(skinPath, { force: true }),
      fs.rm(modelPath, { force: true })
    ]);
    writeLog("INFO", "Активный скин не выбран; файлы Bebra Skin Mod очищены.");
    return;
  }

  const skinTemp = skinPath + ".tmp-" + randomUUID();
  const modelTemp = modelPath + ".tmp-" + randomUUID();
  try {
    await fs.writeFile(skinTemp, activeSkin.bytes, { flag: "wx" });
    await fs.writeFile(modelTemp, activeSkin.model + "\n", { encoding: "utf8", flag: "wx" });
    await fs.rename(skinTemp, skinPath);
    await fs.rename(modelTemp, modelPath);
  } catch (error) {
    await Promise.all([
      fs.rm(skinTemp, { force: true }),
      fs.rm(modelTemp, { force: true })
    ]);
    throw error;
  }

  writeLog("INFO", "Активный скин BebraLauncher синхронизирован с Bebra Skin Mod (модель: " + activeSkin.model + ").");
}
async function prepareProfileFolders(directory: string) {
  for (const folder of ["mods", "config", "resourcepacks", "shaderpacks", "saves", "screenshots"]) {
    await fs.mkdir(path.join(directory, folder), { recursive: true });
  }
}

// Forge/NeoForge installers require a launcher profile file in the target game directory.
// Keep it local to this isolated instance; never read or modify the user's original .minecraft.
async function ensureLauncherProfilesFile(directory: string) {
  await fs.mkdir(directory, { recursive: true });
  const filePath = path.join(directory, "launcher_profiles.json");
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("launcher_profiles.json должен содержать JSON-объект.");
    }
    const profiles = (parsed as { profiles?: unknown }).profiles;
    if (profiles !== undefined && (!profiles || typeof profiles !== "object" || Array.isArray(profiles))) {
      throw new Error("В launcher_profiles.json поле profiles должно быть объектом.");
    }
  } catch (error: any) {
    if (error?.code === "ENOENT") {
      await fs.writeFile(filePath, JSON.stringify({ profiles: {} }, null, 2) + "\n", { flag: "wx" });
      writeLog("INFO", `Создан локальный launcher_profiles.json для изолированной сборки: ${directory}`);
      return;
    }
    throw new Error(`Не удалось проверить launcher_profiles.json в сборке: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function directoryInfo(directory: string) {
  let exists = false;
  let installedVersions: string[] = [];
  try {
    const stat = await fs.stat(directory);
    exists = stat.isDirectory();
    if (exists) {
      const versionsPath = path.join(directory, "versions");
      const entries = await fs.readdir(versionsPath, { withFileTypes: true }).catch(() => []);
      installedVersions = entries
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name)
        .filter(name => /^[\w.-]+$/.test(name))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    }
  } catch {
    exists = false;
  }
  return { path: directory, exists, installedVersions };
}

type ImportVersion = { id: string; gameVersion: string; loader: GameProfile["loader"]; loaderVersion?: string };

function isSafeVersionFolderName(value: string): boolean {
  return value.length > 0 && value.length <= 100 && value !== "." && value !== ".." &&
    !/[\\/\0]/.test(value) && !/^[.]+$/.test(value);
}

async function readVersionMetadata(versionDirectory: string, folderName: string): Promise<any | null> {
  const files = await fs.readdir(versionDirectory, { withFileTypes: true }).catch(() => []);
  const jsonFiles = files.filter(file => file.isFile() && file.name.toLowerCase().endsWith(".json"));
  jsonFiles.sort((a, b) => {
    const aMatch = a.name.toLowerCase() === `${folderName}.json`.toLowerCase() ? 0 : 1;
    const bMatch = b.name.toLowerCase() === `${folderName}.json`.toLowerCase() ? 0 : 1;
    return aMatch - bMatch || a.name.localeCompare(b.name);
  });
  for (const file of jsonFiles) {
    try {
      const value = JSON.parse(await fs.readFile(path.join(versionDirectory, file.name), "utf8"));
      if (value && typeof value === "object" && (value.id || value.inheritsFrom || value.minecraftArguments || value.arguments || value.mainClass)) return value;
    } catch { /* Пропускаем повреждённый JSON. */ }
  }
  return null;
}

function flattenArgumentValues(value: any): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(flattenArgumentValues);
  if (value && typeof value === "object") return flattenArgumentValues(value.values);
  return [];
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 && typeof args[index + 1] === "string" ? args[index + 1] : undefined;
}

function detectVersionLoader(metadata: any, folderName: string): { loader: GameProfile["loader"]; loaderVersion?: string } {
  const libraries = Array.isArray(metadata?.libraries) ? metadata.libraries : [];
  const names = libraries.map((item: any) => String(item?.name || "").toLowerCase());
  const args = flattenArgumentValues(metadata?.arguments?.game);
  const hints = [folderName, String(metadata?.id || ""), String(metadata?.mainClass || ""), ...names, ...args].join(" ").toLowerCase();
  const match = (prefix: string) => names.find((name: string) => name.startsWith(prefix));
  const fabric = match("net.fabricmc:fabric-loader:");
  const neo = match("net.neoforged:neoforge:");
  const forge = match("net.minecraftforge:forge:");
  const neoArg = getFlagValue(args, "--fml.neoForgeVersion");
  const forgeArg = getFlagValue(args, "--fml.forgeVersion");
  const fabricArg = getFlagValue(args, "--fabric.loaderVersion") || getFlagValue(args, "--fabricLoaderVersion");
  if (fabric || fabricArg || /fabricmc\.loader|fabric-loader|[-_]fabric(?:[-_]|$)/i.test(hints)) {
    const version = fabric?.split(":").at(-1) || fabricArg || hints.match(/fabric[-_ ]?(?:loader[-_ ]?)?([\d.]+)/i)?.[1];
    return { loader: "fabric", ...(version ? { loaderVersion: version } : {}) };
  }
  if (neo || neoArg || /net\.neoforged|neoforge|bootstraplauncher/i.test(hints) && /neoForgeVersion/i.test(args.join(" "))) {
    const version = neo?.split(":").at(-1) || neoArg || hints.match(/neoforge[-_ ]?([\d.]+)/i)?.[1];
    return { loader: "neoforge", ...(version ? { loaderVersion: version } : {}) };
  }
  if (forge || forgeArg || /net\.minecraftforge|minecraftforge|[-_]forge(?:[-_]|$)/i.test(hints)) {
    const version = forge?.split(":").at(-1) || forgeArg || hints.match(/forge[-_ ]?([\d.]+(?:-[\w.]+)?)/i)?.[1];
    return { loader: "forge", ...(version ? { loaderVersion: version } : {}) };
  }
  if (metadata?.inheritsFrom && metadata?.mainClass) return { loader: "unknown" };
  return { loader: "vanilla" };
}

async function scanImportVersions(source: string): Promise<ImportVersion[]> {
  const versionsRoot = path.join(source, "versions");
  const entries = await fs.readdir(versionsRoot, { withFileTypes: true }).catch(() => []);
  const found: ImportVersion[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !isSafeVersionFolderName(entry.name)) continue;
    const versionDirectory = path.join(versionsRoot, entry.name);
    const metadata = await readVersionMetadata(versionDirectory, entry.name);
    if (!metadata) continue;
    const args = flattenArgumentValues(metadata?.arguments?.game);
    const loaderInfo = detectVersionLoader(metadata, entry.name);
    const versionSource = String(metadata?.inheritsFrom || metadata?.jar || metadata?.id || entry.name);
    const gameVersion = getFlagValue(args, "--fml.mcVersion")
      || versionSource.match(/\d+\.\d+(?:\.\d+)?/)?.[0]
      || String(metadata?.id || entry.name).match(/\d+\.\d+(?:\.\d+)?/)?.[0];
    if (!gameVersion) continue;
    found.push({ id: entry.name, gameVersion, ...loaderInfo });
  }
  return found.sort((a, b) => b.gameVersion.localeCompare(a.gameVersion, undefined, { numeric: true }) || a.id.localeCompare(b.id));
}

async function resolveInstalledLoaderProfile(profile: GameProfile): Promise<string> {
  if (profile.loader === "vanilla") return profile.version;
  if (profile.loader === "unknown") throw new Error(`Не удалось определить загрузчик сборки «${profile.name}». Импортируй её заново или проверь метаданные версии.`);
  if (profile.loaderProfileId && isSafeVersionFolderName(profile.loaderProfileId)) {
    const metadataPath = path.join(profile.directory, "versions", profile.loaderProfileId);
    const metadata = await readVersionMetadata(metadataPath, profile.loaderProfileId);
    if (metadata) return profile.loaderProfileId;
  }
  const installed = await scanImportVersions(profile.directory);
  const matches = installed.filter(item => item.loader === profile.loader && item.gameVersion === profile.version &&
    (!profile.loaderVersion || !item.loaderVersion || item.loaderVersion === profile.loaderVersion));
  if (!matches.length) {
    throw new Error(`В папке сборки «${profile.name}» не найдены метаданные ${profile.loader} для Minecraft ${profile.version}. Переустанови загрузчик в этой сборке.`);
  }
  // Если установлено несколько подходящих профилей, выбираем наиболее точное совпадение по версии загрузчика.
  const exact = profile.loaderVersion ? matches.find(item => item.loaderVersion === profile.loaderVersion) : undefined;
  return (exact || matches[0]).id;
}


function isJvmRuleAllowed(rules: unknown): boolean {
  if (!Array.isArray(rules) || rules.length === 0) return true;
  let allowed = false;
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") continue;
    const item = rule as { action?: string; os?: { name?: string; arch?: string; version?: string } };
    const osRule = item.os;
    if (osRule?.name) {
      const currentOs = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "osx" : "linux";
      if (osRule.name !== currentOs) continue;
    }
    if (osRule?.arch) {
      const currentArch = process.arch === "x64" ? "x86_64" : process.arch === "ia32" ? "x86" : process.arch;
      if (!new RegExp(osRule.arch).test(currentArch)) continue;
    }
    if (osRule?.version) {
      const release = os.release();
      try { if (!new RegExp(osRule.version).test(release)) continue; }
      catch { continue; }
    }
    if (item.action === "allow") allowed = true;
    else if (item.action === "disallow") allowed = false;
  }
  return allowed;
}

function flattenJvmArguments(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(flattenJvmArguments);
  if (value && typeof value === "object") {
    const item = value as { value?: unknown; values?: unknown; rules?: unknown };
    if (!isJvmRuleAllowed(item.rules)) return [];
    return flattenJvmArguments(item.value ?? item.values);
  }
  return [];
}

/**
 * MCLC 3.18.1 only understands argument objects with "value", and treats
 * even an empty "rules: []" array as a feature-gated argument. TLauncher
 * exports modern metadata using "values" plus empty rules, so MCLC silently
 * drops required NeoForge flags such as --launchTarget. Normalize the
 * imported metadata to plain, already-filtered game arguments.
 */
function normalizeMclcGameArguments(metadata: any): { metadata: any; changed: boolean; added: number } {
  const gameArguments = metadata?.arguments?.game;
  if (!Array.isArray(gameArguments)) return { metadata, changed: false, added: 0 };

  const normalized: string[] = [];
  let changed = false;
  let added = 0;

  for (const entry of gameArguments) {
    if (typeof entry === "string") {
      normalized.push(entry);
      continue;
    }
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      changed = true;
      continue;
    }

    const rawValue = entry.value ?? entry.values;
    if (rawValue === undefined) {
      changed = true;
      continue;
    }

    const rules = Array.isArray(entry.rules) ? entry.rules : [];
    const hasFeatureRules = rules.some((rule: any) =>
      rule && typeof rule === "object" && rule.features &&
      typeof rule.features === "object" && Object.keys(rule.features).length > 0
    );
    if (hasFeatureRules || (rules.length > 0 && !isJvmRuleAllowed(rules))) {
      changed = true;
      continue;
    }

    const values = flattenArgumentValues(rawValue);
    normalized.push(...values);
    added += values.length;
    changed = true;
  }

  if (!changed) return { metadata, changed: false, added: 0 };
  return {
    metadata: { ...metadata, arguments: { ...metadata.arguments, game: normalized } },
    changed: true,
    added
  };
}

async function normalizeInstalledVersionMetadata(profile: GameProfile, versionId: string) {
  const metadataPath = path.join(profile.directory, "versions", versionId, `${versionId}.json`);
  const raw = await fs.readFile(metadataPath, "utf8");
  const metadata = JSON.parse(raw);
  const normalized = normalizeMclcGameArguments(metadata);
  if (!normalized.changed) return;
  const temporary = `${metadataPath}.bebra-tmp`;
  await fs.writeFile(temporary, JSON.stringify(normalized.metadata, null, 2) + "\n", "utf8");
  await fs.rename(temporary, metadataPath);
  writeLog("INFO", `Нормализованы игровые аргументы профиля ${versionId}: добавлено аргументов ${normalized.added}.`);
}

async function getNeoForgeJvmArguments(profile: GameProfile, gameDirectory: string): Promise<string[]> {
  const versionId = profile.loaderProfileId;
  if (!versionId || !isSafeVersionFolderName(versionId)) {
    throw new Error("Не найден идентификатор установленной NeoForge-сборки.");
  }
  const metadata = await readVersionMetadata(path.join(profile.directory, "versions", versionId), versionId);
  if (!metadata || !Array.isArray(metadata.arguments?.jvm)) {
    throw new Error("В метаданных NeoForge отсутствуют JVM-аргументы. Переустанови NeoForge в этой сборке.");
  }

  const raw = flattenJvmArguments(metadata.arguments.jvm);
  const args: string[] = [];
  let skipNext = false;
  for (const original of raw) {
    if (skipNext) { skipNext = false; continue; }
    const value = original
      .replaceAll("\${library_directory}", path.join(gameDirectory, "libraries"))
      .replaceAll("\${classpath_separator}", path.delimiter)
      .replaceAll("\${game_directory}", gameDirectory)
      // MCLC 3.18.1 uses the instance root as its native directory for MC 1.19+.
      .replaceAll("\${natives_directory}", profile.directory)
      .replaceAll("\${launcher_name}", "BebraLauncher")
      .replaceAll("\${launcher_version}", app.getVersion())
      .replaceAll("\${version_name}", versionId);

    if (["-cp", "-classpath", "--class-path"].includes(value)) {
      skipNext = true;
      continue;
    }
    if (/^(?:--class-path|--class-path=)/.test(value)) continue;
    if (/^-Djava\.library\.path=/.test(value)) continue;
    if (/^-Xm[sx]/.test(value)) continue;
    if (/\$\{[^}]+\}/.test(value)) continue;
    if (value.trim()) args.push(value);
  }

  const modulePathIndex = args.findIndex(value => value === "--module-path" || value === "-p" || value.startsWith("--module-path="));
  if (modulePathIndex < 0) {
    throw new Error("В метаданных NeoForge не найден путь к Java-модулям. Нужны полные метаданные установленной версии.");
  }
  const modulePathValue = args[modulePathIndex].startsWith("--module-path=")
    ? args[modulePathIndex].slice("--module-path=".length)
    : args[modulePathIndex + 1];
  if (!modulePathValue) throw new Error("Метаданные NeoForge содержат пустой путь к Java-модулям.");

  const moduleFiles = modulePathValue.split(path.delimiter).filter(Boolean);
  const libraryRoot = path.resolve(gameDirectory, "libraries");
  for (const file of moduleFiles) {
    if (!path.isAbsolute(file)) {
      throw new Error("Метаданные NeoForge содержат некорректный путь к Java-модулю.");
    }
    const relative = path.relative(libraryRoot, path.resolve(file));
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Путь к Java-модулям NeoForge выходит за пределы папки libraries сборки.");
    }
  }
  return args;
}

async function copyVersionMetadataFiles(source: string, destination: string) {
  const entries = await fs.readdir(source, { withFileTypes: true }).catch(() => []);
  await fs.mkdir(destination, { recursive: true });
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(json|jar)$/i.test(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    const stat = await fs.lstat(from).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink()) continue;

    if (entry.name.toLowerCase().endsWith(".json")) {
      try {
        const metadata = JSON.parse(await fs.readFile(from, "utf8"));
        const normalized = normalizeMclcGameArguments(metadata);
        if (normalized.changed) {
          await fs.writeFile(to, JSON.stringify(normalized.metadata, null, 2) + "\n", "utf8");
          writeLog("INFO", `При импорте нормализованы игровые аргументы ${entry.name}: ${normalized.added}.`);
          continue;
        }
      } catch (error) {
        writeLog("WARN", `Не удалось нормализовать метаданные ${entry.name}; копируется исходный JSON: ${String(error)}`);
      }
    }
    await fs.copyFile(from, to);
  }
}

async function copyDirectoryWithoutSymlinks(source: string, destination: string) {
  const stat = await fs.lstat(source).catch(() => null);
  if (!stat?.isDirectory() || stat.isSymbolicLink()) return;
  await fs.mkdir(destination, { recursive: true });
  const entries = await fs.readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    const childStat = await fs.lstat(from).catch(() => null);
    if (!childStat || childStat.isSymbolicLink()) continue;
    if (childStat.isDirectory()) await copyDirectoryWithoutSymlinks(from, to);
    else if (childStat.isFile()) {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
    }
  }
}

async function copyImportFile(source: string, destination: string) {
  const stat = await fs.lstat(source).catch(() => null);
  if (stat?.isFile() && !stat.isSymbolicLink()) {
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(source, destination);
  }
}

function validateProfileName(name: string) {
  if (!name || name.length > 32 || /[<>:"/\\|?*\x00-\x1f]/.test(name) || name === "." || name === "..") {
    throw new Error("Название сборки должно содержать от 1 до 32 символов и не содержать запрещённых символов Windows.");
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280, height: 800, minWidth: 980, minHeight: 650,
    backgroundColor: "#080d18", title: "BebraLauncher",
    icon: app.isPackaged
      ? path.join(process.resourcesPath, "icon.png")
      : path.join(app.getAppPath(), "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    writeLog("ERROR", `Не удалось загрузить интерфейс: код ${errorCode}; ${errorDescription}; URL ${validatedURL}; mainFrame=${isMainFrame}.`);
  });
  mainWindow.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    const logLevel = level >= 2 ? "ERROR" : "WARN";
    writeLog(logLevel, `Renderer console [${sourceId}:${line}]: ${message}`);
  });
  mainWindow.webContents.on("dom-ready", () => writeLog("INFO", "DOM интерфейса готов."));
  mainWindow.webContents.on("did-finish-load", () => writeLog("INFO", "Интерфейс полностью загружен."));
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    writeLog("ERROR", `Процесс интерфейса завершился: ${details.reason}; код ${details.exitCode}.`);
    send("minecraft:status", { status: "error", message: "Интерфейс лаунчера аварийно завершился. Перезапусти BebraLauncher." });
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const devServer = process.env.VITE_DEV_SERVER_URL;
    if (devServer) {
      try {
        if (new URL(url).origin === new URL(devServer).origin) return;
      } catch { /* Некорректный адрес будет заблокирован. */ }
    } else {
      const appPage = pathToFileURL(path.join(__dirname, "../dist/index.html")).href;
      if (url === appPage) return;
    }
    event.preventDefault();
  });
  const rendererPath = path.join(__dirname, "../dist/index.html");
  writeLog("INFO", `Путь интерфейса: ${rendererPath}; packaged=${app.isPackaged}; preload=${path.join(__dirname, "preload.js")}.`);
  const loadPromise = process.env.VITE_DEV_SERVER_URL
    ? mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL.replace("localhost", "127.0.0.1"))
    : mainWindow.loadFile(rendererPath);
  void loadPromise.then(() => {
    writeLog("INFO", "Команда загрузки интерфейса завершилась успешно.");
  }).catch(error => {
    writeLog("ERROR", `Ошибка загрузки интерфейса: ${error instanceof Error ? error.stack || error.message : String(error)}`);
  });
  writeLog("INFO", "Окно BebraLauncher создано.");
}


autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.allowPrerelease = false;
autoUpdater.allowDowngrade = false;

autoUpdater.on("checking-for-update", () => {
  writeLog("INFO", "Проверяем наличие обновлений BebraLauncher.");
  send("launcher:update-status", { status: "checking" });
});
autoUpdater.on("update-available", info => {
  writeLog("INFO", `Доступно обновление BebraLauncher ${info.version}.`);
  send("launcher:update-available", { version: info.version });
});
autoUpdater.on("update-not-available", info => {
  writeLog("INFO", `Обновлений нет. Установлена последняя версия ${info.version}.`);
  send("launcher:update-status", { status: "up-to-date", version: info.version });
});
autoUpdater.on("download-progress", progress => {
  send("launcher:update-progress", {
    percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
    transferred: progress.transferred,
    total: progress.total
  });
});
autoUpdater.on("update-downloaded", info => {
  writeLog("INFO", `Обновление ${info.version} скачано и готово к установке.`);
  send("launcher:update-downloaded", { version: info.version });
});
autoUpdater.on("error", error => {
  writeLog("ERROR", `Ошибка автообновления: ${error.message}`);
  send("launcher:update-error", { message: error.message });
});

ipcMain.handle("launcher:check-updates", async event => {
  assertTrustedSender(event);
  if (!app.isPackaged) return { ok: false, message: "Проверка обновлений доступна в установленной версии лаунчера." };
  await autoUpdater.checkForUpdates();
  return { ok: true };
});

ipcMain.handle("launcher:download-update", async event => {
  assertTrustedSender(event);
  await autoUpdater.downloadUpdate();
  return { ok: true };
});
ipcMain.handle("launcher:install-update", event => {
  assertTrustedSender(event);
  autoUpdater.quitAndInstall(false, true);
  return { ok: true };
});

ipcMain.handle("launcher:open-logs", async (event) => {
  assertTrustedSender(event);
  await logQueue;
  await fs.mkdir(LOG_DIRECTORY(), { recursive: true });
  await fs.appendFile(LOG_FILE(), "", "utf8");
  const error = await shell.openPath(LOG_FILE());
  if (error) throw new Error(`Не удалось открыть лог: ${error}`);
  return { ok: true };
});

ipcMain.handle("launcher:show-log-folder", async (event) => {
  assertTrustedSender(event);
  await fs.mkdir(LOG_DIRECTORY(), { recursive: true });
  const error = await shell.openPath(LOG_DIRECTORY());
  if (error) throw new Error(`Не удалось открыть папку логов: ${error}`);
  return { ok: true };
});

ipcMain.handle("minecraft:directory-info", async (event) => {
  assertTrustedSender(event);
  return directoryInfo(await currentMinecraftDirectory());
});

ipcMain.handle("minecraft:choose-directory", async (event) => {
  assertTrustedSender(event);
  const current = await currentMinecraftDirectory();
  const result = await dialog.showOpenDialog({
    title: "Выбери папку Minecraft",
    defaultPath: current,
    properties: ["openDirectory", "createDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return directoryInfo(current);
  const selected = result.filePaths[0];
  await writeSettings({ ...(await readSettings()), minecraftDirectory: selected });
  const profiles = await ensureProfiles();
  const legacyIndex = profiles.findIndex(item => item.id === "legacy-vanilla-profile");
  if (legacyIndex >= 0) {
    profiles[legacyIndex] = { ...profiles[legacyIndex], directory: selected };
    await writeProfiles(profiles);
  }
  return directoryInfo(selected);
});

ipcMain.handle("launcher:get-runtime-settings", async (event) => {
  assertTrustedSender(event);
  return getRuntimeSettings();
});

ipcMain.handle("launcher:save-runtime-settings", async (event, input: { minRam: number; maxRam: number }) => {
  assertTrustedSender(event);
  const minRam = Number(input?.minRam);
  const maxRam = Number(input?.maxRam);
  const maxAllowed = Math.max(1, totalRamGb() - 1);
  if (!Number.isInteger(minRam) || !Number.isInteger(maxRam) || minRam < 1 || maxRam < minRam || maxRam > maxAllowed) {
    throw new Error(`Укажи целые значения RAM от 1 до ${maxAllowed} ГБ; максимум должен быть не меньше минимума.`);
  }
  const saved = await readSettings();
  await writeSettings({ ...saved, minRam, maxRam });
  writeLog("INFO", `Настройки памяти сохранены: min=${minRam}G, max=${maxRam}G.`);
  return getRuntimeSettings();
});

ipcMain.handle("launcher:choose-java", async (event) => {
  assertTrustedSender(event);
  const result = await dialog.showOpenDialog({
    title: "Выбери java.exe или javaw.exe",
    properties: ["openFile"],
    filters: [{ name: "Java", extensions: ["exe"] }]
  });
  if (result.canceled || !result.filePaths[0]) return getRuntimeSettings();
  const java = await inspectJava(result.filePaths[0]);
  const saved = await readSettings();
  await writeSettings({ ...saved, javaPath: java.path });
  writeLog("INFO", `Выбран Java runtime ${java.version}: ${java.path}`);
  return getRuntimeSettings();
});

ipcMain.handle("launcher:detect-java", async (event) => {
  assertTrustedSender(event);
  const java = await findJavaPath();
  if (!java) throw new Error("Java не найдена автоматически. Укажи путь к java.exe вручную.");
  const saved = await readSettings();
  await writeSettings({ ...saved, javaPath: java.path });
  writeLog("INFO", `Java найдена автоматически: ${java.path} (${java.version}).`);
  return getRuntimeSettings();
});

ipcMain.handle("profiles:choose-import-source", async (event) => {
  assertTrustedSender(event);
  const result = await dialog.showOpenDialog({
    title: "Выбери обычную папку .minecraft",
    defaultPath: await currentMinecraftDirectory(),
    properties: ["openDirectory"]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const source = path.resolve(result.filePaths[0]);
  const info = await fs.stat(source).catch(() => null);
  if (!info?.isDirectory()) throw new Error("Выбранная папка не существует.");
  const versions = await scanImportVersions(source);
  if (!versions.length) throw new Error("В этой папке не найдены установленные версии Minecraft. Выбери корневую папку .minecraft, где находится каталог versions.");
  pendingImportSource = source;
  writeLog("INFO", `Выбрана папка для импорта .minecraft; найдено профилей версий: ${versions.length}.`);
  return { canceled: false, path: source, versions };
});

ipcMain.handle("profiles:import-minecraft", async (event, input: { name: string; versionId: string }) => {
  assertTrustedSender(event);
  if (!pendingImportSource) throw new Error("Сначала выбери папку .minecraft для импорта.");
  const source = pendingImportSource;
  const name = String(input?.name ?? "").trim();
  const versionId = String(input?.versionId ?? "");
  validateProfileName(name);
  const safeId = isSafeVersionFolderName(versionId);
  if (!safeId) throw new Error("Некорректный идентификатор версии.");
  const versions = await scanImportVersions(source);
  const selected = versions.find(item => item.id === versionId);
  if (!selected) throw new Error("Выбранная версия больше не найдена в исходной .minecraft. Повтори выбор папки.");
  const profiles = await ensureProfiles();
  if (profiles.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error("Сборка с таким названием уже существует.");

  const id = randomUUID();
  const directory = path.join(INSTANCE_DIRECTORY(), id);
  await fs.mkdir(directory, { recursive: true });
  try {
    // Общие игровые файлы нужны Minecraft Launcher Core; копируем их, не затрагивая источник.
    for (const folder of ["assets", "libraries"]) {
      await copyDirectoryWithoutSymlinks(path.join(source, folder), path.join(directory, folder));
    }
    const versionIds = new Set<string>([selected.id]);
    const selectedMetadata = await readVersionMetadata(path.join(source, "versions", selected.id), selected.id);
    if (typeof selectedMetadata?.inheritsFrom === "string" && /^[\w.-]{1,100}$/.test(selectedMetadata.inheritsFrom)) {
      versionIds.add(selectedMetadata.inheritsFrom);
    }
    for (const versionFolder of versionIds) {
      const versionSource = path.join(source, "versions", versionFolder);
      const versionDestination = path.join(directory, "versions", versionFolder);
      if (versionFolder === selected.id) {
        // A TLauncher profile directory may also contain a multi-GB .mrpack and
        // its own mods/config/saves. Copy only the launch metadata and client JAR here.
        await copyVersionMetadataFiles(versionSource, versionDestination);
      } else {
        await copyDirectoryWithoutSymlinks(versionSource, versionDestination);
      }
    }
    // TLauncher can keep modpack data beside the selected version JSON.
    // World saves are special: root .minecraft/saves belongs to the shared/vanilla
    // game directory and must never be copied into a modded isolated profile.
    const profileSource = path.join(source, "versions", selected.id);
    for (const folder of ["mods", "config", "defaultconfigs", "resourcepacks", "shaderpacks", "saves", "screenshots", "kubejs", "scripts", "schematics", "journeymap", "local"]) {
      const rootFolder = path.join(source, folder);
      const localFolder = path.join(profileSource, folder);
      const destinationFolder = path.join(directory, folder);

      if (folder === "saves" && selected.loader !== "vanilla") {
        // Modded profiles receive only their own worlds, if the source profile has any.
        // If it has no saves folder, prepareProfileFolders creates an empty one.
        await copyDirectoryWithoutSymlinks(localFolder, destinationFolder);
        writeLog(`INFO`, `Импорт миров для модифицированной сборки «${name}»: общая .minecraft/saves пропущена.`);
        continue;
      }

      // Vanilla imports may receive root worlds; profile-local data is merged too.
      await copyDirectoryWithoutSymlinks(rootFolder, destinationFolder);
      if (path.resolve(localFolder) !== path.resolve(rootFolder)) {
        await copyDirectoryWithoutSymlinks(localFolder, destinationFolder);
      }
    }
    for (const file of ["options.txt", "optionsof.txt", "servers.dat", "servers.dat_old", "usercache.json"]) {
      const localFile = path.join(profileSource, file);
      const localStat = await fs.lstat(localFile).catch(() => null);
      const fileSource = localStat?.isFile() && !localStat.isSymbolicLink() ? localFile : path.join(source, file);
      await copyImportFile(fileSource, path.join(directory, file));
    }
    await prepareProfileFolders(directory);
    const created: GameProfile = {
      id, name, version: selected.gameVersion, loader: selected.loader,
      ...(selected.loaderVersion ? { loaderVersion: selected.loaderVersion } : {}),
      ...(selected.loader !== "vanilla" ? { loaderProfileId: selected.id } : {}),
      directory, createdAt: new Date().toISOString()
    };
    await writeProfiles([...profiles, created]);
    pendingImportSource = null;
    writeLog("INFO", `Импортирована сборка «${name}»: Minecraft ${selected.gameVersion}, ${selected.loader}; исходная .minecraft не изменялась.`);
    return created;
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
});

ipcMain.handle("profiles:list", async (event) => {
  assertTrustedSender(event);
  const profiles = await ensureProfiles();
  return profiles.map(({ id, name, version, loader, loaderVersion, loaderProfileId, directory, createdAt }) => ({ id, name, version, loader, ...(loaderVersion ? { loaderVersion } : {}), ...(loaderProfileId ? { loaderProfileId } : {}), directory, createdAt }));
});

ipcMain.handle("profiles:create", async (event, input: { name: string; version: string }) => {
  assertTrustedSender(event);
  const name = String(input?.name ?? "").trim();
  const version = String(input?.version ?? "").trim();
  if (!name || name.length > 32 || /[<>:"/\\|?*\x00-\x1f]/.test(name) || name === "." || name === "..") {
    throw new Error("Название сборки должно содержать от 1 до 32 символов и не содержать запрещённых символов Windows.");
  }
  if (!/^\d+\.\d+(\.\d+)?$/.test(version)) throw new Error("Некорректная версия Minecraft.");
  const profiles = await ensureProfiles();
  if (profiles.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new Error("Сборка с таким названием уже существует.");
  }
  const id = randomUUID();
  const directory = path.join(INSTANCE_DIRECTORY(), id);
  await prepareProfileFolders(directory);
  const created: GameProfile = { id, name, version, loader: "vanilla", directory, createdAt: new Date().toISOString() };
  const next = [...profiles, created];
  await writeProfiles(next);
  writeLog("INFO", `Создана изолированная сборка «${name}» (${version}): ${directory}`);
  return created;
});

ipcMain.handle("profiles:update-version", async (event, input: { id: string; version: string }) => {
  assertTrustedSender(event);
  const version = String(input?.version ?? "").trim();
  if (!/^\d+\.\d+(\.\d+)?$/.test(version)) throw new Error("Некорректная версия Minecraft.");
  const profiles = await ensureProfiles();
  const index = profiles.findIndex(item => item.id === input?.id);
  if (index < 0) throw new Error("Сборка не найдена.");
  if (profiles[index].loader !== "vanilla" && profiles[index].version !== version) {
    throw new Error("Нельзя менять версию Minecraft у сборки с установленным загрузчиком. Создай отдельную сборку для другой версии, чтобы не повредить моды.");
  }
  profiles[index] = { ...profiles[index], version };
  await writeProfiles(profiles);
  writeLog("INFO", `Для сборки «${profiles[index].name}» выбрана Minecraft ${version}.`);
  return profiles[index];
});

ipcMain.handle("profiles:delete", async (event, input: { id: string }) => {
  assertTrustedSender(event);
  const profiles = await ensureProfiles();
  if (profiles.length <= 1) throw new Error("Нужно оставить хотя бы одну сборку.");
  const target = profiles.find(item => item.id === input?.id);
  if (!target) throw new Error("Сборка не найдена.");
  if (target.id === "legacy-vanilla-profile") throw new Error("Стартовую сборку нельзя удалить.");
  await writeProfiles(profiles.filter(item => item.id !== target.id));
  // Каталог намеренно сохраняется: в нём могут находиться миры и пользовательские файлы.
  writeLog("WARN", `Сборка «${target.name}» удалена из списка; файлы сохранены: ${target.directory}`);
  return { ok: true, filesPreserved: true };
});

ipcMain.handle("profiles:open-folder", async (event, input: { id: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(input?.id);
  await prepareProfileFolders(profile.directory);
  const error = await shell.openPath(profile.directory);
  if (error) throw new Error(`Не удалось открыть папку сборки: ${error}`);
  return { ok: true };
});

ipcMain.handle("profiles:open-mods", async (event, input: { id: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(input?.id);
  const modsDirectory = path.join(profile.directory, "mods");
  await fs.mkdir(modsDirectory, { recursive: true });
  const error = await shell.openPath(modsDirectory);
  if (error) throw new Error(`Не удалось открыть папку mods: ${error}`);
  return { ok: true };
});

function requireModrinthProfile(profile: GameProfile): ModrinthLoader {
  if (profile.loader !== "fabric" && profile.loader !== "forge" && profile.loader !== "neoforge") {
    throw new Error("Сначала выбери сборку с установленным Fabric, Forge или NeoForge.");
  }
  if (profile.id === "legacy-vanilla-profile" || path.resolve(profile.directory) !== path.resolve(path.join(INSTANCE_DIRECTORY(), profile.id))) {
    throw new Error("Каталог модов доступен только для изолированных сборок BebraLauncher.");
  }
  return profile.loader;
}

ipcMain.handle("mods:modrinth-search", async (event, input: {
  profileId: string;
  query: string;
  gameVersion?: string;
  loader?: "fabric" | "forge" | "neoforge" | "quilt";
  sort?: "downloads" | "follows" | "updated" | "relevance";
  category?: string;
}) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  if (profile.id === "legacy-vanilla-profile" || path.resolve(profile.directory) !== path.resolve(path.join(INSTANCE_DIRECTORY(), profile.id))) {
    throw new Error("Каталог модов доступен только для изолированных сборок BebraLauncher.");
  }
  const query = String(input?.query ?? "").trim().slice(0, 100);
  const gameVersion = String(input?.gameVersion ?? profile.version).slice(0, 32);
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(gameVersion)) throw new Error("Некорректная версия Minecraft для фильтра.");
  const allowedLoaders = ["fabric", "forge", "neoforge", "quilt"];
  const loader = allowedLoaders.includes(String(input?.loader)) ? input.loader! : profile.loader;
  const allowedSorts = ["downloads", "follows", "updated", "relevance"];
  const sort = allowedSorts.includes(String(input?.sort)) ? input.sort! : "downloads";
  const category = String(input?.category ?? "").trim().toLowerCase();
  if (category && !/^[a-z-]{2,32}$/.test(category)) throw new Error("Некорректная категория Modrinth.");
  writeLog("INFO", `Поиск Modrinth: Minecraft ${gameVersion}, ${loader}, сортировка ${sort}, категория ${category || "all"}, запрос "${query}".`);
  return searchModrinth(query, gameVersion, loader as ModrinthLoader, sort, category || undefined);
});

ipcMain.handle("mods:modrinth-project", async (event, input: { profileId: string; projectId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  requireModrinthProfile(profile);
  return getModrinthProjectDetails(String(input?.projectId ?? ""));
});

ipcMain.handle("mods:modrinth-versions", async (event, input: { profileId: string; projectId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  const loader = requireModrinthProfile(profile);
  return listModrinthVersions(String(input?.projectId ?? ""), profile.version, loader);
});

ipcMain.handle("mods:modrinth-installed", async (event, input: { profileId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  requireModrinthProfile(profile);
  return listInstalledMods(profile.directory);
});

ipcMain.handle("mods:modrinth-install", async (event, input: { profileId: string; projectId: string; versionId?: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  const loader = requireModrinthProfile(profile);
  const result = await installModrinthProject(profile.directory, String(input?.projectId ?? ""), profile.version, loader, input?.versionId ? String(input.versionId) : undefined);
  writeLog("INFO", `Установлен мод Modrinth в «${profile.name}»: добавлено файлов ${result.added}.`);
  return result;
});

ipcMain.handle("mods:modrinth-check-updates", async (event, input: { profileId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  const loader = requireModrinthProfile(profile);
  return checkModrinthUpdates(profile.directory, profile.version, loader);
});

ipcMain.handle("mods:modrinth-update", async (event, input: { profileId: string; projectId: string; versionId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  const loader = requireModrinthProfile(profile);
  const installed = await updateInstalledMod(profile.directory, String(input?.projectId ?? ""), profile.version, loader, String(input?.versionId ?? ""));
  writeLog("INFO", `Обновлён мод Modrinth в «${profile.name}».`);
  return installed;
});

ipcMain.handle("mods:modrinth-remove", async (event, input: { profileId: string; projectId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  requireModrinthProfile(profile);
  const installed = await removeInstalledMod(profile.directory, String(input?.projectId ?? ""));
  writeLog("INFO", `Удалён мод Modrinth из «${profile.name}».`);
  return installed;
});

type InstallableLoader = "fabric" | "forge" | "neoforge";

async function downloadInstaller(url: string, destination: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { "User-Agent": "BebraLauncher/1.0.0" } });
  if (!response.ok) throw new Error(`Не удалось скачать установщик (${response.status}): ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 10_000 || bytes.length > 150 * 1024 * 1024) throw new Error("Скачанный файл имеет неожиданный размер. Установка отменена.");
  await fs.writeFile(destination, bytes, { flag: "wx" });
}

async function runLoaderInstaller(javaPath: string, installerPath: string, args: string[], cwd: string) {
  const parsed = path.parse(javaPath);
  const javaExecutable = process.platform === "win32" && parsed.base.toLowerCase() === "javaw.exe"
    ? path.join(parsed.dir, "java.exe")
    : javaPath;
  const javaStat = await fs.stat(javaExecutable).catch(() => null);
  if (!javaStat?.isFile()) throw new Error("Не найден java.exe для запуска установщика загрузчика. Выбери Java в настройках.");
  try {
    const result = await execFileAsync(javaExecutable, ["-Djava.awt.headless=true", "-jar", installerPath, ...args], {
      cwd, windowsHide: true, timeout: 20 * 60 * 1000, maxBuffer: 20 * 1024 * 1024
    });
    const output = `${result.stdout || ""}\n${result.stderr || ""}`.trim();
    if (output) writeLog("INFO", `Вывод установщика загрузчика: ${output.slice(-6000)}`);
  } catch (error: any) {
    const output = `${error?.stdout || ""}\n${error?.stderr || ""}`.trim();
    if (output) writeLog("ERROR", `Ошибка установщика загрузчика: ${output.slice(-8000)}`);
    throw new Error(output.slice(-1800) || error?.message || "Установщик загрузчика завершился с ошибкой.");
  }
}

ipcMain.handle("profiles:install-loader", async (event, input: { profileId: string; loader: InstallableLoader; loaderVersion?: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  const loader = input?.loader;
  if (!["fabric", "forge", "neoforge"].includes(loader)) throw new Error("Неизвестный загрузчик.");
  if (profile.id === "legacy-vanilla-profile" || path.resolve(profile.directory) !== path.resolve(path.join(INSTANCE_DIRECTORY(), profile.id))) {
    throw new Error("Для безопасности загрузчик можно устанавливать только в отдельную сборку Bebra Launcher. Исходная .minecraft не изменяется.");
  }
  if (profile.loader !== "vanilla") throw new Error(`В этой сборке уже указан загрузчик ${profile.loader}. Создай отдельную сборку для новой установки.`);
  const loaderVersion = String(input?.loaderVersion ?? "").trim();
  if (loaderVersion.length > 80 || /[\\/\0]/.test(loaderVersion)) throw new Error("Некорректная версия загрузчика.");
  if (loader !== "fabric" && !loaderVersion) throw new Error("Укажи версию загрузчика. Для Forge и NeoForge она обязательна.");

  const runtime = await getRuntimeSettings();
  if (!runtime.javaPath) throw new Error("Java не найдена. Сначала установи Java и выбери её в настройках Bebra Launcher.");
  await prepareProfileFolders(profile.directory);
  const tempInstaller = path.join(app.getPath("temp"), `bebra-${loader}-installer-${randomUUID()}.jar`);
  let downloadUrl = "";
  try {
    if (loader === "fabric") {
      const installerResponse = await fetch("https://meta.fabricmc.net/v2/versions/installer", { signal: AbortSignal.timeout(30_000) });
      if (!installerResponse.ok) throw new Error(`Не удалось получить список установщиков Fabric (${installerResponse.status}).`);
      const installers = await installerResponse.json() as Array<{ version?: string; stable?: boolean }>;
      const installerVersion = installers.find(item => item.stable && item.version)?.version || installers.find(item => item.version)?.version;
      if (!installerVersion) throw new Error("Fabric не вернул доступную версию установщика.");
      downloadUrl = `https://maven.fabricmc.net/net/fabricmc/fabric-installer/${installerVersion}/fabric-installer-${installerVersion}.jar`;
    } else if (loader === "forge") {
      if (!/^\d+(?:\.\d+){1,3}(?:[-\w.]+)?$/.test(loaderVersion)) throw new Error("Для Forge укажи номер версии, например 52.0.28.");
      downloadUrl = `https://maven.minecraftforge.net/net/minecraftforge/forge/${profile.version}-${loaderVersion}/forge-${profile.version}-${loaderVersion}-installer.jar`;
    } else {
      if (!/^\d+(?:\.\d+){1,4}(?:[-\w.]+)?$/.test(loaderVersion)) throw new Error("Для NeoForge укажи номер версии, например 21.1.238.");
      downloadUrl = `https://maven.neoforged.net/releases/net/neoforged/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`;
    }
    writeLog("INFO", `Установка ${loader} ${loaderVersion || "latest"} для Minecraft ${profile.version} в ${profile.directory}`);
    await downloadInstaller(downloadUrl, tempInstaller);
    if (loader === "fabric") {
      const args = ["client", "-dir", profile.directory, "-mcversion", profile.version, "-noprofile"];
      if (loaderVersion) args.push("-loader", loaderVersion);
      await runLoaderInstaller(runtime.javaPath, tempInstaller, args, profile.directory);
    } else {
      // Forge and NeoForge refuse to install into an instance without this launcher metadata file.
      await ensureLauncherProfilesFile(profile.directory);
      await runLoaderInstaller(runtime.javaPath, tempInstaller, ["--installClient", profile.directory], profile.directory);
    }
    const installed = await scanImportVersions(profile.directory);
    const match = installed.find(item => item.loader === loader && item.gameVersion === profile.version);
    if (!match) throw new Error("Установщик завершился, но Bebra Launcher не нашёл метаданные установленного загрузчика. Проверь папку сборки и лог лаунчера.");
    const profiles = await ensureProfiles();
    const index = profiles.findIndex(item => item.id === profile.id);
    if (index < 0) throw new Error("Сборка исчезла из списка во время установки.");
    const updated: GameProfile = { ...profiles[index], loader, loaderProfileId: match.id, ...(match.loaderVersion || loaderVersion ? { loaderVersion: match.loaderVersion || loaderVersion } : {}) };
    profiles[index] = updated;
    await writeProfiles(profiles);
    writeLog("INFO", `Загрузчик ${loader} ${updated.loaderVersion || ""} успешно установлен для «${profile.name}».`);
    return updated;
  } catch (error) {
    writeLog("ERROR", `Не удалось установить ${loader} для «${profile.name}»: ${String(error)}`);
    throw error;
  } finally {
    await fs.rm(tempInstaller, { force: true }).catch(() => undefined);
  }
});

async function isBebraSkinModInstalled(directory: string): Promise<boolean> {
  const modsDirectory = path.join(directory, "mods");
  const entries = await fs.readdir(modsDirectory, { withFileTypes: true }).catch(() => []);
  return entries.some(entry => entry.isFile() && /^bebraskinmod-[\w.-]+\.jar$/i.test(entry.name));
}

ipcMain.handle("skins:bebra-mod-installed", async (event, input: { profileId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  return isBebraSkinModInstalled(profile.directory);
});

ipcMain.handle("skins:install-bebra-mod", async (event, input: { profileId: string }) => {
  assertTrustedSender(event);
  const profile = await getProfileById(String(input?.profileId ?? ""));
  if (profile.version !== "1.21.1" || profile.loader !== "neoforge") {
    throw new Error("Bebra Skin Mod 1.0.0 поддерживает только Minecraft 1.21.1 с NeoForge 21.1.x.");
  }
  if (profile.id === "legacy-vanilla-profile" || path.resolve(profile.directory) !== path.resolve(path.join(INSTANCE_DIRECTORY(), profile.id))) {
    throw new Error("Для безопасности Bebra Skin Mod можно устанавливать только в отдельную сборку Bebra Launcher.");
  }

  const versions = await scanImportVersions(profile.directory);
  const loaderInfo = versions.find(item => item.loader === "neoforge" && item.gameVersion === "1.21.1");
  const detectedLoaderVersion = loaderInfo?.loaderVersion || profile.loaderVersion || "";
  const neoForgeMatch = detectedLoaderVersion.match(/(?:neoforge[-_])?(\d+)\.(\d+)\.(\d+)/i);
  const supportedNeoForge = Boolean(neoForgeMatch && Number(neoForgeMatch[1]) === 21 && Number(neoForgeMatch[2]) === 1 && Number(neoForgeMatch[3]) >= 268);
  if (!supportedNeoForge) {
    throw new Error("Для Bebra Skin Mod требуется NeoForge 21.1.268 или новее в ветке 21.1.x.");
  }

  const releaseResponse = await fetch("https://api.github.com/repos/BebraStudio/Bebra-Skin-Mod/releases/latest", {
    signal: AbortSignal.timeout(30_000),
    headers: { Accept: "application/vnd.github+json", "User-Agent": "BebraLauncher" }
  });
  if (!releaseResponse.ok) throw new Error(`Не удалось получить релиз Bebra Skin Mod (HTTP ${releaseResponse.status}).`);
  const release = await releaseResponse.json() as {
    tag_name?: string;
    assets?: Array<{ name?: string; size?: number; digest?: string; browser_download_url?: string }>;
  };
  const tag = String(release.tag_name || "");
  if (!/^v?\d+\.\d+\.\d+$/.test(tag)) throw new Error("GitHub вернул некорректную версию Bebra Skin Mod.");
  const releaseVersion = tag.replace(/^v/, "");
  const expectedName = `bebraskinmod-${releaseVersion}.jar`;
  const asset = release.assets?.find(item => item.name === expectedName);
  if (!asset || !asset.browser_download_url || !asset.digest?.startsWith("sha256:") ||
      !Number.isInteger(asset.size) || asset.size! < 1 || asset.size! > 50 * 1024 * 1024) {
    throw new Error("В релизе Bebra Skin Mod не найден корректный JAR-файл с SHA-256.");
  }
  const downloadUrl = new URL(asset.browser_download_url);
  if (downloadUrl.protocol !== "https:" || downloadUrl.hostname !== "github.com" ||
      !downloadUrl.pathname.startsWith("/BebraStudio/Bebra-Skin-Mod/releases/download/")) {
    throw new Error("GitHub вернул недопустимый адрес загрузки Bebra Skin Mod.");
  }

  const download = await fetch(downloadUrl, {
    signal: AbortSignal.timeout(60_000),
    headers: { "User-Agent": "BebraLauncher" }
  });
  if (!download.ok) throw new Error(`Не удалось скачать Bebra Skin Mod (HTTP ${download.status}).`);
  const bytes = Buffer.from(await download.arrayBuffer());
  if (bytes.length !== asset.size) throw new Error("Размер скачанного Bebra Skin Mod не совпадает с релизом.");
  const actualDigest = createHash("sha256").update(bytes).digest("hex");
  if (actualDigest !== asset.digest.slice("sha256:".length)) {
    throw new Error("Проверка SHA-256 Bebra Skin Mod не пройдена. Файл не установлен.");
  }

  const modsDirectory = path.join(profile.directory, "mods");
  await fs.mkdir(modsDirectory, { recursive: true });
  const destination = path.join(modsDirectory, expectedName);
  const temporary = destination + ".tmp-" + randomUUID();
  const backup = destination + ".backup-" + randomUUID();
  await fs.writeFile(temporary, bytes, { flag: "wx" });
  let backedUp = false;
  try {
    const existing = await fs.stat(destination).catch(() => null);
    if (existing?.isFile()) {
      await fs.rename(destination, backup);
      backedUp = true;
    }
    await fs.rename(temporary, destination);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    if (backedUp) await fs.rename(backup, destination).catch(() => undefined);
    throw error;
  }
  if (backedUp) await fs.rm(backup, { force: true }).catch(() => undefined);

  const entries = await fs.readdir(modsDirectory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && /^bebraskinmod-[\w.-]+\.jar$/i.test(entry.name) && entry.name !== expectedName) {
      await fs.rm(path.join(modsDirectory, entry.name), { force: true }).catch(error => {
        writeLog("WARN", `Не удалось удалить старую версию Bebra Skin Mod ${entry.name}: ${String(error)}`);
      });
    }
  }

  writeLog("INFO", `Установлен Bebra Skin Mod ${releaseVersion} в сборку «${profile.name}».`);
  return { installed: true, version: releaseVersion, fileName: expectedName };
});

ipcMain.handle("skins:list", async (event) => {
  assertTrustedSender(event);
  return listSkins();
});

ipcMain.handle("skins:import", async (event) => {
  assertTrustedSender(event);
  const skin = await importSkin();
  if (skin) writeLog("INFO", `Добавлен PNG-скин «${skin.name}» в локальную библиотеку.`);
  return skin;
});

ipcMain.handle("skins:update-model", async (event, input: { id: string; model: "classic" | "slim" }) => {
  assertTrustedSender(event);
  return updateSkinModel(String(input?.id ?? ""), input?.model);
});

ipcMain.handle("skins:delete", async (event, input: { id: string }) => {
  assertTrustedSender(event);
  const result = await deleteSkin(String(input?.id ?? ""));
  writeLog("INFO", "Скин удалён из локальной библиотеки.");
  return result;
});

ipcMain.handle("minecraft:versions", async (event) => {
  assertTrustedSender(event);
  const response = await fetch("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json", {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error(`Не удалось получить список версий (${response.status})`);
  const manifest: unknown = await response.json();
  if (!manifest || typeof manifest !== "object" || !Array.isArray((manifest as { versions?: unknown }).versions)) {
    throw new Error("Сервер Mojang вернул некорректный список версий.");
  }
  return (manifest as { versions: Array<{ id?: unknown; type?: unknown }> }).versions
    .filter(v => v.type === "release" && typeof v.id === "string" && /^\d+\.\d+(\.\d+)?$/.test(v.id))
    .slice(0, 100)
    .map(v => v.id as string);
});

ipcMain.handle("minecraft:launch", async (event, input: { nickname: string; profileId: string }) => {
  assertTrustedSender(event);
  const nickname = String(input?.nickname ?? "").trim();
  const profileId = String(input?.profileId ?? "");
  const profile = await getProfileById(profileId);
  const version = profile.version;
  if (profile.loader === "unknown") throw new Error(`Неизвестный загрузчик в сборке «${profile.name}». Запуск этого профиля пока невозможен.`);
  if (!/^[A-Za-z0-9_]{3,16}$/.test(nickname)) throw new Error("Ник должен содержать 3–16 символов: латинские буквы, цифры или _.");
  if (!/^\d+\.\d+(\.\d+)?$/.test(version)) throw new Error("Некорректная версия Minecraft.");
  const runtime = await getRuntimeSettings();
  if (!runtime.javaPath) throw new Error("Java не найдена. Открой настройки и выбери java.exe/javaw.exe.");
  const sessionId = randomUUID();
  const client = new Client();
  const session: GameSession = { id: sessionId, nickname, profileName: profile.name, client, process: null, finished: false };
  gameSessions.set(sessionId, session);
  writeLog("INFO", `Запрошен запуск Minecraft ${version} для ника ${nickname}; Java ${runtime.javaVersion}; RAM ${runtime.minRam}-${runtime.maxRam} ГБ.`);
  let root: string;
  let gameDirectory: string;
  try {
    root = profile.directory;
    gameDirectory = path.join(root, ".bebra-sessions", sessionId);
    await fs.mkdir(gameDirectory, { recursive: true });
    // Keep game data isolated per launch while sharing downloaded Minecraft runtime data.
    // MCLC resolves versions, libraries, and assets relative to options.root.
    for (const sharedFolder of ["assets", "libraries", "versions", "mods", "config", "resourcepacks", "shaderpacks"]) {
      const source = path.join(root, sharedFolder);
      const target = path.join(gameDirectory, sharedFolder);
      await fs.mkdir(source, { recursive: true });
      try { await fs.symlink(source, target, process.platform === "win32" ? "junction" : "dir"); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    await fs.mkdir(root, { recursive: true });
    await prepareProfileFolders(root);
    if (profile.loader !== "vanilla") {
      const loaderProfileId = await resolveInstalledLoaderProfile(profile);
      if (profile.loaderProfileId !== loaderProfileId) {
        const storedProfiles = await ensureProfiles();
        const storedIndex = storedProfiles.findIndex(item => item.id === profile.id);
        if (storedIndex >= 0) {
          storedProfiles[storedIndex] = { ...storedProfiles[storedIndex], loaderProfileId };
          await writeProfiles(storedProfiles);
        }
        profile.loaderProfileId = loaderProfileId;
      }
      // Also repair already-imported instances created before the metadata normalizer existed.
      if (profile.loader === "neoforge" || profile.loader === "forge" || profile.loader === "fabric") {
        await normalizeInstalledVersionMetadata(profile, loaderProfileId);
      }
    }
    await syncActiveSkinToProfile(root);
  } catch (error) {
    gameSessions.delete(sessionId);
    const message = error instanceof Error ? error.message : String(error);
    writeLog("ERROR", `Не удалось подготовить папку Minecraft: ${message}`);
    publishGameSessions();
    throw new Error(message);
  }
  publishGameSessions();
  send("minecraft:status", { status: "starting", message: `Подготовка Minecraft ${version} • ${profile.name} для ${nickname}…`, sessionId });

  client.on("progress", (progress: { type?: string; task?: number; total?: number }) => {
    send("minecraft:progress", { type: progress.type ?? "Загрузка", task: progress.task ?? 0, total: progress.total ?? 0 });
  });
  client.on("debug", (message: string) => {
    const line = String(message).slice(-1000);
    writeLog("INFO", `[Minecraft debug] ${line}`);
    send("minecraft:log", line);
  });
  client.on("data", (message: string) => {
    const line = String(message).slice(-1000);
    writeLog("INFO", `[Minecraft] ${line}`);
    send("minecraft:log", line);
  });
  client.on("error", (error: Error) => {
    const message = error.message || String(error);
    writeLog("ERROR", `Ошибка Minecraft Launcher Core: ${message}`);
    if (!session.process) {
      session.finished = true;
      gameSessions.delete(sessionId);
      publishGameSessions();
      send("minecraft:status", { status: "error", message, sessionId });
    }
  });

  try {
    const child = await client.launch({
      authorization: Authenticator.getAuth(nickname),
      // MCLC derives --gameDir from root. Use the per-session directory here,
      // with shared runtime folders linked above, instead of appending a second --gameDir.
      root: gameDirectory,
      version: { number: version, type: "release", ...(profile.loader !== "vanilla" && profile.loaderProfileId ? { custom: profile.loaderProfileId } : {}) },
      memory: { max: `${runtime.maxRam}G`, min: `${runtime.minRam}G` },
      // MCLC 3.18.1 builds a plain -cp command and ignores arguments.jvm from
      // modern NeoForge metadata. Reuse NeoForge's own JVM module-path arguments.
      customArgs: profile.loader === "neoforge"
        ? await getNeoForgeJvmArguments(profile, gameDirectory)
        : [],
      javaPath: runtime.javaPath
    });
    if (!child) throw new Error("Minecraft Launcher Core не вернул процесс игры.");
    session.process = child;
    child.once("error", error => {
      writeLog("ERROR", `Ошибка процесса Minecraft: ${error.message}`);
      if (!session.finished) {
        session.finished = true;
        gameSessions.delete(sessionId);
        publishGameSessions();
        send("minecraft:status", { status: "error", message: `Ошибка процесса Minecraft: ${error.message}`, sessionId });
      }
    });
    child.once("close", (code, signal) => finishGame(sessionId, code, signal ? `сигнал ${signal}` : "выход"));
    writeLog("INFO", `Процесс Minecraft ${version} создан для сборки «${profile.name}» (PID ${child.pid ?? "неизвестен"}); каталог: ${root}`);
    publishGameSessions();
    send("minecraft:status", { status: "running", message: `Minecraft ${version} • ${profile.name} запущен для ${nickname}. Приятной игры!`, sessionId });
  } catch (error) {
    session.finished = true;
    gameSessions.delete(sessionId);
    const message = error instanceof Error ? error.message : String(error);
    writeLog("ERROR", `Не удалось запустить Minecraft: ${message}`);
    publishGameSessions();
    send("minecraft:status", { status: "error", message, sessionId });
    throw new Error(message);
  }
  return { ok: true };
});

ipcMain.handle("minecraft:stop", async (event, input: { sessionId: string }) => {
  assertTrustedSender(event);
  const session = gameSessions.get(String(input?.sessionId ?? ""));
  const child = session?.process;
  if (!session || !child || child.killed || child.exitCode !== null) {
    throw new Error("Этот экземпляр Minecraft уже не работает.");
  }
  writeLog("WARN", `Запрошено завершение Minecraft (${session.nickname}, PID ${child.pid ?? "неизвестен"}).`);
  send("minecraft:status", { status: "stopping", message: `Завершаем Minecraft (${session.nickname})…`, sessionId: session.id });
  const sent = child.kill();
  if (!sent) throw new Error("Не удалось отправить команду завершения Minecraft.");
  return { ok: true };
});

ipcMain.handle("minecraft:sessions", event => {
  assertTrustedSender(event);
  return Array.from(gameSessions.values())
    .filter(session => !session.finished)
    .map(session => ({ id: session.id, nickname: session.nickname, profileName: session.profileName, status: session.process ? "running" : "starting" }));
});

app.whenReady().then(() => {
  writeLog("INFO", `BebraLauncher ${app.getVersion()} запущен.`);
  createWindow();
  mainWindow?.webContents.once("did-finish-load", () => {
    if (!app.isPackaged) return;
    setTimeout(() => {
      void autoUpdater.checkForUpdates().catch(error => {
        writeLog("ERROR", `Не удалось проверить обновления: ${error instanceof Error ? error.message : String(error)}`);
      });
    }, 2500);
  });
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
process.on("unhandledRejection", reason => {
  const message = reason instanceof Error ? reason.stack || reason.message : String(reason);
  writeLog("ERROR", `Необработанная ошибка Promise: ${message}`);
});
process.once("uncaughtException", error => {
  writeLog("ERROR", `Критическая ошибка процесса лаунчера: ${error.stack || error.message}`);
  app.quit();
});
app.on("window-all-closed", () => { writeLog("INFO", "Все окна закрыты."); if (process.platform !== "darwin") app.quit(); });
