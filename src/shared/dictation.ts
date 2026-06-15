export const DICTATION_CHANNELS = {
  clearHistory: 'dictation:clear-history',
  captureCommand: 'dictation:capture-command',
  completeCapture: 'dictation:complete-capture',
  completeInsertion: 'dictation:complete-insertion',
  deleteHistoryEntry: 'dictation:delete-history-entry',
  getMicrophonePermission: 'dictation:get-microphone-permission',
  installModel: 'dictation:install-model',
  insertExternalText: 'dictation:insert-external-text',
  pickTranscriptionAudioFile: 'dictation:pick-transcription-audio-file',
  listHistory: 'dictation:list-history',
  loadStats: 'dictation:load-stats',
  insertTranscript: 'dictation:insert-transcript',
  loadSnapshot: 'dictation:load-snapshot',
  finishOverlayDrag: 'dictation:finish-overlay-drag',
  moveOverlay: 'dictation:move-overlay',
  openAudioSettings: 'dictation:open-audio-settings',
  openMainWindow: 'dictation:open-main-window',
  openMicrophoneSettings: 'dictation:open-microphone-settings',
  requestMicrophonePermission: 'dictation:request-microphone-permission',
  setOverlayExpanded: 'dictation:set-overlay-expanded',
  state: 'dictation:state',
  testTranscription: 'dictation:test-transcription',
  transcribeAudioFile: 'dictation:transcribe-audio-file',
  toggleRecording: 'dictation:toggle-recording',
  updateSettings: 'dictation:update-settings'
} as const

export const PARAKEET_COREML_MODEL_URL =
  'https://huggingface.co/FluidInference/parakeet-tdt-0.6b-v3-coreml'

export const PARAKEET_COREML_MODEL_DOWNLOAD_SIZE_LABEL = '~461 MB'

export const SHERPA_ONNX_PARAKEET_MODEL_ID = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8'

export const SHERPA_ONNX_PARAKEET_MODEL_URL =
  'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2'

export const SHERPA_ONNX_PARAKEET_MODEL_DOWNLOAD_SIZE_LABEL = '~350 MB'

export const LINUX_WHISPER_VULKAN_BACKEND_ID = 'linux-whisper-vulkan'

export const WHISPER_MEDIUM_MODEL_ID = 'medium'

export const WHISPER_MEDIUM_MODEL_NAME = 'Whisper Medium'

export const WHISPER_MEDIUM_MODEL_FILENAME = 'whisper-medium-q4_1.bin'

export const WHISPER_MEDIUM_MODEL_URL = 'https://blob.handy.computer/whisper-medium-q4_1.bin'

export const WHISPER_MEDIUM_MODEL_SHA256 =
  '79283fc1f9fe12ca3248543fbd54b73292164d8df5a16e095e2bceeaaabddf57'

export const WHISPER_MEDIUM_MODEL_DOWNLOAD_SIZE_LABEL = '~469 MB'

export type DictationBackendId =
  | 'macos-parakeet-coreml'
  | 'onnx-sherpa'
  | typeof LINUX_WHISPER_VULKAN_BACKEND_ID
  | 'mock'

export type DictationModelSelection = 'whisper-medium' | 'parakeet'

export type DictationAcceleratorSelection = 'gpu' | 'cpu'

export const DICTATION_MODEL_SELECTION_OPTIONS: Array<{
  id: DictationModelSelection
  label: string
}> = [
  { id: 'whisper-medium', label: WHISPER_MEDIUM_MODEL_NAME },
  { id: 'parakeet', label: 'Parakeet' }
]

export const DICTATION_ACCELERATOR_SELECTION_OPTIONS: Array<{
  id: DictationAcceleratorSelection
  label: string
}> = [
  { id: 'gpu', label: 'GPU' },
  { id: 'cpu', label: 'CPU' }
]

export type DictationState = 'idle' | 'recording' | 'transcribing' | 'inserting' | 'error'

export type DictationModifier = 'alt' | 'control' | 'meta' | 'shift'

export type DictationRecordingMode = 'hold' | 'toggle'

export type DictationShortcutId =
  | 'control-option-hold'
  | 'control-shift-hold'
  | 'option-shift-hold'
  | 'custom'

