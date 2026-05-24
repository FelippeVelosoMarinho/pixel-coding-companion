import { randomUUID } from 'crypto'
import { BrowserWindow, dialog, globalShortcut, ipcMain, type OpenDialogOptions } from 'electron'
import { mkdir, rm, writeFile } from 'fs/promises'
import { basename, join } from 'path'
import type {
  DictationCaptureCommand,
  DictationCaptureResult,
  DictationExternalInsertRequest,
  DictationFilePickResult,
  DictationFileTranscriptionRequest,
  DictationFileTranscriptionResult,
  DictationInsertRequest,
  DictationInsertionResult,
  DictationModelSelection,
  DictationModelInstallSnapshot,
  DictationOverlayMoveRequest,
  DictationShortcutAvailability,
  DictationShortcutId,
  DictationSettings,
  DictationSnapshot
} from '../../shared/dictation'
import {
  DICTATION_CHANNELS,
  getDictationShortcutAccelerator,
  getDictationShortcutLabel,
  getDictationShortcutTriggerKey,
  normalizeDictationModelSelection,
  matchesDictationShortcutInput,
  normalizeDictationShortcutInputKey,
  type DictationPresetShortcutId
} from '../../shared/dictation'
import { DictationController } from './dictationController'
import {
  LinuxDictationBackendRouter,
  MockDictationBackend,
  ParakeetCoreMlBackend,
  SherpaOnnxBackend,
  WhisperVulkanBackend,
  type DictationBackend
} from './dictationBackends'
import { DictationHistoryStore } from './dictationHistoryStore'
import type { DictationOverlayManager } from './dictationOverlayManager'
import {
  getMicrophonePermissionSnapshot,
  openMicrophonePrivacySettings,
  requestMicrophonePermission
} from './dictationPermissions'
import { insertTextIntoActiveApplication } from './externalTextInsertion'
import { FileTranscriptionManager } from './fileTranscriptionManager'
import { GlobalModifierShortcutMonitor } from './globalModifierShortcutMonitor'
import { ModifierHoldShortcut, type ModifierHoldKeyEvent } from './modifierHoldShortcut'
import { ModifierToggleShortcut } from './modifierToggleShortcut'
import { NativeDictationRuntime } from './nativeDictationRuntime'
import { ParakeetModelInstaller } from './parakeetModelInstaller'
import { SherpaOnnxModelInstaller } from './sherpaOnnxModelInstaller'
import { SherpaOnnxRuntime } from './sherpaOnnxRuntime'
import { WhisperModelInstaller } from './whisperModelInstaller'
import { WhisperRuntimeProcess } from './whisperRuntimeProcess'

const MODIFIER_HOLD_DEBOUNCE_MS = 180
const GLOBAL_SHORTCUT_RETRY_MS = 3000

type DictationGlobalShortcut = Pick<typeof globalShortcut, 'register' | 'unregister'>
type DictationDialog = Pick<typeof dialog, 'showOpenDialog'>
type DictationWindowRegistry = Pick<typeof BrowserWindow, 'getAllWindows' | 'getFocusedWindow'>

type DictationModelInstaller = {
  getSnapshot: () => DictationModelInstallSnapshot
  install: () => Promise<DictationModelInstallSnapshot>
}

type DictationManagerOptions = {
  backend?: DictationBackend
  browserWindows?: DictationWindowRegistry
  debounceMs?: number
  electronGlobalShortcut?: DictationGlobalShortcut
  electronDialog?: DictationDialog
  fileTranscriptionManager?: Pick<FileTranscriptionManager, 'transcribe'>
  getAppPath?: () => string
  getMainWindow?: () => BrowserWindow | null
  getResourcesPath?: () => string
  getUserDataPath?: () => string
  historyStore?: DictationHistoryStore
  modelInstaller?: DictationModelInstaller
  nativeRuntime?: NativeDictationRuntime
  overlayManager?: DictationOverlayManager
  platform?: NodeJS.Platform
  sherpaOnnxRuntime?: SherpaOnnxRuntime
  whisperRuntimeProcess?: WhisperRuntimeProcess
}

