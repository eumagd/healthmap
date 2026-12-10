import { useEffect, useState } from 'react'
import './ThemeToggle.css'

const themes = ['system', 'light', 'dark']
const themeLabels = {
  system: 'sistema',
  light: 'claro',
  dark: 'escuro',
}

function readStoredTheme() {
  try {
    const preference = localStorage.getItem('healthmap-theme')
    return themes.includes(preference) ? preference : 'system'
  } catch (error) {
    console.warn('Não foi possível ler a preferência de tema.', error)
    return 'system'
  }
}

function applyTheme(preference) {
  const isDark =
    preference === 'dark' ||
    (preference === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
}

function ThemeToggle() {
  const [theme, setTheme] = useState(readStoredTheme)

  useEffect(() => {
    applyTheme(theme)

    if (theme !== 'system') {
      return undefined
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemTheme = () => applyTheme('system')
    mediaQuery.addEventListener('change', updateSystemTheme)
    return () => mediaQuery.removeEventListener('change', updateSystemTheme)
  }, [theme])

  function cycleTheme() {
    const nextTheme = themes[(themes.indexOf(theme) + 1) % themes.length]
    try {
      localStorage.setItem('healthmap-theme', nextTheme)
    } catch (error) {
      console.error('Não foi possível salvar a preferência de tema.', error)
    }
    setTheme(nextTheme)
  }

  return (
    <button
      aria-label={`Tema atual: ${themeLabels[theme]}. Alterar tema.`}
      className="theme-toggle"
      onClick={cycleTheme}
      type="button"
    >
      Tema: {themeLabels[theme]}
    </button>
  )
}

export default ThemeToggle
