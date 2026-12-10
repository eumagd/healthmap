import { useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import AuthenticatedUser from './AuthenticatedUser.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import './AdminLayout.css'

function AdminLayout({ children, pageTitle }) {
  useEffect(() => {
    document.title = `HealthMap | ${pageTitle}`
  }, [pageTitle])

  return (
    <div className="admin-app">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <span className="admin-brand-icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
              <path d="m9 12 2 2 4-5" />
            </svg>
          </span>
          <span>HealthMap</span>
        </div>

        <nav aria-label="Navegação administrativa" className="admin-navigation">
          <NavLink
            className={({ isActive }) =>
              isActive ? 'admin-nav-item is-active' : 'admin-nav-item'
            }
            to="/admin"
          >
            <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="9" cy="8" r="3" />
              <path d="M3 20v-1a6 6 0 0 1 12 0v1" />
              <path d="M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.5V20" />
            </svg>
            Validações pendentes
          </NavLink>
        </nav>

        <AuthenticatedUser
          avatarClassName="admin-avatar"
          className="admin-user"
        />
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <span>Painel administrativo</span>
          <ThemeToggle />
        </header>
        <div className="admin-content">{children}</div>
      </main>
    </div>
  )
}

export default AdminLayout
