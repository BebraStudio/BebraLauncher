export {};

declare global {
  interface Window {
    bebra: {
      appName: string;
      version: string;
      checkForUpdates: () => Promise<unknown>;
      downloadUpdate: () => Promise<{ ok: boolean }>;
      installUpdate: () => Promise<{ ok: boolean }>;
      onUpdateAvailable: (callback: (value: { version: string }) => void) => () => void;
      onUpdateProgress: (callback: (value: { percent: number; transferred: number; total: number }) => void) => () => void;
      onUpdateDownloaded: (callback: (value: { version: string }) => void) => () => void;
      onUpdateError: (callback: (value: { message: string }) => void) => () => void;
      onUpdateStatus: (callback: (value: { status: string; version?: string }) => void) => () => void;
      getProfiles: () => Promise<Array<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>>;
      chooseImportSource: () => Promise<{ canceled: boolean; path?: string; versions?: Array<{ id: string; gameVersion: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string }> }> ;
      importMinecraftProfile: (input: { name: string; versionId: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      installLoader: (input: { profileId: string; loader: "fabric" | "forge" | "neoforge"; loaderVersion?: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      createProfile: (input: { name: string; version: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      updateProfileVersion: (input: { id: string; version: string }) => Promise<{ id: string; name: string; version: string; loader: "vanilla" | "fabric" | "forge" | "neoforge" | "unknown"; loaderVersion?: string; loaderProfileId?: string; directory: string; createdAt: string }>;
      deleteProfile: (input: { id: string }) => Promise<{ ok: boolean; filesPreserved: boolean }>;
      openProfileFolder: (input: { id: string }) => Promise<{ ok: boolean }>;
      openProfileMods: (input: { id: string }) => Promise<{ ok: boolean }>;
      searchModrinth: (input: { profileId: string; query: string; gameVersion?: string; loader?: "fabric" | "forge" | "neoforge" | "quilt"; sort?: "downloads" | "follows" | "updated" | "relevance"; category?: string }) => Promise<Array<{ projectId: string; slug: string; title: string; description: string; author: string; downloads: number; iconUrl?: string }>>;
      getModrinthProject: (input: { profileId: string; projectId: string }) => Promise<{
        projectId: string; slug: string; title: string; description: string; body: string; author: string;
        downloads: number; followers: number; iconUrl?: string;
        gallery: Array<{ url: string; title?: string; description?: string }>;
        categories: string[]; gameVersions: string[]; loaders: string[]; license?: string;
        sourceUrl?: string; issuesUrl?: string; wikiUrl?: string; clientSide?: string; serverSide?: string;
        publishedAt?: string; updatedAt?: string;
      }>;
      getInstalledMods: (input: { profileId: string }) => Promise<Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>>;
      getModrinthVersions: (input: { profileId: string; projectId: string }) => Promise<Array<{ id: string; versionNumber: string; name: string; datePublished: string; versionType: string }>>;
      checkModrinthUpdates: (input: { profileId: string }) => Promise<Array<{ projectId: string; title: string; currentVersion: string; latestVersion: string; latestVersionId: string }>>;
      updateModrinthMod: (input: { profileId: string; projectId: string; versionId: string }) => Promise<Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>>;
      installModrinthMod: (input: { profileId: string; projectId: string; versionId?: string }) => Promise<{ installed: Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>; added: number }>;
      removeModrinthMod: (input: { profileId: string; projectId: string }) => Promise<Array<{ projectId: string; title: string; fileName: string; versionId: string; versionNumber: string; installedAt: string }>>;
      listSkins: () => Promise<Array<{ id: string; name: string; model: "classic" | "slim"; width: number; height: number; createdAt: string; dataUrl: string }>>;
      getActiveSkinId: () => Promise<string | null>;
      setActiveSkinId: (input: { id: string }) => Promise<string>;
      importSkin: () => Promise<{ id: string; name: string; model: "classic" | "slim"; width: number; height: number; createdAt: string; dataUrl: string } | null>;
      updateSkinModel: (input: { id: string; model: "classic" | "slim" }) => Promise<Array<{ id: string; name: string; model: "classic" | "slim"; width: number; height: number; createdAt: string; dataUrl: string }>>;
      deleteSkin: (input: { id: string }) => Promise<Array<{ id: string; name: string; model: "classic" | "slim"; width: number; height: number; createdAt: string; dataUrl: string }>>;
      hasBebraSkinMod: (input: { profileId: string }) => Promise<boolean>;
      installBebraSkinMod: (input: { profileId: string }) => Promise<{ installed: boolean; version: string; fileName: string }>;
      getRuntimeSettings: () => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      saveRuntimeSettings: (input: { minRam: number; maxRam: number }) => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      chooseJava: () => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      detectJava: () => Promise<{ javaPath: string; javaVersion: string; minRam: number; maxRam: number; totalRam: number }>;
      getVersions: () => Promise<string[]>;
      getMinecraftDirectory: () => Promise<{ path: string; exists: boolean; installedVersions: string[] }>;
      chooseMinecraftDirectory: () => Promise<{ path: string; exists: boolean; installedVersions: string[] }>;
      launchMinecraft: (input: { nickname: string; profileId: string }) => Promise<{ ok: boolean }>;
      stopMinecraft: (input: { sessionId: string }) => Promise<{ ok: boolean }>;
      getGameSessions: () => Promise<Array<{ id: string; nickname: string; profileName: string; status: "starting" | "running" }>>;
      onGameSessions: (callback: (value: Array<{ id: string; nickname: string; profileName: string; status: "starting" | "running" }>) => void) => () => void;
      openLogs: () => Promise<{ ok: boolean }>;
      showLogFolder: () => Promise<{ ok: boolean }>;
      onStatus: (callback: (value: { status: string; message: string; sessionId?: string }) => void) => () => void;
      onLog: (callback: (value: string) => void) => () => void;
      onProgress: (callback: (value: { type: string; task: number; total: number }) => void) => () => void;
    };
  }
}
