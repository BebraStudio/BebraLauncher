# BebraLauncher 0.6.0 ALPHA 5 — loader installer

Windows x64 Minecraft Java launcher built with Electron, React, TypeScript and Vite.

This is an early alpha build. Isolated vanilla profiles are the first foundation for later Fabric/Forge support; this build is not a modded launcher yet. Test it with a new profile before relying on it for important worlds.

## Included in 0.6.0 ALPHA 5
- Persistent game profiles stored in the launcher's user-data directory.
- New profiles get separate game directories under `instances/<profile-id>`.
- Each isolated profile has its own `mods`, `config`, `resourcepacks`, `shaderpacks`, `saves` and `screenshots` folders as a foundation for future mod-loader support.
- Each profile stores its own vanilla Minecraft release version.
- The existing default profile continues to use the previously selected `.minecraft` directory to preserve existing worlds and files.
- Removing a profile removes it from the launcher list but deliberately preserves its files on disk.
- Open an individual profile folder from the profile manager.
- Vanilla Minecraft release selection from Mojang's version manifest, with request timeout and response validation.
- User-selected Minecraft directory.
- Import an installed version from a standard `.minecraft` folder into a new isolated profile.
- Import copies the selected version metadata, shared `assets` and `libraries`, common instance folders (`mods`, `config`, `saves`, resourcepacks, shaderpacks, etc.) and selected settings files.
- Import skips symbolic links and never moves, renames, edits or deletes files in the source `.minecraft`.
- Basic loader identification for imported Fabric, Forge and NeoForge profiles.
- Official Fabric installer CLI integration and official Forge/NeoForge client installer invocation for isolated Bebra Launcher instances.
- Loader installation is restricted to a dedicated instance directory; the legacy `.minecraft` profile is explicitly blocked.
- Loader version input for Forge and NeoForge; Fabric uses the latest stable installer and loader when its loader-version field is left empty.
- The Vite development server is bound to `127.0.0.1:5173`, and Electron rewrites the development URL to `127.0.0.1` to avoid the Windows Happ `localhost` issue.
- Local offline nickname (only for servers that permit offline-mode).
- Configurable minimum and maximum RAM, persisted in the launcher settings.
- Java detection and manual selection. Only `java.exe` / `javaw.exe` are accepted on Windows; the game is started through `javaw.exe`.
- Launcher and Minecraft logs with bounded log-file size.
- A stop-game command that terminates only the child process created by this launcher.
- IPC calls restricted to the launcher's own main frame.
- Electron context isolation, renderer sandbox, blocked popups and restricted navigation.
- Settings written through a temporary file and renamed into place to reduce the chance of a partial settings file.
- Error logging for unhandled promise rejections, critical main-process exceptions and renderer crashes.

## Known limitations
- ALPHA5 installs loaders but does not launch modded profiles yet; that is ALPHA6. Loader installers and their metadata formats vary by Minecraft version, so test with a disposable profile first. Forge and NeoForge versions must be entered exactly as published for the selected Minecraft version.
- The offline nickname is not a Microsoft account. It does not authenticate with Microsoft or provide access to Realms. Use it only on servers that explicitly permit offline-mode.
- This alpha can import an existing profile into an isolated directory and install Fabric, Forge or NeoForge into a new isolated instance. Modded launching is not implemented yet. A `mods` folder existing does not mean Fabric/Forge mods can already run.
- Quilt installation, mod management, Modrinth/CurseForge downloads, skin uploads and Microsoft sign-in are not implemented yet. Imported Fabric/Forge/NeoForge files are preserved, but those profiles cannot launch in ALPHA4.
- Minecraft file checksum verification is not independently implemented by this launcher. The launcher core manages downloads; do not treat this build as a security-audited installer.
- A stop request terminates the launched Java child process. Save your world before using it; unsaved progress may be lost.
- The dependency tree has not yet received a clean security audit. Review `npm audit` output before publishing.
- Logs can contain nicknames and local paths. Review `launcher.log` before sharing it.