export type DictationPresetShortcutId = Exclude<DictationShortcutId, 'custom'>

export type DictationShortcutOption = {
  id: DictationPresetShortcutId
  label: string
  linuxAccelerator: string
  linuxLabel: string
  modifiers: DictationModifier[]
  nativeMode: number
}

export const DICTATION_SHORTCUT_OPTIONS: DictationShortcutOption[] = [
  {
    id: 'control-option-hold',
    label: 'Control+Option',
    linuxAccelerator: 'CommandOrControl+Alt+Space',
    linuxLabel: 'Ctrl+Alt+Space',
    modifiers: ['control', 'alt'],
    nativeMode: 0
  },
  {
    id: 'control-shift-hold',
    label: 'Control+Shift',
    linuxAccelerator: 'CommandOrControl+Shift+Space',
    linuxLabel: 'Ctrl+Shift+Space',
    modifiers: ['control', 'shift'],
    nativeMode: 1
  },
  {
    id: 'option-shift-hold',
    label: 'Option+Shift',
    linuxAccelerator: 'Alt+Shift+Space',
    linuxLabel: 'Alt+Shift+Space',
    modifiers: ['alt', 'shift'],
    nativeMode: 2
  }
]

export const DICTATION_PRESET_NATIVE_MODES = Object.fromEntries(
  DICTATION_SHORTCUT_OPTIONS.map((option) => [option.id, option.nativeMode])
) as Record<DictationPresetShortcutId, number>

export type DictationBackendStatus =
  | {
      available: true
      id: DictationBackendId
      label: string
      message?: string
      ready: true
      status: 'ready'
    }
  | {
      available: true
      id: DictationBackendId
      label: string
      ready: false
      status: 'not_installed' | 'installing' | 'failed' | 'runtime_missing'
      message?: string
    }
  | {
      available: false
      id: DictationBackendId
      label: string
      ready: false
      status: 'unsupported'
      message: string
    }

export type DictationSettings = {
  acceleratorSelection?: DictationAcceleratorSelection
  customShortcutAccelerator?: string
  enabled: boolean
  keepAudioHistory: boolean
  keepLastAudioSample: boolean
  keepTranscriptHistory: boolean
  modelSelection?: DictationModelSelection
  overlayEnabled: boolean
  recordingMode: DictationRecordingMode
  shortcutId: DictationShortcutId
}

export type DictationMicrophonePermissionStatus =
  | 'denied'
  | 'granted'
  | 'not-determined'
  | 'restricted'
  | 'unknown'
  | 'unsupported'

export type DictationMicrophonePermissionSnapshot = {
  canPrompt: boolean
  message?: string
  status: DictationMicrophonePermissionStatus
}

export type DictationTranscript = {
  backend: DictationBackendId
  durationMs: number
  language?: string
  text: string
}

export type DictationHistoryEntry = {
  audioFilePath?: string
  backend: DictationBackendId
  characterCount: number
  createdAt: string
  durationMs: number
  estimatedKeystrokesAvoided: number
  id: string
  insertionTarget?: DictationInsertTarget
  language?: string
  text: string
  wordCount: number
}

export type DictationHistoryListRequest = {
  limit?: number
  query?: string
}

export type DictationHistoryListResult = {
  entries: DictationHistoryEntry[]
}

export type DictationHistoryDeleteRequest = {
  id: string
}

export type DictationStatsSnapshot = {
  audioStorageBytes: number
  averageWordsPerTranscript: number
  estimatedKeystrokesAvoided: number
  totalDurationMs: number
  totalTranscripts: number
  totalWordsDictated: number
  updatedAt: string
  wordsDictatedToday: number
}

export type DictationCaptureCommand = {
  type: 'start' | 'stop'
}

export type DictationShortcutAvailability =
  | {
      mode: 'hold'
      scope: 'focused'
    }
  | {
      message?: string
      mode: 'toggle'
      scope: 'focused' | 'global'
    }

export type DictationCaptureResult =
  | {
      audioBase64: string
      audioData?: ArrayBuffer
      mimeType: 'audio/wav'
      ok: true
      sampleRate: number
    }
  | {
      ok: false
      reason: string
    }

