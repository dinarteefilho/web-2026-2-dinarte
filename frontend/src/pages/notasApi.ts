// Chamadas à API de notas fiscais (api.dinarte...), protegidas pelo token do Cognito.

import { fetchAuthSession } from 'aws-amplify/auth'

const API_URL = (
  (import.meta.env.VITE_API_URL as string | undefined) ??
  'https://api.dinarte.zangado.web.ufersa.dev.br'
).replace(/\/$/, '')

export interface DadosNota {
  legivel: boolean
  tipoDocumento: string | null
  emitente: string | null
  cnpj: string | null
  numeroDocumento: string | null
  dataCompra: string | null // AAAA-MM-DD
  valorTotal: number | null
  itens: { descricao: string; quantidade: number | null; valorUnitario: number | null }[]
  garantiaMeses: number | null
  garantiaAte: string | null // AAAA-MM-DD
  resumo: string | null
}

export interface Nota {
  id: string
  titulo: string
  descricao: string
  nomeArquivo: string
  tipoArquivo: string
  tamanho: number
  status: 'lida' | 'ilegivel' | 'falha_leitura'
  criadoEm: string
  dados: DadosNota | null
}

async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const sessao = await fetchAuthSession()
  const token = sessao.tokens?.idToken?.toString()
  if (!token) {
    throw new Error('Sem sessão do Cognito. Entre com e-mail e senha e tente de novo.')
  }

  const resposta = await fetch(`${API_URL}${caminho}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(corpo ? { 'Content-Type': 'application/json' } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })

  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) {
    if (resposta.status === 401) throw new Error('Sessão expirada. Saia e entre de novo.')
    throw new Error(dados.erro ?? dados.message ?? `Erro ${resposta.status}`)
  }
  return dados as T
}

export const listarNotas = () => chamar<{ notas: Nota[] }>('GET', '/notas')

export const enviarNota = (corpo: {
  titulo: string
  descricao: string
  nomeArquivo: string
  arquivo: string // base64, sem prefixo data:
}) => chamar<{ nota: Nota }>('POST', '/notas', corpo)

export const obterNota = (id: string) => chamar<{ nota: Nota; url: string }>('GET', `/notas/${id}`)

export const excluirNota = (id: string) => chamar<{ ok: boolean }>('DELETE', `/notas/${id}`)

// ---------- Formatação ----------

export const formatarMoeda = (v: number | null | undefined) =>
  v === null || v === undefined
    ? '—'
    : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// "2026-11-20" -> "20/11/2026" (sem passar por Date, para não mudar o dia por fuso)
export const formatarData = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

export function diasAteGarantia(garantiaAte: string | null | undefined): number | null {
  if (!garantiaAte) return null
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)
  const fim = new Date(`${garantiaAte}T00:00:00`)
  return Math.round((fim.getTime() - hoje.getTime()) / 86400000)
}