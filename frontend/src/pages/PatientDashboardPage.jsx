import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PatientLayout from '../components/PatientLayout.jsx'
import { getStoredSession } from '../services/auth.js'
import {
  loadPatientAuditEvents,
  loadPatientAuthorizations,
  loadPatientRecords,
} from '../services/patientData.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PatientDashboardPage.css'

function PatientDashboardPage() {
  const navigate = useNavigate()
  const patientName = getStoredSession()?.name || 'paciente'
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [records, setRecords] = useState([])
  const [authorizations, setAuthorizations] = useState([])
  const [activities, setActivities] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let isCurrent = true
    async function loadDashboard() {
      try {
        const [loadedRecords, loadedAuthorizations] = await Promise.all([
          loadPatientRecords(),
          loadPatientAuthorizations(),
        ])
        const loadedActivities = await loadPatientAuditEvents(loadedRecords)
        if (!isCurrent) return
        setRecords(loadedRecords)
        setAuthorizations(loadedAuthorizations)
        setActivities(loadedActivities)
      } catch (error) {
        if (isCurrent) setNotice(error.message || 'Não foi possível carregar o painel.')
      } finally {
        if (isCurrent) setIsLoading(false)
      }
    }
    loadDashboard()
    return () => {
      isCurrent = false
    }
  }, [])

  const activeAuthorizations = authorizations.filter(
    (authorization) => authorization.status === 'active',
  )
  const visibleAuthorizations = activeAuthorizations.filter(
    (authorization) =>
      matchesSearch(
        searchValue,
        authorization.professional,
        authorization.specialty,
        authorization.documents,
        authorization.expirationDate,
      ),
  )
  const visibleRecords = records.filter((record) =>
    matchesSearch(
      searchValue,
      record.date,
      record.description,
      record.responsible,
    ),
  )
  const visibleActivities = activities.filter((activity) =>
    matchesSearch(
      searchValue,
      activity.professional,
      activity.action,
      activity.resource,
      activity.dateLabel,
    ),
  )
  const latestRecord = records[0]
  const confirmedRecords = records.filter(
    (record) => record.status === 'confirmed',
  ).length
  const metrics = [
    {
      label: 'Registros no histórico',
      value: isLoading ? '…' : records.length,
      detail: 'Lidos da blockchain',
    },
    {
      label: 'Última atualização',
      value: latestRecord?.date || '—',
      detail: latestRecord?.responsible || 'Nenhum registro',
    },
    {
      label: 'Autorizações ativas',
      value: isLoading ? '…' : activeAuthorizations.length,
      detail: 'Validade conferida pelo último bloco',
    },
    {
      label: 'Documentos confirmados',
      value: isLoading ? '…' : `${confirmedRecords}/${records.length}`,
      detail: 'Confirmados na API e na blockchain',
    },
  ]

  return (
    <PatientLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Painel do paciente"
      searchValue={searchValue}
    >
      <div className="patient-page-heading">
        <div>
          <h1>Olá, {patientName}</h1>
          <p>Resumo do seu histórico e dos acessos concedidos.</p>
        </div>
        <button
          className="patient-primary-action"
          onClick={() => navigate('/paciente/compartilhar')}
          type="button"
        >
          <svg
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <path d="M4 12v7h16v-7" />
            <path d="M12 3v12m-4-8 4-4 4 4" />
          </svg>
          Compartilhar histórico
        </button>
      </div>

      <section aria-label="Resumo do histórico" className="patient-metrics">
        {metrics.map((metric) => (
          <article className="patient-card patient-metric" key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small>{metric.detail}</small>
          </article>
        ))}
      </section>

      <div className="patient-dashboard-columns">
        <div className="patient-dashboard-primary">
          <section
            aria-labelledby="authorizations-title"
            className="patient-card"
          >
            <h2 id="authorizations-title">Autorizações ativas</h2>
            <div className="patient-table-scroll">
              <table className="patient-table authorization-table">
                <caption className="patient-sr-only">
                  Profissionais com acesso ativo ao histórico
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Profissional</th>
                    <th scope="col">Acesso</th>
                    <th scope="col">Expira</th>
                    <th scope="col">
                      <span className="patient-sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAuthorizations.map((authorization) => (
                    <tr key={authorization.professional}>
                      <td>
                        {authorization.professional}
                        <span className="patient-cell-detail">
                          {authorization.specialty}
                        </span>
                      </td>
                      <td>{authorization.documents}</td>
                      <td>
                        <span
                          className={`patient-badge is-${authorization.statusTone}`}
                        >
                          {authorization.expirationDate}
                        </span>
                      </td>
                      <td>
                        <Link
                          className="patient-manage"
                          to="/paciente/autorizacoes"
                        >
                          Gerenciar
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {visibleAuthorizations.length === 0 && (
                    <tr>
                      <td className="patient-empty-cell" colSpan="4">
                        Nenhuma autorização corresponde à busca.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="records-title" className="patient-card">
            <h2 id="records-title">Últimos registros</h2>
            <div className="patient-table-scroll">
              <table className="patient-table records-table">
                <caption className="patient-sr-only">
                  Registros médicos mais recentes
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Data</th>
                    <th scope="col">Registro</th>
                    <th scope="col">Responsável</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRecords.map((record) => (
                  <tr key={record.id}>
                      <td>{record.date}</td>
                      <td>{record.description}</td>
                      <td>{record.responsible}</td>
                    </tr>
                  ))}
                  {visibleRecords.length === 0 && (
                    <tr>
                      <td className="patient-empty-cell" colSpan="3">
                        {isLoading
                          ? 'Carregando registros da blockchain…'
                          : 'Nenhum registro corresponde à busca.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section
          aria-labelledby="activity-title"
          className="patient-card patient-activity"
        >
          <h2 id="activity-title">Atividade recente</h2>
          <ul className="patient-activity-list">
            {visibleActivities.map((activity) => (
              <li className="patient-activity-item" key={activity.id}>
                <span aria-hidden="true" className="patient-activity-dot" />
                <span>
                  {activity.action} · {activity.resource}
                  <small>{activity.professional} · {activity.dateLabel}</small>
                </span>
              </li>
            ))}
            {visibleActivities.length === 0 && (
              <li className="patient-empty-activity">
                {isLoading
                  ? 'Carregando auditoria…'
                  : 'Nenhuma atividade corresponde à busca.'}
              </li>
            )}
          </ul>
        </section>
      </div>
    </PatientLayout>
  )
}

export default PatientDashboardPage
