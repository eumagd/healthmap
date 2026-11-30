import { useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import './PhysicianLayout.css'

const navigation = [
  { id: 'home', label: 'Início', icon: 'home', to: '/medico' },
  { id: 'patients', label: 'Pacientes', icon: 'patients' },
  { id: 'records', label: 'Novo registro', icon: 'record' },
]

const iconPaths = {
  home: (
    <path d="m3 11 9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  ),
  patients: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-1a6 6 0 0 1 12 0v1" />
      <path d="M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.5V20" />
    </>
  ),
  record: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 14h6m-3-3v6" />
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
      className="physician-icon"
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

function PhysicianLayout({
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
    <div className="physician-app">
      <aside className="physician-sidebar">
        <div className="physician-brand">
          <span className="physician-brand-icon">
            <svg
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" />
            </svg>
          </span>
          <span>HealthMap</span>
        </div>

        <nav
          aria-label="Navegação do médico"
          className="physician-navigation"
        >
          {navigation.map((item) => {
            if (item.to) {
              return (
                <NavLink
                  className={({ isActive }) =>
                    isActive
                      ? 'physician-nav-item is-active'
                      : 'physician-nav-item'
                  }
                  end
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
                className="physician-nav-item"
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

        <div className="physician-user">
          <span aria-hidden="true" className="physician-avatar">
            AS
          </span>
          <span>
            Dra. Ana Souza
            <small>CRM 12345-AL</small>
          </span>
        </div>
      </aside>

      <div className="physician-main">
        <header className="physician-topbar">
          <label className="physician-search">
            <Icon name="search" />
            <input
              aria-label="Buscar pacientes ou registros"
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar pacientes ou registros"
              type="search"
              value={searchValue}
            />
          </label>

          <div className="physician-topbar-actions">
            <button
              aria-label="Notificações"
              className="physician-notifications"
              onClick={() =>
                onNotice(
                  'As notificações serão implementadas em uma próxima etapa.',
                )
              }
              type="button"
            >
              <Icon name="bell" />
            </button>
            <span aria-hidden="true" className="physician-avatar">
              AS
            </span>
          </div>
        </header>

        <main className="physician-content">
          {notice && (
            <p className="physician-notice" role="status">
              {notice}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  )
}

export default PhysicianLayout
