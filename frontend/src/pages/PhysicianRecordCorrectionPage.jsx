import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import {
  loadPhysicianCorrection,
  loadPhysicianWorkspace,
  submitPhysicianCorrection,
} from '../services/physicianRecords.js'
import './PhysicianRecordCorrectionPage.css'

const categoryLabels = {
  1: 'Diagnóstico',
  2: 'Prescrição',
}

function PhysicianRecordCorrectionPage() {
  const { patientId, recordId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [reason, setReason] = useState('')
  const [correctedText, setCorrectedText] = useState('')
  const [formError, setFormError] = useState('')
  const [patient, setPatient] = useState(null)
  const [record, setRecord] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pageError, setPageError] = useState('')

  useEffect(() => {
    let isCurrent = true
    setIsLoading(true)
    setPageError('')
    setPatient(null)
    setRecord(null)

    Promise.all([
      loadPhysicianWorkspace(patientId, { includeRecords: false }),
      loadPhysicianCorrection({ patientAddress: patientId, recordId }),
    ])
      .then(([patients, correction]) => {
        if (!isCurrent) return
        setPatient(patients[0] || null)
        setRecord(correction)
      })
      .catch((error) => {
        if (isCurrent) setPageError(error.message || 'Não foi possível consultar o registro.')
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [patientId, recordId])

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')
    setNotice('Aguardando confirmação na carteira...')
    setIsSubmitting(true)
    try {
      const correctionId = await submitPhysicianCorrection({
        patientAddress: patientId,
        recordId,
        reason,
        correctedText,
      })
      setNotice(
        `Correção #${correctionId} confirmada na blockchain e na API. O registro original #${recordId} foi preservado.`,
      )
      setReason('')
      setCorrectedText('')
    } catch (error) {
      setNotice('')
      setFormError(error.message || 'Não foi possível registrar a correção.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const pageTitle = pageError
    ? 'Registro não disponível para correção'
    : 'Corrigir registro'

  if (isLoading || pageError || !patient || !record) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle={pageTitle}
        searchValue={searchValue}
      >
        <section className="physician-card physician-correction-message">
          <h1>
            {isLoading
              ? 'Verificando registro e autorização…'
              : pageError
                ? 'Não foi possível abrir a correção'
                : 'Paciente sem acesso ativo'}
          </h1>
          <p>
            {pageError ||
              (isLoading
                ? 'A autoria, o estado do registro e a permissão de escrita são validados na blockchain.'
                : 'Não há uma autorização ativa para este paciente.')}
          </p>
          <Link className="physician-correction-return" to="/medico">
            Voltar ao painel
          </Link>
        </section>
      </PhysicianLayout>
    )
  }

  return (
    <PhysicianLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Corrigir registro"
      searchValue={searchValue}
    >
      <div className="physician-correction-heading">
        <div>
          <h1>Corrigir registro</h1>
          <p>
            A correção será registrada como um novo documento cifrado; o original
            permanece imutável.
          </p>
        </div>
      </div>

      <div className="physician-correction-grid">
        <section
          aria-labelledby="physician-original-record-title"
          className="physician-card physician-original-record"
        >
          <h2 id="physician-original-record-title">
            Original (somente leitura)
          </h2>
          <p className="physician-original-record-meta">
            {categoryLabels[record.category]} ·{' '}
            {new Date(record.createdAt * 1000).toLocaleString('pt-BR')} · Registro
            #{record.id}
          </p>
          <div className="physician-original-record-content">
            <strong>Conteúdo cifrado</strong>
            <p>
              Hash on-chain: <code>{record.contentHash}</code>
            </p>
            <p>
              O texto clínico original permanece protegido e não é alterado por
              esta operação.
            </p>
          </div>
          <span className="physician-original-record-badge">
            Original preservado
          </span>
        </section>

        <div className="physician-correction-form-column">
          <form
            className="physician-card physician-correction-form"
            onSubmit={handleSubmit}
          >
            <h2>Correção vinculada</h2>
            <label
              className="physician-correction-field"
              htmlFor="correction-reason"
            >
              Motivo da correção
              <input
                id="correction-reason"
                onChange={(event) => setReason(event.target.value)}
                required
                type="text"
                value={reason}
              />
            </label>

            <label
              className="physician-correction-field"
              htmlFor="corrected-text"
            >
              Texto corrigido
              <textarea
                id="corrected-text"
                onChange={(event) => setCorrectedText(event.target.value)}
                placeholder="Descreva aqui as informações corrigidas."
                required
                rows="7"
                value={correctedText}
              />
            </label>

            <p className="physician-correction-append-only">
              O motivo e o novo conteúdo são cifrados no navegador. A blockchain
              cria um registro que aponta para o original sem apagá-lo.
            </p>

            {formError && (
              <p className="physician-correction-error" role="alert">
                {formError}
              </p>
            )}

            <div className="physician-correction-actions">
              <Link
                className="physician-correction-cancel"
                to={`/medico/pacientes/${patient.address}`}
              >
                Cancelar
              </Link>
              <button
                className="physician-correction-submit"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting ? 'Criptografando e confirmando…' : 'Registrar correção'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </PhysicianLayout>
  )
}

export default PhysicianRecordCorrectionPage
