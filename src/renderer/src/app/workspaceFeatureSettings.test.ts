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
        localTranscriberCustomShortcutAccelerator: 'ctrl + alt + d',
        localTranscriberEnabled: true,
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
      localTranscriberCustomShortcutAccelerator: 'CommandOrControl+Alt+D',
      localTranscriberEnabled: true,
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
        localTranscriberCustomShortcutAccelerator: 'D',
        localTranscriberEnabled: 'yes',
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
      localTranscriberCustomShortcutAccelerator: '',
      localTranscriberEnabled: false,
      localTranscriberRecordingMode: 'hold',
      localTranscriberShortcut: 'control-option-hold',
      playSoundsUponFinishing: false
    })
  })
})
