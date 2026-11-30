import { useState } from 'react'
import PatientLayout from '../components/PatientLayout.jsx'
import matchesSearch from '../utils/matchesSearch.js'
import './PatientHistoryPage.css'

const records = [
  {
    date: '10/01/2026',
    description: 'Exame de sangue',
    responsible: 'Laboratório A',
    type: 'Exame',
  },
  {
    date: '15/01/2026',
    description: 'Diagnóstico',
    responsible: 'Dra. Ana Souza',
    type: 'Diagnóstico',
  },
  {
    date: '20/01/2026',
    description: 'Prescrição',
    responsible: 'Dra. Ana Souza',
    type: 'Prescrição',
  },
  {
    date: '22/01/2026',
    description: 'Correção do diagnóstico de 15/01',
    responsible: 'Dra. Ana Souza',
    type: 'Correção',
  },
  {
    date: '05/03/2026',
    description: 'Exame de imagem',
    responsible: 'Laboratório B',
    type: 'Exame',
  },
  {
    date: '10/03/2026',
    description: 'Observação clínica',
    responsible: 'Dr. Pedro Lima',
    type: 'Observação',
  },
]

const recordTypes = [
  'Exame',
  'Diagnóstico',
  'Prescrição',
  'Correção',
  'Observação',
]

const professionals = [
  'Dra. Ana Souza',
  'Dr. Pedro Lima',
  'Laboratório A',
  'Laboratório B',
]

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
  const today = new Date()

  const visibleRecords = records.filter((record) => {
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
          onClick={() =>
            setNotice('A exportação do histórico será implementada em uma próxima etapa.')
          }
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
                <tr key={`${record.date}-${record.description}`}>
                  <td>{record.date}</td>
                  <td>
                    <strong>{record.description}</strong>
                  </td>
                  <td>{record.responsible}</td>
                  <td>
                    <span className="history-type-badge">{record.type}</span>
                  </td>
                  <td>
                    <span className="history-integrity-badge">
                      <span aria-hidden="true">✓</span> Verificado
                    </span>
                  </td>
                  <td>
                    <button
                      className="history-open"
                      onClick={() =>
                        setNotice(
                          'A tela de detalhes do registro será implementada em uma próxima etapa.',
                        )
                      }
                      type="button"
                    >
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
              {visibleRecords.length === 0 && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    Nenhum registro corresponde aos filtros selecionados.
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
