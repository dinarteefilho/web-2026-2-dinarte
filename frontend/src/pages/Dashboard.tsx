import { useEffect, useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { signOut } from 'aws-amplify/auth'
import { FileText, Wallet, ShieldCheck, Clock, Download, Trash2 } from 'lucide-react'
import ChatBotIA from './Chat'
import Avatar from './Avatar'
import {
  listarNotas,
  obterNota,
  excluirNota,
  formatarData,
  formatarMoeda,
  diasAteGarantia,
  type Nota,
} from './notasApi'

function tipoDoArquivo(nota: Nota): string {
  return nota.tipoArquivo === 'application/pdf' ? 'PDF' : 'IMG'
}

function FileTypeIcon({ type }: { type: string }) {
  return (
    <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-xs font-bold bg-gray-100 text-gray-600">
      {type}
    </span>
  )
}

// Situação da garantia, calculada a partir da data de vencimento
function BadgeGarantia({ nota }: { nota: Nota }) {
  const dias = diasAteGarantia(nota.dados?.garantiaAte)
  let classe = 'bg-gray-100 text-gray-600'
  let texto = 'Não informada'
  if (dias !== null) {
    if (dias < 0) {
      classe = 'bg-red-100 text-red-600'
      texto = 'Vencida'
    } else if (dias <= 30) {
      classe = 'bg-amber-100 text-amber-700'
      texto = dias === 0 ? 'Vence hoje' : `Vence em ${dias} d`
    } else {
      classe = 'bg-green-100 text-green-700'
      texto = `Até ${formatarData(nota.dados?.garantiaAte)}`
    }
  }
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${classe}`}>
      {texto}
    </span>
  )
}

function BadgeLeitura({ status }: { status: Nota['status'] }) {
  const mapa = {
    lida: { texto: 'Lida', classe: 'bg-gray-100 text-gray-700' },
    ilegivel: { texto: 'Ilegível', classe: 'bg-amber-100 text-amber-700' },
    falha_leitura: { texto: 'Sem leitura', classe: 'bg-red-100 text-red-600' },
  } as const
  const { texto, classe } = mapa[status]
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${classe}`}>
      {texto}
    </span>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [notas, setNotas] = useState<Nota[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null) // id da nota em download/exclusão

  // Encerra a sessão do Cognito antes de voltar ao login
  // (sem isso, um novo login falha com "There is already a signed in user")
  async function sair() {
    try {
      await signOut()
    } finally {
      navigate('/')
    }
  }

  useEffect(() => {
    let cancelado = false
    listarNotas()
      .then(({ notas }) => {
        if (!cancelado) setNotas(notas)
      })
      .catch((err: Error) => {
        if (!cancelado) setErro(err.message)
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })
    return () => {
      cancelado = true
    }
  }, [])

  async function abrirArquivo(nota: Nota) {
    // abre a aba antes do await para o navegador não bloquear o pop-up
    const aba = window.open('', '_blank')
    setOcupado(nota.id)
    try {
      const { url } = await obterNota(nota.id)
      if (aba) aba.location.href = url
      else window.location.href = url
    } catch (err) {
      aba?.close()
      setErro(err instanceof Error ? err.message : 'Não foi possível abrir o arquivo.')
    } finally {
      setOcupado(null)
    }
  }

  async function apagar(nota: Nota) {
    if (!window.confirm(`Excluir "${nota.titulo}"? O arquivo e os dados lidos serão apagados.`)) return
    setOcupado(nota.id)
    try {
      await excluirNota(nota.id)
      setNotas((atuais) => atuais.filter((n) => n.id !== nota.id))
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível excluir a nota.')
    } finally {
      setOcupado(null)
    }
  }

  const stats = useMemo(() => {
    const dias = notas.map((n) => diasAteGarantia(n.dados?.garantiaAte))
    return [
      { label: 'Notas guardadas', value: String(notas.length), Icon: FileText },
      {
        label: 'Valor total registrado',
        value: formatarMoeda(notas.reduce((soma, n) => soma + (n.dados?.valorTotal ?? 0), 0)),
        Icon: Wallet,
      },
      {
        label: 'Garantias ativas',
        value: String(dias.filter((d) => d !== null && d >= 0).length),
        Icon: ShieldCheck,
      },
      {
        label: 'Vencem em 30 dias',
        value: String(dias.filter((d) => d !== null && d >= 0 && d <= 30).length),
        Icon: Clock,
      },
    ]
  }, [notas])

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">

      {/* Navbar */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gray-900 flex items-center justify-center">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
            </svg>
          </div>
          <span className="text-lg font-bold text-gray-900">FileApp</span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <Link to="/dashboard" className="text-gray-900 border-b-2 border-gray-900 pb-0.5">
            Dashboard
          </Link>
          <Link to="/upload" className="text-gray-500 hover:text-gray-900 transition">
            Upload
          </Link>
          <Link to="/perfil" className="text-gray-500 hover:text-gray-900 transition">
            Perfil
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          <Link to="/perfil" className="flex items-center gap-2 hover:opacity-80 transition">
            <Avatar />
            <span className="hidden sm:inline text-sm font-medium text-gray-700">Meu perfil</span>
          </Link>
          <button
            onClick={sair}
            className="text-sm text-gray-500 hover:text-gray-900 transition font-medium focus:outline-none focus:ring-2 focus:ring-gray-400 rounded px-2 py-1"
          >
            Sair
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8">

        {/* Page title */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
            <p className="text-sm text-gray-500 mt-0.5">Suas notas fiscais e garantias</p>
          </div>
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 bg-gray-900 hover:bg-black text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition focus:outline-none focus:ring-2 focus:ring-gray-700 focus:ring-offset-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            Nova nota
          </Link>
        </div>

        {erro && (
          <div className="mb-6 flex items-start justify-between gap-3 rounded-lg bg-red-100 p-3 text-sm text-red-700">
            <span>{erro}</span>
            <button onClick={() => setErro(null)} className="font-medium underline" aria-label="Fechar aviso">
              Fechar
            </button>
          </div>
        )}

        {/* Stats cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {stats.map((stat) => (
            <div key={stat.label} className="bg-white rounded-xl border border-gray-200 p-5">
              <stat.Icon className="w-5 h-5 text-gray-400 mb-2" aria-hidden="true" />
              <p className="text-2xl font-bold text-gray-900">{carregando ? '…' : stat.value}</p>
              <p className="text-xs text-gray-500 mt-0.5">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Notas */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden mb-12">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900">Notas guardadas</h2>
            <span className="text-xs text-gray-400">{notas.length} {notas.length === 1 ? 'nota' : 'notas'}</span>
          </div>

          {carregando ? (
            <p className="px-6 py-10 text-center text-sm text-gray-500">Carregando suas notas…</p>
          ) : notas.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm text-gray-500">Você ainda não guardou nenhuma nota fiscal.</p>
              <Link to="/upload" className="mt-2 inline-block text-sm font-medium text-gray-900 underline">
                Enviar a primeira nota
              </Link>
            </div>
          ) : (
            <>
              {/* Table — desktop */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wide">
                    <tr>
                      <th className="text-left px-6 py-3 font-medium">Nota</th>
                      <th className="text-left px-6 py-3 font-medium">Loja</th>
                      <th className="text-left px-6 py-3 font-medium">Compra</th>
                      <th className="text-left px-6 py-3 font-medium">Valor</th>
                      <th className="text-left px-6 py-3 font-medium">Garantia</th>
                      <th className="text-left px-6 py-3 font-medium">Leitura</th>
                      <th className="text-right px-6 py-3 font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {notas.map((nota) => (
                      <tr key={nota.id} className="hover:bg-gray-50 transition">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <FileTypeIcon type={tipoDoArquivo(nota)} />
                            <div className="min-w-0">
                              <p className="font-medium text-gray-900 truncate max-w-[200px]">{nota.titulo}</p>
                              <p className="text-xs text-gray-400 truncate max-w-[200px]">{nota.nomeArquivo}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-gray-500">{nota.dados?.emitente ?? '—'}</td>
                        <td className="px-6 py-4 text-gray-500">{formatarData(nota.dados?.dataCompra)}</td>
                        <td className="px-6 py-4 text-gray-500">{formatarMoeda(nota.dados?.valorTotal)}</td>
                        <td className="px-6 py-4"><BadgeGarantia nota={nota} /></td>
                        <td className="px-6 py-4"><BadgeLeitura status={nota.status} /></td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => abrirArquivo(nota)}
                            disabled={ocupado === nota.id}
                            className="text-gray-400 hover:text-gray-900 transition focus:outline-none focus:ring-2 focus:ring-gray-300 rounded p-1 disabled:opacity-40"
                            aria-label={`Abrir ${nota.titulo}`}
                          >
                            <Download className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            onClick={() => apagar(nota)}
                            disabled={ocupado === nota.id}
                            className="ml-2 text-gray-400 hover:text-red-500 transition focus:outline-none focus:ring-2 focus:ring-red-200 rounded p-1 disabled:opacity-40"
                            aria-label={`Excluir ${nota.titulo}`}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Cards — mobile */}
              <ul className="sm:hidden divide-y divide-gray-100">
                {notas.map((nota) => (
                  <li key={nota.id} className="px-4 py-4 flex items-center gap-3">
                    <FileTypeIcon type={tipoDoArquivo(nota)} />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 truncate">{nota.titulo}</p>
                      <p className="text-xs text-gray-400">
                        {nota.dados?.emitente ?? 'Loja não identificada'} · {formatarMoeda(nota.dados?.valorTotal)}
                      </p>
                      <div className="mt-1"><BadgeGarantia nota={nota} /></div>
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        onClick={() => abrirArquivo(nota)}
                        disabled={ocupado === nota.id}
                        className="text-gray-400 hover:text-gray-900 p-1 disabled:opacity-40"
                        aria-label={`Abrir ${nota.titulo}`}
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        onClick={() => apagar(nota)}
                        disabled={ocupado === nota.id}
                        className="text-gray-400 hover:text-red-500 p-1 disabled:opacity-40"
                        aria-label={`Excluir ${nota.titulo}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

      </main>

      {/* Chatbot IA (janela flutuante) */}
      <ChatBotIA />
    </div>
  )
}
