import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TerminalStartRequest } from '../../shared/terminal'
import type { PixelCliCommandPaths } from './pixelCommand'
import type { CodexContextTelemetryService } from './codexContextTelemetry'
import type { TerminalContextRegistry } from './terminalContextRegistry'
import {
  getPtyShellArgs,
  TerminalManager,
  type TerminalManagerDependencies
} from './terminalManager'
import { COMMAND_EXIT_MARKER } from './terminalOutput'
import * as pty from 'node-pty'

vi.mock('node-pty', () => ({
  spawn: vi.fn()
}))

type DataHandler = (data: string) => void
type ExitHandler = (event: { exitCode: number; signal?: number }) => void

class MockPtyProcess {
  readonly pid: number
  readonly onDataHandlers: DataHandler[] = []
  readonly onExitHandlers: ExitHandler[] = []
  readonly kill = vi.fn()
  readonly resize = vi.fn()
  readonly write = vi.fn()

  constructor(pid: number) {
    this.pid = pid
  }

  onData(handler: DataHandler): void {
    this.onDataHandlers.push(handler)
  }

  onExit(handler: ExitHandler): void {
    this.onExitHandlers.push(handler)
  }
}

const pixelCliCommandPaths: PixelCliCommandPaths = {
  appPath: '/pixel',
  cwd: '/pixel',
  resourcesPath: '/pixel/resources'
}
let spawnedProcesses: MockPtyProcess[] = []

function createTerminalStartRequest(
  overrides: Partial<TerminalStartRequest> = {}
): TerminalStartRequest {
  const id = overrides.id ?? 'session-1'

  return {
    id,
    cols: 80,
    rows: 24,
    sessionKind: 'shell',
    companionContext: {
      cwd: '/repo',
      projectColor: '#4ea1ff',
      projectId: 'project-1',
      projectName: 'Pixel',
      sessionId: id,
      terminalColor: '#4ea1ff',
      terminalId: 'terminal-1',
      terminalName: 'Shell'
    },
    cwd: '/repo',
    commands: [],
    ...overrides
  }
}

function createTerminalManager(): TerminalManager {
  const dependencies: TerminalManagerDependencies = {
    broadcastTerminalEvent: vi.fn(),
    codexContextTelemetry: {
      stopAll: vi.fn(),
      stopTerminal: vi.fn(),
      trackTerminal: vi.fn()
    } as unknown as CodexContextTelemetryService,
    contextRegistry: {
      registerProcess: vi.fn(async () => undefined),
      unregisterProcess: vi.fn(async () => undefined),
      writeCompanionContext: vi.fn(async () => ({}))
    } as unknown as TerminalContextRegistry,
    getDefaultShell: () => '/bin/zsh',
    getPixelCliCommandPaths: () => pixelCliCommandPaths,
    getPtyEnv: vi.fn(async (extraEnv?: Record<string, string>) => ({
      PATH: '/usr/bin',
      ...(extraEnv ?? {})
    })),
    getSafeCwd: (cwd?: string) => cwd ?? '/home/lorenzo'
  }

  return new TerminalManager(dependencies)
}

describe('TerminalManager', () => {
  beforeEach(() => {
    let nextPid = 100
    spawnedProcesses = []
    vi.mocked(pty.spawn).mockClear()
    vi.mocked(pty.spawn).mockImplementation(() => {
      const process = new MockPtyProcess(nextPid++)
      spawnedProcesses.push(process)
      return process as never
    })
  })

  it('starts zsh and bash as login shells on macOS and Linux', () => {
    expect(getPtyShellArgs('/bin/zsh', 'darwin')).toEqual(['--login'])
    expect(getPtyShellArgs('/opt/homebrew/bin/bash', 'darwin')).toEqual(['--login'])
    expect(getPtyShellArgs('/bin/zsh', 'linux')).toEqual(['--login'])
    expect(getPtyShellArgs('/usr/bin/bash', 'linux')).toEqual(['--login'])
  })

  it('does not add login shell args on Windows', () => {
    expect(
      getPtyShellArgs('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'win32')
    ).toEqual([])
  })

  it('leaves fish and other shells unchanged', () => {
    expect(getPtyShellArgs('/opt/homebrew/bin/fish', 'darwin')).toEqual([])
    expect(getPtyShellArgs('/usr/bin/fish', 'linux')).toEqual([])
  })

  it('starts separate PTY processes for repeated shell launches from one terminal config', async () => {
    const manager = createTerminalManager()

    const firstResponse = await manager.start(createTerminalStartRequest({ id: 'session-1' }))
    const secondResponse = await manager.start(createTerminalStartRequest({ id: 'session-2' }))

    expect(pty.spawn).toHaveBeenCalledTimes(2)
    expect(firstResponse).toMatchObject({
      id: 'session-1',
      attached: false,
      pid: 100
    })
    expect(secondResponse).toMatchObject({
      id: 'session-2',
      attached: false,
      pid: 101
    })
  })

  it('keeps stable reattach behavior for repeated non-shell launches from one terminal config', async () => {
    const manager = createTerminalManager()

    await manager.start(createTerminalStartRequest({ id: 'session-1', sessionKind: 'ai' }))
    const secondResponse = await manager.start(
      createTerminalStartRequest({ id: 'session-2', sessionKind: 'ai' })
    )

    expect(pty.spawn).toHaveBeenCalledTimes(1)
    expect(secondResponse).toMatchObject({
      id: 'session-2',
      attached: true,
      pid: 100
    })
  })

  it('starts a new PTY for a command terminal after the command exit marker is observed', async () => {
    const manager = createTerminalManager()

    await manager.start(
      createTerminalStartRequest({
        id: 'session-1',
        commands: ['pnpm gen:api'],
        sessionKind: 'test'
      })
    )
    spawnedProcesses[0].onDataHandlers.forEach((handler) =>
      handler(`generation failed\n${COMMAND_EXIT_MARKER}1\n`)
    )

    const secondResponse = await manager.start(
      createTerminalStartRequest({
        id: 'session-2',
        commands: ['pnpm gen:api'],
        sessionKind: 'test'
      })
    )

    expect(pty.spawn).toHaveBeenCalledTimes(2)
    expect(secondResponse).toMatchObject({
      id: 'session-2',
      attached: false,
      pid: 101
    })
  })
})
