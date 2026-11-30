import { useState } from 'react'
import './LoginPage.css'

const profiles = [
  { id: 'patient', label: 'Paciente' },
  { id: 'laboratory', label: 'Laboratório' },
  { id: 'doctor', label: 'Médico' },
]

const features = [
  {
    icon: 'shield',
    title: 'Integridade verificável',
    description: 'Cada registro tem hash e autoria na blockchain.',
  },
  {
    icon: 'lock',
    title: 'Você decide quem acessa',
    description: 'Autorizações por documento, prazo e permissão.',
  },
  {
    icon: 'document',
    title: 'Histórico unificado',
    description: 'Laboratórios e médicos contribuem em um só lugar.',
  },
]

function BrandMark() {
  return (
    <svg
      aria-hidden="true"
      className="brand-mark"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  )
}

function FeatureIcon({ name }) {
  const paths = {
    shield: (
      <path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" />
    ),
    lock: (
      <>
        <path d="M5 11h14v10H5z" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </>
    ),
    document: (
      <>
        <path d="M6 3h9l4 4v14H6z" />
        <path d="M14 3v5h5" />
      </>
    ),
  }

  return (
    <svg
      aria-hidden="true"
      className="feature-icon"
      fill="none"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  )
}

function LoginPage() {
  const [selectedProfile, setSelectedProfile] = useState('patient')
  const [message, setMessage] = useState('')

  function handleSubmit(event) {
    event.preventDefault()
    setMessage('A autenticação com carteira será integrada em uma próxima etapa.')
  }

  return (
    <main className="login-shell flex min-h-screen w-full">
      <section className="login-story" aria-label="Sobre o HealthMap">
        <div className="brand">
          <span className="brand-icon">
            <BrandMark />
          </span>
          <span>HealthMap</span>
        </div>

        <h1 className="story-title">
          Seu histórico médico, sob o seu controle.
        </h1>

        <ul className="feature-list">
          {features.map((feature) => (
            <li className="feature-item" key={feature.title}>
              <FeatureIcon name={feature.icon} />
              <div>
                <strong>{feature.title}</strong>
                <span>{feature.description}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="login-panel" aria-labelledby="login-title">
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
            <button
              className="text-action signup-action"
              onClick={() => setMessage('O cadastro será implementado em uma próxima etapa.')}
              type="button"
            >
              Criar conta
            </button>
          </p>
        </form>
      </section>
    </main>
  )
}

export default LoginPage
