import './style.css'
import { classifyCode } from '../src/index.js'
import type { ScanKind } from '../src/index.js'
import { decodeImage, startCameraScanner } from '../src/browser.js'
import type { CameraSession } from '../src/browser.js'
import { demoClient, demoFiscalUrl } from './mock.js'
import samples from './samples.json' with { type: 'json' }

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const cameraButton = element<HTMLButtonElement>('camera-button')
const torchButton = element<HTMLButtonElement>('torch-button')
const video = element<HTMLVideoElement>('video')
const placeholder = element('video-placeholder')
const cameraStatus = element('camera-status')
const codeInput = element<HTMLInputElement>('code')
const fileInput = element<HTMLInputElement>('file')
const message = element('result-message')
const valueBox = element('value')
const meta = element('receipt-meta')
const consultButton = element<HTMLButtonElement>('consult-button')
const confirmButton = element<HTMLButtonElement>('confirm-button')
const preview = element('preview')
const flowStatus = element('flow-status')

let camera: CameraSession | undefined
let generation = 0

function report(target: HTMLElement, text: string, isError = false) {
  target.textContent = text
  target.dataset.error = String(isError)
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível ler o código.'
}

function closeCamera() {
  camera?.stop()
  camera = undefined
  placeholder.hidden = false
  torchButton.hidden = true
  torchButton.setAttribute('aria-pressed', 'false')
  cameraButton.textContent = 'Abrir câmera'
}

function startRead() {
  generation += 1
  closeCamera()
  report(cameraStatus, 'Aponte a câmera para um código ou escolha uma imagem.')
  meta.hidden = valueBox.hidden = consultButton.hidden = preview.hidden = flowStatus.hidden = true
  consultButton.disabled = confirmButton.disabled = false
  valueBox.textContent = ''
  return generation
}

function display(raw: string, kind: ScanKind, format?: string) {
  try {
    const result = classifyCode(raw, kind)
    if (result.kind === 'nfce') {
      const { receipt } = result
      report(message, receipt.url === demoFiscalUrl
        ? 'NFC-e fictícia reconhecida.'
        : 'NFC-e reconhecida. A consulta fiscal depende do backend do seu projeto.')
      element('receipt-uf').textContent = receipt.uf
      element('receipt-version').textContent = 'QR v' + receipt.version
      element('receipt-emission').textContent = receipt.emission === 'normal' ? 'Normal' : 'Contingência'
      meta.hidden = false
      consultButton.hidden = receipt.url !== demoFiscalUrl
      return
    }
    const title = { barcode: 'Código de barras', text: 'Texto', url: 'Endereço web' }[result.kind]
    report(message, format ? title + ' · ' + format : title)
    valueBox.textContent = result.value
    valueBox.hidden = false
  } catch (error) {
    report(message, errorMessage(error), true)
  }
}

cameraButton.addEventListener('click', () => {
  if (camera) {
    startRead()
    report(message, 'A câmera foi fechada.')
    return
  }

  const id = startRead()
  report(message, 'Aguardando leitura.')
  report(cameraStatus, 'Solicitando acesso à câmera…')
  cameraButton.textContent = 'Fechar câmera'
  const session = startCameraScanner(video, {
    onScan(result) {
      if (id !== generation) return
      closeCamera()
      report(cameraStatus, 'Código encontrado. Câmera encerrada.')
      display(result.value, result.kind, result.format)
    },
    onStop(reason) {
      if (id !== generation) return
      closeCamera()
      report(cameraStatus, reason === 'hidden' ? 'Câmera pausada. Abra novamente para continuar.'
        : 'A câmera foi interrompida. Abra novamente ou use uma imagem.', reason !== 'hidden')
      report(message, 'A leitura pela câmera foi interrompida.')
    },
  })
  camera = session
  void session.ready.then(() => {
    if (camera !== session) return
    placeholder.hidden = true
    torchButton.hidden = !session.hasTorch
    report(cameraStatus, 'Aponte a câmera para um QR Code ou código de barras.')
  }).catch(error => {
    if (camera !== session) return
    closeCamera()
    report(cameraStatus, errorMessage(error), true)
    report(message, 'Use o envio de imagem ou a entrada manual.')
  })
})

torchButton.addEventListener('click', async () => {
  const session = camera
  if (!session) return
  const enabled = torchButton.getAttribute('aria-pressed') !== 'true'
  torchButton.disabled = true
  try {
    await session.setTorch(enabled)
    if (camera === session) torchButton.setAttribute('aria-pressed', String(enabled))
  } catch {
    if (camera === session) report(cameraStatus, 'A lanterna está indisponível nesta câmera.', true)
  } finally {
    torchButton.disabled = false
  }
})

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0]
  if (!file) return
  fileInput.value = ''
  const id = startRead()
  report(message, 'Analisando a imagem…')
  try {
    const code = await decodeImage(file)
    if (generation === id) display(code.value, code.kind, code.format)
  } catch (error) {
    if (generation === id) report(message, errorMessage(error), true)
  }
})

element<HTMLFormElement>('manual').addEventListener('submit', event => {
  event.preventDefault()
  startRead()
  display(codeInput.value, 'manual')
})

for (const [button, raw] of [
  ['sample-text', samples.text],
  ['sample-fiscal', samples.fiscalUrl],
  ['sample-barcode', samples.barcode],
] as const) {
  element(button).addEventListener('click', () => {
    startRead()
    display(raw, 'manual')
  })
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

consultButton.addEventListener('click', async () => {
  const id = generation
  consultButton.disabled = true
  flowStatus.hidden = true
  try {
    const data = await demoClient.consult(demoFiscalUrl)
    if (generation !== id) return
    element('preview-name').textContent = data.nome
    element('preview-items').replaceChildren(...data.itens.map(item => {
      const line = document.createElement('li')
      line.textContent = item.quantidade + ' × ' + item.nome + ' · ' + currency.format(item.total)
      return line
    }))
    preview.hidden = false
    consultButton.hidden = true
  } catch (error) {
    if (generation !== id) return
    flowStatus.hidden = false
    report(flowStatus, errorMessage(error), true)
    consultButton.disabled = false
  }
})

confirmButton.addEventListener('click', async () => {
  const id = generation
  confirmButton.disabled = true
  flowStatus.hidden = false
  report(flowStatus, 'Confirmando simulação…')
  try {
    const result = await demoClient.importReceipt(demoFiscalUrl)
    if (generation !== id) return
    preview.hidden = true
    report(flowStatus, result.mensagem)
  } catch (error) {
    if (generation !== id) return
    report(flowStatus, errorMessage(error), true)
    confirmButton.disabled = false
  }
})

window.addEventListener('pagehide', closeCamera)
