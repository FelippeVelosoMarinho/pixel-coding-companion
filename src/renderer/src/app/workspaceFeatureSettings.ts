import {
  getDefaultDictationAcceleratorSelection,
  getDefaultDictationModelSelection,
  isDictationRecordingMode,
  isDictationShortcutId,
  normalizeDictationAcceleratorSelection,
  normalizeDictationModelSelection,
  normalizeDictationShortcutAccelerator
} from '../../../shared/dictation'
import type { WorkspaceFeatureSettings } from '../../../shared/workspace'
import { getRendererPlatform } from './runtimePlatform'

const RENDERER_PLATFORM = getRendererPlatform()
const DEFAULT_LOCAL_TRANSCRIBER_MODEL = getDefaultDictationModelSelection(RENDERER_PLATFORM)

export const DEFAULT_WORKSPACE_FEATURE_SETTINGS: WorkspaceFeatureSettings = {
  dictationOverlayEnabled: false,
  keepDictationAudioHistory: false,
  keepDictationTranscriptHistory: true,
  keepLastDictationAudioSample: false,
  localTranscriberAudioInputDeviceId: null,
  localTranscriberAccelerator: getDefaultDictationAcceleratorSelection(
    DEFAULT_LOCAL_TRANSCRIBER_MODEL,
    RENDERER_PLATFORM
  ),
  localTranscriberCustomShortcutAccelerator: '',
  localTranscriberEnabled: false,
  localTranscriberModel: DEFAULT_LOCAL_TRANSCRIBER_MODEL,
  localTranscriberRecordingMode: 'hold',
  localTranscriberShortcut: 'control-option-hold',
  playSoundsUponFinishing: false
}

export function normalizeWorkspaceFeatureSettings(value: unknown): WorkspaceFeatureSettings {
  if (!value || typeof value !== 'object') {
    return DEFAULT_WORKSPACE_FEATURE_SETTINGS
  }

  const settings = value as Partial<Record<keyof WorkspaceFeatureSettings, unknown>>
  const localTranscriberModel = normalizeDictationModelSelection(
    settings.localTranscriberModel,
    RENDERER_PLATFORM
  )

  return {
    dictationOverlayEnabled:
      typeof settings.dictationOverlayEnabled === 'boolean'
        ? settings.dictationOverlayEnabled
        : DEFAULT_WORKSPACE_FEATURE_SETTINGS.dictationOverlayEnabled,
    keepDictationAudioHistory:
      typeof settings.keepDictationAudioHistory === 'boolean'
        ? settings.keepDictationAudioHistory
        : DEFAULT_WORKSPACE_FEATURE_SETTINGS.keepDictationAudioHistory,
    keepDictationTranscriptHistory:
      typeof settings.keepDictationTranscriptHistory === 'boolean'
        ? settings.keepDictationTranscriptHistory
        : DEFAULT_WORKSPACE_FEATURE_SETTINGS.keepDictationTranscriptHistory,
    keepLastDictationAudioSample:
      typeof settings.keepLastDictationAudioSample === 'boolean'
        ? settings.keepLastDictationAudioSample
        : DEFAULT_WORKSPACE_FEATURE_SETTINGS.keepLastDictationAudioSample,
    localTranscriberAudioInputDeviceId:
      typeof settings.localTranscriberAudioInputDeviceId === 'string'
        ? settings.localTranscriberAudioInputDeviceId
        : DEFAULT_WORKSPACE_FEATURE_SETTINGS.localTranscriberAudioInputDeviceId,
    localTranscriberAccelerator: normalizeDictationAcceleratorSelection(
      settings.localTranscriberAccelerator,
      localTranscriberModel,
      RENDERER_PLATFORM
    ),
    localTranscriberCustomShortcutAccelerator: normalizeDictationShortcutAccelerator(
      settings.localTranscriberCustomShortcutAccelerator
    ),
    localTranscriberEnabled:
      typeof settings.localTranscriberEnabled === 'boolean'
        ? settings.localTranscriberEnabled
        : DEFAULT_WORKSPACE_FEATURE_SETTINGS.localTranscriberEnabled,
    localTranscriberModel,
    localTranscriberRecordingMode: isDictationRecordingMode(settings.localTranscriberRecordingMode)
      ? settings.localTranscriberRecordingMode
      : DEFAULT_WORKSPACE_FEATURE_SETTINGS.localTranscriberRecordingMode,
    localTranscriberShortcut: isDictationShortcutId(settings.localTranscriberShortcut)
      ? settings.localTranscriberShortcut
      : DEFAULT_WORKSPACE_FEATURE_SETTINGS.localTranscriberShortcut,
    playSoundsUponFinishing:
      typeof settings.playSoundsUponFinishing === 'boolean'
        ? settings.playSoundsUponFinishing
        : DEFAULT_WORKSPACE_FEATURE_SETTINGS.playSoundsUponFinishing
  }
}
