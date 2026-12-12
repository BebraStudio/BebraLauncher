import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("bebra", {
  appName: "BebraLauncher",
  version: "0.8.0",
  getProfiles: () => ipcRenderer.invoke("profiles:list"),
  createProfile: (input: { name: string; version: string }) => ipcRenderer.invoke("profiles:create", input),
  chooseImportSource: () => ipcRenderer.invoke("profiles:choose-import-source"),
  importMinecraftProfile: (input: { name: string; versionId: string }) => ipcRenderer.invoke("profiles:import-minecraft", input),
  installLoader: (input: { profileId: string; loader: "fabric" | "forge" | "neoforge"; loaderVersion?: string }) => ipcRenderer.invoke("profiles:install-loader", input),
  updateProfileVersion: (input: { id: string; version: string }) => ipcRenderer.invoke("profiles:update-version", input),
  deleteProfile: (input: { id: string }) => ipcRenderer.invoke("profiles:delete", input),
  openProfileFolder: (input: { id: string }) => ipcRenderer.invoke("profiles:open-folder", input),
  openProfileMods: (input: { id: string }) => ipcRenderer.invoke("profiles:open-mods", input),
  searchModrinth: (input: { profileId: string; query: string }) => ipcRenderer.invoke("mods:modrinth-search", input),
  getInstalledMods: (input: { profileId: string }) => ipcRenderer.invoke("mods:modrinth-installed", input),
  getModrinthVersions: (input: { profileId: string; projectId: string }) => ipcRenderer.invoke("mods:modrinth-versions", input),
  checkModrinthUpdates: (input: { profileId: string }) => ipcRenderer.invoke("mods:modrinth-check-updates", input),
  updateModrinthMod: (input: { profileId: string; projectId: string; versionId: string }) => ipcRenderer.invoke("mods:modrinth-update", input),
  installModrinthMod: (input: { profileId: string; projectId: string; versionId?: string }) => ipcRenderer.invoke("mods:modrinth-install", input),
  removeModrinthMod: (input: { profileId: string; projectId: string }) => ipcRenderer.invoke("mods:modrinth-remove", input),
  getCurseForgeKeyStatus: () => ipcRenderer.invoke("curseforge:key-status"),
  setCurseForgeApiKey: (input: { apiKey: string }) => ipcRenderer.invoke("curseforge:set-key", input),
  removeCurseForgeApiKey: () => ipcRenderer.invoke("curseforge:remove-key"),
  searchCurseForge: (input: { profileId: string; query: string }) => ipcRenderer.invoke("mods:curseforge-search", input),
  getCurseForgeVersions: (input: { profileId: string; projectId: string }) => ipcRenderer.invoke("mods:curseforge-versions", input),
  getInstalledCurseForgeMods: (input: { profileId: string }) => ipcRenderer.invoke("mods:curseforge-installed", input),
  installCurseForgeMod: (input: { profileId: string; projectId: string; fileId: string }) => ipcRenderer.invoke("mods:curseforge-install", input),
  removeCurseForgeMod: (input: { profileId: string; projectId: string }) => ipcRenderer.invoke("mods:curseforge-remove", input),
  getRuntimeSettings: () => ipcRenderer.invoke("launcher:get-runtime-settings"),
  saveRuntimeSettings: (input: { minRam: number; maxRam: number }) => ipcRenderer.invoke("launcher:save-runtime-settings", input),
  chooseJava: () => ipcRenderer.invoke("launcher:choose-java"),
  detectJava: () => ipcRenderer.invoke("launcher:detect-java"),
  getVersions: () => ipcRenderer.invoke("minecraft:versions"),
  getMinecraftDirectory: () => ipcRenderer.invoke("minecraft:directory-info"),
  chooseMinecraftDirectory: () => ipcRenderer.invoke("minecraft:choose-directory"),
  launchMinecraft: (input: { nickname: string; profileId: string }) => ipcRenderer.invoke("minecraft:launch", input),
  stopMinecraft: () => ipcRenderer.invoke("minecraft:stop"),
  openLogs: () => ipcRenderer.invoke("launcher:open-logs"),
  showLogFolder: () => ipcRenderer.invoke("launcher:show-log-folder"),
  onStatus: (callback: (value: { status: string; message: string }) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, value: { status: string; message: string }) => callback(value);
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
