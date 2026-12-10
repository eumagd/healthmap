import { useEffect, useState } from 'react'
import PatientLayout from '../components/PatientLayout.jsx'
import { loadPatientAuditEvents } from '../services/patientData.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PatientAuditPage.css'

const periods = [
  { value: '30', label: 'Últimos 30 dias' },
  { value: '90', label: 'Últimos 90 dias' },
  { value: 'all', label: 'Todo o período' },
]

function isWithinPeriod(timestamp, periodInDays, today) {
  if (periodInDays === 'all') {
    return true
  }

  const cutoffDate = new Date(today)
  cutoffDate.setDate(cutoffDate.getDate() - Number(periodInDays))
  const eventDate = new Date(timestamp)

  return eventDate >= cutoffDate && eventDate <= today
}

function PatientAuditPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [filters, setFilters] = useState({
    professional: 'all',
    action: 'all',
    period: '30',
  })
  const [patientAuditEvents, setPatientAuditEvents] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const today = new Date()
  const professionals = [
    ...new Set(patientAuditEvents.map(({ professional }) => professional)),
  ]
  const actions = [
    ...new Set(patientAuditEvents.map(({ action }) => action)),
  ]
  useEffect(() => {
    let isCurrent = true
    loadPatientAuditEvents()
      .then((events) => {
        if (isCurrent) setPatientAuditEvents(events)
      })
      .catch((error) => {
        if (isCurrent) setNotice(error.message || 'Não foi possível carregar a auditoria.')
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })
    return () => {
      isCurrent = false
    }
  }, [])
  const visibleEvents = patientAuditEvents.filter((event) => {
    const matchesFilters =
      (filters.professional === 'all' ||
        event.professional === filters.professional) &&
      (filters.action === 'all' || event.action === filters.action) &&
      isWithinPeriod(event.timestamp, filters.period, today)
    const matchesText = matchesSearch(
      searchValue,
      event.dateLabel,
      event.professional,
      event.action,
      event.resource,
      event.authorization,
      event.transaction,
    )

    return matchesFilters && matchesText
  })

  function updateFilter(name, value) {
    setFilters((currentFilters) => ({
      ...currentFilters,
      [name]: value,
    }))
  }

  function exportAudit() {
    const escapeCsv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const lines = [
      ['Data e hora', 'Profissional', 'Ação', 'Recurso', 'Autorização', 'Transação'].map(escapeCsv).join(','),
      ...visibleEvents.map((event) =>
        [
          event.dateLabel,
          event.professional,
          event.action,
          event.resource,
          event.authorization,
          event.transaction,
        ].map(escapeCsv).join(','),
      ),
    ]
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'healthmap-auditoria.csv'
    link.click()
    URL.revokeObjectURL(url)
    setNotice('Auditoria exportada como CSV.')
  }

  return (
    <PatientLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Auditoria de acessos"
      searchValue={searchValue}
    >
      <div className="audit-heading">
        <div>
          <h1>Auditoria</h1>
          <p>Registro à prova de adulteração de quem fez o quê.</p>
        </div>
        <button
          className="audit-export"
          onClick={exportAudit}
          type="button"
        >
          Exportar
        </button>
      </div>

      <section aria-label="Filtros da auditoria" className="audit-filters">
        <label className="audit-filter" htmlFor="audit-professional">
          Profissional
          <select
            id="audit-professional"
            onChange={(event) =>
              updateFilter('professional', event.target.value)
            }
            value={filters.professional}
          >
            <option value="all">Todos</option>
            {professionals.map((professional) => (
              <option key={professional} value={professional}>
                {professional}
              </option>
            ))}
          </select>
        </label>

        <label className="audit-filter" htmlFor="audit-action">
          Ação
          <select
            id="audit-action"
            onChange={(event) => updateFilter('action', event.target.value)}
            value={filters.action}
          >
            <option value="all">Todas</option>
            {actions.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </label>

        <label className="audit-filter" htmlFor="audit-period">
          Período
          <select
            id="audit-period"
            onChange={(event) => updateFilter('period', event.target.value)}
            value={filters.period}
          >
            {periods.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section
        aria-label={`${visibleEvents.length} eventos de auditoria`}
        className="patient-card audit-table-card"
      >
        <div className="patient-table-scroll">
          <table className="patient-table audit-table">
            <caption className="patient-sr-only">
              Eventos registrados na auditoria de acessos
            </caption>
            <thead>
              <tr>
                <th scope="col">Data e hora</th>
                <th scope="col">Profissional</th>
                <th scope="col">Ação</th>
                <th scope="col">Recurso</th>
                <th scope="col">Autorização</th>
                <th scope="col">Transação</th>
              </tr>
            </thead>
            <tbody>
              {visibleEvents.map((event) => (
                <tr key={event.id}>
                  <td>{event.dateLabel}</td>
                  <td>{event.professional}</td>
                  <td>{event.action}</td>
                  <td>{event.resource}</td>
                  <td>{event.authorization}</td>
                  <td>
                    <code>{event.transaction}</code>
                  </td>
                </tr>
              ))}
              {!isLoading && visibleEvents.length === 0 && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    Nenhum evento corresponde aos filtros selecionados.
                  </td>
                </tr>
              )}
              {isLoading && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    Carregando eventos da blockchain e da API…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </PatientLayout>
  )
}

export default PatientAuditPage
