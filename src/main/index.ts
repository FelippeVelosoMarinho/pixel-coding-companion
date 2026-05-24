import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { registerAppMenu, sendLayoutReset } from './appMenu'
import { CompanionBridgeStore } from './companion/companionBridgeStore'
import { CompanionStoreService } from './companion/companionStoreService'
import { DictationManager } from './dictation/dictationManager'
import { DictationOverlayManager } from './dictation/dictationOverlayManager'
import { registerCompanionIpc } from './ipc/registerCompanionIpc'
import { registerSystemIpc } from './ipc/registerSystemIpc'
import { registerTerminalIpc } from './ipc/registerTerminalIpc'
import { registerVaultIpc } from './ipc/registerVaultIpc'
import { registerWorkspaceIpc } from './ipc/registerWorkspaceIpc'
import { configureLinuxGraphicsMode } from './linuxGraphicsMode'
import { isSafeExternalUrl } from './openTarget'
import { CodexContextTelemetryService } from './terminal/codexContextTelemetry'
import { getResolvedShellEnvironment } from './terminal/shellEnvironment'
import { TerminalContextRegistry } from './terminal/terminalContextRegistry'
import { TerminalManager } from './terminal/terminalManager'
import { createMainWindow } from './window/createMainWindow'
import { WorkspaceStore } from './workspace/workspaceStore'
import { TERMINAL_CHANNELS, type TerminalContextEvent } from '../shared/terminal'

function readEnvSetting(name: string): string | undefined {
  const value = process.env[name]?.trim()

  return value ? value : undefined
}

const APP_NAME = readEnvSetting('PIXEL_COMPANION_APP_NAME') ?? 'Pixel Companion'
const APP_ID = readEnvSetting('PIXEL_COMPANION_APP_ID') ?? 'dev.tomasmuniz.pixel-coding-companion'
const APP_USER_DATA_DIR =
  readEnvSetting('PIXEL_COMPANION_USER_DATA_DIR') ?? 'pixel-coding-companion'
let mainWindow: BrowserWindow | null = null
const terminalContextRegistry = new TerminalContextRegistry(() => app.getPath('userData'))
const codexContextTelemetry = new CodexContextTelemetryService({
  broadcastTerminalContext,
  getCodexSessionsRoot
})
const terminalManager = new TerminalManager({
  broadcastTerminalEvent,
  codexContextTelemetry,
  contextRegistry: terminalContextRegistry,
  getDefaultShell,
  getPixelCliCommandPaths: () => ({
    appPath: app.getAppPath(),
    cwd: process.cwd(),
    resourcesPath: process.resourcesPath
  }),
  getPtyEnv,
  getSafeCwd
})
const companionBridgeStore = new CompanionBridgeStore(getCompanionBridgeStatePath)
const companionStoreService = new CompanionStoreService(
  getCompanionProgressPath,
  getCompanionStoreStatePath
)
const workspaceStore = new WorkspaceStore(getWorkspaceConfigPath)
const dictationOverlayManager = new DictationOverlayManager({
  appName: APP_NAME,
  getMainWindow: () => mainWindow,
  getUserDataPath: () => app.getPath('userData'),
  icon,
  isDev: is.dev,
  isSafeExternalUrl,
  rendererUrl: process.env['ELECTRON_RENDERER_URL'],
  showMainWindow
})
const dictationManager = new DictationManager({
  getAppPath: () => app.getAppPath(),
  getMainWindow: () => mainWindow,
  getResourcesPath: () => process.resourcesPath,
  getUserDataPath: () => app.getPath('userData'),
  overlayManager: dictationOverlayManager
})

const linuxGpuAccelerationDisabled = configureLinuxGraphicsMode({ app })

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'GlobalShortcutsPortal')
}

app.setName(APP_NAME)
// Keep persisted workspace data independent from the display name shown by macOS.
app.setPath('userData', join(app.getPath('appData'), APP_USER_DATA_DIR))

function getDefaultShell(): string {
  if (process.platform === 'win32') return process.env.ComSpec ?? 'powershell.exe'
  return process.env.SHELL ?? '/bin/zsh'
}