export class DictationManager {
  private readonly controller: DictationController
  private readonly debounceMs: number
  private readonly browserWindows: DictationWindowRegistry
  private readonly electronDialog: DictationDialog
  private readonly electronGlobalShortcut: DictationGlobalShortcut
  private readonly fileTranscriptionManager: Pick<FileTranscriptionManager, 'transcribe'>
  private readonly getMainWindow: () => BrowserWindow | null
  private readonly getUserDataPath: () => string
  private readonly historyStore: DictationHistoryStore
  private readonly globalShortcutMonitor: GlobalModifierShortcutMonitor
  private readonly linuxParakeetModelInstaller: DictationModelInstaller | null = null
  private readonly modelInstaller: DictationModelInstaller
  private readonly nativeRuntime: NativeDictationRuntime
  private readonly overlayManager?: DictationOverlayManager
  private readonly platform: NodeJS.Platform
  private readonly sherpaOnnxRuntime: SherpaOnnxRuntime
  private readonly whisperRuntimeProcess: WhisperRuntimeProcess
  private readonly shortcut = new ModifierHoldShortcut()
  private readonly toggleShortcut = new ModifierToggleShortcut()
  private readonly pickedTranscriptionAudioFilePaths = new Set<string>()
  private globalShortcutAccelerator: string | null = null
  private linuxShortcutAvailability: DictationShortcutAvailability = {
    mode: 'hold',
    scope: 'focused'
  }
  private globalShortcutRetryTimer: NodeJS.Timeout | null = null
  private hasReportedGlobalShortcutPermissionError = false
  private pendingStartTimer: NodeJS.Timeout | null = null
  private customShortcutToggleArmed = true
  private currentDictationModelSelection: DictationModelSelection

