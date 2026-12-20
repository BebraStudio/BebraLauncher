import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("bebra", {
  appName: "BebraLauncher",
  version: "1.3.0",
  getProfiles: () => ipcRenderer.invoke("profiles:list"),
  createProfile: (input: { name: string; version: string }) => ipcRenderer.invoke("profiles:create", input),
  chooseImportSource: () => ipcRenderer.invoke("profiles:choose-import-source"),
  importMinecraftProfile: (input: { name: string; versionId: string }) => ipcRenderer.invoke("profiles:import-minecraft", input),
  installLoader: (input: { profileId: string; loader: "fabric" | "forge" | "neoforge"; loaderVersion?: string }) => ipcRenderer.invoke("profiles:install-loader", input),
  updateProfileVersion: (input: { id: string; version: string }) => ipcRenderer.invoke("profiles:update-version", input),
  deleteProfile: (input: { id: string }) => ipcRenderer.invoke("profiles:delete", input),
  openProfileFolder: (input: { id: string }) => ipcRenderer.invoke("profiles:open-folder", input),
  openProfileMods: (input: { id: string }) => ipcRenderer.invoke("profiles:open-mods", input),
  searchModrinth: (input: { profileId: string; query: string; gameVersion?: string; loader?: "fabric" | "forge" | "neoforge" | "quilt"; sort?: "downloads" | "follows" | "updated" | "relevance"; category?: string }) => ipcRenderer.invoke("mods:modrinth-search", input),
  getModrinthProject: (input: { profileId: string; projectId: string }) => ipcRenderer.invoke("mods:modrinth-project", input),
  getInstalledMods: (input: { profileId: string }) => ipcRenderer.invoke("mods:modrinth-installed", input),
  getModrinthVersions: (input: { profileId: string; projectId: string }) => ipcRenderer.invoke("mods:modrinth-versions", input),
  checkModrinthUpdates: (input: { profileId: string }) => ipcRenderer.invoke("mods:modrinth-check-updates", input),
  updateModrinthMod: (input: { profileId: string; projectId: string; versionId: string }) => ipcRenderer.invoke("mods:modrinth-update", input),
  installModrinthMod: (input: { profileId: string; projectId: string; versionId?: string }) => ipcRenderer.invoke("mods:modrinth-install", input),
  removeModrinthMod: (input: { profileId: string; projectId: string }) => ipcRenderer.invoke("mods:modrinth-remove", input),
  listSkins: () => ipcRenderer.invoke("skins:list"),
  getActiveSkinId: () => ipcRenderer.invoke("skins:get-active"),
  setActiveSkinId: (input: { id: string }) => ipcRenderer.invoke("skins:set-active", input),
  importSkin: () => ipcRenderer.invoke("skins:import"),
  updateSkinModel: (input: { id: string; model: "classic" | "slim" }) => ipcRenderer.invoke("skins:update-model", input),
  deleteSkin: (input: { id: string }) => ipcRenderer.invoke("skins:delete", input),
  hasBebraSkinMod: (input: { profileId: string }) => ipcRenderer.invoke("skins:bebra-mod-installed", input),
  installBebraSkinMod: (input: { profileId: string }) => ipcRenderer.invoke("skins:install-bebra-mod", input),
  getRuntimeSettings: () => ipcRenderer.invoke("launcher:get-runtime-settings"),
  saveRuntimeSettings: (input: { minRam: number; maxRam: number }) => ipcRenderer.invoke("launcher:save-runtime-settings", input),
  chooseJava: () => ipcRenderer.invoke("launcher:choose-java"),
  detectJava: () => ipcRenderer.invoke("launcher:detect-java"),
  getVersions: () => ipcRenderer.invoke("minecraft:versions"),
  getMinecraftDirectory: () => ipcRenderer.invoke("minecraft:directory-info"),
  chooseMinecraftDirectory: () => ipcRenderer.invoke("minecraft:choose-directory"),
  launchMinecraft: (input: { nickname: string; profileId: string }) => ipcRenderer.invoke("minecraft:launch", input),
  stopMinecraft: (input: { sessionId: string }) => ipcRenderer.invoke("minecraft:stop", input),
  getGameSessions: () => ipcRenderer.invoke("minecraft:sessions"),
  onGameSessions: (callback: (value: Array<{ id: string; nickname: string; profileName: string; status: "starting" | "running" }>) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: Array<{ id: string; nickname: string; profileName: string; status: "starting" | "running" }>) => callback(value);
    ipcRenderer.on("minecraft:sessions", listener);
    return () => ipcRenderer.removeListener("minecraft:sessions", listener);
  },
  checkForUpdates: () => ipcRenderer.invoke("launcher:check-updates"),
  downloadUpdate: () => ipcRenderer.invoke("launcher:download-update"),
  installUpdate: () => ipcRenderer.invoke("launcher:install-update"),
  onUpdateAvailable: (callback: (value: { version: string }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { version: string }) => callback(value);
    ipcRenderer.on("launcher:update-available", listener);
    return () => ipcRenderer.removeListener("launcher:update-available", listener);
  },
  onUpdateProgress: (callback: (value: { percent: number; transferred: number; total: number }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { percent: number; transferred: number; total: number }) => callback(value);
    ipcRenderer.on("launcher:update-progress", listener);
    return () => ipcRenderer.removeListener("launcher:update-progress", listener);
  },
  onUpdateDownloaded: (callback: (value: { version: string }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { version: string }) => callback(value);
    ipcRenderer.on("launcher:update-downloaded", listener);
    return () => ipcRenderer.removeListener("launcher:update-downloaded", listener);
  },
  onUpdateError: (callback: (value: { message: string }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { message: string }) => callback(value);
    ipcRenderer.on("launcher:update-error", listener);
    return () => ipcRenderer.removeListener("launcher:update-error", listener);
  },
  onUpdateStatus: (callback: (value: { status: string; version?: string }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { status: string; version?: string }) => callback(value);
    ipcRenderer.on("launcher:update-status", listener);
    return () => ipcRenderer.removeListener("launcher:update-status", listener);
  },
  openLogs: () => ipcRenderer.invoke("launcher:open-logs"),
  showLogFolder: () => ipcRenderer.invoke("launcher:show-log-folder"),
  onStatus: (callback: (value: { status: string; message: string; sessionId?: string }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { status: string; message: string; sessionId?: string }) => callback(value);
    ipcRenderer.on("minecraft:status", listener);
    return () => ipcRenderer.removeListener("minecraft:status", listener);
  },
  onLog: (callback: (value: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: string) => callback(value);
    ipcRenderer.on("minecraft:log", listener);
    return () => ipcRenderer.removeListener("minecraft:log", listener);
  },
  onProgress: (callback: (value: { type: string; task: number; total: number }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { type: string; task: number; total: number }) => callback(value);
    ipcRenderer.on("minecraft:progress", listener);
    return () => ipcRenderer.removeListener("minecraft:progress", listener);
  }
});
