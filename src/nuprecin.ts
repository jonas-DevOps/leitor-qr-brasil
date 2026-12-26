import { nfceUfs, parseNfceQr } from './index.js'
import type { NfceCode, NfceUf, NfceVersion } from './index.js'

export type ReceiptRequest = (path: string, options: RequestInit) => Promise<Response>

export interface ReceiptCapabilities {
  enabled: boolean
  enabledUfs: readonly NfceUf[]
  registeredUfs?: readonly NfceUf[]
  qrVersions: readonly NfceVersion[]
}

export interface ReceiptItem {
  numero: number
  codigo: string
  gtin: string | null
  nome: string
  unidade: string
  quantidade: number
  valorUnitario: number
  total: number
}

export interface ReceiptPreview {
  chave: string
  cnpj: string
  nome: string
  logradouro: string
  numero: string
  bairro: string
  cidade: string
  estado: string
  cep?: string | null
  emitidoEm: string
  itens: ReceiptItem[]
}

export interface ReceiptImportResult {
  jaImportado: boolean
  estabelecimentoId: number
  produtosCriados: number
  precosRegistrados: number
  mensagem: string
}

type ApiErrorCode = 'HTTP' | 'INVALID_RESPONSE' | 'DISABLED' | 'UF_DISABLED' | 'VERSION_DISABLED'

export class ReceiptApiError extends Error {
  constructor(public readonly code: ApiErrorCode, message: string, public readonly status?: number) {
    super(message)
    this.name = 'ReceiptApiError'
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUf(value: unknown): value is NfceUf {
  return nfceUfs.some(uf => uf === value)
}

function invalidResponse() {
  return new ReceiptApiError('INVALID_RESPONSE', 'O servidor retornou uma resposta de cupom em formato inesperado.')
}

function numericFields(data: Record<string, unknown>, fields: string[]): boolean {
  return fields.every(field => typeof data[field] === 'number' && Number.isFinite(data[field]))
}

function textFields(data: Record<string, unknown>, fields: string[]): boolean {
  return fields.every(field => typeof data[field] === 'string')
}

function isItem(data: unknown): data is ReceiptItem {
  return isObject(data) && numericFields(data, ['numero', 'quantidade', 'valorUnitario', 'total'])
    && textFields(data, ['codigo', 'nome', 'unidade']) && (data.gtin === null || typeof data.gtin === 'string')
}

function isPreview(data: unknown): data is ReceiptPreview {
  return isObject(data)
    && textFields(data, ['chave', 'cnpj', 'nome', 'logradouro', 'numero', 'bairro', 'cidade', 'estado', 'emitidoEm'])
    && (data.cep == null || typeof data.cep === 'string')
    && Array.isArray(data.itens) && data.itens.every(isItem)
}

function isImportResult(data: unknown): data is ReceiptImportResult {
  return isObject(data) && typeof data.jaImportado === 'boolean' && typeof data.mensagem === 'string'
    && numericFields(data, ['estabelecimentoId', 'produtosCriados', 'precosRegistrados'])
}

export function createNuPrecinClient(request: ReceiptRequest) {
  async function json(path: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(35_000)
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
    requestSignal.throwIfAborted()
    const headers = new Headers(init.headers)
    headers.set('Accept', 'application/json')
    const response = await request(path, { ...init, headers, signal: requestSignal })
    requestSignal.throwIfAborted()
    if (!response.ok) {
      const detail: unknown = await response.json().catch(() => null)
      requestSignal.throwIfAborted()
      const message = isObject(detail) && typeof detail.message === 'string' && detail.message.trim()
        ? detail.message : 'Não foi possível concluir a operação de cupom.'
      throw new ReceiptApiError('HTTP', message, response.status)
    }

    try {
      const data: unknown = await response.json()
      requestSignal.throwIfAborted()
      return data
    } catch (cause) {
      requestSignal.throwIfAborted()
      if (cause instanceof SyntaxError) throw invalidResponse()
      throw cause
    }
  }

  async function capabilities(signal?: AbortSignal): Promise<ReceiptCapabilities> {
    const data = await json('/cupons/capacidades', { method: 'GET' }, signal)
    if (!isObject(data) || data.versao !== 1 || typeof data.habilitado !== 'boolean'
        || (data.ufs !== undefined && !Array.isArray(data.ufs))
        || (data.versoesQr !== undefined && !Array.isArray(data.versoesQr))) {
      throw invalidResponse()
    }

    // Contrato legado: quando os campos faltam, o piloto original oferecia GO/v2.
    const states = Array.isArray(data.ufs) ? data.ufs.filter(isUf) : ['GO' as const]
    const versions = Array.isArray(data.versoesQr)
      ? data.versoesQr.filter((value): value is NfceVersion => value === 2 || value === 3)
      : [2 as const]
    return {
      enabled: data.habilitado,
      enabledUfs: data.habilitado ? states : [],
      registeredUfs: Array.isArray(data.ufsCadastradas) ? data.ufsCadastradas.filter(isUf) : undefined,
      qrVersions: versions,
    }
  }

  async function eligible(raw: string, signal?: AbortSignal): Promise<NfceCode> {
    const receipt = parseNfceQr(raw)
    const supported = await capabilities(signal)
    if (!supported.enabled) throw new ReceiptApiError('DISABLED', 'A importação de cupons está desabilitada no backend.')
    if (!supported.enabledUfs.includes(receipt.uf)) {
      throw new ReceiptApiError('UF_DISABLED', 'O cupom foi reconhecido, mas a consulta de ' + receipt.uf + ' ainda está indisponível.')
    }
    if (!supported.qrVersions.includes(receipt.version)) {
      throw new ReceiptApiError('VERSION_DISABLED', 'O backend ainda não aceita esta versão de QR Code.')
    }
    return receipt
  }

  function post(path: string, receipt: NfceCode, signal?: AbortSignal) {
    return json(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrCode: receipt.url }),
    }, signal)
  }

  return {
    capabilities,
    async consult(raw: string, signal?: AbortSignal): Promise<ReceiptPreview> {
      const receipt = await eligible(raw, signal)
      const data = await post('/cupons/consultar', receipt, signal)
      if (!isPreview(data) || data.chave !== receipt.key || data.estado !== receipt.uf) throw invalidResponse()
      return data
    },
    /** Chame somente após exibir os dados e receber a confirmação do usuário. */
    async importReceipt(raw: string, signal?: AbortSignal): Promise<ReceiptImportResult> {
      const receipt = await eligible(raw, signal)
      const data = await post('/cupons/importar', receipt, signal)
      if (!isImportResult(data)) throw invalidResponse()
      return data
    },
  }
}
