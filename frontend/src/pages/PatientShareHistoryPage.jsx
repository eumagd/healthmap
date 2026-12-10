import { useEffect, useState } from 'react'
import { BrowserProvider, Contract, getAddress, getBytes, isAddress } from 'ethers'
import { Link } from 'react-router-dom'
import PatientLayout from '../components/PatientLayout.jsx'
import { getStoredSession } from '../services/auth.js'
import { getDocumentKey, searchDoctors } from '../services/api.js'
import { deriveKeyPair, unwrapKey } from '../services/crypto.js'
import { shareDocumentKeys } from '../services/patientDocumentSharing.js'
import AccessGrantsArtifact from '../contracts/AccessGrants.json'
import HealthRegistryArtifact from '../contracts/HealthRegistry.json'
import MedicalRecordsArtifact from '../contracts/MedicalRecords.json'
import contractAddresses from '../contracts/addresses.json'
import './PatientShareHistoryPage.css'

const documentTypes = [
  { id: 'exames', label: 'Exames laboratoriais', category: 0 },
  { id: 'diagnosticos', label: 'Diagnósticos', category: 1 },
  { id: 'prescricoes', label: 'Prescrições', category: 2 },
]

const permissionTypes = [
  { id: 'read', label: 'Visualizar documentos', permission: 1 },
  {
    id: 'write',
    label: 'Inserir e corrigir diagnósticos e prescrições',
    permission: 2,
  },
]

const steps = ['Médico', 'Documentos', 'Permissões', 'Revisão']
const categorySlugs = ['exam', 'diagnosis', 'prescription']

