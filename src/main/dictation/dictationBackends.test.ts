import { describe, expect, it, vi } from 'vitest'
import {
  LINUX_WHISPER_VULKAN_BACKEND_ID,
  type DictationModelInstallSnapshot
} from '../../shared/dictation'
import {
  LinuxDictationBackendRouter,
  ParakeetCoreMlBackend,
  SherpaOnnxBackend,
  WhisperVulkanBackend,
  getBackendStatus,
  selectPreferredDictationBackend
} from './dictationBackends'
import type { SherpaOnnxRuntime } from './sherpaOnnxRuntime'
import type { WhisperRuntimeProcess } from './whisperRuntimeProcess'

describe('dictationBackends', () => {
  it('selects Parakeet CoreML as the preferred macOS backend', () => {
    expect(selectPreferredDictationBackend('darwin')).toBe('macos-parakeet-coreml')
  })

  it('selects Whisper Vulkan for Linux support', () => {
    expect(selectPreferredDictationBackend('linux')).toBe(LINUX_WHISPER_VULKAN_BACKEND_ID)
  })

  it('keeps the mock backend as the preferred fallback on other platforms', () => {
    expect(selectPreferredDictationBackend('win32')).toBe('mock')
  })

  it('exposes unsupported backend status without crashing', () => {
    expect(getBackendStatus('macos-parakeet-coreml', 'linux')).toMatchObject({
      available: false,
      ready: false,
      status: 'unsupported'
    })
  })

  it('keeps the mock backend ready for scaffolded local dictation', () => {
    expect(getBackendStatus('mock', 'darwin')).toMatchObject({
      available: true,
      ready: true,
      status: 'ready'
    })
  })

  it('does not report Parakeet ready when only the model is installed', () => {
    const backend = new ParakeetCoreMlBackend({
      getModelSnapshot: () => ({
        downloadedBytes: 483_103_089,
        installPath: '/tmp/pixel/parakeet',
        percent: 100,
        requiredBytesLabel: '~461 MB',
        sourceUrl: 'https://huggingface.co/FluidInference/parakeet-tdt-0.6b-v3-coreml',
        status: 'installed',
        totalBytes: 483_103_089
      }),
      platform: 'darwin'
    })

    expect(backend.getStatus()).toMatchObject({
      ready: false,
      status: 'runtime_missing'
    })
  })

  it('reports Parakeet ready when the model and native runtime are available', () => {
    const backend = new ParakeetCoreMlBackend({
      getModelSnapshot: () => ({
        downloadedBytes: 483_103_089,
        installPath: '/tmp/pixel/parakeet',
        percent: 100,
        requiredBytesLabel: '~461 MB',
        sourceUrl: 'https://huggingface.co/FluidInference/parakeet-tdt-0.6b-v3-coreml',
        status: 'installed',
        totalBytes: 483_103_089
      }),
      hasRuntime: () => true,
      platform: 'darwin'
    })

    expect(backend.getStatus()).toMatchObject({
      ready: true,
      status: 'ready'
    })
  })

  it('reports Linux Parakeet ONNX as not installed before the model is present', () => {
    const backend = new SherpaOnnxBackend({
      getModelSnapshot: () => createSherpaModelSnapshot({ status: 'not_installed' }),
      platform: 'linux'
    })

    expect(backend.getStatus()).toMatchObject({
      id: 'onnx-sherpa',
      label: 'Parakeet ONNX',
      ready: false,
      status: 'not_installed'
    })
  })

  it('reports Linux Parakeet ONNX as installing while the model downloads', () => {
    const backend = new SherpaOnnxBackend({
      getModelSnapshot: () =>
        createSherpaModelSnapshot({ message: 'Downloading required Parakeet ONNX assets...' }),
      platform: 'linux'
    })

    expect(backend.getStatus()).toMatchObject({
      message: 'Downloading required Parakeet ONNX assets...',
      ready: false,
      status: 'installing'
    })
  })

  it('reports Linux Parakeet ONNX runtime_missing when sherpa is unavailable', () => {
    const backend = new SherpaOnnxBackend({
      getModelSnapshot: () => createSherpaModelSnapshot({ status: 'installed' }),
      hasRuntime: () => false,
      platform: 'linux'
    })

    expect(backend.getStatus()).toMatchObject({
      ready: false,
      status: 'runtime_missing'
    })
  })

  it('reports Linux Parakeet ONNX ready when model and runtime are available', () => {
    const backend = new SherpaOnnxBackend({
      getModelSnapshot: () => createSherpaModelSnapshot({ status: 'installed' }),
      hasRuntime: () => true,
      platform: 'linux'
    })

    expect(backend.getStatus()).toMatchObject({
      ready: true,
      status: 'ready'
    })
  })

  it('rejects Linux transcription when Pixel has no audio path', async () => {
    const backend = new SherpaOnnxBackend({
      getModelSnapshot: () => createSherpaModelSnapshot({ status: 'installed' }),
      platform: 'linux',
      runtime: {
        isAvailable: () => true,
        transcribe: async () => ({ text: 'hello' })
      } as unknown as SherpaOnnxRuntime
    })

    await expect(backend.transcribe({ startedAt: 100, stoppedAt: 200 })).rejects.toThrow(
      'Pixel did not receive microphone audio to transcribe.'
    )
  })

  it('rejects Linux transcription when sherpa returns empty text', async () => {
    const backend = new SherpaOnnxBackend({
      getModelSnapshot: () => createSherpaModelSnapshot({ status: 'installed' }),
      platform: 'linux',
      runtime: {
        isAvailable: () => true,
        transcribe: async () => ({ text: '   ' })
      } as unknown as SherpaOnnxRuntime
    })

    await expect(
      backend.transcribe({
        audioFilePath: '/tmp/pixel-dictation.wav',
        startedAt: 100,
        stoppedAt: 200
      })
    ).rejects.toThrow('Parakeet ONNX returned an empty transcript.')
  })

  it('reports Linux Whisper Vulkan as ready when model and runtime are available', () => {
    const backend = new WhisperVulkanBackend({
      getModelSnapshot: () => createWhisperModelSnapshot({ status: 'installed' }),
      hasRuntime: () => true,
      platform: 'linux'
    })

    expect(backend.getStatus()).toMatchObject({
      id: LINUX_WHISPER_VULKAN_BACKEND_ID,
      ready: true,
      status: 'ready'
    })
  })

  it('routes Linux Parakeet selection to Sherpa ONNX', () => {
    const backend = new LinuxDictationBackendRouter({
      parakeetBackend: new SherpaOnnxBackend({
        getModelSnapshot: () => createSherpaModelSnapshot({ status: 'installed' }),
        hasRuntime: () => true,
        platform: 'linux'
      }),
      platform: 'linux',
      whisperBackend: new WhisperVulkanBackend({
        getModelSnapshot: () => createWhisperModelSnapshot({ status: 'installed' }),
        hasRuntime: () => true,
        platform: 'linux'
      })
    })

    backend.updateSettings?.({
      acceleratorSelection: 'gpu',
      enabled: true,
      keepAudioHistory: false,
      keepLastAudioSample: false,
      keepTranscriptHistory: true,
      modelSelection: 'parakeet',
      overlayEnabled: false,
      recordingMode: 'hold',
      shortcutId: 'control-option-hold'
    })

    expect(backend.getStatus()).toMatchObject({
      id: 'onnx-sherpa',
      ready: true,
      status: 'ready'
    })
  })

  it('routes Linux Whisper CPU selection to the Whisper runtime with CPU', async () => {
    const configure = vi.fn(async () => undefined)
    const backend = new LinuxDictationBackendRouter({
      parakeetBackend: new SherpaOnnxBackend({
        getModelSnapshot: () => createSherpaModelSnapshot({ status: 'installed' }),
        hasRuntime: () => true,
        platform: 'linux'
      }),
      platform: 'linux',
      whisperBackend: new WhisperVulkanBackend({
        getModelSnapshot: () => createWhisperModelSnapshot({ status: 'installed' }),
        platform: 'linux',
        runtime: {
          configure,
          getUnavailableReason: () => null,
          isAvailable: () => true,
          load: async () => undefined,
          transcribe: async () => ({
            accelerator: 'cpu',
            durationMs: 123,
            gpuDevice: -1,
            language: 'en',
            text: 'cpu transcript'
          })
        } as unknown as WhisperRuntimeProcess
      })
    })

    backend.updateSettings?.({
      acceleratorSelection: 'cpu',
      enabled: true,
      keepAudioHistory: false,
      keepLastAudioSample: false,
      keepTranscriptHistory: true,
      modelSelection: 'whisper-medium',
      overlayEnabled: false,
      recordingMode: 'hold',
      shortcutId: 'control-option-hold'
    })

    await expect(
      backend.transcribe({
        audioFilePath: '/tmp/pixel-dictation.wav',
        startedAt: 100,
        stoppedAt: 200
      })
    ).resolves.toMatchObject({
      backend: LINUX_WHISPER_VULKAN_BACKEND_ID,
      durationMs: 123,
      text: 'cpu transcript'
    })
    expect(configure).toHaveBeenCalledWith({
      accelerator: 'cpu',
      gpuDevice: -1
    })
  })

  it('transcribes with Linux Whisper Vulkan through the runtime process', async () => {
    const backend = new WhisperVulkanBackend({
      getModelSnapshot: () => createWhisperModelSnapshot({ status: 'installed' }),
      platform: 'linux',
      runtime: {
        configure: async () => undefined,
        getUnavailableReason: () => null,
        isAvailable: () => true,
        load: async () => undefined,
        transcribe: async () => ({
          accelerator: 'gpu',
          durationMs: 321,
          gpuDevice: 0,
          language: 'pt',
          text: 'olá pixel'
        })
      } as unknown as WhisperRuntimeProcess
    })

    await expect(
      backend.transcribe({
        audioFilePath: '/tmp/pixel-dictation.wav',
        startedAt: 100,
        stoppedAt: 200
      })
    ).resolves.toEqual({
      backend: LINUX_WHISPER_VULKAN_BACKEND_ID,
      durationMs: 321,
      language: 'pt',
      text: 'olá pixel'
    })
  })
})

function createSherpaModelSnapshot(
  overrides: Partial<DictationModelInstallSnapshot> = {}
): DictationModelInstallSnapshot {
  return {
    downloadedBytes: 367_000_000,
    installPath: '/tmp/pixel/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8',
    percent: 100,
    requiredBytesLabel: '~350 MB',
    sourceUrl:
      'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2',
    status: 'downloading',
    totalBytes: 367_000_000,
    ...overrides
  }
}

function createWhisperModelSnapshot(
  overrides: Partial<DictationModelInstallSnapshot> = {}
): DictationModelInstallSnapshot {
  return {
    downloadedBytes: 491_852_915,
    installPath: '/tmp/pixel/dictation/whisper/whisper-medium-q4_1.bin',
    percent: 100,
    requiredBytesLabel: '~469 MB',
    sourceUrl: 'https://blob.handy.computer/whisper-medium-q4_1.bin',
    status: 'downloading',
    totalBytes: 491_852_915,
    ...overrides
  }
}