export type DictationModelInstallStatus =
  | 'checking'
  | 'downloading'
  | 'failed'
  | 'installed'
  | 'not_installed'

export type DictationModelInstallSnapshot = {
  currentFile?: string
  downloadedBytes: number
  installPath?: string
  message?: string
  percent: number
  requiredBytesLabel: string
  sourceUrl: string
  status: DictationModelInstallStatus
  totalBytes: number
}

export type DictationInsertTarget = 'clipboard' | 'pixel_text' | 'system_text' | 'terminal'

export type DictationInsertRequest = {
  transcript: DictationTranscript
  transcriptId: string
}

export type DictationExternalInsertRequest = {
  text: string
}

export type DictationExternalInsertResult = {
  ok: boolean
  reason?: string
  target: Extract<DictationInsertTarget, 'clipboard' | 'system_text'>
}

export type DictationFilePickResult =
  | {
      canceled: true
    }
  | {
      canceled: false
      fileName: string
      filePath: string
    }

export type DictationFileTranscriptionRequest = {
  filePath: string
}

export type DictationFileTranscriptionResult =
  | {
      fileName: string
      filePath: string
      ok: true
      transcript: DictationTranscript
    }
  | {
      fileName?: string
      filePath?: string
      ok: false
      reason: string
    }

export type DictationOverlayMoveRequest = {
  deltaX: number
  deltaY: number
}

export type DictationInsertionResult = {
  ok: boolean
  reason?: string
  target: DictationInsertTarget
  transcriptId: string
}

export type DictationSnapshot = {
  backend: DictationBackendStatus
  error?: string
  lastInsertionTarget?: DictationInsertTarget
  lastTranscript?: DictationTranscript
  lastTranscriptId?: string
  model: DictationModelInstallSnapshot
  settings: DictationSettings
  shortcut: string
  shortcutAvailability: DictationShortcutAvailability
  state: DictationState
}

export type DictationApi = {
  clearHistory: () => Promise<DictationHistoryListResult>
  completeCapture: (result: DictationCaptureResult | string) => Promise<DictationSnapshot>
  completeInsertion: (result: DictationInsertionResult) => void
  deleteHistoryEntry: (
    request: DictationHistoryDeleteRequest
  ) => Promise<DictationHistoryListResult>
  getMicrophonePermission: () => Promise<DictationMicrophonePermissionSnapshot>
  installModel: () => Promise<DictationSnapshot>
  insertExternalText: (
    request: DictationExternalInsertRequest
  ) => Promise<DictationExternalInsertResult>
  pickTranscriptionAudioFile: () => Promise<DictationFilePickResult>
  listHistory: (request?: DictationHistoryListRequest) => Promise<DictationHistoryListResult>
  loadStats: () => Promise<DictationStatsSnapshot>
  loadSnapshot: () => Promise<DictationSnapshot>
  finishOverlayDrag: () => void
  moveOverlay: (request: DictationOverlayMoveRequest) => void
  onCaptureCommand: (callback: (command: DictationCaptureCommand) => void) => () => void
  onInsertTranscript: (callback: (request: DictationInsertRequest) => void) => () => void
  onOpenAudioSettings: (callback: () => void) => () => void
  onState: (callback: (snapshot: DictationSnapshot) => void) => () => void
  openAudioSettings: () => void
  openMainWindow: () => void
  openMicrophoneSettings: () => void
  requestMicrophonePermission: () => Promise<DictationMicrophonePermissionSnapshot>
  setOverlayExpanded: (expanded: boolean) => void
  testTranscription: () => Promise<DictationSnapshot>
  transcribeAudioFile: (
    request: DictationFileTranscriptionRequest
  ) => Promise<DictationFileTranscriptionResult>
  toggleRecording: () => Promise<DictationSnapshot>
  updateSettings: (settings: DictationSettings) => Promise<DictationSnapshot>
}

export function isDictationShortcutId(value: unknown): value is DictationShortcutId {
  return value === 'custom' || DICTATION_SHORTCUT_OPTIONS.some((option) => option.id === value)
}

export function isDictationRecordingMode(value: unknown): value is DictationRecordingMode {
  return value === 'hold' || value === 'toggle'
}

