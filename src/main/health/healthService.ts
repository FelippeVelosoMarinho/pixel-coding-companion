import { execFile } from 'child_process'
import process from 'process'
import { cpus, freemem, totalmem } from 'os'
import { promisify } from 'util'
import type {
  DockerActionRequest,
  DockerActionResult,
  HealthDockerContainer,
  HealthGuidance,
  HealthLocalService,
  HealthProcess,
  HealthSignal,
  HealthSnapshot,
  HealthSnapshotRequest,
  StopLocalServiceRequest,
  StopLocalServiceResult
} from '../../shared/system'

const execFileAsync = promisify(execFile)
const COMMAND_TIMEOUT_MS = 2200
const LOCAL_SERVICE_LIMIT = 24
const WELL_KNOWN_LOCAL_SERVICE_PORTS = new Set([
  3000, 3001, 3333, 4000, 4173, 4200, 4321, 5000, 5173, 5174, 8000, 8080, 8787
])
const DEV_SERVICE_PATTERNS: Array<{ kind: string; pattern: RegExp }> = [
  { kind: 'Vite', pattern: /\b(vite|electron-vite)\b/i },
  { kind: 'Next.js', pattern: /\bnext\b.*\b(dev|start)\b/i },
  { kind: 'Astro', pattern: /\bastro\b.*\b(dev|preview)\b/i },
  { kind: 'Nuxt', pattern: /\bnuxt\b.*\b(dev|preview)\b/i },
  { kind: 'Remix', pattern: /\bremix\b.*\b(dev|vite:dev)\b/i },
  { kind: 'SvelteKit', pattern: /\b(svelte-kit|vite dev)\b/i },
  { kind: 'Webpack', pattern: /\bwebpack(-dev-server)?\b/i },
  { kind: 'Storybook', pattern: /\bstorybook\b/i },
  { kind: 'Wrangler', pattern: /\bwrangler\b.*\b(dev|pages dev)\b/i },
  { kind: 'FastAPI', pattern: /\b(uvicorn|fastapi)\b/i },
  { kind: 'Flask', pattern: /\bflask\b.*\brun\b/i },
  { kind: 'Django', pattern: /\bmanage\.py\b.*\brunserver\b/i },
  { kind: 'Rails', pattern: /\b(rails|bin\/rails)\b.*\b(server|s)\b/i },
  { kind: 'Spring', pattern: /\bspring-boot:run\b/i },
  { kind: '.NET', pattern: /\bdotnet\b.*\b(watch|run)\b/i },
  { kind: 'Go', pattern: /\bgo\b.*\brun\b/i },
  { kind: 'Rust', pattern: /\bcargo\b.*\brun\b/i }
]
const PACKAGE_MANAGER_DEV_PATTERN =
  /\b(npm|pnpm|yarn|bun)\b.*\b(run\s+)?(dev|start|serve|preview)\b/i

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

function normalizeListenAddress(value: string): { address: string; port: number } | null {
  const cleanValue = value.trim().replace(/^\[|\]$/g, '')
  const ipv6Match = cleanValue.match(/^\[?([^\]]+)\]?:(\d+)$/)
  const simpleMatch = cleanValue.match(/^(.+)[.:](\d+)$/)
  const match = ipv6Match ?? simpleMatch
  if (!match) return null

  const port = Number(match[2])
  if (!Number.isInteger(port) || port <= 0) return null

  return {
    address: match[1] === '*' ? '0.0.0.0' : match[1],
    port
  }
}

function isLikelyUserFacingLocalService(service: HealthLocalService): boolean {
  if (WELL_KNOWN_LOCAL_SERVICE_PORTS.has(service.port)) return true
  if (service.port >= 3000 && service.port <= 9999) return true
  return /node|npm|pnpm|yarn|bun|vite|next|astro|nuxt|python|ruby|rails|go|java/i.test(
    `${service.name} ${service.command ?? ''}`
  )
}

