import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WORKSPACE_FEATURE_SETTINGS,
  normalizeWorkspaceFeatureSettings
} from './workspaceFeatureSettings'

describe('workspaceFeatureSettings', () => {
  it('normalizes missing feature settings to defaults', () => {
    expect(normalizeWorkspaceFeatureSettings(undefined)).toEqual(DEFAULT_WORKSPACE_FEATURE_SETTINGS)
  })

  it('keeps persisted feature settings', () => {
    expect(
      normalizeWorkspaceFeatureSettings({
        dictationOverlayEnabled: true,
        keepDictationAudioHistory: true,
        keepDictationTranscriptHistory: false,
        keepLastDictationAudioSample: true,
        localTranscriberAudioInputDeviceId: 'mic-1',
        localTranscriberAccelerator: 'cpu',
        localTranscriberCustomShortcutAccelerator: 'ctrl + alt + d',
        localTranscriberEnabled: true,
        localTranscriberModel: 'parakeet',
        localTranscriberRecordingMode: 'toggle',
        localTranscriberShortcut: 'custom',
        playSoundsUponFinishing: true
      })
    ).toEqual({
      dictationOverlayEnabled: true,
      keepDictationAudioHistory: true,
      keepDictationTranscriptHistory: false,
      keepLastDictationAudioSample: true,
      localTranscriberAudioInputDeviceId: 'mic-1',
      localTranscriberAccelerator: 'cpu',
      localTranscriberCustomShortcutAccelerator: 'CommandOrControl+Alt+D',
      localTranscriberEnabled: true,
      localTranscriberModel: 'parakeet',
      localTranscriberRecordingMode: 'toggle',
      localTranscriberShortcut: 'custom',
      playSoundsUponFinishing: true
    })
  })

  it('falls back when persisted feature settings have invalid types', () => {
    expect(
      normalizeWorkspaceFeatureSettings({
        dictationOverlayEnabled: 'yes',
        keepDictationAudioHistory: 'yes',
        keepDictationTranscriptHistory: 'yes',
        keepLastDictationAudioSample: 'yes',
        localTranscriberAudioInputDeviceId: 42,
        localTranscriberAccelerator: 'rocket',
        localTranscriberCustomShortcutAccelerator: 'D',
        localTranscriberEnabled: 'yes',
        localTranscriberModel: 'banana',
        localTranscriberRecordingMode: 'press',
        localTranscriberShortcut: 'fn',
        playSoundsUponFinishing: 'yes'
      })
    ).toEqual({
      dictationOverlayEnabled: false,
      keepDictationAudioHistory: false,
      keepDictationTranscriptHistory: true,
      keepLastDictationAudioSample: false,
      localTranscriberAudioInputDeviceId: null,
      localTranscriberAccelerator: DEFAULT_WORKSPACE_FEATURE_SETTINGS.localTranscriberAccelerator,
      localTranscriberCustomShortcutAccelerator: '',
      localTranscriberEnabled: false,
      localTranscriberModel: DEFAULT_WORKSPACE_FEATURE_SETTINGS.localTranscriberModel,
      localTranscriberRecordingMode: 'hold',
      localTranscriberShortcut: 'control-option-hold',
      playSoundsUponFinishing: false
    })
  })

  it('normalizes Parakeet GPU to CPU', () => {
    expect(
      normalizeWorkspaceFeatureSettings({
        ...DEFAULT_WORKSPACE_FEATURE_SETTINGS,
        localTranscriberAccelerator: 'gpu',
        localTranscriberModel: 'parakeet'
      })
    ).toMatchObject({
      localTranscriberAccelerator: 'cpu',
      localTranscriberModel: 'parakeet'
    })
  })
})
