import type {
  DictationAcceleratorSelection,
  DictationBackendId,
  DictationBackendStatus,
  DictationSettings,
  DictationModelInstallSnapshot,
  DictationModelSelection,
  DictationTranscript
} from '../../shared/dictation'
import {
  LINUX_WHISPER_VULKAN_BACKEND_ID,
  normalizeDictationAcceleratorSelection,
  normalizeDictationModelSelection
} from '../../shared/dictation'
import type { NativeDictationRuntime } from './nativeDictationRuntime'
import type { SherpaOnnxRuntime } from './sherpaOnnxRuntime'
import type { WhisperRuntimeProcess } from './whisperRuntimeProcess'

export type DictationBackend = {
  readonly id: DictationBackendId
  getStatus: () => DictationBackendStatus
  updateSettings?: (settings: DictationSettings) => void
  transcribe: (input: {
    audioFilePath?: string
    startedAt: number
    stoppedAt: number
  }) => Promise<DictationTranscript>
}

type ParakeetCoreMlBackendOptions = {
  getModelSnapshot: () => DictationModelInstallSnapshot
  hasRuntime?: () => boolean
  platform?: NodeJS.Platform
  runtime?: NativeDictationRuntime
}

type SherpaOnnxBackendOptions = {
  getModelSnapshot: () => DictationModelInstallSnapshot
  hasRuntime?: () => boolean
  platform?: NodeJS.Platform
  runtime?: SherpaOnnxRuntime
}

type WhisperVulkanBackendOptions = {
  getModelSnapshot: () => DictationModelInstallSnapshot
  hasRuntime?: () => boolean
  platform?: NodeJS.Platform
  runtime?: WhisperRuntimeProcess
}

type LinuxDictationBackendRouterOptions = {
  parakeetBackend: DictationBackend
  platform?: NodeJS.Platform
  whisperBackend: DictationBackend
}

export function getBackendStatus(
  backendId: DictationBackendId,
  platform: NodeJS.Platform
): DictationBackendStatus {
  if (backendId === 'mock') {
    return {
      available: true,
      id: 'mock',
      label: 'Mock local backend',
      ready: true,
      status: 'ready'
    }
  }

  if (backendId === 'macos-parakeet-coreml') {
    if (platform !== 'darwin') {
      return {
        available: false,
        id: backendId,
        label: 'Parakeet CoreML',
        message: 'Parakeet CoreML is available only on macOS Apple Silicon.',
        ready: false,
        status: 'unsupported'
      }
    }

    return {
      available: true,
      id: backendId,
      label: 'Parakeet CoreML',
      message: 'Download the Parakeet Core ML model from the Dictation tab.',
      ready: false,
      status: 'not_installed'
    }
  }

  if (backendId === 'onnx-sherpa') {
    if (platform !== 'linux') {
      return {
        available: false,
        id: backendId,
        label: 'Parakeet ONNX',
        message: 'Parakeet ONNX dictation is available only on Linux.',
        ready: false,
        status: 'unsupported'
      }
    }

    return {
      available: true,
      id: backendId,
      label: 'Parakeet ONNX',
      message: 'Download the Parakeet ONNX model from the Dictation tab.',
      ready: false,
      status: 'not_installed'
    }
  }

  if (backendId === LINUX_WHISPER_VULKAN_BACKEND_ID) {
    if (platform !== 'linux') {
      return {
        available: false,
        id: backendId,
        label: 'Whisper Medium Vulkan',
        message: 'Whisper Medium Vulkan dictation is available only on Linux.',
        ready: false,
        status: 'unsupported'
      }
    }

    return {
      available: true,
      id: backendId,
      label: 'Whisper Medium Vulkan',
      message: 'Download the Whisper Medium model from the Dictation tab.',
      ready: false,
      status: 'not_installed'
    }
  }

  return {
    available: false,
    id: backendId,
    label: 'Local dictation backend',
    message: 'This dictation backend is reserved for future platform support.',
    ready: false,
    status: 'unsupported'
  }
}

