# Integração com outros aplicativos

Instale o pacote `.tgz` como explicado no [README](../README.md#instalar-em-outro-projeto). Os módulos têm saídas ESM e definições TypeScript. A raiz e o adaptador da API funcionam em Node 24 e no navegador. A entrada `/browser` precisa do DOM para capturar câmera ou imagem.

| Importação | API |
| --- | --- |
| `leitor-qr-brasil` | `classifyCode(value, kind?)`, `parseNfceQr(value)`, `NfceError`, `nfceUfs`, `nfceRegistryVersion` e tipos. |
| `leitor-qr-brasil/browser` | `startCameraScanner(video, options)` e `decodeImage(file)`. |
| `leitor-qr-brasil/nuprecin` | `createNuPrecinClient(request)`, `ReceiptApiError` e tipos de prévia, capacidades e importação. |

`startCameraScanner` retorna uma sessão com `ready`, `stop()`, `hasTorch` e `setTorch(enabled)`. `deviceId` permite selecionar uma câmera identificada pelo próprio aplicativo. A sessão com a mesma tag de vídeo é substituída ao abrir outra. A leitura dispara `onScan` uma vez. Uma pausa por aba oculta, câmera interrompida ou erro de captura é informada por `onStop`. Trate falhas de abertura pela Promise `ready`. A [demo](../demo/main.ts) mostra câmera, lanterna, upload e entrada manual juntos.

## React

Abra o scanner após o clique do usuário, mantenha a instância em um ref e encerre a câmera no cleanup. Este exemplo usa o retorno bruto para chamar a mesma classificação da demonstração.

```tsx
import { useEffect, useRef, useState } from 'react'
import { classifyCode } from 'leitor-qr-brasil'
import { decodeImage, startCameraScanner } from 'leitor-qr-brasil/browser'
import type { CameraSession, ScanResult } from 'leitor-qr-brasil/browser'

function label(result: ScanResult) {
  const code = classifyCode(result.value, result.kind)
  return code.kind === 'nfce'
    ? `NFC-e de ${code.receipt.uf} · QR v${code.receipt.version}`
    : code.value
}

function errorLabel(error: unknown) {
  return error instanceof Error ? error.message : 'Falha na leitura.'
}

export function Scanner() {
  const video = useRef<HTMLVideoElement>(null)
  const camera = useRef<CameraSession | null>(null)
  const operation = useRef(0)
  const [message, setMessage] = useState('Aguardando leitura.')

  function reset() {
    const id = ++operation.current
    camera.current?.stop()
    camera.current = null
    return id
  }

  useEffect(() => () => {
    ++operation.current
    camera.current?.stop()
  }, [])

  function open() {
    if (!video.current) return
    const id = reset()
    setMessage('Aguardando a câmera…')
    const session = startCameraScanner(video.current, {
      onScan(result) {
        if (id !== operation.current) return
        try { setMessage(label(result)) } catch (error) { setMessage(errorLabel(error)) }
      },
      onStop() {
        if (id === operation.current) setMessage('Câmera pausada ou interrompida.')
      },
    })
    camera.current = session
    void session.ready.catch(error => {
      if (id === operation.current) setMessage(errorLabel(error))
    })
  }

  async function fromImage(file: File) {
    const id = reset()
    setMessage('Analisando a imagem…')
    try {
      const result = await decodeImage(file)
      if (id === operation.current) setMessage(label(result))
    } catch (error) {
      if (id === operation.current) setMessage(errorLabel(error))
    }
  }

  return (
    <section>
      <video ref={video} playsInline muted width={320} />
      <button type="button" onClick={open}>Abrir câmera</button>
      <button type="button" onClick={() => { reset(); setMessage('Câmera fechada.') }}>
        Fechar câmera
      </button>
      <input
        aria-label="Enviar imagem"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void fromImage(file)
        }}
      />
      <p role="status">{message}</p>
    </section>
  )
}
```

## NuPrecin

O encaixe com a tela atual é feito em três pontos.

1. Na captura, substitua a instanciação do ZXing por `startCameraScanner` e faça a limpeza ao sair da tela. Se quiser conservar o hook do NuPrecin, aproveite o `videoRef` e conecte os estados de permissão, lanterna e erro à sessão. Encaminhe texto e código de barras ao fluxo de produto original. Encaminhe resultados `nfce` à tela `ReceiptImportScreen`, usando `result.receipt.url` como `qrCode`.
2. No serviço de cupons, mantenha as assinaturas esperadas pela tela e delegue ao adaptador.

   ```ts
   import { createNuPrecinClient } from 'leitor-qr-brasil/nuprecin'
   import { apiFetch } from '@/services/api'

   const receipts = createNuPrecinClient(apiFetch)
   export const consultReceipt = receipts.consult
   export const importReceipt = receipts.importReceipt
   ```

3. Confirme que `VITE_API_URL` termina em `/v1` no ambiente do NuPrecin. Na tela de revisão, chame `consultReceipt` para carregar a prévia. Depois de exibir emitente, itens e valores, use `importReceipt` no botão de confirmação. Desabilite o botão enquanto o pedido estiver em andamento e trate indisponibilidade e falhas de rede. Passe um `AbortSignal` e descarte resultados de uma tela ou leitura que já ficou para trás.

```mermaid
flowchart TD
    A["Classificar código"] --> B{"É NFC-e?"}
    B -->|Não| C["Fluxo de produto ou QR comum"]
    B -->|Sim| D{"Backend habilita UF e versão?"}
    D -->|Não| E["Exibir indisponibilidade"]
    D -->|Sim| F["Consultar prévia"]
    F --> G{"Usuário confirmou?"}
    G -->|Sim| H["Solicitar importação"]
    G -->|Não| I["Encerrar revisão"]
```

O NuPrecin emite JWT por meio do seu próprio fluxo de login. O leitor preserva a responsabilidade da aplicação de fornecer autenticação ao usar `apiFetch`. Nenhuma credencial é necessária para o núcleo, a câmera, o upload local ou a demo.

### Capacidades de exemplo

Uma API habilitada somente para GO pode responder desta forma. A lista `ufsCadastradas` abaixo está abreviada para ilustrar o contrato.

```json
{
  "versao": 1,
  "habilitado": true,
  "ufs": ["GO"],
  "ufsCadastradas": ["GO", "MG", "SP"],
  "versoesQr": [2, 3],
  "requerConfirmacao": true
}
```

A resposta de consulta contém `chave`, `cnpj`, `nome`, `logradouro`, `numero`, `bairro`, `cidade`, `estado`, `emitidoEm` e `itens`. O `cep` é opcional. Cada item contém `numero`, `codigo`, `gtin` (string ou nulo), `nome`, `unidade`, `quantidade`, `valorUnitario` e `total`. A resposta da importação contém `jaImportado`, `estabelecimentoId`, `produtosCriados`, `precosRegistrados` e `mensagem`.

O adaptador limita cada requisição a 35 segundos, admite cancelamento pelo chamador e reconsulta capacidades antes de consultar ou importar. Abortar uma requisição já enviada ao servidor interrompe a espera no cliente. O servidor pode ter concluído a gravação e deve reconhecer nova solicitação da mesma chave fiscal. O adaptador não faz retentativa automática de importação.

### Teste de ponta a ponta

1. Rode a demo com o cupom fictício e percorra captura, prévia e confirmação.
2. Integre o pacote no frontend de homologação e aponte o `VITE_API_URL` para a API de homologação terminada em `/v1`. Use uma sessão válida.
3. Confira que uma UF cadastrada fora de `ufs` aparece como reconhecida e indisponível para consulta.
4. Configure o backend para a UF piloto e solicite consulta com um cupom de produção próprio e autorizado, sem publicar o conteúdo do QR. Verifique UF, versão, estabelecimento, itens, valores e emissão.
5. Confirme a importação e confira a persistência no servidor. Repita no ambiente de teste para validar que a mesma chave não cria registros duplicados.
6. Registre o resultado por UF, versão, modo de emissão e navegador. Teste pelo menos câmera traseira, permissão negada e saída durante a leitura, imagem e entrada manual. Inclua um caso de CNPJ alfanumérico quando o backend da UF puder processá-lo.

## Outro backend

Para inventário, controle de ativos ou leitura de QR comum, use apenas `classifyCode` e as funções do navegador. Um serviço próprio pode receber só os campos necessários ao seu negócio.

Se o servidor implementa o contrato de cupons da tabela no README, injete uma função de transporte. Este exemplo usa um proxy da mesma origem em `/v1`. Adapte autenticação, base e configuração de CORS ao seu projeto. A base da API vem da configuração da aplicação, nunca do QR lido.

```ts
import { createNuPrecinClient } from 'leitor-qr-brasil/nuprecin'

export const receipts = createNuPrecinClient((path, init) => fetch('/v1' + path, {
  ...init,
  credentials: 'same-origin',
}))
```

O backend deve revalidar o QR, restringir a consulta às origens da UF, permitir somente rotas e redirecionamentos aprovados e confirmar a situação fiscal do documento antes de gravar. Trate recibos e URLs fiscais como dados sensíveis no aplicativo e nos logs. Use uma transação e deduplicação pela chave de acesso para importação. A tela deve mostrar o resultado que a API confirmou.

## Manutenção do leitor

Ao atualizar uma rota em `src/portals.ts`, confirme host e caminho no portal oficial e acrescente ou atualize o caso correspondente em `tests/nfce.test.mjs`. Se o comportamento de captura mudar, valide no celular e teste imagem sem câmera como alternativa. Mudanças nos campos retornados devem ter teste e atualização do contrato antes de gerar uma nova versão do pacote.
