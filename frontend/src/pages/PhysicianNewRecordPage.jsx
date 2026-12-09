import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import {
  loadPhysicianWorkspace,
  submitPhysicianRecord,
} from '../services/physicianRecords.js'
import './PhysicianNewRecordPage.css'

const recordTypes = [
  { id: 1, label: 'Diagnóstico' },
  { id: 2, label: 'Prescrição' },
]

function PhysicianNewRecordPage() {
  const { patientId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [recordType, setRecordType] = useState(1)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [formError, setFormError] = useState('')
  const [patient, setPatient] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pageError, setPageError] = useState('')
  const selectedType = recordTypes.find(({ id }) => id === recordType)
  const canInsertRecord = patient?.canWriteCategories.includes(recordType) ?? false

  useEffect(() => {
    let isCurrent = true
    setIsLoading(true)
    setPageError('')
    setPatient(null)
    loadPhysicianWorkspace(patientId, { includeRecords: false })
      .then((patients) => {
        if (isCurrent) setPatient(patients[0] || null)
      })
      .catch((error) => {
        if (isCurrent) setPageError(error.message || 'Não foi possível consultar a autorização.')
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [patientId])

  if (isLoading || pageError || !patient) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle={pageError ? 'Falha ao consultar autorização' : 'Novo registro clínico'}
        searchValue={searchValue}
      >
        <section className="physician-card physician-record-message">
          <h1>
            {isLoading
              ? 'Consultando autorização…'
              : pageError
                ? 'Não foi possível consultar a autorização'
                : 'Paciente sem autorização ativa'}
          </h1>
          <p>
            {pageError ||
              (isLoading
                ? 'Verificando permissões na blockchain.'
                : 'Não há uma autorização ativa concedida a esta carteira.')}
          </p>
          <Link className="physician-record-return" to="/medico">
            Voltar ao painel
          </Link>
        </section>
      </PhysicianLayout>
    )
  }

  if (patient.canWriteCategories.length === 0) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle="Sem permissão para registrar"
        searchValue={searchValue}
      >
        <section className="physician-card physician-record-message">
          <h1>Sem permissão para registrar</h1>
          <p>
            O paciente não concedeu permissão de escrita para nenhuma das
            categorias disponíveis.
          </p>
          <Link
            className="physician-record-return"
            to={`/medico/pacientes/${patient.address}`}
          >
            Voltar ao histórico
          </Link>
        </section>
      </PhysicianLayout>
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')
    setNotice('')
    setIsSubmitting(true)
    try {
      const recordId = await submitPhysicianRecord({
        patientAddress: patient.address,
        category: recordType,
        title,
        description,
      })
      setNotice(`Registro #${recordId} criptografado e confirmado na blockchain.`)
      setTitle('')
      setDescription('')
    } catch (error) {
      setFormError(error.message || 'Não foi possível registrar o documento.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <PhysicianLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Novo registro clínico"
      searchValue={searchValue}
    >
      <div className="physician-record-heading">
        <div>
          <h1>Novo registro clínico</h1>
          <p>
            Carteira do paciente: {patient.address}
          </p>
        </div>
      </div>

      <div className="physician-record-grid">
        <form
          className="physician-card physician-record-form"
          onSubmit={handleSubmit}
        >
          <div
            aria-label="Tipo de registro"
            className="physician-record-types"
          >
            {recordTypes.map((type) => (
              <button
                aria-pressed={recordType === type.id}
                className={
                  recordType === type.id
                    ? 'physician-record-type is-selected'
                    : 'physician-record-type'
                }
                key={type.id}
                onClick={() => {
                  setRecordType(type.id)
                  setFormError('')
                }}
                type="button"
              >
                {type.label}
              </button>
            ))}
          </div>

          <label className="physician-record-field" htmlFor="record-title">
            Título
            <input
              id="record-title"
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              required
              type="text"
              value={title}
            />
          </label>

          <label
            className="physician-record-field"
            htmlFor="record-description"
          >
            Descrição
            <textarea
              id="record-description"
              onChange={(event) => setDescription(event.target.value)}
              maxLength={10000}
              required
              rows="7"
              value={description}
            />
          </label>

          <p className="physician-record-attachment">
            O título e a descrição serão criptografados no navegador antes do
            envio. Nenhum dado clínico será gravado em claro na blockchain.
          </p>

          <div
            className={
              canInsertRecord
                ? 'physician-record-permission is-allowed'
                : 'physician-record-permission is-denied'
            }
            role={canInsertRecord ? 'status' : 'alert'}
          >
            Permissão para inserir {selectedType.label.toLocaleLowerCase('pt-BR')}
            {canInsertRecord ? ' ✓' : ' não concedida.'}
          </div>

          {formError && (
            <p className="physician-record-error" role="alert">
              {formError}
            </p>
          )}

          <div className="physician-record-actions">
            <Link
              className="physician-cancel-record"
              to={`/medico/pacientes/${patient.address}`}
            >
              Cancelar
            </Link>
            <button
              className="physician-submit-record"
              disabled={!canInsertRecord || isSubmitting}
              type="submit"
            >
              {isSubmitting ? 'Registrando…' : 'Registrar'}
            </button>
          </div>
        </form>

        <aside
          aria-labelledby="record-automatic-info-title"
          className="physician-card physician-record-info"
        >
          <h2 id="record-automatic-info-title">Informações automáticas</h2>
          <dl>
            <div>
              <dt>Data</dt>
              <dd>
                <time>{new Date().toLocaleDateString('pt-BR')}</time>
              </dd>
            </div>
            <div>
              <dt>Profissional</dt>
              <dd>{patient.grants.length > 0 ? 'Médico autorizado' : '—'}</dd>
            </div>
            <div>
              <dt>Permissão</dt>
              <dd>{selectedType.label}</dd>
            </div>
          </dl>
          <p className="physician-record-encryption">
            O servidor armazena somente o arquivo cifrado. A chave é protegida
            para o paciente; a transação depende da autorização `WRITE` ativa.
          </p>
        </aside>
      </div>
    </PhysicianLayout>
  )
}

export default PhysicianNewRecordPage
