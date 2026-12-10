import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PatientLayout from '../components/PatientLayout.jsx'
import {
  decryptPatientRecord,
  loadPatientRecords,
} from '../services/patientData.js'
import './PatientRecordDetailPage.css'

function safeFileName(value, recordId) {
  if (typeof value !== 'string') return `documento-${recordId}`
  const sanitized = Array.from(value, (character) => {
    const code = character.charCodeAt(0)
    return '<>:"/\\|?*'.includes(character) || code <= 31 || code === 127
      ? '_'
      : character
  })
    .join('')
    .trim()
    .slice(0, 120)
  return sanitized && sanitized !== '.' && sanitized !== '..'
    ? sanitized
    : `documento-${recordId}`
}

function PatientRecordDetailPage() {
  const { recordId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [records, setRecords] = useState([])
  const [record, setRecord] = useState(null)
  const [document, setDocument] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isDecrypting, setIsDecrypting] = useState(false)
  const [pageError, setPageError] = useState('')

  useEffect(() => {
    let isCurrent = true
    loadPatientRecords()
      .then((loadedRecords) => {
        if (!isCurrent) return
        setRecords(loadedRecords)
        const selectedRecord = loadedRecords.find((item) => item.id === recordId)
        if (!selectedRecord) {
          setPageError('Não foi possível localizar esse registro no histórico.')
          return
        }
        setRecord(selectedRecord)
      })
      .catch((error) => {
        if (isCurrent) setPageError(error.message || 'Não foi possível carregar o registro.')
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })
    return () => {
      isCurrent = false
    }
  }, [recordId])

  useEffect(() => () => {
    if (document?.downloadUrl) URL.revokeObjectURL(document.downloadUrl)
  }, [document])

  async function handleDecrypt() {
    setNotice('')
    setIsDecrypting(true)
    let decrypted
    let downloadUrl
    try {
      decrypted = await decryptPatientRecord(record.id)
      const mimeType =
        typeof decrypted.header.mimeType === 'string'
          ? decrypted.header.mimeType
          : 'application/octet-stream'
      const isPlainText = mimeType === 'text/plain'
      const textContent = isPlainText
        ? new TextDecoder('utf-8', { fatal: true }).decode(decrypted.bytes)
        : null
      if (!isPlainText) {
        downloadUrl = URL.createObjectURL(
          new Blob([decrypted.bytes], { type: mimeType }),
        )
      }
      setDocument({
        title:
          decrypted.header.title ||
          decrypted.header.examType ||
          record.description,
        fileName: safeFileName(decrypted.header.fileName, record.id),
        mimeType,
        textContent,
        downloadUrl,
      })
      setNotice('Hash do documento conferido com o registro da blockchain.')
    } catch (error) {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl)
      setNotice(error.message || 'Não foi possível decifrar o documento.')
    } finally {
      decrypted?.bytes.fill(0)
      setIsDecrypting(false)
    }
  }

  const corrections = records.filter((item) => item.replaces === recordId)
  const title = record?.description || 'Registro não encontrado'

  if (isLoading || pageError || !record) {
    return (
      <PatientLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle={title}
        searchValue={searchValue}
      >
        <section className="patient-card record-not-found">
          <h1>
            {isLoading
              ? 'Carregando registro…'
              : 'Registro não encontrado'}
          </h1>
          <p>
            {pageError ||
              'Consultando autoria, hash e confirmação na blockchain e na API.'}
          </p>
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
      pageTitle={document?.title || record.description}
      searchValue={searchValue}
    >
      <div className="record-detail-heading">
        <div>
          <h1>{document?.title || record.description}</h1>
          <p>
            {record.responsible} · {record.date} · Registro #{record.id}
          </p>
        </div>
        <div className="record-detail-actions">
          <Link className="record-back" to="/paciente/historico">
            Voltar
          </Link>
          {!document ? (
            <button
              className="record-download"
              disabled={record.status !== 'confirmed' || isDecrypting}
              onClick={handleDecrypt}
              type="button"
            >
              {isDecrypting ? 'Descriptografando…' : 'Abrir documento'}
            </button>
          ) : document.textContent !== null ? (
            <button
              className="record-download"
              onClick={() => setDocument(null)}
              type="button"
            >
              Fechar documento
            </button>
          ) : (
            <a
              className="record-download"
              download={document.fileName}
              href={document.downloadUrl}
            >
              Baixar documento
            </a>
          )}
        </div>
      </div>

      <div className="record-detail-grid">
        <section
          aria-label="Documento médico"
          className="patient-card record-preview"
        >
          {document?.textContent !== null && document ? (
            <pre className="record-document-text">{document.textContent}</pre>
          ) : (
            <p>
              {document
                ? `Documento ${document.fileName} descriptografado localmente.`
                : record.status === 'confirmed'
                  ? 'O conteúdo permanece cifrado até você abrir o documento.'
                  : 'O conteúdo ainda não foi confirmado pela API.'}
            </p>
          )}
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
                <dt>Carteira autora</dt>
                <dd>{record.author}</dd>
              </div>
              <div>
                <dt>Hash do documento cifrado</dt>
                <dd>{record.hash}</dd>
              </div>
              <div>
                <dt>Transação</dt>
                <dd>
                  {record.transactionHash
                    ? `${record.transactionHash} · bloco ${record.blockNumber}`
                    : 'Registro lido da blockchain'}
                </dd>
              </div>
            </dl>
            <p className="record-verified">
              {record.status === 'confirmed'
                ? 'Confirmado na API e na blockchain'
                : 'Registro on-chain sem documento confirmado na API'}
            </p>
          </section>

          <section
            aria-labelledby="record-corrections-title"
            className="patient-card"
          >
            <h2 id="record-corrections-title">Correções</h2>
            {corrections.length === 0 ? (
              <p className="record-correction-copy">
                Nenhuma correção vinculada a este registro.
              </p>
            ) : (
              <ul className="record-correction-list">
                {corrections.map((correction) => (
                  <li key={correction.id}>
                    <Link to={`/paciente/historico/${correction.id}`}>
                      Correção #{correction.id} · {correction.date}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="record-storage-notice">
            <p>
              O documento é armazenado criptografado fora da blockchain; apenas
              o hash e os metadados mínimos são registrados on-chain.
            </p>
          </aside>
        </div>
      </div>
    </PatientLayout>
  )
}

export default PatientRecordDetailPage
