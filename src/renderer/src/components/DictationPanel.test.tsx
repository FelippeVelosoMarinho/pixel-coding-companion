import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDictationShortcutLabel, type DictationSnapshot } from '../../../shared/dictation'
import type { WorkspaceFeatureSettings } from '../../../shared/workspace'
import { DictationPanel } from './DictationPanel'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const featureSettings: WorkspaceFeatureSettings = {
  dictationOverlayEnabled: false,
  keepDictationAudioHistory: false,
  keepDictationTranscriptHistory: true,
  keepLastDictationAudioSample: false,
  localTranscriberAudioInputDeviceId: null,
  localTranscriberAccelerator: 'gpu',
  localTranscriberCustomShortcutAccelerator: '',
  localTranscriberEnabled: false,
  localTranscriberModel: 'whisper-medium',
  localTranscriberRecordingMode: 'hold',
  localTranscriberShortcut: 'control-option-hold',
  playSoundsUponFinishing: false
}

const dictationSnapshot: DictationSnapshot = {
  backend: {
    available: true,
    id: 'mock',
    label: 'Mock local backend',
    ready: true,
    status: 'ready'
  },
  settings: {
    enabled: false,
    keepAudioHistory: false,
    keepLastAudioSample: false,
    keepTranscriptHistory: true,
    overlayEnabled: false,
    recordingMode: 'hold',
    shortcutId: 'control-option-hold'
  },
  model: {
    downloadedBytes: 0,
    percent: 0,
    requiredBytesLabel: '~461 MB',
    sourceUrl: 'https://huggingface.co/FluidInference/parakeet-tdt-0.6b-v3-coreml',
    status: 'not_installed',
    totalBytes: 0
  },
  shortcut: 'Control+Option',
  shortcutAvailability: {
    mode: 'hold',
    scope: 'focused'
  },
  state: 'idle'
}

function renderDictationPanel(
  overrides: Partial<ComponentProps<typeof DictationPanel>> = {}
): ReturnType<typeof render> {
  return render(
    <DictationPanel
      audioInputDevices={[
        {
          deviceId: 'default',
          isDefault: true,
          label: 'Default - MacBook Air Microphone'
        },
        {
          deviceId: 'macbook-mic',
          isDefault: false,
          label: 'MacBook Air Microphone'
        }
      ]}
      dictationSnapshot={dictationSnapshot}
      featureSettings={featureSettings}
      microphonePermission={{ canPrompt: false, status: 'granted' }}
      onChangeFeatureSettings={vi.fn()}
      onInstallModel={vi.fn()}
      onOpenMicrophoneSettings={vi.fn()}
      onRefreshAudioInputs={vi.fn()}
      onRequestMicrophonePermission={vi
        .fn()
        .mockResolvedValue({ canPrompt: false, status: 'granted' })}
      onTestDictation={vi.fn()}
      {...overrides}
    />
  )
}

