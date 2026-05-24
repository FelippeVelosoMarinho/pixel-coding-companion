import { createHash } from 'crypto'
import { mkdtemp, readFile, readdir, stat, writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { describe, expect, it, vi } from 'vitest'
import { WHISPER_MEDIUM_MODEL_FILENAME, WHISPER_MEDIUM_MODEL_ID } from '../../shared/dictation'
import { WhisperModelInstaller } from './whisperModelInstaller'

const TEST_URL = 'https://example.test/whisper-medium-q4_1.bin'

describe('WhisperModelInstaller', () => {
  it('downloads, verifies, installs, and manifests Whisper Medium', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-whisper-model-'))
    const modelBytes = Buffer.from('fake whisper model')
    const fetchImpl = vi.fn(async () => createResponse(modelBytes))
    const onChange = vi.fn()
    const installer = new WhisperModelInstaller({
      expectedSha256: sha256(modelBytes),
      fetchImpl,
      getUserDataPath: () => userDataPath,
      onChange,
      sourceUrl: TEST_URL
    })

    const snapshot = await installer.install()
    const installPath = join(userDataPath, 'dictation', 'whisper', WHISPER_MEDIUM_MODEL_FILENAME)
    const manifest = JSON.parse(
      await readFile(
        join(userDataPath, 'dictation', 'whisper', 'pixel-install-manifest.json'),
        'utf8'
      )
    ) as {
      byteSize: number
      modelId: string
      sha256: string
      sourceUrl: string
    }

    expect(fetchImpl).toHaveBeenCalledWith(TEST_URL)
    expect(snapshot).toMatchObject({
      installPath,
      requiredBytesLabel: '~469 MB',
      sourceUrl: TEST_URL,
      status: 'installed',
      totalBytes: modelBytes.byteLength
    })
    expect(onChange).toHaveBeenCalled()
    expect(await readFile(installPath, 'utf8')).toBe('fake whisper model')
    expect(manifest).toMatchObject({
      byteSize: modelBytes.byteLength,
      modelId: WHISPER_MEDIUM_MODEL_ID,
      sha256: sha256(modelBytes),
      sourceUrl: TEST_URL
    })
  })

  it('rejects corrupt downloads and cleans temporary files', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-whisper-model-'))
    const modelBytes = Buffer.from('corrupt model')
    const installer = new WhisperModelInstaller({
      expectedSha256: sha256(Buffer.from('expected model')),
      fetchImpl: vi.fn(async () => createResponse(modelBytes)),
      getUserDataPath: () => userDataPath,
      sourceUrl: TEST_URL
    })

    const snapshot = await installer.install()

    expect(snapshot).toMatchObject({
      message: 'Downloaded Whisper Medium model did not match the expected SHA256.',
      status: 'failed'
    })
    await expect(
      stat(join(userDataPath, 'dictation', 'whisper', WHISPER_MEDIUM_MODEL_FILENAME))
    ).rejects.toThrow()
    await expect(readdir(join(userDataPath, 'dictation'))).resolves.not.toContain(
      `${WHISPER_MEDIUM_MODEL_FILENAME}.tmp`
    )
  })

  it('uses an existing valid manifest without downloading again', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-whisper-model-'))
    const modelBytes = Buffer.from('existing model')
    const installDirectory = join(userDataPath, 'dictation', 'whisper')
    await mkdir(installDirectory, { recursive: true })
    await writeFile(join(installDirectory, WHISPER_MEDIUM_MODEL_FILENAME), modelBytes)
    await writeFile(
      join(installDirectory, 'pixel-install-manifest.json'),
      `${JSON.stringify(
        {
          byteSize: modelBytes.byteLength,
          installedAt: new Date().toISOString(),
          modelId: WHISPER_MEDIUM_MODEL_ID,
          sha256: sha256(modelBytes),
          sourceUrl: TEST_URL
        },
        null,
        2
      )}\n`,
      'utf8'
    )
    const fetchImpl = vi.fn()
    const installer = new WhisperModelInstaller({
      expectedSha256: sha256(modelBytes),
      fetchImpl,
      getUserDataPath: () => userDataPath,
      sourceUrl: TEST_URL
    })

    expect(installer.getSnapshot()).toMatchObject({
      status: 'installed',
      totalBytes: modelBytes.byteLength
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('reports a failed network download', async () => {
    const userDataPath = await mkdtemp(join(tmpdir(), 'pixel-whisper-model-'))
    const installer = new WhisperModelInstaller({
      expectedSha256: sha256(Buffer.from('model')),
      fetchImpl: vi.fn(async () => new Response(null, { status: 503 })),
      getUserDataPath: () => userDataPath,
      sourceUrl: TEST_URL
    })

    await expect(installer.install()).resolves.toMatchObject({
      message: 'Could not download Whisper Medium model.',
      status: 'failed'
    })
  })
})

function createResponse(body: Buffer): Response {
  return new Response(new Uint8Array(body), {
    headers: {
      'content-length': String(body.byteLength),
      'content-type': 'application/octet-stream'
    },
    status: 200
  })
}

function sha256(value: Buffer): string {
  return createHash('sha256').update(value).digest('hex')
}
