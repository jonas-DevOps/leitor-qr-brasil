import type { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser'

type Decoder = typeof import('@zxing/browser')
type Decoded = ReturnType<BrowserMultiFormatReader['decodeFromCanvas']>

export interface ScanResult {
  value: string
  kind: 'qr' | 'barcode'
  format: string
}

export interface CameraOptions {
  onScan: (result: ScanResult) => void
  onStop?: (reason: 'hidden' | 'ended' | 'error') => void
  deviceId?: string
}

export interface CameraSession {
  /** Resolve após iniciar o decoder, ou após cancelar uma abertura pendente. */
  ready: Promise<void>
  stop(): void
  readonly hasTorch: boolean
  setTorch(enabled: boolean): Promise<void>
}

const sessions = new WeakMap<HTMLVideoElement, CameraSession>()
const frameMisses = new Set(['NotFoundException', 'ChecksumException', 'FormatException'])
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp'])

function resultFrom(decoder: Decoder, result: Decoded): ScanResult {
  const format = result.getBarcodeFormat()
  const isQr = format === decoder.BarcodeFormat.QR_CODE || format === decoder.BarcodeFormat.MICRO_QR_CODE
  return { value: result.getText(), kind: isQr ? 'qr' : 'barcode', format: decoder.BarcodeFormat[format] }
}

function cameraError(cause: unknown): Error {
  const name = cause instanceof Error ? cause.name : ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return new Error('Acesso à câmera negado. Libere a permissão ou use imagem ou entrada manual.', { cause })
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return new Error('A câmera solicitada não está disponível neste dispositivo.', { cause })
  }
  return new Error('Não foi possível abrir a câmera. Confira se outro aplicativo está usando a câmera e tente novamente.', { cause })
}

/** Começa após uma ação do usuário. A sessão é encerrada na primeira leitura. */
export function startCameraScanner(video: HTMLVideoElement, options: CameraOptions): CameraSession {
  sessions.get(video)?.stop()
  let stopped = false
  let stream: MediaStream | undefined
  let track: MediaStreamTrack | undefined
  let controls: IScannerControls | undefined

  function stop() {
    if (stopped) return
    stopped = true
    document.removeEventListener('visibilitychange', onVisibility)
    track?.removeEventListener('ended', onEnded)
    const previousControls = controls
    controls = undefined
    if (sessions.get(video) === session) sessions.delete(video)
    for (const item of stream?.getTracks() ?? []) item.stop()
    if (stream && video.srcObject === stream) {
      video.pause()
      video.srcObject = null
    }
    previousControls?.stop()
  }

  function stopAutomatically(reason: 'hidden' | 'ended' | 'error') {
    if (stopped) return
    stop()
    queueMicrotask(() => options.onStop?.(reason))
  }

  function onVisibility() {
    if (document.hidden) stopAutomatically('hidden')
  }

  function onEnded() {
    stopAutomatically('ended')
  }

  async function open() {
    if (stopped) return
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      stop()
      throw new Error('Abra a página por HTTPS ou localhost para usar a câmera.')
    }

    try {
      const decoder = await import('@zxing/browser')
      if (stopped) return
      const selection = options.deviceId
        ? { deviceId: { exact: options.deviceId } }
        : { facingMode: { ideal: 'environment' } }
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { ...selection, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      if (stopped) {
        for (const item of acquired.getTracks()) item.stop()
        return
      }

      stream = acquired
      track = stream.getVideoTracks()[0]
      if (!track) throw new Error('A câmera não retornou vídeo.')
      track.addEventListener('ended', onEnded)
      video.playsInline = true
      video.muted = true
      video.srcObject = stream

      const reader = new decoder.BrowserMultiFormatReader()
      const activeControls = await reader.decodeFromVideoElement(video, (result, error, loop) => {
        controls ??= loop
        if (stopped) {
          loop.stop()
          controls = undefined
          return
        }

        if (result) {
          const code = resultFrom(decoder, result)
          stop()
          queueMicrotask(() => options.onScan(code))
          return
        }

        const kind = (error as Error & { getKind?: () => string } | undefined)?.getKind?.()
        if (error && !frameMisses.has(kind ?? error.name)) stopAutomatically('error')
      })

      if (stopped) {
        if (controls) activeControls.stop()
        controls = undefined
      } else {
        controls = activeControls
      }
    } catch (cause) {
      if (stopped) return
      stop()
      throw cameraError(cause)
    }
  }

  const session: CameraSession = {
    ready: Promise.resolve().then(open),
    stop,
    get hasTorch() {
      const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined
      return !stopped && capabilities?.torch === true
    },
    async setTorch(enabled) {
      if (!track || !session.hasTorch) throw new Error('Esta câmera não disponibiliza lanterna.')
      await track.applyConstraints({ advanced: [{ torch: enabled } as MediaTrackConstraintSet] })
    },
  }

  sessions.set(video, session)
  document.addEventListener('visibilitychange', onVisibility)
  if (document.hidden) onVisibility()
  return session
}

export async function decodeImage(file: Blob): Promise<ScanResult> {
  if (!imageTypes.has(file.type)) throw new Error('Selecione uma imagem PNG, JPEG ou WebP.')
  if (file.size === 0 || file.size > 10 * 1024 * 1024) throw new Error('Use uma imagem de até 10 MiB.')
  const decoder = await import('@zxing/browser')
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = objectUrl
    await image.decode()
    if (image.naturalWidth * image.naturalHeight > 24_000_000) {
      throw new Error('A imagem deve ter até 24 megapixels.')
    }
    try {
      const reader = new decoder.BrowserMultiFormatReader()
      return resultFrom(decoder, await reader.decodeFromImageElement(image))
    } catch (cause) {
      throw new Error('Nenhum código legível foi encontrado. Use uma foto nítida e enquadre o código inteiro.', { cause })
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
