import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrowserProvider, Contract, getBytes, isAddress } from 'ethers'
import LaboratoryLayout from '../components/LaboratoryLayout.jsx'
import { getStoredSession } from '../services/auth.js'
import { encryptBlob, generateDek, wrapKey } from '../services/crypto.js'
import { confirmDocument, uploadDocument } from '../services/api.js'
import HealthRegistryArtifact from '../contracts/HealthRegistry.json'
import MedicalRecordsArtifact from '../contracts/MedicalRecords.json'
import contractAddresses from '../contracts/addresses.json'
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
  const [patientIdentity, setPatientIdentity] = useState('')
  const [examType, setExamType] = useState('Hemograma completo')
  const [examDate, setExamDate] = useState('2026-01-10')
  const [observations, setObservations] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [formError, setFormError] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const fileInputRef = useRef(null)
  const patientFound = isAddress(patientIdentity.trim())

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

  async function handleSubmit(event) {
    event.preventDefault()

    if (!patientFound) {
      setFormError('Informe o endereço da carteira de um paciente válido.')
      return
    }

    if (!selectedFile) {
      setFormError('Selecione um arquivo de exame antes de continuar.')
      return
    }

    setFormError('')
    setNotice('')
    setIsSubmitting(true)

    let dek
    let patientPublicKey
    try {
      if (!window.ethereum) {
        throw new Error('MetaMask não encontrada.')
      }

      const session = getStoredSession()
      if (!session?.token) {
        throw new Error('Sessão expirada. Conecte-se novamente.')
      }

      const provider = new BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const signer = await provider.getSigner()
      const network = await provider.getNetwork()
      if (network.chainId !== BigInt(contractAddresses.chainId)) {
        throw new Error('Troque a MetaMask para a rede local HealthMap (chainId 31337).')
      }

      const patientAddress = patientIdentity.trim().toLowerCase()
      const registry = new Contract(
        contractAddresses.HealthRegistry,
        HealthRegistryArtifact.abi,
        provider,
      )
      const identity = await registry.getIdentity(patientAddress)
      if (identity.registeredAt === 0n || BigInt(identity.role) !== 1n) {
        throw new Error('Esta carteira não pertence a um paciente cadastrado.')
      }
      if (BigInt(identity.status) !== 2n) {
        throw new Error('O paciente ainda não está validado.')
      }

      patientPublicKey = getBytes(identity.encPublicKey)
      if (patientPublicKey.length !== 32 || patientPublicKey.every((byte) => byte === 0)) {
        throw new Error('O paciente não possui uma chave de criptografia válida.')
      }

      dek = generateDek()
      const header = {
        documentType: 'exam',
        examType,
        examDate,
        observations: observations.trim(),
        fileName: selectedFile.name,
        mimeType: selectedFile.type || 'application/octet-stream',
        fileSize: selectedFile.size,
      }
      const fileBytes = new Uint8Array(await selectedFile.arrayBuffer())
      const { blob, contentHash } = await encryptBlob({
        dek,
        data: fileBytes,
        header,
        patientAddress,
        category: 'exam',
      })
      fileBytes.fill(0)

      const wrappedKey = await wrapKey({
        dek,
        recipientPublicKey: patientPublicKey,
        recipientAddress: patientAddress,
        contentHash,
      })

      const uploaded = await uploadDocument({
        token: session.token,
        patient: patientAddress,
        category: 'exam',
        contentHash,
        blob,
      })

      const medicalRecords = new Contract(
        contractAddresses.MedicalRecords,
        MedicalRecordsArtifact.abi,
        signer,
      )
      const tx = await medicalRecords.addRecord(
        patientAddress,
        0,
        contentHash,
        uploaded.storageRef,
      )
      const receipt = await tx.wait()

      let recordId
      for (const log of receipt.logs) {
        try {
          const parsed = medicalRecords.interface.parseLog(log)
          if (parsed?.name === 'RecordAdded') {
            recordId = parsed.args.id
            break
          }
        } catch {
          // Ignora logs de outros contratos presentes na transação.
        }
      }
      if (recordId === undefined) {
        throw new Error('O registro foi confirmado, mas o identificador não foi encontrado.')
      }

      await confirmDocument({
        token: session.token,
        documentId: uploaded.id,
        recordId,
        wrappedKey,
      })

      setNotice(`Exame enviado e registrado com sucesso. Registro #${recordId.toString()}.`)
      setSelectedFile(null)
      clearFileInput()
    } catch (error) {
      setFormError(error?.message || 'Não foi possível enviar o exame.')
    } finally {
      dek?.fill(0)
      patientPublicKey?.fill(0)
      setIsSubmitting(false)
    }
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
            Endereço da carteira do paciente
              <input
                autoComplete="off"
                id="lab-patient-identity"
                onChange={(event) => {
                  setPatientIdentity(event.target.value)
                  setFormError('')
                }}
                placeholder="0x..."
                type="text"
                value={patientIdentity}
              />
            </label>
            {patientFound && (
              <div className="lab-patient-found" role="status">
                <span aria-hidden="true">✓</span>
                <span>
                  <strong>Endereço válido</strong>
                  <small>{patientIdentity}</small>
                </span>
              </div>
            )}
            {patientIdentity.trim() && !patientFound && (
              <p className="lab-patient-missing">
                Informe um endereço Ethereum válido.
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
            <button className="lab-submit-action" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Criptografando e registrando...' : 'Enviar e registrar'}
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
            O arquivo é enviado cifrado. Somente o paciente recebe a chave embrulhada.
          </p>
        </aside>
      </form>
    </LaboratoryLayout>
  )
}

export default LaboratoryExamUploadPage
