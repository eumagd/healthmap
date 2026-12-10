import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import LaboratoryLayout from '../components/LaboratoryLayout.jsx'
import { getStoredSession } from '../services/auth.js'
import { getLaboratoryDocuments } from '../services/api.js'
import matchesSearch from '../utils/matchesSearch.js'
import './LaboratoryDashboardPage.css'

const categoryLabels = {
  exam: 'Exame',
  diagnosis: 'Diagnóstico',
  prescription: 'Prescrição',
}

function LaboratoryDashboardPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [documents, setDocuments] = useState([])
  const [pendingCount, setPendingCount] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState('')

  useEffect(() => {
    let isCurrent = true
    const session = getStoredSession()
    if (!session?.token) {
      setPageError('Sessão expirada. Conecte-se novamente.')
      setIsLoading(false)
      return undefined
    }

    getLaboratoryDocuments({ token: session.token })
      .then((result) => {
        if (!isCurrent) return
        setDocuments(result.documents)
        setPendingCount(result.pendingCount)
      })
      .catch((error) => {
        if (isCurrent) setPageError(error.message)
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [])

  const visibleUploads = documents.filter((document) =>
    matchesSearch(
      searchValue,
      document.patient,
      categoryLabels[document.category],
      document.createdAt,
      document.contentHash,
      document.recordId,
      document.status,
    ),
  )
  const today = new Date().toLocaleDateString('pt-BR')
  const confirmedToday = documents.filter(
    (document) =>
      new Date(document.createdAt * 1000).toLocaleDateString('pt-BR') === today,
  ).length
  const metrics = [
    { label: 'Documentos confirmados', value: documents.length, detail: 'Blockchain e API' },
    { label: 'Confirmados hoje', value: confirmedToday, detail: 'Registros on-chain' },
    { label: 'Pendentes', value: pendingCount, detail: 'Aguardando registro na blockchain' },
  ]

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
        <Link
          className="lab-primary-action"
          to="/laboratorio/exames/novo"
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
        </Link>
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
        <h2 id="lab-uploads-title">Documentos confirmados</h2>
        {pageError && (
          <p className="lab-load-error" role="alert">
            {pageError}
          </p>
        )}
        <div className="lab-table-scroll">
          <table className="lab-table">
            <caption className="lab-sr-only">
              Documentos confirmados pelo laboratório na blockchain
            </caption>
            <thead>
              <tr>
                <th scope="col">Carteira do paciente</th>
                <th scope="col">Categoria</th>
                <th scope="col">Registrado em</th>
                <th scope="col">Hash do conteúdo cifrado</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {visibleUploads.map((document) => (
                <tr key={document.id}>
                  <td>
                    <code>{document.patient}</code>
                  </td>
                  <td>
                    <strong>
                      {categoryLabels[document.category] || document.category}
                    </strong>
                    <small className="lab-record-id">
                      Registro #{document.recordId}
                    </small>
                  </td>
                  <td>
                    {new Date(document.createdAt * 1000).toLocaleString('pt-BR')}
                  </td>
                  <td>
                    <code>{document.contentHash}</code>
                  </td>
                  <td>
                    <span className="lab-status is-confirmed">
                      Confirmado
                    </span>
                  </td>
                </tr>
              ))}
              {!isLoading && !pageError && visibleUploads.length === 0 && (
                <tr>
                  <td className="lab-empty-cell" colSpan="5">
                    {documents.length === 0
                      ? 'Nenhum documento confirmado foi enviado por este laboratório.'
                      : 'Nenhum documento corresponde à busca.'}
                  </td>
                </tr>
              )}
              {isLoading && (
                <tr>
                  <td className="lab-empty-cell" colSpan="5">
                    Carregando documentos confirmados…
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
