import { useState } from 'react'
import type { DictationHistoryEntry, DictationStatsSnapshot } from '../../../shared/dictation'
import { AudioTranscriptsPanel } from './AudioTranscriptsPanel'
import { DictationHistoryPanel } from './DictationHistoryPanel'

type DictationWorkspaceTabId = 'history' | 'audio-transcripts'

type DictationWorkspacePanelProps = {
  entries: DictationHistoryEntry[]
  query: string
  stats: DictationStatsSnapshot | null
  onChangeQuery: (query: string) => void
  onClearHistory: () => void
  onCopyEntry: (entry: DictationHistoryEntry) => void
  onDeleteEntry: (entry: DictationHistoryEntry) => void
}

export function DictationWorkspacePanel({
  entries,
  query,
  stats,
  onChangeQuery,
  onClearHistory,
  onCopyEntry,
  onDeleteEntry
}: DictationWorkspacePanelProps): React.JSX.Element {
  const [activeTabId, setActiveTabId] = useState<DictationWorkspaceTabId>('history')

  return (
    <section className="dictation-workspace-panel" aria-label="Dictation">
      <header className="dictation-workspace-panel__header">
        <div>
          <h1>Dictation</h1>
          <p>Local voice transcripts.</p>
        </div>
        <div className="dictation-workspace-tabs" role="tablist" aria-label="Dictation sections">
          <button
            id="dictation-history-tab"
            role="tab"
            type="button"
            aria-controls="dictation-history-panel"
            aria-selected={activeTabId === 'history'}
            onClick={() => setActiveTabId('history')}
          >
            History
          </button>
          <button
            id="dictation-audio-transcripts-tab"
            role="tab"
            type="button"
            aria-controls="dictation-audio-transcripts-panel"
            aria-selected={activeTabId === 'audio-transcripts'}
            onClick={() => setActiveTabId('audio-transcripts')}
          >
            Audio transcripts
          </button>
        </div>
      </header>

      <div
        id="dictation-history-panel"
        role="tabpanel"
        aria-labelledby="dictation-history-tab"
        hidden={activeTabId !== 'history'}
        className="dictation-workspace-panel__tab"
      >
        <DictationHistoryPanel
          entries={entries}
          query={query}
          stats={stats}
          onChangeQuery={onChangeQuery}
          onClearHistory={onClearHistory}
          onCopyEntry={onCopyEntry}
          onDeleteEntry={onDeleteEntry}
        />
      </div>

      <div
        id="dictation-audio-transcripts-panel"
        role="tabpanel"
        aria-labelledby="dictation-audio-transcripts-tab"
        hidden={activeTabId !== 'audio-transcripts'}
        className="dictation-workspace-panel__tab"
      >
        <AudioTranscriptsPanel />
      </div>
    </section>
  )
}
