import { useState } from 'react'
import LaboratoryLayout from '../components/LaboratoryLayout.jsx'
import laboratoryUploads from '../data/laboratoryUploads.js'
import matchesSearch from '../utils/matchesSearch.js'
import './LaboratoryDashboardPage.css'

const metrics = [
  {
    label: 'Enviados hoje',
    value: '18',
    detail: '+4 vs. ontem',
    tone: 'positive',
  },
  {
    label: 'Processando',
    value: '2',
    detail: 'Registro em andamento',
    tone: 'neutral',
  },
  {
    label: 'Registrados no mês',
    value: '96',
    detail: '100% na blockchain',
    tone: 'positive',
  },
]

function LaboratoryDashboardPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const visibleUploads = laboratoryUploads.filter((upload) =>
    matchesSearch(
      searchValue,
      upload.patient,
      upload.exam,
      upload.submittedAt,
      upload.hash,
      upload.statusLabel,
    ),
  )

  return (
    <LaboratoryLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Painel do laboratório"
      searchValue={searchValue}
    >
      <div className="lab-page-heading">
        <div>
          <h1>Painel do laboratório</h1>
          <p>Acompanhe os exames enviados e registrados.</p>
        </div>
        <button
          className="lab-primary-action"
          onClick={() =>
            setNotice(
              'A inserção de exames será disponibilizada em uma próxima etapa.',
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
            <path d="M12 5v14" />
            <path d="M5 12h14" />
          </svg>
          Novo exame
        </button>
      </div>

      <section aria-label="Resumo dos envios" className="lab-metrics">
        {metrics.map((metric) => (
          <article className="lab-card lab-metric" key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small className={`is-${metric.tone}`}>{metric.detail}</small>
          </article>
        ))}
      </section>

      <section
        aria-labelledby="lab-uploads-title"
        className="lab-card lab-uploads-card"
      >
        <h2 id="lab-uploads-title">Últimos envios</h2>
        <div className="lab-table-scroll">
          <table className="lab-table">
            <caption className="lab-sr-only">
              Exames enviados recentemente pelo laboratório
            </caption>
            <thead>
              <tr>
                <th scope="col">Paciente</th>
                <th scope="col">Exame</th>
                <th scope="col">Enviado em</th>
                <th scope="col">Hash</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {visibleUploads.map((upload) => (
                <tr key={upload.id}>
                  <td>{upload.patient}</td>
                  <td>
                    <strong>{upload.exam}</strong>
                  </td>
                  <td>{upload.submittedAt}</td>
                  <td>
                    <code>{upload.hash}</code>
                  </td>
                  <td>
                    <span className={`lab-status is-${upload.status}`}>
                      {upload.statusLabel}
                    </span>
                  </td>
                </tr>
              ))}
              {visibleUploads.length === 0 && (
                <tr>
                  <td className="lab-empty-cell" colSpan="5">
                    Nenhum envio corresponde à busca.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </LaboratoryLayout>
  )
}

export default LaboratoryDashboardPage
