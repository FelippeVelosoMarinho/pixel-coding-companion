import { createHash } from 'crypto'
import { createReadStream, createWriteStream, existsSync, readFileSync, statSync } from 'fs'
import { mkdir, rename, rm, stat, writeFile } from 'fs/promises'
import { once } from 'events'
import { dirname, join } from 'path'
import {
  WHISPER_MEDIUM_MODEL_DOWNLOAD_SIZE_LABEL,
  WHISPER_MEDIUM_MODEL_FILENAME,
  WHISPER_MEDIUM_MODEL_ID,
  WHISPER_MEDIUM_MODEL_SHA256,
  WHISPER_MEDIUM_MODEL_URL,
  type DictationModelInstallSnapshot
} from '../../shared/dictation'

const MODEL_MANIFEST_FILE = 'pixel-install-manifest.json'
const DOWNLOAD_PROGRESS_EMIT_INTERVAL_MS = 150

type WhisperModelManifest = {
  byteSize: number
  installedAt: string
  modelId: string
  sha256: string
  sourceUrl: string
}

type WhisperModelInstallerOptions = {
  expectedSha256?: string
  fetchImpl?: typeof fetch
  getUserDataPath: () => string
  onChange?: () => void
  sourceUrl?: string
}

export class WhisperModelInstaller {
  private readonly fetchImpl: typeof fetch
  private readonly expectedSha256: string
  private readonly sourceUrl: string
  private installPromise: Promise<DictationModelInstallSnapshot> | null = null
  private snapshot: DictationModelInstallSnapshot | null = null

  constructor(private readonly options: WhisperModelInstallerOptions) {
    this.expectedSha256 = options.expectedSha256 ?? WHISPER_MEDIUM_MODEL_SHA256
    this.fetchImpl = options.fetchImpl ?? fetch
    this.sourceUrl = options.sourceUrl ?? WHISPER_MEDIUM_MODEL_URL
  }

  getInstallPath(): string {
    return join(
      this.options.getUserDataPath(),
      'dictation',
      'whisper',
      WHISPER_MEDIUM_MODEL_FILENAME
    )
  }

  getSnapshot(): DictationModelInstallSnapshot {
    if (this.snapshot?.status === 'checking' || this.snapshot?.status === 'downloading') {
      return this.snapshot
    }

    const manifest = this.readInstalledManifest()
    if (manifest && this.isManifestComplete(manifest)) {
      return this.createSnapshot({
        downloadedBytes: manifest.byteSize,
        installPath: this.getInstallPath(),
        percent: 100,
        status: 'installed',
        totalBytes: manifest.byteSize
      })
    }

    if (this.snapshot?.status === 'failed') return this.snapshot

    return this.createSnapshot({
      downloadedBytes: 0,
      installPath: this.getInstallPath(),
      percent: 0,
      status: 'not_installed',
      totalBytes: 0
    })
  }

  async install(): Promise<DictationModelInstallSnapshot> {
    if (this.installPromise) return this.installPromise

    this.installPromise = this.runInstall().finally(() => {
      this.installPromise = null
    })

    return this.installPromise
  }

  private async runInstall(): Promise<DictationModelInstallSnapshot> {
    const installPath = this.getInstallPath()
    const installDirectory = dirname(installPath)
    const dictationDirectory = join(this.options.getUserDataPath(), 'dictation')
    const temporaryRoot = join(dictationDirectory, `${WHISPER_MEDIUM_MODEL_FILENAME}.tmp`)
    const temporaryModelPath = join(temporaryRoot, WHISPER_MEDIUM_MODEL_FILENAME)
    const stagedInstallDirectory = join(temporaryRoot, 'installed')
    const stagedInstallPath = join(stagedInstallDirectory, WHISPER_MEDIUM_MODEL_FILENAME)

    try {
      this.updateSnapshot({
        downloadedBytes: 0,
        installPath,
        message: 'Checking required Whisper Medium model...',
        percent: 0,
        status: 'checking',
        totalBytes: 0
      })

      await rm(temporaryRoot, { force: true, recursive: true })
      const totalBytes = await this.downloadModel(temporaryModelPath)
      const sha256 = await hashFile(temporaryModelPath)
      if (sha256 !== this.expectedSha256) {
        throw new Error('Downloaded Whisper Medium model did not match the expected SHA256.')
      }

      await mkdir(stagedInstallDirectory, { recursive: true })
      await rename(temporaryModelPath, stagedInstallPath)
      await this.writeManifest(totalBytes, stagedInstallDirectory)
      await mkdir(dirname(installDirectory), { recursive: true })
      await rm(installDirectory, { force: true, recursive: true })
      await rename(stagedInstallDirectory, installDirectory)

      this.updateSnapshot({
        downloadedBytes: totalBytes,
        installPath,
        message: 'Whisper Medium model installed locally.',
        percent: 100,
        status: 'installed',
        totalBytes
      })
    } catch (error) {
      this.updateSnapshot({
        downloadedBytes: this.snapshot?.downloadedBytes ?? 0,
        installPath,
        message: error instanceof Error ? error.message : 'Could not install Whisper Medium model.',
        percent: this.snapshot?.percent ?? 0,
        status: 'failed',
        totalBytes: this.snapshot?.totalBytes ?? 0
      })
    } finally {
      await rm(temporaryRoot, { force: true, recursive: true })
    }

    return this.getSnapshot()
  }

