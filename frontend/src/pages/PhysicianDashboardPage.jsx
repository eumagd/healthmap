import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import { loadPhysicianWorkspace } from '../services/physicianRecords.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PhysicianDashboardPage.css'

function PhysicianDashboardPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [patients, setPatients] = useState([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let isCurrent = true
    loadPhysicianWorkspace()
      .then((result) => {
        if (isCurrent) setPatients(result)
      })
      .catch((error) => {
        if (isCurrent) setNotice(error.message || 'Não foi possível carregar os pacientes.')
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [])

  const visiblePatients = patients.filter((patient) =>
    matchesSearch(
      searchValue,
      patient.address,
      patient.categories.join(' '),
      patient.permissions.join(' '),
    ),
  )
  const recentRecords = patients
    .flatMap((patient) =>
      patient.records.map((record) => ({
        ...record,
        patientAddress: patient.address,
      })),
    )
    .sort((a, b) => b.createdAt - a.createdAt)
  const visibleRecords = recentRecords
    .filter((record) =>
      matchesSearch(searchValue, record.description, record.date, record.patientAddress),
    )
    .slice(0, 5)
  const grantCount = patients.reduce((total, patient) => total + patient.grants.length, 0)
  const recordCount = patients.reduce((total, patient) => total + patient.records.length, 0)

  return (
    <PhysicianLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Painel do médico"
      searchValue={searchValue}
    >
      <div className="physician-page-heading">
        <div>
          <h1>Painel do médico</h1>
          <p>Pacientes que concederam acesso a você.</p>
        </div>
      </div>

      <section
        aria-label="Resumo do painel do médico"
        className="physician-metrics"
      >
        <article className="physician-card physician-metric">
          <span>Pacientes com acesso</span>
          <strong>{isLoading ? '…' : patients.length}</strong>
          <small>Autorizações ativas</small>
        </article>
        <article className="physician-card physician-metric">
          <span>Grants ativos</span>
          <strong>{isLoading ? '…' : grantCount}</strong>
          <small>Registrados na blockchain</small>
        </article>
        <article className="physician-card physician-metric">
          <span>Registros autorizados</span>
          <strong>{isLoading ? '…' : recordCount}</strong>
          <small>Com permissão de leitura</small>
        </article>
      </section>

      <div className="physician-dashboard-grid">
        <section
          aria-labelledby="physician-patients-title"
          className="physician-card physician-patients-card"
        >
          <h2 id="physician-patients-title">Pacientes com acesso</h2>
          <div className="physician-table-scroll">
            <table className="physician-table">
              <caption className="physician-sr-only">
                Pacientes que concederam acesso ao médico
              </caption>
              <thead>
                <tr>
                  <th scope="col">Paciente</th>
                  <th scope="col">Acesso</th>
                  <th scope="col">Grants ativos</th>
                  <th scope="col">
                    <span className="physician-sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiblePatients.map((patient) => (
                  <tr key={patient.address}>
                    <td>
                      <span className="physician-patient-identity">
                        {patient.address}
                      </span>
                    </td>
                    <td>{patient.categories.join(', ') || '—'}</td>
                    <td>{patient.grants.length}</td>
                    <td>
                      <Link
                        className="physician-open"
                        to={`/medico/pacientes/${patient.address}`}
                      >
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))}
                {visiblePatients.length === 0 && (
                  <tr>
                    <td className="physician-empty-cell" colSpan="4">
                      {isLoading
                        ? 'Carregando autorizações da blockchain…'
                        : 'Nenhum paciente com autorização ativa corresponde à busca.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-labelledby="physician-records-title"
          className="physician-card physician-recent-records"
        >
          <h2 id="physician-records-title">Seus registros recentes</h2>
          <ul className="physician-record-list">
            {visibleRecords.map((record) => (
              <li key={record.description}>
                <span aria-hidden="true" />
                <Link
                  className="physician-correct-recent-record"
                  to={`/medico/pacientes/${record.patientAddress}`}
                >
                  {record.description} · {record.patientAddress}
                </Link>
                <time>{record.date}</time>
              </li>
            ))}
            {visibleRecords.length === 0 && (
              <li className="physician-empty-records">
                {isLoading
                  ? 'Carregando registros autorizados…'
                  : 'Nenhum registro com acesso de leitura disponível.'}
              </li>
            )}
          </ul>
        </section>
      </div>
    </PhysicianLayout>
  )
}

export default PhysicianDashboardPage
