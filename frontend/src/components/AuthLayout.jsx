import { useEffect } from 'react'
import ThemeToggle from './ThemeToggle.jsx'
import './AuthLayout.css'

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

function AuthLayout({ children, panelLabel }) {
  useEffect(() => {
    document.title = `HealthMap | ${panelLabel}`
  }, [panelLabel])

  return (
    <main className="auth-shell">
      <div className="auth-theme-toggle">
        <ThemeToggle />
      </div>
      <section className="auth-story" aria-label="Sobre o HealthMap">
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

      <section className="auth-panel" aria-label={panelLabel}>
        {children}
      </section>
    </main>
  )
}

export default AuthLayout
