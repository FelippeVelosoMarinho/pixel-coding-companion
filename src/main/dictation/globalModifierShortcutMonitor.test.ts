import { describe, expect, it } from 'vitest'
import { keyNameForKeyCode } from './globalModifierShortcutMonitor'

describe('keyNameForKeyCode', () => {
  it('maps the macOS semicolon virtual key code to the canonical Semicolon key', () => {
    expect(keyNameForKeyCode(0x29)).toBe('Semicolon')
    expect(keyNameForKeyCode(41)).toBe('Semicolon')
  })

  it('keeps mapping modifier key codes to modifier names', () => {
    expect(keyNameForKeyCode(0x38)).toBe('Shift')
    expect(keyNameForKeyCode(0x3b)).toBe('Control')
    expect(keyNameForKeyCode(0x3a)).toBe('Alt')
    expect(keyNameForKeyCode(0x37)).toBe('Meta')
  })

  it('falls back to a generic Key name for unmapped codes', () => {
    expect(keyNameForKeyCode(0)).toBe('Key0')
  })
})
