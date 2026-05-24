import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  DictationMicrophonePermissionSnapshot,
  DictationSnapshot,
  DictationStatsSnapshot
} from '../../../shared/dictation'
import { CODE_EDITOR_OPTIONS, type CodeEditorCheckResult } from '../../../shared/system'
import {
  TERMINAL_THEME_OPTIONS,
  type TerminalThemeId,
  type WorkspaceCodeEditorSettings,
  type WorkspaceFeatureSettings
} from '../../../shared/workspace'
import type { DictationAudioInputDevice } from '../app/dictationCapture'
import { DictationPanel } from './DictationPanel'

export type ConfigsSection = 'general' | 'audio'

type ConfigsPanelProps = {
  activeSection: ConfigsSection
  audioInputDevices: DictationAudioInputDevice[]
  codeEditorSettings: WorkspaceCodeEditorSettings
  dictationSnapshot?: DictationSnapshot | null
  dictationStats: DictationStatsSnapshot | null
  featureSettings: WorkspaceFeatureSettings
  microphonePermission: DictationMicrophonePermissionSnapshot | null
  terminalThemeId: TerminalThemeId
  onChangeCodeEditorSettings: (settings: WorkspaceCodeEditorSettings) => void
  onChangeFeatureSettings: (featureSettings: WorkspaceFeatureSettings) => void
  onInstallModel: () => void
  onOpenMicrophoneSettings: () => void
  onRefreshAudioInputs: () => void
  onRequestMicrophonePermission: () => Promise<DictationMicrophonePermissionSnapshot>
  onSectionChange: (section: ConfigsSection) => void
  onSelectTerminalTheme: (themeId: TerminalThemeId) => void
  onTestDictation: () => void
}