export function selectPreferredDictationBackend(platform: NodeJS.Platform): DictationBackendId {
  if (platform === 'darwin') return 'macos-parakeet-coreml'
  if (platform === 'linux') return LINUX_WHISPER_VULKAN_BACKEND_ID
  return 'mock'
}

export class MockDictationBackend implements DictationBackend {
  readonly id = 'mock' as const

  getStatus(): DictationBackendStatus {
    return getBackendStatus('mock', process.platform)
  }

  async transcribe({
    startedAt,
    stoppedAt
  }: {
    startedAt: number
    stoppedAt: number
  }): Promise<DictationTranscript> {
    const durationMs = Math.max(0, stoppedAt - startedAt)

    return {
      backend: this.id,
      durationMs,
      language: 'en',
      text: 'Local dictation test from Pixel.'
    }
  }
}

export class ParakeetCoreMlBackend implements DictationBackend {
  readonly id = 'macos-parakeet-coreml' as const
  private readonly getModelSnapshot: () => DictationModelInstallSnapshot
  private readonly hasRuntime: () => boolean
  private readonly platform: NodeJS.Platform
  private readonly runtime: NativeDictationRuntime | undefined

  constructor({
    getModelSnapshot,
    hasRuntime,
    platform = process.platform,
    runtime
  }: ParakeetCoreMlBackendOptions) {
    this.getModelSnapshot = getModelSnapshot
    this.hasRuntime = hasRuntime ?? (() => Boolean(runtime?.isAvailable()))
    this.platform = platform
    this.runtime = runtime
  }

  getStatus(): DictationBackendStatus {
    if (this.platform !== 'darwin') {
      return getBackendStatus(this.id, this.platform)
    }

    const model = this.getModelSnapshot()
    if (model.status === 'checking' || model.status === 'downloading') {
      return {
        available: true,
        id: this.id,
        label: 'Parakeet CoreML',
        message: model.message,
        ready: false,
        status: 'installing'
      }
    }

    if (model.status === 'failed') {
      return {
        available: true,
        id: this.id,
        label: 'Parakeet CoreML',
        message: model.message ?? 'Parakeet model installation failed.',
        ready: false,
        status: 'failed'
      }
    }

    if (model.status !== 'installed') {
      return getBackendStatus(this.id, this.platform)
    }

    if (!this.hasRuntime()) {
      return {
        available: true,
        id: this.id,
        label: 'Parakeet CoreML',
        message:
          'Parakeet model is installed. Pixel still needs the native helper binary. Run npm run build:native:dictation.',
        ready: false,
        status: 'runtime_missing'
      }
    }

    return {
      available: true,
      id: this.id,
      label: 'Parakeet CoreML',
      ready: true,
      status: 'ready'
    }
  }

  async transcribe({
    audioFilePath,
    startedAt,
    stoppedAt
  }: {
    audioFilePath?: string
    startedAt: number
    stoppedAt: number
  }): Promise<DictationTranscript> {
    const model = this.getModelSnapshot()
    if (!audioFilePath) throw new Error('Pixel did not receive microphone audio to transcribe.')
    if (!this.runtime) throw new Error('Pixel dictation native runtime is not configured.')
    if (model.status !== 'installed' || !model.installPath) {
      throw new Error('Parakeet model is not installed.')
    }

    const result = await this.runtime.transcribe({
      audioFilePath,
      modelPath: model.installPath
    })

    return {
      backend: this.id,
      durationMs: result.durationMs ?? Math.max(0, stoppedAt - startedAt),
      language: result.language,
      text: result.text?.trim() ?? ''
    }
  }
}

export class SherpaOnnxBackend implements DictationBackend {
  readonly id = 'onnx-sherpa' as const
  private readonly getModelSnapshot: () => DictationModelInstallSnapshot
  private readonly hasRuntime: () => boolean
  private readonly platform: NodeJS.Platform
  private readonly runtime: SherpaOnnxRuntime | undefined

