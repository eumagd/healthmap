import { useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import './LaboratoryLayout.css'

const navigation = [
  { id: 'home', label: 'Início', icon: 'home', to: '/laboratorio' },
  {
    id: 'insert',
    label: 'Inserir exame',
    icon: 'upload',
    to: '/laboratorio/exames/novo',
  },
  { id: 'uploads', label: 'Envios', icon: 'history' },
]

const iconPaths = {
  home: (
    <path d="m3 11 9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
  ),
  upload: (
    <>
      <path d="M12 16V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M4 20h16" />
    </>
  ),
  history: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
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
      className="lab-icon"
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

function LaboratoryLayout({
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
    <div className="lab-app">
      <aside className="lab-sidebar">
        <div className="lab-brand">
          <span className="lab-brand-icon">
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

        <nav aria-label="Navegação do laboratório" className="lab-navigation">
          {navigation.map((item) => {
            if (item.to) {
              return (
                <NavLink
                  className={({ isActive }) =>
                    isActive ? 'lab-nav-item is-active' : 'lab-nav-item'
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
                className="lab-nav-item"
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

        <div className="lab-user">
          <span aria-hidden="true" className="lab-avatar">
            LA
          </span>
          <span>
            Laboratório A
            <small>CNPJ 12.345.678/0001-90</small>
          </span>
        </div>
      </aside>

      <div className="lab-main">
        <header className="lab-topbar">
          <label className="lab-search">
            <Icon name="search" />
            <input
              aria-label="Buscar envios, exames ou pacientes"
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar envios, exames ou pacientes"
              type="search"
              value={searchValue}
            />
          </label>

          <div className="lab-topbar-actions">
            <button
              aria-label="Notificações"
              className="lab-notifications"
              onClick={() =>
                onNotice(
                  'As notificações serão implementadas em uma próxima etapa.',
                )
              }
              type="button"
            >
              <Icon name="bell" />
            </button>
            <span aria-hidden="true" className="lab-avatar">
              LA
            </span>
          </div>
        </header>

        <main className="lab-content">
          {notice && (
            <p className="lab-notice" role="status">
              {notice}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  )
}

export default LaboratoryLayout
