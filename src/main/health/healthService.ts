import { execFile } from 'child_process'
import { cpus, freemem, totalmem } from 'os'
import { promisify } from 'util'
import type {
  DockerActionRequest,
  DockerActionResult,
  HealthDockerContainer,
  HealthGuidance,
  HealthProcess,
  HealthSignal,
  HealthSnapshot,
  HealthSnapshotRequest
} from '../../shared/system'

const execFileAsync = promisify(execFile)
const COMMAND_TIMEOUT_MS = 2200

type CommandResult = {
  ok: boolean
  stdout: string
}

async function runCommand(command: string, args: string[]): Promise<CommandResult> {
  try {
    const { stdout } = await execFileAsync(command, args, {
      timeout: COMMAND_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 1024 * 1024
    })
    return { ok: true, stdout }
  } catch {
    return { ok: false, stdout: '' }
  }
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

function getCpuPercent(): number {
  const cores = cpus()
  if (cores.length === 0) return 0

  const busy = cores.reduce((sum, core) => {
    const total = Object.values(core.times).reduce((timeSum, value) => timeSum + value, 0)
    return sum + (total > 0 ? 1 - core.times.idle / total : 0)
  }, 0)

  return clampPercent((busy / cores.length) * 100)
}

async function getDiskUsage(): Promise<HealthSnapshot['disk']> {
  if (process.platform === 'win32') {
    const result = await runCommand('wmic', ['logicaldisk', 'get', 'size,freespace,caption'])
    const line = result.stdout
      .split(/\r?\n/)
      .map((item) => item.trim())
      .find((item) => /^[A-Z]:\s+\d+\s+\d+/.test(item))
    const [, mount = 'C:', free = '0', total = '0'] = line?.match(/^([A-Z]:)\s+(\d+)\s+(\d+)/) ?? []
    const totalBytes = Number(total)
    const availableBytes = Number(free)
    const usedBytes = Math.max(0, totalBytes - availableBytes)
    return {
      availableBytes,
      mount,
      totalBytes,
      usedBytes,
      usedPercent: totalBytes > 0 ? clampPercent((usedBytes / totalBytes) * 100) : 0
    }
  }

  const result = await runCommand('df', ['-kP', process.cwd()])
  const parts = result.stdout.split(/\r?\n/)[1]?.trim().split(/\s+/) ?? []
  const totalBytes = Number(parts[1] ?? 0) * 1024
  const usedBytes = Number(parts[2] ?? 0) * 1024
  const availableBytes = Number(parts[3] ?? 0) * 1024
  const mount = parts[5] ?? '/'

  return {
    availableBytes,
    mount,
    totalBytes,
    usedBytes,
    usedPercent: totalBytes > 0 ? clampPercent((usedBytes / totalBytes) * 100) : 0
  }
}

function parseProcessLine(line: string): HealthProcess | null {
  const [pidText, cpuText, memoryText, name = '', command = ''] = line.split('\t')
  const pid = Number(pidText)
  if (!Number.isInteger(pid) || pid <= 0) return null

  return {
    command,
    cpuPercent: Number(cpuText) || 0,
    memoryPercent: Number(memoryText) || 0,
    name: name.trim() || command.trim() || `PID ${pid}`,
    pid,
    pixelTerminal: false
  }
}

async function getTopProcesses(request?: HealthSnapshotRequest): Promise<HealthProcess[]> {
  const pixelPidMap = new Map(
    (request?.pixelTerminals ?? []).map((terminal) => [terminal.pid, terminal.name])
  )
  const result =
    process.platform === 'win32'
      ? await runCommand('powershell.exe', [
          '-NoProfile',
          '-Command',
          'Get-Process | Sort-Object CPU -Descending | Select-Object -First 16 Id,ProcessName,CPU,WS | ConvertTo-Csv -NoTypeInformation'
        ])
      : await runCommand('ps', ['-axo', 'pid=,pcpu=,pmem=,comm=,command=', '-r'])

  if (!result.ok) return []

  const processes =
    process.platform === 'win32'
      ? result.stdout
          .split(/\r?\n/)
          .slice(1, 17)
          .map((line) => {
            const values = line.match(/"([^"]*)"/g)?.map((value) => value.slice(1, -1)) ?? []
            const pid = Number(values[0])
            const workingSet = Number(values[3])
            return Number.isInteger(pid)
              ? {
                  cpuPercent: Number(values[2]) || 0,
                  memoryPercent: totalmem() > 0 ? (workingSet / totalmem()) * 100 : 0,
                  name: values[1] || `PID ${pid}`,
                  pid,
                  pixelTerminal: false
                }
              : null
          })
      : result.stdout
          .split(/\r?\n/)
          .slice(0, 16)
          .map((line) =>
            parseProcessLine(
              line.trim().replace(/^(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+/, '$1\t$2\t$3\t$4\t')
            )
          )

  return processes
    .filter((processInfo): processInfo is HealthProcess => processInfo !== null)
    .map((processInfo) => {
      const pixelSessionName = pixelPidMap.get(processInfo.pid)
      return {
        ...processInfo,
        ...(pixelSessionName ? { pixelSessionName } : {}),
        pixelTerminal: Boolean(pixelSessionName)
      }
    })
}

function parseBytes(value: string): number | undefined {
  const match = value.trim().match(/^([\d.]+)\s*([kmgt]?i?b)$/i)
  if (!match) return undefined
  const number = Number(match[1])
  const unit = match[2].toLowerCase()
  const multipliers: Record<string, number> = {
    b: 1,
    kb: 1000,
    mb: 1000 ** 2,
    gb: 1000 ** 3,
    tb: 1000 ** 4,
    kib: 1024,
    mib: 1024 ** 2,
    gib: 1024 ** 3,
    tib: 1024 ** 4
  }
  return Number.isFinite(number) ? number * (multipliers[unit] ?? 1) : undefined
}

async function getDockerContainers(): Promise<HealthSnapshot['docker']> {
  const list = await runCommand('docker', [
    'ps',
    '-a',
    '--format',
    '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}\t{{.Ports}}'
  ])
  if (!list.ok) {
    return {
      containers: [],
      message: 'Docker daemon unavailable or Docker CLI not found.',
      status: 'unavailable'
    }
  }

  const containers: HealthDockerContainer[] = list.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [id, name, image, state, status, ports] = line.split('\t')
      return { id, image, name, ports: ports || 'No published ports', state, status }
    })

  if (containers.length === 0) return { containers, status: 'live' }

  const stats = await runCommand('docker', [
    'stats',
    '--no-stream',
    '--format',
    '{{.ID}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}'
  ])
  if (!stats.ok) return { containers, status: 'live' }

  const statsById = new Map(
    stats.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [id, cpu, memory, memoryPercent] = line.split('\t')
        const [usage, limit] = (memory ?? '').split('/')
        return [
          id,
          {
            cpuPercent: Number(cpu?.replace('%', '')) || undefined,
            memoryLimitBytes: limit ? parseBytes(limit) : undefined,
            memoryPercent: Number(memoryPercent?.replace('%', '')) || undefined,
            memoryUsageBytes: usage ? parseBytes(usage) : undefined
          }
        ] as const
      })
  )

  return {
    containers: containers.map((container) => ({
      ...container,
      ...statsById.get(container.id)
    })),
    status: 'live'
  }
}