  constructor({
    getModelSnapshot,
    hasRuntime,
    platform = process.platform,
    runtime
  }: SherpaOnnxBackendOptions) {
    this.getModelSnapshot = getModelSnapshot
    this.hasRuntime = hasRuntime ?? (() => Boolean(runtime?.isAvailable()))
    this.platform = platform
    this.runtime = runtime
  }

  getStatus(): DictationBackendStatus {
    if (this.platform !== 'linux') {
      return getBackendStatus(this.id, this.platform)
    }

    const model = this.getModelSnapshot()
    if (model.status === 'checking' || model.status === 'downloading') {
      return {
        available: true,
        id: this.id,
        label: 'Parakeet ONNX',
        message: model.message,
        ready: false,
        status: 'installing'
      }
    }

    if (model.status === 'failed') {
      return {
        available: true,
        id: this.id,
        label: 'Parakeet ONNX',
        message: model.message ?? 'Parakeet ONNX model installation failed.',
        ready: false,
        status: 'failed'
      }
    }

    if (model.status !== 'installed') {
      return getBackendStatus(this.id, this.platform)
    }

    if (!this.hasRuntime()) {
      return {
        available: true,
        id: this.id,
        label: 'Parakeet ONNX',
        message: 'Parakeet ONNX model is installed. Pixel still needs the sherpa-onnx runtime.',
        ready: false,
        status: 'runtime_missing'
      }
    }

    return {
      available: true,
      id: this.id,
      label: 'Parakeet ONNX',
      ready: true,
      status: 'ready'
    }
  }

  async transcribe({
    audioFilePath,
    startedAt,
    stoppedAt
  }: {
    audioFilePath?: string
    startedAt: number
    stoppedAt: number
  }): Promise<DictationTranscript> {
    const model = this.getModelSnapshot()
    if (!audioFilePath) throw new Error('Pixel did not receive microphone audio to transcribe.')
    if (!this.runtime) throw new Error('Pixel dictation sherpa-onnx runtime is not configured.')
    if (model.status !== 'installed' || !model.installPath) {
      throw new Error('Parakeet ONNX model is not installed.')
    }

    const result = await this.runtime.transcribe({
      audioFilePath,
      modelPath: model.installPath
    })
    const text = result.text?.trim() ?? ''
    if (!text) throw new Error('Parakeet ONNX returned an empty transcript.')

    return {
      backend: this.id,
      durationMs: result.durationMs ?? Math.max(0, stoppedAt - startedAt),
      language: result.language,
      text
    }
  }
}

export class WhisperVulkanBackend implements DictationBackend {
  readonly id = LINUX_WHISPER_VULKAN_BACKEND_ID
  private acceleratorSelection: DictationAcceleratorSelection = 'gpu'
  private readonly getModelSnapshot: () => DictationModelInstallSnapshot
  private readonly hasRuntime: () => boolean
  private readonly platform: NodeJS.Platform
  private readonly runtime: WhisperRuntimeProcess | undefined

  constructor({
    getModelSnapshot,
    hasRuntime,
    platform = process.platform,
    runtime
  }: WhisperVulkanBackendOptions) {
    this.getModelSnapshot = getModelSnapshot
    this.hasRuntime = hasRuntime ?? (() => Boolean(runtime?.isAvailable()))
    this.platform = platform
    this.runtime = runtime
  }

  updateSettings(settings: DictationSettings): void {
    const modelSelection = normalizeDictationModelSelection(settings.modelSelection, this.platform)
    this.acceleratorSelection = normalizeDictationAcceleratorSelection(
      settings.acceleratorSelection,
      modelSelection,
      this.platform
    )
  }