export function isDictationModelSelection(value: unknown): value is DictationModelSelection {
  return value === 'whisper-medium' || value === 'parakeet'
}

export function isDictationAcceleratorSelection(
  value: unknown
): value is DictationAcceleratorSelection {
  return value === 'gpu' || value === 'cpu'
}

function getCurrentDictationPlatform(): NodeJS.Platform {
  const platform = (globalThis as { process?: { platform?: unknown } }).process?.platform

  if (
    platform === 'aix' ||
    platform === 'android' ||
    platform === 'darwin' ||
    platform === 'freebsd' ||
    platform === 'haiku' ||
    platform === 'linux' ||
    platform === 'openbsd' ||
    platform === 'sunos' ||
    platform === 'win32' ||
    platform === 'cygwin' ||
    platform === 'netbsd'
  ) {
    return platform
  }

  return 'linux'
}

export function getDefaultDictationModelSelection(
  platform: NodeJS.Platform = getCurrentDictationPlatform()
): DictationModelSelection {
  return platform === 'linux' ? 'whisper-medium' : 'parakeet'
}

export function getDefaultDictationAcceleratorSelection(
  modelSelection: DictationModelSelection = getDefaultDictationModelSelection(),
  platform: NodeJS.Platform = getCurrentDictationPlatform()
): DictationAcceleratorSelection {
  if (modelSelection === 'parakeet') return 'cpu'

  return platform === 'linux' ? 'gpu' : 'cpu'
}

export function normalizeDictationModelSelection(
  value: unknown,
  platform: NodeJS.Platform = getCurrentDictationPlatform()
): DictationModelSelection {
  return isDictationModelSelection(value) ? value : getDefaultDictationModelSelection(platform)
}

export function normalizeDictationAcceleratorSelection(
  value: unknown,
  modelSelection: DictationModelSelection,
  platform: NodeJS.Platform = getCurrentDictationPlatform()
): DictationAcceleratorSelection {
  if (modelSelection === 'parakeet') return 'cpu'

  return isDictationAcceleratorSelection(value)
    ? value
    : getDefaultDictationAcceleratorSelection(modelSelection, platform)
}

export function getDictationShortcutOption(id: DictationShortcutId): DictationShortcutOption {
  if (id === 'custom') return DICTATION_SHORTCUT_OPTIONS[0]

  return (
    DICTATION_SHORTCUT_OPTIONS.find((option) => option.id === id) ?? DICTATION_SHORTCUT_OPTIONS[0]
  )
}

export type DictationShortcutSettings = Pick<
  DictationSettings,
  'customShortcutAccelerator' | 'shortcutId'
>

export type ResolvedDictationShortcut = {
  accelerator: string
  label: string
  shortcutId: DictationShortcutId
}

export type DictationShortcutInput = {
  alt: boolean
  control: boolean
  isAutoRepeat?: boolean
  key: string
  meta: boolean
  shift: boolean
  type: string
}

const DEFAULT_LINUX_CUSTOM_ACCELERATOR = 'CommandOrControl+Alt+Space'
const DEFAULT_LINUX_CUSTOM_LABEL = 'Ctrl+Alt+Space'

export function resolveDictationShortcut(
  settings: DictationShortcutSettings,
  platform: NodeJS.Platform = getCurrentDictationPlatform()
): ResolvedDictationShortcut {
  if (settings.shortcutId === 'custom') {
    const normalizedCustom = normalizeDictationShortcutAccelerator(
      settings.customShortcutAccelerator ?? ''
    )
    const formattedLabel = formatDictationShortcutAccelerator(normalizedCustom)

    return {
      accelerator: normalizedCustom || DEFAULT_LINUX_CUSTOM_ACCELERATOR,
      label:
        formattedLabel ||
        (platform === 'linux'
          ? DEFAULT_LINUX_CUSTOM_LABEL
          : getDictationShortcutOption('control-option-hold').label),
      shortcutId: 'custom'
    }
  }

  const preset = getDictationShortcutOption(settings.shortcutId)

  return {
    accelerator: preset.linuxAccelerator,
    label: platform === 'linux' ? preset.linuxLabel : preset.label,
    shortcutId: settings.shortcutId
  }
}

