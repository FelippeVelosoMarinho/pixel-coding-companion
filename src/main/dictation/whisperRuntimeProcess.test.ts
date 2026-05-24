import { mkdtemp, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { describe, expect, it } from 'vitest'
import { WhisperRuntimeProcess } from './whisperRuntimeProcess'

describe('WhisperRuntimeProcess', () => {
  it('resolves availability from the runtime script path', async () => {
    const scriptPath = await writeRuntimeScript('process.stdin.resume()')
    const runtime = new WhisperRuntimeProcess({
      nodePath: process.execPath,
      runtimeScriptPath: scriptPath
    })

    expect(runtime.isAvailable()).toBe(true)
    await runtime.shutdown()
  })

  it('sends configure, load, and transcribe requests over newline JSON', async () => {
    const scriptPath = await writeRuntimeScript(`
      const readline = require('node:readline')
      const reader = readline.createInterface({ input: process.stdin, terminal: false })
      reader.on('line', (line) => {
        const request = JSON.parse(line)
        if (request.type === 'transcribe') {
          process.stdout.write(JSON.stringify({
            id: request.id,
            ok: true,
            text: 'hello from whisper',
            language: 'en',
            durationMs: 42,
            accelerator: 'gpu',
            gpuDevice: 0
          }) + '\\n')
          return
        }
        process.stdout.write(JSON.stringify({ id: request.id, ok: true }) + '\\n')
        if (request.type === 'shutdown') process.exit(0)
      })
    `)
    const runtime = new WhisperRuntimeProcess({
      nodePath: process.execPath,
      runtimeScriptPath: scriptPath
    })

    await runtime.configure({ accelerator: 'gpu', gpuDevice: -1 })
    await runtime.load({ modelPath: '/tmp/model.bin' })
    await expect(
      runtime.transcribe({
        audioFilePath: '/tmp/audio.wav',
        language: 'auto'
      })
    ).resolves.toEqual({
      accelerator: 'gpu',
      durationMs: 42,
      gpuDevice: 0,
      language: 'en',
      text: 'hello from whisper'
    })
    await runtime.shutdown()
  })

  it('rejects and restarts after protocol timeout', async () => {
    const scriptPath = await writeRuntimeScript('process.stdin.resume()')
    const runtime = new WhisperRuntimeProcess({
      nodePath: process.execPath,
      protocolTimeoutMs: 30,
      runtimeScriptPath: scriptPath
    })

    await expect(runtime.load({ modelPath: '/tmp/model.bin' })).rejects.toThrow(
      'Whisper runtime timed out during load.'
    )
    expect(runtime.isAvailable()).toBe(true)
  })

  it('rejects pending requests on non-zero process exit', async () => {
    const scriptPath = await writeRuntimeScript(`
      process.stdin.once('data', () => {
        process.stderr.write('native load failed')
        process.exit(2)
      })
    `)
    const runtime = new WhisperRuntimeProcess({
      nodePath: process.execPath,
      runtimeScriptPath: scriptPath
    })

    await expect(runtime.load({ modelPath: '/tmp/model.bin' })).rejects.toThrow(
      'Whisper runtime exited with code 2. native load failed'
    )
  })

  it('rejects invalid JSON responses', async () => {
    const scriptPath = await writeRuntimeScript(`
      process.stdin.once('data', () => {
        process.stdout.write('not json\\n')
      })
    `)
    const runtime = new WhisperRuntimeProcess({
      nodePath: process.execPath,
      runtimeScriptPath: scriptPath
    })

    await expect(runtime.load({ modelPath: '/tmp/model.bin' })).rejects.toThrow(
      'Whisper runtime returned invalid JSON.'
    )
  })

  it('restarts on the next request after a crash', async () => {
    const statePath = join(await mkdtemp(join(tmpdir(), 'pixel-whisper-runtime-state-')), 'state')
    const scriptPath = await writeRuntimeScript(`
      const readline = require('node:readline')
      const fs = require('node:fs')
      const statePath = ${JSON.stringify(statePath)}
      const reader = readline.createInterface({ input: process.stdin, terminal: false })
      reader.on('line', (line) => {
        const request = JSON.parse(line)
        if (!fs.existsSync(statePath)) {
          fs.writeFileSync(statePath, 'crashed')
          process.stderr.write('first run crashed')
          process.exit(3)
        }
        process.stdout.write(JSON.stringify({ id: request.id, ok: true }) + '\\n')
        if (request.type === 'shutdown') process.exit(0)
      })
    `)
    const runtime = new WhisperRuntimeProcess({
      nodePath: process.execPath,
      runtimeScriptPath: scriptPath
    })

    await expect(runtime.load({ modelPath: '/tmp/model.bin' })).rejects.toThrow(
      'Whisper runtime exited with code 3. first run crashed'
    )
    await expect(runtime.load({ modelPath: '/tmp/model.bin' })).resolves.toBeUndefined()
    await expect(readFile(statePath, 'utf8')).resolves.toBe('crashed')
    await runtime.shutdown()
  })
})

async function writeRuntimeScript(contents: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'pixel-whisper-runtime-'))
  const scriptPath = join(directory, 'runtime.cjs')
  await writeFile(scriptPath, contents, 'utf8')

  return scriptPath
}