  getStatus(): DictationBackendStatus {
    if (this.platform !== 'linux') {
      return getBackendStatus(this.id, this.platform)
    }

    const model = this.getModelSnapshot()
    if (model.status === 'checking' || model.status === 'downloading') {
      return {
        available: true,
        id: this.id,
        label: 'Whisper Medium Vulkan',
        message: model.message,
        ready: false,
        status: 'installing'
      }
    }

    if (model.status === 'failed') {
      return {
        available: true,
        id: this.id,
        label: this.getLabel(),
        message: model.message ?? 'Whisper Medium model installation failed.',
        ready: false,
        status: 'failed'
      }
    }

    if (model.status !== 'installed') {
      return {
        ...getBackendStatus(this.id, this.platform),
        label: this.getLabel()
      }
    }

    if (!this.hasRuntime()) {
      return {
        available: true,
        id: this.id,
        label: this.getLabel(),
        message:
          this.runtime?.getUnavailableReason() ??
          'Whisper Medium model is installed. Pixel still needs the Whisper runtime process.',
        ready: false,
        status: 'runtime_missing'
      }
    }

    return {
      available: true,
      id: this.id,
      label: this.getLabel(),
      ready: true,
      status: 'ready'
    }
  }

  async transcribe({
    audioFilePath,
    startedAt,
    stoppedAt
  }: {
    audioFilePath?: string
    startedAt: number
    stoppedAt: number
  }): Promise<DictationTranscript> {
    const model = this.getModelSnapshot()
    if (!audioFilePath) throw new Error('Pixel did not receive microphone audio to transcribe.')
    if (!this.runtime) throw new Error('Pixel dictation Whisper runtime is not configured.')
    if (model.status !== 'installed' || !model.installPath) {
      throw new Error('Whisper Medium model is not installed.')
    }

    await this.runtime.configure({
      accelerator: this.acceleratorSelection,
      gpuDevice: -1
    })
    await this.runtime.load({
      modelPath: model.installPath
    })
    const result = await this.runtime.transcribe({
      audioFilePath,
      language: 'auto',
      translate: false
    })
    const text = result.text.trim()
    if (!text) throw new Error('Whisper Medium returned an empty transcript.')

    return {
      backend: this.id,
      durationMs: result.durationMs || Math.max(0, stoppedAt - startedAt),
      language: result.language,
      text
    }
  }

  private getLabel(): string {
    return this.acceleratorSelection === 'cpu' ? 'Whisper Medium CPU' : 'Whisper Medium Vulkan'
  }
}

export class LinuxDictationBackendRouter implements DictationBackend {
  private readonly parakeetBackend: DictationBackend
  private readonly platform: NodeJS.Platform
  private readonly whisperBackend: DictationBackend
  private modelSelection: DictationModelSelection

  constructor({
    parakeetBackend,
    platform = process.platform,
    whisperBackend
  }: LinuxDictationBackendRouterOptions) {
    this.parakeetBackend = parakeetBackend
    this.platform = platform
    this.whisperBackend = whisperBackend
    this.modelSelection = normalizeDictationModelSelection(undefined, platform)
  }

  get id(): DictationBackendId {
    return this.getActiveBackend().id
  }

  updateSettings(settings: DictationSettings): void {
    this.modelSelection = normalizeDictationModelSelection(settings.modelSelection, this.platform)
    const normalizedSettings = {
      ...settings,
      acceleratorSelection: normalizeDictationAcceleratorSelection(
        settings.acceleratorSelection,
        this.modelSelection,
        this.platform
      ),
      modelSelection: this.modelSelection
    }

    this.whisperBackend.updateSettings?.(normalizedSettings)
    this.parakeetBackend.updateSettings?.(normalizedSettings)
  }

  getStatus(): DictationBackendStatus {
    return this.getActiveBackend().getStatus()
  }

  transcribe(input: {
    audioFilePath?: string
    startedAt: number
    stoppedAt: number
  }): Promise<DictationTranscript> {
    return this.getActiveBackend().transcribe(input)
  }

  private getActiveBackend(): DictationBackend {
    return this.modelSelection === 'parakeet' ? this.parakeetBackend : this.whisperBackend
  }
}
