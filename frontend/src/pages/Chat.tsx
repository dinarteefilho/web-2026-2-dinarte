// frontend/src/pages/Chat.tsx
// Chat com o Gemini via WebSocket autenticado (API Gateway WebSocket + Cognito).
// Exibido como janela flutuante no canto inferior direito (botão redondo abre/fecha).
//
// A URL do WebSocket pode vir do frontend/.env (VITE_WS_URL=wss://...).
// Se a variável não existir (por exemplo, em um build feito em outro lugar),
// usa o domínio padrão definido abaixo.

import { useEffect, useRef, useState } from 'react'
import { fetchAuthSession } from 'aws-amplify/auth'

interface Mensagem {
  autor: 'Eu' | 'IA' | 'Erro'
  texto: string
}

type Status = 'conectando' | 'conectado' | 'desconectado' | 'erro'

const WS_URL =
  (import.meta.env.VITE_WS_URL as string | undefined) ??
  'wss://chat.dinarte.zangado.web.ufersa.dev.br'

// O API Gateway corta a integração em 29 s; se nada chegar antes disso, libera a tela.
const TEMPO_MAXIMO_RESPOSTA_MS = 35000

const pontoStatus: Record<Status, string> = {
  conectado: 'bg-green-500',
  conectando: 'bg-yellow-500',
  desconectado: 'bg-gray-400',
  erro: 'bg-red-500',
}

const textoStatus: Record<Status, string> = {
  conectado: 'Online',
  conectando: 'Conectando…',
  desconectado: 'Desconectado',
  erro: 'Erro de conexão',
}

const SUGESTOES = [
  'Que horas são agora em Brasília?',
  'Como registrar uma nota fiscal?',
  'Como funciona a garantia legal de produtos?',
]