function buildSignals(snapshot: Omit<HealthSnapshot, 'signals' | 'guidance'>): HealthSignal[] {
  const now = snapshot.connection.checkedAt
  const signals: HealthSignal[] = []
  if (snapshot.cpuPercent >= 85) {
    signals.push({
      createdAt: now,
      id: 'cpu-pressure',
      kind: 'cpu',
      message: `CPU pressure is high at ${Math.round(snapshot.cpuPercent)}%.`,
      severity: 'critical'
    })
  }
  if (snapshot.memory.usedPercent >= 85) {
    signals.push({
      createdAt: now,
      id: 'memory-pressure',
      kind: 'memory',
      message: `Memory pressure is high at ${Math.round(snapshot.memory.usedPercent)}%.`,
      severity: 'critical'
    })
  }
  if (snapshot.disk.usedPercent >= 88) {
    signals.push({
      createdAt: now,
      id: 'disk-pressure',
      kind: 'disk',
      message: `Disk ${snapshot.disk.mount} is ${Math.round(snapshot.disk.usedPercent)}% full.`,
      severity: snapshot.disk.usedPercent >= 95 ? 'critical' : 'warning'
    })
  }
  for (const processInfo of snapshot.processes
    .filter((item) => item.cpuPercent >= 35)
    .slice(0, 3)) {
    signals.push({
      createdAt: now,
      id: `process-${processInfo.pid}`,
      kind: 'process',
      message: `${processInfo.name} is using ${processInfo.cpuPercent.toFixed(1)}% CPU.`,
      pid: processInfo.pid,
      processName: processInfo.name,
      severity: 'warning'
    })
  }
  for (const container of snapshot.docker.containers.filter(
    (item) => (item.cpuPercent ?? 0) >= 35
  )) {
    signals.push({
      createdAt: now,
      id: `docker-${container.id}`,
      kind: 'docker',
      message: `Container ${container.name} is using ${container.cpuPercent?.toFixed(1)}% CPU.`,
      severity: 'warning'
    })
  }
  return signals
}

