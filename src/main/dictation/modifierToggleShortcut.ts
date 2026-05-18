import type { DictationModifier, DictationShortcutId } from '../../shared/dictation'
import { getDictationShortcutOption } from '../../shared/dictation'
import type { ModifierHoldKeyEvent } from './modifierHoldShortcut'

export type ModifierToggleAction = { type: 'none' } | { type: 'toggle_recording' }

const MODIFIER_KEY_NAMES: Record<DictationModifier, string[]> = {
  alt: ['Alt', 'AltLeft', 'AltRight', 'Option'],
  control: ['Control', 'ControlLeft', 'ControlRight'],
  meta: ['Meta', 'MetaLeft', 'MetaRight', 'Command'],
  shift: ['Shift', 'ShiftLeft', 'ShiftRight']
}

function isModifierDown(event: ModifierHoldKeyEvent, modifier: DictationModifier): boolean {
  return event[modifier]
}

function isKeyForModifier(key: string, modifier: DictationModifier): boolean {
  return MODIFIER_KEY_NAMES[modifier].includes(key)
}

function isShortcutModifierKey(key: string, shortcutId: DictationShortcutId): boolean {
  const shortcut = getDictationShortcutOption(shortcutId)

  return shortcut.modifiers.some((modifier) => isKeyForModifier(key, modifier))
}

function isShortcutActive(event: ModifierHoldKeyEvent, shortcutId: DictationShortcutId): boolean {
  const shortcut = getDictationShortcutOption(shortcutId)

  return (Object.keys(MODIFIER_KEY_NAMES) as DictationModifier[]).every((modifier) => {
    const shouldBeDown = shortcut.modifiers.includes(modifier)

    return isModifierDown(event, modifier) === shouldBeDown
  })
}

export class ModifierToggleShortcut {
  private isArmed = true

  reset(): void {
    this.isArmed = true
  }

  update(
    event: ModifierHoldKeyEvent,
    shortcutId: DictationShortcutId = 'control-option-hold'
  ): ModifierToggleAction {
    if (!isShortcutActive(event, shortcutId)) {
      this.isArmed = true
      return { type: 'none' }
    }

    if (event.type !== 'keyDown' || !isShortcutModifierKey(event.key, shortcutId)) {
      return { type: 'none' }
    }

    if (!this.isArmed) return { type: 'none' }

    this.isArmed = false
    return { type: 'toggle_recording' }
  }
}
