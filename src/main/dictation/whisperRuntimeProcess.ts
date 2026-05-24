import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'

export type WhisperAccelerator = 'auto' | 'cpu' | 'gpu'

export type WhisperRuntimeConfigureRequest = {
  accelerator: WhisperAccelerator
  gpuDevice: number
}

export type WhisperRuntimeTranscriptionResult = {
  accelerator: WhisperAccelerator
  durationMs: number
  gpuDevice: number
  language?: string
  text: string
}

export type WhisperRuntimeGpuDevice = {
  id: number
  name: string
}

type WhisperRuntimeProcessOptions = {
  getAppPath?: () => string
  getResourcesPath?: () => string
  nodePath?: string
  protocolTimeoutMs?: number
  runtimeScriptPath?: string
  startupTimeoutMs?: number
}

type RuntimeRequest =
  | ({ type: 'configure' } & WhisperRuntimeConfigureRequest)
  | { type: 'load'; modelPath: string }
  | {
      audioFilePath: string
      initialPrompt?: string | null
      language?: string
      translate?: boolean
      type: 'transcribe'
    }
  | { type: 'list_gpu_devices' }
  | { type: 'shutdown' }
  | { type: 'unload' }

type RuntimeSuccessResponse = {
  accelerator?: WhisperAccelerator
  devices?: WhisperRuntimeGpuDevice[]
  durationMs?: number
  gpuDevice?: number
  language?: string
  ok: true
  text?: string
}

type RuntimeErrorResponse = {
  code?: string
  error: string
  ok: false
}

type PendingRequest = {
  reject: (error: Error) => void
  resolve: (response: RuntimeSuccessResponse) => void
  timeout: NodeJS.Timeout
}

const DEFAULT_STARTUP_TIMEOUT_MS = 10_000
const DEFAULT_PROTOCOL_TIMEOUT_MS = 120_000
const STDERR_LIMIT_BYTES = 16_000

export class WhisperRuntimeProcess {
  private readonly getAppPath: () => string
  private readonly getResourcesPath: () => string
  private readonly nodePath: string
  private readonly protocolTimeoutMs: number
  private readonly runtimeScriptPath?: string
  private readonly startupTimeoutMs: number
  private child: ChildProcessWithoutNullStreams | null = null
  private nextRequestId = 1
  private pendingRequests = new Map<string, PendingRequest>()
  private stderrBuffer = ''
  private stdoutBuffer = ''
  private unavailableReason: string | null = null

  constructor({
    getAppPath = () => process.cwd(),
    getResourcesPath = () => process.resourcesPath ?? process.cwd(),
    nodePath = process.execPath,
    protocolTimeoutMs = DEFAULT_PROTOCOL_TIMEOUT_MS,
    runtimeScriptPath,
    startupTimeoutMs = DEFAULT_STARTUP_TIMEOUT_MS
  }: WhisperRuntimeProcessOptions = {}) {
    this.getAppPath = getAppPath
    this.getResourcesPath = getResourcesPath
    this.nodePath = nodePath
    this.protocolTimeoutMs = protocolTimeoutMs
    this.runtimeScriptPath = runtimeScriptPath
    this.startupTimeoutMs = startupTimeoutMs
  }

  isAvailable(): boolean {
    return Boolean(this.resolveRuntimeScriptPath())
  }

  getUnavailableReason(): string | null {
    if (this.unavailableReason) return this.unavailableReason
    if (!this.resolveRuntimeScriptPath()) return 'Whisper runtime script is missing.'

    return null
  }

  configure(request: WhisperRuntimeConfigureRequest): Promise<void> {
    return this.send({ type: 'configure', ...request }).then(() => undefined)
  }

  load({ modelPath }: { modelPath: string }): Promise<void> {
    return this.send({ modelPath, type: 'load' }).then(() => undefined)
  }

  async transcribe(input: {
    audioFilePath: string
    initialPrompt?: string | null
    language?: string
    translate?: boolean
  }): Promise<WhisperRuntimeTranscriptionResult> {
    const response = await this.send({
      audioFilePath: input.audioFilePath,
      initialPrompt: input.initialPrompt ?? null,
      language: input.language ?? 'auto',
      translate: input.translate ?? false,
      type: 'transcribe'
    })

    if (typeof response.text !== 'string' || response.text.trim().length === 0) {
      throw new Error('Whisper runtime returned an empty transcript.')
    }

    return {
      accelerator: response.accelerator ?? 'gpu',
      durationMs: response.durationMs ?? 0,
      gpuDevice: response.gpuDevice ?? -1,
      language: response.language,
      text: response.text
    }
  }

  async listGpuDevices(): Promise<WhisperRuntimeGpuDevice[]> {
    const response = await this.send({ type: 'list_gpu_devices' })

    return response.devices ?? []
  }

  unload(): Promise<void> {
    return this.send({ type: 'unload' }).then(() => undefined)
  }

  async shutdown(): Promise<void> {
    if (!this.child) return

    try {
      await this.send({ type: 'shutdown' })
    } finally {
      this.stopChild()
    }
  }

