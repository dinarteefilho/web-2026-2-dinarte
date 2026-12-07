# Cofre de Garantias

Aplicação web serverless para **guardar notas fiscais e acompanhar garantias**. O usuário envia a foto ou o PDF da nota; o sistema armazena o arquivo, **lê o conteúdo com IA (Gemini)** e registra loja, data, valor, itens e prazo de garantia. Um **assistente de IA** (Strands Agents + Gemini) conversa com o usuário, lembra das mensagens anteriores e informa a hora oficial do Brasil.

Projeto da disciplina **Programação Web 2026.2** — UFERSA
Autor: **Dinarte Rodrigues de Oliveira Filho** · Professor: Walber José

## Endereços

| Função | Endereço |
|---|---|
| Aplicação (frontend) | https://www.dinarte.zangado.web.ufersa.dev.br |
| API HTTP (perfil e notas) | https://api.dinarte.zangado.web.ufersa.dev.br |
| Chat de IA (WebSocket) | wss://chat.dinarte.zangado.web.ufersa.dev.br |

## Funcionalidades

- **Login com Amazon Cognito** (e-mail e senha). O token JWT do Cognito protege a API e o chat.
- **Notas fiscais:** envio de foto (PNG, JPEG, WEBP) ou PDF de até 4 MB; leitura automática pelo Gemini; listagem, abertura e exclusão no Dashboard.
- **Garantias:** a data de vencimento é calculada a partir da data da compra e do prazo informado no documento. O Dashboard mostra garantias ativas e as que vencem em 30 dias.
- **Perfil:** nome, telefone, bio e foto (arquivo no S3, dados no DynamoDB).
- **Chat de IA flutuante:** agente com **memória persistente** entre sessões e ferramenta que consulta a **hora oficial do Brasil** no NTP.br.

## Arquitetura

```mermaid
flowchart LR
  U[Usuário] -->|www.| AMP[AWS Amplify<br/>React + Vite + TypeScript]
  AMP -->|Login| COG[Amazon Cognito<br/>User Pool]
  AMP -->|HTTPS + JWT<br/>api.| HTTP[API Gateway HTTP API<br/>PerfilCofreGarantias]
  AMP -->|WSS + JWT<br/>chat.| WS[API Gateway WebSocket<br/>ChatbotCofreGarantias]

  HTTP -->|JWT authorizer<br/>CognitoJwt| COG
  HTTP --> LP[Lambda perfilUsuario]
  HTTP --> LN[Lambda notasFiscais]

  WS -->|Lambda authorizer<br/>chatbotAuthorizer| COG
  WS --> LA[Lambda agenteStrands<br/>Strands Agents]

  LP --> S3[(S3<br/>dinarte-profile-2026.2)]
  LP --> DDB1[(DynamoDB<br/>dinarte-message-2026.2)]
  LN --> S3
  LN --> DDB2[(DynamoDB<br/>dinarte-notas-2026.2)]
  LN -->|leitura da nota| GEM[Gemini API]
  LA -->|memória| S3
  LA --> GEM
  LA -->|hora oficial| NTP[NTP.br]
```

### Serviços AWS (us-east-1, AWS Academy)

- **Amplify Hosting:** publica o frontend (domínios `dinarte.` e `www.`).
- **Route 53 + ACM:** DNS e certificados dos domínios `www`, `api` e `chat`.
- **API Gateway HTTP API** (`PerfilCofreGarantias`) com autorizador JWT do Cognito, mapeada em `api.`.
- **API Gateway WebSocket** (`ChatbotCofreGarantias`, stage `dev`) com autorizador Lambda que valida o token do Cognito, mapeada em `chat.`.
- **Lambda:** `perfilUsuario`, `notasFiscais`, `agenteStrands`, `chatbotAuthorizer`.
- **S3** (`dinarte-profile-2026.2`): `profiles/` (fotos), `notas/` (notas fiscais), `agent-sessions/` (memória do agente). O bucket é privado.
- **DynamoDB:** `dinarte-message-2026.2` (perfil, chave `userId`) e `dinarte-notas-2026.2` (notas, chaves `userId` + `notaId`).
- **Cognito:** autenticação e emissão dos tokens JWT.

