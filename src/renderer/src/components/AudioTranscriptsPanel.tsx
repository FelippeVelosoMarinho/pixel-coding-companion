import { useState } from 'react'

type FileTranscriptionUiState = 'idle' | 'transcribing' | 'done' | 'error'

export function AudioTranscriptsPanel(): React.JSX.Element {
  const [fileTranscriptionState, setFileTranscriptionState] =
    useState<FileTranscriptionUiState>('idle')
  const [fileTranscriptionError, setFileTranscriptionError] = useState<string | null>(null)
  const [fileTranscriptionName, setFileTranscriptionName] = useState<string | null>(null)
  const [fileTranscript, setFileTranscript] = useState<string>('')
  const [fileTranscriptCopied, setFileTranscriptCopied] = useState(false)

  const transcribeAudioFile = async (): Promise<void> => {
    setFileTranscriptionError(null)
    setFileTranscriptCopied(false)

    try {
      const pickedFile = await window.api.dictation.pickTranscriptionAudioFile()
      if (pickedFile.canceled) return

      setFileTranscriptionName(pickedFile.fileName)
      setFileTranscript('')
      setFileTranscriptionState('transcribing')

      const result = await window.api.dictation.transcribeAudioFile({
        filePath: pickedFile.filePath
      })

      if (!result.ok) {
        setFileTranscriptionError(result.reason)
        setFileTranscriptionState('error')
        return
      }

      setFileTranscriptionName(result.fileName)
      setFileTranscript(result.transcript.text)
      setFileTranscriptionState('done')
    } catch (error) {
      setFileTranscriptionError(
        error instanceof Error ? error.message : 'Could not transcribe the audio file.'
      )
      setFileTranscriptionState('error')
    }
  }

  const copyFileTranscript = (): void => {
    if (!fileTranscript) return

    window.api.clipboard.writeText(fileTranscript)
    setFileTranscriptCopied(true)
  }

  return (
    <section className="audio-transcripts-panel" aria-label="Audio transcripts">
      <header className="audio-transcripts-panel__header">
        <div>
          <h1>Audio Transcripts</h1>
          <p>Local file transcription.</p>
        </div>
        <small
          className={`dictation-config__pill dictation-config__pill--${fileTranscriptionState}`}
          role="status"
        >
          {fileTranscriptionState}
        </small>
      </header>

      <div className="audio-transcripts-panel__surface">
        <div className="audio-transcripts-panel__controls">
          <div className="audio-transcripts-panel__meta">
            {fileTranscriptionName ? (
              <small className="dictation-config__notice">{fileTranscriptionName}</small>
            ) : (
              <small>Choose an M4A, MP4, MP3, MOV, AAC, or WAV file.</small>
            )}
            {fileTranscriptionError ? (
              <small className="dictation-config__error" role="alert">
                {fileTranscriptionError}
              </small>
            ) : null}
          </div>

          <div className="dictation-config__actions">
            <button
              className="primary-button"
              type="button"
              disabled={fileTranscriptionState === 'transcribing'}
              onClick={() => void transcribeAudioFile()}
            >
              {fileTranscriptionState === 'transcribing' ? 'Transcribing...' : 'Choose audio'}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={!fileTranscript}
              onClick={copyFileTranscript}
            >
              {fileTranscriptCopied ? 'Copied' : 'Copy transcript'}
            </button>
          </div>
        </div>

        {fileTranscript ? (
          <textarea
            readOnly
            aria-label="Audio file transcript"
            className="dictation-file-transcript"
            value={fileTranscript}
          />
        ) : (
          <div className="audio-transcripts-panel__empty">Transcript text will appear here.</div>
        )}
      </div>
    </section>
  )
}
