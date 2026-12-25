import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyCode, nfceUfs, parseNfceQr } from '../dist/index.js'

const portals = [
  ['AC', '12', 'https://www.sefaznet.ac.gov.br/nfce/qrcode'],
  ['AL', '27', 'https://nfce.sefaz.al.gov.br/QRCode/consultarNFCe.jsp'],
  ['AM', '13', 'https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp'],
  ['AP', '16', 'https://www.sefaz.ap.gov.br/nfce/nfcep.php'],
  ['BA', '29', 'https://nfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx'],
  ['CE', '23', 'https://nfce.sefaz.ce.gov.br/pages/ShowNFCe.html'],
  ['DF', '53', 'https://www.fazenda.df.gov.br/nfce/qrcode'],
  ['ES', '32', 'https://app.sefaz.es.gov.br/ConsultaNFCe/qrcode.aspx'],
  ['GO', '52', 'https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe'],
  ['MA', '21', 'https://www.nfce.sefaz.ma.gov.br/portal/consultarNFCe.jsp'],
  ['MG', '31', 'https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml'],
  ['MS', '50', 'https://www.dfe.ms.gov.br/nfce/qrcode'],
  ['MT', '51', 'https://www.sefaz.mt.gov.br/nfce/consultanfce'],
  ['PA', '15', 'https://appnfc.sefa.pa.gov.br/portal/view/consultas/nfce/nfceForm.seam'],
  ['PB', '25', 'https://www.sefaz.pb.gov.br/nfce'],
  ['PE', '26', 'https://nfce.sefaz.pe.gov.br/nfce/consulta'],
  ['PI', '22', 'https://www.sefaz.pi.gov.br/nfce/qrcode'],
  ['PR', '41', 'https://www.fazenda.pr.gov.br/nfce/qrcode'],
  ['RJ', '33', 'https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode'],
  ['RN', '24', 'https://nfce.set.rn.gov.br/consultarNFCe.aspx'],
  ['RO', '11', 'https://www.nfce.sefin.ro.gov.br/consultanfce/consulta.jsp'],
  ['RR', '14', 'https://www.sefaz.rr.gov.br/servlet/qrcode'],
  ['RS', '43', 'https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx'],
  ['SC', '42', 'https://sat.sef.sc.gov.br/nfce/consulta'],
  ['SE', '28', 'https://www.nfce.se.gov.br/nfce/qrcode'],
  ['SP', '35', 'https://www.nfce.fazenda.sp.gov.br/qrcode'],
  ['SP', '35', 'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx'],
  ['TO', '17', 'https://www.sefaz.to.gov.br/nfce/qrcode'],
]

function accessKey(code, emission = '1') {
  const base = code + '2612' + '12345678000195' + '65001000002000' + emission + '12345678'
  let sum = 0
  for (let i = 0; i < base.length; i++) sum += Number(base[42 - i]) * (2 + i % 8)
  const mod = 11 - sum % 11
  return base + (mod > 9 ? 0 : mod)
}

const goPortal = portals.find(([uf]) => uf === 'GO')[2]
const goKey = accessKey('52')
const goLink = goPortal + '?p=' + goKey + '|3|1'

test('o registro tem 27 UFs e a chave confere com todas as rotas cadastradas', () => {
  assert.equal(nfceUfs.length, 27)
  assert.deepEqual(nfceUfs, [...new Set(portals.map(([uf]) => uf))])
  for (const [uf, code, base] of portals) {
    const key = accessKey(code)
    const receipt = parseNfceQr(base + '?p=' + key + '|3|1')
    assert.deepEqual({ uf: receipt.uf, key: receipt.key, version: receipt.version }, { uf, key, version: 3 })
  }
})

test('reconhece v2 normal e normaliza HTTP para HTTPS, URL codificada e barra final', () => {
  const payload = goKey + '|2|1|1|' + 'ab'.repeat(20)
  const link = goPortal.replace('https:', 'http:') + '/?p=' + encodeURIComponent(payload)
  const parsed = parseNfceQr(link)
  assert.deepEqual(parsed, { uf: 'GO', key: goKey, version: 2, emission: 'normal', url: goPortal + '?p=' + encodeURIComponent(payload) })
})

