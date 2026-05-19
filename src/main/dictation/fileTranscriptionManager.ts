import { spawn } from 'child_process'
import { randomUUID } from 'crypto'
import { mkdir, rm, stat } from 'fs/promises'
import { basename, extname, join } from 'path'
import type { DictationFileTranscriptionResult } from '../../shared/dictation'
import type { DictationBackend } from './dictationBackends'

const AUDIO_NORMALIZATION_TIMEOUT_MS = 20 * 60 * 1000
const SUPPORTED_AUDIO_EXTENSIONS = new Set(['.aac', '.m4a', '.mp3', '.mp4', '.mov', '.wav'])

type MediaCommandResult = {
  code: number
  stderr: string
  stdout: string
}

type MediaCommandRunner = (command: string, args: string[]) => Promise<MediaCommandResult>

type NormalizedAudioFile = {
  path: string
  temporary: boolean
}

type FileTranscriptionManagerOptions = {
  backend: DictationBackend
  getUserDataPath: () => string
  platform?: NodeJS.Platform
  runMediaCommand?: MediaCommandRunner
  now?: () => number
}

export class FileTranscriptionManager {
  private readonly backend: DictationBackend
  private readonly getUserDataPath: () => string
  private readonly now: () => number
  private readonly platform: NodeJS.Platform
  private readonly runMediaCommand: MediaCommandRunner

  constructor({
    backend,
    getUserDataPath,
    now = () => Date.now(),
    platform = process.platform,
    runMediaCommand = runMediaCommandProcess
  }: FileTranscriptionManagerOptions) {
    this.backend = backend
    this.getUserDataPath = getUserDataPath
    this.now = now
    this.platform = platform
    this.runMediaCommand = runMediaCommand
  }

  async transcribe({ filePath }: { filePath: string }): Promise<DictationFileTranscriptionResult> {
    const fileName = basename(filePath)

    try {
      await this.validateInputFile(filePath)
      const backendStatus = this.backend.getStatus()
      if (!backendStatus.ready) {
        throw new Error(backendStatus.message ?? 'Local transcription backend is not ready.')
      }

      const normalizedAudio = await this.normalizeAudio(filePath)
      const startedAt = this.now()

      try {
        const transcript = await this.backend.transcribe({
          audioFilePath: normalizedAudio.path,
          startedAt,
          stoppedAt: this.now()
        })

        return {
          fileName,
          filePath,
          ok: true,
          transcript
        }
      } finally {
        if (normalizedAudio.temporary) {
          await rm(normalizedAudio.path, { force: true })
        }
      }
    } catch (error) {
      return {
        fileName,
        filePath,
        ok: false,
        reason: error instanceof Error ? error.message : 'Could not transcribe the audio file.'
      }
    }
  }

  private async validateInputFile(filePath: string): Promise<void> {
    const extension = extname(filePath).toLowerCase()
    if (!SUPPORTED_AUDIO_EXTENSIONS.has(extension)) {
      throw new Error('Pixel can transcribe .m4a, .mp3, .mp4, .mov, .aac, or .wav files.')
    }

    const inputStat = await stat(filePath)
    if (!inputStat.isFile()) {
      throw new Error('Choose a single audio file to transcribe.')
    }
  }

  private async normalizeAudio(filePath: string): Promise<NormalizedAudioFile> {
    if (extname(filePath).toLowerCase() === '.wav') {
      return {
        path: filePath,
        temporary: false
      }
    }

    const outputDirectory = join(this.getUserDataPath(), 'dictation', 'file-transcriptions')
    await mkdir(outputDirectory, { recursive: true })
    const outputPath = join(outputDirectory, `${Date.now()}-${randomUUID()}.wav`)
    const failures: string[] = []

    for (const command of getNormalizationCommands(this.platform, filePath, outputPath)) {
      try {
        const result = await this.runMediaCommand(command.command, command.args)
        if (result.code === 0) {
          return {
            path: outputPath,
            temporary: true
          }
        }

        failures.push(formatCommandFailure(command.command, result.stderr))
      } catch (error) {
        failures.push(formatCommandError(command.command, error))
      }
    }

    await rm(outputPath, { force: true })
    throw new Error(`Could not convert the audio file to WAV for Parakeet. ${failures.join(' ')}`)
  }
}

function getNormalizationCommands(
  platform: NodeJS.Platform,
  inputPath: string,
  outputPath: string
): Array<{ command: string; args: string[] }> {
  const ffmpegCommand = {
    command: 'ffmpeg',
    args: ['-y', '-i', inputPath, '-ac', '1', '-ar', '16000', '-f', 'wav', outputPath]
  }

  if (platform !== 'darwin') return [ffmpegCommand]

  return [
    {
      command: 'afconvert',
      args: [inputPath, outputPath, '-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1']
    },
    ffmpegCommand
  ]
}

function formatCommandFailure(command: string, stderr: string): string {
  const detail = stderr.trim()
  return detail ? `${command} failed: ${detail}` : `${command} failed.`
}

function formatCommandError(command: string, error: unknown): string {
  if (error instanceof Error) return `${command} failed: ${error.message}`

  return `${command} failed.`
}

function runMediaCommandProcess(command: string, args: string[]): Promise<MediaCommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []
    const timeout = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('Audio conversion timed out.'))
    }, AUDIO_NORMALIZATION_TIMEOUT_MS)

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk))
    child.on('error', (error) => {
      clearTimeout(timeout)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timeout)
      resolve({
        code: code ?? 1,
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        stdout: Buffer.concat(stdoutChunks).toString('utf8')
      })
    })
  })
}