## Rotas da API (`api.`)

Todas exigem o cabeçalho `Authorization: Bearer <token do Cognito>`.

| Método e rota | Descrição | Lambda |
|---|---|---|
| `GET /profile` | Lê o perfil do usuário | `perfilUsuario` |
| `PUT /profile` | Salva nome, telefone, bio e foto | `perfilUsuario` |
| `POST /notas` | Guarda a nota no S3, lê com o Gemini e grava no DynamoDB | `notasFiscais` |
| `GET /notas` | Lista as notas do usuário | `notasFiscais` |
| `GET /notas/{id}` | Devolve a nota e um link temporário (5 min) para abrir o arquivo | `notasFiscais` |
| `DELETE /notas/{id}` | Apaga o arquivo e o registro | `notasFiscais` |

## Chat de IA (`chat.`)

- A conexão WebSocket envia o token do Cognito na query string (`?token=`), validado pelo autorizador Lambda `chatbotAuthorizer` antes de aceitar a conexão.
- A mensagem enviada é `{"action":"sendMessage","message":"..."}` e a resposta volta em `{"resposta":"..."}`.
- A Lambda `agenteStrands` usa o framework **Strands Agents** com o modelo Gemini, que:
  - **lembra das mensagens anteriores** (histórico por usuário, salvo em `s3://dinarte-profile-2026.2/agent-sessions/`);
  - tem a ferramenta `hora_atual_brasil`, que consulta os servidores do **NTP.br** (referência do relógio https://relogio.ntp.br/horacerta/glight.php), com reserva pelo cabeçalho `Date` do próprio site e, em último caso, pelo relógio do servidor, avisando quando isso ocorre.

## Tecnologias

- **Frontend:** React, TypeScript, Vite, Tailwind CSS 4, React Router, AWS Amplify (autenticação), lucide-react.
- **Backend:** AWS Lambda (Node.js para perfil e notas; Python 3.13 para o agente), API Gateway, S3, DynamoDB, Cognito.
- **IA:** Google Gemini e Strands Agents SDK.

## Estrutura do repositório

```
frontend/              Aplicação React (src/pages: Login, Dashboard, Upload, Profile, Chat, Avatar, notasApi)
lambdas/notasFiscais/  Lambda de notas fiscais (index.mjs)
```

## Como rodar o frontend localmente

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Crie o arquivo `frontend/.env` (não versionado) com os endereços do backend e os identificadores do Cognito (User Pool e App Client) usados na configuração do Amplify:

```dotenv
VITE_WS_URL=wss://chat.dinarte.zangado.web.ufersa.dev.br
VITE_API_URL=https://api.dinarte.zangado.web.ufersa.dev.br
```

Para gerar o build de produção: `npm run build`. O conteúdo da pasta `dist` é compactado e enviado ao Amplify. A regra de reescrita do Amplify para a SPA é do tipo `404 (Rewrite)`.

## Configuração da Lambda `notasFiscais`

Runtime Node.js 22, timeout de 28 s, 512 MB, role `LabRole`. Variáveis de ambiente:

| Variável | Valor |
|---|---|
| `BUCKET` | `dinarte-profile-2026.2` |
| `TABLE_NOTAS` | `dinarte-notas-2026.2` |
| `GEMINI_API_KEY` | chave da API do Gemini (nunca versionar) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `GEMINI_MODEL_RESERVA` | `gemini-3.8-flash` |

## Segurança

- Rotas e chat protegidos por **token JWT do Amazon Cognito**; nenhum outro provedor de identidade é aceito nos recursos protegidos.
- Cada usuário só acessa os próprios dados: a chave de partição do DynamoDB e o prefixo do S3 usam o `sub` do token.
- O bucket S3 é privado; arquivos são abertos por **links temporários**.
- O tipo do arquivo enviado é validado pelos primeiros bytes (não pelo que o cliente declara).
- As chaves de API ficam apenas em **variáveis de ambiente** das Lambdas, nunca no código nem no frontend.
- Se a leitura pelo Gemini falhar, o arquivo continua guardado e a nota é marcada como "Sem leitura".
