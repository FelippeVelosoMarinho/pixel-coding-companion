import {
  DICTATION_ACCELERATOR_SELECTION_OPTIONS,
  DICTATION_MODEL_SELECTION_OPTIONS,
  PARAKEET_COREML_MODEL_DOWNLOAD_SIZE_LABEL,
  PARAKEET_COREML_MODEL_URL,
  createDictationShortcutAccelerator,
  getDictationShortcutLabel,
  normalizeDictationAcceleratorSelection,
  type DictationAcceleratorSelection,
  type DictationMicrophonePermissionSnapshot,
  type DictationModelSelection,
  type DictationSnapshot,
  type DictationStatsSnapshot
} from '../../../shared/dictation'
import { useState, type KeyboardEvent } from 'react'
import type { WorkspaceFeatureSettings } from '../../../shared/workspace'
import type { DictationAudioInputDevice } from '../app/dictationCapture'
import { getRendererPlatform } from '../app/runtimePlatform'

type DictationPanelProps = {
  audioInputDevices: DictationAudioInputDevice[]
  description?: string
  dictationSnapshot?: DictationSnapshot | null
  dictationStats?: DictationStatsSnapshot | null
  embedded?: boolean
  featureSettings: WorkspaceFeatureSettings
  microphonePermission: DictationMicrophonePermissionSnapshot | null
  title?: string
  onChangeFeatureSettings: (featureSettings: WorkspaceFeatureSettings) => void
  onInstallModel: () => void
  onOpenMicrophoneSettings: () => void
  onRefreshAudioInputs: () => void
  onRequestMicrophonePermission: () => Promise<DictationMicrophonePermissionSnapshot>
  onTestDictation: () => void
}

function getBackendStatusLabel(snapshot?: DictationSnapshot | null): string {
  if (!snapshot) return 'Checking'
  if (snapshot.backend.status === 'ready') return 'Ready'
  if (snapshot.backend.status === 'not_installed') return 'Not installed'
  if (snapshot.backend.status === 'installing') return 'Installing'
  if (snapshot.backend.status === 'runtime_missing') return 'Runtime missing'
  if (snapshot.backend.status === 'failed') return 'Failed'

  return 'Unsupported'
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB'

  const mib = bytes / 1024 / 1024
  if (mib < 1024) return `${mib.toFixed(mib >= 100 ? 0 : 1)} MB`

  return `${(mib / 1024).toFixed(1)} GB`
}