test('reconhece NFC-e v2 em contingência', () => {
  const payload = [accessKey('52', '9'), '2', '1', '31', '15.10', 'A'.repeat(56), '123456', '1'.repeat(40)].join('|')
  assert.equal(parseNfceQr(goPortal + '?p=' + payload).emission, 'offline')
})

test('preserva o sinal + do campo Base64 no QR v3 em contingência', () => {
  const signature = Buffer.alloc(128, 251).toString('base64')
  assert.ok(signature.includes('+'))
  const payload = [accessKey('52', '9'), '3', '1', '01', '1.99', '', '', signature].join('|')
  const parsed = parseNfceQr(goPortal + '?p=' + payload)
  assert.equal(parsed.emission, 'offline')
  assert.equal(decodeURIComponent(new URL(parsed.url).search.slice(3)), payload)
})

test('reconhece chave alfanumérica com os dígitos verificadores de CNPJ e da chave', () => {
  // Exemplo de CNPJ da nota técnica, em uma chave criada para o teste.
  const key = '52261212ABC34501DE35650010000000011123456782'
  assert.equal(parseNfceQr(goPortal + '?p=' + key + '|3|1').key, key)
  assert.throws(() => parseNfceQr(goPortal + '?p=' + key.slice(0, -1) + '0|3|1'), { code: 'INVALID_KEY' })
})

test('classifica texto, link comum, código numérico e leitura física sem abrir o link', () => {
  assert.deepEqual(classifyCode('  olá  '), { kind: 'text', value: 'olá' })
  assert.deepEqual(classifyCode('https://example.com'), { kind: 'url', value: 'https://example.com' })
  assert.deepEqual(classifyCode('00001234'), { kind: 'barcode', value: '00001234' })
  assert.deepEqual(classifyCode('X-231', 'barcode'), { kind: 'barcode', value: 'X-231' })
  assert.deepEqual(classifyCode('12345678', 'qr'), { kind: 'text', value: '12345678' })
  assert.equal(classifyCode(goLink).kind, 'nfce')
  assert.throws(() => classifyCode(''.padEnd(4097, 'x')))
})

const invalid = [
  ['versão desconhecida', goLink.replace('|3|', '|4|'), 'UNSUPPORTED_VERSION'],
  ['ambiente de homologação', goLink.slice(0, -1) + '2', 'UNSUPPORTED_ENVIRONMENT'],
  ['UF divergente', goPortal + '?p=' + accessKey('35') + '|3|1', 'PORTAL_MISMATCH'],
  ['origem semelhante', goLink.replace('.gov.br', '.gov.br.example.com'), 'PORTAL_MISMATCH'],
  ['rota divergente', goLink.replace('danfeNFCe', 'outra'), 'PORTAL_MISMATCH'],
  ['porta não padrão', goLink.replace('.gov.br', '.gov.br:8443'), 'INVALID_URL'],
  ['fragmento', goLink + '#', 'INVALID_URL'],
  ['credenciais no endereço', goLink.replace('https://', 'https://x:y@'), 'INVALID_URL'],
  ['parâmetro adicional', goLink + '&x=1', 'INVALID_URL'],
  ['codificação defeituosa', goLink + '%', 'INVALID_ENCODING'],
  ['leiaute excedente', goLink + '|1', 'INVALID_LAYOUT'],
  ['dígito verificador alterado', goLink.replace(goKey, goKey.slice(0, -1) + ((Number(goKey[43]) + 1) % 10)), 'INVALID_KEY'],
]

for (const [name, url, code] of invalid) {
  test('rejeita ' + name, () => assert.throws(() => parseNfceQr(url), { code }))
}

test('um link que se apresenta como fiscal jamais cai no fluxo de link comum depois de falhar', () => {
  assert.throws(() => classifyCode(goLink.replace('.gov.br', '.gov.br.example.com')), { code: 'PORTAL_MISMATCH' })
  assert.throws(() => classifyCode(goPortal + '?p=incompleto'), { code: 'UNSUPPORTED_VERSION' })
})
