import { useState } from 'react'
import { BrowserProvider } from 'ethers'
import { Link, useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import { storeSession } from '../services/auth.js'
import './LoginPage.css'

const profiles = [
  { id: 'patient', label: 'Paciente' },
  { id: 'laboratory', label: 'Laboratório' },
  { id: 'doctor', label: 'Médico' },
  { id: 'admin', label: 'Admin' },
]

function LoginPage() {
  const [selectedProfile, setSelectedProfile] = useState('patient')
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [remember, setRemember] = useState(false)
  const [walletAddress, setWalletAddress] = useState('')
  const navigate = useNavigate()

  async function handleSubmit(event) {
    event.preventDefault()
    setMessage('')
    setIsSubmitting(true)

    if (!window.ethereum) {
      setMessage('Instale ou habilite uma carteira Ethereum para continuar.')
      setIsSubmitting(false)
      return
    }

    try {
      const provider = new BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const signer = await provider.getSigner()
      const address = (await signer.getAddress()).toLowerCase()
      setWalletAddress(address)

      const nonceResponse = await fetch('http://localhost:3001/api/auth/nonce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      })
      const nonceData = await nonceResponse.json()
      if (!nonceResponse.ok) {
        throw new Error(nonceData.error || 'Não foi possível iniciar o login.')
      }

      const signature = await signer.signMessage(nonceData.message)
      const role = selectedProfile === 'laboratory' ? 'lab' : selectedProfile
      const verifyResponse = await fetch('http://localhost:3001/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address,
          nonce: nonceData.nonce,
          signature,
          role,
        }),
      })
      const session = await verifyResponse.json()
      if (!verifyResponse.ok) {
        throw new Error(session.error || 'Não foi possível autenticar.')
      }

      storeSession(session, remember)
      setMessage(`Bem-vindo(a), ${session.name}.`)

      const destinations = {
        patient: '/paciente',
        doctor: '/medico',
        lab: '/laboratorio',
        admin: '/admin',
      }
      navigate(destinations[session.role], { replace: true })
    } catch (error) {
      setMessage(error.shortMessage || error.message || 'Não foi possível entrar.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout panelLabel="Entrar">
      <form className="login-form" onSubmit={handleSubmit}>
        <div>
          <h2 id="login-title">Entrar</h2>
          <p className="login-intro">Acesse sua conta HealthMap.</p>
        </div>

        <div className="profile-tabs" role="group" aria-label="Perfil">
          {profiles.map((profile) => (
            <button
              aria-pressed={selectedProfile === profile.id}
              className={
                selectedProfile === profile.id
                  ? 'profile-tab is-active'
                  : 'profile-tab'
              }
              key={profile.id}
              onClick={() => {
                setSelectedProfile(profile.id)
                setMessage('')
              }}
              type="button"
            >
              {profile.label}
            </button>
          ))}
        </div>

        <div className="login-wallet">
          <span>Autenticação por carteira</span>
          <p>
            {walletAddress
              ? `Carteira conectada: ${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
              : 'Conecte sua carteira Ethereum. Você precisará assinar uma mensagem segura.'}
          </p>
        </div>

        <div className="login-options">
          <label className="remember-option" htmlFor="remember-session">
            <input
              checked={remember}
              id="remember-session"
              name="remember-session"
              onChange={(event) => setRemember(event.target.checked)}
              type="checkbox"
            />
            <span>Manter conectado</span>
          </label>
        </div>

        <button className="login-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Autenticando...' : 'Entrar com carteira'}
        </button>

        {message && (
          <p className="login-message" role="status">
            {message}
          </p>
        )}

        <p className="signup-prompt">
          Ainda não tem conta?{' '}
          <Link className="text-action signup-action" to="/cadastro">
            Criar conta
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}

export default LoginPage
