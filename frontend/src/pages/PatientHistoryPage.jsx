import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PatientLayout from '../components/PatientLayout.jsx'
import { loadPatientRecords } from '../services/patientData.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PatientHistoryPage.css'

function isWithinPeriod(dateValue, periodInMonths, today) {
  if (periodInMonths === 'all') {
    return true
  }

  const [day, month, year] = dateValue.split('/').map(Number)
  const recordDate = new Date(year, month - 1, day)
  const cutoffDate = new Date(today)
  cutoffDate.setMonth(cutoffDate.getMonth() - Number(periodInMonths))

  return recordDate >= cutoffDate && recordDate <= today
}

function PatientHistoryPage() {
  const [globalSearch, setGlobalSearch] = useState('')
  const [filters, setFilters] = useState({
    type: 'all',
    period: '12',
    professional: 'all',
    keyword: '',
  })
  const [notice, setNotice] = useState('')
  const [patientRecords, setPatientRecords] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const today = new Date()
  const recordTypes = [...new Set(patientRecords.map((record) => record.type))]
  const professionals = [
    ...new Set(patientRecords.map((record) => record.responsible)),
  ]

  useEffect(() => {
    let isCurrent = true
    loadPatientRecords()
      .then((records) => {
        if (isCurrent) setPatientRecords(records)
      })
      .catch((error) => {
        if (isCurrent) setNotice(error.message || 'Não foi possível carregar o histórico.')
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })
    return () => {
      isCurrent = false
    }
  }, [])

  const visibleRecords = patientRecords.filter((record) => {
    const matchesText = [
      matchesSearch(
        globalSearch,
        record.date,
        record.description,
        record.responsible,
        record.type,
      ),
      matchesSearch(
        filters.keyword,
        record.date,
        record.description,
        record.responsible,
        record.type,
      ),
    ].every(Boolean)
    const matchesType = filters.type === 'all' || record.type === filters.type
    const matchesProfessional =
      filters.professional === 'all' ||
      record.responsible === filters.professional

    return (
      matchesText &&
      matchesType &&
      matchesProfessional &&
      isWithinPeriod(record.date, filters.period, today)
    )
  })

  function updateFilter(name, value) {
    setFilters((currentFilters) => ({
      ...currentFilters,
      [name]: value,
    }))
  }

  function exportHistory() {
    const escapeCsv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const lines = [
      ['Data', 'Tipo', 'Responsável', 'Descrição', 'Registro', 'Transação'].map(escapeCsv).join(','),
      ...visibleRecords.map((record) =>
        [
          record.date,
          record.type,
          record.responsible,
          record.description,
          record.id,
          record.transactionHash,
        ].map(escapeCsv).join(','),
      ),
    ]
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'healthmap-historico.csv'
    link.click()
    URL.revokeObjectURL(url)
    setNotice('Histórico exportado como CSV.')
  }

  return (
    <PatientLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setGlobalSearch}
      pageTitle="Histórico médico"
      searchValue={globalSearch}
    >
      <div className="patient-history-heading">
        <div>
          <h1>Histórico médico</h1>
          <p>Linha do tempo com autoria e integridade verificáveis.</p>
        </div>
        <button
          className="history-export"
          onClick={exportHistory}
          type="button"
        >
          Exportar
        </button>
      </div>

      <section aria-label="Filtros do histórico" className="history-filters">
        <label className="history-filter" htmlFor="history-type">
          <span>Tipo</span>
          <select
            id="history-type"
            onChange={(event) => updateFilter('type', event.target.value)}
            value={filters.type}
          >
            <option value="all">Todos</option>
            {recordTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>

        <label className="history-filter" htmlFor="history-period">
          <span>Período</span>
          <select
            id="history-period"
            onChange={(event) => updateFilter('period', event.target.value)}
            value={filters.period}
          >
            <option value="12">Últimos 12 meses</option>
            <option value="all">Todo o período</option>
          </select>
        </label>

        <label className="history-filter" htmlFor="history-professional">
          <span>Profissional</span>
          <select
            id="history-professional"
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

        <label className="history-filter" htmlFor="history-keyword">
          <span>Buscar</span>
          <input
            id="history-keyword"
            onChange={(event) => updateFilter('keyword', event.target.value)}
            placeholder="Palavra-chave"
            type="search"
            value={filters.keyword}
          />
        </label>
      </section>

      <section
        aria-labelledby="history-records-title"
        className="patient-card history-records-card"
      >
        <h2 id="history-records-title">
          {visibleRecords.length}{' '}
          {visibleRecords.length === 1 ? 'registro' : 'registros'}
        </h2>
        <div className="patient-table-scroll">
          <table className="patient-table history-table">
            <caption className="patient-sr-only">
              Histórico médico e status de integridade
            </caption>
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Registro</th>
                <th scope="col">Responsável</th>
                <th scope="col">Tipo</th>
                <th scope="col">Integridade</th>
                <th scope="col">
                  <span className="patient-sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRecords.map((record) => (
                <tr key={record.id}>
                  <td>{record.date}</td>
                  <td>
                    <strong>{record.description}</strong>
                  </td>
                  <td>{record.responsible}</td>
                  <td>
                    <span className="history-type-badge">{record.type}</span>
                  </td>
                  <td>
                    <span
                      className={
                        record.status === 'confirmed'
                          ? 'history-integrity-badge'
                          : 'history-integrity-badge is-pending'
                      }
                    >
                      {record.status === 'confirmed'
                        ? <><span aria-hidden="true">✓</span> Confirmado</>
                        : 'Documento indisponível'}
                    </span>
                  </td>
                  <td>
                    <Link
                      className="history-open"
                      to={`/paciente/historico/${record.id}`}
                    >
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))}
              {!isLoading && visibleRecords.length === 0 && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    Nenhum registro corresponde aos filtros selecionados.
                  </td>
                </tr>
              )}
              {isLoading && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    Carregando registros da blockchain…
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

export default PatientHistoryPage
