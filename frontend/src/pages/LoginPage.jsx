import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import './LoginPage.css'

const profiles = [
  { id: 'patient', label: 'Paciente' },
  { id: 'laboratory', label: 'Laboratório' },
  { id: 'doctor', label: 'Médico' },
]

function LoginPage() {
  const [selectedProfile, setSelectedProfile] = useState('patient')
  const [message, setMessage] = useState('')

  function handleSubmit(event) {
    event.preventDefault()
    setMessage('A autenticação com carteira será integrada em uma próxima etapa.')
  }

  return (
    <AuthLayout panelLabel="Entrar">
      <form className="login-form" onSubmit={handleSubmit}>
        <div>
          <h2 id="login-title">Entrar</h2>
          <p className="login-intro">Acesse sua conta HealthMap.</p>
        </div>

        <div className="profile-tabs" role="group" aria-label="Perfil">
          {profiles.map((profile) => (
            <button
              aria-pressed={selectedProfile === profile.id}
              className={
                selectedProfile === profile.id
                  ? 'profile-tab is-active'
                  : 'profile-tab'
              }
              key={profile.id}
              onClick={() => {
                setSelectedProfile(profile.id)
                setMessage('')
              }}
              type="button"
            >
              {profile.label}
            </button>
          ))}
        </div>

        <label className="login-field" htmlFor="login-identity">
          <span>E-mail ou CPF</span>
          <input
            autoComplete="username"
            id="login-identity"
            name="identity"
            placeholder="voce@email.com"
            type="text"
          />
        </label>

        <label className="login-field" htmlFor="login-password">
          <span>Senha</span>
          <input
            autoComplete="current-password"
            id="login-password"
            name="password"
            placeholder="••••••••"
            type="password"
          />
        </label>

        <div className="login-options">
          <label className="remember-option" htmlFor="remember-session">
            <input id="remember-session" name="remember-session" type="checkbox" />
            <span>Manter conectado</span>
          </label>
          <button
            className="text-action"
            onClick={() =>
              setMessage('A recuperação de acesso será definida em uma próxima etapa.')
            }
            type="button"
          >
            Esqueci a senha
          </button>
        </div>

        <button className="login-submit" type="submit">
          Entrar
        </button>

        {message && (
          <p className="login-message" role="status">
            {message}
          </p>
        )}

        <p className="signup-prompt">
          Ainda não tem conta?{' '}
          <Link className="text-action signup-action" to="/cadastro">
            Criar conta
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}

export default LoginPage
