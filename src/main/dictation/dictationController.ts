import { randomUUID } from 'crypto'
import type {
  DictationModelInstallSnapshot,
  DictationShortcutAvailability,
  DictationShortcutId,
  DictationInsertRequest,
  DictationInsertionResult,
  DictationSettings,
  DictationSnapshot,
  DictationState,
  DictationTranscript
} from '../../shared/dictation'
import {
  PARAKEET_COREML_MODEL_DOWNLOAD_SIZE_LABEL,
  PARAKEET_COREML_MODEL_URL,
  getDefaultDictationAcceleratorSelection,
  getDefaultDictationModelSelection,
  getDictationShortcutLabel,
  normalizeDictationAcceleratorSelection,
  normalizeDictationModelSelection,
  normalizeDictationShortcutAccelerator
} from '../../shared/dictation'
import type { DictationBackend } from './dictationBackends'

const DEFAULT_DICTATION_MODEL_SELECTION = getDefaultDictationModelSelection()

const DEFAULT_DICTATION_SETTINGS: DictationSettings = {
  acceleratorSelection: getDefaultDictationAcceleratorSelection(DEFAULT_DICTATION_MODEL_SELECTION),
  customShortcutAccelerator: '',
  enabled: false,
  keepAudioHistory: false,
  keepLastAudioSample: false,
  keepTranscriptHistory: true,
  modelSelection: DEFAULT_DICTATION_MODEL_SELECTION,
  overlayEnabled: false,
  recordingMode: 'hold',
  shortcutId: 'control-option-hold'
}
const DEFAULT_MIN_RECORDING_MS = 900

const DEFAULT_MODEL_INSTALL_SNAPSHOT: DictationModelInstallSnapshot = {
  downloadedBytes: 0,
  percent: 0,
  requiredBytesLabel: PARAKEET_COREML_MODEL_DOWNLOAD_SIZE_LABEL,
  sourceUrl: PARAKEET_COREML_MODEL_URL,
  status: 'not_installed',
  totalBytes: 0
}

type DictationControllerDependencies = {
  backend: DictationBackend
  emitSnapshot: (snapshot: DictationSnapshot) => void
  getModelSnapshot?: () => DictationModelInstallSnapshot
  getShortcutAvailability?: () => DictationShortcutAvailability
  now?: () => number
  recordTranscript?: (request: {
    audioFilePath: string
    keepAudioHistory: boolean
    transcript: DictationTranscript
    transcriptId: string
  }) => Promise<void>
  requestCaptureStart?: () => void
  requestCaptureStop?: () => void
  requestInsertion: (request: DictationInsertRequest) => void
  reportInsertionResult?: (result: DictationInsertionResult) => void
  minRecordingMs?: number
  testRecordingMs?: number
}

type DictationRecordingInput = {
  audioFilePath: string
}

export class DictationController {
  private readonly backend: DictationBackend
  private readonly emitSnapshot: (snapshot: DictationSnapshot) => void
  private readonly getModelSnapshot: () => DictationModelInstallSnapshot
  private readonly getShortcutAvailability: () => DictationShortcutAvailability
  private readonly now: () => number
  private readonly recordTranscript: NonNullable<
    DictationControllerDependencies['recordTranscript']
  >
  private readonly requestCaptureStart: () => void
  private readonly requestCaptureStop: () => void
  private readonly requestInsertion: (request: DictationInsertRequest) => void
  private readonly reportInsertionResult: NonNullable<
    DictationControllerDependencies['reportInsertionResult']
  >
  private readonly minRecordingMs: number
  private readonly testRecordingMs: number
  private error: string | undefined
  private lastInsertionTarget: DictationSnapshot['lastInsertionTarget']
  private lastTranscript: DictationTranscript | undefined
  private lastTranscriptId: string | undefined
  private recordingStartedAt = 0
  private settings = DEFAULT_DICTATION_SETTINGS
  private state: DictationState = 'idle'
  private pendingStopTimer: NodeJS.Timeout | null = null
  private testRecordingTimer: NodeJS.Timeout | null = null

  constructor({
    backend,
    emitSnapshot,
    getModelSnapshot = () => DEFAULT_MODEL_INSTALL_SNAPSHOT,
    getShortcutAvailability = () => ({
      mode: 'hold',
      scope: 'focused'
    }),
    now = () => Date.now(),
    recordTranscript = async () => {},
    requestCaptureStart = () => {},
    requestCaptureStop = () => {},
    requestInsertion,
    reportInsertionResult = () => {},
    minRecordingMs = DEFAULT_MIN_RECORDING_MS,
    testRecordingMs = 3000
  }: DictationControllerDependencies) {
    this.backend = backend
    this.emitSnapshot = emitSnapshot
    this.getModelSnapshot = getModelSnapshot
    this.getShortcutAvailability = getShortcutAvailability
    this.now = now
    this.recordTranscript = recordTranscript
    this.requestCaptureStart = requestCaptureStart
    this.requestCaptureStop = requestCaptureStop
    this.requestInsertion = requestInsertion
    this.reportInsertionResult = reportInsertionResult
    this.minRecordingMs = minRecordingMs
    this.testRecordingMs = testRecordingMs
    this.backend.updateSettings?.(this.settings)
  }