## Requirements
- Windows 10/11 x64.
- Node.js 22 LTS for development.
- Java compatible with the selected Minecraft version.

## Development

```bash
npm install
npm run typecheck
npm run dev
```

## Build

```bash
npm run typecheck
npm run build
```

The Windows x64 NSIS installer is configured through `electron-builder`.

## Release checklist
- [ ] Run `npm install` and retain the generated `package-lock.json` for reproducible builds.
- [ ] Create two profiles and verify their `saves`, `mods`, `config` and `versions` directories are separate.
- [ ] Import a vanilla version from a test `.minecraft`; verify the source files and worlds remain unchanged.
- [ ] Import a Fabric/Forge/NeoForge profile and verify its files are copied and the loader is identified; do not expect modded launch yet.
- [ ] Launch each profile and verify the game installs/uses files only in that profile directory.
- [ ] Verify removing a profile from the list does not delete its files.
- [ ] `npm run typecheck` passes.
- [ ] `npm run build` creates the installer.
- [ ] Test fresh install and launch on Windows 10/11 x64.
- [ ] Test Java auto-detection and manual selection.
- [ ] Test RAM validation and persistence.
- [ ] Test normal Minecraft exit and the stop button.
- [ ] Test failed launch and recovery after failure.
- [ ] Review dependency audit and downloaded-file integrity strategy.
- [ ] Back up worlds before all testing.


## 0.6.0 ALPHA 5 — установка загрузчиков

- Добавлена отдельная команда «Импорт из .minecraft» в разделе «Мои сборки».
- Лаунчер сканирует установленные версии и позволяет выбрать нужную версию и имя новой сборки.
- Выбранная версия импортируется в отдельный каталог Bebra Launcher.
- Копируются общие игровые файлы `assets` и `libraries`, выбранные метаданные версии и пользовательские папки/настройки.
- Символические ссылки пропускаются. Исходная `.minecraft` не изменяется.
- Добавлено базовое распознавание Fabric, Forge и NeoForge в метаданных импортируемой версии.
- Добавлена установка Fabric через официальный CLI установщика.
- Добавлен запуск официальных установщиков Forge и NeoForge в режиме установки клиента.
- Загрузчики устанавливаются только в изолированный каталог профиля Bebra Launcher; legacy-папка `.minecraft` защищена от установки.
- Добавлены настройки Vite/Electron для loopback `127.0.0.1`.
- Запуск модифицированных профилей пока отключён и остаётся задачей ALPHA6.

## План следующих этапов

- ALPHA 4: импорт из обычной папки `.minecraft` в отдельную копию профиля.
- ALPHA 5: установка Fabric, Forge и NeoForge.
- ALPHA 6: реальный запуск модифицированных профилей.
- ALPHA 7: локальный менеджер модов.
- ALPHA 8: поиск и установка модов из Modrinth и CurseForge с проверкой совместимости по версии Minecraft и загрузчику.

## Development

```bash
npm install
npm run dev
```

Для проверки типов: `npm run typecheck`. Для сборки Windows установщика: `npm run build` на подходящей Windows-среде.


### ALPHA 4.1 — исправление сканирования
- Сканер проверяет все JSON-файлы внутри каждой папки `versions/<id>`, а не только файл с именем `<id>.json`.
- Определяет Fabric, Forge и NeoForge по библиотекам, идентификатору и имени загрузчика.
- Сохраняет распознавание пользовательских профилей с наследованием от базовой версии, даже если загрузчик определить нельзя.
- При импорте использует найденный манифест и копирует родительскую vanilla-версию, если указано `inheritsFrom`.


## ALPHA4.2 hotfix

- Распознаёт TLauncher-профили с пробелами в имени каталога внутри `.minecraft/versions`.
- Определяет NeoForge по аргументам `--fml.neoForgeVersion` и `--fml.mcVersion`.
- Использует папки `mods`, `config`, `saves` и другие данные из каталога конкретной сборки, если они там находятся.
- Импорт остаётся копированием в изолированный профиль; исходная `.minecraft` не изменяется.
