import { mkdtemp, readFile, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { describe, expect, it, vi } from 'vitest'
import type { DictationBackend } from './dictationBackends'
import { FileTranscriptionManager } from './fileTranscriptionManager'

function createReadyBackend(
  transcribe: DictationBackend['transcribe'] = vi.fn(async () => ({
    backend: 'mock' as const,
    durationMs: 500,
    text: 'file transcript'
  }))
): DictationBackend {
  return {
    id: 'mock',
    getStatus: () => ({
      available: true,
      id: 'mock',
      label: 'Mock local backend',
      ready: true,
      status: 'ready'
    }),
    transcribe
  }
}

describe('FileTranscriptionManager', () => {
  it('converts an m4a file to wav before transcribing it', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-file-transcription-'))
    const inputPath = join(userDataPath, 'meeting.m4a')
    let normalizedAudioPath = ''
    await writeFile(inputPath, Buffer.from('fake m4a'))

    const transcribe = vi.fn(async ({ audioFilePath }) => {
      if (!audioFilePath) throw new Error('Missing normalized audio path.')
      normalizedAudioPath = audioFilePath
      const normalizedAudio = await readFile(audioFilePath)
      expect(normalizedAudio.toString('utf8')).toBe('fake wav')

      return {
        backend: 'mock' as const,
        durationMs: 500,
        text: 'converted transcript'
      }
    })
    const runMediaCommand = vi.fn(async (_command: string, args: string[]) => {
      await writeFile(args[1], Buffer.from('fake wav'))

      return {
        code: 0,
        stderr: '',
        stdout: ''
      }
    })
    const manager = new FileTranscriptionManager({
      backend: createReadyBackend(transcribe),
      getUserDataPath: () => userDataPath,
      platform: 'darwin',
      runMediaCommand
    })

    const result = await manager.transcribe({ filePath: inputPath })

    expect(result).toMatchObject({
      fileName: 'meeting.m4a',
      filePath: inputPath,
      ok: true,
      transcript: {
        text: 'converted transcript'
      }
    })
    expect(runMediaCommand).toHaveBeenCalledWith(
      'afconvert',
      expect.arrayContaining([inputPath, expect.stringMatching(/\.wav$/)])
    )
    expect(transcribe).toHaveBeenCalledWith(
      expect.objectContaining({
        audioFilePath: normalizedAudioPath
      })
    )
    await expect(stat(normalizedAudioPath)).rejects.toThrow()
  })

  it('falls back to ffmpeg when afconvert is unavailable on macOS', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-file-transcription-'))
    const inputPath = join(userDataPath, 'call.m4a')
    await writeFile(inputPath, Buffer.from('fake m4a'))

    const runMediaCommand = vi.fn(async (command: string, args: string[]) => {
      if (command === 'afconvert') throw new Error('spawn afconvert ENOENT')

      await writeFile(args.at(-1) ?? '', Buffer.from('fake wav'))

      return {
        code: 0,
        stderr: '',
        stdout: ''
      }
    })
    const manager = new FileTranscriptionManager({
      backend: createReadyBackend(),
      getUserDataPath: () => userDataPath,
      platform: 'darwin',
      runMediaCommand
    })

    const result = await manager.transcribe({ filePath: inputPath })

    expect(result.ok).toBe(true)
    expect(runMediaCommand).toHaveBeenNthCalledWith(1, 'afconvert', expect.any(Array))
    expect(runMediaCommand).toHaveBeenNthCalledWith(2, 'ffmpeg', expect.any(Array))
  })

  it('returns an actionable error when the backend is not ready', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-file-transcription-'))
    const inputPath = join(userDataPath, 'meeting.m4a')
    await writeFile(inputPath, Buffer.from('fake m4a'))

    const manager = new FileTranscriptionManager({
      backend: {
        id: 'mock',
        getStatus: () => ({
          available: true,
          id: 'mock',
          label: 'Mock local backend',
          message: 'Download Parakeet before transcribing files.',
          ready: false,
          status: 'not_installed'
        }),
        transcribe: vi.fn()
      },
      getUserDataPath: () => userDataPath
    })

    const result = await manager.transcribe({ filePath: inputPath })

    expect(result).toEqual({
      fileName: 'meeting.m4a',
      filePath: inputPath,
      ok: false,
      reason: 'Download Parakeet before transcribing files.'
    })
  })

  it('rejects unsupported file types before running conversion', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-file-transcription-'))
    const inputPath = join(userDataPath, 'notes.txt')
    const runMediaCommand = vi.fn()
    await writeFile(inputPath, 'not audio')

    const manager = new FileTranscriptionManager({
      backend: createReadyBackend(),
      getUserDataPath: () => userDataPath,
      runMediaCommand
    })

    const result = await manager.transcribe({ filePath: inputPath })

    if (result.ok) throw new Error('Expected unsupported audio file to fail.')

    expect(result.reason).toContain('.m4a')
    expect(runMediaCommand).not.toHaveBeenCalled()
  })
})