function getSafeCwd(cwd?: string): string {
  if (cwd && existsSync(cwd)) return cwd
  return app.getPath('home')
}

async function getPtyEnv(extraEnv: Record<string, string> = {}): Promise<Record<string, string>> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  )
  const shellEnv = await getResolvedShellEnvironment({ getDefaultShell })

  const nextEnv: Record<string, string> = {
    ...env,
    ...shellEnv,
    ...extraEnv,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    CLICOLOR: '1',
    CLICOLOR_FORCE: '1',
    FORCE_COLOR: '3',
    PIXEL_COMPANION_DATA_DIR: app.getPath('userData'),
    TERM_PROGRAM: 'PixelCompanion'
  }

  delete nextEnv.NO_COLOR
  return nextEnv
}

function getWorkspaceConfigPath(): string {
  return join(app.getPath('userData'), 'workspaces.json')
}

function getCompanionBridgeStatePath(): string {
  return join(app.getPath('userData'), 'companion-state.json')
}

function getCompanionProgressPath(): string {
  return join(app.getPath('userData'), 'companion-progress.json')
}

function getCompanionStoreStatePath(): string {
  return join(app.getPath('userData'), 'companion-store.json')
}

function getCodexSessionsRoot(): string {
  return join(app.getPath('home'), '.codex', 'sessions')
}

function broadcastTerminalEvent(channel: string, data: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.webContents.isDestroyed()) {
      window.webContents.send(channel, data)
    }
  }
}

function broadcastTerminalContext(event: TerminalContextEvent): void {
  broadcastTerminalEvent(TERMINAL_CHANNELS.context, event)
}

function registerMainWindowMenu(mainWindow: BrowserWindow): void {
  registerAppMenu(mainWindow, {
    appName: APP_NAME,
    onResetLayout: sendLayoutReset
  })
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }

  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function createWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    showMainWindow()
    return mainWindow
  }

  const nextMainWindow = createMainWindow({
    appName: APP_NAME,
    icon,
    isDev: is.dev,
    rendererUrl: process.env['ELECTRON_RENDERER_URL'],
    isSafeExternalUrl,
    onClosed: () => {
      if (mainWindow === nextMainWindow) mainWindow = null
      terminalManager.stopAll()
    },
    registerMenu: registerMainWindowMenu
  })
  mainWindow = nextMainWindow
  dictationManager.attachWindow(nextMainWindow)
  const refreshDictationOverlay = (): void => {
    dictationOverlayManager.presentOnActiveDisplay()
  }
  nextMainWindow.on('show', refreshDictationOverlay)
  nextMainWindow.on('restore', refreshDictationOverlay)
  nextMainWindow.on('maximize', refreshDictationOverlay)
  nextMainWindow.on('enter-full-screen', refreshDictationOverlay)
  nextMainWindow.on('leave-full-screen', refreshDictationOverlay)
  return nextMainWindow
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  // This method will be called when Electron has finished
  // initialization and is ready to create browser windows.
  // Some APIs can only be used after this event occurs.
  app.whenReady().then(() => {
    if (linuxGpuAccelerationDisabled) {
      console.info('[Pixel] GPU feature status:', app.getGPUFeatureStatus())
    }

    // Set app user model id for windows
    electronApp.setAppUserModelId(APP_ID)
    app.setAboutPanelOptions({
      applicationName: APP_NAME,
      applicationVersion: app.getVersion(),
      version: app.getVersion()
    })
    if (process.platform === 'darwin' && app.dock) {
      app.dock.setIcon(icon)
    }
    void terminalContextRegistry.clear()

    // Default open or close DevTools by F12 in development
    // and ignore CommandOrControl + R in production.
    // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    registerTerminalIpc(terminalManager)
    registerWorkspaceIpc(workspaceStore)
    registerVaultIpc()
    registerCompanionIpc(companionBridgeStore, companionStoreService)
    registerSystemIpc()
    dictationManager.registerIpc()

    createWindow()
    void dictationOverlayManager.load()

    app.on('activate', function () {
      // On macOS it's common to re-create a window in the app when the
      // dock icon is clicked and there are no other windows open.
      showMainWindow()
    })
  })
}

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  dictationManager.stop()
  terminalManager.stopAll()
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
