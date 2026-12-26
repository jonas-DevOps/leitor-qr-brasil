import { createNuPrecinClient } from '../src/nuprecin.js'
import type { ReceiptPreview } from '../src/nuprecin.js'
import { nfceUfs, parseNfceQr } from '../src/index.js'
import samples from './samples.json' with { type: 'json' }

const demoReceipt = parseNfceQr(samples.fiscalUrl)
let confirmed = false

const preview: ReceiptPreview = {
  chave: samples.key, cnpj: samples.cnpj, nome: 'Mercado de Exemplo',
  logradouro: 'Rua de Demonstração', numero: '100', bairro: 'Centro',
  cidade: 'Cidade de Exemplo', estado: 'GO', emitidoEm: '2026-12-01T10:00:00-03:00',
  itens: [
    { numero: 1, codigo: 'A01', gtin: null, nome: 'Arroz', unidade: 'UN', quantidade: 1, valorUnitario: 9.9, total: 9.9 },
    { numero: 2, codigo: 'B01', gtin: null, nome: 'Leite', unidade: 'UN', quantidade: 2, valorUnitario: 4.5, total: 9 },
  ],
}

export const demoClient = createNuPrecinClient(async (path, init) => {
  if (path === '/cupons/capacidades') {
    return Response.json({ versao: 1, habilitado: true, ufs: ['GO'], ufsCadastradas: nfceUfs, versoesQr: [3] })
  }
  const { qrCode } = JSON.parse(String(init.body))
  if (qrCode !== demoReceipt.url) return Response.json({ message: 'Use a NFC-e fictícia da demonstração.' }, { status: 422 })
  if (path === '/cupons/consultar') return Response.json(preview)
  if (path === '/cupons/importar') {
    const jaImportado = confirmed
    confirmed = true
    return Response.json({
      jaImportado, estabelecimentoId: 1, produtosCriados: 0, precosRegistrados: 0,
      mensagem: jaImportado ? 'Este exemplo já foi confirmado nesta sessão.' : 'Simulação concluída. Nenhum dado foi gravado.',
    })
  }
  return new Response(null, { status: 404 })
})

export const demoFiscalUrl = demoReceipt.url
