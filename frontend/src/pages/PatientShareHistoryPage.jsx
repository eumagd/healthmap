import { useState } from 'react'
import { Link } from 'react-router-dom'
import PatientLayout from '../components/PatientLayout.jsx'
import './PatientShareHistoryPage.css'

const documentTypes = [
  { id: 'exames', label: 'Exames laboratoriais', count: 4 },
  { id: 'prescricoes', label: 'Prescrições', count: 1 },
  { id: 'diagnosticos', label: 'Diagnósticos', count: 2 },
  { id: 'cirurgias', label: 'Histórico de cirurgias', count: 0 },
]

const permissionTypes = [
  { id: 'view', label: 'Visualizar documentos' },
  { id: 'insertDiagnosis', label: 'Inserir diagnóstico' },
  { id: 'editRecords', label: 'Alterar registros anteriores' },
]

const steps = ['Médico', 'Documentos', 'Permissões', 'Revisão']

function PatientShareHistoryPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedDocuments, setSelectedDocuments] = useState({
    exames: true,
    prescricoes: true,
    diagnosticos: false,
    cirurgias: false,
  })
  const [selectedPermissions, setSelectedPermissions] = useState({
    view: true,
    insertDiagnosis: true,
    editRecords: false,
  })
  const [accessPeriod, setAccessPeriod] = useState('7')

  const selectedDocumentLabels = documentTypes
    .filter(({ id }) => selectedDocuments[id])
    .map(({ label }) => label.toLocaleLowerCase('pt-BR'))
  const documentSummary =
    selectedDocumentLabels.length > 0
      ? selectedDocumentLabels.join(', ').replace(/, ([^,]*)$/, ' e $1')
      : 'nenhum tipo de documento'

  function updateSelection(setSelection, id, checked) {
    setSelection((currentSelection) => ({
      ...currentSelection,
      [id]: checked,
    }))
  }

  return (
    <PatientLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Compartilhar histórico"
      searchValue={searchValue}
    >
      <div className="share-heading">
        <div>
          <h1>Compartilhar histórico</h1>
          <p>Conceda acesso temporário e específico a um profissional.</p>
        </div>
      </div>

      <ol aria-label="Etapas do compartilhamento" className="share-steps">
        {steps.map((step, index) => (
          <li
            aria-current={index === steps.length - 1 ? 'step' : undefined}
            className={
              index === steps.length - 1
                ? 'share-step is-current'
                : 'share-step is-complete'
            }
            key={step}
          >
            <span aria-hidden="true" className="share-step-number">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <div className="share-content-grid">
        <div className="share-primary-column">
          <section
            aria-labelledby="share-doctor-title"
            className="patient-card share-card"
          >
            <h2 id="share-doctor-title">Médico selecionado</h2>
            <div className="share-doctor">
              <span aria-hidden="true" className="share-doctor-avatar">
                AS
              </span>
              <span>
                <strong>Dra. Ana Souza</strong>
                <small>Cardiologia · CRM 12345-AL</small>
              </span>
            </div>
          </section>

          <section
            aria-labelledby="share-documents-title"
            className="patient-card share-card"
          >
            <h2 id="share-documents-title">Documentos</h2>
            <div className="share-options">
              {documentTypes.map(({ id, label, count }) => (
                <label className="share-option" key={id}>
                  <input
                    checked={selectedDocuments[id]}
                    onChange={(event) =>
                      updateSelection(
                        setSelectedDocuments,
                        id,
                        event.target.checked,
                      )
                    }
                    type="checkbox"
                  />
                  <span>{label}</span>
                  <small>{count}</small>
                </label>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="share-permissions-title"
            className="patient-card share-card"
          >
            <h2 id="share-permissions-title">Permissões</h2>
            <div className="share-options">
              {permissionTypes.map(({ id, label }) => (
                <label className="share-option" key={id}>
                  <input
                    checked={selectedPermissions[id]}
                    onChange={(event) =>
                      updateSelection(
                        setSelectedPermissions,
                        id,
                        event.target.checked,
                      )
                    }
                    type="checkbox"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>
        </div>

        <section
          aria-labelledby="share-summary-title"
          className="patient-card share-summary-card"
        >
          <h2 id="share-summary-title">Resumo</h2>
          <p aria-live="polite">
            Dra. Ana poderá ver <strong>{documentSummary}</strong> dos últimos 6
            meses.
          </p>

          <label className="share-period" htmlFor="share-access-period">
            Período de acesso
            <select
              id="share-access-period"
              onChange={(event) => setAccessPeriod(event.target.value)}
              value={accessPeriod}
            >
              <option value="7">7 dias</option>
              <option value="30">30 dias</option>
              <option value="90">90 dias</option>
            </select>
          </label>

          <div className="share-info" role="note">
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
            <span>
              A autorização será registrada e gerará um token temporário e
              revogável.
            </span>
          </div>

          <div className="share-actions">
            <Link className="share-secondary-action" to="/paciente">
              Voltar
            </Link>
            <button
              className="share-primary-action"
              onClick={() =>
                setNotice(
                  'A autorização e a emissão do token serão disponibilizadas após a integração.',
                )
              }
              type="button"
            >
              Autorizar
            </button>
          </div>
        </section>
      </div>
    </PatientLayout>
  )
}

export default PatientShareHistoryPage