  getSnapshot(): DictationSnapshot {
    const shortcutPlatform =
      this.backend.id === 'onnx-sherpa'
        ? 'linux'
        : this.backend.id === 'macos-parakeet-coreml'
          ? 'darwin'
          : process.platform

    return {
      backend: this.backend.getStatus(),
      error: this.error,
      lastInsertionTarget: this.lastInsertionTarget,
      lastTranscript: this.lastTranscript,
      lastTranscriptId: this.lastTranscriptId,
      model: this.getModelSnapshot(),
      settings: this.settings,
      shortcut: getDictationShortcutLabel(
        this.settings.shortcutId,
        shortcutPlatform,
        this.settings.customShortcutAccelerator
      ),
      shortcutAvailability: this.getShortcutAvailability(),
      state: this.state
    }
  }

  reportInsertion(result: DictationInsertionResult): DictationSnapshot {
    if (!this.lastTranscript) return this.getSnapshot()

    if (!result.ok) {
      this.setState('error', result.reason ?? 'Could not insert the transcript.')
      return this.getSnapshot()
    }

    this.lastInsertionTarget = result.target
    this.reportInsertionResult(result)
    this.setState('idle')
    return this.getSnapshot()
  }

  async startRecording(): Promise<DictationSnapshot> {
    if (!this.settings.enabled) {
      this.setState('error', 'Local transcriber is disabled.')
      return this.getSnapshot()
    }

    const backendStatus = this.backend.getStatus()
    if (!backendStatus.ready) {
      this.setState('error', backendStatus.message ?? 'Dictation backend is not ready.')
      return this.getSnapshot()
    }

    if (this.state !== 'idle' && this.state !== 'error') return this.getSnapshot()

    this.error = undefined
    this.clearPendingStopTimer()
    this.recordingStartedAt = this.now()
    this.setState('recording')
    this.requestCaptureStart()
    return this.getSnapshot()
  }

  async stopRecording(): Promise<DictationSnapshot> {
    if (this.state !== 'recording') return this.getSnapshot()

    this.clearTestRecordingTimer()
    const elapsedMs = Math.max(0, this.now() - this.recordingStartedAt)
    if (elapsedMs < this.minRecordingMs) {
      this.clearPendingStopTimer()
      this.pendingStopTimer = setTimeout(() => {
        this.pendingStopTimer = null
        void this.stopRecording()
      }, this.minRecordingMs - elapsedMs)
      return this.getSnapshot()
    }

    this.setState('transcribing')
    this.requestCaptureStop()
    return this.getSnapshot()
  }

  async completeRecording({ audioFilePath }: DictationRecordingInput): Promise<DictationSnapshot> {
    if (this.state !== 'transcribing') return this.getSnapshot()

    const stoppedAt = this.now()

    try {
      const transcript = await this.backend.transcribe({
        audioFilePath,
        startedAt: this.recordingStartedAt,
        stoppedAt
      })
      const transcriptId = randomUUID()
      this.lastTranscript = transcript
      this.lastTranscriptId = transcriptId
      if (this.settings.keepTranscriptHistory) {
        try {
          await this.recordTranscript({
            audioFilePath,
            keepAudioHistory: this.settings.keepAudioHistory,
            transcript,
            transcriptId
          })
        } catch (error) {
          console.warn(
            'Could not store dictation transcript history.',
            error instanceof Error ? error.message : error
          )
        }
      }
      this.setState('inserting')
      this.requestInsertion({
        transcript,
        transcriptId
      })
    } catch (error) {
      this.setState(
        'error',
        error instanceof Error ? error.message : 'Dictation backend failed during transcription.'
      )
    }

    return this.getSnapshot()
  }

  async testTranscription(): Promise<DictationSnapshot> {
    const snapshot = await this.startRecording()
    if (snapshot.state === 'recording') {
      this.clearTestRecordingTimer()
      this.testRecordingTimer = setTimeout(() => {
        this.testRecordingTimer = null
        void this.stopRecording()
      }, this.testRecordingMs)
    }

    return snapshot
  }

  failRecording(reason: string): DictationSnapshot {
    this.clearPendingStopTimer()
    this.clearTestRecordingTimer()
    this.setState('error', reason)
    return this.getSnapshot()
  }

  updateSettings(settings: DictationSettings): DictationSnapshot {
    const modelSelection = normalizeDictationModelSelection(settings.modelSelection)
    this.settings = {
      acceleratorSelection: normalizeDictationAcceleratorSelection(
        settings.acceleratorSelection,
        modelSelection
      ),
      customShortcutAccelerator: normalizeDictationShortcutAccelerator(
        settings.customShortcutAccelerator
      ),
      enabled: settings.enabled,
      keepAudioHistory: settings.keepAudioHistory,
      keepLastAudioSample: settings.keepLastAudioSample,
      keepTranscriptHistory: settings.keepTranscriptHistory,
      modelSelection,
      overlayEnabled: settings.overlayEnabled,
      recordingMode: settings.recordingMode,
      shortcutId: settings.shortcutId
    }
    this.backend.updateSettings?.(this.settings)
    if (!this.settings.enabled && this.state !== 'idle') {
      this.clearPendingStopTimer()
      this.clearTestRecordingTimer()
      this.setState('idle')
    } else {
      this.emitSnapshot(this.getSnapshot())
    }

    return this.getSnapshot()
  }

  getShortcutId(): DictationShortcutId {
    return this.settings.shortcutId
  }

  private setState(state: DictationState, error?: string): void {
    this.state = state
    this.error = error
    this.emitSnapshot(this.getSnapshot())
  }

  private clearTestRecordingTimer(): void {
    if (!this.testRecordingTimer) return

    clearTimeout(this.testRecordingTimer)
    this.testRecordingTimer = null
  }

  private clearPendingStopTimer(): void {
    if (!this.pendingStopTimer) return

    clearTimeout(this.pendingStopTimer)
    this.pendingStopTimer = null
  }
}
