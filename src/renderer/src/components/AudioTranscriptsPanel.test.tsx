import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AudioTranscriptsPanel } from './AudioTranscriptsPanel'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function stubFileTranscriptionApi({
  transcript = 'transcribed from file',
  transcribeOk = true
}: {
  transcript?: string
  transcribeOk?: boolean
} = {}): {
  pickTranscriptionAudioFile: ReturnType<typeof vi.fn>
  transcribeAudioFile: ReturnType<typeof vi.fn>
  writeText: ReturnType<typeof vi.fn>
} {
  const pickTranscriptionAudioFile = vi.fn().mockResolvedValue({
    canceled: false,
    fileName: 'meeting.m4a',
    filePath: '/tmp/meeting.m4a'
  })
  const transcribeAudioFile = vi.fn().mockResolvedValue(
    transcribeOk
      ? {
          fileName: 'meeting.m4a',
          filePath: '/tmp/meeting.m4a',
          ok: true,
          transcript: {
            backend: 'mock',
            durationMs: 1000,
            text: transcript
          }
        }
      : {
          fileName: 'meeting.m4a',
          filePath: '/tmp/meeting.m4a',
          ok: false,
          reason: 'Could not convert audio.'
        }
  )
  const writeText = vi.fn()

  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      clipboard: {
        writeText
      },
      dictation: {
        pickTranscriptionAudioFile,
        transcribeAudioFile
      }
    } as unknown as Window['api']
  })

  return {
    pickTranscriptionAudioFile,
    transcribeAudioFile,
    writeText
  }
}

describe('AudioTranscriptsPanel', () => {
  it('transcribes a picked audio file and copies the transcript', async () => {
    const { pickTranscriptionAudioFile, transcribeAudioFile, writeText } =
      stubFileTranscriptionApi()

    render(<AudioTranscriptsPanel />)

    fireEvent.click(screen.getByRole('button', { name: 'Choose audio' }))

    const transcript = await screen.findByRole('textbox', { name: 'Audio file transcript' })
    expect(transcript).toHaveValue('transcribed from file')
    expect(pickTranscriptionAudioFile).toHaveBeenCalledOnce()
    expect(transcribeAudioFile).toHaveBeenCalledWith({
      filePath: '/tmp/meeting.m4a'
    })

    fireEvent.click(screen.getByRole('button', { name: 'Copy transcript' }))

    expect(writeText).toHaveBeenCalledWith('transcribed from file')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })

  it('shows audio file transcription errors', async () => {
    stubFileTranscriptionApi({ transcribeOk: false })

    render(<AudioTranscriptsPanel />)

    fireEvent.click(screen.getByRole('button', { name: 'Choose audio' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not convert audio.')
  })
})