function buildGuidance(snapshot: Omit<HealthSnapshot, 'signals' | 'guidance'>): HealthGuidance[] {
  const guidance: HealthGuidance[] = []
  if (snapshot.memory.usedPercent >= 80) {
    guidance.push({
      id: 'memory',
      message:
        'Close idle Pixel terminals or stop inactive agents before starting another long run.',
      severity: snapshot.memory.usedPercent >= 90 ? 'critical' : 'warning',
      title: 'Free memory for agent sessions'
    })
  }
  if (snapshot.disk.usedPercent >= 85) {
    guidance.push({
      id: 'disk',
      message:
        'Review large build artifacts and consider pruning Docker data if containers are part of this workspace.',
      severity: snapshot.disk.usedPercent >= 95 ? 'critical' : 'warning',
      title: 'Reduce disk pressure'
    })
  }
  const busyContainer = snapshot.docker.containers.find(
    (container) => (container.cpuPercent ?? 0) >= 30
  )
  if (busyContainer) {
    guidance.push({
      id: 'container-cpu',
      message: `${busyContainer.name} is active. Pause related work or stop it after confirming it is not needed.`,
      severity: 'warning',
      title: 'Container load is visible'
    })
  }
  const busyPixelTerminal = snapshot.processes.find(
    (item) => item.pixelTerminal && item.cpuPercent >= 20
  )
  if (busyPixelTerminal) {
    guidance.push({
      id: 'pixel-terminal',
      message: `${busyPixelTerminal.pixelSessionName ?? busyPixelTerminal.name} is a Pixel terminal with notable CPU use.`,
      severity: 'info',
      title: 'Pixel session is contributing load'
    })
  }
  if (guidance.length === 0) {
    guidance.push({
      id: 'steady',
      message: 'No strong pressure signals right now. Pixel terminals should remain responsive.',
      severity: 'info',
      title: 'Machine looks steady'
    })
  }
  return guidance.slice(0, 4)
}

export async function getHealthSnapshot(request?: HealthSnapshotRequest): Promise<HealthSnapshot> {
  const totalBytes = totalmem()
  const availableBytes = freemem()
  const usedBytes = Math.max(0, totalBytes - availableBytes)
  const [disk, processes, docker] = await Promise.all([
    getDiskUsage(),
    getTopProcesses(request),
    getDockerContainers()
  ])
  const base = {
    connection: {
      checkedAt: new Date().toISOString(),
      status: 'live' as const
    },
    cpuPercent: getCpuPercent(),
    docker,
    disk,
    memory: {
      totalBytes,
      usedBytes,
      usedPercent: totalBytes > 0 ? clampPercent((usedBytes / totalBytes) * 100) : 0
    },
    processes
  }

  return {
    ...base,
    guidance: buildGuidance(base),
    signals: buildSignals(base)
  }
}

export async function runDockerAction({
  action,
  containerId
}: DockerActionRequest): Promise<DockerActionResult> {
  if (!/^[a-zA-Z0-9_.:-]+$/.test(containerId)) return { ok: false, reason: 'invalid_target' }

  const result = await runCommand('docker', [action, containerId])
  return result.ok ? { ok: true } : { ok: false, reason: 'action_failed' }
}
