import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PatientLayout from '../components/PatientLayout.jsx'
import patientRecords from '../data/patientRecords.js'
import './PatientRecordDetailPage.css'

const previewLines = ['62%', '100%', '94%', '100%', '78%', '100%', '48%']

function PatientRecordDetailPage() {
  const { recordId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const record = patientRecords.find(({ id }) => id === recordId)

  if (!record) {
    return (
      <PatientLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle="Registro não encontrado"
        searchValue={searchValue}
      >
        <section className="patient-card record-not-found">
          <h1>Registro não encontrado</h1>
          <p>Não foi possível localizar esse registro no histórico.</p>
          <Link className="record-back" to="/paciente/historico">
            Voltar ao histórico
          </Link>
        </section>
      </PatientLayout>
    )
  }

  return (
    <PatientLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle={record.description}
      searchValue={searchValue}
    >
      <div className="record-detail-heading">
        <div>
          <h1>{record.description}</h1>
          <p>
            {record.responsible} · {record.date}
          </p>
        </div>
        <div className="record-detail-actions">
          <Link className="record-back" to="/paciente/historico">
            Voltar
          </Link>
          <button
            className="record-download"
            onClick={() =>
              setNotice(
                'O download do documento será disponibilizado em uma próxima etapa.',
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
              <path d="M12 16V4" />
              <path d="m7 9 5-5 5 5" />
              <path d="M4 20h16" />
            </svg>
            Baixar documento
          </button>
        </div>
      </div>

      <div className="record-detail-grid">
        <section
          aria-label="Prévia do documento"
          className="patient-card record-preview"
        >
          <p className="patient-sr-only">Prévia demonstrativa do documento.</p>
          <div aria-hidden="true" className="record-preview-lines">
            {previewLines.map((width, index) => (
              <span
                className={
                  index === 0 || index === 6
                    ? 'record-preview-line is-heading'
                    : 'record-preview-line'
                }
                key={`${width}-${index}`}
                style={{ width }}
              />
            ))}
          </div>
        </section>

        <div className="record-detail-sidebar">
          <section
            aria-labelledby="record-integrity-title"
            className="patient-card"
          >
            <h2 id="record-integrity-title">Autoria e integridade</h2>
            <dl className="record-metadata">
              <div>
                <dt>Responsável</dt>
                <dd>{record.responsible}</dd>
              </div>
              <div>
                <dt>Hash do documento</dt>
                <dd>
                  {record.hash || (
                    <span className="record-pending">
                      Disponível após integração
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Transação</dt>
                <dd>
                  {record.transaction ? (
                    <>
                      {record.transaction} · bloco {record.block}
                    </>
                  ) : (
                    <span className="record-pending">
                      Disponível após integração
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            {record.hash && (
              <p className="record-verified">
                <span aria-hidden="true">✓</span> Verificado
              </p>
            )}
          </section>

          <section
            aria-labelledby="record-corrections-title"
            className="patient-card"
          >
            <h2 id="record-corrections-title">Correções</h2>
            <p className="record-correction-copy">
              {record.corrections?.length === 0
                ? 'Nenhuma correção vinculada a este registro.'
                : 'As informações de correção serão exibidas quando disponíveis.'}
            </p>
          </section>

          <aside className="record-storage-notice">
            <svg
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z" />
            </svg>
            <p>
              O documento é armazenado criptografado fora da blockchain; apenas
              o hash é registrado.
            </p>
          </aside>
        </div>
      </div>
    </PatientLayout>
  )
}

export default PatientRecordDetailPage
