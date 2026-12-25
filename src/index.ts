import { looksLikeNfce, maxCodeLength, parseNfceQr } from './nfce.js'
import type { NfceCode } from './nfce.js'

export { NfceError, parseNfceQr } from './nfce.js'
export type { NfceCode, NfceVersion } from './nfce.js'
export { nfceRegistryVersion, nfceUfs } from './portals.js'
export type { NfceUf } from './portals.js'

export type ScanKind = 'qr' | 'barcode' | 'manual'
export type CodeResult =
  | { kind: 'nfce'; receipt: NfceCode }
  | { kind: 'barcode'; value: string }
  | { kind: 'url'; value: string }
  | { kind: 'text'; value: string }

export function classifyCode(raw: string, kind: ScanKind = 'manual'): CodeResult {
  const value = raw.trim()
  if (!value || value.length > maxCodeLength) throw new Error('Informe um código de 1 a 4096 caracteres.')

  if (/^https?:/i.test(value)) {
    let url: URL
    try {
      url = new URL(value)
    } catch {
      throw new Error('O código contém um endereço inválido.')
    }

    if (looksLikeNfce(url)) return { kind: 'nfce', receipt: parseNfceQr(value) }
    return { kind: 'url', value }
  }

  if (kind === 'barcode' || (kind === 'manual' && /^\d{8,14}$/.test(value))) {
    return { kind: 'barcode', value }
  }
  return { kind: 'text', value }
}