export function getDictationShortcutAccelerator(
  settings: DictationShortcutSettings,
  platform: NodeJS.Platform = getCurrentDictationPlatform()
): string {
  return resolveDictationShortcut(settings, platform).accelerator
}

export function getDictationShortcutLabel(
  id: DictationShortcutId,
  platform: NodeJS.Platform = getCurrentDictationPlatform(),
  customShortcutAccelerator = ''
): string {
  return resolveDictationShortcut({ customShortcutAccelerator, shortcutId: id }, platform).label
}

export function matchesDictationShortcutInput(
  settings: DictationShortcutSettings,
  input: DictationShortcutInput
): boolean {
  if (input.type !== 'keyDown' || input.isAutoRepeat) return false

  if (settings.shortcutId === 'custom') {
    return matchesDictationShortcutAccelerator(settings.customShortcutAccelerator ?? '', input)
  }

  const isSpace = input.key === ' ' || input.key.toLowerCase() === 'space'
  if (!isSpace || input.meta) return false

  if (settings.shortcutId === 'control-shift-hold') {
    return input.control && input.shift && !input.alt
  }

  if (settings.shortcutId === 'option-shift-hold') {
    return input.alt && input.shift && !input.control
  }

  return input.control && input.alt && !input.shift
}

function matchesDictationShortcutAccelerator(
  accelerator: string,
  input: DictationShortcutInput
): boolean {
  const normalized = normalizeDictationShortcutAccelerator(accelerator)
  if (!normalized) return false

  const parts = normalized.split('+')
  const key = parts[parts.length - 1]
  const modifiers = new Set(parts.slice(0, -1))

  return (
    input.control === modifiers.has('CommandOrControl') &&
    input.alt === modifiers.has('Alt') &&
    input.shift === modifiers.has('Shift') &&
    input.meta === modifiers.has('Super') &&
    normalizeDictationShortcutInputKey(input.key) === key
  )
}

export function getDictationShortcutTriggerKey(
  settings: DictationShortcutSettings,
  platform: NodeJS.Platform = getCurrentDictationPlatform()
): string {
  const parts = getDictationShortcutAccelerator(settings, platform).split('+')
  return parts[parts.length - 1] ?? ''
}

export function normalizeDictationShortcutInputKey(key: string): string {
  if (key === ' ' || key.toLowerCase() === 'space') return 'Space'

  const punctuationKey = canonicalPunctuationKey(key)
  if (punctuationKey) return punctuationKey

  if (key.length === 1) return key.toUpperCase()
  if (/^F(?:[1-9]|1[0-9]|2[0-4])$/i.test(key)) return key.toUpperCase()

  return key
}

export type DictationShortcutCaptureInput = {
  altKey: boolean
  code?: string
  ctrlKey: boolean
  key: string
  metaKey: boolean
  shiftKey: boolean
}

const MODIFIER_KEYS = new Set([
  'Alt',
  'AltGraph',
  'Control',
  'Meta',
  'Shift',
  'OS',
  'Super',
  'Hyper'
])

/**
 * Canonical key identities for punctuation triggers.
 *
 * Punctuation keys must be modeled as a stable key identity (like VS Code's
 * `KeyCode.Semicolon`) rather than as a typed character, because `event.key`
 * changes with Shift and keyboard layout (`;` becomes `:` while Shift is held).
 * Each definition lists the canonical accelerator token, its display label,
 * the matching `KeyboardEvent.code`, and any typed-character aliases.
 */
type PunctuationKeyDefinition = {
  aliases: string[]
  canonical: string
  code: string
  label: string
}

const PUNCTUATION_KEYS: PunctuationKeyDefinition[] = [
  { aliases: [';', ':'], canonical: 'Semicolon', code: 'Semicolon', label: ';' }
]

const PUNCTUATION_KEY_BY_ALIAS = new Map<string, string>()
const PUNCTUATION_LABEL_BY_CANONICAL = new Map<string, string>()

