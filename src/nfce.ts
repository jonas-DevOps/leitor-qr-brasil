import { findPortal, isNfcePortal } from './portals.js'
import type { NfceUf } from './portals.js'

export const maxCodeLength = 4096
const keyPattern = /^\d{6}[A-Z0-9]{12}\d{26}$/

export type NfceVersion = 2 | 3
export interface NfceCode {
  uf: NfceUf
  version: NfceVersion
  emission: 'normal' | 'offline'
  key: string
  url: string
}

const messages = {
  INVALID_URL: 'Informe o link completo do QR Code do cupom NFC-e.',
  INVALID_ENCODING: 'O link do cupom possui uma codificação inválida.',
  UNSUPPORTED_VERSION: 'Use um QR Code NFC-e versão 2 ou 3.',
  UNSUPPORTED_ENVIRONMENT: 'O leitor fiscal aceita cupons do ambiente de produção.',
  PORTAL_MISMATCH: 'O endereço do cupom não corresponde ao portal cadastrado para a UF.',
  INVALID_KEY: 'A chave do cupom não passou na validação.',
  INVALID_LAYOUT: 'Os campos do QR Code NFC-e não seguem o leiaute esperado.',
  TOO_LONG: 'O código ultrapassa o tamanho permitido.',
} as const

export class NfceError extends Error {
  constructor(public readonly code: keyof typeof messages) {
    super(messages[code])
    this.name = 'NfceError'
  }
}

function modulo11(value: string, maxWeight: number): number {
  let sum = 0
  let weight = 2
  for (let i = value.length - 1; i >= 0; i -= 1) {
    sum += (value.charCodeAt(i) - 48) * weight
    weight = weight === maxWeight ? 2 : weight + 1
  }
  const remainder = sum % 11
  return remainder < 2 ? 0 : 11 - remainder
}

function validCnpj(value: string): boolean {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(value) || /^(\d)\1{13}$/.test(value)) return false
  return modulo11(value.slice(0, 12), 9) === Number(value[12])
    && modulo11(value.slice(0, 13), 9) === Number(value[13])
}

function validRecipient(type: string, value: string): boolean {
  if (type === '' || type === '3') return value === ''
  if (type === '1') return validCnpj(value)
  return type === '2' && /^\d{11}$/.test(value)
}

function validSignatureShape(value: string): boolean {
  if (!/^[A-Za-z0-9+/_-]{170,684}={0,2}$/.test(value)) return false
  try {
    const bytes = atob(value.replace(/-/g, '+').replace(/_/g, '/')).length
    return bytes >= 128 && bytes <= 512
  } catch {
    return false
  }
}

function validCscFields(id: string, hash: string): boolean {
  return /^[1-9]\d{0,5}$/.test(id) && /^[a-f\d]{40}$/i.test(hash)
}

function validLayout(fields: string[], version: NfceVersion, emission: NfceCode['emission']): boolean {
  const [, , , first = '', second = '', third = '', fourth = '', fifth = ''] = fields
  if (emission === 'normal') {
    return version === 3 ? fields.length === 3 : fields.length === 5 && validCscFields(first, second)
  }

  const validDay = /^(0[1-9]|[12]\d|3[01])$/.test(first)
  const validTotal = second.length <= 15 && /^\d+(?:\.\d{1,2})?$/.test(second) && Number(second) > 0
  if (fields.length !== 8 || !validDay || !validTotal) return false

  if (version === 2) return /^[a-f\d]{56}$/i.test(third) && validCscFields(fourth, fifth)
  return validRecipient(third, fourth) && validSignatureShape(fifth)
}

function readPayload(url: URL): string {
  // A leitura direta da query preserva '+' em assinaturas Base64 impressas.
  try {
    return decodeURIComponent(url.search.slice(3))
  } catch {
    throw new NfceError('INVALID_ENCODING')
  }
}

export function looksLikeNfce(url: URL): boolean {
  if (isNfcePortal(url)) return true
  return /^\d{6}[A-Z0-9]{12}\d{26}\|/.test(url.searchParams.get('p') ?? '')
}

export function parseNfceQr(raw: string): NfceCode {
  const input = raw.trim()
  if (input.length > maxCodeLength) throw new NfceError('TOO_LONG')
  if (!/^https?:\/\/[^/]/i.test(input) || /[\u0000-\u0020\u007f\\#]/u.test(input)) {
    throw new NfceError('INVALID_URL')
  }

  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw new NfceError('INVALID_URL')
  }

  if (url.port || url.username || url.password || !url.search.startsWith('?p=') || url.search.includes('&')) {
    throw new NfceError('INVALID_URL')
  }

  const fields = readPayload(url).split('|')
  const [key = '', rawVersion, environment] = fields
  if (rawVersion !== '2' && rawVersion !== '3') throw new NfceError('UNSUPPORTED_VERSION')
  if (environment !== '1') throw new NfceError('UNSUPPORTED_ENVIRONMENT')

  if (!keyPattern.test(key) || key.slice(20, 22) !== '65'
      || !validCnpj(key.slice(6, 20)) || modulo11(key.slice(0, -1), 9) !== Number(key[43])) {
    throw new NfceError('INVALID_KEY')
  }

  const version = rawVersion === '2' ? 2 : 3
  const emissionType = key[34]
  if (emissionType !== '1' && emissionType !== '9') throw new NfceError('INVALID_LAYOUT')
  const emission = emissionType === '1' ? 'normal' : 'offline'
  if (!validLayout(fields, version, emission)) throw new NfceError('INVALID_LAYOUT')

  const portal = findPortal(url, key.slice(0, 2))
  if (!portal) throw new NfceError('PORTAL_MISMATCH')
  const [uf, , host, path] = portal
  const canonicalUrl = 'https://' + host + path + '?p=' + encodeURIComponent(fields.join('|'))
  if (canonicalUrl.length > maxCodeLength) throw new NfceError('TOO_LONG')
  return { uf, version, emission, key, url: canonicalUrl }
}
