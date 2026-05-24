function toNodePlatform(value: unknown): NodeJS.Platform | null {
  if (
    value === 'aix' ||
    value === 'android' ||
    value === 'darwin' ||
    value === 'freebsd' ||
    value === 'haiku' ||
    value === 'linux' ||
    value === 'openbsd' ||
    value === 'sunos' ||
    value === 'win32' ||
    value === 'cygwin' ||
    value === 'netbsd'
  ) {
    return value
  }

  return null
}

type BrowserNavigatorPlatform = {
  platform?: string
  userAgent?: string
}

export function detectRendererPlatform(
  processPlatformValue: unknown,
  browserNavigator?: BrowserNavigatorPlatform
): NodeJS.Platform {
  const processPlatform = toNodePlatform(processPlatformValue)
  if (processPlatform) return processPlatform

  const platformText = `${browserNavigator?.platform ?? ''} ${browserNavigator?.userAgent ?? ''}`

  if (/mac/i.test(platformText)) return 'darwin'
  if (/win/i.test(platformText)) return 'win32'
  if (/linux/i.test(platformText)) return 'linux'

  return 'linux'
}

export function getRendererPlatform(): NodeJS.Platform {
  return detectRendererPlatform(
    (globalThis as { process?: { platform?: unknown } }).process?.platform,
    (globalThis as { navigator?: BrowserNavigatorPlatform }).navigator
  )
}
