export {};

declare global {
  interface Window {
    bebra: {
      appName: string;
      version: string;
      getProfiles: () => Promise<Array<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>>;
      chooseImportSource: () => Promise<{ canceled: boolean; path?: string; versions?: Array<{ id: string; gameVersion: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string }> }> ;
      importMinecraftProfile: (input: { name: string; versionId: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      installLoader: (input: { profileId: string; loader: "fabric" | "forge" | "neoforge"; loaderVersion?: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      createProfile: (input: { name: string; version: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      updateProfileVersion: (input: { id: string; version: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      deleteProfile: (input: { id: string }) => Promise<{ ok: boolean; filesPreserved: boolean }>;
      openProfileFolder: (input: { id: string }) => Promise<{ ok: boolean }>;
      openProfileMods: (input: { id: string }) => Promise<{ ok: boolean }>;
      searchModrinth: (input: { profileId: string; query: string }) => Promise<Array<{ projectId: string; slug: string; title: string; description: string; author: string; downloads: number; iconUrl?: string }>>;
      getInstalledMods: (input: { profileId: string }) => Promise<Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>>;
      getModrinthVersions: (input: { profileId: string; projectId: string }) => Promise<Array<{ id: string; versionNumber: string; name: string; datePublished: string; versionType: string }>>;
      checkModrinthUpdates: (input: { profileId: string }) => Promise<Array<{ projectId: string; title: string; currentVersion: string; latestVersion: string; latestVersionId: string }>>;
      updateModrinthMod: (input: { profileId: string; projectId: string; versionId: string }) => Promise<Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>>;
      installModrinthMod: (input: { profileId: string; projectId: string; versionId?: string }) => Promise<{ installed: Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>; added: number }>;
      removeModrinthMod: (input: { profileId: string; projectId: string }) => Promise<Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>>;
      getCurseForgeKeyStatus: () => Promise<{ configured: boolean }>;
      setCurseForgeApiKey: (input: { apiKey: string }) => Promise<{ configured: boolean }>;
      removeCurseForgeApiKey: () => Promise<{ configured: boolean }>;
      searchCurseForge: (input: { profileId: string; query: string }) => Promise<Array<{ projectId: string; slug: string; title: string; description: string; author: string; downloads: number; iconUrl?: string; websiteUrl?: string }>>;
      getCurseForgeVersions: (input: { profileId: string; projectId: string }) => Promise<Array<{ id: string; displayName: string; fileName: string; date: string; downloads: number; releaseType: "release" | "beta" | "alpha" }>>;
      getInstalledCurseForgeMods: (input: { profileId: string }) => Promise<Array<{ projectId: string; title: string; fileId: string; fileName: string; versionName: string; installedAt: string }>>;
      installCurseForgeMod: (input: { profileId: string; projectId: string; fileId: string }) => Promise<{ installed: Array<{ projectId: string; title: string; fileId: string; fileName: string; versionName: string; installedAt: string }> }>;
      removeCurseForgeMod: (input: { profileId: string; projectId: string }) => Promise<Array<{ projectId: string; title: string; fileId: string; fileName: string; versionName: string; installedAt: string }>>;
      getRuntimeSettings: () => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      saveRuntimeSettings: (input: { minRam: number; maxRam: number }) => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      chooseJava: () => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      detectJava: () => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      getVersions: () => Promise<string[]>;
      getMinecraftDirectory: () => Promise<{ path: string; exists: boolean; installedVersions: string[] }>;
      chooseMinecraftDirectory: () => Promise<{ path: string; exists: boolean; installedVersions: string[] }>;
      launchMinecraft: (input: { nickname: string; profileId: string }) => Promise<{ ok: boolean }>;
      stopMinecraft: () => Promise<{ ok: boolean }>;
      openLogs: () => Promise<{ ok: boolean }>;
      showLogFolder: () => Promise<{ ok: boolean }>;
      onStatus: (callback: (value: { status: string; message: string }) => void) => () => void;
      onLog: (callback: (value: string) => void) => () => void;
      onProgress: (callback: (value: { type: string; task: number; total: number }) => void) => () => void;
    };
  }
}
