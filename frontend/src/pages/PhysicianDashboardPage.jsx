import { useState } from 'react'
import { Link } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import physicianPatients from '../data/physicianPatients.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PhysicianDashboardPage.css'

const recentRecords = [
  {
    description: 'Diagnóstico · João S.',
    date: '15/01',
    patientId: 'joao-silva',
    recordId: 'diagnostico',
  },
  { description: 'Prescrição · João S.', date: '20/01' },
  { description: 'Correção · João S.', date: '22/01' },
]

function PhysicianDashboardPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const visiblePatients = physicianPatients.filter((patient) =>
    matchesSearch(
      searchValue,
      patient.name,
      patient.identity,
      patient.access,
      patient.expiresIn,
    ),
  )
  const visibleRecords = recentRecords.filter((record) =>
    matchesSearch(searchValue, record.description, record.date),
  )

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
          <h1>Bom dia, Dra. Ana</h1>
          <p>Pacientes que concederam acesso a você.</p>
        </div>
      </div>

      <section
        aria-label="Resumo do painel do médico"
        className="physician-metrics"
      >
        <article className="physician-card physician-metric">
          <span>Pacientes com acesso</span>
          <strong>2</strong>
          <small>1 expira em 2 dias</small>
        </article>
        <article className="physician-card physician-metric">
          <span>Nova autorização</span>
          <strong>1</strong>
          <small>Carlos P.</small>
        </article>
        <article className="physician-card physician-metric">
          <span>Registros inseridos</span>
          <strong>5</strong>
          <small>Neste mês</small>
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
                  <th scope="col">Expira</th>
                  <th scope="col">
                    <span className="physician-sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiblePatients.map((patient) => (
                  <tr key={patient.id}>
                    <td>
                      <strong>{patient.name}</strong>
                      <span className="physician-patient-identity">
                        {patient.identity}
                      </span>
                    </td>
                    <td>{patient.access}</td>
                    <td>
                      <span
                        className={`physician-badge is-${patient.status}`}
                      >
                        {patient.expiresIn}
                      </span>
                    </td>
                    <td>
                      <Link
                        className="physician-open"
                        to={`/medico/pacientes/${patient.id}`}
                      >
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))}
                {visiblePatients.length === 0 && (
                  <tr>
                    <td className="physician-empty-cell" colSpan="4">
                      Nenhum paciente corresponde à busca.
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
                {record.patientId && record.recordId ? (
                  <Link
                    className="physician-correct-recent-record"
                    to={`/medico/pacientes/${record.patientId}/registro/${record.recordId}/correcao`}
                  >
                    {record.description} · Corrigir
                  </Link>
                ) : (
                  <span>{record.description}</span>
                )}
                <time>{record.date}</time>
              </li>
            ))}
            {visibleRecords.length === 0 && (
              <li className="physician-empty-records">
                Nenhum registro corresponde à busca.
              </li>
            )}
          </ul>
        </section>
      </div>
    </PhysicianLayout>
  )
}

export default PhysicianDashboardPage
