import { createElement, useEffect, useState, type ReactNode } from "react";
import SkinManager from "./SkinManager";
import { Home, Layers3, Download, Shirt, Settings, Newspaper, Play, StopCircle, ChevronDown, Plus, FolderOpen, Sparkles, RefreshCw, FileText, Search, Package, Trash2, Sun, Moon, ArrowLeft, ExternalLink, HeartHandshake, Copy, UserRound, Check } from "lucide-react";

type Tab = "home" | "instances" | "mods" | "versions" | "skins" | "news" | "support" | "settings";
const nav = [
  { id: "home" as const, label: "Главная", icon: Home },
  { id: "instances" as const, label: "Мои сборки", icon: Layers3 },
  { id: "mods" as const, label: "Моды", icon: Package },
  { id: "versions" as const, label: "Версии", icon: Download },
  { id: "skins" as const, label: "Скины", icon: Shirt },
  { id: "news" as const, label: "Новости", icon: Newspaper },
  { id: "support" as const, label: "Поддержите нас", icon: HeartHandshake },
  { id: "settings" as const, label: "Настройки", icon: Settings }
];

function formatMinecraftProgressType(type: string) {
  const value = String(type || "").toLowerCase();
  if (value.includes("asset")) return "Игровые ресурсы";
  if (value.includes("native")) return "Нативные библиотеки";
  if (value.includes("class") || value.includes("librar")) return "Библиотеки Minecraft";
  if (value.includes("version")) return "Файлы версии";
  if (value.includes("forge") || value.includes("fabric") || value.includes("neoforge")) return "Компоненты загрузчика";
  return type || "Загрузка файлов";
}

function supportsBebraSkinMod(version: string) {
  const match = version.match(/(?:neoforge[-_])?(\d+)\.(\d+)\.(\d+)/i);
  return Boolean(match && Number(match[1]) === 21 && Number(match[2]) === 1 && Number(match[3]) >= 268);
}


const SAFE_DESCRIPTION_TAGS = new Set(["p","br","strong","b","em","i","s","del","u","h1","h2","h3","h4","h5","h6","ul","ol","li","blockquote","pre","code","hr","a","img","div","span","table","thead","tbody","tr","th","td","sup","sub","details","summary"]);
function escapeDescriptionText(value: string) {
  return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function safeDescriptionUrl(value: string | null, image = false): string | undefined {
  if (!value) return undefined;
  try { const url = new URL(value, window.location.href); if (url.protocol === "https:" || url.protocol === "http:" || (!image && url.protocol === "mailto:")) return url.href; } catch { /* Invalid URL. */ }
  return undefined;
}
function renderInlineMarkdown(source: string): string {
  const tokens: string[] = [];
  const hold = (html: string) => { const key = "\uE100" + tokens.length + "\uE101"; tokens.push(html); return key; };
  let value = source;
  value = value.replace(/\x60([^\x60]+)\x60/g, (_m, code: string) => hold("<code>" + escapeDescriptionText(code) + "</code>"));
  value = value.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)(?:\s+"([^"]*)")?\)/g, (_m, alt: string, url: string, title: string) => hold('<img src="' + escapeDescriptionText(url) + '" alt="' + escapeDescriptionText(alt) + '"' + (title ? ' title="' + escapeDescriptionText(title) + '"' : "") + ">"));
  value = value.replace(/\[(?:image|изображение)\]\((https?:\/\/[^)\s]+\.(?:png|jpe?g|gif|webp|avif)(?:\?[^)\s]*)?)\)/gi, (_m, url: string) => hold('<img src="' + escapeDescriptionText(url) + '" alt="" loading="lazy">'));
  value = value.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)(?:\s+"([^"]*)")?\)/g, (_m, label: string, url: string, title: string) => {
    const privateUseOnly = /^[\uE000-\uF8FF\d\s]+$/.test(label);
    let fallback = "Открыть ссылку";
    if (/caffeinemc\.net\/donate/i.test(url)) fallback = "Поддержать разработчика";
    else if (/caffeinemc\.net\/discord/i.test(url)) fallback = "Discord";
    else if (/modrinth\.com\/mod\/sodium\/versions/i.test(url)) {
      const loader = url.match(/[?&]l=([a-z]+)/i)?.[1]?.toLowerCase();
      fallback = loader ? "Версии для " + loader.charAt(0).toUpperCase() + loader.slice(1) : "Версии Sodium";
    } else if (/github\.com\/CaffeineMC\/sodium\/wiki/i.test(url)) fallback = "Совместимость драйверов";
    else if (/github\.com\/CaffeineMC\/sodium\/issues/i.test(url)) fallback = "Сообщить об ошибке";
    else if (/^https?:\/\/github\.com\/CaffeineMC\/sodium/i.test(url)) fallback = "Исходный код";
    const visibleLabel = privateUseOnly ? fallback : label;
    return hold('<a href="' + escapeDescriptionText(url) + '"' + (title ? ' title="' + escapeDescriptionText(title) + '"' : "") + ">" + escapeDescriptionText(visibleLabel) + "</a>");
  });
  value = value.replace(/<!--[\s\S]*?-->/g, () => hold(""));
  value = value.replace(/<\/?[a-zA-Z][^>]*>/g, tag => hold(tag));
  value = escapeDescriptionText(value);
  value = value.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/__(.+?)__/g,"<strong>$1</strong>").replace(/~~(.+?)~~/g,"<del>$1</del>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/_(.+?)_/g,"<em>$1</em>");
  return value.replace(/\uE100(\d+)\uE101/g, (_m,index: string) => tokens[Number(index)] || "");
}
function markdownToDescriptionHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g,"\n").split("\n");
  const output: string[] = [];
  let paragraph: string[] = [];
  let list: "ul" | "ol" | null = null;
  let code: string[] | null = null;
  const flushParagraph = () => { if (paragraph.length) output.push("<p>" + paragraph.map(renderInlineMarkdown).join("<br>") + "</p>"); paragraph = []; };
  const closeList = () => { if (list) output.push("</" + list + ">"); list = null; };
  for (const line of lines) {
    const fence = line.match(/^\s*(\x60{3,}|~~~+)/);
    if (fence) { flushParagraph(); closeList(); if (code) { output.push("<pre><code>" + escapeDescriptionText(code.join("\n")) + "</code></pre>"); code = null; } else code = []; continue; }
    if (code) { code.push(line); continue; }
    if (!line.trim()) { flushParagraph(); closeList(); continue; }
    if (/^\s*<!--/.test(line) || /^\s*<\/?(?:center|div|table|details|summary|p|h[1-6]|ul|ol|li|blockquote|img|br)\b/i.test(line)) { flushParagraph(); closeList(); output.push(line); continue; }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) { flushParagraph(); closeList(); const level = heading[1].length; output.push("<h" + level + ">" + renderInlineMarkdown(heading[2]) + "</h" + level + ">"); continue; }
    if (/^\s{0,3}(---+|\*\*\*+|___+)\s*$/.test(line)) { flushParagraph(); closeList(); output.push("<hr>"); continue; }
    const quote = line.match(/^\s{0,3}>\s?(.*)$/);
    if (quote) { flushParagraph(); closeList(); output.push("<blockquote><p>" + renderInlineMarkdown(quote[1]) + "</p></blockquote>"); continue; }
    const item = line.match(/^\s*(?:[-+*]\s+|(\d+)[.)]\s+)(.*)$/);
    if (item) { flushParagraph(); const nextList = item[1] ? "ol" : "ul"; if (list !== nextList) { closeList(); output.push("<" + nextList + ">"); list = nextList; } output.push("<li>" + renderInlineMarkdown(item[2]) + "</li>"); continue; }
    closeList(); paragraph.push(line);
  }
  flushParagraph(); closeList();
  if (code) output.push("<pre><code>" + escapeDescriptionText(code.join("\n")) + "</code></pre>");
  return output.join("\n");
}
function safeDescriptionNodes(markdown: string): ReactNode {
  const parsed = new DOMParser().parseFromString(markdownToDescriptionHtml(markdown), "text/html");
  const renderNode = (node: Node, index: number): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const element = node as Element;
    let tag = element.tagName.toLowerCase();
    const isCenter = tag === "center";
    if (isCenter) tag = "div";
    if (!SAFE_DESCRIPTION_TAGS.has(tag)) return null;
    const children = Array.from(element.childNodes).map((child, childIndex) => renderNode(child, childIndex));
    const props: Record<string, any> = { key: tag + "-" + index };
    if (tag === "a") { const href = safeDescriptionUrl(element.getAttribute("href")); if (href) { props.href = href; props.target = "_blank"; props.rel = "noopener noreferrer"; } }
    if (tag === "img") {
      const src = safeDescriptionUrl(element.getAttribute("src"), true); if (!src) return null;
      props.src = src; props.alt = element.getAttribute("alt") || ""; props.loading = "lazy"; props.referrerPolicy = "no-referrer";
      const width = element.getAttribute("width"), height = element.getAttribute("height");
      if (width && /^\d{1,4}$/.test(width)) props.width = Math.min(Number(width),1600);
      if (height && /^\d{1,4}$/.test(height)) props.height = Math.min(Number(height),1200);
    }
    if (tag === "th" || tag === "td") { const colspan = element.getAttribute("colspan"); if (colspan && /^\d{1,2}$/.test(colspan)) props.colSpan = Math.min(Number(colspan),12); }
    if (tag === "ol") { const start = element.getAttribute("start"); if (start && /^\d{1,4}$/.test(start)) props.start = Number(start); }
    if (isCenter) props.className = "mod-description-center";
    return createElement(tag, props, ...children);
  };
  return Array.from(parsed.body.childNodes).map((node,index) => renderNode(node,index));
}

