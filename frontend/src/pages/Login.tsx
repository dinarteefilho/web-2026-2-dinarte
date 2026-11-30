import { useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { signIn, signOut } from 'aws-amplify/auth'
import { GoogleLogin } from '@react-oauth/google'

interface LoginForm {
  email: string
  password: string
}

interface FormErrors {
  email?: string
  password?: string
}

function validate(form: LoginForm): FormErrors {
  const errors: FormErrors = {}

  if (!form.email.trim()) {
    errors.email = 'E-mail é obrigatório.'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Informe um e-mail válido.'
  }

  if (!form.password) {
    errors.password = 'Senha é obrigatória.'
  } else if (form.password.length < 6) {
    errors.password = 'A senha deve ter pelo menos 6 caracteres.'
  }

  return errors
}

export default function Login() {
  const navigate = useNavigate()

  const [form, setForm] = useState<LoginForm>({ email: '', password: '' })
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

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
    const validationErrors = validate(form)
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }
    try {
      console.log('Iniciando tentativa de login para:', form.email)
      // Encerra qualquer sessão antiga do Cognito antes de entrar
      // (evita "There is already a signed in user")
      try {
        await signOut()
      } catch {
        // sem sessão anterior: segue o fluxo
      }
      await signIn({ username: form.email.trim(), password: form.password })
      navigate('/dashboard')
    } catch (error) {
      console.error('ERRO DETALHADO DA AWS:', error)
      const nome = error instanceof Error ? error.name : ''
      if (nome === 'NotAuthorizedException' || nome === 'UserNotFoundException') {
        setAuthError('E-mail ou senha incorretos.')
      } else if (nome === 'UserNotConfirmedException') {
        setAuthError('Confirme o seu e-mail antes de entrar.')
      } else if (nome === 'NetworkError' || nome === 'TypeError') {
        setAuthError('Falha de conexão. Verifique a internet e tente de novo.')
      } else {
        setAuthError(`Não foi possível entrar (${nome || 'erro desconhecido'}). Tente novamente.`)
      }
    }
  }

  const handleGoogleSuccess = (credentialResponse: any) => {
    const jwtToken = credentialResponse.credential;
    
    console.log("=== TOKEN JWT GERADO PELO GOOGLE ===");
    console.log(jwtToken);
    
    localStorage.setItem('google_token', jwtToken);
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-200 p-8">

        {/* Logo / Header */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-gray-900 mb-4">
            <svg
              className="w-7 h-7 text-white"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Entrar na conta</h1>
          <p className="text-sm text-gray-500 mt-1">Bem-vindo de volta!</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {/* E-mail */}
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              E-mail
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={handleChange}
              aria-describedby={errors.email ? 'email-error' : undefined}
              aria-invalid={!!errors.email}
              placeholder="seu@email.com"
              className={`w-full rounded-lg border px-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 transition ${
                errors.email
                  ? 'border-red-400 focus:ring-red-200'
                  : 'border-gray-300 focus:ring-gray-400'
              }`}
            />
            {errors.email && (
              <p id="email-error" className="mt-1 text-xs text-red-500">
                {errors.email}
              </p>
            )}
          </div>

          {/* Senha */}
          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Senha
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={handleChange}
              aria-describedby={errors.password ? 'password-error' : undefined}
              aria-invalid={!!errors.password}
              placeholder="••••••••"
              className={`w-full rounded-lg border px-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 transition ${
                errors.password
                  ? 'border-red-400 focus:ring-red-200'
                  : 'border-gray-300 focus:ring-gray-400'
              }`}
            />
            {errors.password && (
              <p id="password-error" className="mt-1 text-xs text-red-500">
                {errors.password}
              </p>
            )}
          </div>

          {/* Esqueceu a senha */}
          <div className="text-right">
            <a href="#" className="text-xs text-gray-500 hover:text-gray-900 transition hover:underline">
              Esqueceu a senha?
            </a>
          </div>

          {/* Erro de autenticação */}
          {authError && (
            <p role="alert" className="text-sm text-red-500 text-center -mb-1">
              {authError}
            </p>
          )}

          {/* Submit */}
          <button
            type="submit"
            className="w-full bg-gray-900 hover:bg-black active:bg-gray-800 text-white font-semibold py-2.5 rounded-lg transition focus:outline-none focus:ring-2 focus:ring-gray-700 focus:ring-offset-2"
          >
            Entrar
          </button>
        </form>

        {/* Divisor Visual */}
        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-200" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white px-2 text-gray-400">ou</span>
          </div>
        </div>

        {/* Botão de Login do Google */}
        <div className="flex justify-center w-full">
          <GoogleLogin
            onSuccess={handleGoogleSuccess}
            onError={() => console.log('Erro no Login com o Google')}
            width="100%"
          />
        </div>

        <p className="mt-6 text-center text-sm text-gray-500">
          Não tem uma conta?{' '}
          <Link to="/register" className="text-gray-900 font-semibold hover:underline">
            Criar conta
          </Link>
        </p>
      </div>
    </div>
  )
}