for (const definition of PUNCTUATION_KEYS) {
  PUNCTUATION_KEY_BY_ALIAS.set(definition.canonical.toLowerCase(), definition.canonical)
  PUNCTUATION_KEY_BY_ALIAS.set(definition.code.toLowerCase(), definition.canonical)
  for (const alias of definition.aliases) {
    PUNCTUATION_KEY_BY_ALIAS.set(alias, definition.canonical)
  }
  PUNCTUATION_LABEL_BY_CANONICAL.set(definition.canonical, definition.label)
}

function canonicalPunctuationKey(value: string): string | null {
  return (
    PUNCTUATION_KEY_BY_ALIAS.get(value) ?? PUNCTUATION_KEY_BY_ALIAS.get(value.toLowerCase()) ?? null
  )
}

const NAMED_ACCELERATOR_KEYS: Record<string, string> = {
  ' ': 'Space',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  Backspace: 'Backspace',
  Delete: 'Delete',
  End: 'End',
  Enter: 'Enter',
  Escape: 'Escape',
  Home: 'Home',
  Insert: 'Insert',
  PageDown: 'PageDown',
  PageUp: 'PageUp',
  Space: 'Space',
  Spacebar: 'Space',
  Tab: 'Tab'
}

export function createDictationShortcutAccelerator(input: DictationShortcutCaptureInput): string {
  if (MODIFIER_KEYS.has(input.key)) return ''

  // Prefer `KeyboardEvent.code` for punctuation so a shifted `:` still records
  // the canonical `Semicolon`; fall back to the typed key for everything else.
  const codeKey = input.code ? canonicalPunctuationKey(input.code) : null
  const key = codeKey ?? normalizeDictationShortcutKey(input.key)
  if (!key) return ''

  const modifiers = [
    input.ctrlKey ? 'CommandOrControl' : '',
    input.altKey ? 'Alt' : '',
    input.shiftKey ? 'Shift' : '',
    input.metaKey ? 'Super' : ''
  ].filter(Boolean)

  if (modifiers.length === 0 && !/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key)) return ''

  return [...modifiers, key].join('+')
}

export function isValidDictationShortcutAccelerator(value: unknown): value is string {
  return typeof value === 'string' && normalizeDictationShortcutAccelerator(value) !== ''
}

export function normalizeDictationShortcutAccelerator(value: unknown): string {
  if (typeof value !== 'string') return ''

  const parts = value
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0) return ''

  const modifiers = new Set<string>()
  let key = ''

  for (const part of parts) {
    const normalizedModifier = normalizeDictationShortcutModifier(part)
    if (normalizedModifier) {
      modifiers.add(normalizedModifier)
      continue
    }

    const normalizedKey = normalizeDictationShortcutKey(part)
    if (!normalizedKey || key) return ''
    key = normalizedKey
  }

  if (!key) return ''
  if (modifiers.size === 0 && !/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key)) return ''

  return [
    ...['CommandOrControl', 'Alt', 'Shift', 'Super'].filter((modifier) => modifiers.has(modifier)),
    key
  ].join('+')
}

export function formatDictationShortcutAccelerator(value: string): string {
  const accelerator = normalizeDictationShortcutAccelerator(value)
  if (!accelerator) return ''

  return accelerator
    .split('+')
    .map((part) => {
      if (part === 'CommandOrControl') return 'Ctrl'
      if (part === 'Super') return 'Meta'
      return PUNCTUATION_LABEL_BY_CANONICAL.get(part) ?? part
    })
    .join('+')
}

function normalizeDictationShortcutModifier(value: string): string {
  const lower = value.toLowerCase()
  if (lower === 'ctrl' || lower === 'control' || lower === 'cmdorctrl') return 'CommandOrControl'
  if (lower === 'commandorcontrol') return 'CommandOrControl'
  if (lower === 'alt' || lower === 'option') return 'Alt'
  if (lower === 'shift') return 'Shift'
  if (lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'super')
    return 'Super'
  return ''
}

function normalizeDictationShortcutKey(value: string): string {
  const namedKey = NAMED_ACCELERATOR_KEYS[value]
  if (namedKey) return namedKey

  const punctuationKey = canonicalPunctuationKey(value)
  if (punctuationKey) return punctuationKey

  const upper = value.length === 1 ? value.toUpperCase() : value
  if (/^[A-Z0-9]$/.test(upper)) return upper
  if (/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(upper)) return upper

  return ''
}