export default function ChatBotIA() {
  const [mensagens, setMensagens] = useState<Mensagem[]>([])
  const [aberto, setAberto] = useState(false)
  const [inputTexto, setInputTexto] = useState('')
  const [status, setStatus] = useState<Status>('conectando')
  const [aguardando, setAguardando] = useState(false)
  const [reconexao, setReconexao] = useState(0)
  const ws = useRef<WebSocket | null>(null)
  const fimRef = useRef<HTMLDivElement>(null)
  const timerEspera = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    // `cancelado` evita conexão duplicada no React StrictMode (dev):
    // o efeito roda duas vezes e, como a conexão é assíncrona, a primeira
    // ficaria aberta sem ninguém para fechá-la.
    let cancelado = false

    const liberarEspera = () => {
      if (timerEspera.current) {
        clearTimeout(timerEspera.current)
        timerEspera.current = null
      }
      setAguardando(false)
    }

    async function iniciarConexao() {
      try {
        const sessao = await fetchAuthSession()
        // accessToken -> use TOKEN_USE=access no authorizer
        // (se preferir idToken, troque aqui e use TOKEN_USE=id na Lambda)
        const token = sessao.tokens?.accessToken?.toString()

        if (!token) {
          // O login pelo botão do Google NÃO gera sessão do Cognito
          setStatus('erro')
          setMensagens([
            {
              autor: 'Erro',
              texto: 'Sem sessão do Cognito. Entre com e-mail e senha e tente de novo.',
            },
          ])
          return
        }
        if (cancelado) return

        // O navegador não permite header Authorization em WebSocket,
        // então o token vai na query string (o authorizer lê "token").
        const socket = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`)
        ws.current = socket

        socket.onopen = () => {
          console.log('Conexão WebSocket estabelecida')
          if (ws.current === socket) setStatus('conectado')
        }

        socket.onmessage = (event) => {
          liberarEspera()
          try {
            const dados = JSON.parse(event.data)
            const texto: string = dados.resposta ?? dados.message ?? ''
            // Erro enviado pela Lambda (type: "error") ou pelo próprio API Gateway (só "message")
            const ehErro =
              dados.type === 'error' ||
              (dados.resposta === undefined && dados.message !== undefined)
            setMensagens((prev) => [
              ...prev,
              { autor: ehErro ? 'Erro' : 'IA', texto },
            ])
          } catch {
            setMensagens((prev) => [...prev, { autor: 'IA', texto: String(event.data) }])
          }
        }

        socket.onclose = () => {
          console.log('Conexão fechada')
          if (ws.current === socket) {
            setStatus('desconectado')
            liberarEspera()
          }
        }

        socket.onerror = (err) => {
          console.error('Erro no WebSocket:', err)
          if (ws.current === socket) {
            setStatus('erro')
            liberarEspera()
          }
        }
      } catch (err) {
        console.error('Erro de autenticação:', err)
        setStatus('erro')
      }
    }

    iniciarConexao()

    return () => {
      cancelado = true
      if (timerEspera.current) {
        clearTimeout(timerEspera.current)
        timerEspera.current = null
      }
      const socket = ws.current
      ws.current = null
      socket?.close()
    }
  }, [reconexao])

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensagens, aguardando, aberto])

  // Esc fecha a janela
  useEffect(() => {
    if (!aberto) return
    const fechar = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    window.addEventListener('keydown', fechar)
    return () => window.removeEventListener('keydown', fechar)
  }, [aberto])

  function reconectar() {
    setStatus('conectando')
    setAguardando(false)
    setReconexao((n) => n + 1)
  }

  function enviarMensagem(textoPronto?: string) {
    const texto = (textoPronto ?? inputTexto).trim()
    const socket = ws.current
    if (!texto || aguardando || !socket || socket.readyState !== WebSocket.OPEN) return

    setMensagens((prev) => [...prev, { autor: 'Eu', texto }])

    // Qualquer valor de "action" sem rota correspondente cai na rota $default.
    socket.send(JSON.stringify({ action: 'sendMessage', message: texto }))

    setInputTexto('')
    setAguardando(true)

    if (timerEspera.current) clearTimeout(timerEspera.current)
    timerEspera.current = setTimeout(() => {
      timerEspera.current = null
      setAguardando(false)
      setMensagens((prev) => [
        ...prev,
        { autor: 'Erro', texto: 'A resposta demorou demais. Tente novamente.' },
      ])
    }, TEMPO_MAXIMO_RESPOSTA_MS)
  }

  const conectado = status === 'conectado'
  const semMensagens = mensagens.length === 0

  return (
    <>
      {/* Janela flutuante */}
      <div
        role="dialog"
        aria-label="Assistente de IA"
        aria-hidden={!aberto}
        className={`fixed bottom-24 right-6 z-50 flex w-[380px] max-w-[calc(100vw-2rem)] h-[560px] max-h-[calc(100vh-8rem)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl transition-all duration-200 ${
          aberto ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
        }`}
      >
        {/* Cabeçalho */}
        <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-900 text-white">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-gray-900">Assistente do Cofre</h2>
            <p className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className={`inline-block h-2 w-2 rounded-full ${pontoStatus[status]}`} />
              Gemini · {textoStatus[status]}
              {(status === 'desconectado' || status === 'erro') && (
                <button
                  onClick={reconectar}
                  className="ml-1 font-medium text-gray-700 underline hover:text-gray-900"
                >
                  Reconectar
                </button>
              )}
            </p>
          </div>
          <button
            onClick={() => setAberto(false)}
            aria-label="Fechar assistente"
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-300"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Mensagens */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-gray-50 p-4">
          {semMensagens && (
            <div className="flex h-full flex-col justify-end gap-3">
              <div>
                <p className="text-lg font-bold text-gray-900">Como posso ajudar hoje?</p>
                <p className="text-sm text-gray-500">
                  Pergunte sobre suas notas fiscais e garantias, ou escolha uma sugestão.
                </p>
              </div>
              <div className="space-y-2">
                {SUGESTOES.map((sugestao) => (
                  <button
                    key={sugestao}
                    onClick={() => enviarMensagem(sugestao)}
                    disabled={!conectado || aguardando}
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-sm text-gray-700 transition hover:border-gray-400 hover:bg-gray-100 disabled:opacity-50"
                  >
                    {sugestao}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mensagens.map((msg, index) => (
            <div key={index} className={`flex ${msg.autor === 'Eu' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                  msg.autor === 'Eu'
                    ? 'bg-gray-900 text-white'
                    : msg.autor === 'Erro'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-gray-200 text-gray-800'
                }`}
              >
                <strong className="mb-0.5 block text-[10px] uppercase tracking-wide opacity-70">
                  {msg.autor}
                </strong>
                <span className="whitespace-pre-wrap">{msg.texto}</span>
              </div>
            </div>
          ))}
          {aguardando && <p className="text-xs text-gray-400">Gerando resposta…</p>}
          <div ref={fimRef} />
        </div>

        {/* Campo de mensagem */}
        <div className="border-t border-gray-100 bg-white p-3">
          <div className="flex items-center gap-2 rounded-xl border border-gray-300 px-3 py-2 focus-within:ring-2 focus-within:ring-gray-400">
            <input
              type="text"
              value={inputTexto}
              onChange={(e) => setInputTexto(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && enviarMensagem()}
              disabled={!conectado}
              className="flex-1 bg-transparent text-sm text-gray-900 placeholder-gray-400 focus:outline-none disabled:opacity-60"
              placeholder="Pergunte ao assistente..."
            />
            <button
              onClick={() => enviarMensagem()}
              disabled={!conectado || aguardando || !inputTexto.trim()}
              aria-label="Enviar mensagem"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-white transition hover:bg-black disabled:opacity-40"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 19.5v-15m0 0l-6.75 6.75M12 4.5l6.75 6.75" />
              </svg>
            </button>
          </div>
          <p className="mt-1.5 px-1 text-[11px] text-gray-400">Enter envia a mensagem</p>
        </div>
      </div>

      {/* Botão flutuante */}
      <button
        onClick={() => setAberto((v) => !v)}
        aria-label={aberto ? 'Fechar assistente' : 'Abrir assistente'}
        aria-expanded={aberto}
        className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gray-900 text-white shadow-lg transition hover:bg-black focus:outline-none focus:ring-2 focus:ring-gray-700 focus:ring-offset-2"
      >
        {aberto ? (
          <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM12 20.25c4.97 0 9-3.694 9-8.25S16.97 3.75 12 3.75 3 7.444 3 12c0 1.6.5 3.09 1.36 4.34L3.75 20.25l4.18-.9A9.9 9.9 0 0012 20.25z" />
          </svg>
        )}
      </button>
    </>
  )
}