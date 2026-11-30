import { useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { signUp, confirmSignUp, resendSignUpCode, signIn, signOut } from 'aws-amplify/auth'

interface RegisterForm {
  name: string
  email: string
  password: string
  confirm: string
}

type Errors = Partial<Record<keyof RegisterForm, string>>

function validate(form: RegisterForm): Errors {
  const errors: Errors = {}

  if (!form.name.trim()) errors.name = 'Nome é obrigatório.'

  if (!form.email.trim()) {
    errors.email = 'E-mail é obrigatório.'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Informe um e-mail válido.'
  }

  // Política padrão do Cognito: 8+ caracteres, maiúscula, minúscula, número e símbolo
  if (!form.password) {
    errors.password = 'Senha é obrigatória.'
  } else if (form.password.length < 8) {
    errors.password = 'A senha deve ter pelo menos 8 caracteres.'
  } else if (!/[a-z]/.test(form.password) || !/[A-Z]/.test(form.password)) {
    errors.password = 'Use letras maiúsculas e minúsculas.'
  } else if (!/\d/.test(form.password)) {
    errors.password = 'Inclua pelo menos um número.'
  } else if (!/[^A-Za-z0-9]/.test(form.password)) {
    errors.password = 'Inclua pelo menos um símbolo (ex.: ! @ # $).'
  }

  if (!form.confirm) {
    errors.confirm = 'Confirme a senha.'
  } else if (form.confirm !== form.password) {
    errors.confirm = 'As senhas não coincidem.'
  }

  return errors
}

function mensagemErro(error: unknown): string {
  const nome = error instanceof Error ? error.name : ''
  switch (nome) {
    case 'UsernameExistsException':
      return 'Já existe uma conta com esse e-mail. Tente entrar.'
    case 'InvalidPasswordException':
      return 'Senha fora da política: use 8+ caracteres com maiúscula, minúscula, número e símbolo.'
    case 'InvalidParameterException':
      return 'Dados inválidos. Confira o e-mail e a senha.'
    case 'CodeMismatchException':
      return 'Código incorreto. Confira o e-mail e tente de novo.'
    case 'ExpiredCodeException':
      return 'Código expirado. Peça um novo código.'
    case 'LimitExceededException':
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException':
      return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'
    case 'NetworkError':
    case 'TypeError':
      return 'Falha de conexão. Verifique a internet e tente de novo.'
    default:
      return `Não foi possível concluir (${nome || 'erro desconhecido'}). Tente novamente.`
  }
}

const inputClass = (erro?: string) =>
  `w-full rounded-lg border px-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 transition ${
    erro ? 'border-red-400 focus:ring-red-200' : 'border-gray-300 focus:ring-gray-400'
  }`

export default function Register() {
  const navigate = useNavigate()

  const [form, setForm] = useState<RegisterForm>({ name: '', email: '', password: '', confirm: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  // Etapa 2: código de confirmação enviado por e-mail
  const [etapa, setEtapa] = useState<'cadastro' | 'confirmar'>('cadastro')
  const [codigo, setCodigo] = useState('')

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = e.target
    const updated = { ...form, [name]: value }
    setForm(updated)
    if (submitted) setErrors(validate(updated))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    setAuthError(null)
    setInfo(null)
    const validationErrors = validate(form)
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }
    setLoading(true)
    try {
      try {
        await signOut() // evita conflito com uma sessão antiga
      } catch {
        // sem sessão anterior
      }
      const { nextStep } = await signUp({
        username: form.email.trim(),
        password: form.password,
        options: { userAttributes: { email: form.email.trim(), name: form.name.trim() } },
      })
      if (nextStep.signUpStep === 'CONFIRM_SIGN_UP') {
        setEtapa('confirmar')
        setInfo(`Enviamos um código de confirmação para ${form.email.trim()}.`)
      } else {
        navigate('/')
      }
    } catch (error) {
      console.error('ERRO NO CADASTRO:', error)
      setAuthError(mensagemErro(error))
    } finally {
      setLoading(false)
    }
  }

  async function handleConfirmar(e: FormEvent) {
    e.preventDefault()
    setAuthError(null)
    setInfo(null)
    if (!codigo.trim()) {
      setAuthError('Informe o código recebido por e-mail.')
      return
    }
    setLoading(true)
    try {
      await confirmSignUp({ username: form.email.trim(), confirmationCode: codigo.trim() })
      // conta confirmada: entra direto
      try {
        await signIn({ username: form.email.trim(), password: form.password })
        navigate('/dashboard')
      } catch {
        navigate('/')
      }
    } catch (error) {
      console.error('ERRO NA CONFIRMAÇÃO:', error)
      setAuthError(mensagemErro(error))
    } finally {
      setLoading(false)
    }
  }

  async function reenviar() {
    setAuthError(null)
    setInfo(null)
    try {
      await resendSignUpCode({ username: form.email.trim() })
      setInfo('Código reenviado. Confira também a caixa de spam.')
    } catch (error) {
      console.error('ERRO AO REENVIAR:', error)
      setAuthError(mensagemErro(error))
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 px-4 py-8">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-200 p-8">

        {/* Logo / Header */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-gray-900 mb-4">
            <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">
            {etapa === 'cadastro' ? 'Criar conta' : 'Confirmar e-mail'}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {etapa === 'cadastro'
              ? 'Guarde suas notas fiscais e acompanhe as garantias.'
              : 'Digite o código de 6 dígitos que enviamos para o seu e-mail.'}
          </p>
        </div>

        {etapa === 'cadastro' ? (
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">Nome</label>
              <input
                id="name" name="name" type="text" autoComplete="name"
                value={form.name} onChange={handleChange}
                aria-invalid={!!errors.name} placeholder="Seu nome"
                className={inputClass(errors.name)}
              />
              {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">E-mail</label>
              <input
                id="email" name="email" type="email" autoComplete="email"
                value={form.email} onChange={handleChange}
                aria-invalid={!!errors.email} placeholder="seu@email.com"
                className={inputClass(errors.email)}
              />
              {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email}</p>}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">Senha</label>
              <input
                id="password" name="password" type="password" autoComplete="new-password"
                value={form.password} onChange={handleChange}
                aria-invalid={!!errors.password} placeholder="••••••••"
                className={inputClass(errors.password)}
              />
              {errors.password ? (
                <p className="mt-1 text-xs text-red-500">{errors.password}</p>
              ) : (
                <p className="mt-1 text-xs text-gray-400">8+ caracteres, com maiúscula, minúscula, número e símbolo.</p>
              )}
            </div>

            <div>
              <label htmlFor="confirm" className="block text-sm font-medium text-gray-700 mb-1">Confirmar senha</label>
              <input
                id="confirm" name="confirm" type="password" autoComplete="new-password"
                value={form.confirm} onChange={handleChange}
                aria-invalid={!!errors.confirm} placeholder="••••••••"
                className={inputClass(errors.confirm)}
              />
              {errors.confirm && <p className="mt-1 text-xs text-red-500">{errors.confirm}</p>}
            </div>

            {authError && <p role="alert" className="text-sm text-red-500 text-center">{authError}</p>}

            <button
              type="submit" disabled={loading}
              className="w-full bg-gray-900 hover:bg-black active:bg-gray-800 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg transition focus:outline-none focus:ring-2 focus:ring-gray-700 focus:ring-offset-2"
            >
              {loading ? 'Criando conta…' : 'Criar conta'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmar} noValidate className="space-y-5">
            {info && <p className="text-sm text-gray-600 text-center">{info}</p>}

            <div>
              <label htmlFor="codigo" className="block text-sm font-medium text-gray-700 mb-1">Código de confirmação</label>
              <input
                id="codigo" type="text" inputMode="numeric" autoComplete="one-time-code"
                value={codigo} onChange={(e) => setCodigo(e.target.value)}
                placeholder="123456"
                className={`${inputClass()} text-center tracking-widest`}
              />
            </div>

            {authError && <p role="alert" className="text-sm text-red-500 text-center">{authError}</p>}

            <button
              type="submit" disabled={loading}
              className="w-full bg-gray-900 hover:bg-black active:bg-gray-800 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg transition focus:outline-none focus:ring-2 focus:ring-gray-700 focus:ring-offset-2"
            >
              {loading ? 'Confirmando…' : 'Confirmar e entrar'}
            </button>

            <button type="button" onClick={reenviar} className="w-full text-sm text-gray-500 hover:text-gray-900 hover:underline transition">
              Não recebeu? Reenviar código
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-gray-500">
          Já tem uma conta?{' '}
          <Link to="/" className="text-gray-900 font-semibold hover:underline">Entrar</Link>
        </p>
      </div>
    </div>
  )
}