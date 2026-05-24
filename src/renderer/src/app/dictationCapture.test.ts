import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DICTATION_CAPTURE_SAMPLE_RATE,
  encodeDictationWavForWhisper,
  getDictationAudioInputPermissionStatus
} from './dictationCapture'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('dictationCapture permission status', () => {
  it('treats labeled audio input devices as granted microphone access', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue([
          {
            deviceId: 'default',
            kind: 'audioinput',
            label: 'MacBook Pro Microphone'
          }
        ])
      }
    })

    await expect(getDictationAudioInputPermissionStatus()).resolves.toBe('granted')
  })

  it('treats unlabeled audio input devices as not yet prompted', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue([
          {
            deviceId: 'default',
            kind: 'audioinput',
            label: ''
          }
        ])
      }
    })

    await expect(getDictationAudioInputPermissionStatus()).resolves.toBe('not-determined')
  })

  it('falls back to the browser permission query when device status is unavailable', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue([])
      },
      permissions: {
        query: vi.fn().mockResolvedValue({ state: 'denied' })
      }
    })

    await expect(getDictationAudioInputPermissionStatus()).resolves.toBe('denied')
  })
})

describe('encodeDictationWavForWhisper', () => {
  it('resamples captured microphone audio to 16 kHz WAV', () => {
    const inputSampleRate = 48_000
    const inputSeconds = 1
    const samples = new Float32Array(inputSampleRate * inputSeconds)

    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.sin((index / inputSampleRate) * Math.PI * 2 * 440)
    }

    const result = encodeDictationWavForWhisper([samples], inputSampleRate)
    const view = new DataView(result.audioData)

    expect(result.sampleRate).toBe(DICTATION_CAPTURE_SAMPLE_RATE)
    expect(view.getUint32(24, true)).toBe(DICTATION_CAPTURE_SAMPLE_RATE)
    expect(view.getUint32(28, true)).toBe(DICTATION_CAPTURE_SAMPLE_RATE * 2)
    expect(view.getUint32(40, true)).toBe(DICTATION_CAPTURE_SAMPLE_RATE * 2)
  })

  it('keeps existing 16 kHz capture duration unchanged', () => {
    const samples = new Float32Array(DICTATION_CAPTURE_SAMPLE_RATE / 2)
    const result = encodeDictationWavForWhisper([samples], DICTATION_CAPTURE_SAMPLE_RATE)
    const view = new DataView(result.audioData)

    expect(result.sampleRate).toBe(DICTATION_CAPTURE_SAMPLE_RATE)
    expect(view.getUint32(40, true)).toBe(samples.length * 2)
  })
})
