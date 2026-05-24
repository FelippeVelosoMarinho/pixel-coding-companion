import type { app as electronApp } from 'electron'

type ElectronApp = Pick<typeof electronApp, 'disableHardwareAcceleration'>

type Logger = Pick<Console, 'info'>

type ConfigureLinuxGraphicsModeOptions = {
  app: ElectronApp
  env?: NodeJS.ProcessEnv
  logger?: Logger
  platform?: NodeJS.Platform
}

const DISABLE_GPU_ACCELERATION_ENV = 'PIXEL_DISABLE_GPU_ACCELERATION'

function isEnabledEnvValue(value: string | undefined): boolean {
  if (!value) return false

  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase())
}

export function shouldDisableLinuxGpuAcceleration(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): boolean {
  return platform === 'linux' && isEnabledEnvValue(env[DISABLE_GPU_ACCELERATION_ENV])
}

export function configureLinuxGraphicsMode({
  app,
  env = process.env,
  logger = console,
  platform = process.platform
}: ConfigureLinuxGraphicsModeOptions): boolean {
  if (!shouldDisableLinuxGpuAcceleration(env, platform)) return false

  app.disableHardwareAcceleration()
  logger.info(
    `[Pixel] Electron hardware acceleration disabled by ${DISABLE_GPU_ACCELERATION_ENV}=1`
  )
  return true
}