function formatDuration(durationMs: number): string {
  if (durationMs < 1000) return `${Math.round(durationMs)}ms`

  const seconds = Math.round(durationMs / 1000)
  if (seconds < 60) return `${seconds}s`

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${minutes}m ${remainingSeconds}s`
}

function getMicrophonePermissionLabel(
  permission: DictationMicrophonePermissionSnapshot | null
): string {
  if (!permission) return 'Checking'
  if (permission.status === 'granted') return 'Allowed'
  if (permission.status === 'not-determined') return 'Needs access'
  if (permission.status === 'denied') return 'Blocked'
  if (permission.status === 'restricted') return 'Restricted'
  if (permission.status === 'unsupported') return 'System'

  return 'Unknown'
}

function getModelAssetLabel(
  modelSelection: DictationModelSelection,
  snapshot?: DictationSnapshot | null
): string {
  if (modelSelection === 'whisper-medium') return 'Whisper Medium assets'
  if (snapshot?.backend.id === 'onnx-sherpa') return 'Parakeet ONNX assets'
  if (snapshot?.backend.id === 'macos-parakeet-coreml') return 'Parakeet Core ML assets'

  return 'Parakeet assets'
}

function getModelTitle(modelSelection: DictationModelSelection): string {
  return modelSelection === 'whisper-medium' ? 'Whisper Medium Model' : 'Parakeet Model'
}

function getModelInstallLabel(modelSelection: DictationModelSelection): string {
  return modelSelection === 'whisper-medium' ? 'Whisper Medium' : 'Parakeet'
}

function shouldShowMacMicrophoneSettings(snapshot?: DictationSnapshot | null): boolean {
  return snapshot?.backend.id === 'macos-parakeet-coreml'
}

function getShortcutPlatform(
  snapshot: DictationSnapshot | null | undefined,
  rendererPlatform: NodeJS.Platform
): NodeJS.Platform {
  if (snapshot?.backend.id === 'onnx-sherpa') return 'linux'
  if (snapshot?.backend.id === 'macos-parakeet-coreml') return 'darwin'

  return rendererPlatform
}

function getLinuxShortcutFallbackMessage(snapshot?: DictationSnapshot | null): string | null {
  if (
    snapshot?.shortcutAvailability.mode !== 'toggle' ||
    snapshot.shortcutAvailability.scope !== 'focused'
  ) {
    return null
  }

  return (
    snapshot.shortcutAvailability.message ??
    'Pixel could not register the selected Linux shortcut globally, so it will work while Pixel is focused.'
  )
}

export function DictationPanel({
  audioInputDevices,
  description = 'Local voice input for Pixel text targets.',
  dictationSnapshot,
  dictationStats,
  embedded = false,
  featureSettings,
  microphonePermission,
  title = 'Dictation',
  onChangeFeatureSettings,
  onInstallModel,
  onOpenMicrophoneSettings,
  onRefreshAudioInputs,
  onRequestMicrophonePermission,
  onTestDictation
}: DictationPanelProps): React.JSX.Element {
  const dictationBackendLabel = dictationSnapshot?.backend.label ?? 'Local backend'
  const dictationBackendStatus = getBackendStatusLabel(dictationSnapshot)
  const dictationBackendMessage =
    dictationSnapshot?.backend.ready === false ? dictationSnapshot.backend.message : undefined
  const rendererPlatform = getRendererPlatform()
  const selectedModel = featureSettings.localTranscriberModel
  const selectedAccelerator = normalizeDictationAcceleratorSelection(
    featureSettings.localTranscriberAccelerator,
    selectedModel,
    rendererPlatform
  )
  const isLinuxModelSelectionVisible = rendererPlatform === 'linux'
  const isParakeetSelected = selectedModel === 'parakeet'
  const modelAssetLabel = getModelAssetLabel(selectedModel, dictationSnapshot)
  const modelInstallLabel = getModelInstallLabel(selectedModel)
  const modelTitle = getModelTitle(selectedModel)
  const shortcutPlatform = getShortcutPlatform(dictationSnapshot, rendererPlatform)
  const linuxShortcutFallbackMessage = getLinuxShortcutFallbackMessage(dictationSnapshot)
  const model = dictationSnapshot?.model ?? {
    downloadedBytes: 0,
    percent: 0,
    requiredBytesLabel: PARAKEET_COREML_MODEL_DOWNLOAD_SIZE_LABEL,
    sourceUrl: PARAKEET_COREML_MODEL_URL,
    status: 'not_installed' as const,
    totalBytes: 0
  }
  const isModelInstalling = model.status === 'checking' || model.status === 'downloading'
  const isModelInstalled = model.status === 'installed'
  const modelProgressLabel =
    model.totalBytes > 0
      ? `${formatBytes(model.downloadedBytes)} of ${formatBytes(model.totalBytes)}`
      : model.requiredBytesLabel
  const canRunDictationTest =
    featureSettings.localTranscriberEnabled && Boolean(dictationSnapshot?.backend.ready)
  const defaultAudioInputLabel =
    audioInputDevices.find((device) => device.isDefault)?.label ?? 'System default microphone'
  const microphonePermissionLabel = getMicrophonePermissionLabel(microphonePermission)
  const selectedAudioInputIsMissing =
    Boolean(featureSettings.localTranscriberAudioInputDeviceId) &&
    !audioInputDevices.some(
      (device) => device.deviceId === featureSettings.localTranscriberAudioInputDeviceId
    )
  const visibleStats = dictationStats ?? {
    audioStorageBytes: 0,
    averageWordsPerTranscript: 0,
    estimatedKeystrokesAvoided: 0,
    totalDurationMs: 0,
    totalTranscripts: 0,
    totalWordsDictated: 0,
    updatedAt: '',
    wordsDictatedToday: 0
  }
  const isPushToTalkEnabled = featureSettings.localTranscriberRecordingMode === 'hold'
  const isToggleRecordingMode = !isPushToTalkEnabled
  const [isRecordingShortcut, setIsRecordingShortcut] = useState(false)
  const shortcutInputLabel = getDictationShortcutLabel(
    featureSettings.localTranscriberShortcut,
    shortcutPlatform,
    featureSettings.localTranscriberCustomShortcutAccelerator
  )
  const shortcutInputValue = isRecordingShortcut
    ? 'Press desired key combination...'
    : shortcutInputLabel

  const updateCustomShortcut = (accelerator: string): void => {
    onChangeFeatureSettings({
      ...featureSettings,
      localTranscriberCustomShortcutAccelerator: accelerator,
      localTranscriberShortcut: 'custom'
    })
  }

  const resetShortcut = (): void => {
    onChangeFeatureSettings({
      ...featureSettings,
      localTranscriberCustomShortcutAccelerator: '',
      localTranscriberShortcut: 'control-option-hold'
    })
  }

  const captureCustomShortcut = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.preventDefault()
    event.stopPropagation()

    if (event.key === 'Escape') {
      setIsRecordingShortcut(false)
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      resetShortcut()
      setIsRecordingShortcut(false)
      return
    }

    const accelerator = createDictationShortcutAccelerator(event)
    if (!accelerator) return

    updateCustomShortcut(accelerator)
    setIsRecordingShortcut(false)
  }

  const updatePushToTalk = (checked: boolean): void => {
    onChangeFeatureSettings({
      ...featureSettings,
      localTranscriberRecordingMode: checked ? 'hold' : 'toggle'
    })
  }

  const updateAudioInput = (deviceId: string): void => {
    onChangeFeatureSettings({
      ...featureSettings,
      localTranscriberAudioInputDeviceId: deviceId || null
    })
  }

  const updateTranscriberModel = (modelSelection: DictationModelSelection): void => {
    onChangeFeatureSettings({
      ...featureSettings,
      localTranscriberAccelerator: normalizeDictationAcceleratorSelection(
        featureSettings.localTranscriberAccelerator,
        modelSelection,
        rendererPlatform
      ),
      localTranscriberModel: modelSelection
    })
  }

  const updateTranscriberAccelerator = (
    acceleratorSelection: DictationAcceleratorSelection
  ): void => {
    onChangeFeatureSettings({
      ...featureSettings,
      localTranscriberAccelerator: normalizeDictationAcceleratorSelection(
        acceleratorSelection,
        selectedModel,
        rendererPlatform
      )
    })
  }

  const content = (
    <>
      {!embedded ? (
        <header className="dictation-panel__header">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </header>
      ) : null}

      <div className="dictation-panel__body app-dark-scroll">
        <section className="dictation-settings-group" aria-labelledby="dictation-overlay-title">
          <h2 id="dictation-overlay-title">Overlay</h2>

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <h3>Floating transcriber</h3>
              <p>Show a small always-on-top window for status and last-transcript copy.</p>
            </div>

            <div className="dictation-setting-control">
              <label className="feature-toggle feature-toggle--flat dictation-inline-toggle">
                <input
                  type="checkbox"
                  checked={featureSettings.dictationOverlayEnabled}
                  onChange={(event) =>
                    onChangeFeatureSettings({
                      ...featureSettings,
                      dictationOverlayEnabled: event.currentTarget.checked
                    })
                  }
                />
                <span>Show dictation overlay</span>
              </label>
            </div>
          </div>
        </section>

        <section className="dictation-settings-group" aria-labelledby="dictation-stats-title">
          <h2 id="dictation-stats-title">Productivity</h2>

          <div className="dictation-stats-grid" aria-label="Dictation productivity stats">
            <div className="dictation-stat">
              <span>Today</span>
              <strong>{visibleStats.wordsDictatedToday.toLocaleString()}</strong>
              <small>words dictated</small>
            </div>
            <div className="dictation-stat">
              <span>Total</span>
              <strong>{visibleStats.totalWordsDictated.toLocaleString()}</strong>
              <small>words dictated</small>
            </div>
            <div className="dictation-stat">
              <span>Avoided</span>
              <strong>{visibleStats.estimatedKeystrokesAvoided.toLocaleString()}</strong>
              <small>keystrokes</small>
            </div>
            <div className="dictation-stat">
              <span>Duration</span>
              <strong>{formatDuration(visibleStats.totalDurationMs)}</strong>
              <small>{visibleStats.totalTranscripts.toLocaleString()} transcripts</small>
            </div>
          </div>
        </section>

        <section className="dictation-settings-group" aria-labelledby="dictation-history-title">
          <h2 id="dictation-history-title">History Storage</h2>

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <h3>Transcript history</h3>
              <p>Keep searchable local transcripts so previous dictation can be copied later.</p>
            </div>

            <div className="dictation-setting-control">
              <label className="feature-toggle feature-toggle--flat dictation-inline-toggle">
                <input
                  type="checkbox"
                  checked={featureSettings.keepDictationTranscriptHistory}
                  onChange={(event) =>
                    onChangeFeatureSettings({
                      ...featureSettings,
                      keepDictationTranscriptHistory: event.currentTarget.checked
                    })
                  }
                />
                <span>Keep transcript history</span>
              </label>
              <label className="feature-toggle feature-toggle--flat dictation-inline-toggle">
                <input
                  type="checkbox"
                  checked={featureSettings.keepDictationAudioHistory}
                  onChange={(event) =>
                    onChangeFeatureSettings({
                      ...featureSettings,
                      keepDictationAudioHistory: event.currentTarget.checked
                    })
                  }
                />
                <span>Keep audio recordings</span>
              </label>
              <small className="dictation-config__notice">
                Audio storage: {formatBytes(visibleStats.audioStorageBytes)}
              </small>
            </div>
          </div>
        </section>

        <section className="dictation-settings-group" aria-labelledby="dictation-enable-title">
          <h2 id="dictation-enable-title">Local Transcriber</h2>

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <div className="dictation-setting-title-row">
                <h3>Enable voice input</h3>
                <small
                  className={`dictation-config__pill dictation-config__pill--${
                    dictationSnapshot?.backend.status ?? 'checking'
                  }`}
                  role="status"
                >
                  {dictationBackendStatus}
                </small>
              </div>
              <p>Use a shortcut to capture local speech and insert transcripts into Pixel.</p>
              {dictationBackendMessage ? (
                <small className="dictation-config__notice">{dictationBackendMessage}</small>
              ) : null}
            </div>

            <div className="dictation-setting-control">
              <label className="feature-toggle feature-toggle--flat dictation-inline-toggle">
                <input
                  type="checkbox"
                  checked={featureSettings.localTranscriberEnabled}
                  onChange={(event) =>
                    onChangeFeatureSettings({
                      ...featureSettings,
                      localTranscriberEnabled: event.currentTarget.checked
                    })
                  }
                />
                <span>Enable local transcriber</span>
              </label>
            </div>
          </div>

          {isLinuxModelSelectionVisible ? (
            <div className="dictation-setting-row">
              <div className="dictation-setting-copy">
                <h3>Model</h3>
                <p>Choose the local Linux transcription engine for new dictation requests.</p>
              </div>

              <div className="dictation-setting-control">
                <select
                  className="dictation-config__select"
                  aria-label="Dictation model"
                  value={selectedModel}
                  onChange={(event) =>
                    updateTranscriberModel(event.currentTarget.value as DictationModelSelection)
                  }
                >
                  {DICTATION_MODEL_SELECTION_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {isLinuxModelSelectionVisible ? (
            <div className="dictation-setting-row">
              <div className="dictation-setting-copy">
                <h3>Acceleration</h3>
                <p>GPU uses Vulkan for Whisper Medium. Parakeet runs on CPU in Pixel.</p>
                {isParakeetSelected ? (
                  <small className="dictation-config__notice">
                    GPU is available only for Whisper Medium.
                  </small>
                ) : null}
              </div>

              <div className="dictation-setting-control">
                <select
                  className="dictation-config__select"
                  aria-label="Dictation accelerator"
                  value={selectedAccelerator}
                  onChange={(event) =>
                    updateTranscriberAccelerator(
                      event.currentTarget.value as DictationAcceleratorSelection
                    )
                  }
                >
                  {DICTATION_ACCELERATOR_SELECTION_OPTIONS.map((option) => (
                    <option
                      key={option.id}
                      value={option.id}
                      disabled={isParakeetSelected && option.id === 'gpu'}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <h3>Backend</h3>
              <p>Audio is processed locally. Pixel does not send dictation audio to cloud APIs.</p>
            </div>

            <div className="dictation-setting-control">
              <div className="dictation-config__status">
                <span>Runtime</span>
                <strong>{dictationBackendLabel}</strong>
              </div>
            </div>
          </div>
        </section>

        <section className="dictation-settings-group" aria-labelledby="dictation-bind-title">
          <h2 id="dictation-bind-title">Shortcut</h2>

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <h3>{isToggleRecordingMode ? 'Toggle shortcut' : 'Hold shortcut'}</h3>
              <p>
                {isToggleRecordingMode
                  ? 'Press the selected bind once to start recording, then press it again to transcribe and insert text.'
                  : 'Hold the selected bind to record. Release it to transcribe and insert text.'}
              </p>
              {linuxShortcutFallbackMessage ? (
                <small className="dictation-config__notice">{linuxShortcutFallbackMessage}</small>
              ) : null}
            </div>

            <div className="dictation-setting-control">
              <label className="feature-toggle feature-toggle--flat dictation-inline-toggle">
                <input
                  type="checkbox"
                  checked={isPushToTalkEnabled}
                  onChange={(event) => updatePushToTalk(event.currentTarget.checked)}
                />
                <span>Push to talk</span>
              </label>
              <label className="dictation-shortcut-recorder">
                <span>Shortcut</span>
                <input
                  aria-label="Dictation shortcut"
                  onBlur={() => setIsRecordingShortcut(false)}
                  onFocus={() => setIsRecordingShortcut(true)}
                  onKeyDown={captureCustomShortcut}
                  readOnly
                  value={shortcutInputValue}
                />
              </label>
            </div>
          </div>
        </section>

        <section className="dictation-settings-group" aria-labelledby="dictation-microphone-title">
          <h2 id="dictation-microphone-title">Microphone</h2>

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <div className="dictation-setting-title-row">
                <h3>Input device</h3>
                <small
                  className={`dictation-config__pill dictation-config__pill--${
                    microphonePermission?.status ?? 'checking'
                  }`}
                >
                  {microphonePermissionLabel}
                </small>
              </div>
              <p>Choose the microphone Pixel should use for local dictation capture.</p>
              {microphonePermission?.message ? (
                <small className="dictation-config__notice">{microphonePermission.message}</small>
              ) : null}
            </div>

            <div className="dictation-setting-control">
              <select
                className="dictation-config__select"
                aria-label="Dictation microphone"
                value={featureSettings.localTranscriberAudioInputDeviceId ?? ''}
                onChange={(event) => updateAudioInput(event.currentTarget.value)}
              >
                <option value="">{defaultAudioInputLabel}</option>
                {selectedAudioInputIsMissing ? (
                  <option value={featureSettings.localTranscriberAudioInputDeviceId ?? ''}>
                    Selected microphone
                  </option>
                ) : null}
                {audioInputDevices
                  .filter((device) => !device.isDefault && device.deviceId)
                  .map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label}
                    </option>
                  ))}
              </select>

              <div className="dictation-config__actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => void onRequestMicrophonePermission()}
                >
                  Allow microphone
                </button>
                <button className="secondary-button" type="button" onClick={onRefreshAudioInputs}>
                  Refresh inputs
                </button>
                {shouldShowMacMicrophoneSettings(dictationSnapshot) &&
                (microphonePermission?.status === 'denied' ||
                  microphonePermission?.status === 'restricted') ? (
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={onOpenMicrophoneSettings}
                  >
                    Open macOS settings
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <section className="dictation-settings-group" aria-labelledby="dictation-model-title">
          <h2 id="dictation-model-title">{modelTitle}</h2>

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <div className="dictation-setting-title-row">
                <h3>Model assets</h3>
                <small className={`dictation-config__pill dictation-config__pill--${model.status}`}>
                  {model.status.replace('_', ' ')}
                </small>
              </div>
              <p>
                Pixel downloads the required {modelAssetLabel} directly into app data. Required
                package: {model.requiredBytesLabel}.
              </p>
              {model.message ? (
                <small className="dictation-config__notice" role="status">
                  {model.message}
                </small>
              ) : null}
            </div>

            <div className="dictation-setting-control">
              {isModelInstalling || isModelInstalled ? (
                <div className="dictation-download-progress">
                  <div
                    className="dictation-download-progress__bar"
                    role="progressbar"
                    aria-label={`${modelInstallLabel} download progress`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={model.percent}
                  >
                    <span style={{ width: `${model.percent}%` }} />
                  </div>
                  <div className="dictation-download-progress__meta">
                    <strong>{model.percent.toFixed(model.percent % 1 === 0 ? 0 : 1)}%</strong>
                    <span>{modelProgressLabel}</span>
                  </div>
                  {model.currentFile ? <small>{model.currentFile}</small> : null}
                </div>
              ) : null}

              <div className="dictation-config__actions">
                <button
                  className="primary-button"
                  type="button"
                  disabled={isModelInstalling || isModelInstalled}
                  onClick={onInstallModel}
                >
                  {isModelInstalling
                    ? `Downloading ${model.percent.toFixed(0)}%`
                    : isModelInstalled
                      ? `${modelInstallLabel} installed`
                      : `Download ${modelInstallLabel} (${model.requiredBytesLabel})`}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={!canRunDictationTest}
                  onClick={onTestDictation}
                >
                  Test transcription
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="dictation-settings-group" aria-labelledby="dictation-debug-title">
          <h2 id="dictation-debug-title">Debug</h2>

          <div className="dictation-setting-row">
            <div className="dictation-setting-copy">
              <h3>Audio sample</h3>
              <p>Keep the last local recording only while diagnosing microphone issues.</p>
              {dictationSnapshot?.error ? (
                <small className="dictation-config__error" role="alert">
                  {dictationSnapshot.error}
                </small>
              ) : null}
            </div>

            <div className="dictation-setting-control">
              <label className="feature-toggle feature-toggle--flat dictation-inline-toggle">
                <input
                  type="checkbox"
                  checked={featureSettings.keepLastDictationAudioSample}
                  onChange={(event) =>
                    onChangeFeatureSettings({
                      ...featureSettings,
                      keepLastDictationAudioSample: event.currentTarget.checked
                    })
                  }
                />
                <span>Keep last audio sample for debugging</span>
              </label>
            </div>
          </div>
        </section>
      </div>
    </>
  )

  if (embedded) {
    return (
      <div className="dictation-panel dictation-panel--embedded" aria-label={title}>
        {content}
      </div>
    )
  }

  return (
    <section className="dictation-panel" aria-label={title}>
      {content}
    </section>
  )
}
