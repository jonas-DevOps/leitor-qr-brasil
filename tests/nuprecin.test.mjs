import assert from 'node:assert/strict'
import test from 'node:test'
import samples from '../demo/samples.json' with { type: 'json' }
import { parseNfceQr } from '../dist/index.js'
import { createNuPrecinClient } from '../dist/nuprecin.js'

const url = samples.fiscalUrl
const canonicalUrl = parseNfceQr(url).url
const enabled = { versao: 1, habilitado: true, ufs: ['GO'], ufsCadastradas: ['GO', 'SP'], versoesQr: [2, 3] }
const preview = {
  chave: samples.key, cnpj: samples.cnpj, nome: 'Loja de exemplo', numero: '0', logradouro: 'Rua de exemplo',
  bairro: 'Centro', cidade: 'Cidade de exemplo', estado: 'GO', emitidoEm: '2026-12-01T10:00:00-03:00',
  itens: [{ numero: 1, codigo: '01', gtin: null, nome: 'Leite', unidade: 'UN', quantidade: 1, valorUnitario: 4, total: 4 }],
}

test('consulta as capacidades e a prévia, com confirmação independente', async () => {
  const called = []
  const importResult = { jaImportado: false, estabelecimentoId: 1, produtosCriados: 1, precosRegistrados: 1, mensagem: 'OK' }
  const client = createNuPrecinClient(async (path, opts) => {
    called.push(path)
    assert.equal(opts.headers.get('Accept'), 'application/json')
    if (path === '/cupons/capacidades') {
      assert.equal(opts.method, 'GET')
      return Response.json(enabled)
    }
    assert.equal(opts.method, 'POST')
    assert.equal(opts.headers.get('Content-Type'), 'application/json')
    assert.deepEqual(JSON.parse(opts.body), { qrCode: canonicalUrl })
    return Response.json(path === '/cupons/consultar' ? preview : importResult)
  })

  assert.deepEqual(await client.consult(url), preview)
  assert.deepEqual(called, ['/cupons/capacidades', '/cupons/consultar'])
  assert.deepEqual(await client.importReceipt(url), importResult)
  assert.deepEqual(called, ['/cupons/capacidades', '/cupons/consultar', '/cupons/capacidades', '/cupons/importar'])
})

for (const [label, caps, code] of [
  ['UF consta só em ufsCadastradas', { ...enabled, ufs: ['SP'] }, 'UF_DISABLED'],
  ['UFs habilitadas vazias', { ...enabled, ufs: [] }, 'UF_DISABLED'],
  ['versão indisponível', { ...enabled, versoesQr: [2] }, 'VERSION_DISABLED'],
  ['API legada sem campos anuncia somente GO/v2', { versao: 1, habilitado: true }, 'VERSION_DISABLED'],
  ['API desabilitada', { ...enabled, habilitado: false }, 'DISABLED'],
  ['resposta de outra versão', { ...enabled, versao: 9 }, 'INVALID_RESPONSE'],
  ['capacidades malformadas', { ...enabled, versoesQr: '3' }, 'INVALID_RESPONSE'],
]) {
  test('interrompe antes do POST quando ' + label, async () => {
    const client = createNuPrecinClient(async (path) => {
      assert.equal(path, '/cupons/capacidades')
      return Response.json(caps)
    })
    await assert.rejects(client.consult(url), { code })
    await assert.rejects(client.importReceipt(url), { code })
  })
}

test('aceita GO/v2 no contrato legado', async () => {
  const versionTwo = url.replace('|3|1', '|2|1|1|' + 'A'.repeat(40))
  const client = createNuPrecinClient(async path => Response.json(path.endsWith('capacidades')
    ? { versao: 1, habilitado: true }
    : preview))
  assert.deepEqual(await client.consult(versionTwo), preview)
})

test('repassa status e mensagem da falha HTTP', async () => {
  const client = createNuPrecinClient(async path => path.endsWith('capacidades')
    ? Response.json(enabled)
    : Response.json({ message: 'Portal ocupado.' }, { status: 429 }))
  await assert.rejects(client.consult(url), { code: 'HTTP', status: 429, message: 'Portal ocupado.' })
})

test('não confirma uma resposta incompatível ou prévia de outro cupom', async () => {
  const client = createNuPrecinClient(async path => {
    if (path.endsWith('capacidades')) return Response.json(enabled)
    if (path.endsWith('consultar')) return Response.json({ ...preview, chave: 'outra' })
    return Response.json({ success: true })
  })
  await assert.rejects(client.consult(url), { code: 'INVALID_RESPONSE' })
  await assert.rejects(client.importReceipt(url), { code: 'INVALID_RESPONSE' })
})

test('rejeita conteúdo inválido e interrompe pedidos já cancelados antes da rede', async () => {
  const client = createNuPrecinClient(async () => assert.fail('nenhuma requisição esperada'))
  await assert.rejects(client.consult('sem URL'), { code: 'INVALID_URL' })
  await assert.rejects(client.consult(url, AbortSignal.abort()), { name: 'AbortError' })
})

test('um cancelamento após iniciar capacidades impede o POST', async () => {
  const controller = new AbortController()
  const client = createNuPrecinClient(async (path, init) => {
    assert.equal(path, '/cupons/capacidades')
    controller.abort()
    assert.equal(init.signal.aborted, true)
    return Response.json(enabled)
  })
  await assert.rejects(client.consult(url, controller.signal), { name: 'AbortError' })
})
