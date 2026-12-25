// Cadastro de rotas de produção usado pelo NuPrecin. Novas rotas exigem revisão da UF.
const portals = [
  ['AC', '12', 'www.sefaznet.ac.gov.br', '/nfce/qrcode'],
  ['AL', '27', 'nfce.sefaz.al.gov.br', '/QRCode/consultarNFCe.jsp'],
  ['AM', '13', 'sistemas.sefaz.am.gov.br', '/nfceweb/consultarNFCe.jsp'],
  ['AP', '16', 'www.sefaz.ap.gov.br', '/nfce/nfcep.php'],
  ['BA', '29', 'nfe.sefaz.ba.gov.br', '/servicos/nfce/qrcode.aspx'],
  ['CE', '23', 'nfce.sefaz.ce.gov.br', '/pages/ShowNFCe.html'],
  ['DF', '53', 'www.fazenda.df.gov.br', '/nfce/qrcode'],
  ['ES', '32', 'app.sefaz.es.gov.br', '/ConsultaNFCe/qrcode.aspx'],
  ['GO', '52', 'nfeweb.sefaz.go.gov.br', '/nfeweb/sites/nfce/danfeNFCe'],
  ['MA', '21', 'www.nfce.sefaz.ma.gov.br', '/portal/consultarNFCe.jsp'],
  ['MG', '31', 'portalsped.fazenda.mg.gov.br', '/portalnfce/sistema/qrcode.xhtml'],
  ['MS', '50', 'www.dfe.ms.gov.br', '/nfce/qrcode'],
  ['MT', '51', 'www.sefaz.mt.gov.br', '/nfce/consultanfce'],
  ['PA', '15', 'appnfc.sefa.pa.gov.br', '/portal/view/consultas/nfce/nfceForm.seam'],
  ['PB', '25', 'www.sefaz.pb.gov.br', '/nfce'],
  ['PE', '26', 'nfce.sefaz.pe.gov.br', '/nfce/consulta'],
  ['PI', '22', 'www.sefaz.pi.gov.br', '/nfce/qrcode'],
  ['PR', '41', 'www.fazenda.pr.gov.br', '/nfce/qrcode'],
  ['RJ', '33', 'consultadfe.fazenda.rj.gov.br', '/consultaNFCe/QRCode'],
  ['RN', '24', 'nfce.set.rn.gov.br', '/consultarNFCe.aspx'],
  ['RO', '11', 'www.nfce.sefin.ro.gov.br', '/consultanfce/consulta.jsp'],
  ['RR', '14', 'www.sefaz.rr.gov.br', '/servlet/qrcode'],
  ['RS', '43', 'www.sefaz.rs.gov.br', '/NFCE/NFCE-COM.aspx'],
  ['SC', '42', 'sat.sef.sc.gov.br', '/nfce/consulta'],
  ['SE', '28', 'www.nfce.se.gov.br', '/nfce/qrcode'],
  ['SP', '35', 'www.nfce.fazenda.sp.gov.br', '/qrcode'],
  ['SP', '35', 'www.nfce.fazenda.sp.gov.br', '/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx'],
  ['TO', '17', 'www.sefaz.to.gov.br', '/nfce/qrcode'],
] as const

export type NfceUf = typeof portals[number][0]
export const nfceUfs: readonly NfceUf[] = Object.freeze([...new Set(portals.map(([uf]) => uf))])
export const nfceRegistryVersion = 1

function normalizedPath(url: URL): string {
  return url.pathname.replace(/\/$/, '')
}

export function isNfcePortal(url: URL): boolean {
  return portals.some(([, , host, path]) => url.hostname === host && normalizedPath(url) === path)
}

export function findPortal(url: URL, stateCode: string) {
  return portals.find(([, code, host, path]) =>
    stateCode === code && url.hostname === host && normalizedPath(url) === path)
}
