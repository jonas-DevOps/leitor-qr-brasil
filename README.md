# Leitor QR Brasil

O **Leitor QR Brasil** nasceu durante o desenvolvimento do **NuPrecin**. Tivemos dificuldade para encontrar um leitor que atendesse ao fluxo do projeto, que precisava ler códigos de barras de produtos e reconhecer QR Codes de cupons fiscais. Por isso, criamos nosso próprio leitor e organizamos o código em uma biblioteca independente para evoluir e reaproveitar em outros projetos.

A biblioteca é escrita em **TypeScript** e usa **ZXing** para decodificar imagens da câmera ou arquivos locais. Pode ser integrada a aplicações em **JavaScript, TypeScript e React**. O repositório inclui uma demonstração web com **Vite** e um adaptador opcional para consultar cupons pela API do NuPrecin.

- [Teste rápido](#teste-rápido)
- [O que funciona hoje](#o-que-funciona-hoje)
- [O que a API devolve](#o-que-a-api-devolve)
- [Onde funciona e como integrar](#onde-funciona-e-como-integrar)
- [Integração fiscal](#integração-fiscal)
- [Arquitetura e estrutura do repositório](#arquitetura-e-estrutura-do-repositório)
- [Testes e publicação](#testes-e-publicação)
- [Próximas versões](#próximas-versões)
- [Problemas comuns](#problemas-comuns)

## Teste rápido

Use **Node.js 24** e npm. Abra o PowerShell ou outro terminal na pasta que contém o `package.json` e execute os comandos abaixo.

```bash
npm ci
npm run dev
```

Abra [http://localhost:5173](http://localhost:5173) ou o endereço informado pelo Vite.

| Para testar | Na demonstração |
| --- | --- |
| QR Code de texto | Clique em **Ler QR de texto** ou envie `demo/public/qr-exemplo.png`. |
| Câmera | Clique em **Abrir câmera**, dê permissão e aponte para um código impresso ou exibido em outra tela. Ao detectar o primeiro código, a leitura encerra. |
| Código de barras | Aponte a câmera para uma embalagem ou clique em **Testar número de código de barras** para testar a entrada numérica. |
| Entrada manual | Cole o texto, a URL ou o número e clique em **Ler código**. |
| Fluxo da NFC-e | Clique em **Ler NFC-e fictícia** ou envie `demo/public/nfce-sintetica-go.png`. Depois, clique em **Consultar cupom fictício**, confira os itens e selecione **Confirmar simulação**. |

A demonstração consulta dados fictícios em memória. Ela pode ser usada sem credenciais ou backend próprio e reinicia a simulação ao recarregar a página. Para testar a câmera em um celular, abra a demo em **HTTPS**. No computador, use **localhost** ou HTTPS e permita o acesso à câmera. [Documentação de acesso à câmera](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

## O que funciona hoje

| Recurso | Cobertura da versão 0.1.0 |
| --- | --- |
| QR Code e código de barras | Leitura pela câmera e por imagens PNG, JPEG ou WebP de até 10 MiB e 24 megapixels. A captura prefere a câmera traseira e oferece lanterna quando a câmera e o navegador permitem. |
| Entrada manual | Classifica texto, endereços web, links de cupons e sequências numéricas de 8 a 14 dígitos. Preserva zeros à esquerda. |
| NFC-e, modelo 65 | Reconhece QR v2 e v3 de produção, em emissão normal ou em contingência offline. O cadastro abrange as **27 UFs**, considerando as rotas configuradas de cada portal. |
| Consulta e importação de NFC-e | Disponíveis via backend compatível. A consulta depende da UF e da versão habilitadas e de uma resposta fiscal que o backend consiga interpretar. A importação é uma chamada separada depois da confirmação do usuário. |
| NF-e, modelo 55 | Integração fiscal planejada. A versão atual aceita apenas o modelo 65 no parser fiscal. Capturar o conteúdo de um QR ou código de barras legível de um DANFE, por si só, não consulta a nota nem retorna os itens. |
| APK Android | Empacotamento planejado. A experiência móvel atual é pelo navegador. |

O reconhecimento das 27 UFs foi testado com dados sintéticos. **A consulta de cupons reais depende do documento e da homologação do portal da UF**, independentemente da rede de supermercado. A biblioteca reconhece o formato fiscal sem consultar a SEFAZ. Para obter data, hora e produtos, o aplicativo envia a URL ao backend.

No **modelo 55**, o DANFE convencional traz a chave de acesso em código de barras, e formatos específicos, como o DANFE Simplificado Tipo 2, também têm regras para QR Code. A implementação futura deve tratar esses formatos de acordo com o documento. [Manual do DANFE e Código de Barras](https://www.nfe.fazenda.gov.br/PORTAl/exibirArquivo.aspx?conteudo=f%2BNhsSn3%2F5M%3D) · [Nota Técnica 2026.002](https://www.nfe.fazenda.gov.br/portaL/exibirArquivo.aspx?conteudo=m8aACnFLK%2FY%3D).

## O que a API devolve

A aplicação envia o link completo lido no QR em **`POST /v1/cupons/consultar`**, no corpo JSON `{ "qrCode": "<URL completa do QR Code>" }`. Uma consulta bem-sucedida devolve o emitente, o endereço, a chave fiscal, a data e hora de emissão e a lista de itens. O aplicativo pode usar essa resposta como prévia para o usuário.

| Informação na interface | Campo no JSON |
| --- | --- |
| Data e hora de emissão, com o fuso retornado | `emitidoEm` |
| Nome e CNPJ do supermercado | `nome` e `cnpj` |
| Número da linha do cupom | `itens[].numero` |
| Código do produto informado pelo emissor | `itens[].codigo` |
| GTIN, quando disponível | `itens[].gtin` |
| Descrição do produto | `itens[].nome` |
| Unidade e quantidade | `itens[].unidade` e `itens[].quantidade` |
| Vl. unitário | `itens[].valorUnitario` |
| Vl. total da linha | `itens[].total` |

O exemplo abaixo mostra um trecho fictício da resposta de consulta.

```json
{
  "nome": "Mercado de Exemplo",
  "estado": "GO",
  "emitidoEm": "2026-12-01T10:00:00-03:00",
  "itens": [
    {
      "numero": 2,
      "codigo": "B01",
      "gtin": null,
      "nome": "Leite",
      "unidade": "UN",
      "quantidade": 2,
      "valorUnitario": 4.5,
      "total": 9
    }
  ]
}
```

Na tela, o exemplo pode aparecer como **01/12/2026 às 10h00**, com **2 UN de Leite** a **R$ 4,50** por unidade e **R$ 9,00** na linha. Ao formatar a data, preserve o horário informado na emissão. Mantenha o código do produto como texto e use o GTIN separadamente quando o cupom informar esse identificador.

## Onde funciona e como integrar

### Plataformas

| Plataforma | Como usar |
| --- | --- |
| **Web desktop** | Use a biblioteca em um frontend com suporte a ESM. A demonstração foi validada em Chromium com câmera simulada, QR e EAN-13 por imagem e entrada manual. |
| **Web móvel em Android e iOS** | Abra a aplicação hospedada em HTTPS. A câmera depende das permissões e das APIs oferecidas pelo navegador. Valide câmera traseira, galeria e lanterna no aparelho antes de distribuir. |
| **React e frameworks web** | Use a entrada de câmera em componentes executados no navegador. Em frameworks com renderização no servidor, como Next.js, abra a câmera e decodifique imagens somente no lado do cliente. Vue, Svelte e outros frontends com ESM podem seguir a mesma integração JavaScript. |
| **Node.js** | Use o núcleo para classificar códigos já capturados e o adaptador para chamar uma API compatível. A captura com câmera e a leitura de arquivos pela Web usam o DOM. |
| **Aplicativo Android** | O caminho planejado é empacotar a interface web com Capacitor, apontar o `webDir` para `dist-demo` no app independente e compilar no Android Studio. Ainda é preciso validar permissões, câmera traseira e lanterna em aparelho físico. |

A versão móvel web e a versão Android planejada reaproveitam o mesmo reconhecimento fiscal. A consulta e a importação reais continuam ligadas à API. [Capacitor para projetos web existentes](https://capacitorjs.com/docs/getting-started) · [Configuração Android](https://capacitorjs.com/docs/android).

### Instalar a biblioteca

No projeto consumidor, instale o arquivo `.tgz` da versão que deseja usar. Ajuste o caminho no comando abaixo de acordo com a pasta onde salvou o pacote.

```bash
npm install ../leitor-qr-brasil-0.1.0.tgz
```

O pacote entrega **JavaScript ESM e declarações TypeScript** e está configurado como privado para publicação no npm. Use o código-fonte do repositório se quiser editar a biblioteca, executar a demonstração ou rodar os testes.

| Importação | Funções principais |
| --- | --- |
| `leitor-qr-brasil` | `classifyCode`, `parseNfceQr`, `nfceUfs` e tipos fiscais. |
| `leitor-qr-brasil/browser` | `startCameraScanner` e `decodeImage`. |
| `leitor-qr-brasil/nuprecin` | `createNuPrecinClient` e tipos para capacidades, prévia e importação. |

### Classificar um código já lido

```ts
import { classifyCode } from 'leitor-qr-brasil'

const resultado = classifyCode('7891234567895')

if (resultado.kind === 'barcode') {
  // Use resultado.value para pesquisar o código no seu catálogo.
}
```

Os tipos retornados são `nfce`, `barcode`, `url` e `text`. Se seu app já usa um decoder, informe a origem na classificação. Por exemplo, `classifyCode(valor, 'qr')` mantém um QR numérico como texto e `classifyCode(valor, 'barcode')` sinaliza que a captura veio de um código de barras.

### Usar câmera ou imagem no frontend

Para usar o exemplo, inclua os botões `#abrir` e `#fechar`, um `<video playsinline muted>` e uma área `#resultado` na página.

```js
import { classifyCode } from 'leitor-qr-brasil'
import { startCameraScanner } from 'leitor-qr-brasil/browser'

const video = document.querySelector('video')
const resultado = document.querySelector('#resultado')
let sessao

document.querySelector('#abrir').addEventListener('click', () => {
  const atual = startCameraScanner(video, {
    onScan({ value, kind }) {
      try {
        const codigo = classifyCode(value, kind)
        resultado.textContent = codigo.kind === 'nfce'
          ? `NFC-e de ${codigo.receipt.uf} · QR v${codigo.receipt.version}`
          : codigo.value
      } catch (error) {
        resultado.textContent = error.message
      }
    },
    onStop() {
      resultado.textContent = 'Abra a câmera novamente para continuar.'
    },
  })

  sessao = atual
  atual.ready.catch(error => {
    if (sessao === atual) resultado.textContent = error.message
  })
})

document.querySelector('#fechar').addEventListener('click', () => sessao?.stop())
window.addEventListener('pagehide', () => sessao?.stop())
```

Para usar uma imagem selecionada pelo usuário, chame `const { value, kind } = await decodeImage(arquivo)` e passe o retorno para `classifyCode(value, kind)`. Trate erros de arquivo inválido e de código ilegível na interface. Em React, guarde a sessão em um `ref` e chame `stop()` ao desmontar o componente. Renderize os valores lidos como texto. [Exemplo completo em React](docs/INTEGRACAO.md#react) · [Implementação da demonstração](demo/main.ts).

## Integração fiscal

O repositório inclui o **cliente da API**. O backend é fornecido pelo NuPrecin ou por um serviço próprio que implemente o mesmo contrato. Para usar o NuPrecin, configure `VITE_API_URL` no aplicativo consumidor com a base da API terminada em `/v1` e reutilize o `apiFetch` autenticado do projeto.

```ts
import { createNuPrecinClient } from 'leitor-qr-brasil/nuprecin'
import { apiFetch } from '@/services/api'

const cupons = createNuPrecinClient(apiFetch)

export const consultarCupom = cupons.consult
export const confirmarImportacao = cupons.importReceipt
```

Chame `consultarCupom(qrCode)` para carregar a prévia. Depois de mostrar o emitente, a data e os itens, vincule `confirmarImportacao(qrCode)` ao botão de confirmação. No seu próprio backend, você pode substituir `apiFetch` por uma função que use `fetch`, desde que preserve `RequestInit`, a autenticação e as rotas do contrato.

| Método e rota | Quando é chamado |
| --- | --- |
| `GET /v1/cupons/capacidades` | Antes de consultar ou importar. O cliente confere `habilitado`, `ufs` e `versoesQr`. `ufsCadastradas` informa o cadastro de portais. |
| `POST /v1/cupons/consultar` | Para obter a prévia a partir de `{ qrCode }`. |
| `POST /v1/cupons/importar` | Depois da confirmação, com a mesma URL. A API responde com o resultado, incluindo `jaImportado`, quando aplicável. |

Para testar com cupom real, use uma API de homologação, uma sessão válida e um cupom de produção próprio ou autorizado. Confirme primeiro se o código da UF aparece em `ufs` e a versão em `versoesQr`. Se o scanner reconhecer o QR e a consulta falhar, verifique a mensagem do backend e a homologação do portal. Em APIs legadas, a ausência de `ufs` ou de `versoesQr` aciona o padrão `GO` ou QR v2, respectivamente.

Passe um `AbortSignal` ao sair da tela e desabilite a confirmação enquanto o pedido estiver pendente. Evite registrar a URL inteira de um QR fiscal em logs. O servidor deve validar o documento, proteger as rotas e tratar duplicidade pela chave fiscal. [Contrato, migração e roteiro de homologação](docs/INTEGRACAO.md#nuprecin) · [Uso com outro backend](docs/INTEGRACAO.md#outro-backend).

## Arquitetura e estrutura do repositório

```mermaid
flowchart TD
    A["Câmera, imagem ou entrada manual"] --> B["Classificar o código"]
    B --> C{"É NFC-e?"}
    C -->|Não| D["Retornar texto, URL ou código de barras"]
    C -->|Sim| E["Validar chave, versão, UF e portal"]
    E --> F["Consultar prévia pelo backend"]
    F --> G["Exibir emissão e itens"]
    G --> H["Importar após confirmação"]
```

A biblioteca pode encerrar o fluxo assim que reconhece a NFC-e. As etapas de prévia e importação são opcionais e usam o backend. O parser valida o formato da chave, o dígito verificador, o CNPJ numérico ou alfanumérico, a UF e os campos esperados para cada versão. Ele confere a estrutura do campo de hash ou assinatura. A autenticidade do documento e a situação fiscal dependem da consulta autorizada. [Manual do DANFE NFC-e](https://www.nfe.fazenda.gov.br/PORTAl/exibirArquivo.aspx?conteudo=Dw3K4SSf2zg%3D) · [Nota técnica do CNPJ alfanumérico](https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=5ZkvIZt10mQ%3D).

| Caminho | Responsabilidade |
| --- | --- |
| [`src/index.ts`](src/index.ts) | Ponto de entrada público, classificação e tipos fiscais. |
| [`src/nfce.ts`](src/nfce.ts) e [`src/portals.ts`](src/portals.ts) | Parser NFC-e e cadastro de rotas de produção por UF. |
| [`src/browser.ts`](src/browser.ts) | Integração com ZXing, leitura por câmera ou imagem e liberação da sessão. |
| [`src/nuprecin.ts`](src/nuprecin.ts) | Cliente HTTP, verificação de capacidades, validação das respostas e cancelamento. |
| [`demo/`](demo/) | Interface web e simulação do backend em memória. |
| [`docs/INTEGRACAO.md`](docs/INTEGRACAO.md) | Exemplos de uso, passos de integração e contrato da API. |
| [`scripts/generate-samples.mjs`](scripts/generate-samples.mjs) | Gerador das imagens e dos dados sintéticos. |
| [`tests/`](tests/) | Testes de reconhecimento, classificação e contrato HTTP. |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | Verificações a cada push e pull request. |

| Tecnologia | Uso no repositório |
| --- | --- |
| TypeScript e JavaScript ESM | Biblioteca, tipagem pública, demonstração e scripts. |
| `@zxing/browser` | Decodificação de QR Codes e códigos de barras. |
| HTML, CSS e Vite | Interface responsiva da demonstração, servidor de desenvolvimento e build web. |
| Web APIs | Câmera, imagens locais, `fetch` e cancelamento de requisições. |
| Node.js, npm e `node:test` | Instalação, empacotamento e testes automatizados. |
| `qrcode` | Geração das imagens de exemplo durante o desenvolvimento. |
| GitHub Actions | Integração contínua. |

## Testes e publicação

Execute os comandos abaixo na raiz do repositório.

```bash
npm ci
npm run typecheck
npm test
npm run build
npm pack --dry-run
```

O build gera **`dist/`** para a biblioteca e **`dist-demo/`** para o site. Use `npm run preview` para testar a compilação da demonstração. Para hospedar o site, use `npm run build:demo` como comando de build e `dist-demo` como diretório de publicação. Para gerar o pacote instalável, execute `npm run build:lib` e `npm pack`.

Os testes automatizados cobrem as rotas cadastradas, QR v2 e v3, contingência, erros de formato, capacidades do backend e cancelamento de requisições. Ao alterar os exemplos da demo, use `npm run samples` para recriar os arquivos. Ao atualizar um portal, confira a rota oficial e atualize o teste da UF junto com o cadastro.

Para a primeira publicação, crie um repositório vazio no GitHub. Se estiver começando a partir do ZIP, rode os comandos abaixo na pasta extraída. Se já tiver um repositório Git, aproveite o histórico e o remoto que você configurou.

```bash
git init -b main
git add .
git commit -m "feat: criar leitor QR Brasil independente"
git remote add origin https://github.com/SEU-USUARIO/leitor-qr-brasil.git
git push -u origin main
```

Para distribuir o pacote, gere o `.tgz` e anexe-o a uma Release do GitHub. A entrega inicial deixa a escolha da licença com o mantenedor. Defina a licença antes de distribuir o projeto sob termos de código aberto.

## Próximas versões

O roteiro abaixo descreve funcionalidades planejadas, com entrega condicionada à implementação e aos testes de cada etapa.

| Evolução planejada | O que precisa ser entregue |
| --- | --- |
| **Ampliar a consulta real de NFC-e** | Homologar UFs gradualmente com cupons próprios ou autorizados. Registrar a UF, a versão do QR, o modo de emissão e o resultado da consulta antes de anunciar cobertura real. |
| **Reconhecer NF-e, modelo 55** | Identificar a chave no código de barras do DANFE convencional e tratar os QR Codes dos formatos oficiais aplicáveis. Distinguir o modelo fiscal antes de encaminhar o documento. |
| **Consultar itens do modelo 55** | Implementar uma integração própria no backend, com uma fonte autorizada, como o XML disponibilizado ao usuário. Entregar data e hora de emissão, código, descrição, unidade, quantidade e valores no mesmo formato de exibição usado para cupons. |
| **Gerar APK Android** | Criar o empacotamento do app independente, compilar no Android Studio e testar a instalação, as permissões, a câmera traseira, a lanterna e a leitura por imagem em aparelhos reais. |

## Problemas comuns

| Sintoma | O que conferir |
| --- | --- |
| A câmera não abre | Use HTTPS ou localhost e confira a permissão. Se outro aplicativo estiver usando a câmera, feche-o ou teste por imagem. |
| A foto não é lida | Use uma imagem nítida, com contraste e margem ao redor do código. Confira o formato e o limite do arquivo. |
| A UF é reconhecida e a consulta fica indisponível | Verifique `habilitado`, `ufs` e `versoesQr` nas capacidades da API. |
| A confirmação ficou sem resposta | Consulte o status no servidor antes de repetir a importação. A mesma chave fiscal deve identificar a tentativa anterior. |