  private send(request: RuntimeRequest): Promise<RuntimeSuccessResponse> {
    const child = this.ensureChild()
    const id = String(this.nextRequestId++)
    const payload = `${JSON.stringify({ id, ...request })}\n`

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id)
        this.markUnavailable(`Whisper runtime timed out during ${request.type}.`)
        this.stopChild()
        reject(new Error(`Whisper runtime timed out during ${request.type}.`))
      }, this.protocolTimeoutMs)
      timeout.unref?.()

      this.pendingRequests.set(id, {
        reject,
        resolve,
        timeout
      })

      child.stdin.write(payload, (error) => {
        if (!error) return

        clearTimeout(timeout)
        this.pendingRequests.delete(id)
        reject(error)
      })
    })
  }

  private ensureChild(): ChildProcessWithoutNullStreams {
    if (this.child && !this.child.killed) return this.child

    this.unavailableReason = null
    this.stderrBuffer = ''
    this.stdoutBuffer = ''
    const runtimeScriptPath = this.resolveRuntimeScriptPath()
    if (!runtimeScriptPath) {
      throw new Error('Whisper runtime script is missing.')
    }

    const child = spawn(this.nodePath, [runtimeScriptPath], {
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1'
      },
      stdio: ['pipe', 'pipe', 'pipe']
    })
    this.child = child

    const startupTimeout = setTimeout(() => {
      if (this.child !== child) return
      this.markUnavailable('Whisper runtime did not start in time.')
      this.stopChild()
    }, this.startupTimeoutMs)
    startupTimeout.unref?.()

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => this.handleStdout(chunk))
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => this.appendStderr(chunk))
    child.once('spawn', () => clearTimeout(startupTimeout))
    child.once('error', (error) => {
      clearTimeout(startupTimeout)
      this.markUnavailable(`Whisper runtime failed to start: ${error.message}`)
      this.rejectAllPending(error)
    })
    child.once('exit', (code, signal) => {
      clearTimeout(startupTimeout)
      if (this.child === child) this.child = null
      if (code === 0 && this.pendingRequests.size === 0) return

      const reason = formatExitReason(code, signal, this.stderrBuffer)
      this.markUnavailable(reason)
      this.rejectAllPending(new Error(reason))
    })

    return child
  }

  private handleStdout(chunk: string): void {
    this.stdoutBuffer += chunk

    while (true) {
      const lineEnd = this.stdoutBuffer.indexOf('\n')
      if (lineEnd === -1) return

      const line = this.stdoutBuffer.slice(0, lineEnd).trim()
      this.stdoutBuffer = this.stdoutBuffer.slice(lineEnd + 1)
      if (!line) continue

      this.handleResponseLine(line)
    }
  }

  private handleResponseLine(line: string): void {
    let response: (RuntimeSuccessResponse | RuntimeErrorResponse) & { id?: string }
    try {
      response = JSON.parse(line)
    } catch {
      this.markUnavailable('Whisper runtime returned invalid JSON.')
      this.rejectAllPending(new Error('Whisper runtime returned invalid JSON.'))
      this.stopChild()
      return
    }

    if (typeof response.id !== 'string') {
      this.markUnavailable('Whisper runtime response did not include a request id.')
      this.rejectAllPending(new Error('Whisper runtime response did not include a request id.'))
      this.stopChild()
      return
    }

    const pending = this.pendingRequests.get(response.id)
    if (!pending) return

    clearTimeout(pending.timeout)
    this.pendingRequests.delete(response.id)

    if (response.ok) {
      pending.resolve(response)
      return
    }

    pending.reject(new Error(response.error))
  }

  private appendStderr(chunk: string): void {
    this.stderrBuffer += chunk
    if (this.stderrBuffer.length > STDERR_LIMIT_BYTES) {
      this.stderrBuffer = this.stderrBuffer.slice(-STDERR_LIMIT_BYTES)
    }
  }

  private rejectAllPending(error: Error): void {
    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timeout)
      pending.reject(error)
    }
    this.pendingRequests.clear()
  }

  private stopChild(): void {
    const child = this.child
    this.child = null
    if (!child || child.killed) return

    child.kill('SIGKILL')
  }

  private markUnavailable(reason: string): void {
    this.unavailableReason = reason
  }

  private resolveRuntimeScriptPath(): string | null {
    if (this.runtimeScriptPath) {
      return existsSync(this.runtimeScriptPath) ? this.runtimeScriptPath : null
    }

    const candidates = [
      join(this.getAppPath(), 'scripts', 'whisper-node-runtime.mjs'),
      join(this.getResourcesPath(), 'app.asar.unpacked', 'scripts', 'whisper-node-runtime.mjs'),
      join(this.getResourcesPath(), 'scripts', 'whisper-node-runtime.mjs'),
      join(process.cwd(), 'scripts', 'whisper-node-runtime.mjs')
    ]

    return candidates.find((candidate) => existsSync(candidate)) ?? null
  }
}

function formatExitReason(
  code: number | null,
  signal: NodeJS.Signals | null,
  stderr: string
): string {
  const stderrDetail = stderr.trim()
  const exitDetail =
    code === null
      ? `Whisper runtime exited with signal ${signal ?? 'unknown'}.`
      : `Whisper runtime exited with code ${code}.`

  return stderrDetail ? `${exitDetail} ${stderrDetail}` : exitDetail
}
