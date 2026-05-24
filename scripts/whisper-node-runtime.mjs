#!/usr/bin/env node

import { createInterface } from 'node:readline'
import { createRequire } from 'node:module'
import { stdin, stdout, stderr } from 'node:process'

const require = createRequire(import.meta.url)
const { initWhisper } = require('@fugood/whisper.node')

const acceleratorState = {
  accelerator: 'gpu',
  gpuDevice: -1
}

let context = null
let loadedModelPath = null
let loadedAccelerator = null
let requestQueue = Promise.resolve()

process.on('uncaughtException', (error) => {
  stderr.write(`[whisper-runtime] uncaught exception: ${formatError(error)}\n`)
  process.exit(1)
})

process.on('unhandledRejection', (error) => {
  stderr.write(`[whisper-runtime] unhandled rejection: ${formatError(error)}\n`)
  process.exit(1)
})

const reader = createInterface({
  input: stdin,
  crlfDelay: Infinity,
  terminal: false
})

reader.on('line', (line) => {
  requestQueue = requestQueue
    .then(() => handleLine(line))
    .catch((error) => {
      stderr.write(`[whisper-runtime] request queue error: ${formatError(error)}\n`)
    })
})

reader.on('close', () => {
  void requestQueue.then(() => releaseContext()).finally(() => process.exit(0))
})

async function handleLine(line) {
  const trimmed = line.trim()
  if (!trimmed) return

  let request
  try {
    request = JSON.parse(trimmed)
  } catch {
    stderr.write(`[whisper-runtime] invalid request JSON: ${trimmed}\n`)
    return
  }

  if (!request || typeof request.id !== 'string' || typeof request.type !== 'string') {
    stderr.write('[whisper-runtime] invalid request shape\n')
    return
  }

  try {
    const response = await handleRequest(request)
    writeResponse({
      id: request.id,
      ok: true,
      ...response
    })

    if (request.type === 'shutdown') {
      process.exit(0)
    }
  } catch (error) {
    writeResponse({
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : 'Whisper runtime request failed.',
      code: getErrorCode(request.type)
    })
  }
}

async function handleRequest(request) {
  switch (request.type) {
    case 'configure':
      return configure(request)
    case 'load':
      return loadModel(request)
    case 'transcribe':
      return transcribe(request)
    case 'list_gpu_devices':
      return {
        devices: []
      }
    case 'unload':
      await releaseContext()
      return {}
    case 'shutdown':
      await releaseContext()
      return {}
    default:
      throw new Error(`Unknown Whisper runtime command: ${request.type}`)
  }
}

function configure(request) {
  const accelerator = normalizeAccelerator(request.accelerator)
  acceleratorState.accelerator = accelerator
  acceleratorState.gpuDevice = Number.isInteger(request.gpuDevice) ? request.gpuDevice : -1

  return {
    accelerator,
    gpuDevice: acceleratorState.gpuDevice
  }
}

async function loadModel(request) {
  if (typeof request.modelPath !== 'string' || request.modelPath.length === 0) {
    throw new Error('Whisper model path is required.')
  }

  if (
    context &&
    loadedModelPath === request.modelPath &&
    loadedAccelerator === acceleratorState.accelerator
  ) {
    return {
      accelerator: loadedAccelerator,
      gpuDevice: acceleratorState.gpuDevice
    }
  }

  await releaseContext()
  const loaded = await initContext(request.modelPath)
  context = loaded.context
  loadedModelPath = request.modelPath
  loadedAccelerator = loaded.accelerator

  return {
    accelerator: loadedAccelerator,
    gpuDevice: acceleratorState.gpuDevice
  }
}

async function initContext(modelPath) {
  if (acceleratorState.accelerator === 'cpu') {
    return {
      accelerator: 'cpu',
      context: await initWhisper({ filePath: modelPath, useGpu: false }, 'default')
    }
  }

  try {
    return {
      accelerator: 'gpu',
      context: await initWhisper({ filePath: modelPath, useGpu: true }, 'vulkan')
    }
  } catch (error) {
    if (acceleratorState.accelerator !== 'auto') throw error

    stderr.write(
      `[whisper-runtime] Vulkan load failed, falling back to CPU: ${formatError(error)}\n`
    )
    return {
      accelerator: 'cpu',
      context: await initWhisper({ filePath: modelPath, useGpu: false }, 'default')
    }
  }
}

async function transcribe(request) {
  if (!context) throw new Error('Whisper model is not loaded.')
  if (typeof request.audioFilePath !== 'string' || request.audioFilePath.length === 0) {
    throw new Error('Whisper audio file path is required.')
  }

  const startedAt = Date.now()
  const { promise } = context.transcribeFile(request.audioFilePath, {
    language: request.language ?? 'auto',
    prompt: request.initialPrompt ?? undefined,
    temperature: 0,
    translate: Boolean(request.translate)
  })
  const result = await promise
  const text = result?.result?.trim() ?? ''
  if (!text) throw new Error('Whisper returned an empty transcript.')

  return {
    accelerator: loadedAccelerator ?? acceleratorState.accelerator,
    durationMs: Date.now() - startedAt,
    gpuDevice: acceleratorState.gpuDevice,
    language: result.language,
    text
  }
}

async function releaseContext() {
  if (!context) {
    loadedModelPath = null
    loadedAccelerator = null
    return
  }

  const currentContext = context
  context = null
  loadedModelPath = null
  loadedAccelerator = null
  await currentContext.release()
}

function writeResponse(response) {
  stdout.write(`${JSON.stringify(response)}\n`)
}

function normalizeAccelerator(value) {
  if (value === 'auto' || value === 'cpu' || value === 'gpu') return value

  return 'gpu'
}

function getErrorCode(commandType) {
  switch (commandType) {
    case 'configure':
      return 'configuration_failed'
    case 'load':
      return 'model_load_failed'
    case 'transcribe':
      return 'transcription_failed'
    case 'shutdown':
    case 'unload':
      return 'shutdown_failed'
    default:
      return 'runtime_failed'
  }
}

function formatError(error) {
  if (error instanceof Error) return error.stack ?? error.message

  return String(error)
}
