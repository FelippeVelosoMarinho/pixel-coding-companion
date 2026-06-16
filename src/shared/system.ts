export const SYSTEM_CHANNELS = {
  checkCodeEditor: 'system:check-code-editor',
  dockerAction: 'system:docker-action',
  getHealthSnapshot: 'system:get-health-snapshot',
  listChangedFiles: 'system:list-changed-files',
  stopLocalService: 'system:stop-local-service',
  openTarget: 'system:open-target'
} as const

export const CODE_EDITOR_OPTIONS = [
  { id: 'auto', label: 'Auto' },
  { id: 'vscode', label: 'VS Code' },
  { id: 'cursor', label: 'Cursor' }
] as const

export type CodeEditorId = (typeof CODE_EDITOR_OPTIONS)[number]['id']

export type CodeEditorCheckRequest = {
  editor: CodeEditorId
}

export type CodeEditorCheckResult =
  | {
      ok: true
      command: string
      editor: CodeEditorId
      label: string
      resolvedEditor: Exclude<CodeEditorId, 'auto'>
    }
  | {
      ok: false
      editor: CodeEditorId
      label: string
      reason: 'not_found'
    }

export type OpenTargetRequest =
  | { kind: 'external_url'; url: string }
  | { kind: 'file_url'; url: string }
  | {
      kind: 'file_path'
      column?: number
      cwd?: string
      editor?: CodeEditorId
      line?: number
      path: string
    }

export type OpenTargetResult =
  | { ok: true; resolvedTarget?: string }
  | { ok: false; reason: 'unsupported_protocol' | 'not_found' | 'invalid_target' | 'open_failed' }

export type WorkspaceChangeKind =
  | 'added'
  | 'conflicted'
  | 'copied'
  | 'deleted'
  | 'modified'
  | 'renamed'
  | 'untracked'

export type WorkspaceChangedFile = {
  absolutePath: string
  isMarkdown: boolean
  isTest: boolean
  kind: WorkspaceChangeKind
  oldPath?: string
  path: string
  status: string
}

export type WorkspaceChangesRootRequest = {
  id: string
  label?: string
  path: string
}

export type WorkspaceChangesRootFailureReason =
  | 'invalid_target'
  | 'not_found'
  | 'not_git_repo'
  | 'open_failed'

export type WorkspaceChangesRootResult =
  | {
      files: WorkspaceChangedFile[]
      id: string
      label?: string
      ok: true
      path: string
      repoRoot: string
    }
  | {
      id: string
      label?: string
      ok: false
      path: string
      reason: WorkspaceChangesRootFailureReason
    }

export type WorkspaceChangesRequest = {
  cwd?: string
  roots?: WorkspaceChangesRootRequest[]
}

export type WorkspaceChangesResult =
  | {
      ok: true
      roots: WorkspaceChangesRootResult[]
    }
  | {
      ok: false
      reason: 'invalid_target' | 'not_found' | 'not_git_repo' | 'open_failed'
    }

export type ClipboardApi = {
  writeText: (text: string) => void
}

export type HealthConnectionStatus = 'live' | 'degraded' | 'offline'

export type HealthSignal = {
  id: string
  createdAt: string
  kind: 'cpu' | 'memory' | 'disk' | 'docker' | 'process'
  message: string
  processName?: string
  pid?: number
  severity: 'info' | 'warning' | 'critical'
}

export type HealthProcess = {
  command?: string
  cpuPercent: number
  memoryPercent: number
  name: string
  pid: number
  pixelSessionName?: string
  pixelTerminal: boolean
}

export type HealthDiskSnapshot = {
  availableBytes: number
  mount: string
  totalBytes: number
  usedBytes: number
  usedPercent: number
}

export type HealthDockerContainer = {
  cpuPercent?: number
  id: string
  image: string
  memoryUsageBytes?: number
  memoryLimitBytes?: number
  memoryPercent?: number
  name: string
  ports: string
  state: string
  status: string
}

export type HealthLocalService = {
  address: string
  command?: string
  devService?: boolean
  devServiceKind?: string
  name: string
  pid?: number
  port: number
  protocol: 'tcp'
}

export type HealthGuidance = {
  id: string
  message: string
  severity: 'info' | 'warning' | 'critical'
  title: string
}

export type HealthSnapshotRequest = {
  pixelTerminals?: Array<{
    name: string
    pid: number
    sessionId: string
  }>
}

export type HealthSnapshot = {
  connection: {
    checkedAt: string
    message?: string
    status: HealthConnectionStatus
  }
  cpuPercent: number
  docker: {
    containers: HealthDockerContainer[]
    message?: string
    status: 'live' | 'unavailable'
  }
  disk: HealthDiskSnapshot
  guidance: HealthGuidance[]
  memory: {
    totalBytes: number
    usedBytes: number
    usedPercent: number
  }
  localServices: HealthLocalService[]
  processes: HealthProcess[]
  signals: HealthSignal[]
}

export type DockerActionRequest = {
  action: 'restart' | 'start' | 'stop'
  containerId: string
}

export type DockerActionResult =
  | { ok: true }
  | { ok: false; reason: 'docker_unavailable' | 'action_failed' | 'invalid_target' }

export type StopLocalServiceRequest = {
  pid: number
  port: number
}

export type StopLocalServiceResult =
  | { ok: true }
  | { ok: false; reason: 'invalid_target' | 'not_found' | 'action_failed' }

export type SystemApi = {
  checkCodeEditor: (request: CodeEditorCheckRequest) => Promise<CodeEditorCheckResult>
  dockerAction: (request: DockerActionRequest) => Promise<DockerActionResult>
  getHealthSnapshot: (request?: HealthSnapshotRequest) => Promise<HealthSnapshot>
  listChangedFiles: (request: WorkspaceChangesRequest) => Promise<WorkspaceChangesResult>
  openTarget: (request: OpenTargetRequest) => Promise<OpenTargetResult>
  stopLocalService: (request: StopLocalServiceRequest) => Promise<StopLocalServiceResult>
}
