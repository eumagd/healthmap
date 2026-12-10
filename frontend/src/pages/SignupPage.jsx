import { useState } from 'react'
import { BrowserProvider, Contract, getBytes } from 'ethers'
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

function bytesMatch(left, right) {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

function isValidCpf(value) {
  const digits = value.replace(/\D/g, '')
  if (!/^\d{11}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false

  for (const length of [9, 10]) {
    let sum = 0
    for (let index = 0; index < length; index += 1) {
      sum += Number(digits[index]) * (length + 1 - index)
    }
    const remainder = (sum * 10) % 11
    const checkDigit = remainder === 10 ? 0 : remainder
    if (checkDigit !== Number(digits[length])) return false
  }

  return true
}

function isValidCnpj(value) {
  const digits = value.replace(/\D/g, '')
  if (!/^\d{14}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false

  const weights = [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  ]

  for (const weightSet of weights) {
    const total = digits
      .slice(0, weightSet.length)
      .split('')
      .reduce(
        (sum, digit, index) => sum + Number(digit) * weightSet[index],
        0,
      )
    const remainder = total % 11
    const checkDigit = remainder < 2 ? 0 : 11 - remainder
    if (checkDigit !== Number(digits[weightSet.length])) return false
  }

  return true
}

const profiles = [
  {
    id: 'patient',
    label: 'Paciente',
    description:
      'Titular do histórico, controla quem pode acessar suas informações de saúde.',
  },
  {
    id: 'laboratory',
    label: 'Laboratório',
    description: 'Instituição que cadastra exames para seus pacientes.',
  },
  {
    id: 'doctor',
    label: 'Médico',
    description:
      'Profissional que consulta registros autorizados e inclui diagnósticos e prescrições.',
  },
]

function SignupPage() {
  const [selectedProfile, setSelectedProfile] = useState('')
  const [formValues, setFormValues] = useState({
    name: '',
    email: '',
    document: '',
    crm: '',
    specialty: '',
  })
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submissionStage, setSubmissionStage] = useState('')
  const profile = profiles.find(({ id }) => id === selectedProfile)
  const isDocumentValid =
    selectedProfile === 'laboratory'
      ? isValidCnpj(formValues.document)
      : isValidCpf(formValues.document)
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    formValues.email.trim(),
  )
  const profileFields = [
    formValues.name,
    formValues.email,
    formValues.document,
    ...(selectedProfile === 'doctor'
      ? [formValues.crm, formValues.specialty]
      : []),
  ]
  const isFormValid =
    Boolean(profile) &&
    profileFields.every((value) => value.trim()) &&
    isDocumentValid &&
    isEmailValid

  function updateFormValue(event) {
    const { name, value } = event.target
    setFormValues((currentValues) => ({ ...currentValues, [name]: value }))
  }

  function selectProfile(id) {
    setSelectedProfile(id)
    setFormValues((currentValues) => ({
      name: currentValues.name,
      email: currentValues.email,
      document: '',
      crm: '',
      specialty: '',
    }))
    setMessage('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!isFormValid) return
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

      stage = 'signature'
      setSubmissionStage(stage)
      const keyPair = await deriveKeyPair(signer)
      let chainPublicKey
      try {
        const identity = await registry.getIdentity(address)
        if (identity.registeredAt !== 0n && Number(identity.role) !== role) {
          throw new Error(
            'Esta carteira já está cadastrada com outro perfil. Use a carteira correspondente ou uma nova.',
          )
        }

        if (identity.registeredAt === 0n) {
          stage = 'transaction'
          setSubmissionStage(stage)
          const tx = await registry.register(
            role,
            publicKeyToBytes32Hex(keyPair.publicKey),
          )
          const receipt = await tx.wait()
          if (!receipt || receipt.status !== 1) {
            throw new Error('A transação de cadastro não foi confirmada na blockchain.')
          }
        }

        const registeredIdentity = await registry.getIdentity(address)
        chainPublicKey = getBytes(registeredIdentity.encPublicKey)
        if (
          registeredIdentity.registeredAt === 0n ||
          Number(registeredIdentity.role) !== role ||
          !bytesMatch(keyPair.publicKey, chainPublicKey)
        ) {
          throw new Error(
            'A identidade desta carteira foi criada com outra chave de criptografia. Na rede local, reinicie o nó e faça o cadastro novamente pela aplicação.',
          )
        }
      } finally {
        keyPair.privateKey.fill(0)
        keyPair.publicKey.fill(0)
        chainPublicKey?.fill(0)
      }

      const nonceResponse = await fetch('http://localhost:3001/api/users/nonce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: cadastroPayload.address,
          role: cadastroPayload.role,
        }),
      })
      const nonceData = await nonceResponse.json()
      if (!nonceResponse.ok) {
        const error = new Error(
          nonceData.error || 'Não foi possível iniciar a assinatura do cadastro.',
        )
        error.code = 'API_ERROR'
        throw error
      }

      const registrationSignature = await signer.signMessage(nonceData.message)
      const response = await fetch('http://localhost:3001/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...cadastroPayload,
          nonce: nonceData.nonce,
          signature: registrationSignature,
        }),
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
          setMessage('Você recusou uma assinatura necessária ao cadastro.')
        } else if (stage === 'transaction') {
          setMessage('Você recusou a transação de cadastro.')
        } else {
          setMessage('A solicitação à carteira foi recusada.')
        }
      } else {
        if (
          error?.code === 'NONCE_EXPIRED' ||
          /nonce (too low|has already been used)|already known/i.test(error?.message || '')
        ) {
          setMessage(
            'A carteira informou um nonce desatualizado. Sincronize a conta local da MetaMask com a rede Hardhat e tente novamente.',
          )
          return
        }
        if (error?.message?.startsWith('Esta carteira já está cadastrada')) {
          setMessage(error.message)
          return
        }
        if (error?.message?.startsWith('A identidade desta carteira')) {
          setMessage(error.message)
          return
        }
        if (error?.message?.startsWith('A transação de cadastro')) {
          setMessage(error.message)
          return
        }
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
        onSubmit={handleSubmit}
      >
        <header className="signup-heading">
          <h2>Criar conta</h2>
          <p>Escolha seu perfil para iniciar o cadastro.</p>
        </header>

        <div
          aria-labelledby="signup-profile-label"
          className="signup-profiles"
          role="radiogroup"
        >
          <p className="signup-profile-label" id="signup-profile-label">
            Qual perfil descreve você?
          </p>
          {profiles.map(({ id, label, description }) => (
            <label
              className={
                selectedProfile === id
                  ? 'signup-profile is-selected'
                  : 'signup-profile'
              }
              key={id}
            >
              <input
                checked={selectedProfile === id}
                name="profile"
                onChange={() => selectProfile(id)}
                required
                type="radio"
                value={id}
                disabled={isSubmitting}
              />
              <span className="signup-profile-copy">
                <span className="signup-profile-name">{label}</span>
                <span className="signup-profile-description">{description}</span>
              </span>
            </label>
          ))}
        </div>

        {profile && (
          <>
            <div className="signup-grid">
              <label className="signup-field signup-field--full" htmlFor="signup-name">
                <span>
                  {selectedProfile === 'laboratory'
                    ? 'Nome do laboratório'
                    : 'Nome completo'}
                </span>
                <input
                  autoComplete="name"
                  id="signup-name"
                  name="name"
                  onChange={updateFormValue}
                  placeholder={
                    selectedProfile === 'laboratory'
                      ? 'Nome do laboratório'
                      : 'Seu nome completo'
                  }
                  required
                  value={formValues.name}
                />
              </label>

              <label className="signup-field" htmlFor="signup-document">
                <span>{selectedProfile === 'laboratory' ? 'CNPJ' : 'CPF'}</span>
                <input
                  autoComplete="off"
                  id="signup-document"
                  inputMode="numeric"
                  name="document"
                  onChange={updateFormValue}
                  placeholder={
                    selectedProfile === 'laboratory'
                      ? '00.000.000/0000-00'
                      : '000.000.000-00'
                  }
                  required
                  value={formValues.document}
                />
              </label>

              {selectedProfile === 'doctor' && (
                <label className="signup-field" htmlFor="signup-crm">
                  <span>CRM</span>
                  <input
                    autoComplete="off"
                    id="signup-crm"
                    name="crm"
                    onChange={updateFormValue}
                    placeholder="12345-UF"
                    required
                    value={formValues.crm}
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
                    onChange={updateFormValue}
                    placeholder="Ex.: Cardiologia"
                    required
                    value={formValues.specialty}
                  />
                </label>
              )}

              <label className="signup-field signup-field--full" htmlFor="signup-email">
                <span>E-mail</span>
                <input
                  autoComplete="email"
                  id="signup-email"
                  name="email"
                  onChange={updateFormValue}
                  placeholder="voce@email.com"
                  required
                  type="email"
                  value={formValues.email}
                />
              </label>
            </div>

            <p className="signup-notice">
              Sua identidade digital será gerada na blockchain ao concluir.
              {selectedProfile !== 'patient' &&
                ' Credenciais profissionais passam por validação.'}
            </p>
          </>
        )}

        <button
          className="signup-submit"
          type="submit"
          disabled={!isFormValid || isSubmitting}
        >
          {submissionStage === 'signature'
            ? 'Aguardando assinatura...'
            : submissionStage === 'transaction'
              ? 'Aguardando confirmação da transação...'
              : isSubmitting
                ? 'Validando cadastro...'
                : 'Concluir cadastro'}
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
