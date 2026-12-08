import { useState } from 'react'
import { BrowserProvider, Contract } from 'ethers'
import HealthRegistryArtifact from '../contracts/HealthRegistry.json'
import contractAddresses from '../contracts/addresses.json'
import { deriveKeyPair, publicKeyToBytes32Hex } from '../services/crypto.js'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import './SignupPage.css'

function isUserRejection(error) {
  return (
    error?.code === 'ACTION_REJECTED' ||
    error?.code === 4001 ||
    error?.info?.error?.code === 4001
  )
}

function getContractErrorName(error, contractInterface) {
  const revertName = error?.revert?.name || error?.info?.error?.revert?.name
  if (revertName) {
    return revertName
  }

  const revertData =
    error?.data || error?.info?.error?.data || error?.error?.data
  if (typeof revertData !== 'string' || !contractInterface) {
    return undefined
  }

  try {
    return contractInterface.parseError(revertData)?.name
  } catch {
    return undefined
  }
}

const profiles = [
  {
    id: 'patient',
    label: 'Paciente',
    nameLabel: 'Nome completo',
    documentLabel: 'CPF',
    documentPlaceholder: '000.000.000-00',
  },
  {
    id: 'laboratory',
    label: 'Laboratório',
    nameLabel: 'Nome do laboratório',
    documentLabel: 'CNPJ',
    documentPlaceholder: '00.000.000/0000-00',
  },
  {
    id: 'doctor',
    label: 'Médico',
    nameLabel: 'Nome completo',
    documentLabel: 'CPF',
    documentPlaceholder: '000.000.000-00',
  },
]

