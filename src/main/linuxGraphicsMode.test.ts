import { describe, expect, it, vi } from 'vitest'
import { configureLinuxGraphicsMode, shouldDisableLinuxGpuAcceleration } from './linuxGraphicsMode'

describe('linuxGraphicsMode', () => {
  it('enables the diagnostic mode only on Linux with an enabled env value', () => {
    expect(
      shouldDisableLinuxGpuAcceleration({ PIXEL_DISABLE_GPU_ACCELERATION: '1' }, 'linux')
    ).toBe(true)
    expect(
      shouldDisableLinuxGpuAcceleration({ PIXEL_DISABLE_GPU_ACCELERATION: 'true' }, 'linux')
    ).toBe(true)
    expect(
      shouldDisableLinuxGpuAcceleration({ PIXEL_DISABLE_GPU_ACCELERATION: 'yes' }, 'linux')
    ).toBe(true)
    expect(
      shouldDisableLinuxGpuAcceleration({ PIXEL_DISABLE_GPU_ACCELERATION: 'on' }, 'linux')
    ).toBe(true)
  })

  it('keeps hardware acceleration enabled by default', () => {
    expect(shouldDisableLinuxGpuAcceleration({}, 'linux')).toBe(false)
    expect(
      shouldDisableLinuxGpuAcceleration({ PIXEL_DISABLE_GPU_ACCELERATION: '0' }, 'linux')
    ).toBe(false)
    expect(
      shouldDisableLinuxGpuAcceleration({ PIXEL_DISABLE_GPU_ACCELERATION: '1' }, 'darwin')
    ).toBe(false)
  })

  it('calls Electron before startup when the diagnostic mode is enabled', () => {
    const app = { disableHardwareAcceleration: vi.fn() }
    const logger = { info: vi.fn() }

    const changed = configureLinuxGraphicsMode({
      app,
      env: { PIXEL_DISABLE_GPU_ACCELERATION: '1' },
      logger,
      platform: 'linux'
    })

    expect(changed).toBe(true)
    expect(app.disableHardwareAcceleration).toHaveBeenCalledOnce()
    expect(logger.info).toHaveBeenCalledWith(
      '[Pixel] Electron hardware acceleration disabled by PIXEL_DISABLE_GPU_ACCELERATION=1'
    )
  })

  it('does not call Electron when the diagnostic mode is disabled', () => {
    const app = { disableHardwareAcceleration: vi.fn() }

    const changed = configureLinuxGraphicsMode({
      app,
      env: {},
      platform: 'linux'
    })

    expect(changed).toBe(false)
    expect(app.disableHardwareAcceleration).not.toHaveBeenCalled()
  })
})