export default function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [theme, setTheme] = useState<"dark" | "light" | "new-year">(() => {
    const saved = localStorage.getItem("bebra-theme");
    if (saved === "dark" || saved === "light" || saved === "new-year") return saved;

    // На первой установке включаем праздничное оформление в новогодний сезон:
    // с 20 декабря по 14 января включительно (локальное время игрока).
    const now = new Date();
    const month = now.getMonth();
    const day = now.getDate();
    const isNewYearSeason =
      (month === 11 && day >= 20) ||
      (month === 0 && day <= 14);

    return isNewYearSeason ? "new-year" : "dark";
  });
  const [showNewYearGreeting, setShowNewYearGreeting] = useState(false);
  const [profileFilter, setProfileFilter] = useState("");
  type ModrinthProjectDetails = { projectId: string; slug: string; title: string; description: string; body: string; author: string; downloads: number; followers: number; iconUrl?: string; gallery: Array<{ url: string; title?: string; description?: string }>; categories: string[]; gameVersions: string[]; loaders: string[]; license?: string; sourceUrl?: string; issuesUrl?: string; wikiUrl?: string; clientSide?: string; serverSide?: string; publishedAt?: string; updatedAt?: string };
  const [selectedModProject, setSelectedModProject] = useState<ModrinthProjectDetails | null>(null);
  const [loadingModProject, setLoadingModProject] = useState(false);
  type GameProfile = { id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string };
  const [profiles, setProfiles] = useState<GameProfile[]>([]);
  const [skinModPrompt, setSkinModPrompt] = useState<GameProfile | null>(null);
  const [installingSkinMod, setInstallingSkinMod] = useState(false);
  const [profile, setProfile] = useState(() => localStorage.getItem("bebra-active-profile") || "");
  const [newProfile, setNewProfile] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  type ImportVersion = { id: string; gameVersion: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string };
  const [importSource, setImportSource] = useState<{ path: string; versions: ImportVersion[] } | null>(null);
  const [importName, setImportName] = useState("");
  const [importVersionId, setImportVersionId] = useState("");
  const [importing, setImporting] = useState(false);
  const [installLoader, setInstallLoader] = useState<"fabric" | "forge" | "neoforge">("fabric");
  const [loaderVersion, setLoaderVersion] = useState("");
  const [installingLoader, setInstallingLoader] = useState(false);
  type OfflineAccount = { id: string; name: string; type: "offline" };
  const [offlineAccounts, setOfflineAccounts] = useState<OfflineAccount[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("bebra-offline-accounts") || "null");
      if (Array.isArray(saved) && saved.length && saved.every(item => item && typeof item.id === "string" && typeof item.name === "string" && item.type === "offline")) return saved;
    } catch { /* Переносим старый одиночный ник в новый список аккаунтов. */ }
    const legacyNickname = localStorage.getItem("bebra-nickname") || "Player123";
    return [{ id: crypto.randomUUID(), name: legacyNickname, type: "offline" }];
  });
  const [activeAccountId, setActiveAccountId] = useState(() => localStorage.getItem("bebra-active-account") || "");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [newOfflineNickname, setNewOfflineNickname] = useState("");
  const [accountError, setAccountError] = useState("");
  const activeAccount = offlineAccounts.find(item => item.id === activeAccountId) || offlineAccounts[0];
  const nickname = activeAccount?.name || "";
  function updateActiveAccountName(value: string) {
    if (!activeAccount) return;
    setOfflineAccounts(current => current.map(item => item.id === activeAccount.id ? { ...item, name: value } : item));
  }
  function addOfflineAccount() {
    const name = newOfflineNickname.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { setAccountError("Ник: 3–16 символов, только латинские буквы, цифры и _."); return; }
    if (offlineAccounts.some(item => item.name.toLowerCase() === name.toLowerCase())) { setAccountError("Аккаунт с таким ником уже добавлен."); return; }
    const created = { id: crypto.randomUUID(), name, type: "offline" as const };
    setOfflineAccounts(current => [...current, created]);
    setActiveAccountId(created.id);
    setNewOfflineNickname("");
    setAccountError("");
    setAccountMenuOpen(false);
    setNotice(`Добавлен офлайн-аккаунт «${name}».`);
  }
  function removeOfflineAccount(id: string) {
    if (offlineAccounts.length <= 1) { setAccountError("Нельзя удалить последний аккаунт."); return; }
    const target = offlineAccounts.find(item => item.id === id);
    if (!target || !window.confirm(`Удалить офлайн-аккаунт «${target.name}» из лаунчера?`)) return;
    const remaining = offlineAccounts.filter(item => item.id !== id);
    setOfflineAccounts(remaining);
    if (activeAccountId === id) setActiveAccountId(remaining[0].id);
    setAccountError("");
  }
  const [version, setVersion] = useState("1.20.4");
  const [versions, setVersions] = useState<string[]>(["1.20.4"]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [launching, setLaunching] = useState(false);
  type RunningGame = { id: string; nickname: string; profileName: string; status: "starting" | "running" };
  const [gameSessions, setGameSessions] = useState<RunningGame[]>([]);
  const gameRunning = gameSessions.length > 0;
  const [stoppingSessions, setStoppingSessions] = useState<string[]>([]);
  const [status, setStatus] = useState("Готов к запуску");
  const [progress, setProgress] = useState("");
  const [progressPercent, setProgressPercent] = useState<number | null>(null);
  const [recentLogs, setRecentLogs] = useState<string[]>([]);
  const [notice, setNotice] = useState("Офлайн-профиль — это локальный ник. Сервер должен разрешать офлайн-вход.");
  const [minecraftDirectory, setMinecraftDirectory] = useState<{ path: string; exists: boolean; installedVersions: string[] } | null>(null);
  const [runtime, setRuntime] = useState<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>({ javaPath: "", javaVersion: "Проверяем…", minRam: 1, maxRam: 4, totalRam: 8 });
  const [savingRuntime, setSavingRuntime] = useState(false);
  type ModrinthHit = { projectId: string; slug: string; title: string; description: string; author: string; downloads: number; iconUrl?: string };
  type InstalledMod = { projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string };
  const [modQuery, setModQuery] = useState("");
  const [modSort, setModSort] = useState<"downloads" | "follows" | "updated" | "relevance">("downloads");
  const [modCategory, setModCategory] = useState("all");
  const [modGameVersion, setModGameVersion] = useState("profile");
  const [modLoader, setModLoader] = useState("profile");
  const [modResults, setModResults] = useState<ModrinthHit[]>([]);
  const [installedMods, setInstalledMods] = useState<InstalledMod[]>([]);
  const [searchingMods, setSearchingMods] = useState(false);
  const [installingMod, setInstallingMod] = useState("");
  const [loadingInstalledMods, setLoadingInstalledMods] = useState(false);
  type ModrinthVersionOption = { id: string; versionNumber: string; name: string; datePublished: string; versionType: string };
  const [modVersions, setModVersions] = useState<Record<string, ModrinthVersionOption[]>>({});
  const [selectedModVersions, setSelectedModVersions] = useState<Record<string, string>>({});
  const [loadingModVersions, setLoadingModVersions] = useState("");
  type ModrinthUpdate = { projectId: string; title: string; currentVersion: string; latestVersion: string; latestVersionId: string };
  const [modUpdates, setModUpdates] = useState<ModrinthUpdate[]>([]);
  const [checkingModUpdates, setCheckingModUpdates] = useState(false);
  const [modUpdateStatus, setModUpdateStatus] = useState("Нажми кнопку, чтобы проверить обновления.");
  const [updatingMod, setUpdatingMod] = useState("");
  const [availableUpdate, setAvailableUpdate] = useState<string | null>(null);
  const [showUpdateDialog, setShowUpdateDialog] = useState(false);
  const [updateDownloaded, setUpdateDownloaded] = useState(false);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updateError, setUpdateError] = useState("");

  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("bebra-theme", theme); }, [theme]);
  useEffect(() => {
    const now = new Date();
    if (now.getMonth() === 0 && now.getDate() === 1) {
      const greetingKey = `bebra-new-year-greeting-${now.getFullYear()}`;
      if (localStorage.getItem(greetingKey) !== "shown") setShowNewYearGreeting(true);
    }
  }, []);
  function closeNewYearGreeting() {
    localStorage.setItem(`bebra-new-year-greeting-${new Date().getFullYear()}`, "shown");
    setShowNewYearGreeting(false);
  }
  useEffect(() => { if (profile) localStorage.setItem("bebra-active-profile", profile); }, [profile]);
  useEffect(() => {
    localStorage.setItem("bebra-offline-accounts", JSON.stringify(offlineAccounts));
    if (activeAccount && activeAccountId !== activeAccount.id) setActiveAccountId(activeAccount.id);
    if (activeAccount) {
      localStorage.setItem("bebra-active-account", activeAccount.id);
      localStorage.setItem("bebra-nickname", activeAccount.name);
    }
  }, [offlineAccounts, activeAccount, activeAccountId]);
  useEffect(() => {
    if (tab === "mods" && profile) {
    void loadInstalledMods(profile);
    const selected = profiles.find(item => item.id === profile);
    if (selected && ["fabric", "forge", "neoforge"].includes(selected.loader)) void searchMods("");
    else setModResults([]);
  }
  }, [tab, profile, profiles]);
  useEffect(() => {
    const offStatus = window.bebra.onStatus(value => {
      setStatus(value.message);
      setLaunching(value.status === "starting");
      if (value.status === "closed" || value.status === "error") setLaunching(false);
      if (value.sessionId && value.status === "stopping") setStoppingSessions(current => [...new Set([...current, value.sessionId!])]);
      if (value.sessionId && (value.status === "closed" || value.status === "error")) setStoppingSessions(current => current.filter(id => id !== value.sessionId));
      if (value.status === "error") setNotice(value.message);
    });
    const offSessions = window.bebra.onGameSessions(value => setGameSessions(value));
    void window.bebra.getGameSessions().then(setGameSessions).catch(() => undefined);
    const offLog = window.bebra.onLog(value => setRecentLogs(current => [...current.slice(-99), value]));
    const offUpdateAvailable = window.bebra.onUpdateAvailable(value => { setAvailableUpdate(value.version); setShowUpdateDialog(true); setUpdateDownloaded(false); setUpdateError(""); });
    const offUpdateProgress = window.bebra.onUpdateProgress(value => { setUpdateProgress(value.percent); setUpdateBusy(true); });
    const offUpdateDownloaded = window.bebra.onUpdateDownloaded(value => { setAvailableUpdate(value.version); setUpdateDownloaded(true); setUpdateBusy(false); setUpdateProgress(100); setShowUpdateDialog(true); });
    const offUpdateError = window.bebra.onUpdateError(value => { setUpdateError(value.message); setUpdateBusy(false); setShowUpdateDialog(true); });
    const offProgress = window.bebra.onProgress(value => {
      if (value.total > 0) { const percent = Math.max(0, Math.min(100, Math.round(value.task / value.total * 100))); setProgressPercent(percent); setProgress(`${formatMinecraftProgressType(value.type)}: ${percent}%`); }
      else { setProgressPercent(null); setProgress(formatMinecraftProgressType(value.type)); }
    });
    void refreshVersions();
    void loadRuntimeSettings();
    void loadProfiles();
    void loadMinecraftDirectory();
    return () => { offStatus(); offSessions(); offProgress(); offLog(); offUpdateAvailable(); offUpdateProgress(); offUpdateDownloaded(); offUpdateError(); };
  }, []);

  async function loadProfiles() {
    try {
      const items = await window.bebra.getProfiles();
      setProfiles(items);
      const savedId = localStorage.getItem("bebra-active-profile");
      const selected = items.find(item => item.id === savedId) || items[0];
      if (selected) { setProfile(selected.id); setVersion(selected.version); }
    } catch (error) { setNotice(`Не удалось загрузить сборки: ${String(error)}`); }
  }

  async function loadRuntimeSettings() {
    try { setRuntime(await window.bebra.getRuntimeSettings()); }
    catch (error) { setNotice(`Не удалось проверить Java и память: ${String(error)}`); }
  }

  async function saveRamSettings() {
    setSavingRuntime(true);
    try {
      const updated = await window.bebra.saveRuntimeSettings({ minRam: runtime.minRam, maxRam: runtime.maxRam });
      setRuntime(updated);
      setNotice(`Настройки памяти сохранены: ${updated.minRam}–${updated.maxRam} ГБ.`);
    } catch (error) { setNotice(String(error)); }
    finally { setSavingRuntime(false); }
  }

  async function chooseJava() {
    try {
      const updated = await window.bebra.chooseJava();
      setRuntime(updated);
      setNotice(updated.javaPath ? `Java выбрана: ${updated.javaVersion}.` : "Выбор Java отменён.");
    } catch (error) { setNotice(`Не удалось выбрать Java: ${String(error)}`); }
  }

  async function detectJava() {
    try {
      const updated = await window.bebra.detectJava();
      setRuntime(updated);
      setNotice(`Java найдена: ${updated.javaVersion}.`);
    } catch (error) { setNotice(String(error)); }
  }

  async function checkLauncherUpdates() {
    setUpdateError("");
    try { await window.bebra.checkForUpdates(); setNotice("Проверяем обновления BebraLauncher…"); }
    catch (error) { setUpdateError(String(error)); setShowUpdateDialog(true); }
  }

  async function downloadLauncherUpdate() {
    setUpdateBusy(true); setUpdateError(""); setUpdateProgress(0);
    try { await window.bebra.downloadUpdate(); }
    catch (error) { setUpdateBusy(false); setUpdateError(String(error)); }
  }

  async function installLauncherUpdate() {
    try { await window.bebra.installUpdate(); }
    catch (error) { setUpdateError(String(error)); }
  }

  async function openLogs() {
    try { await window.bebra.openLogs(); }
    catch (error) { setNotice(`Не удалось открыть логи: ${String(error)}`); }
  }
  async function showLogFolder() {
    try { await window.bebra.showLogFolder(); }
    catch (error) { setNotice(`Не удалось открыть папку логов: ${String(error)}`); }
  }

  async function loadMinecraftDirectory() {
    try { setMinecraftDirectory(await window.bebra.getMinecraftDirectory()); }
    catch (error) { setNotice(`Не удалось определить папку Minecraft: ${String(error)}`); }
  }

  async function chooseMinecraftDirectory() {
    try {
      const info = await window.bebra.chooseMinecraftDirectory();
      setMinecraftDirectory(info);
      setNotice(info.exists
        ? `Папка Minecraft выбрана. Найдено версий: ${info.installedVersions.length}.`
        : "Папка выбрана. Если в ней нет Minecraft, лаунчер установит нужные файлы.");
    } catch (error) { setNotice(`Не удалось выбрать папку: ${String(error)}`); }
  }

  async function refreshVersions() {
    setLoadingVersions(true);
    try {
      const list = await window.bebra.getVersions();
      if (list.length) { setVersions(list); if (!list.includes(version)) setVersion(list[0]); }
    } catch (error) { setNotice(`Не удалось загрузить список версий: ${String(error)}`); }
    finally { setLoadingVersions(false); }
  }

  async function launchProfileNow(selected: GameProfile) {
    setLaunching(true); setProgress(""); setProgressPercent(0); setStatus(`Подготовка Minecraft ${selected.version}…`);
    try {
      await window.bebra.launchMinecraft({ nickname: nickname.trim(), profileId: selected.id });
    } catch (error) {
      setLaunching(false); setStatus("Не удалось запустить Minecraft"); setNotice(String(error));
    }
  }

  async function launchGame() {
    if (!/^[A-Za-z0-9_]{3,16}$/.test(nickname.trim())) { setNotice("Ник: 3–16 символов, только латинские буквы, цифры и _."); return; }
    const selected = profiles.find(item => item.id === profile);
    if (!selected) { setNotice("Сначала создай или выбери сборку."); return; }

    const neoForgeVersion = selected.loaderVersion || selected.loaderProfileId || "";
    const skinModCompatible = selected.version === "1.21.1" &&
      (selected.loader === "vanilla" || selected.loader === "neoforge" && supportsBebraSkinMod(neoForgeVersion));
    if (skinModCompatible) {
      try {
        const installed = selected.loader === "neoforge"
          ? await window.bebra.hasBebraSkinMod({ profileId: selected.id })
          : false;
        const decision = localStorage.getItem(`bebra-skinmod-choice:${selected.id}`);
        if (!installed && decision !== "declined") {
          setSkinModPrompt(selected);
          return;
        }
      } catch (error) {
        setNotice(`Не удалось проверить Bebra Skin Mod. Игра запустится без него: ${String(error)}`);
      }
    }
    await launchProfileNow(selected);
  }

  async function declineSkinMod() {
    const target = skinModPrompt;
    if (!target) return;
    localStorage.setItem(`bebra-skinmod-choice:${target.id}`, "declined");
    setSkinModPrompt(null);
    await launchProfileNow(target);
  }

  async function acceptSkinMod() {
    const target = skinModPrompt;
    if (!target || installingSkinMod) return;
    setInstallingSkinMod(true);
    setNotice("Подготавливаем Bebra Skin Mod…");
    try {
      let installTarget = target;
      if (installTarget.loader === "vanilla") {
        if (installTarget.id === "legacy-vanilla-profile") {
          const baseName = `${installTarget.name} • Bebra Skin Mod`.slice(0, 32);
          let newName = baseName;
          let suffix = 2;
          while (profiles.some(item => item.name.toLocaleLowerCase() === newName.toLocaleLowerCase())) {
            const ending = ` ${suffix++}`;
            newName = baseName.slice(0, 32 - ending.length) + ending;
          }
          const created = await window.bebra.createProfile({ name: newName, version: installTarget.version });
          setProfiles(current => [...current, created]);
          setProfile(created.id);
          setVersion(created.version);
          setSkinModPrompt(created);
          installTarget = created;
        }
        setNotice("Устанавливаем NeoForge 21.1.268…");
        const updated = await window.bebra.installLoader({
          profileId: installTarget.id,
          loader: "neoforge",
          loaderVersion: "21.1.268"
        });
        setProfiles(current => current.map(item => item.id === updated.id ? updated : item));
        setProfile(updated.id);
        setVersion(updated.version);
        setSkinModPrompt(updated);
        installTarget = updated;
      }

      setNotice("Скачиваем и проверяем Bebra Skin Mod…");
      const result = await window.bebra.installBebraSkinMod({ profileId: installTarget.id });
      localStorage.setItem(`bebra-skinmod-choice:${target.id}`, "accepted");
      setProfiles(current => current.map(item => item.id === installTarget.id ? installTarget : item));
      setProfile(installTarget.id);
      setVersion(installTarget.version);
      setSkinModPrompt(null);
      setNotice(`Bebra Skin Mod ${result.version} установлен. Запускаем Minecraft…`);
      await launchProfileNow(installTarget);
    } catch (error) {
      setNotice(`Не удалось установить Bebra Skin Mod: ${String(error)}`);
    } finally {
      setInstallingSkinMod(false);
    }
  }

  async function stopGame() {
    if (!gameSessions[0]) return;
    setStoppingSessions(current => [...new Set([...current, gameSessions[0].id])]);
    try {
      await window.bebra.stopMinecraft({ sessionId: gameSessions[0]?.id || "" });
      setNotice("Команда завершения Minecraft отправлена.");
    } catch (error) {
      setStoppingSessions(current => current.filter(id => id !== gameSessions[0]?.id));
      setNotice(String(error));
    }
  }

  async function createProfile() {
    const name = newProfile.trim(); if (!name) return;
    try {
      const created = await window.bebra.createProfile({ name, version });
      setProfiles(current => [...current, created]);
      setProfile(created.id);
      setNewProfile("");
      setShowCreate(false);
      setNotice(`Сборка «${created.name}» создана. Её игровые файлы изолированы в отдельной папке.`);
    } catch (error) { setNotice(String(error)); }
  }

  async function chooseImportSource() {
    try {
      const result = await window.bebra.chooseImportSource();
      if (result.canceled || !result.path || !result.versions?.length) return;
      setImportSource({ path: result.path, versions: result.versions });
      setImportName("Импортированная сборка");
      setImportVersionId(result.versions[0].id);
      setNotice(`Найдены версии Minecraft: ${result.versions.length}. Выбери нужную для импорта.`);
    } catch (error) { setNotice(`Не удалось прочитать .minecraft: ${String(error)}`); }
  }

  async function installSelectedLoader() {
    const target = profiles.find(item => item.id === profile);
    if (!target) { setNotice("Сначала выбери сборку."); return; }
    if (target.id === "legacy-vanilla-profile" || target.loader !== "vanilla") { setNotice("Выбери отдельную сборку Bebra Launcher с чистой версией Minecraft."); return; }
    setInstallingLoader(true);
    setNotice(`Подготовка установщика ${installLoader} для Minecraft ${target.version}…`);
    try {
      const updated = await window.bebra.installLoader({ profileId: target.id, loader: installLoader, loaderVersion: loaderVersion.trim() });
      setProfiles(current => current.map(item => item.id === updated.id ? updated : item));
      setNotice(`${updated.loader} ${updated.loaderVersion || "latest"} установлен для сборки «${updated.name}».`);
      setLoaderVersion("");
    } catch (error) { setNotice(`Не удалось установить загрузчик: ${String(error)}`); }
    finally { setInstallingLoader(false); }
  }

  async function importMinecraftProfile() {
    if (!importSource || !importVersionId || !importName.trim()) return;
    setImporting(true);
    try {
      const created = await window.bebra.importMinecraftProfile({ name: importName.trim(), versionId: importVersionId });
      setProfiles(current => [...current, created]);
      setProfile(created.id);
      setVersion(created.version);
      setImportSource(null);
      setImportName("");
      setImportVersionId("");
      setNotice(`Сборка «${created.name}» импортирована в отдельную папку. Исходная .minecraft не изменялась. Тип: ${created.loader}.`);
    } catch (error) { setNotice(`Импорт не выполнен: ${String(error)}`); }
    finally { setImporting(false); }
  }

  async function loadInstalledMods(profileId: string) {
    setLoadingInstalledMods(true);
    try { setInstalledMods(await window.bebra.getInstalledMods({ profileId })); }
    catch (error) { setInstalledMods([]); setNotice(String(error)); }
    finally { setLoadingInstalledMods(false); }
  }

  async function searchMods(query = modQuery) {
    const selected = profiles.find(item => item.id === profile);
    if (!selected) { setNotice("Сначала выбери сборку."); return; }
    const gameVersion = modGameVersion === "profile" ? selected.version : modGameVersion;
    const loader = (modLoader === "profile" ? selected.loader : modLoader) as "fabric" | "forge" | "neoforge" | "quilt";
    if (!["fabric", "forge", "neoforge", "quilt"].includes(loader)) {
      setNotice("Для каталога выбери Fabric, Forge, NeoForge или Quilt.");
      return;
    }
    setSearchingMods(true);
    try {
      const results = await window.bebra.searchModrinth({
        profileId: profile, query, gameVersion, loader,
        sort: modSort, category: modCategory === "all" ? undefined : modCategory
      });
      setModResults(results);
      if (!results.length) setNotice("Modrinth ничего не нашёл. Попробуй изменить фильтры.");
    } catch (error) { setNotice(`Ошибка поиска Modrinth: ${String(error)}`); }
    finally { setSearchingMods(false); }
  }

  async function checkForModUpdates() {
    if (!profile) { setModUpdateStatus("Сначала выбери сборку."); return; }
    setCheckingModUpdates(true);
    setModUpdateStatus("Проверяем обновления Modrinth…");
    try {
      const updates = await window.bebra.checkModrinthUpdates({ profileId: profile });
      setModUpdates(updates);
      const message = updates.length ? `Доступно обновлений: ${updates.length}.` : "Все установленные через BebraLauncher моды актуальны.";
      setModUpdateStatus(message);
      setNotice(message);
    } catch (error) {
      const message = `Ошибка проверки: ${String(error)}`;
      setModUpdateStatus(message);
      setNotice(message);
    } finally { setCheckingModUpdates(false); }
  }

  async function updateMod(item: ModrinthUpdate) {
    if (!profile || !window.confirm(`Обновить «${item.title}» с версии ${item.currentVersion} до ${item.latestVersion}?`)) return;
    setUpdatingMod(item.projectId);
    try {
      setInstalledMods(await window.bebra.updateModrinthMod({ profileId: profile, projectId: item.projectId, versionId: item.latestVersionId }));
      setModUpdates(current => current.filter(update => update.projectId !== item.projectId));
      setNotice(`Мод «${item.title}» обновлён.`);
    } catch (error) { setNotice(`Не удалось обновить мод: ${String(error)}`); }
    finally { setUpdatingMod(""); }
  }

  async function openModProject(projectId: string, fallbackAuthor?: string) {
    if (!profile) return;
    setLoadingModProject(true); setSelectedModProject(null);
    try { const details = await window.bebra.getModrinthProject({ profileId: profile, projectId }); setSelectedModProject({ ...details, author: fallbackAuthor || details.author }); }
    catch (error) { setNotice(`Не удалось открыть страницу проекта Modrinth: ${String(error)}`); }
    finally { setLoadingModProject(false); }
  }

  async function loadModVersions(projectId: string) {
    if (!profile) return;
    setLoadingModVersions(projectId);
    try {
      const versions = await window.bebra.getModrinthVersions({ profileId: profile, projectId });
      setModVersions(current => ({ ...current, [projectId]: versions }));
      setSelectedModVersions(current => ({ ...current, [projectId]: versions[0]?.id || "" }));
      if (!versions.length) setNotice("Для этой сборки совместимые версии не найдены.");
    } catch (error) { setNotice(`Не удалось получить версии мода: ${String(error)}`); }
    finally { setLoadingModVersions(""); }
  }

  async function installMod(projectId: string, versionId?: string) {
    if (!profile) return;
    setInstallingMod(projectId);
    try {
      const result = await window.bebra.installModrinthMod({ profileId: profile, projectId, ...(versionId ? { versionId } : {}) });
      setInstalledMods(result.installed);
      setNotice(result.added > 1 ? `Мод установлен вместе с ${result.added - 1} обязательными зависимостями.` : "Мод успешно установлен.");
    } catch (error) { setNotice(`Не удалось установить мод: ${String(error)}`); }
    finally { setInstallingMod(""); }
  }

  async function uninstallMod(projectId: string) {
    if (!profile || !window.confirm("Удалить этот мод, установленный через BebraLauncher?")) return;
    try {
      setInstalledMods(await window.bebra.removeModrinthMod({ profileId: profile, projectId }));
      setNotice("Мод удалён из этой сборки.");
    } catch (error) { setNotice(String(error)); }
  }

  async function deleteProfile(id: string) {
    const target = profiles.find(item => item.id === id);
    if (!target) return;
    if (profiles.length <= 1) { setNotice("Нужно оставить хотя бы одну сборку."); return; }
    if (!window.confirm(`Убрать сборку «${target.name}» из списка? Файлы и миры останутся на диске.`)) return;
    try {
      await window.bebra.deleteProfile({ id });
      const next = profiles.filter(item => item.id !== id);
      setProfiles(next);
      if (profile === id) { setProfile(next[0].id); setVersion(next[0].version); }
      setNotice(`Сборка «${target.name}» удалена из списка. Её файлы сохранены.`);
    } catch (error) { setNotice(String(error)); }
  }

  async function changeProfileVersion(id: string, nextVersion: string) {
    try {
      const updated = await window.bebra.updateProfileVersion({ id, version: nextVersion });
      setProfiles(current => current.map(item => item.id === id ? updated : item));
      if (profile === id) setVersion(updated.version);
      setNotice(`Для сборки «${updated.name}» выбрана Minecraft ${updated.version}.`);
    } catch (error) { setNotice(String(error)); }
  }

  async function openProfileFolder(id: string) {
    try { await window.bebra.openProfileFolder({ id }); }
    catch (error) { setNotice(String(error)); }
  }

  async function openProfileMods(id: string) {
    try {
      await window.bebra.openProfileMods({ id });
      setNotice("Открыта папка mods. Открыта папка mods выбранной сборки.");
    } catch (error) { setNotice(String(error)); }
  }


  const title = nav.find(x => x.id === tab)?.label ?? "BebraLauncher";
  const activeModProfile = profiles.find(item => item.id === profile);
  const modFiltersMatchProfile = Boolean(activeModProfile &&
    (modGameVersion === "profile" || modGameVersion === activeModProfile.version) &&
    (modLoader === "profile" || modLoader === activeModProfile.loader));

  return <div className={`app-shell ${theme === "new-year" ? "new-year-theme" : ""}`} data-theme={theme}>
    <div className="newyear-garland" aria-hidden="true"/>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">B</div><div><strong>BEBRA<span>LAUNCHER</span></strong><small>PLAY YOUR WAY</small></div></div>
      <div className="nav-caption">МЕНЮ</div>
      <nav>{nav.map(item => { const Icon = item.icon; return <button key={item.id} className={`nav-item ${tab === item.id ? "active" : ""}`} onClick={() => setTab(item.id)}><Icon size={18}/><span>{item.label}</span></button>; })}</nav>
      <div className="sidebar-bottom"><div className="mini-status"><span className="status-dot"/> {launching ? "Запуск игры" : gameRunning ? "Minecraft запущен" : "Лаунчер готов"}</div><small>BUILD 1.5.0 • MODRINTH</small></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><div className="eyebrow">BEBRACRAFT PROJECT</div><h1>{title}</h1></div><div className="top-actions account-area"><button className="account-chip" onClick={() => { setAccountMenuOpen(value => !value); setAccountError(""); }} aria-expanded={accountMenuOpen}><div className="avatar">{nickname.slice(0,1).toUpperCase()}</div><div><b>{nickname}</b><small>Офлайн-профиль</small></div><ChevronDown size={15}/></button>{accountMenuOpen && <div className="account-menu"><div className="account-menu-heading">МОИ АККАУНТЫ</div>{offlineAccounts.map(item => <div className={`account-menu-row ${activeAccount?.id === item.id ? "active" : ""}`} key={item.id}><button className="account-select" onClick={() => { setActiveAccountId(item.id); setAccountMenuOpen(false); setAccountError(""); }}><UserRound size={15}/><span>{item.name}<small>Офлайн-профиль</small></span>{activeAccount?.id === item.id && <Check size={15}/>}</button><button className="account-remove" title={`Удалить ${item.name}`} onClick={() => removeOfflineAccount(item.id)}><Trash2 size={14}/></button></div>)}<div className="account-add"><div className="account-menu-heading">ДОБАВИТЬ ОФЛАЙН-АККАУНТ</div><input value={newOfflineNickname} maxLength={16} onChange={event => { setNewOfflineNickname(event.target.value); setAccountError(""); }} onKeyDown={event => { if (event.key === "Enter") addOfflineAccount(); }} placeholder="Например, BebraPlayer"/><button className="primary-small" onClick={addOfflineAccount}><Plus size={14}/> Добавить аккаунт</button>{accountError && <small className="account-error">{accountError}</small>}</div></div>}</div></header>
      {tab === "home" && <>
        <section className="hero"><div className="hero-glow"/><div className="hero-copy"><div className="pill"><Sparkles size={13}/> ТВОЙ МИР — ТВОИ ПРАВИЛА</div><h2>Время играть.<br/><span>Твой Minecraft.</span></h2><p>Выбери сборку — BebraLauncher запустит Minecraft в её собственном каталоге. Миры, настройки и будущие моды разных сборок не смешиваются.</p>
          <div className="launch-controls"><label>ОФЛАЙН-НИК<input value={nickname} maxLength={16} onChange={e => updateActiveAccountName(e.target.value)} placeholder="Например, Player123"/></label><label>ВЕРСИЯ MINECRAFT<select value={profiles.find(item => item.id === profile)?.version || version} disabled={profiles.find(item => item.id === profile)?.loader !== "vanilla"} onChange={e => { setVersion(e.target.value); if (profile) void changeProfileVersion(profile, e.target.value); }}>{versions.map(v => <option key={v} value={v}>{v}</option>)}</select></label></div>
          <div className="hero-buttons"><button className="play-button" disabled={launching} onClick={() => void launchGame()}><Play size={18} fill="currentColor"/> {launching ? "ЗАПУСК…" : gameRunning ? "ЗАПУСТИТЬ ЕЩЁ" : "ИГРАТЬ"}</button><button className="secondary-button" onClick={() => void refreshVersions()} disabled={loadingVersions}><RefreshCw size={15}/> {loadingVersions ? "Обновление…" : "Обновить версии"}</button></div>
        </div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><img className="shlepa-minecart" src="https://i.postimg.cc/HxWRhy9X/shlepa-v-vagonetke-no-bg-preview-%28carve-photos%29.png" alt="Шлёпа в майнкрафтовской вагонетке"/><div className="floating-tag">JAVA EDITION <b>●</b></div></div><div className="hero-footer"><span><i/> {status.toUpperCase()}</span><span>1.5.0</span></div></section>
        {gameSessions.length > 0 && <div className="launch-status"><b>Запущенные игры</b>{gameSessions.map(session => <div key={session.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,marginTop:8}}><span>{session.nickname} · {session.profileName} · {session.status === "starting" ? "Запускается" : "Работает"}</span><button className="secondary-button" disabled={stoppingSessions.includes(session.id)} onClick={() => void window.bebra.stopMinecraft({sessionId:session.id}).then(() => setStoppingSessions(current => [...new Set([...current,session.id])])).catch(error => setNotice(String(error)))}><StopCircle size={14}/> {stoppingSessions.includes(session.id) ? "Завершение…" : "Остановить"}</button></div>)}</div>}
        <div className="launch-status"><b>{status}</b><span>{progress || "Уже имеющиеся игровые файлы будут переиспользованы; недостающие лаунчер докачает."}</span>{launching && <div className="launch-progress-track"><div className="launch-progress-fill" style={{ width: `${progressPercent ?? 0}%` }}/></div>}</div>
        <div className="minecraft-location"><div><b>Папка Minecraft</b><small>{minecraftDirectory?.path || "Определяем расположение…"}</small><em>{minecraftDirectory?.exists ? `Найдено папок версий: ${minecraftDirectory.installedVersions.length}` : "Папка пока не найдена — будет создана при запуске"}</em></div><button className="secondary-button" onClick={() => void chooseMinecraftDirectory()}><FolderOpen size={15}/> Выбрать папку</button></div>
        <div className="section-heading"><div><div className="eyebrow">БЫСТРЫЙ ДОСТУП</div><h3>Твоя игровая зона</h3></div><button className="text-button" onClick={() => setTab("instances")}>Все сборки <span>→</span></button></div>
        <section className="quick-grid"><button className="quick-card" onClick={() => setTab("mods")}><div className="quick-icon green"><Package/></div><b>Менеджер модов</b><small>Поиск, установка и обновления</small><span className="card-arrow">↗</span></button><button className="quick-card" onClick={() => setTab("instances")}><div className="quick-icon blue"><Layers3/></div><b>Мои профили</b><small>Сборки и игровые каталоги</small><span className="card-arrow">↗</span></button><button className="quick-card" onClick={() => setTab("versions")}><div className="quick-icon red"><Download/></div><b>Версии Minecraft</b><small>Официальные релизы игры</small><span className="card-arrow">↗</span></button></section><section className="home-server-banner"><img className="home-server-mark" src="/bebracraft-logo.webp" alt="Логотип BebraCraft"/><div className="home-server-copy"><span className="eyebrow">НАШ MINECRAFT-СЕРВЕР</span><b>BebraCraft</b><p>Бебракрафт — сервер, где правит Шлёпа! Заходи играть вместе с нами.</p></div><a href="https://bebracraft.ru" target="_blank" rel="noreferrer">На сайт сервера <ExternalLink size={14}/></a></section><section className="home-support-banner"><div className="home-support-icon"><HeartHandshake size={20}/></div><div><b>Нравится BebraLauncher и BebraCraft?</b><p>Поддержи развитие наших проектов — твоя помощь помогает нам выпускать обновления.</p></div><button className="secondary-button" onClick={() => setTab("support")}>Поддержать проект <span>→</span></button></section>
      </>}
      {tab === "instances" && <section className="content-panel"><div className="panel-head"><div><div className="eyebrow">ИГРОВЫЕ ПРОФИЛИ</div><h2>Мои сборки</h2><p>Каждая новая сборка получает отдельный игровой каталог с собственными мирами, настройками и папками для модов, ресурспаков и шейдеров. Можно импортировать установленную версию из обычной .minecraft: Bebra Launcher скопирует игровые файлы в отдельную папку и не изменит оригинал. Можно запускать vanilla-сборки и сборки с установленными Fabric, Forge и NeoForge. Каждая сборка использует собственный игровой каталог.</p></div><div className="profile-actions"><button className="secondary-button" onClick={() => void chooseImportSource()}><FolderOpen size={15}/> Импорт из .minecraft</button><button className="primary-small" onClick={() => setShowCreate(v => !v)}><Plus size={16}/> Создать сборку</button></div></div><div className="create-profile" style={{ alignItems: "center", flexWrap: "wrap" }}><b style={{ width: "100%" }}>УСТАНОВКА ЗАГРУЗЧИКА</b><select aria-label="Сборка для установки загрузчика" value={profile} onChange={e => { const target = profiles.find(item => item.id === e.target.value); setProfile(e.target.value); if (target) setVersion(target.version); }} style={{ minWidth: 180 }}>{profiles.map(item => <option key={item.id} value={item.id}>{item.name} • {item.version}</option>)}</select><select aria-label="Тип загрузчика" value={installLoader} onChange={e => setInstallLoader(e.target.value as "fabric" | "forge" | "neoforge")}><option value="fabric">Fabric</option><option value="forge">Forge</option><option value="neoforge">NeoForge</option></select><input value={loaderVersion} onChange={e => setLoaderVersion(e.target.value)} placeholder={installLoader === "fabric" ? "Версия Fabric (пусто = последняя)" : installLoader === "forge" ? "Версия Forge, например 52.0.28" : "Версия NeoForge, например 21.1.238"} style={{ minWidth: 220, flex: 1 }}/><button className="primary-small" disabled={installingLoader || !profiles.find(item => item.id === profile) || profiles.find(item => item.id === profile)?.loader !== "vanilla" || profile === "legacy-vanilla-profile" || (installLoader !== "fabric" && !loaderVersion.trim())} onClick={() => void installSelectedLoader()}>{installingLoader ? "УСТАНОВКА…" : "Установить загрузчик"}</button><small style={{ width: "100%" }}>Minecraft {profiles.find(item => item.id === profile)?.version || "—"}. Установка выполняется только в отдельную папку выбранной сборки. Для Forge и NeoForge укажи точную версию загрузчика; для Fabric поле можно оставить пустым.</small></div>{importSource && <div className="create-profile import-profile"><div className="import-source-label"><b>Источник:</b><small>{importSource.path}</small></div><input value={importName} maxLength={32} onChange={e => setImportName(e.target.value)} placeholder="Название сборки"/><select value={importVersionId} onChange={e => setImportVersionId(e.target.value)}>{importSource.versions.map(item => <option key={item.id} value={item.id}>{item.gameVersion} • {item.loader}{item.loaderVersion ? ` ${item.loaderVersion}` : ""} ({item.id})</option>)}</select><button className="primary-small" disabled={importing || !importName.trim()} onClick={() => void importMinecraftProfile()}>{importing ? "ИМПОРТ…" : "Импортировать"}</button><button className="secondary-button" disabled={importing} onClick={() => setImportSource(null)}>Отмена</button></div>}{showCreate && <div className="create-profile"><input autoFocus value={newProfile} maxLength={32} onChange={e => setNewProfile(e.target.value)} onKeyDown={e => e.key === "Enter" && createProfile()} placeholder="Название новой сборки"/><button className="primary-small" onClick={createProfile}>Создать</button><button className="secondary-button" onClick={() => setShowCreate(false)}>Отмена</button></div>}<div className="profile-list-tools"><input value={profileFilter} onChange={e => setProfileFilter(e.target.value)} placeholder="Найти сборку по названию, версии или загрузчику…"/><span>{profiles.filter(item => `${item.name} ${item.version} ${item.loader}`.toLowerCase().includes(profileFilter.toLowerCase())).length} / {profiles.length}</span></div>{profiles.filter(item => `${item.name} ${item.version} ${item.loader}`.toLowerCase().includes(profileFilter.toLowerCase())).map((item, index) => <div className={`instance-card ${profile === item.id ? "selected-instance" : ""}`} key={item.id} onClick={() => { setProfile(item.id); setVersion(item.version); }}><div className="instance-icon">MC</div><div className="instance-info"><b>{item.name}</b><small>{item.id === "legacy-vanilla-profile" ? "Существующая папка Minecraft" : "Изолированная сборка"} • {item.loader}{item.loaderVersion ? ` ${item.loaderVersion}` : ""} • {item.version}</small><small className="instance-path">{item.directory}</small><div className="instance-tools"><select aria-label={`Версия Minecraft для ${item.name}`} disabled={item.loader !== "vanilla"} value={item.version} onClick={e => e.stopPropagation()} onChange={e => { e.stopPropagation(); void changeProfileVersion(item.id, e.target.value); }}>{versions.map(v => <option key={v} value={v}>{v}</option>)}</select><button className="secondary-button" onClick={e => { e.stopPropagation(); void openProfileFolder(item.id); }}><FolderOpen size={13}/> Папка</button><button className="secondary-button" onClick={e => { e.stopPropagation(); void openProfileMods(item.id); }}>mods</button></div></div>{profile === item.id && <span className="tag">ВЫБРАНА</span>}{item.id !== "legacy-vanilla-profile" && <button className="icon-button" title="Убрать сборку из списка (файлы сохранятся)" onClick={e => { e.stopPropagation(); void deleteProfile(item.id); }}>×</button>}</div>)}</section>}
      {tab === "mods" && <section className="content-panel">
        <div className="eyebrow">MODRINTH • КАТАЛОГ МОДОВ</div>
        <h2>Моды для твоей сборки</h2>
        <p>Поиск показывает моды, совместимые с выбранной версией Minecraft и установленным загрузчиком. Скачивание идёт в отдельную папку mods выбранной сборки.</p>
        <div className="mod-toolbar">
          <label>АКТИВНАЯ СБОРКА
            <select value={profile} onChange={e => { const target = profiles.find(item => item.id === e.target.value); setProfile(e.target.value); if (target) setVersion(target.version); }}>
              {profiles.map(item => <option key={item.id} value={item.id}>{item.name} • {item.version} • {item.loader}</option>)}
            </select>
          </label>
          <div className="mod-profile-info">{profiles.find(item => item.id === profile)?.loader === "vanilla" || profiles.find(item => item.id === profile)?.loader === "unknown"
            ? "Для каталога сначала установи Fabric, Forge или NeoForge в этой сборке."
            : `Minecraft ${profiles.find(item => item.id === profile)?.version} • ${profiles.find(item => item.id === profile)?.loader}`}</div>
        </div>
        <form className="mod-search" onSubmit={e => { e.preventDefault(); void searchMods(); }}>
          <input value={modQuery} onChange={e => setModQuery(e.target.value)} placeholder="Найти мод по названию, например Create или Sodium"/>
          <button className="primary-small" type="submit" disabled={searchingMods}><Search size={15}/>{searchingMods ? "ПОИСК…" : "НАЙТИ МОДЫ"}</button>
        </form>
        <div className="mod-filter-panel">
          <div className="mod-filter-heading"><b>ФИЛЬТРЫ КАТАЛОГА</b><button type="button" className="mod-filter-reset" onClick={() => { setModSort("downloads"); setModCategory("all"); setModGameVersion("profile"); setModLoader("profile"); }}>СБРОСИТЬ</button></div>
          <label>СОРТИРОВКА
            <select value={modSort} onChange={e => setModSort(e.target.value as typeof modSort)}>
              <option value="downloads">По популярности</option><option value="follows">По подписчикам</option><option value="updated">По обновлению</option><option value="relevance">По релевантности</option>
            </select>
          </label>
          <label>ВЕРСИЯ MINECRAFT
            <select value={modGameVersion} onChange={e => setModGameVersion(e.target.value)}>
              <option value="profile">Версия выбранной сборки ({profiles.find(item => item.id === profile)?.version || "—"})</option>
              {versions.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>ЗАГРУЗЧИК
            <select value={modLoader} onChange={e => setModLoader(e.target.value)}>
              <option value="profile">Загрузчик сборки ({profiles.find(item => item.id === profile)?.loader || "—"})</option>
              <option value="fabric">Fabric</option><option value="forge">Forge</option><option value="neoforge">NeoForge</option><option value="quilt">Quilt</option>
            </select>
          </label>
          <label>КАТЕГОРИЯ
            <select value={modCategory} onChange={e => setModCategory(e.target.value)}>
              <option value="all">Все категории</option><option value="optimization">Оптимизация</option><option value="technology">Технологии</option><option value="magic">Магия</option><option value="adventure">Приключения</option><option value="worldgen">Генерация мира</option><option value="decoration">Декор</option><option value="utility">Утилиты</option><option value="equipment">Экипировка</option><option value="library">Библиотеки</option><option value="food">Еда</option><option value="mobs">Мобы</option><option value="transportation">Транспорт</option>
            </select>
          </label>
          <button type="button" className="secondary-button mod-filter-apply" disabled={searchingMods} onClick={() => void searchMods()}>{searchingMods ? "ПРИМЕНЯЕМ…" : "ПРИМЕНИТЬ ФИЛЬТРЫ"}</button>
          {(modGameVersion !== "profile" && modGameVersion !== profiles.find(item => item.id === profile)?.version || modLoader !== "profile" && modLoader !== profiles.find(item => item.id === profile)?.loader) && <p className="mod-filter-warning">Ты просматриваешь моды не для активной сборки. Установка будет доступна только для совместимых с ней модов.</p>}
        </div>

        {selectedModProject && <section className="mod-project-page">
          <div className="mod-project-top"><button className="secondary-button" onClick={() => setSelectedModProject(null)}><ArrowLeft size={14}/> Назад к каталогу</button><span className="mod-project-kicker">MODRINTH • СТРАНИЦА ПРОЕКТА</span></div>
          <div className="mod-project-heading">
            {selectedModProject.iconUrl ? <img src={selectedModProject.iconUrl} alt="" /> : <div className="mod-placeholder"><Package size={28}/></div>}
            <div><h3>{selectedModProject.title}</h3><p>{selectedModProject.description}</p><small>Автор / команда: {selectedModProject.author}</small></div>
            <button className="primary-small" disabled={!modFiltersMatchProfile || Boolean(installingMod) || installedMods.some(mod => mod.projectId === selectedModProject.projectId)} onClick={() => void installMod(selectedModProject.projectId, selectedModVersions[selectedModProject.projectId])}>{installedMods.some(mod => mod.projectId === selectedModProject.projectId) ? "УСТАНОВЛЕН" : !modFiltersMatchProfile ? "НЕ ДЛЯ СБОРКИ" : "УСТАНОВИТЬ"}</button>
          </div>
          <div className="mod-project-stats"><span><b>{selectedModProject.downloads.toLocaleString("ru-RU")}</b> загрузок</span><span><b>{selectedModProject.followers.toLocaleString("ru-RU")}</b> подписчиков</span><span><b>{selectedModProject.license || "Не указана"}</b> лицензия</span><span><b>{selectedModProject.clientSide || "unknown"} / {selectedModProject.serverSide || "unknown"}</b> клиент / сервер</span></div>
          <div className="mod-project-tags">{selectedModProject.loaders.map(item => <span key={item}>{item}</span>)}{selectedModProject.categories.map(item => <span key={item}>{item}</span>)}{selectedModProject.gameVersions.slice(0, 18).map(item => <span key={item}>{item}</span>)}</div>
          {selectedModProject.gallery.length > 0 && <><h4>Скриншоты и галерея</h4><div className="mod-gallery">{selectedModProject.gallery.map((image, index) => <a key={image.url} href={image.url} target="_blank" rel="noreferrer"><img src={image.url} alt={image.title || ("Скриншот " + (index + 1))}/>{image.title && <small>{image.title}</small>}</a>)}</div></>}
          <h4>Описание проекта</h4><div className="mod-project-body">{selectedModProject.body ? safeDescriptionNodes(selectedModProject.body) : <p>Автор не добавил подробное описание.</p>}</div>
          <div className="mod-project-links">{selectedModProject.sourceUrl && <a href={selectedModProject.sourceUrl} target="_blank" rel="noreferrer">Исходный код <ExternalLink size={12}/></a>}{selectedModProject.wikiUrl && <a href={selectedModProject.wikiUrl} target="_blank" rel="noreferrer">Wiki <ExternalLink size={12}/></a>}{selectedModProject.issuesUrl && <a href={selectedModProject.issuesUrl} target="_blank" rel="noreferrer">Сообщить об ошибке <ExternalLink size={12}/></a>}</div>
        </section>}
        <div className="mod-section-heading"><b>{modQuery.trim() ? "Результаты поиска" : "Популярные моды для этой сборки"}</b><span>{modResults.length} модов</span></div>
        <div className="mod-results">
          {modResults.map(item => <article className="mod-result" key={item.projectId}>
            {item.iconUrl ? <img src={item.iconUrl} alt="" /> : <div className="mod-placeholder"><Package size={22}/></div>}
            <div className="mod-result-copy"><b>{item.title}</b><small>Автор: {item.author} • Загрузок: {item.downloads.toLocaleString("ru-RU")}</small><p>{item.description}</p></div>
            <div className="mod-result-actions">
              <button className="secondary-button" disabled={loadingModProject} onClick={() => void openModProject(item.projectId, item.author)}>{loadingModProject ? "ОТКРЫВАЕМ…" : "ПОДРОБНЕЕ"}</button>
              <button className="secondary-button" disabled={loadingModVersions === item.projectId || Boolean(installingMod) || installedMods.some(mod => mod.projectId === item.projectId)} onClick={() => void loadModVersions(item.projectId)}>{loadingModVersions === item.projectId ? "ЗАГРУЗКА…" : "ВЕРСИИ"}</button>
              <button className="primary-small" disabled={!modFiltersMatchProfile || Boolean(installingMod) || installedMods.some(mod => mod.projectId === item.projectId)} onClick={() => void installMod(item.projectId, selectedModVersions[item.projectId])}>{installingMod === item.projectId ? "СКАЧИВАЕМ…" : installedMods.some(mod => mod.projectId === item.projectId) ? "УСТАНОВЛЕН" : !modFiltersMatchProfile ? "НЕ ДЛЯ СБОРКИ" : "УСТАНОВИТЬ"}</button>
              {modVersions[item.projectId]?.length ? <select className="mod-version-select" aria-label={`Версия мода ${item.title}`} value={selectedModVersions[item.projectId] || modVersions[item.projectId][0].id} onChange={e => setSelectedModVersions(current => ({ ...current, [item.projectId]: e.target.value }))}>
                {modVersions[item.projectId].map(v => <option key={v.id} value={v.id}>{v.versionNumber} • {v.versionType}</option>)}
              </select> : null}
            </div>
          </article>)}
          {!modResults.length && <div className="mod-empty">{searchingMods ? "Подбираем популярные моды для выбранной сборки…" : modQuery.trim() ? "Ничего не найдено. Попробуй другое название." : "Для этой сборки пока не удалось загрузить каталог. Попробуй обновить поиск."}</div>}
        </div>
        <div className="mod-section-heading"><b>Установленные через BebraLauncher</b><span>{installedMods.length} файлов модов</span></div>
        <div className="mod-update-toolbar"><button className="secondary-button" disabled={checkingModUpdates || !installedMods.length} onClick={() => void checkForModUpdates()}>{checkingModUpdates ? "ПРОВЕРЯЕМ…" : "ПРОВЕРИТЬ ОБНОВЛЕНИЯ"}</button><span role="status">{modUpdateStatus}</span></div>
        {modUpdates.map(item => <div className="installed-mod" key={item.projectId}><div><b>{item.title}</b><small>{item.currentVersion} → {item.latestVersion}</small></div><button className="primary-small" disabled={Boolean(updatingMod)} onClick={() => void updateMod(item)}>{updatingMod === item.projectId ? "ОБНОВЛЯЕМ…" : "ОБНОВИТЬ"}</button></div>)}
        {loadingInstalledMods ? <div className="mod-empty">Загружаем список…</div> : installedMods.length ? installedMods.map(item => <div className="installed-mod" key={item.projectId}><div><b>{item.title}</b><small>{item.fileName} • версия {item.versionNumber}</small></div><button className="secondary-button" onClick={() => void uninstallMod(item.projectId)}><Trash2 size={14}/> Удалить</button></div>) : <div className="mod-empty">Пока нет модов, установленных через каталог BebraLauncher. Ручные JAR-файлы не затрагиваются.</div>}
      </section>}
      {tab === "versions" && <section className="content-panel"><div className="eyebrow">БИБЛИОТЕКА MINECRAFT</div><h2>Версии игры</h2><p>Список релизов загружается из официального манифеста Mojang. Выбор версии доступен на главной странице.</p><button className="secondary-button" onClick={() => void refreshVersions()} disabled={loadingVersions}><RefreshCw size={15}/> {loadingVersions ? "Загрузка…" : "Обновить список"}</button><div className="feature-list"><div><b>{versions.length} релизов</b><small>Получено из манифеста Mojang</small></div><div><b>{version}</b><small>Сейчас выбрана</small></div></div></section>}
      {tab === "skins" && <SkinManager />}
      {tab === "support" && <section className="content-panel support-page">
        <div className="eyebrow">BEBRA STUDIO • НАШ ПРОЕКТ</div>
        <h2>Поддержите нас</h2>
        <p> BebraLauncher создан командой Bebra Studio. А ещё у нас есть собственный Minecraft-сервер BebraCraft — будем рады видеть тебя в игре!</p>
        <div className="support-hero">
          <img className="support-mark" src="/bebracraft-logo.webp" alt="Логотип BebraCraft"/>
          <div><span className="support-kicker">MINECRAFT JAVA SERVER</span><h3>BebraCraft</h3><p>Заходи на сервер, исследуй мир и играй вместе с сообществом.</p></div>
        </div>
        <div className="support-server-card">
          <div><small>АДРЕС СЕРВЕРА</small><b>play.bebracraft.ru</b></div>
          <button className="primary-small" onClick={() => { void navigator.clipboard.writeText("play.bebracraft.ru").then(() => setNotice("Адрес play.bebracraft.ru скопирован!")).catch(() => setNotice("Не удалось скопировать адрес. Выдели его и скопируй вручную.")); }}><Copy size={14}/> КОПИРОВАТЬ IP</button>
        </div>
        <a className="support-site-link" href="https://bebracraft.ru" target="_blank" rel="noreferrer"><ExternalLink size={16}/> Открыть сайт BebraCraft</a>
        <div className="support-note"><HeartHandshake size={18}/><span><b>Спасибо, что поддерживаешь проект!</b><small>Даже просто играя на сервере и рассказывая о нём друзьям, ты помогаешь BebraCraft развиваться.</small></span></div>
      </section>}
      {tab === "news" && <section className="content-panel"><div className="eyebrow">ОБНОВЛЕНИЯ</div><h2>Новости</h2><div className="news-card"><div className="news-date">15 ДЕКАБРЯ 2026 • РЕЛИЗ 1.0.0</div><h3>Первый официальный релиз BebraLauncher!</h3><p>BebraLauncher 1.0.0 — первый официальный релиз лаунчера BebraCraft. Спасибо всем, кто следил за разработкой и помогал проекту стать лучше. Это только начало — впереди новые обновления и возможности!</p></div><div className="news-card"><div className="news-date">08 ДЕКАБРЯ 2026 • DEVLOG 002</div><h3>BebraLauncher учится запускать Minecraft</h3><p>Добавлен первый этап установки и запуска чистого Minecraft Java Edition с локальным офлайн-ником.</p></div></section>}
      {tab === "settings" && <section className="content-panel"><div className="eyebrow">АККАУНТ И НАСТРОЙКИ</div><h2>Настройки лаунчера</h2><div className="setting-row theme-setting"><div><b>Оформление лаунчера</b><small>При первой установке в период с 20 декабря по 14 января новогодняя тема включается автоматически. Выбор сохраняется после перезапуска.</small></div><div className="theme-switch theme-switch-three"><button className={theme === "dark" ? "selected" : ""} onClick={() => setTheme("dark")}><Moon size={15}/> Тёмная</button><button className={theme === "light" ? "selected" : ""} onClick={() => setTheme("light")}><Sun size={15}/> Светлая</button><button className={theme === "new-year" ? "selected" : ""} onClick={() => setTheme("new-year")}><Sparkles size={15}/> Новогодняя</button></div></div>
      <div className="setting-row"><div><b>Обновления BebraLauncher</b><small>Лаунчер автоматически проверяет новые стабильные версии при запуске.</small></div><button className="secondary-button" onClick={() => void checkLauncherUpdates()}>Проверить обновления</button></div>
      <div className="runtime-card"><div className="runtime-heading"><div><b>Java Runtime</b><small>{runtime.javaVersion}</small></div><span className={`tag ${runtime.javaPath ? "" : "tag-warning"}`}>{runtime.javaPath ? "ГОТОВА" : "НЕ НАЙДЕНА"}</span></div><div className="runtime-path">{runtime.javaPath || "Java не выбрана. Minecraft не сможет запуститься."}</div><div className="runtime-actions"><button className="secondary-button" onClick={() => void detectJava()}>Найти автоматически</button><button className="secondary-button" onClick={() => void chooseJava()}><FolderOpen size={15}/> Выбрать Java…</button></div><small className="runtime-hint">На Windows лаунчер использует javaw.exe, чтобы не открывать отдельное чёрное окно Java. Если выбрать java.exe, лаунчер автоматически попробует найти соседний javaw.exe.</small></div>
      <div className="runtime-card"><div className="runtime-heading"><div><b>Оперативная память Minecraft</b><small>Всего обнаружено в системе: {runtime.totalRam} ГБ. Рекомендуется оставить Windows не менее 1 ГБ.</small></div></div><div className="ram-controls"><label>Минимум, ГБ<input type="number" min="1" max={Math.max(1, runtime.totalRam - 1)} value={runtime.minRam} onChange={e => setRuntime(v => ({ ...v, minRam: Number(e.target.value) }))}/></label><label>Максимум, ГБ<input type="number" min={runtime.minRam} max={Math.max(1, runtime.totalRam - 1)} value={runtime.maxRam} onChange={e => setRuntime(v => ({ ...v, maxRam: Number(e.target.value) }))}/></label><button className="primary-small" disabled={savingRuntime} onClick={() => void saveRamSettings()}>{savingRuntime ? "СОХРАНЕНИЕ…" : "СОХРАНИТЬ RAM"}</button></div><small className="runtime-hint">Изменение применяется при следующем запуске Minecraft. Не выделяй игре всю память компьютера.</small></div>
      <div className="setting-row"><div><b>Папка Minecraft</b><small>Можно указать существующую .minecraft — миры и моды останутся на месте</small></div><button className="secondary-button" onClick={() => void chooseMinecraftDirectory()}><FolderOpen size={15}/> Выбрать папку</button></div>
      <div className="setting-row"><div><b>Текущий каталог</b><small>{minecraftDirectory?.path || "Определяем…"}</small></div><span className="tag">{minecraftDirectory?.exists ? "НАЙДЕН" : "НОВЫЙ"}</span></div><div className="setting-row"><div><b>Игровой ник</b><small>3–16 символов: A–Z, 0–9 и _</small></div><input value={nickname} maxLength={16} onChange={e => updateActiveAccountName(e.target.value)}/></div><div className="setting-row"><div><b>Активная сборка</b><small>Выбранный профиль лаунчера</small></div><select value={profile} onChange={e => { const selected = profiles.find(item => item.id === e.target.value); setProfile(e.target.value); if (selected) setVersion(selected.version); }}>{profiles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><div className="setting-row"><div><b>Тип аккаунта</b><small>Локальный профиль без входа Microsoft</small></div><span className="tag">OFFLINE</span></div>
      <div className="setting-row"><div><b>Журнал событий</b><small>Логи запуска, ошибки и сообщения Minecraft. Последних сообщений в памяти: {recentLogs.length}</small></div><div className="log-actions"><button className="secondary-button" onClick={() => void openLogs()}><FileText size={15}/> Открыть лог</button><button className="secondary-button" onClick={() => void showLogFolder()}><FolderOpen size={15}/> Папка логов</button></div></div>
      <div className="log-preview">{recentLogs.length ? recentLogs.slice(-8).map((line, index) => <div key={`${index}-${line}`}>{line}</div>) : <span>Сообщения Minecraft появятся здесь после запуска игры.</span>}</div>
      </section>}
      {showNewYearGreeting && <div className="newyear-greeting-overlay">
        <section className="newyear-greeting-dialog" role="dialog" aria-modal="true" aria-labelledby="newyear-greeting-title">
          <div className="newyear-greeting-lights" aria-hidden="true"/>
          <div className="newyear-greeting-tree" aria-hidden="true">🎄</div>
          <div className="eyebrow">BEBRA STUDIO • 1 ЯНВАРЯ {new Date().getFullYear()}</div>
          <h2 id="newyear-greeting-title">С Новым годом!</h2>
          <p>Пусть новый год принесёт побольше приключений, крутых миров и незабываемых побед. Спасибо, что играешь вместе с BebraLauncher и BebraCraft!</p>
          <button className="primary-small" onClick={closeNewYearGreeting}>УРА! С НОВЫМ ГОДОМ!</button>
        </section>
      </div>}
      {showUpdateDialog && (availableUpdate || updateError) && <div className="skinmod-overlay">
        <section className="skinmod-dialog update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title">
          <div className="eyebrow">BEBRA STUDIO • ОБНОВЛЕНИЕ</div>
          <h2 id="update-title">{updateDownloaded ? "Обновление готово!" : availableUpdate ? "Вышла новая версия BebraLauncher" : "Не удалось проверить обновления"}</h2>
          <p>{updateDownloaded
            ? `Версия ${availableUpdate} скачана. Перезапусти лаунчер, чтобы завершить установку.`
            : availableUpdate
              ? `Доступна версия ${availableUpdate}. Установщик загрузит её и подготовит к установке. Текущие игровые миры и сборки останутся на месте.`
              : "Попробуй проверить обновления позже."}</p>
          {updateBusy && <div className="update-progress"><div className="update-progress-track"><div className="update-progress-fill" style={{width: `${updateProgress ?? 0}%`}}/></div><small>Загрузка обновления: {updateProgress ?? 0}%</small></div>}
          {updateError && <div className="skinmod-note">Ошибка: {updateError}</div>}
          <div className="skinmod-actions">
            {!updateDownloaded && <button className="secondary-button" disabled={updateBusy} onClick={() => setShowUpdateDialog(false)}>Позже</button>}
            {updateDownloaded
              ? <button className="primary-small" onClick={() => void installLauncherUpdate()}>Перезапустить и установить</button>
              : availableUpdate && <button className="primary-small" disabled={updateBusy} onClick={() => void downloadLauncherUpdate()}>{updateBusy ? "ЗАГРУЗКА…" : "Скачать обновление"}</button>}
            {!availableUpdate && <button className="secondary-button" onClick={() => setShowUpdateDialog(false)}>Закрыть</button>}
          </div>
        </section>
      </div>}
      {skinModPrompt && <div className="skinmod-overlay">
        <section className="skinmod-dialog" role="dialog" aria-modal="true" aria-labelledby="skinmod-title">
          <div className="eyebrow">BEBRA STUDIO • НЕОБЯЗАТЕЛЬНЫЙ МОД</div>
          <h2 id="skinmod-title">Установить Bebra Skin Mod?</h2>
          <p>Мод позволяет отображать выбранный в Bebra Launcher скин в Minecraft. Установка полностью необязательна — ты можешь продолжить игру без него.</p>
          {skinModPrompt.loader === "vanilla" && <div className="skinmod-note">Для этой сборки потребуется NeoForge 21.1.268 и Bebra Skin Mod. Если выбрана стандартная папка Minecraft, лаунчер создаст отдельную сборку. Исходная папка и её миры останутся нетронутыми; миры автоматически не копируются.</div>}
          {skinModPrompt.loader === "neoforge" && <div className="skinmod-note">Подходящая сборка NeoForge уже найдена. Лаунчер скачает мод в её папку mods.</div>}
          <div className="skinmod-actions">
            <button className="secondary-button" disabled={installingSkinMod} onClick={() => void declineSkinMod()}>Продолжить без мода</button>
            <button className="primary-small" disabled={installingSkinMod} onClick={() => void acceptSkinMod()}>{installingSkinMod ? "УСТАНОВКА…" : "Установить и запустить"}</button>
          </div>
        </section>
      </div>}
      <div className="notice"><span>ℹ</span>{notice}</div><footer><span>© 2026 BEBRALAUNCHER • VERSION 1.5.0</span><span>СОЗДАНО ДЛЯ ИГРОКОВ <b>♥</b></span></footer>
    </main>
  </div>;
}