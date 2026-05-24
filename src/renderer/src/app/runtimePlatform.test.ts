import { describe, expect, it } from 'vitest'
import { detectRendererPlatform } from './runtimePlatform'

describe('runtimePlatform', () => {
  it('uses the Electron process platform when available', () => {
    expect(detectRendererPlatform('darwin', { platform: 'Linux x86_64' })).toBe('darwin')
  })

  it('detects Linux without a renderer process global', () => {
    expect(
      detectRendererPlatform(undefined, {
        platform: 'Linux x86_64',
        userAgent: 'Mozilla/5.0'
      })
    ).toBe('linux')
  })

  it('detects macOS without a renderer process global', () => {
    expect(
      detectRendererPlatform(undefined, {
        platform: 'MacIntel',
        userAgent: 'Mozilla/5.0'
      })
    ).toBe('darwin')
  })
})
