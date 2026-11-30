import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import physicianPatients from '../data/physicianPatients.js'
import './PhysicianNewRecordPage.css'

const recordTypes = ['Diagnóstico', 'Prescrição', 'Observação']

function PhysicianNewRecordPage() {
  const { patientId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [recordType, setRecordType] = useState('Diagnóstico')
  const [title, setTitle] = useState('Hipertensão arterial estágio 1')
  const [description, setDescription] = useState(
    'Paciente apresenta níveis pressóricos elevados em duas aferições. Exames laboratoriais dentro da normalidade. Recomenda-se acompanhamento e mudança de hábitos.',
  )
  const [formError, setFormError] = useState('')
  const patient = physicianPatients.find(({ id }) => id === patientId)
  const canInsertRecord = patient?.canInsertTypes.includes(recordType) ?? false

  if (!patient) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle="Paciente não encontrado"
        searchValue={searchValue}
      >
        <section className="physician-card physician-record-message">
          <h1>Paciente não encontrado</h1>
          <p>Não há acesso demonstrativo a este paciente.</p>
          <Link className="physician-record-return" to="/medico">
            Voltar ao painel
          </Link>
        </section>
      </PhysicianLayout>
    )
  }

  if (patient.canInsertTypes.length === 0) {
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
            O paciente não concedeu permissão para inserir registros clínicos.
          </p>
          <Link
            className="physician-record-return"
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

    if (!canInsertRecord) {
      setFormError(
        `O paciente não autorizou a inserção de ${recordType.toLocaleLowerCase('pt-BR')}.`,
      )
      return
    }

    setFormError('')
    setNotice(
      'O registro não foi salvo: a gravação depende da integração com o serviço de registros.',
    )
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
            Paciente: {patient.name} · {patient.identity}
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
                aria-pressed={recordType === type}
                className={
                  recordType === type
                    ? 'physician-record-type is-selected'
                    : 'physician-record-type'
                }
                key={type}
                onClick={() => {
                  setRecordType(type)
                  setFormError('')
                }}
                type="button"
              >
                {type}
              </button>
            ))}
          </div>

          <label className="physician-record-field" htmlFor="record-title">
            Título
            <input
              id="record-title"
              onChange={(event) => setTitle(event.target.value)}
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
              required
              rows="7"
              value={description}
            />
          </label>

          <p className="physician-record-attachment">
            Anexar arquivo (opcional) · disponível após a integração
          </p>

          <div
            className={
              canInsertRecord
                ? 'physician-record-permission is-allowed'
                : 'physician-record-permission is-denied'
            }
            role={canInsertRecord ? 'status' : 'alert'}
          >
            Permissão para inserir {recordType.toLocaleLowerCase('pt-BR')}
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
              to={`/medico/pacientes/${patient.id}`}
            >
              Cancelar
            </Link>
            <button
              className="physician-submit-record"
              disabled={!canInsertRecord}
              type="submit"
            >
              Registrar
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
                <time dateTime="2026-11-29">29/11/2026</time>
              </dd>
            </div>
            <div>
              <dt>Profissional</dt>
              <dd>Dra. Ana Souza</dd>
            </div>
            <div>
              <dt>CRM</dt>
              <dd>12345-AL</dd>
            </div>
          </dl>
          <p className="physician-record-encryption">
            O registro deverá ser criptografado; hash e metadados serão
            registrados na blockchain após a integração.
          </p>
        </aside>
      </div>
    </PhysicianLayout>
  )
}

export default PhysicianNewRecordPage
