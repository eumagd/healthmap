import { useState } from 'react'
import PatientLayout from '../components/PatientLayout.jsx'
import './PatientDashboardPage.css'

const authorizations = [
  {
    professional: 'Dra. Ana Souza',
    specialty: 'Cardiologia',
    access: 'Exames, prescrições',
    expiration: '07/12 · 7 dias',
    status: 'ok',
  },
  {
    professional: 'Dr. Pedro Lima',
    specialty: 'Clínico geral',
    access: 'Observações',
    expiration: '02/12 · 2 dias',
    status: 'warning',
  },
]

const records = [
  {
    date: '22/01/2026',
    description: 'Correção do diagnóstico de 15/01',
    responsible: 'Dra. Ana Souza',
  },
  {
    date: '05/03/2026',
    description: 'Exame de imagem',
    responsible: 'Laboratório B',
  },
  {
    date: '10/03/2026',
    description: 'Observação clínica',
    responsible: 'Dr. Pedro Lima',
  },
]

const activities = [
  {
    title: 'Dra. Ana acessou seus exames',
    detail: 'Hoje, 14:02',
  },
  {
    title: 'Novo exame adicionado',
    detail: 'Laboratório B · 05/03',
  },
  {
    title: 'Autorização criada para Dr. Pedro',
    detail: '28/11',
  },
  {
    title: 'Observação clínica registrada',
    detail: 'Dr. Pedro · 10/03',
  },
]

const metrics = [
  {
    label: 'Registros no histórico',
    value: '12',
    detail: '+2 neste mês',
  },
  {
    label: 'Última atualização',
    value: '10/03',
    detail: 'Dr. Pedro Lima',
  },
  {
    label: 'Autorizações ativas',
    value: '2',
    detail: '1 expira em 2 dias',
  },
  {
    label: 'Integridade verificada',
    value: '100%',
    detail: '12 de 12 registros',
  },
]

function matchesSearch(query, ...values) {
  const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR')

  return (
    !normalizedQuery ||
    values.some((value) =>
      value.toLocaleLowerCase('pt-BR').includes(normalizedQuery),
    )
  )
}

function PatientDashboardPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')

  const visibleAuthorizations = authorizations.filter((authorization) =>
    matchesSearch(
      searchValue,
      authorization.professional,
      authorization.specialty,
      authorization.access,
      authorization.expiration,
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
    matchesSearch(searchValue, activity.title, activity.detail),
  )

  return (
    <PatientLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      searchValue={searchValue}
    >
      <div className="patient-page-heading">
        <div>
          <h1>Olá, João</h1>
          <p>Resumo do seu histórico e dos acessos concedidos.</p>
        </div>
        <button
          className="patient-primary-action"
          onClick={() =>
            setNotice(
              'O compartilhamento do histórico será implementado em uma próxima etapa.',
            )
          }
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
                      <td>{authorization.access}</td>
                      <td>
                        <span
                          className={`patient-badge is-${authorization.status}`}
                        >
                          {authorization.expiration}
                        </span>
                      </td>
                      <td>
                        <button
                          className="patient-revoke"
                          onClick={() =>
                            setNotice(
                              'A revogação de autorizações será implementada em uma próxima etapa.',
                            )
                          }
                          type="button"
                        >
                          Revogar
                        </button>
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
                    <tr key={`${record.date}-${record.description}`}>
                      <td>{record.date}</td>
                      <td>{record.description}</td>
                      <td>{record.responsible}</td>
                    </tr>
                  ))}
                  {visibleRecords.length === 0 && (
                    <tr>
                      <td className="patient-empty-cell" colSpan="3">
                        Nenhum registro corresponde à busca.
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
              <li className="patient-activity-item" key={activity.title}>
                <span aria-hidden="true" className="patient-activity-dot" />
                <span>
                  {activity.title}
                  <small>{activity.detail}</small>
                </span>
              </li>
            ))}
            {visibleActivities.length === 0 && (
              <li className="patient-empty-activity">
                Nenhuma atividade corresponde à busca.
              </li>
            )}
          </ul>
        </section>
      </div>
    </PatientLayout>
  )
}

export default PatientDashboardPage