describe('DictationPanel', () => {
  it('renders the dictation tab controls', () => {
    renderDictationPanel()

    expect(screen.getByRole('heading', { name: 'Dictation' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Enable local transcriber' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Push to talk' })).toBeChecked()
    expect(screen.getByRole('textbox', { name: 'Dictation shortcut' })).toHaveValue(
      getDictationShortcutLabel('control-option-hold', process.platform)
    )
    expect(screen.getByRole('combobox', { name: 'Dictation microphone' })).toBeInTheDocument()
    expect(screen.getByText('Allowed')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Download Whisper Medium (~461 MB)' })
    ).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Dictation model' })).toHaveValue('whisper-medium')
    expect(screen.getByRole('combobox', { name: 'Dictation accelerator' })).toHaveValue('gpu')
  })

  it('updates the local transcriber preference', () => {
    const onChangeFeatureSettings = vi.fn()

    renderDictationPanel({ onChangeFeatureSettings })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Enable local transcriber' }))

    expect(onChangeFeatureSettings).toHaveBeenCalledWith({
      ...featureSettings,
      localTranscriberEnabled: true
    })
  })

  it('requests microphone permission from the dictation tab', () => {
    const onRequestMicrophonePermission = vi
      .fn()
      .mockResolvedValue({ canPrompt: false, status: 'granted' })

    renderDictationPanel({ onRequestMicrophonePermission })

    fireEvent.click(screen.getByRole('button', { name: 'Allow microphone' }))

    expect(onRequestMicrophonePermission).toHaveBeenCalledOnce()
  })

  it('opens macOS microphone settings when permission is blocked', () => {
    const onOpenMicrophoneSettings = vi.fn()

    renderDictationPanel({
      dictationSnapshot: {
        ...dictationSnapshot,
        backend: {
          available: true,
          id: 'macos-parakeet-coreml',
          label: 'Parakeet CoreML',
          ready: false,
          status: 'not_installed'
        }
      },
      microphonePermission: {
        canPrompt: false,
        message: 'Microphone access is blocked in macOS Privacy settings.',
        status: 'denied'
      },
      onOpenMicrophoneSettings
    })

    fireEvent.click(screen.getByRole('button', { name: 'Open macOS settings' }))

    expect(onOpenMicrophoneSettings).toHaveBeenCalledOnce()
  })

  it('does not show macOS settings for Linux microphone denial', () => {
    renderDictationPanel({
      dictationSnapshot: {
        ...dictationSnapshot,
        backend: {
          available: true,
          id: 'onnx-sherpa',
          label: 'Parakeet ONNX',
          ready: false,
          status: 'not_installed'
        }
      },
      microphonePermission: {
        canPrompt: false,
        message: 'Microphone access is blocked in system privacy settings.',
        status: 'denied'
      }
    })

    expect(screen.queryByRole('button', { name: 'Open macOS settings' })).not.toBeInTheDocument()
  })

  it('records Ctrl+Space from the shortcut field', () => {
    const onChangeFeatureSettings = vi.fn()

    renderDictationPanel({ onChangeFeatureSettings })

    const shortcutInput = screen.getByRole('textbox', { name: 'Dictation shortcut' })
    fireEvent.focus(shortcutInput)
    fireEvent.keyDown(shortcutInput, {
      altKey: false,
      ctrlKey: true,
      key: 'Space',
      metaKey: false,
      shiftKey: false
    })

    expect(onChangeFeatureSettings).toHaveBeenCalledWith({
      ...featureSettings,
      localTranscriberCustomShortcutAccelerator: 'CommandOrControl+Space',
      localTranscriberShortcut: 'custom'
    })
  })

  it('shows the default shortcut when custom mode has no saved accelerator', () => {
    renderDictationPanel({
      featureSettings: {
        ...featureSettings,
        localTranscriberCustomShortcutAccelerator: '',
        localTranscriberShortcut: 'custom'
      }
    })

    expect(screen.getByRole('textbox', { name: 'Dictation shortcut' })).toHaveValue(
      getDictationShortcutLabel('control-option-hold', process.platform)
    )
  })

  it('resets the shortcut field to the default shortcut', () => {
    const onChangeFeatureSettings = vi.fn()

    renderDictationPanel({
      featureSettings: {
        ...featureSettings,
        localTranscriberCustomShortcutAccelerator: 'CommandOrControl+Alt+D',
        localTranscriberShortcut: 'custom'
      },
      onChangeFeatureSettings
    })

    const shortcutInput = screen.getByRole('textbox', { name: 'Dictation shortcut' })
    expect(shortcutInput).toHaveValue('Ctrl+Alt+D')

    fireEvent.focus(shortcutInput)
    fireEvent.keyDown(shortcutInput, {
      altKey: false,
      ctrlKey: false,
      key: 'Backspace',
      metaKey: false,
      shiftKey: false
    })

    expect(onChangeFeatureSettings).toHaveBeenCalledWith({
      ...featureSettings,
      localTranscriberCustomShortcutAccelerator: '',
      localTranscriberShortcut: 'control-option-hold'
    })
  })

  it('updates the recording mode preference', () => {
    const onChangeFeatureSettings = vi.fn()

    renderDictationPanel({ onChangeFeatureSettings })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Push to talk' }))

    expect(onChangeFeatureSettings).toHaveBeenCalledWith({
      ...featureSettings,
      localTranscriberRecordingMode: 'toggle'
    })
  })

  it('updates the dictation microphone', () => {
    const onChangeFeatureSettings = vi.fn()

    renderDictationPanel({ onChangeFeatureSettings })

    fireEvent.change(screen.getByRole('combobox', { name: 'Dictation microphone' }), {
      target: { value: 'macbook-mic' }
    })

    expect(onChangeFeatureSettings).toHaveBeenCalledWith({
      ...featureSettings,
      localTranscriberAudioInputDeviceId: 'macbook-mic'
    })
  })

  it('starts the selected model install inside Pixel', () => {
    const onInstallModel = vi.fn()

    renderDictationPanel({ onInstallModel })

    fireEvent.click(screen.getByRole('button', { name: 'Download Whisper Medium (~461 MB)' }))

    expect(onInstallModel).toHaveBeenCalledOnce()
  })

  it('uses ONNX model copy for the Linux backend', () => {
    renderDictationPanel({
      featureSettings: {
        ...featureSettings,
        localTranscriberAccelerator: 'cpu',
        localTranscriberModel: 'parakeet'
      },
      dictationSnapshot: {
        ...dictationSnapshot,
        backend: {
          available: true,
          id: 'onnx-sherpa',
          label: 'Parakeet ONNX',
          ready: false,
          status: 'not_installed'
        },
        shortcutAvailability: {
          mode: 'toggle',
          scope: 'global'
        },
        model: {
          ...dictationSnapshot.model,
          requiredBytesLabel: '~661 MB'
        }
      }
    })

    expect(
      screen.getByText(/Pixel downloads the required Parakeet ONNX assets directly into app data/)
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download Parakeet (~661 MB)' })).toBeInTheDocument()
    expect(screen.getByText('Hold shortcut')).toBeInTheDocument()
  })

  it('reflects toggle recording mode in shortcut copy', () => {
    renderDictationPanel({
      featureSettings: {
        ...featureSettings,
        localTranscriberRecordingMode: 'toggle'
      }
    })

    expect(screen.getByText('Toggle shortcut')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Press the selected bind once to start recording, then press it again to transcribe and insert text.'
      )
    ).toBeInTheDocument()
  })

  it('shows Linux focused fallback messaging only when the shortcut is not global', () => {
    renderDictationPanel({
      dictationSnapshot: {
        ...dictationSnapshot,
        backend: {
          available: true,
          id: 'onnx-sherpa',
          label: 'Parakeet ONNX',
          ready: true,
          status: 'ready'
        },
        shortcut: 'Ctrl+Alt+Space',
        shortcutAvailability: {
          message:
            'Pixel could not register Ctrl+Alt+Space as a global Linux shortcut. Another app or desktop session may already be using it, so the bind will work while Pixel is focused.',
          mode: 'toggle',
          scope: 'focused'
        }
      }
    })

    expect(
      screen.getByText(/could not register Ctrl\+Alt\+Space as a global Linux shortcut/i)
    ).toBeInTheDocument()
  })

  it('does not show Linux focused fallback messaging for non-Linux snapshots', () => {
    renderDictationPanel()

    expect(
      screen.queryByText(/global Linux shortcut|while Pixel is focused/i)
    ).not.toBeInTheDocument()
  })

  it('shows Parakeet download progress', () => {
    renderDictationPanel({
      dictationSnapshot: {
        ...dictationSnapshot,
        model: {
          ...dictationSnapshot.model,
          currentFile: 'Encoder.mlmodelc/weights/weight.bin',
          downloadedBytes: 241_500_000,
          percent: 50,
          status: 'downloading',
          totalBytes: 483_000_000
        }
      }
    })

    expect(
      screen.getByRole('progressbar', { name: 'Whisper Medium download progress' })
    ).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByText('Encoder.mlmodelc/weights/weight.bin')).toBeInTheDocument()
  })

  it('enables GPU selection for Whisper Medium', () => {
    renderDictationPanel()

    const acceleratorSelect = screen.getByRole('combobox', { name: 'Dictation accelerator' })

    expect(acceleratorSelect).toHaveValue('gpu')
    expect(screen.getByRole('option', { name: 'GPU' })).not.toBeDisabled()
  })

  it('forces CPU and disables GPU selection for Parakeet', () => {
    const onChangeFeatureSettings = vi.fn()

    renderDictationPanel({
      featureSettings: {
        ...featureSettings,
        localTranscriberAccelerator: 'cpu',
        localTranscriberModel: 'parakeet'
      },
      onChangeFeatureSettings
    })

    expect(screen.getByRole('combobox', { name: 'Dictation accelerator' })).toHaveValue('cpu')
    expect(screen.getByRole('option', { name: 'GPU' })).toBeDisabled()
    expect(screen.getByText('GPU is available only for Whisper Medium.')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Dictation model' }), {
      target: { value: 'whisper-medium' }
    })

    expect(onChangeFeatureSettings).toHaveBeenCalledWith({
      ...featureSettings,
      localTranscriberAccelerator: 'cpu',
      localTranscriberModel: 'whisper-medium'
    })
  })

  it('runs the dictation test when enabled and ready', () => {
    const onTestDictation = vi.fn()

    renderDictationPanel({
      featureSettings: {
        ...featureSettings,
        localTranscriberEnabled: true
      },
      onTestDictation
    })

    fireEvent.click(screen.getByRole('button', { name: 'Test transcription' }))

    expect(onTestDictation).toHaveBeenCalledOnce()
  })
})
