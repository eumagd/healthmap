import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import './SignupPage.css'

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
  const profile = profiles.find(({ id }) => id === selectedProfile)

  function handleSubmit(event) {
    event.preventDefault()
    setMessage(
      'A validação dos dados e a criação da conta serão concluídas em uma próxima etapa.',
    )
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

        <button className="signup-submit" type="submit">
          Continuar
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
