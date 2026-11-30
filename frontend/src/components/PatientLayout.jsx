import { useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import './PatientLayout.css'

const navigation = [
  { id: 'home', label: 'Início', icon: 'home', to: '/paciente' },
  {
    id: 'history',
    label: 'Histórico',
    icon: 'history',
    to: '/paciente/historico',
  },
  {
    id: 'share',
    label: 'Compartilhar',
    icon: 'share',
    to: '/paciente/compartilhar',
  },
  {
    id: 'permissions',
    label: 'Autorizações',
    icon: 'shield',
    to: '/paciente/autorizacoes',
  },
  {
    id: 'audit',
    label: 'Auditoria',
    icon: 'document',
    to: '/paciente/auditoria',
  },
]

const iconPaths = {
  home: (
    <path d="m3 11 9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  ),
  history: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  share: (
    <>
      <path d="M4 12v7h16v-7" />
      <path d="M12 3v12m-4-8 4-4 4 4" />
    </>
  ),
  shield: (
    <path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" />
  ),
  document: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z" />
      <path d="M10 21h4" />
    </>
  ),
}

function Icon({ name }) {
  return (
    <svg
      aria-hidden="true"
      className="patient-icon"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      {iconPaths[name]}
    </svg>
  )
}

function PatientLayout({
  children,
  notice,
  onNotice,
  onSearchChange,
  pageTitle,
  searchValue,
}) {
  useEffect(() => {
    document.title = `HealthMap | ${pageTitle}`
  }, [pageTitle])

  return (
    <div className="patient-app">
      <aside className="patient-sidebar">
        <div className="patient-brand">
          <span className="patient-brand-icon">
            <Icon name="shield" />
          </span>
          <span>HealthMap</span>
        </div>

        <nav aria-label="Navegação do paciente" className="patient-navigation">
          {navigation.map((item) => {
            if (item.to) {
              return (
                <NavLink
                  className={({ isActive }) =>
                    isActive
                      ? 'patient-nav-item is-active'
                      : 'patient-nav-item'
                  }
                  end={item.id === 'home'}
                  key={item.id}
                  to={item.to}
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
              )
            }

            return (
              <button
                className="patient-nav-item"
                key={item.id}
                onClick={() =>
                  onNotice(
                    `A tela “${item.label}” será implementada em uma próxima etapa.`,
                  )
                }
                type="button"
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="patient-user">
          <span aria-hidden="true" className="patient-avatar">
            JS
          </span>
          <span>
            João da Silva
            <small>Paciente</small>
          </span>
        </div>
      </aside>

      <div className="patient-main">
        <header className="patient-topbar">
          <label className="patient-search">
            <Icon name="search" />
            <input
              aria-label="Buscar registros, profissionais ou exames"
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar registros, profissionais ou exames"
              type="search"
              value={searchValue}
            />
          </label>

          <div className="patient-topbar-actions">
            <button
              aria-label="Notificações"
              className="patient-notifications"
              onClick={() =>
                onNotice('As notificações serão implementadas em uma próxima etapa.')
              }
              type="button"
            >
              <Icon name="bell" />
            </button>
            <span aria-hidden="true" className="patient-avatar">
              JS
            </span>
          </div>
        </header>

        <main className="patient-content">
          {notice && (
            <p className="patient-notice" role="status">
              {notice}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  )
}

export default PatientLayout
