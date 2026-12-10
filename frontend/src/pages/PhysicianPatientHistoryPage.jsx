import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import { getStoredSession } from '../services/auth.js'
import {
  decryptPhysicianRecord,
  hasPhysicianReadAccess,
  loadPhysicianWorkspace,
} from '../services/physicianRecords.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PhysicianPatientHistoryPage.css'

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

function getSafeMimeType(value) {
  const allowedTypes = new Set([
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
  ])
  return typeof value === 'string' && allowedTypes.has(value.toLowerCase())
    ? value.toLowerCase()
    : 'application/octet-stream'
}

function PhysicianPatientHistoryPage() {
  const { patientId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [documentError, setDocumentError] = useState('')
  const [openingRecordId, setOpeningRecordId] = useState('')
  const [openedDocument, setOpenedDocument] = useState(null)
  const [patient, setPatient] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const doctorAddress = getStoredSession()?.address?.toLowerCase()

  useEffect(() => {
    if (!openedDocument) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpenedDocument(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      if (openedDocument.downloadUrl) {
        URL.revokeObjectURL(openedDocument.downloadUrl)
      }
    }
  }, [openedDocument])

  useEffect(() => {
    let isCurrent = true
    setIsLoading(true)
    setPageError('')
    setPatient(null)
    setDocumentError('')
    setOpenedDocument(null)
    loadPhysicianWorkspace(patientId)
      .then((patients) => {
        if (isCurrent) setPatient(patients[0] || null)
      })
      .catch((error) => {
        if (isCurrent) setPageError(error.message || 'Não foi possível carregar o histórico.')
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false)
      })

    return () => {
      isCurrent = false
    }
  }, [patientId])

  useEffect(() => {
    if (!patient) return undefined
    let isCurrent = true
    async function refreshAccess() {
      try {
        const patients = await loadPhysicianWorkspace(patientId)
        if (isCurrent) {
          setPageError('')
          setPatient(patients[0] || null)
        }
      } catch (error) {
        if (!isCurrent) return
        setOpenedDocument(null)
        setPageError(error.message || 'Não foi possível revalidar o acesso.')
      }
    }

    const interval = window.setInterval(refreshAccess, 5000)
    window.addEventListener('focus', refreshAccess)
    return () => {
      isCurrent = false
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshAccess)
    }
  }, [patient, patientId])

  useEffect(() => {
    if (!openedDocument || !patient) return undefined
    let isCurrent = true
    async function revalidateOpenedDocument() {
      try {
        const hasAccess = await hasPhysicianReadAccess({
          patientAddress: patient.address,
          recordId: openedDocument.recordId,
        })
        if (!hasAccess && isCurrent) {
          setOpenedDocument(null)
          setDocumentError(
            'A autorização foi revogada ou expirou. O documento foi fechado.',
          )
        }
      } catch (error) {
        if (!isCurrent) return
        setOpenedDocument(null)
        setDocumentError(
          error.message || 'Não foi possível revalidar a autorização; o documento foi fechado.',
        )
      }
    }

    const interval = window.setInterval(revalidateOpenedDocument, 1000)
    return () => {
      isCurrent = false
      window.clearInterval(interval)
    }
  }, [openedDocument, patient])

  const authorizedRecords = patient?.records || []
  const visibleRecords = authorizedRecords.filter((record) =>
    matchesSearch(
      searchValue,
      record.date,
      record.description,
      record.author,
    ),
  )

  async function handleOpenDocument(record) {
    setDocumentError('')
    setOpeningRecordId(record.id)
    let decrypted
    let downloadUrl
    let keepDownloadUrl = false
    try {
      decrypted = await decryptPhysicianRecord({
        patientAddress: patient.address,
        recordId: record.id,
      })
      const mimeType = decrypted.header.mimeType === 'text/plain'
        ? 'text/plain'
        : getSafeMimeType(decrypted.header.mimeType)
      const isPlainText = mimeType === 'text/plain'
      const textContent = isPlainText
        ? new TextDecoder('utf-8', { fatal: true }).decode(decrypted.bytes)
        : null
      if (!isPlainText) {
        downloadUrl = URL.createObjectURL(
          new Blob([decrypted.bytes], { type: mimeType }),
        )
      }
      setOpenedDocument({
        recordId: record.id,
        title:
          typeof decrypted.header.title === 'string' && decrypted.header.title.trim()
            ? decrypted.header.title
            : record.description,
        fileName: safeFileName(decrypted.header.fileName, record.id),
        mimeType,
        textContent,
        downloadUrl,
      })
      keepDownloadUrl = Boolean(downloadUrl)
    } catch (error) {
      setDocumentError(error.message || `Não foi possível abrir o registro #${record.id}.`)
    } finally {
      decrypted?.bytes.fill(0)
      if (downloadUrl && !keepDownloadUrl) {
        URL.revokeObjectURL(downloadUrl)
      }
      setOpeningRecordId('')
    }
  }

  if (isLoading || pageError || !patient) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle={pageError ? 'Falha ao carregar o histórico' : 'Histórico do paciente'}
        searchValue={searchValue}
      >
        <section className="physician-card physician-patient-not-found">
          <h1>
            {isLoading
              ? 'Carregando histórico…'
              : pageError
                ? 'Não foi possível carregar o histórico'
                : 'Paciente sem acesso ativo'}
          </h1>
          <p>
            {pageError ||
              (isLoading
                ? 'Consultando autorizações e registros na blockchain.'
                : 'Não há uma autorização ativa concedida a esta carteira.')}
          </p>
          <Link className="physician-return" to="/medico">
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
      pageTitle="Acesso ao histórico do paciente"
      searchValue={searchValue}
    >
      <div className="physician-patient-heading">
        <div>
          <h1>Histórico do paciente</h1>
          <p>
            Carteira {patient.address} · permissões verificadas na blockchain
          </p>
        </div>
        <Link
          className="physician-new-record"
          to={`/medico/pacientes/${patient.address}/registro/novo`}
        >
          Novo registro
        </Link>
      </div>

      <p className="physician-access-summary">
        <strong>Autorizações ativas:</strong> {patient.grants.length}. Os
        escopos e permissões de cada grant são exibidos abaixo.
      </p>

      {documentError && (
        <p className="physician-document-error" role="alert">
          {documentError}
        </p>
      )}

      <div className="physician-patient-grid">
        <section
          aria-labelledby="authorized-records-title"
          className="physician-card physician-authorized-records"
        >
          <h2 id="authorized-records-title">Registros autorizados</h2>
          <div className="physician-table-scroll">
            <table className="physician-record-table">
              <caption className="physician-sr-only">
                Registros que o paciente autorizou o médico a visualizar
              </caption>
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Registro</th>
                  <th scope="col">Responsável</th>
                  <th scope="col">
                    <span className="physician-sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record) => (
                  <tr key={record.id}>
                    <td>{record.date}</td>
                    <td>
                      <strong>{record.description}</strong>
                    </td>
                    <td>{record.author}</td>
                    <td className="physician-record-actions">
                      <button
                        className="physician-view-record"
                        disabled={Boolean(openingRecordId)}
                        onClick={() => handleOpenDocument(record)}
                        type="button"
                      >
                        {openingRecordId === record.id
                          ? 'Descriptografando…'
                          : 'Abrir documento'}
                      </button>
                      {record.author.toLowerCase() === doctorAddress &&
                        [1, 2].includes(record.category) &&
                        !record.superseded &&
                        patient.canWriteCategories.includes(record.category) && (
                          <Link
                            className="physician-edit-record"
                            to={`/medico/pacientes/${patient.address}/registro/${record.id}/correcao`}
                          >
                            Corrigir
                          </Link>
                        )}
                    </td>
                  </tr>
                ))}
                {visibleRecords.length === 0 && (
                  <tr>
                    <td className="physician-empty-cell" colSpan="4">
                      {authorizedRecords.length === 0
                        ? 'Nenhum registro com permissão de leitura está disponível.'
                        : 'Nenhum registro autorizado corresponde à busca.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="physician-restricted-records">
            A permissão de leitura é revalidada na blockchain e pela API antes de
            cada abertura. O conteúdo é descriptografado localmente no navegador.
          </p>
        </section>

        <div className="physician-access-details">
          <section
            aria-labelledby="access-token-title"
            className="physician-card physician-token-card"
          >
            <h2 id="access-token-title">Autorizações ativas</h2>
            <ul className="physician-grant-list">
              {patient.grants.map((grant) => (
                <li key={grant.id}>
                  <code>Grant #{grant.id}</code>
                  <span>
                    até {new Date(grant.expiresAt * 1000).toLocaleDateString('pt-BR')}
                  </span>
                  <small>
                    {grant.categoryNames.join(', ')} · {grant.permissionNames.join(', ')}
                  </small>
                </li>
              ))}
            </ul>
            <p>O paciente pode revogar cada autorização na blockchain.</p>
            <span className="physician-token-status">Ativas</span>
          </section>

          <aside className="physician-token-expiration">
            <strong>Se o token expirar</strong>
            <p>O acesso é bloqueado e o paciente precisa autorizar novamente.</p>
          </aside>
        </div>
      </div>

      {openedDocument && (
        <div className="physician-document-overlay">
          <section
            aria-labelledby="physician-document-title"
            aria-modal="true"
            className="physician-document-dialog"
            role="dialog"
          >
            <header>
              <div>
                <h2 id="physician-document-title">{openedDocument.title}</h2>
                <p>
                  Documento descriptografado localmente · {openedDocument.fileName}
                </p>
              </div>
              <button
                aria-label="Fechar documento"
                autoFocus
                className="physician-document-close"
                onClick={() => setOpenedDocument(null)}
                type="button"
              >
                Fechar
              </button>
            </header>
            {openedDocument.textContent !== null ? (
              <pre className="physician-document-text">
                {openedDocument.textContent}
              </pre>
            ) : (
              <a
                className="physician-document-download"
                download={openedDocument.fileName}
                href={openedDocument.downloadUrl}
              >
                Baixar documento descriptografado
              </a>
            )}
          </section>
        </div>
      )}
    </PhysicianLayout>
  )
}

export default PhysicianPatientHistoryPage
