import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DictationHistoryEntry, DictationStatsSnapshot } from '../../../shared/dictation'
import { DictationWorkspacePanel } from './DictationWorkspacePanel'

afterEach(cleanup)

const entry: DictationHistoryEntry = {
  backend: 'macos-parakeet-coreml',
  characterCount: 18,
  createdAt: '2026-05-13T12:00:00.000Z',
  durationMs: 1400,
  estimatedKeystrokesAvoided: 18,
  id: 'transcript-1',
  text: 'copy this sentence',
  wordCount: 3
}

const stats: DictationStatsSnapshot = {
  audioStorageBytes: 0,
  averageWordsPerTranscript: 3,
  estimatedKeystrokesAvoided: 48,
  totalDurationMs: 4200,
  totalTranscripts: 2,
  totalWordsDictated: 8,
  updatedAt: '2026-05-13T12:00:00.000Z',
  wordsDictatedToday: 5
}

function renderDictationWorkspacePanel(): ReturnType<typeof render> {
  return render(
    <DictationWorkspacePanel
      entries={[entry]}
      query=""
      stats={stats}
      onChangeQuery={vi.fn()}
      onClearHistory={vi.fn()}
      onCopyEntry={vi.fn()}
      onDeleteEntry={vi.fn()}
    />
  )
}

describe('DictationWorkspacePanel', () => {
  it('shows history by default', () => {
    renderDictationWorkspacePanel()

    expect(screen.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'Dictation History' })).toBeInTheDocument()
    expect(screen.getByText('copy this sentence')).toBeInTheDocument()
  })

  it('switches to audio transcripts from the microphone workspace', () => {
    renderDictationWorkspacePanel()

    fireEvent.click(screen.getByRole('tab', { name: 'Audio transcripts' }))

    expect(screen.getByRole('tab', { name: 'Audio transcripts' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(screen.getByRole('heading', { name: 'Audio Transcripts' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose audio' })).toBeInTheDocument()
  })
})