  constructor({
    backend,
    browserWindows = BrowserWindow,
    debounceMs = MODIFIER_HOLD_DEBOUNCE_MS,
    electronDialog = dialog,
    electronGlobalShortcut = globalShortcut,
    fileTranscriptionManager,
    getAppPath = () => process.cwd(),
    getMainWindow = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0],
    getResourcesPath = () => process.cwd(),
    getUserDataPath = () => process.cwd(),
    historyStore,
    modelInstaller,
    nativeRuntime,
    overlayManager,
    platform = process.platform,
    sherpaOnnxRuntime,
    whisperRuntimeProcess
  }: DictationManagerOptions = {}) {
    this.browserWindows = browserWindows
    this.debounceMs = debounceMs
    this.electronDialog = electronDialog
    this.electronGlobalShortcut = electronGlobalShortcut
    this.getMainWindow = getMainWindow
    this.getUserDataPath = getUserDataPath
    this.historyStore = historyStore ?? new DictationHistoryStore({ getUserDataPath })
    this.overlayManager = overlayManager
    this.platform = platform
    this.currentDictationModelSelection = normalizeDictationModelSelection(undefined, platform)
    if (platform === 'linux') {
      this.linuxShortcutAvailability = {
        mode: 'toggle',
        scope: 'global'
      }
    }
    this.modelInstaller =
      modelInstaller ??
      createModelInstaller({
        getUserDataPath,
        onChange: () => this.broadcastSnapshot(this.controller.getSnapshot()),
        platform
      })
    this.linuxParakeetModelInstaller =
      platform === 'linux'
        ? new SherpaOnnxModelInstaller({
            getUserDataPath,
            onChange: () => this.broadcastSnapshot(this.controller.getSnapshot())
          })
        : null
    this.nativeRuntime =
      nativeRuntime ??
      new NativeDictationRuntime({
        getAppPath,
        getResourcesPath
      })
    this.sherpaOnnxRuntime = sherpaOnnxRuntime ?? new SherpaOnnxRuntime()
    this.whisperRuntimeProcess =
      whisperRuntimeProcess ??
      new WhisperRuntimeProcess({
        getAppPath,
        getResourcesPath
      })
    this.globalShortcutMonitor = new GlobalModifierShortcutMonitor({
      nativeRuntime: this.nativeRuntime,
      onEvent: (event) => this.handleShortcutEvent(event),
      platform
    })

    const resolvedBackend = backend ?? this.createPlatformBackend()
    this.fileTranscriptionManager =
      fileTranscriptionManager ??
      new FileTranscriptionManager({
        backend: resolvedBackend,
        getUserDataPath,
        platform
      })
    this.controller = new DictationController({
      backend: resolvedBackend,
      emitSnapshot: (snapshot) => this.broadcastSnapshot(snapshot),
      getModelSnapshot: () => this.getActiveModelInstaller().getSnapshot(),
      getShortcutAvailability: () => this.getShortcutAvailability(),
      recordTranscript: async (request) => {
        await this.historyStore.recordTranscript(request)
      },
      requestCaptureStart: () => this.sendCaptureCommand({ type: 'start' }),
      requestCaptureStop: () => this.sendCaptureCommand({ type: 'stop' }),
      requestInsertion: (request) => this.requestInsertion(request),
      reportInsertionResult: (result) => {
        void this.historyStore.updateInsertionTarget(result.transcriptId, result.target)
      }
    })
  }

  attachWindow(window: BrowserWindow): void {
    window.webContents.on('before-input-event', (event, input) => {
      const snapshot = this.controller.getSnapshot()
      if (!snapshot.settings.enabled) return
      if (
        this.globalShortcutMonitor.isRunning() &&
        this.globalShortcutMonitor.observesCurrentAppEvents()
      ) {
        return
      }

      if (this.platform === 'linux') {
        if (
          snapshot.shortcutAvailability.mode === 'toggle' &&
          snapshot.shortcutAvailability.scope === 'focused' &&
          matchesDictationShortcutInput(snapshot.settings, input)
        ) {
          event.preventDefault()
          void this.handleLinuxToggleShortcut()
        }
        return
      }

      this.handleShortcutEvent({
        alt: input.alt,
        control: input.control,
        key: input.key,
        meta: input.meta,
        shift: input.shift,
        type: input.type === 'keyUp' ? 'keyUp' : 'keyDown'
      })
    })

    window.on('closed', () => {
      this.resetShortcutState()
    })
  }

  registerIpc(): void {
    ipcMain.handle(DICTATION_CHANNELS.completeCapture, (_, result: DictationCaptureResult) =>
      this.completeCapture(result)
    )
    ipcMain.handle(DICTATION_CHANNELS.clearHistory, () => this.historyStore.clearHistory())
    ipcMain.handle(DICTATION_CHANNELS.deleteHistoryEntry, (_, request: { id: string }) =>
      this.historyStore.deleteEntry(request.id)
    )
    ipcMain.handle(DICTATION_CHANNELS.getMicrophonePermission, () =>
      getMicrophonePermissionSnapshot()
    )
    ipcMain.handle(DICTATION_CHANNELS.installModel, async () => {
      await this.getActiveModelInstaller().install()
      const snapshot = this.controller.getSnapshot()
      this.broadcastSnapshot(snapshot)
      return snapshot
    })
    ipcMain.handle(
      DICTATION_CHANNELS.insertExternalText,
      (_, request: DictationExternalInsertRequest) =>
        insertTextIntoActiveApplication(request.text, { nativeRuntime: this.nativeRuntime })
    )
    ipcMain.handle(DICTATION_CHANNELS.pickTranscriptionAudioFile, () =>
      this.pickTranscriptionAudioFile()
    )
    ipcMain.handle(
      DICTATION_CHANNELS.transcribeAudioFile,
      (_, request: DictationFileTranscriptionRequest) => this.transcribeAudioFile(request)
    )
    ipcMain.handle(DICTATION_CHANNELS.listHistory, (_, request) =>
      this.historyStore.listHistory(request)
    )
    ipcMain.handle(DICTATION_CHANNELS.loadStats, () => this.historyStore.getStats())
    ipcMain.handle(DICTATION_CHANNELS.loadSnapshot, () => this.controller.getSnapshot())
    ipcMain.handle(DICTATION_CHANNELS.updateSettings, async (_, settings: DictationSettings) => {
      this.currentDictationModelSelection = normalizeDictationModelSelection(
        settings.modelSelection,
        this.platform
      )
      const snapshot = this.controller.updateSettings(settings)
      this.resetShortcutState()
      this.syncGlobalShortcut()
      this.syncGlobalShortcutMonitor(snapshot.settings.enabled)
      await this.overlayManager?.setEnabled(settings.overlayEnabled)
      return snapshot
    })
    ipcMain.handle(DICTATION_CHANNELS.requestMicrophonePermission, () =>
      requestMicrophonePermission()
    )
    ipcMain.handle(DICTATION_CHANNELS.testTranscription, () => this.controller.testTranscription())
    ipcMain.handle(DICTATION_CHANNELS.toggleRecording, () => this.toggleRecording())
    ipcMain.on(DICTATION_CHANNELS.completeInsertion, (_, result: DictationInsertionResult) => {
      this.controller.reportInsertion(result)
    })
    ipcMain.on(DICTATION_CHANNELS.openMicrophoneSettings, () => {
      openMicrophonePrivacySettings()
    })
    ipcMain.on(DICTATION_CHANNELS.openAudioSettings, () => {
      this.overlayManager?.openAudioSettings()
    })
    ipcMain.on(DICTATION_CHANNELS.openMainWindow, () => {
      this.overlayManager?.openMainWindow()
    })
    ipcMain.on(DICTATION_CHANNELS.finishOverlayDrag, () => {
      this.overlayManager?.finishDrag()
    })
    ipcMain.on(DICTATION_CHANNELS.moveOverlay, (_, request: DictationOverlayMoveRequest) => {
      this.overlayManager?.moveBy(request)
    })
    ipcMain.on(DICTATION_CHANNELS.setOverlayExpanded, (_, expanded: boolean) => {
      this.overlayManager?.setExpanded(Boolean(expanded))
    })
    this.syncGlobalShortcut()
    this.syncGlobalShortcutMonitor(this.controller.getSnapshot().settings.enabled)
  }

  stop(): void {
    this.globalShortcutMonitor.stop()
    this.clearGlobalShortcutRetry()
    this.hasReportedGlobalShortcutPermissionError = false
    this.clearPendingStart()
    this.resetShortcutState()
    if (this.globalShortcutAccelerator) {
      this.electronGlobalShortcut.unregister(this.globalShortcutAccelerator)
      this.globalShortcutAccelerator = null
    }
  }

  private toggleRecording(): Promise<DictationSnapshot> {
    const snapshot = this.controller.getSnapshot()
    if (snapshot.state === 'recording') return this.controller.stopRecording()
    if (snapshot.state === 'idle' || snapshot.state === 'error') {
      return this.controller.startRecording()
    }

    return Promise.resolve(snapshot)
  }

  private handleShortcutEvent(event: ModifierHoldKeyEvent): void {
    const snapshot = this.controller.getSnapshot()
    if (snapshot.settings.shortcutId === 'custom') {
      this.handleCustomShortcutEvent(event, snapshot)
      return
    }

    if (snapshot.settings.recordingMode === 'toggle') {
      const action = this.toggleShortcut.update(event, snapshot.settings.shortcutId)
      if (action.type === 'toggle_recording') {
        this.clearPendingStart()
        this.shortcut.reset()
        this.overlayManager?.presentOnActiveDisplay()
        void this.toggleRecording()
      }
      return
    }

    const action = this.shortcut.update(event, this.controller.getShortcutId())

    if (action.type === 'schedule_start') {
      this.clearPendingStart()
      this.overlayManager?.presentOnActiveDisplay()
      this.pendingStartTimer = setTimeout(() => {
        this.pendingStartTimer = null
        if (this.shortcut.commitPendingStart()) {
          this.overlayManager?.presentOnActiveDisplay()
          void this.controller.startRecording()
        }
      }, this.debounceMs)
      return
    }

    if (action.type === 'cancel_pending_start') {
      this.clearPendingStart()
      return
    }

    if (action.type === 'stop_recording') {
      this.clearPendingStart()
      this.overlayManager?.presentOnActiveDisplay()
      void this.controller.stopRecording()
    }
  }

  private handleCustomShortcutEvent(
    event: ModifierHoldKeyEvent,
    snapshot: DictationSnapshot
  ): void {
    const input = {
      alt: event.alt,
      control: event.control,
      key: event.key,
      meta: event.meta,
      shift: event.shift,
      type: event.type
    }
    const matches = matchesDictationShortcutInput(snapshot.settings, input)
    const triggerKey = getDictationShortcutTriggerKey(snapshot.settings, this.platform)

    if (snapshot.settings.recordingMode === 'toggle') {
      if (event.type === 'keyUp' && normalizeDictationShortcutInputKey(event.key) === triggerKey) {
        this.customShortcutToggleArmed = true
        return
      }

      if (!matches) {
        this.customShortcutToggleArmed = true
        return
      }

      if (event.type !== 'keyDown') return
      if (!this.customShortcutToggleArmed) return

      this.customShortcutToggleArmed = false
      this.clearPendingStart()
      this.shortcut.reset()
      this.toggleShortcut.reset()
      this.overlayManager?.presentOnActiveDisplay()
      void this.toggleRecording()
      return
    }

    const state = snapshot.state

    if (event.type === 'keyDown' && matches) {
      if (state === 'idle' || state === 'error') {
        this.clearPendingStart()
        this.overlayManager?.presentOnActiveDisplay()
        void this.controller.startRecording()
      }
      return
    }

    if (state !== 'recording') return

    if (event.type === 'keyUp' && normalizeDictationShortcutInputKey(event.key) === triggerKey) {
      this.overlayManager?.presentOnActiveDisplay()
      void this.controller.stopRecording()
      return
    }

    if (!matches) {
      this.overlayManager?.presentOnActiveDisplay()
      void this.controller.stopRecording()
    }
  }

  private syncGlobalShortcutMonitor(enabled: boolean): void {
    if (this.platform === 'linux') return

    this.clearGlobalShortcutRetry()
    if (!enabled) {
      this.globalShortcutMonitor.stop()
      this.hasReportedGlobalShortcutPermissionError = false
      return
    }

    const monitorShortcutId = this.getGlobalShortcutMonitorId(this.controller.getShortcutId())

    if (this.globalShortcutMonitor.start(monitorShortcutId)) {
      this.hasReportedGlobalShortcutPermissionError = false
      return
    }

    if (!this.hasReportedGlobalShortcutPermissionError) {
      this.hasReportedGlobalShortcutPermissionError = true
      this.controller.failRecording(
        'Pixel could not start the global dictation bind monitor. Restart Pixel and confirm macOS Accessibility permission if the bind does not fire.'
      )
    }
    this.globalShortcutRetryTimer = setTimeout(() => {
      this.globalShortcutRetryTimer = null
      if (this.controller.getSnapshot().settings.enabled) {
        this.syncGlobalShortcutMonitor(true)
      }
    }, GLOBAL_SHORTCUT_RETRY_MS)
    this.globalShortcutRetryTimer.unref?.()
  }

  private clearGlobalShortcutRetry(): void {
    if (!this.globalShortcutRetryTimer) return

    clearTimeout(this.globalShortcutRetryTimer)
    this.globalShortcutRetryTimer = null
  }

  private clearPendingStart(): void {
    if (!this.pendingStartTimer) return

    clearTimeout(this.pendingStartTimer)
    this.pendingStartTimer = null
  }

  private resetShortcutState(): void {
    this.clearPendingStart()
    this.shortcut.reset()
    this.toggleShortcut.reset()
    this.customShortcutToggleArmed = true
  }

  private getGlobalShortcutMonitorId(shortcutId: DictationShortcutId): DictationPresetShortcutId {
    // The native monitor streams all key events; shortcut matching happens in TypeScript.
    if (shortcutId === 'custom') return 'control-option-hold'

    return shortcutId
  }

  private broadcastSnapshot(snapshot: DictationSnapshot): void {
    for (const window of this.browserWindows.getAllWindows()) {
      if (!window.webContents.isDestroyed()) {
        window.webContents.send(DICTATION_CHANNELS.state, snapshot)
      }
    }
  }

  private requestInsertion(request: DictationInsertRequest): void {
    if (this.shouldInsertIntoActiveExternalApp()) {
      void this.requestExternalInsertion(request)
      return
    }

    const targetWindow = this.getMainProcessTargetWindow()
    if (!targetWindow || targetWindow.webContents.isDestroyed()) {
      void this.requestExternalInsertion(request)
      return
    }

    targetWindow.webContents.send(DICTATION_CHANNELS.insertTranscript, request)
  }

  private shouldInsertIntoActiveExternalApp(): boolean {
    const focusedWindow = this.browserWindows.getFocusedWindow()

    return !focusedWindow || Boolean(this.overlayManager?.isOverlayWindow(focusedWindow))
  }

  private async requestExternalInsertion(request: DictationInsertRequest): Promise<void> {
    try {
      const result = await insertTextIntoActiveApplication(request.transcript.text, {
        nativeRuntime: this.nativeRuntime
      })
      this.controller.reportInsertion({
        ok: result.ok,
        reason: result.reason,
        target: result.target,
        transcriptId: request.transcriptId
      })
    } catch (error) {
      this.controller.reportInsertion({
        ok: false,
        reason:
          error instanceof Error ? error.message : 'Could not paste transcript outside Pixel.',
        target: 'clipboard',
        transcriptId: request.transcriptId
      })
    }
  }

  private async pickTranscriptionAudioFile(): Promise<DictationFilePickResult> {
    const options: OpenDialogOptions = {
      buttonLabel: 'Transcribe',
      filters: [
        {
          extensions: ['m4a', 'aac', 'mp3', 'mp4', 'mov', 'wav'],
          name: 'Audio files'
        }
      ],
      properties: ['openFile']
    }
    const targetWindow = this.getMainProcessTargetWindow()
    const result = targetWindow
      ? await this.electronDialog.showOpenDialog(targetWindow, options)
      : await this.electronDialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) {
      return {
        canceled: true
      }
    }

    const filePath = result.filePaths[0]
    this.pickedTranscriptionAudioFilePaths.add(filePath)

    return {
      canceled: false,
      fileName: basename(filePath),
      filePath
    }
  }

  private async transcribeAudioFile({
    filePath
  }: DictationFileTranscriptionRequest): Promise<DictationFileTranscriptionResult> {
    if (!this.pickedTranscriptionAudioFilePaths.has(filePath)) {
      return {
        fileName: basename(filePath),
        filePath,
        ok: false,
        reason: 'Choose an audio file from Pixel before transcribing it.'
      }
    }

    this.pickedTranscriptionAudioFilePaths.delete(filePath)
    return this.fileTranscriptionManager.transcribe({ filePath })
  }

  private async completeCapture(result: DictationCaptureResult): Promise<DictationSnapshot> {
    if (!result.ok) return this.controller.failRecording(result.reason)

    const capturesDirectory = join(this.getUserDataPath(), 'dictation', 'captures')
    await mkdir(capturesDirectory, { recursive: true })

    const audioFilePath = join(capturesDirectory, `${Date.now()}-${randomUUID()}.wav`)
    await writeFile(audioFilePath, this.decodeCaptureAudio(result))

    try {
      return await this.controller.completeRecording({ audioFilePath })
    } finally {
      if (!this.controller.getSnapshot().settings.keepLastAudioSample) {
        await rm(audioFilePath, { force: true })
      }
    }
  }

  private decodeCaptureAudio(result: Extract<DictationCaptureResult, { ok: true }>): Buffer {
    if (typeof result.audioBase64 === 'string' && result.audioBase64.length > 0) {
      return Buffer.from(result.audioBase64, 'base64')
    }

    if (result.audioData instanceof ArrayBuffer) {
      return Buffer.from(result.audioData)
    }

    throw new TypeError('Dictation capture payload did not include serializable audio data.')
  }

  private sendCaptureCommand(command: DictationCaptureCommand): void {
    const targetWindow = this.getMainProcessTargetWindow()

    if (!targetWindow || targetWindow.webContents.isDestroyed()) {
      this.controller.failRecording('Pixel has no available window for microphone capture.')
      return
    }

    targetWindow.webContents.send(DICTATION_CHANNELS.captureCommand, command)
  }

  private createPlatformBackend(): DictationBackend {
    if (this.platform === 'linux') {
      const parakeetBackend = new SherpaOnnxBackend({
        getModelSnapshot: () =>
          (this.linuxParakeetModelInstaller ?? this.modelInstaller).getSnapshot(),
        platform: this.platform,
        runtime: this.sherpaOnnxRuntime
      })
      const whisperBackend = new WhisperVulkanBackend({
        getModelSnapshot: () => this.modelInstaller.getSnapshot(),
        platform: this.platform,
        runtime: this.whisperRuntimeProcess
      })

      return new LinuxDictationBackendRouter({
        parakeetBackend,
        platform: this.platform,
        whisperBackend
      })
    }

    if (this.platform === 'darwin') {
      return new ParakeetCoreMlBackend({
        getModelSnapshot: () => this.modelInstaller.getSnapshot(),
        platform: this.platform,
        runtime: this.nativeRuntime
      })
    }

    return new MockDictationBackend()
  }

  private getActiveModelInstaller(): DictationModelInstaller {
    if (this.platform === 'linux' && this.currentDictationModelSelection === 'parakeet') {
      return this.linuxParakeetModelInstaller ?? this.modelInstaller
    }

    return this.modelInstaller
  }

  private syncGlobalShortcut(): void {
    if (this.platform !== 'linux') return

    if (this.globalShortcutAccelerator) {
      this.electronGlobalShortcut.unregister(this.globalShortcutAccelerator)
      this.globalShortcutAccelerator = null
    }

    const snapshot = this.controller.getSnapshot()
    if (!snapshot.settings.enabled) return

    const accelerator = getDictationShortcutAccelerator(snapshot.settings, 'linux')
    const registered = this.tryRegisterLinuxShortcut(accelerator)
    if (registered) {
      this.globalShortcutAccelerator = accelerator
      this.linuxShortcutAvailability = {
        mode: 'toggle',
        scope: 'global'
      }
      this.broadcastSnapshot(this.controller.getSnapshot())
      return
    }

    this.linuxShortcutAvailability = {
      message: getLinuxShortcutFallbackMessage(
        getDictationShortcutLabel(
          snapshot.settings.shortcutId,
          'linux',
          snapshot.settings.customShortcutAccelerator
        )
      ),
      mode: 'toggle',
      scope: 'focused'
    }
    this.broadcastSnapshot(this.controller.getSnapshot())
  }

  private getShortcutAvailability(): DictationShortcutAvailability {
    if (this.platform === 'linux') return this.linuxShortcutAvailability

    return {
      mode: 'hold',
      scope: 'focused'
    }
  }

  private tryRegisterLinuxShortcut(accelerator: string): boolean {
    try {
      return this.electronGlobalShortcut.register(accelerator, () => {
        void this.handleLinuxToggleShortcut()
      })
    } catch {
      return false
    }
  }

  private async handleLinuxToggleShortcut(): Promise<void> {
    const snapshot = this.controller.getSnapshot()

    if (snapshot.state === 'recording') {
      await this.controller.stopRecording()
      return
    }

    if (snapshot.state === 'idle' || snapshot.state === 'error') {
      await this.controller.startRecording()
    }
  }

  private getMainProcessTargetWindow(): BrowserWindow | null {
    const preferredWindow = this.getMainWindow()
    if (
      preferredWindow &&
      !preferredWindow.webContents.isDestroyed() &&
      !this.overlayManager?.isOverlayWindow(preferredWindow)
    ) {
      return preferredWindow
    }

    return (
      this.browserWindows
        .getAllWindows()
        .find(
          (window) =>
            !window.webContents.isDestroyed() && !this.overlayManager?.isOverlayWindow(window)
        ) ?? null
    )
  }
}

function createModelInstaller({
  getUserDataPath,
  onChange,
  platform
}: {
  getUserDataPath: () => string
  onChange: () => void
  platform: NodeJS.Platform
}): DictationModelInstaller {
  if (platform === 'linux') {
    return new WhisperModelInstaller({
      getUserDataPath,
      onChange
    })
  }

  return new ParakeetModelInstaller({
    getUserDataPath,
    onChange
  })
}

function getLinuxShortcutFallbackMessage(shortcut: string): string {
  return `Pixel could not register ${shortcut} as a global Linux shortcut. Another app or desktop session may already be using it, so the bind will work while Pixel is focused.`
}