export function ConfigsPanel({
  activeSection,
  audioInputDevices,
  codeEditorSettings,
  dictationSnapshot,
  dictationStats,
  featureSettings,
  microphonePermission,
  terminalThemeId,
  onChangeCodeEditorSettings,
  onChangeFeatureSettings,
  onInstallModel,
  onOpenMicrophoneSettings,
  onRefreshAudioInputs,
  onRequestMicrophonePermission,
  onSectionChange,
  onSelectTerminalTheme,
  onTestDictation
}: ConfigsPanelProps): React.JSX.Element {
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false)
  const [isCheckingEditor, setIsCheckingEditor] = useState(false)
  const [editorCheckResult, setEditorCheckResult] = useState<CodeEditorCheckResult | null>(null)
  const [highlightedThemeId, setHighlightedThemeId] = useState<TerminalThemeId>(terminalThemeId)
  const themeDropdownRef = useRef<HTMLDivElement | null>(null)
  const optionRefs = useRef<Record<TerminalThemeId, HTMLButtonElement | null>>(
    Object.fromEntries(
      TERMINAL_THEME_OPTIONS.map((themeOption) => [themeOption.id, null] as const)
    ) as Record<TerminalThemeId, HTMLButtonElement | null>
  )
  const selectedThemeLabel =
    TERMINAL_THEME_OPTIONS.find((themeOption) => themeOption.id === terminalThemeId)?.label ??
    TERMINAL_THEME_OPTIONS[0].label
  const highlightedThemeOptionId = `theme-option-${highlightedThemeId}`
  const themeOptionIds = useMemo(
    () => TERMINAL_THEME_OPTIONS.map((themeOption) => themeOption.id),
    []
  )
  const selectedEditorLabel =
    CODE_EDITOR_OPTIONS.find((option) => option.id === codeEditorSettings.preferredEditor)?.label ??
    CODE_EDITOR_OPTIONS[0].label

  const getNextThemeId = (currentThemeId: TerminalThemeId, delta: number): TerminalThemeId => {
    const currentIndex = Math.max(themeOptionIds.indexOf(currentThemeId), 0)
    const nextIndex = (currentIndex + delta + themeOptionIds.length) % themeOptionIds.length

    return themeOptionIds[nextIndex]
  }

  const focusThemeOption = (themeId: TerminalThemeId): void => {
    const optionElement = optionRefs.current[themeId]
    optionElement?.focus()
    optionElement?.scrollIntoView?.({ block: 'nearest' })
  }

  const selectTheme = (themeId: TerminalThemeId): void => {
    onSelectTerminalTheme(themeId)
    setHighlightedThemeId(themeId)
    setIsThemeMenuOpen(false)
  }

  useEffect(() => {
    if (!isThemeMenuOpen) return
    focusThemeOption(highlightedThemeId)
  }, [highlightedThemeId, isThemeMenuOpen])

  useEffect(() => {
    if (!isThemeMenuOpen) return

    const onPointerDown = (event: PointerEvent): void => {
      if (!themeDropdownRef.current?.contains(event.target as Node)) {
        setIsThemeMenuOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsThemeMenuOpen(false)
      }
    }

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isThemeMenuOpen])

  const visibleEditorCheckResult =
    editorCheckResult?.editor === codeEditorSettings.preferredEditor ? editorCheckResult : null

  const checkEditorCommand = async (): Promise<void> => {
    setIsCheckingEditor(true)

    try {
      const result = await window.api.system.checkCodeEditor({
        editor: codeEditorSettings.preferredEditor
      })
      setEditorCheckResult(result)
    } finally {
      setIsCheckingEditor(false)
    }
  }

  return (
    <section className="configs-panel" aria-label="Configs">
      <header className="configs-header">
        <div>
          <h1>Settings</h1>
          <p>Workspace preferences and local behavior.</p>
        </div>
      </header>

      <div className="configs-tabs" role="tablist" aria-label="Settings sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'general'}
          onClick={() => onSectionChange('general')}
        >
          General
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'audio'}
          onClick={() => onSectionChange('audio')}
        >
          Audio
        </button>
      </div>

      {activeSection === 'audio' ? (
        <DictationPanel
          embedded
          audioInputDevices={audioInputDevices}
          dictationSnapshot={dictationSnapshot}
          dictationStats={dictationStats}
          featureSettings={featureSettings}
          microphonePermission={microphonePermission}
          title="Audio"
          description="Local dictation, shortcuts, microphone, and overlay behavior."
          onChangeFeatureSettings={onChangeFeatureSettings}
          onInstallModel={onInstallModel}
          onOpenMicrophoneSettings={onOpenMicrophoneSettings}
          onRefreshAudioInputs={onRefreshAudioInputs}
          onRequestMicrophonePermission={onRequestMicrophonePermission}
          onTestDictation={onTestDictation}
        />
      ) : (
        <div className="configs-sections app-dark-scroll">
          <section className="configs-settings-group" aria-labelledby="configs-terminal-title">
            <h2 id="configs-terminal-title">Terminal</h2>

            <div className="configs-setting-row">
              <div className="configs-setting-copy">
                <h3>Theme</h3>
                <p>Choose the color palette used by terminal panes.</p>
              </div>

              <div className="configs-setting-control">
                <div className="theme-dropdown" ref={themeDropdownRef}>
                  <button
                    aria-activedescendant={isThemeMenuOpen ? highlightedThemeOptionId : undefined}
                    aria-controls="theme-dropdown-menu"
                    aria-expanded={isThemeMenuOpen}
                    aria-haspopup="listbox"
                    aria-label={`Theme ${selectedThemeLabel}`}
                    className="theme-dropdown__trigger"
                    role="combobox"
                    type="button"
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault()
                        setIsThemeMenuOpen(true)
                        setHighlightedThemeId(
                          event.key === 'ArrowDown'
                            ? getNextThemeId(terminalThemeId, 1)
                            : getNextThemeId(terminalThemeId, -1)
                        )
                        return
                      }
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setIsThemeMenuOpen((currentIsOpen) => {
                          const nextIsOpen = !currentIsOpen
                          if (nextIsOpen) {
                            setHighlightedThemeId(terminalThemeId)
                          }
                          return nextIsOpen
                        })
                      }
                    }}
                    onClick={() =>
                      setIsThemeMenuOpen((currentIsOpen) => {
                        const nextIsOpen = !currentIsOpen
                        if (nextIsOpen) {
                          setHighlightedThemeId(terminalThemeId)
                        }
                        return nextIsOpen
                      })
                    }
                  >
                    <span>Selected</span>
                    <strong>{selectedThemeLabel}</strong>
                  </button>

                  {isThemeMenuOpen && (
                    <ul
                      aria-label="Terminal themes"
                      className="theme-dropdown__menu app-dark-scroll"
                      id="theme-dropdown-menu"
                      role="listbox"
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowDown') {
                          event.preventDefault()
                          setHighlightedThemeId((currentThemeId) =>
                            getNextThemeId(currentThemeId, 1)
                          )
                          return
                        }
                        if (event.key === 'ArrowUp') {
                          event.preventDefault()
                          setHighlightedThemeId((currentThemeId) =>
                            getNextThemeId(currentThemeId, -1)
                          )
                          return
                        }
                        if (event.key === 'Home') {
                          event.preventDefault()
                          setHighlightedThemeId(themeOptionIds[0])
                          return
                        }
                        if (event.key === 'End') {
                          event.preventDefault()
                          setHighlightedThemeId(themeOptionIds[themeOptionIds.length - 1])
                          return
                        }
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          selectTheme(highlightedThemeId)
                        }
                      }}
                    >
                      {TERMINAL_THEME_OPTIONS.map((themeOption) => {
                        const isSelected = themeOption.id === terminalThemeId
                        const isHighlighted = themeOption.id === highlightedThemeId
                        const optionId = `theme-option-${themeOption.id}`

                        return (
                          <li key={themeOption.id}>
                            <button
                              id={optionId}
                              aria-selected={isSelected}
                              className="theme-dropdown__option"
                              role="option"
                              tabIndex={isHighlighted ? 0 : -1}
                              type="button"
                              ref={(element) => {
                                optionRefs.current[themeOption.id] = element
                              }}
                              onMouseEnter={() => setHighlightedThemeId(themeOption.id)}
                              onClick={() => selectTheme(themeOption.id)}
                            >
                              <span>{themeOption.label}</span>
                              {isSelected ? <small>Active</small> : null}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="configs-settings-group" aria-labelledby="configs-code-editor-title">
            <h2 id="configs-code-editor-title">Code editor</h2>

            <div className="configs-setting-row">
              <div className="configs-setting-copy">
                <h3>External editor</h3>
                <p>
                  Code files from terminal changes open in this editor. Markdown files still open in
                  Pixel Vaults when they belong to a configured vault.
                </p>
              </div>

              <div className="configs-setting-control">
                <strong className="configs-setting-current">{selectedEditorLabel}</strong>
                <div className="code-editor-options" role="group" aria-label="External code editor">
                  {CODE_EDITOR_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      aria-pressed={option.id === codeEditorSettings.preferredEditor}
                      type="button"
                      onClick={() =>
                        onChangeCodeEditorSettings({
                          preferredEditor: option.id
                        })
                      }
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="configs-setting-row">
              <div className="configs-setting-copy">
                <h3>Command availability</h3>
                <p>Check whether the selected editor command is available in this environment.</p>
              </div>

              <div className="configs-setting-control">
                <div className="code-editor-check-row">
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={isCheckingEditor}
                    onClick={() => {
                      void checkEditorCommand()
                    }}
                  >
                    {isCheckingEditor ? 'Checking...' : 'Check command'}
                  </button>
                  {visibleEditorCheckResult ? (
                    <small
                      className={`code-editor-check-status${
                        visibleEditorCheckResult.ok ? ' code-editor-check-status--ok' : ''
                      }`}
                      role="status"
                    >
                      {visibleEditorCheckResult.ok
                        ? `${visibleEditorCheckResult.label} found as ${visibleEditorCheckResult.command}`
                        : `${visibleEditorCheckResult.label} command was not found`}
                    </small>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <section className="configs-settings-group" aria-labelledby="configs-features-title">
            <h2 id="configs-features-title">Experience</h2>

            <div className="configs-setting-row">
              <div className="configs-setting-copy">
                <h3>Completion sound</h3>
                <p>Play a short local sound when a terminal task finishes.</p>
              </div>

              <div className="configs-setting-control">
                <label className="feature-toggle feature-toggle--flat configs-inline-toggle">
                  <input
                    type="checkbox"
                    checked={featureSettings.playSoundsUponFinishing}
                    onChange={(event) =>
                      onChangeFeatureSettings({
                        ...featureSettings,
                        playSoundsUponFinishing: event.currentTarget.checked
                      })
                    }
                  />
                  <span>Play sounds upon finishing</span>
                </label>
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
