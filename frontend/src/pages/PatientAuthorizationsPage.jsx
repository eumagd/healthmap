import { useCallback, useEffect, useState } from 'react'
import { BrowserProvider, Contract, getAddress, getBytes } from 'ethers'
import PatientLayout from '../components/PatientLayout.jsx'
import { getStoredSession } from '../services/auth.js'
import { getDocumentKey, getUserProfile } from '../services/api.js'
import { deriveKeyPair } from '../services/crypto.js'
import { shareDocumentKeys } from '../services/patientDocumentSharing.js'
import AccessGrantsArtifact from '../contracts/AccessGrants.json'
import HealthRegistryArtifact from '../contracts/HealthRegistry.json'
import MedicalRecordsArtifact from '../contracts/MedicalRecords.json'
import contractAddresses from '../contracts/addresses.json'
import matchesSearch from '../utils/matchesSearch.js'
import './PatientAuthorizationsPage.css'

const READ = 1
const categorySlugs = ['exam', 'diagnosis', 'prescription']

const categories = [
  { bit: 0, label: 'Exames laboratoriais' },
  { bit: 1, label: 'Diagnósticos' },
  { bit: 2, label: 'Prescrições' },
]

const permissions = [
  { bit: 1, label: 'Visualizar' },
  { bit: 2, label: 'Inserir e corrigir' },
]

const authorizationStatuses = [
  { id: 'active', label: 'Ativas' },
  { id: 'expired', label: 'Expiradas' },
  { id: 'revoked', label: 'Revogadas' },
]

function getGrantStatus(grant, chainTimestamp) {
  if (grant.revoked) {
    return { status: 'revoked', statusLabel: 'Revogada', statusTone: 'muted' }
  }
  if (grant.expiresAt <= chainTimestamp) {
    return { status: 'expired', statusLabel: 'Expirada', statusTone: 'muted' }
  }
  return { status: 'active', statusLabel: 'Ativa', statusTone: 'ok' }
}

