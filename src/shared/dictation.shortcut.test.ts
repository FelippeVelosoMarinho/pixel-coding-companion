import { describe, expect, it } from 'vitest'
import {
  createDictationShortcutAccelerator,
  formatDictationShortcutAccelerator,
  getDictationShortcutAccelerator,
  getDictationShortcutLabel,
  matchesDictationShortcutInput,
  normalizeDictationShortcutAccelerator,
  resolveDictationShortcut
} from './dictation'

describe('resolveDictationShortcut', () => {
  it.each([
    ['control-option-hold', 'linux', 'CommandOrControl+Alt+Space', 'Ctrl+Alt+Space'],
    ['control-shift-hold', 'linux', 'CommandOrControl+Shift+Space', 'Ctrl+Shift+Space'],
    ['option-shift-hold', 'linux', 'Alt+Shift+Space', 'Alt+Shift+Space'],
    ['control-option-hold', 'darwin', 'CommandOrControl+Alt+Space', 'Control+Option']
  ] as const)('resolves preset %s on %s', (shortcutId, platform, accelerator, label) => {
    expect(
      resolveDictationShortcut({ customShortcutAccelerator: '', shortcutId }, platform)
    ).toEqual({
      accelerator,
      label,
      shortcutId
    })
  })

  it('resolves custom accelerators on linux', () => {
    expect(
      resolveDictationShortcut(
        {
          customShortcutAccelerator: 'CommandOrControl+Space',
          shortcutId: 'custom'
        },
        'linux'
      )
    ).toEqual({
      accelerator: 'CommandOrControl+Space',
      label: 'Ctrl+Space',
      shortcutId: 'custom'
    })
  })

  it('falls back when a custom accelerator string cannot be normalized', () => {
    expect(
      resolveDictationShortcut(
        {
          customShortcutAccelerator: 'ctrl + space',
          shortcutId: 'custom'
        },
        'linux'
      )
    ).toEqual({
      accelerator: 'CommandOrControl+Alt+Space',
      label: 'Ctrl+Alt+Space',
      shortcutId: 'custom'
    })
  })

  it('falls back to the default linux custom shortcut when accelerator is empty', () => {
    expect(
      resolveDictationShortcut({ customShortcutAccelerator: '', shortcutId: 'custom' }, 'linux')
    ).toEqual({
      accelerator: 'CommandOrControl+Alt+Space',
      label: 'Ctrl+Alt+Space',
      shortcutId: 'custom'
    })

    expect(
      resolveDictationShortcut({ customShortcutAccelerator: '', shortcutId: 'custom' }, 'darwin')
    ).toEqual({
      accelerator: 'CommandOrControl+Alt+Space',
      label: 'Control+Option',
      shortcutId: 'custom'
    })
  })
})

describe('getDictationShortcutAccelerator', () => {
  it('matches resolveDictationShortcut accelerators', () => {
    const settings = {
      customShortcutAccelerator: 'CommandOrControl+Alt+D',
      shortcutId: 'custom' as const
    }

    expect(getDictationShortcutAccelerator(settings, 'linux')).toBe(
      resolveDictationShortcut(settings, 'linux').accelerator
    )
  })
})

describe('getDictationShortcutLabel', () => {
  it('matches resolveDictationShortcut labels', () => {
    expect(getDictationShortcutLabel('control-shift-hold', 'linux')).toBe('Ctrl+Shift+Space')
    expect(getDictationShortcutLabel('custom', 'linux', 'CommandOrControl+Space')).toBe(
      'Ctrl+Space'
    )
  })
})

describe('normalizeDictationShortcutAccelerator', () => {
  it('normalizes spaced and mixed-case accelerators', () => {
    expect(normalizeDictationShortcutAccelerator('ctrl + alt + d')).toBe('CommandOrControl+Alt+D')
  })

  it('rejects accelerators without modifiers', () => {
    expect(normalizeDictationShortcutAccelerator('D')).toBe('')
  })
})

describe('createDictationShortcutAccelerator', () => {
  it('creates accelerators from keyboard capture input', () => {
    expect(
      createDictationShortcutAccelerator({
        altKey: false,
        ctrlKey: true,
        key: 'Space',
        metaKey: false,
        shiftKey: false
      })
    ).toBe('CommandOrControl+Space')
  })

  it('captures the macOS Hyper semicolon chord as a canonical accelerator', () => {
    expect(
      createDictationShortcutAccelerator({
        altKey: true,
        code: 'Semicolon',
        ctrlKey: true,
        key: ';',
        metaKey: true,
        shiftKey: true
      })
    ).toBe('CommandOrControl+Alt+Shift+Super+Semicolon')
  })

  it('captures a shifted semicolon via KeyboardEvent.code even when key is ":"', () => {
    expect(
      createDictationShortcutAccelerator({
        altKey: true,
        code: 'Semicolon',
        ctrlKey: true,
        key: ':',
        metaKey: true,
        shiftKey: true
      })
    ).toBe('CommandOrControl+Alt+Shift+Super+Semicolon')
  })
})

describe('semicolon shortcut canonicalization', () => {
  it('normalizes the canonical Hyper semicolon accelerator', () => {
    expect(
      normalizeDictationShortcutAccelerator('CommandOrControl+Alt+Shift+Super+Semicolon')
    ).toBe('CommandOrControl+Alt+Shift+Super+Semicolon')
  })

  it('formats the canonical accelerator with a semicolon label', () => {
    expect(formatDictationShortcutAccelerator('CommandOrControl+Alt+Shift+Super+Semicolon')).toBe(
      'Ctrl+Alt+Shift+Meta+;'
    )
  })

  it('matches an input event with key Semicolon and all four modifiers', () => {
    expect(
      matchesDictationShortcutInput(
        {
          customShortcutAccelerator: 'CommandOrControl+Alt+Shift+Super+Semicolon',
          shortcutId: 'custom'
        },
        {
          alt: true,
          control: true,
          isAutoRepeat: false,
          key: 'Semicolon',
          meta: true,
          shift: true,
          type: 'keyDown'
        }
      )
    ).toBe(true)
  })
})

describe('matchesDictationShortcutInput', () => {
  const baseInput = {
    alt: false,
    control: true,
    isAutoRepeat: false,
    key: 'Space',
    meta: false,
    shift: false,
    type: 'keyDown'
  }

  it('matches preset control-option-hold chords', () => {
    expect(
      matchesDictationShortcutInput(
        { customShortcutAccelerator: '', shortcutId: 'control-option-hold' },
        { ...baseInput, alt: true }
      )
    ).toBe(true)

    expect(
      matchesDictationShortcutInput(
        { customShortcutAccelerator: '', shortcutId: 'control-option-hold' },
        { ...baseInput, alt: true, shift: true }
      )
    ).toBe(false)
  })

  it('matches custom accelerators from electron input', () => {
    expect(
      matchesDictationShortcutInput(
        { customShortcutAccelerator: 'CommandOrControl+Space', shortcutId: 'custom' },
        baseInput
      )
    ).toBe(true)
  })

  it('ignores auto-repeat key downs', () => {
    expect(
      matchesDictationShortcutInput(
        { customShortcutAccelerator: 'CommandOrControl+Space', shortcutId: 'custom' },
        { ...baseInput, isAutoRepeat: true }
      )
    ).toBe(false)
  })
})