function getDevServiceKind(
  service: Pick<HealthLocalService, 'command' | 'name' | 'port'>
): string | undefined {
  const haystack = `${service.name} ${service.command ?? ''}`
  const match = DEV_SERVICE_PATTERNS.find((candidate) => candidate.pattern.test(haystack))
  if (match) return match.kind
  if (PACKAGE_MANAGER_DEV_PATTERN.test(haystack)) return 'Dev server'
  if (
    WELL_KNOWN_LOCAL_SERVICE_PORTS.has(service.port) &&
    /\b(node|bun|deno|python|ruby|java)\b/i.test(haystack)
  ) {
    return 'Dev server'
  }
  return undefined
}

function withDevServiceMetadata(service: HealthLocalService): HealthLocalService {
  const devServiceKind = getDevServiceKind(service)
  if (!devServiceKind) return { ...service, devService: false }
  return {
    ...service,
    devService: true,
    devServiceKind
  }
}

function normalizePid(value: number | undefined): number | undefined {
  return value !== undefined && Number.isInteger(value) && value > 0 ? value : undefined
}

function uniqueLocalServices(services: HealthLocalService[]): HealthLocalService[] {
  const seen = new Set<string>()
  return services
    .filter((service) => service.port > 0)
    .sort((a, b) => a.port - b.port || a.name.localeCompare(b.name))
    .filter((service) => {
      const key = `${service.pid ?? service.name}:${service.address}:${service.port}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .filter(isLikelyUserFacingLocalService)
    .map(withDevServiceMetadata)
    .slice(0, LOCAL_SERVICE_LIMIT)
}

function parseLsofServiceLine(line: string): HealthLocalService | null {
  const [name, pidText, addressText] = line.split('\t')
  const endpoint = normalizeListenAddress(addressText ?? '')
  if (!endpoint) return null

  const pid = Number(pidText)
  const normalizedPid = normalizePid(pid)
  return {
    ...endpoint,
    command: name,
    name: name || `Port ${endpoint.port}`,
    ...(normalizedPid ? { pid: normalizedPid } : {}),
    protocol: 'tcp'
  }
}

function parseNetstatServiceLine(
  line: string,
  processNamesByPid: Map<number, string>
): HealthLocalService | null {
  const parts = line.trim().split(/\s+/)
  if (parts[0]?.toUpperCase() !== 'TCP' || parts.length < 5) return null

  const stateIndex = parts.findIndex((part) => part.toUpperCase() === 'LISTENING')
  if (stateIndex < 0) return null

  const endpoint = normalizeListenAddress(parts[1] ?? '')
  if (!endpoint) return null

  const pid = normalizePid(Number(parts[stateIndex + 1]))
  const name = pid ? processNamesByPid.get(pid) : undefined
  return {
    ...endpoint,
    name: name ?? `Port ${endpoint.port}`,
    ...(name ? { command: name } : {}),
    ...(pid ? { pid } : {}),
    protocol: 'tcp'
  }
}

function parseTasklistOutput(stdout: string): Map<number, string> {
  const processes = new Map<number, string>()
  for (const line of stdout.split(/\r?\n/).slice(1)) {
    const values = line.match(/"([^"]*)"/g)?.map((value) => value.slice(1, -1)) ?? []
    const pid = Number(values[1])
    if (values[0] && Number.isInteger(pid)) processes.set(pid, values[0])
  }
  return processes
}

async function getUnixCommandLinesByPid(): Promise<Map<number, string>> {
  const result = await runCommand('ps', ['-axo', 'pid=,command='])
  if (!result.ok) return new Map()

  const commands = new Map<number, string>()
  for (const line of result.stdout.split(/\r?\n/)) {
    const match = line.trim().match(/^(\d+)\s+(.+)$/)
    if (!match) continue
    const pid = Number(match[1])
    if (Number.isInteger(pid) && match[2]) commands.set(pid, match[2])
  }
  return commands
}

async function getWindowsCommandLinesByPid(): Promise<Map<number, string>> {
  const result = await runCommand('powershell.exe', [
    '-NoProfile',
    '-Command',
    'Get-CimInstance Win32_Process | Select-Object ProcessId,CommandLine | ConvertTo-Csv -NoTypeInformation'
  ])
  if (!result.ok) return new Map()

  const commands = new Map<number, string>()
  for (const line of result.stdout.split(/\r?\n/).slice(1)) {
    const values = line.match(/"([^"]*)"/g)?.map((value) => value.slice(1, -1)) ?? []
    const pid = Number(values[0])
    if (Number.isInteger(pid) && values[1]) commands.set(pid, values[1])
  }
  return commands
}

async function getLocalServices(): Promise<HealthLocalService[]> {
  if (process.platform === 'win32') {
    const [netstat, tasklist, commandLinesByPid] = await Promise.all([
      runCommand('netstat.exe', ['-ano', '-p', 'tcp']),
      runCommand('tasklist.exe', ['/FO', 'CSV', '/NH']),
      getWindowsCommandLinesByPid()
    ])
    if (!netstat.ok) return []

    const processNamesByPid = tasklist.ok ? parseTasklistOutput(tasklist.stdout) : new Map()
    return uniqueLocalServices(
      netstat.stdout
        .split(/\r?\n/)
        .map((line) => parseNetstatServiceLine(line, processNamesByPid))
        .map((service) =>
          service?.pid
            ? {
                ...service,
                command: commandLinesByPid.get(service.pid) ?? service.command
              }
            : service
        )
        .filter((service): service is HealthLocalService => service !== null)
    )
  }

  const [lsof, commandLinesByPid] = await Promise.all([
    runCommand('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'cnP']),
    getUnixCommandLinesByPid()
  ])
  if (lsof.ok) {
    const services: HealthLocalService[] = []
    let command = ''
    let pid: number | undefined
    for (const line of lsof.stdout.split(/\r?\n/)) {
      const prefix = line.charAt(0)
      const value = line.slice(1)
      if (prefix === 'c') command = value
      if (prefix === 'p') pid = Number(value)
      if (prefix === 'n') {
        const endpoint = normalizeListenAddress(value)
        if (endpoint) {
          const normalizedPid = normalizePid(pid)
          services.push({
            ...endpoint,
            command: normalizedPid ? (commandLinesByPid.get(normalizedPid) ?? command) : command,
            name: command || `Port ${endpoint.port}`,
            ...(normalizedPid ? { pid: normalizedPid } : {}),
            protocol: 'tcp'
          })
        }
      }
    }
    return uniqueLocalServices(services)
  }

  const fallback = await runCommand('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'])
  if (!fallback.ok) return []

  return uniqueLocalServices(
    fallback.stdout
      .split(/\r?\n/)
      .slice(1)
      .map((line) => {
        const parts = line.trim().split(/\s+/)
        return parseLsofServiceLine(
          [parts[0], parts[1], parts.at(-2) ?? parts.at(-1) ?? ''].join('\t')
        )
      })
      .filter((service): service is HealthLocalService => service !== null)
  )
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
  const viteService = snapshot.localServices.find((service) => service.port === 5173)
  if (viteService) {
    guidance.push({
      id: 'local-service-5173',
      message: `${viteService.name} is listening on ${viteService.address}:${viteService.port}. It will appear as a local service even when it was not started by Pixel.`,
      severity: 'info',
      title: 'Local dev service detected'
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
  const [disk, processes, docker, localServices] = await Promise.all([
    getDiskUsage(),
    getTopProcesses(request),
    getDockerContainers(),
    getLocalServices()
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
    localServices,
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

function isValidPid(pid: number): boolean {
  return Number.isInteger(pid) && pid > 0
}

async function killProcessByPid(pid: number): Promise<boolean> {
  if (!isValidPid(pid)) return false

  if (process.platform === 'win32') {
    const result = await runCommand('taskkill.exe', ['/PID', String(pid), '/T', '/F'])
    return result.ok
  }

  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    return false
  }

  await new Promise((resolve) => setTimeout(resolve, 500))

  try {
    process.kill(pid, 0)
  } catch {
    return true
  }

  try {
    process.kill(pid, 'SIGKILL')
    return true
  } catch {
    return false
  }
}

export async function stopLocalService({
  pid,
  port
}: StopLocalServiceRequest): Promise<StopLocalServiceResult> {
  if (!isValidPid(pid) || !Number.isInteger(port) || port <= 0) {
    return { ok: false, reason: 'invalid_target' }
  }

  const stopped = await killProcessByPid(pid)
  return stopped ? { ok: true } : { ok: false, reason: 'action_failed' }
}
