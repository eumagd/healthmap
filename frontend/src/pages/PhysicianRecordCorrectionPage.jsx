import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import patientRecords from '../data/patientRecords.js'
import physicianPatients from '../data/physicianPatients.js'
import './PhysicianRecordCorrectionPage.css'

function PhysicianRecordCorrectionPage() {
  const { patientId, recordId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [reason, setReason] = useState('Dosagem informada incorretamente')
  const [correctedText, setCorrectedText] = useState('')
  const [formError, setFormError] = useState('')
  const patient = physicianPatients.find(({ id }) => id === patientId)
  const record = patientRecords.find(({ id }) => id === recordId)
  const canCorrectRecord =
    patient &&
    record &&
    patient.authoredRecordIds.includes(record.id) &&
    patient.canInsertTypes.includes(record.type)

  if (!patient) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle="Paciente não encontrado"
        searchValue={searchValue}
      >
        <section className="physician-card physician-correction-message">
          <h1>Paciente não encontrado</h1>
          <p>Não há acesso demonstrativo a este paciente.</p>
          <Link className="physician-correction-return" to="/medico">
            Voltar ao painel
          </Link>
        </section>
      </PhysicianLayout>
    )
  }

  if (!record || !patient.authoredRecordIds.includes(record.id)) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle="Registro não disponível"
        searchValue={searchValue}
      >
        <section className="physician-card physician-correction-message">
          <h1>Registro não disponível</h1>
          <p>
            Este registro não está disponível para correção neste acesso.
          </p>
          <Link
            className="physician-correction-return"
            to={`/medico/pacientes/${patient.id}`}
          >
            Voltar ao histórico
          </Link>
        </section>
      </PhysicianLayout>
    )
  }

  if (!canCorrectRecord) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle="Sem permissão para corrigir"
        searchValue={searchValue}
      >
        <section className="physician-card physician-correction-message">
          <h1>Sem permissão para registrar a correção</h1>
          <p>
            O paciente não autorizou a inserção de um novo registro do tipo{' '}
            {record.type.toLocaleLowerCase('pt-BR')}.
          </p>
          <Link
            className="physician-correction-return"
            to={`/medico/pacientes/${patient.id}`}
          >
            Voltar ao histórico
          </Link>
        </section>
      </PhysicianLayout>
    )
  }

  function handleSubmit(event) {
    event.preventDefault()

    if (!canCorrectRecord) {
      setFormError('Não há permissão para registrar esta correção.')
      return
    }

    setFormError('')
    setNotice(
      'Nada foi salvo. A correção só poderá ser registrada após a integração com o serviço de registros.',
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
            A correção será um novo registro vinculado; o original permanece
            inalterado.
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
            {record.type} · {record.date} · {record.responsible}
          </p>
          <div className="physician-original-record-content">
            <strong>{record.description}</strong>
            <p>
              Este conteúdo é demonstrativo e será preservado sem alterações.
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
              A correção será acrescentada ao histórico como um novo registro;
              ela não substitui nem exclui o original.
            </p>

            {formError && (
              <p className="physician-correction-error" role="alert">
                {formError}
              </p>
            )}

            <div className="physician-correction-actions">
              <Link
                className="physician-correction-cancel"
                to={`/medico/pacientes/${patient.id}`}
              >
                Cancelar
              </Link>
              <button
                className="physician-correction-submit"
                type="submit"
              >
                Registrar correção
              </button>
            </div>
          </form>
        </div>
      </div>
    </PhysicianLayout>
  )
}

export default PhysicianRecordCorrectionPage
