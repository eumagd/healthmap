import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import LaboratoryLayout from '../components/LaboratoryLayout.jsx'
import './LaboratoryExamUploadPage.css'

const maxFileSize = 25 * 1024 * 1024
const acceptedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png']

function formatFileSize(size) {
  if (size < 1024) {
    return `${size} B`
  }

  if (size < 1024 * 1024) {
    return `${Math.ceil(size / 1024)} KB`
  }

  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function LaboratoryExamUploadPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [patientIdentity, setPatientIdentity] = useState('0x7a3f…91')
  const [examType, setExamType] = useState('Hemograma completo')
  const [examDate, setExamDate] = useState('2026-01-10')
  const [observations, setObservations] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [formError, setFormError] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef(null)
  const patientFound = patientIdentity.trim() === '0x7a3f…91'

  function clearFileInput() {
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function chooseFile(file) {
    const extensionIsAllowed = /\.(pdf|jpe?g|png)$/i.test(file.name)
    const mimeTypeIsAllowed =
      !file.type || acceptedMimeTypes.includes(file.type)

    if (!extensionIsAllowed || !mimeTypeIsAllowed) {
      setSelectedFile(null)
      clearFileInput()
      setFileError('Selecione um arquivo PDF, JPG ou PNG.')
      return
    }

    if (file.size === 0) {
      setSelectedFile(null)
      clearFileInput()
      setFileError('O arquivo selecionado está vazio.')
      return
    }

    if (file.size > maxFileSize) {
      setSelectedFile(null)
      clearFileInput()
      setFileError('O arquivo deve ter no máximo 25 MB.')
      return
    }

    setSelectedFile(file)
    setFileError('')
    setFormError('')
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0]

    if (file) {
      chooseFile(file)
      clearFileInput()
    }
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files[0]

    if (file) {
      chooseFile(file)
    }
  }

  function removeFile() {
    setSelectedFile(null)
    setFileError('')
    clearFileInput()
  }

  function handleSubmit(event) {
    event.preventDefault()

    if (!patientFound) {
      setFormError('Informe a identidade digital de um paciente encontrado.')
      return
    }

    if (!selectedFile) {
      setFormError('Selecione um arquivo de exame antes de continuar.')
      return
    }

    setFormError('')
    setNotice(
      'O exame não foi enviado: o armazenamento e o registro ainda dependem da integração.',
    )
  }

  return (
    <LaboratoryLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Inserir exame"
      searchValue={searchValue}
    >
      <div className="lab-exam-heading">
        <div>
          <h1>Inserir exame</h1>
          <p>O documento deverá ser criptografado antes de ser armazenado.</p>
        </div>
      </div>

      <form className="lab-exam-grid" onSubmit={handleSubmit}>
        <div className="lab-exam-form-column">
          <section
            aria-labelledby="lab-patient-title"
            className="lab-card lab-exam-card"
          >
            <h2 id="lab-patient-title">Paciente</h2>
            <label className="lab-form-field" htmlFor="lab-patient-identity">
              Identidade digital ou código
              <input
                autoComplete="off"
                id="lab-patient-identity"
                onChange={(event) => {
                  setPatientIdentity(event.target.value)
                  setFormError('')
                }}
                placeholder="Informe o código do paciente"
                type="text"
                value={patientIdentity}
              />
            </label>
            {patientFound && (
              <div className="lab-patient-found" role="status">
                <span aria-hidden="true">✓</span>
                <span>
                  <strong>Paciente encontrado</strong>
                  <small>Identidade pseudônima {patientIdentity}</small>
                </span>
              </div>
            )}
            {patientIdentity.trim() && !patientFound && (
              <p className="lab-patient-missing">
                Este paciente não foi encontrado nos dados demonstrativos.
              </p>
            )}
          </section>

          <section
            aria-labelledby="lab-exam-data-title"
            className="lab-card lab-exam-card"
          >
            <h2 id="lab-exam-data-title">Dados do exame</h2>
            <div className="lab-exam-fields">
              <label className="lab-form-field" htmlFor="lab-exam-type">
                Tipo de exame
                <select
                  id="lab-exam-type"
                  onChange={(event) => setExamType(event.target.value)}
                  required
                  value={examType}
                >
                  <option>Hemograma completo</option>
                  <option>Glicemia</option>
                  <option>Perfil lipídico</option>
                  <option>Raio-X tórax</option>
                  <option>Outro exame</option>
                </select>
              </label>
              <label className="lab-form-field" htmlFor="lab-exam-date">
                Data de realização
                <input
                  id="lab-exam-date"
                  onChange={(event) => setExamDate(event.target.value)}
                  required
                  type="date"
                  value={examDate}
                />
              </label>
              <label
                className="lab-form-field lab-observations-field"
                htmlFor="lab-exam-observations"
              >
                Observações
                <textarea
                  id="lab-exam-observations"
                  onChange={(event) => setObservations(event.target.value)}
                  placeholder="Opcional"
                  rows="3"
                  value={observations}
                />
              </label>
            </div>
          </section>

          <section
            aria-labelledby="lab-file-title"
            className="lab-card lab-exam-card"
          >
            <h2 id="lab-file-title">Documento</h2>
            <label
              className={
                isDragging
                  ? 'lab-dropzone is-dragging'
                  : 'lab-dropzone'
              }
              htmlFor="lab-exam-file"
              onDragLeave={() => setIsDragging(false)}
              onDragOver={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDrop={handleDrop}
            >
              <input
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                aria-describedby="lab-file-help"
                className="lab-file-input"
                id="lab-exam-file"
                onChange={handleFileChange}
                ref={fileInputRef}
                type="file"
              />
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
              <strong>Arraste o arquivo ou clique para enviar</strong>
              <span id="lab-file-help">PDF, JPG ou PNG · até 25 MB</span>
            </label>
            {fileError && (
              <p className="lab-file-error" role="alert">
                {fileError}
              </p>
            )}
            {selectedFile && (
              <div className="lab-selected-file">
                <span>
                  {selectedFile.name} · {formatFileSize(selectedFile.size)}
                </span>
                <button onClick={removeFile} type="button">
                  Remover
                </button>
              </div>
            )}
          </section>

          {formError && (
            <p className="lab-form-error" role="alert">
              {formError}
            </p>
          )}

          <div className="lab-exam-actions">
            <Link className="lab-cancel-action" to="/laboratorio">
              Cancelar
            </Link>
            <button className="lab-submit-action" type="submit">
              Enviar e registrar
            </button>
          </div>
        </div>

        <aside
          aria-labelledby="lab-process-title"
          className="lab-card lab-process-card"
        >
          <h2 id="lab-process-title">O que acontece ao enviar</h2>
          <ol className="lab-process-list">
            <li>
              <span>1</span>
              <div>
                <strong>Criptografia</strong>
                <p>O arquivo deverá ser criptografado no navegador.</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>Armazenamento</strong>
                <p>Será salvo fora da blockchain.</p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Registro</strong>
                <p>Hash, autoria e data serão registrados na blockchain.</p>
              </div>
            </li>
          </ol>
          <p className="lab-process-note">
            Este fluxo é demonstrativo e ainda não transmite nem registra o
            arquivo.
          </p>
        </aside>
      </form>
    </LaboratoryLayout>
  )
}

export default LaboratoryExamUploadPage