  private async downloadModel(targetPath: string): Promise<number> {
    await mkdir(dirname(targetPath), { recursive: true })
    await rm(targetPath, { force: true })

    const response = await this.fetchImpl(this.sourceUrl)
    if (!response.ok || !response.body) {
      throw new Error('Could not download Whisper Medium model.')
    }

    const totalBytes = Number.parseInt(response.headers.get('content-length') ?? '', 10)
    const expectedBytes = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : 0
    const writer = createWriteStream(targetPath, { flags: 'w' })
    const reader = response.body.getReader()
    let downloadedBytes = 0
    let lastEmitAt = 0

    try {
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break

        const value = chunk.value
        downloadedBytes += value.byteLength
        if (!writer.write(Buffer.from(value))) {
          await once(writer, 'drain')
        }

        const now = Date.now()
        if (now - lastEmitAt >= DOWNLOAD_PROGRESS_EMIT_INTERVAL_MS) {
          lastEmitAt = now
          this.updateSnapshot({
            currentFile: WHISPER_MEDIUM_MODEL_FILENAME,
            downloadedBytes,
            installPath: this.getInstallPath(),
            message: 'Downloading Whisper Medium model...',
            percent: getPercent(downloadedBytes, expectedBytes),
            status: 'downloading',
            totalBytes: expectedBytes
          })
        }
      }

      writer.end()
      await once(writer, 'finish')
    } catch (error) {
      writer.destroy()
      await rm(targetPath, { force: true })
      throw error
    }

    if (expectedBytes > 0 && downloadedBytes !== expectedBytes) {
      throw new Error('Downloaded Whisper Medium model size did not match the expected size.')
    }

    return expectedBytes > 0 ? expectedBytes : downloadedBytes
  }

  private readInstalledManifest(): WhisperModelManifest | null {
    const manifestPath = join(dirname(this.getInstallPath()), MODEL_MANIFEST_FILE)
    if (!existsSync(manifestPath)) return null

    try {
      return JSON.parse(readFileSync(manifestPath, 'utf8')) as WhisperModelManifest
    } catch {
      return null
    }
  }

  private isManifestComplete(manifest: WhisperModelManifest): boolean {
    if (manifest.modelId !== WHISPER_MEDIUM_MODEL_ID) return false
    if (manifest.sourceUrl !== this.sourceUrl) return false
    if (manifest.sha256 !== this.expectedSha256) return false

    const installPath = this.getInstallPath()
    try {
      const fileStats = statSync(installPath)
      return fileStats.isFile() && fileStats.size === manifest.byteSize
    } catch {
      return false
    }
  }

  private createSnapshot(
    snapshot: Omit<DictationModelInstallSnapshot, 'requiredBytesLabel' | 'sourceUrl'>
  ): DictationModelInstallSnapshot {
    return {
      requiredBytesLabel: WHISPER_MEDIUM_MODEL_DOWNLOAD_SIZE_LABEL,
      sourceUrl: this.sourceUrl,
      ...snapshot
    }
  }

  private updateSnapshot(
    snapshot: Omit<DictationModelInstallSnapshot, 'requiredBytesLabel' | 'sourceUrl'>
  ): void {
    this.snapshot = this.createSnapshot(snapshot)
    this.options.onChange?.()
  }

  private async writeManifest(byteSize: number, installDirectory: string): Promise<void> {
    const manifest: WhisperModelManifest = {
      byteSize,
      installedAt: new Date().toISOString(),
      modelId: WHISPER_MEDIUM_MODEL_ID,
      sha256: this.expectedSha256,
      sourceUrl: this.sourceUrl
    }

    await writeFile(
      join(installDirectory, MODEL_MANIFEST_FILE),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8'
    )
  }
}

async function hashFile(filePath: string): Promise<string> {
  await stat(filePath)

  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)

    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

function getPercent(downloadedBytes: number, totalBytes: number): number {
  if (totalBytes <= 0) return 0

  return Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
}