function SignupPage() {
  const [selectedProfile, setSelectedProfile] = useState('doctor')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submissionStage, setSubmissionStage] = useState('')
  const profile = profiles.find(({ id }) => id === selectedProfile)

  async function handleSubmit(event) {
    event.preventDefault()
    setMessage('')
    setIsSubmitting(true)
    setSubmissionStage('wallet')
    let stage = 'wallet'
    let registry

    if (!window.ethereum) {
      setMessage('Instale ou habilite uma carteira Ethereum para continuar.')
      setIsSubmitting(false)
      setSubmissionStage('')
      return
    }

    try {
      const form = new FormData(event.currentTarget)
      const provider = new BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const signer = await provider.getSigner()
      const address = await signer.getAddress()
      const network = await provider.getNetwork()

      if (network.chainId !== BigInt(contractAddresses.chainId)) {
        const error = new Error('Rede incompatível.')
        error.code = 'WRONG_NETWORK'
        throw error
      }

      const roleMap = {
        patient: 1,
        doctor: 2,
        laboratory: 3,
      }
      const role = roleMap[selectedProfile]
      registry = new Contract(
        contractAddresses.HealthRegistry,
        HealthRegistryArtifact.abi,
        signer,
      )

      const cadastroPayload = {
        address,
        role: selectedProfile === 'laboratory' ? 'lab' : selectedProfile,
        name: form.get('name'),
        email: form.get('email'),
        document: form.get('document'),
        crm: form.get('crm') || undefined,
        specialty: form.get('specialty') || undefined,
      }

      const validationResponse = await fetch('http://localhost:3001/api/users/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cadastroPayload),
      })
      const validationResult = await validationResponse.json()
      if (!validationResponse.ok) {
        const error = new Error(
          validationResult.error || 'Os dados do cadastro são inválidos.',
        )
        error.code = 'API_ERROR'
        throw error
      }

      const hasIdentity = await registry.hasIdentity(address)
      if (!validationResult.identityExists && !hasIdentity) {
        stage = 'signature'
        setSubmissionStage(stage)
        const keyPair = await deriveKeyPair(signer)
        let encPublicKey
        try {
          encPublicKey = publicKeyToBytes32Hex(keyPair.publicKey)
        } finally {
          keyPair.privateKey.fill(0)
          keyPair.publicKey.fill(0)
        }

        stage = 'transaction'
        setSubmissionStage(stage)
        const tx = await registry.register(role, encPublicKey)
        await tx.wait()
      }

      const response = await fetch('http://localhost:3001/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cadastroPayload),
      })

      const result = await response.json()
      if (!response.ok) {
        const error = new Error(
          result.error || 'Não foi possível concluir o cadastro.',
        )
        error.code = 'API_ERROR'
        throw error
      }

      setMessage(
        selectedProfile === 'patient'
          ? 'Cadastro concluído e identidade registrada na blockchain.'
          : 'Cadastro concluído. A identidade profissional aguarda validação.',
      )
    } catch (error) {
      if (error.code === 'API_ERROR') {
        setMessage(error.message)
      } else if (error.code === 'WRONG_NETWORK') {
        setMessage('Conecte sua carteira à rede local Hardhat (chainId 31337).')
      } else if (isUserRejection(error)) {
        if (stage === 'signature') {
          setMessage('Você recusou a assinatura da derivação de chaves.')
        } else if (stage === 'transaction') {
          setMessage('Você recusou a transação de cadastro.')
        } else {
          setMessage('A solicitação à carteira foi recusada.')
        }
      } else {
        const contractError = getContractErrorName(error, registry?.interface)
        const contractErrorMessages = {
          AlreadyRegistered: 'Esta carteira já possui cadastro na blockchain.',
          InvalidRole: 'O perfil selecionado não é válido para o cadastro.',
          InvalidPublicKey: 'A chave pública de criptografia não é válida.',
        }
        setMessage(
          contractErrorMessages[contractError] ||
            'Não foi possível concluir o cadastro. Verifique os dados e tente novamente.',
        )
      }
    } finally {
      setIsSubmitting(false)
      setSubmissionStage('')
    }
  }

  return (
    <AuthLayout panelLabel="Cadastro">
      <form
        className="signup-form"
        key={selectedProfile}
        onSubmit={handleSubmit}
      >
        <ol className="signup-stepper" aria-label="Etapas do cadastro">
          <li className="is-complete">
            <span aria-hidden="true" className="signup-step-number">
              1
            </span>
            Perfil
          </li>
          <li aria-current="step" className="is-current">
            <span aria-hidden="true" className="signup-step-number">
              2
            </span>
            Dados
          </li>
          <li>
            <span aria-hidden="true" className="signup-step-number">
              3
            </span>
            Identidade
          </li>
        </ol>

        <header className="signup-heading">
          <h2>Criar conta</h2>
          <p>Informe seus dados para continuar o cadastro.</p>
        </header>

        <div className="signup-profiles" role="group" aria-label="Tipo de conta">
          {profiles.map(({ id, label }) => (
            <button
              aria-pressed={selectedProfile === id}
              className={
                selectedProfile === id
                  ? 'signup-profile is-selected'
                  : 'signup-profile'
              }
              key={id}
              onClick={() => {
                setSelectedProfile(id)
                setMessage('')
              }}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="signup-grid">
          <label className="signup-field signup-field--full" htmlFor="signup-name">
            <span>{profile.nameLabel}</span>
            <input
              autoComplete="name"
              id="signup-name"
              name="name"
              placeholder={
                selectedProfile === 'laboratory'
                  ? 'Nome da instituição'
                  : 'Seu nome completo'
              }
              required
            />
          </label>

          <label className="signup-field" htmlFor="signup-document">
            <span>{profile.documentLabel}</span>
            <input
              autoComplete="off"
              id="signup-document"
              inputMode="numeric"
              name="document"
              placeholder={profile.documentPlaceholder}
              required
            />
          </label>

          {selectedProfile === 'doctor' && (
            <label className="signup-field" htmlFor="signup-crm">
              <span>CRM</span>
              <input
                autoComplete="off"
                id="signup-crm"
                name="crm"
                placeholder="12345-UF"
                required
              />
            </label>
          )}

          {selectedProfile === 'doctor' && (
            <label
              className="signup-field signup-field--full"
              htmlFor="signup-specialty"
            >
              <span>Especialidade</span>
              <input
                autoComplete="off"
                id="signup-specialty"
                name="specialty"
                placeholder="Ex.: Cardiologia"
                required
              />
            </label>
          )}

          <label className="signup-field signup-field--full" htmlFor="signup-email">
            <span>E-mail</span>
            <input
              autoComplete="email"
              id="signup-email"
              name="email"
              placeholder="voce@email.com"
              required
              type="email"
            />
          </label>
        </div>

        <p className="signup-notice">
          {selectedProfile === 'doctor'
            ? 'Sua identidade digital será gerada na blockchain ao concluir. Credenciais profissionais passam por validação.'
            : 'A validação dos dados e a identidade digital serão realizadas nas próximas etapas.'}
        </p>

        <button className="signup-submit" type="submit" disabled={isSubmitting}>
          {submissionStage === 'signature'
            ? 'Aguardando assinatura...'
            : submissionStage === 'transaction'
              ? 'Aguardando confirmação da transação...'
              : isSubmitting
                ? 'Validando cadastro...'
                : 'Continuar'}
        </button>

        {message && (
          <p className="signup-message" role="status">
            {message}
          </p>
        )}

        <p className="signup-login">
          Já tem conta? <Link to="/login">Entrar</Link>
        </p>
      </form>
    </AuthLayout>
  )
}

export default SignupPage