function bytesMatch(left, right) {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

function getAuthorizationErrorMessage(error, contractInterface) {
  if (
    error?.code === 'ACTION_REJECTED' ||
    error?.code === 4001 ||
    error?.info?.error?.code === 4001
  ) {
    return 'Você recusou uma assinatura ou transação na carteira.'
  }

  const errorData =
    error?.data || error?.info?.error?.data || error?.error?.data
  if (typeof errorData === 'string' && contractInterface) {
    try {
      const errorName = contractInterface.parseError(errorData)?.name
      const messages = {
        GrantNotFound: 'A autorização não foi encontrada na blockchain.',
        UnauthorizedRevocation: 'Somente o paciente responsável pode revogar esta autorização.',
        GrantAlreadyRevoked: 'Esta autorização já foi revogada.',
      }
      if (messages[errorName]) return messages[errorName]
    } catch {
      // A carteira pode retornar erros que não são dados de revert.
    }
  }

  return error?.shortMessage || error?.message || 'Não foi possível concluir a operação.'
}

function PatientAuthorizationsPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedStatus, setSelectedStatus] = useState('active')
  const [authorizations, setAuthorizations] = useState([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [revokingId, setRevokingId] = useState('')
  const [sharingId, setSharingId] = useState('')
  const [sharingError, setSharingError] = useState('')

  const loadAuthorizations = useCallback(async () => {
    setLoading(true)
    setPageError('')

    try {
      const session = getStoredSession()
      if (!session?.token || session.role !== 'patient' || !session.address) {
        throw new Error('Entre na conta de paciente para consultar as autorizações.')
      }
      if (!window.ethereum) {
        throw new Error('Não foi possível conectar à blockchain: carteira não encontrada.')
      }

      const provider = new BrowserProvider(window.ethereum)
      const network = await provider.getNetwork()
      if (network.chainId !== BigInt(contractAddresses.chainId)) {
        throw new Error('Conecte sua carteira à rede local HealthMap (chainId 31337).')
      }

      const patientAddress = getAddress(session.address)
      const grantsContract = new Contract(
        contractAddresses.AccessGrants,
        AccessGrantsArtifact.abi,
        provider,
      )
      const latestBlock = await provider.getBlock('latest')
      if (!latestBlock) {
        throw new Error('Não foi possível obter o último bloco da blockchain.')
      }

      const events = await grantsContract.queryFilter(
        grantsContract.filters.AccessGranted(null, patientAddress),
        0,
        'latest',
      )
      const items = await Promise.all(
        events.map(async (event) => {
          const grantId = event.args.grantId
          const [grant, recordIds, doctor] = await Promise.all([
            grantsContract.getGrant(grantId),
            grantsContract.getGrantRecordIds(grantId),
            getUserProfile({
              token: session.token,
              address: event.args.grantee,
            }),
          ])
          const categoriesMask = BigInt(grant.categoriesMask)
          const permissionsMask = BigInt(grant.permissions)
          const categoryLabels = categories
            .filter(({ bit }) => (categoriesMask & (1n << BigInt(bit))) !== 0n)
            .map(({ label }) => label)
          const permissionLabels = permissions
            .filter(({ bit }) => (permissionsMask & BigInt(bit)) !== 0n)
            .map(({ label }) => label)
          const scopeLabel =
            recordIds.length === 0
              ? categoryLabels.join(', ')
              : `${recordIds.length} registro(s) selecionado(s)`

          return {
            id: grant.id.toString(),
            professional: doctor.name,
            specialty: doctor.specialty || 'Médico',
            address: getAddress(grant.grantee),
            documents: scopeLabel,
            permissionsMask: Number(permissionsMask),
            permissions: permissionLabels,
            expirationDate: new Date(
              Number(grant.expiresAt) * 1000,
            ).toLocaleDateString('pt-BR'),
            ...getGrantStatus(grant, BigInt(latestBlock.timestamp)),
            createdAt: grant.createdAt,
          }
        }),
      )

      items.sort((first, second) => {
        if (first.createdAt === second.createdAt) return 0
        return first.createdAt > second.createdAt ? -1 : 1
      })
      setAuthorizations(items)
    } catch (error) {
      setPageError(
        error?.message || 'Não foi possível carregar as autorizações da blockchain.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAuthorizations()
  }, [loadAuthorizations])

  async function revokeAuthorization(grantId) {
    setRevokingId(grantId)
    setNotice('')
    setPageError('')
    let grantsContract

    try {
      const session = getStoredSession()
      if (!session?.token || session.role !== 'patient' || !session.address) {
        throw new Error('Entre na conta de paciente para revogar a autorização.')
      }
      if (!window.ethereum) {
        throw new Error('Instale ou habilite uma carteira Ethereum para continuar.')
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

      grantsContract = new Contract(
        contractAddresses.AccessGrants,
        AccessGrantsArtifact.abi,
        signer,
      )
      setNotice('Aguardando a confirmação da transação na carteira...')
      const tx = await grantsContract.revokeAccess(BigInt(grantId))
      setNotice('Transação enviada; aguardando confirmação na blockchain...')
      const receipt = await tx.wait()
      if (!receipt || receipt.status !== 1) {
        throw new Error('A revogação não foi confirmada na blockchain.')
      }

      setNotice(`Autorização #${grantId} revogada. Transação: ${tx.hash}`)
      await loadAuthorizations()
    } catch (error) {
      setNotice('')
      setPageError(
        getAuthorizationErrorMessage(error, grantsContract?.interface),
      )
    } finally {
      setRevokingId('')
    }
  }

  async function synchronizeGrantDocuments(authorization) {
    setSharingId(authorization.id)
    setSharingError('')
    setNotice('')
    let patientKeyPair
    let patientPublicKey
    let doctorPublicKey

    try {
      const session = getStoredSession()
      if (!session?.token || session.role !== 'patient' || !session.address) {
        throw new Error('Entre na conta de paciente para compartilhar as chaves.')
      }
      if (!window.ethereum) {
        throw new Error('Instale ou habilite uma carteira Ethereum para continuar.')
      }

      const provider = new BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const signer = await provider.getSigner()
      const patientAddress = getAddress(session.address)
      if (getAddress(await signer.getAddress()) !== patientAddress) {
        throw new Error('A carteira conectada não corresponde à sessão do paciente.')
      }
      const network = await provider.getNetwork()
      if (network.chainId !== BigInt(contractAddresses.chainId)) {
        throw new Error('Conecte sua carteira à rede local HealthMap (chainId 31337).')
      }

      const grantsContract = new Contract(
        contractAddresses.AccessGrants,
        AccessGrantsArtifact.abi,
        provider,
      )
      const grantId = BigInt(authorization.id)
      const [grant, isActive] = await Promise.all([
        grantsContract.getGrant(grantId),
        grantsContract.isGrantActive(grantId),
      ])
      const doctorAddress = getAddress(authorization.address)
      if (
        !isActive ||
        getAddress(grant.patient) !== patientAddress ||
        getAddress(grant.grantee) !== doctorAddress
      ) {
        throw new Error('A autorização não está mais ativa para este médico.')
      }
      if ((Number(grant.permissions) & READ) === 0) {
        throw new Error('Esta autorização não permite a leitura dos documentos.')
      }

      const registry = new Contract(
        contractAddresses.HealthRegistry,
        HealthRegistryArtifact.abi,
        provider,
      )
      const patientIdentity = await registry.getIdentity(patientAddress)
      if (
        patientIdentity.registeredAt === 0n ||
        BigInt(patientIdentity.role) !== 1n ||
        BigInt(patientIdentity.status) !== 2n
      ) {
        throw new Error('A carteira conectada não está validada como paciente.')
      }
      const doctorIdentity = await registry.getIdentity(doctorAddress)
      if (
        doctorIdentity.registeredAt === 0n ||
        BigInt(doctorIdentity.role) !== 2n ||
        BigInt(doctorIdentity.status) !== 2n
      ) {
        throw new Error('O médico desta autorização não está mais validado.')
      }

      patientPublicKey = getBytes(patientIdentity.encPublicKey)
      doctorPublicKey = getBytes(doctorIdentity.encPublicKey)
      if (
        patientPublicKey.length !== 32 ||
        patientPublicKey.every((byte) => byte === 0) ||
        doctorPublicKey.length !== 32 ||
        doctorPublicKey.every((byte) => byte === 0)
      ) {
        throw new Error('Uma das carteiras não possui uma chave de criptografia válida.')
      }

      const medicalRecords = new Contract(
        contractAddresses.MedicalRecords,
        MedicalRecordsArtifact.abi,
        provider,
      )
      const explicitRecordIds = new Set(
        (await grantsContract.getGrantRecordIds(grantId)).map((recordId) =>
          recordId.toString(),
        ),
      )
      const recordIds = await medicalRecords.getPatientRecordIds(patientAddress)
      const documentsToShare = []
      for (const recordId of recordIds) {
        const recordIdString = recordId.toString()
        if (explicitRecordIds.size > 0 && !explicitRecordIds.has(recordIdString)) {
          continue
        }
        const record = await medicalRecords.getRecord(recordId)
        const category = Number(record.category)
        if (
          getAddress(record.patient) !== patientAddress ||
          !categorySlugs[category] ||
          (Number(grant.categoriesMask) & (1 << category)) === 0 ||
          !(await grantsContract.checkAccess(
            grantId,
            doctorAddress,
            recordId,
            category,
            READ,
          ))
        ) {
          continue
        }

        const documentKey = await getDocumentKey({
          token: session.token,
          recordId,
        })
        if (!documentKey) continue
        if (
          documentKey.recordId !== recordIdString ||
          documentKey.category !== categorySlugs[category] ||
          documentKey.contentHash.toLowerCase() !== record.contentHash.toLowerCase()
        ) {
          throw new Error(
            `Os metadados do documento #${recordIdString} não correspondem à blockchain.`,
          )
        }
        documentsToShare.push({
          recordId: recordIdString,
          category,
          contentHash: record.contentHash,
          wrappedKey: documentKey.wrappedKey,
        })
      }

      if (documentsToShare.length === 0) {
        setNotice(
          `Não há documentos cifrados disponíveis no escopo da autorização #${authorization.id}.`,
        )
        return
      }

      patientKeyPair = await deriveKeyPair(signer)
      if (!bytesMatch(patientKeyPair.publicKey, patientPublicKey)) {
        throw new Error(
          'A chave de criptografia desta carteira não corresponde à chave cadastrada para o paciente.',
        )
      }

      const { sharedRecordIds, failedShares } = await shareDocumentKeys({
        documents: documentsToShare,
        grantId,
        patientPrivateKey: patientKeyPair.privateKey,
        patientAddress,
        recipientAddress: doctorAddress,
        recipientPublicKey: doctorPublicKey,
        token: session.token,
        onProgress: (index, total) =>
          setNotice(
            `Atualizando chaves da autorização #${authorization.id}: ${index + 1} de ${total}...`,
          ),
      })

      if (failedShares.length > 0) {
        const details = failedShares
          .slice(0, 3)
          .map(({ recordId, message }) => `#${recordId}: ${message}`)
          .join('; ')
        setSharingError(
          `${failedShares.length} de ${documentsToShare.length} chaves não foram atualizadas. ${details}`,
        )
      }
      setNotice(
        `${sharedRecordIds.length} de ${documentsToShare.length} chave(s) atualizadas para a autorização #${authorization.id}.`,
      )
    } catch (error) {
      setSharingError(
        getAuthorizationErrorMessage(error, null),
      )
      setNotice('')
    } finally {
      patientKeyPair?.privateKey.fill(0)
      patientKeyPair?.publicKey.fill(0)
      patientPublicKey?.fill(0)
      doctorPublicKey?.fill(0)
      setSharingId('')
    }
  }

  const statusCounts = authorizationStatuses.reduce((counts, { id }) => {
    counts[id] = authorizations.filter(
      (authorization) => authorization.status === id,
    ).length
    return counts
  }, {})

  const visibleAuthorizations = authorizations.filter(
    (authorization) =>
      authorization.status === selectedStatus &&
      matchesSearch(
        searchValue,
        authorization.professional,
        authorization.specialty,
        authorization.documents,
        authorization.permissions.join(', '),
        authorization.expirationDate,
        authorization.statusLabel,
      ),
  )

  return (
    <PatientLayout
      notice={notice}
      onNotice={setNotice}
      onSearchChange={setSearchValue}
      pageTitle="Autorizações"
      searchValue={searchValue}
    >
      <div className="authorizations-heading">
        <div>
          <h1>Autorizações</h1>
          <p>Quem pode acessar seus dados e por quanto tempo.</p>
        </div>
      </div>

      <div
        aria-label="Filtrar autorizações por status"
        className="authorization-status-filters"
      >
        {authorizationStatuses.map(({ id, label }) => (
          <button
            aria-pressed={selectedStatus === id}
            className={
              selectedStatus === id
                ? 'authorization-status-filter is-selected'
                : 'authorization-status-filter'
            }
            key={id}
            onClick={() => setSelectedStatus(id)}
            type="button"
          >
            {label} <span>{statusCounts[id]}</span>
          </button>
        ))}
      </div>

      {pageError && (
        <p className="authorization-error" role="alert">
          {pageError}
          <button onClick={loadAuthorizations} type="button">
            Tentar novamente
          </button>
        </p>
      )}

      {sharingError && (
        <p className="authorization-error" role="alert">
          {sharingError}
        </p>
      )}

      <section
        aria-label={`${visibleAuthorizations.length} autorizações ${selectedStatus === 'active' ? 'ativas' : selectedStatus === 'expired' ? 'expiradas' : 'revogadas'}`}
        className="patient-card authorizations-table-card"
      >
        <div className="patient-table-scroll">
          <table className="patient-table authorizations-table">
            <caption className="patient-sr-only">
              Profissionais autorizados a acessar os dados do paciente
            </caption>
            <thead>
              <tr>
                <th scope="col">Profissional</th>
                <th scope="col">Documentos</th>
                <th scope="col">Permissões</th>
                <th scope="col">Expira</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="patient-sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    Carregando autorizações da blockchain...
                  </td>
                </tr>
              )}
              {visibleAuthorizations.map((authorization) => (
                <tr key={authorization.id}>
                  <td>
                    <strong>{authorization.professional}</strong>
                    <span className="authorization-specialty">
                      {authorization.specialty}
                    </span>
                  </td>
                  <td>{authorization.documents}</td>
                  <td>
                    <span className="authorization-permissions">
                      {authorization.permissions.join(', ')}
                    </span>
                  </td>
                  <td>{authorization.expirationDate}</td>
                  <td>
                    <span
                      className={`patient-badge is-${authorization.statusTone}`}
                    >
                      {authorization.statusLabel}
                    </span>
                  </td>
                  <td>
                    {authorization.status === 'active' && (
                      <div className="authorization-actions">
                        {(authorization.permissionsMask & READ) !== 0 && (
                          <button
                            className="authorization-share"
                            disabled={Boolean(revokingId || sharingId)}
                            onClick={() => synchronizeGrantDocuments(authorization)}
                            type="button"
                          >
                            {sharingId === authorization.id
                              ? 'Atualizando...'
                              : 'Sincronizar chaves'}
                          </button>
                        )}
                        <button
                          className="patient-revoke"
                          disabled={Boolean(revokingId || sharingId)}
                          onClick={() => revokeAuthorization(authorization.id)}
                          type="button"
                        >
                          {revokingId === authorization.id ? 'Revogando...' : 'Revogar'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && !pageError && visibleAuthorizations.length === 0 && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    {authorizations.length === 0
                      ? 'Você ainda não criou autorizações.'
                      : 'Nenhuma autorização corresponde à busca.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <aside className="authorization-share-note">
        <strong>Documentos adicionados após a autorização</strong>
        <p>
          Em uma autorização ativa com permissão de leitura, use “Sincronizar
          chaves” depois de um novo upload ou registro. A ação exige uma
          assinatura sem custo de gás e não altera as permissões concedidas.
        </p>
      </aside>

      <aside className="authorization-revoke-note">
        <strong>Sobre a revogação</strong>
        <p>
          A revogação impede novos acessos pelo sistema, mas não apaga
          informações que o profissional já consultou.
        </p>
      </aside>
    </PatientLayout>
  )
}

export default PatientAuthorizationsPage
