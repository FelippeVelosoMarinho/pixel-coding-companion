import { ipcMain } from 'electron'
import { checkCodeEditor } from '../codeEditors'
import { getHealthSnapshot, runDockerAction, stopLocalService } from '../health/healthService'
import { openTarget } from '../openTarget'
import { listChangedFiles } from '../workspaceChanges'
import {
  SYSTEM_CHANNELS,
  type CodeEditorCheckRequest,
  type CodeEditorCheckResult,
  type DockerActionRequest,
  type DockerActionResult,
  type HealthSnapshot,
  type HealthSnapshotRequest,
  type OpenTargetRequest,
  type OpenTargetResult,
  type StopLocalServiceRequest,
  type StopLocalServiceResult,
  type WorkspaceChangesRequest,
  type WorkspaceChangesResult
} from '../../shared/system'

export function registerSystemIpc(): void {
  ipcMain.handle(
    SYSTEM_CHANNELS.checkCodeEditor,
    async (_, request: CodeEditorCheckRequest): Promise<CodeEditorCheckResult> =>
      checkCodeEditor(request)
  )
  ipcMain.handle(
    SYSTEM_CHANNELS.dockerAction,
    async (_, request: DockerActionRequest): Promise<DockerActionResult> => runDockerAction(request)
  )
  ipcMain.handle(
    SYSTEM_CHANNELS.stopLocalService,
    async (_, request: StopLocalServiceRequest): Promise<StopLocalServiceResult> =>
      stopLocalService(request)
  )
  ipcMain.handle(
    SYSTEM_CHANNELS.getHealthSnapshot,
    async (_, request?: HealthSnapshotRequest): Promise<HealthSnapshot> =>
      getHealthSnapshot(request)
  )
  ipcMain.handle(
    SYSTEM_CHANNELS.listChangedFiles,
    async (_, request: WorkspaceChangesRequest): Promise<WorkspaceChangesResult> =>
      listChangedFiles(request)
  )
  ipcMain.handle(
    SYSTEM_CHANNELS.openTarget,
    async (_, request: OpenTargetRequest): Promise<OpenTargetResult> => openTarget(request)
  )
}