function bytesMatch(left, right) {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

function getGrantErrorMessage(error, contractInterface) {
  if (
    error?.code === 'ACTION_REJECTED' ||
    error?.code === 4001 ||
    error?.info?.error?.code === 4001
  ) {
    return 'Você recusou uma assinatura ou transação na carteira.'
  }

  const errorData =
    error?.data || error?.info?.error?.data || error?.error?.data
  if (typeof errorData === 'string') {
    try {
      const errorName = contractInterface.parseError(errorData)?.name
      const messages = {
        InvalidPatient: 'A carteira conectada não está validada como paciente.',
        InvalidGrantee: 'O endereço informado não é de um médico validado.',
        InvalidCategories: 'Selecione ao menos uma categoria válida.',
        InvalidPermissions: 'Selecione ao menos uma permissão válida.',
        InvalidExpiration: 'O prazo escolhido não é válido.',
      }
      if (messages[errorName]) return messages[errorName]
    } catch {
      // A carteira também pode retornar erros que não são dados de revert.
    }
  }

  return error?.shortMessage || error?.message || 'Não foi possível criar a autorização.'
}

function PatientShareHistoryPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [doctorAddress, setDoctorAddress] = useState('')
  const [doctorQuery, setDoctorQuery] = useState('')
  const [doctorResults, setDoctorResults] = useState([])
  const [selectedDoctor, setSelectedDoctor] = useState(null)
  const [doctorSearchError, setDoctorSearchError] = useState('')
  const [isSearchingDoctors, setIsSearchingDoctors] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedDocuments, setSelectedDocuments] = useState({
    exames: false,
    diagnosticos: false,
    prescricoes: false,
  })
  const [selectedPermissions, setSelectedPermissions] = useState({
    read: true,
    write: false,
  })
  const [accessPeriod, setAccessPeriod] = useState('7')

  useEffect(() => {
    const query = doctorQuery.trim()
    if (query.length < 2 || selectedDoctor) {
      setDoctorResults([])
      setDoctorSearchError('')
      setIsSearchingDoctors(false)
      return undefined
    }

    let isCurrent = true
    const timeout = window.setTimeout(async () => {
      const session = getStoredSession()
      if (!session?.token) {
        setDoctorSearchError('Sessão expirada. Conecte-se novamente.')
        return
      }

      setIsSearchingDoctors(true)
      setDoctorSearchError('')
      try {
        const users = await searchDoctors({ token: session.token, query })
        if (isCurrent) setDoctorResults(users)
      } catch (error) {
        if (isCurrent) setDoctorSearchError(error.message)
      } finally {
        if (isCurrent) setIsSearchingDoctors(false)
      }
    }, 250)

    return () => {
      isCurrent = false
      window.clearTimeout(timeout)
    }
  }, [doctorQuery, selectedDoctor])

  const selectedDocumentLabels = documentTypes
    .filter(({ id }) => selectedDocuments[id])
    .map(({ label }) => label.toLocaleLowerCase('pt-BR'))
  const documentSummary =
    selectedDocumentLabels.length > 0
      ? selectedDocumentLabels.join(', ').replace(/, ([^,]*)$/, ' e $1')
      : 'nenhum tipo de documento'
  const selectedPermissionLabels = permissionTypes
    .filter(({ id }) => selectedPermissions[id])
    .map(({ label }) => label.toLocaleLowerCase('pt-BR'))
  const permissionSummary =
    selectedPermissionLabels.length > 0
      ? selectedPermissionLabels.join(' e ')
      : 'nenhuma permissão'

  function updateSelection(setSelection, id, checked) {
    setSelection((currentSelection) => ({
      ...currentSelection,
      [id]: checked,
    }))
  }

  async function handleAuthorize(event) {
    event.preventDefault()
    setNotice('')
    setFormError('')

    if (!isAddress(doctorAddress.trim())) {
      setFormError('Informe um endereço de carteira válido para o médico.')
      return
    }

    const categoriesMask = documentTypes.reduce(
      (mask, { id, category }) =>
        selectedDocuments[id] ? mask | (1 << category) : mask,
      0,
    )
    if (categoriesMask === 0) {
      setFormError('Selecione ao menos uma categoria de documento.')
      return
    }

    const permissions = permissionTypes.reduce(
      (mask, { id, permission }) =>
        selectedPermissions[id] ? mask | permission : mask,
      0,
    )
    if (permissions === 0) {
      setFormError('Selecione ao menos uma permissão.')
      return
    }
    if (
      selectedPermissions.write &&
      !selectedDocuments.diagnosticos &&
      !selectedDocuments.prescricoes
    ) {
      setFormError('A permissão de escrita exige diagnósticos ou prescrições selecionados.')
      return
    }
    if (!window.ethereum) {
      setFormError('Instale ou habilite uma carteira Ethereum para continuar.')
      return
    }

    setIsSubmitting(true)
    let grants
    let patientKeyPair
    let patientPublicKey
    let doctorPublicKey
    try {
      const session = getStoredSession()
      if (!session?.token || session.role !== 'patient' || !session.address) {
        throw new Error('Entre na conta de paciente antes de criar uma autorização.')
      }

      const provider = new BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const signer = await provider.getSigner()
      const signerAddress = (await signer.getAddress()).toLowerCase()
      if (signerAddress !== session.address.toLowerCase()) {
        throw new Error('A carteira conectada não corresponde à sessão do paciente.')
      }

      const network = await provider.getNetwork()
      if (network.chainId !== BigInt(contractAddresses.chainId)) {
        throw new Error('Conecte sua carteira à rede local HealthMap (chainId 31337).')
      }

      const registry = new Contract(
        contractAddresses.HealthRegistry,
        HealthRegistryArtifact.abi,
        provider,
      )
      const patientIdentity = await registry.getIdentity(signerAddress)
      if (patientIdentity.registeredAt === 0n || patientIdentity.status !== 2n || patientIdentity.role !== 1n) {
        throw new Error('A carteira conectada não está validada como paciente.')
      }

      const normalizedDoctorAddress = getAddress(doctorAddress.trim())
      const doctorIdentity = await registry.getIdentity(normalizedDoctorAddress)
      if (
        doctorIdentity.registeredAt === 0n ||
        doctorIdentity.status !== 2n ||
        doctorIdentity.role !== 2n
      ) {
        throw new Error('O endereço informado não pertence a um médico validado.')
      }

      const medicalRecords = new Contract(
        contractAddresses.MedicalRecords,
        MedicalRecordsArtifact.abi,
        provider,
      )
      const documentsToShare = []
      if (selectedPermissions.read) {
        doctorPublicKey = getBytes(doctorIdentity.encPublicKey)
        if (doctorPublicKey.length !== 32 || doctorPublicKey.every((byte) => byte === 0)) {
          throw new Error('O médico não possui uma chave de criptografia válida.')
        }

        setNotice('Verificando documentos cifrados existentes...')
        const recordIds = await medicalRecords.getPatientRecordIds(signerAddress)
        for (const recordId of recordIds) {
          const record = await medicalRecords.getRecord(recordId)
          const category = Number(record.category)
          const selectedType = documentTypes.find((type) => type.category === category)
          if (!selectedType || !selectedDocuments[selectedType.id]) {
            continue
          }

          const documentKey = await getDocumentKey({
            token: session.token,
            recordId,
          })
          if (!documentKey) continue
          if (
            documentKey.category !== categorySlugs[category] ||
            documentKey.contentHash.toLowerCase() !== record.contentHash.toLowerCase()
          ) {
            throw new Error(
              `Os metadados do documento #${recordId.toString()} não correspondem à blockchain.`,
            )
          }
          documentsToShare.push({
            recordId: recordId.toString(),
            category,
            contentHash: record.contentHash,
            wrappedKey: documentKey.wrappedKey,
          })
        }

        if (documentsToShare.length > 0) {
          setNotice('Assine a mensagem da carteira para preparar o compartilhamento seguro...')
          patientKeyPair = await deriveKeyPair(signer)
          patientPublicKey = getBytes(patientIdentity.encPublicKey)
          if (
            patientPublicKey.length !== 32 ||
            patientPublicKey.every((byte) => byte === 0) ||
            !bytesMatch(patientKeyPair.publicKey, patientPublicKey)
          ) {
            throw new Error(
              'A chave de criptografia desta carteira não corresponde à chave cadastrada.',
            )
          }

          for (const document of documentsToShare) {
            let dek
            try {
              dek = await unwrapKey({
                wrapped: document.wrappedKey,
                recipientPrivateKey: patientKeyPair.privateKey,
                recipientAddress: signerAddress,
                contentHash: document.contentHash,
              })
            } finally {
              dek?.fill(0)
            }
          }
        }
      }

      const latestBlock = await provider.getBlock('latest')
      if (!latestBlock) {
        throw new Error('Não foi possível obter o horário atual da blockchain.')
      }
      const expiresAt =
        BigInt(latestBlock.timestamp) + BigInt(Number(accessPeriod) * 24 * 60 * 60)

      grants = new Contract(
        contractAddresses.AccessGrants,
        AccessGrantsArtifact.abi,
        signer,
      )
      setNotice('Aguardando a confirmação da transação na carteira...')
      const tx = await grants.grantAccess(
        normalizedDoctorAddress,
        categoriesMask,
        permissions,
        expiresAt,
        [],
      )
      setNotice('Transação enviada; aguardando confirmação na blockchain...')
      const receipt = await tx.wait()
      if (!receipt || receipt.status !== 1) {
        throw new Error('A transação de autorização não foi confirmada.')
      }

      let grantId
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== contractAddresses.AccessGrants.toLowerCase()) {
          continue
        }
        const parsed = grants.interface.parseLog(log)
        if (parsed?.name === 'AccessGranted') {
          grantId = parsed.args.grantId
          break
        }
      }
      if (grantId === undefined) {
        throw new Error('A autorização foi confirmada, mas seu identificador não foi encontrado.')
      }

      const { sharedRecordIds, failedShares } = await shareDocumentKeys({
        documents: documentsToShare,
        grantId,
        patientPrivateKey: patientKeyPair?.privateKey,
        patientAddress: signerAddress,
        recipientAddress: normalizedDoctorAddress,
        recipientPublicKey: doctorPublicKey,
        token: session.token,
        onProgress: (index, total) =>
          setNotice(
            `Autorização #${grantId.toString()} confirmada. Compartilhando chave ${index + 1} de ${total}...`,
          ),
      })

      if (failedShares.length > 0) {
        const failures = failedShares
          .map(({ recordId, message }) => `#${recordId}: ${message}`)
          .join('; ')
        setNotice(
          `Autorização #${grantId.toString()} registrada, mas ${sharedRecordIds.length} de ${documentsToShare.length} chaves foram compartilhadas. O grant permanece ativo. Falhas: ${failures}`,
        )
      } else if (documentsToShare.length > 0) {
        setNotice(
          `Autorização #${grantId.toString()} registrada e ${sharedRecordIds.length} chave(s) de documento compartilhada(s) com segurança. Transação: ${tx.hash}`,
        )
      } else if (selectedPermissions.read) {
        setNotice(
          `Autorização #${grantId.toString()} registrada. Não há documentos cifrados anteriores nas categorias selecionadas. Transação: ${tx.hash}`,
        )
      } else {
        setNotice(
          `Autorização #${grantId.toString()} registrada. Transação: ${tx.hash}`,
        )
      }
    } catch (error) {
      setNotice('')
      setFormError(getGrantErrorMessage(error, grants?.interface))
    } finally {
      patientKeyPair?.privateKey.fill(0)
      patientKeyPair?.publicKey.fill(0)
      patientPublicKey?.fill(0)
      doctorPublicKey?.fill(0)
      setIsSubmitting(false)
    }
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

      <form className="share-content-grid" onSubmit={handleAuthorize}>
        <div className="share-primary-column">
          <section
            aria-labelledby="share-doctor-title"
            className="patient-card share-card"
          >
            <h2 id="share-doctor-title">Médico</h2>
            <label className="share-doctor-address" htmlFor="share-doctor-address">
              Buscar médico por nome, especialidade ou carteira
              <input
                autoComplete="off"
                id="share-doctor-address"
                onChange={(event) => {
                  setDoctorQuery(event.target.value)
                  setDoctorAddress(event.target.value)
                  setSelectedDoctor(null)
                }}
                placeholder="Ex.: Ana Souza ou 0x..."
                required
                spellCheck="false"
                value={doctorQuery}
              />
            </label>
            <p className="share-field-hint">
              A busca retorna somente médicos validados. Também é possível informar diretamente o endereço.
            </p>
            {isSearchingDoctors && (
              <p className="share-field-hint" role="status">
                Buscando médicos…
              </p>
            )}
            {doctorSearchError && (
              <p className="share-form-error" role="alert">
                {doctorSearchError}
              </p>
            )}
            {doctorResults.length > 0 && (
              <ul aria-label="Médicos encontrados" className="share-doctor-results">
                {doctorResults.map((doctor) => (
                  <li key={doctor.address}>
                    <button
                      onClick={() => {
                        setDoctorAddress(doctor.address)
                        setDoctorQuery(`${doctor.name} · ${doctor.specialty}`)
                        setSelectedDoctor(doctor)
                        setDoctorResults([])
                      }}
                      type="button"
                    >
                      <strong>{doctor.name}</strong>
                      <span>{doctor.specialty}</span>
                      <code>{doctor.address}</code>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {doctorQuery.trim().length >= 2 &&
              !isSearchingDoctors &&
              !doctorSearchError &&
              doctorResults.length === 0 &&
              !selectedDoctor && (
                <p className="share-field-hint">
                  Nenhum médico validado encontrado. Você pode informar o endereço diretamente.
                </p>
              )}
            {selectedDoctor && (
              <p className="share-doctor-selected" role="status">
                Médico selecionado: {selectedDoctor.name} · {selectedDoctor.specialty}
              </p>
            )}
          </section>

          <section
            aria-labelledby="share-documents-title"
            className="patient-card share-card"
          >
            <h2 id="share-documents-title">Documentos</h2>
            <div className="share-options">
              {documentTypes.map(({ id, label }) => (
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
                </label>
              ))}
            </div>
            <p className="share-field-hint">
              A autorização cobre todos os registros das categorias escolhidas.
            </p>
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
            {selectedDoctor?.name || doctorAddress.trim() || 'O médico selecionado'} terá permissão para{' '}
            <strong>{permissionSummary}</strong> em{' '}
            <strong>{documentSummary}</strong> por {accessPeriod} dias.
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
              Ao permitir leitura, será solicitada uma assinatura sem custo
              para reembrulhar no navegador as chaves dos documentos existentes
              para o médico autorizado. O servidor recebe apenas chaves e
              arquivos cifrados. Para documentos adicionados depois, use
              “Sincronizar chaves” na tela de autorizações. Revogar o grant
              bloqueia novos downloads, mas não apaga cópias já obtidas.
            </span>
          </div>

          {formError && (
            <p className="share-form-error" role="alert">
              {formError}
            </p>
          )}

          <div className="share-actions">
            <Link className="share-secondary-action" to="/paciente">
              Voltar
            </Link>
            <button className="share-primary-action" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Registrando...' : 'Autorizar'}
            </button>
          </div>
        </section>
      </form>
    </PatientLayout>
  )
}

export default PatientShareHistoryPage
