import { writeFile } from 'node:fs/promises'
import QRCode from 'qrcode'

function digit(value) {
  const sum = [...value].reverse().reduce((total, char, index) => total + (index % 8 + 2) * Number(char), 0)
  const mod = sum % 11
  return mod < 2 ? 0 : 11 - mod
}

// Dados construídos para a demonstração, sem consulta a cadastro ou emissão fiscal.
const cnpjBase = '999900000001'
const withFirstDigit = cnpjBase + digit(cnpjBase)
const cnpj = withFirstDigit + digit(withFirstDigit)
const baseKey = '522612' + cnpj + '65001000000001112345678'
const key = baseKey + digit(baseKey)
const fiscalUrl = 'https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe?p=' + key + '|3|1'
const text = 'Olá! Este é um QR de exemplo do Leitor QR Brasil.'
const samples = { key, cnpj, fiscalUrl, text, barcode: '7891234567895' }

await writeFile(new URL('../demo/samples.json', import.meta.url), JSON.stringify(samples, null, 2) + '\n')
for (const [name, value] of [['qr-exemplo', text], ['nfce-sintetica-go', fiscalUrl]]) {
  await QRCode.toFile(new URL('../demo/public/' + name + '.png', import.meta.url).pathname, value, {
    width: 360, margin: 4, errorCorrectionLevel: 'M',
  })
}
