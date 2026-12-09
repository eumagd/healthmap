import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import { loadPhysicianWorkspace } from '../services/physicianRecords.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PhysicianPatientHistoryPage.css'

function PhysicianPatientHistoryPage() {
  const { patientId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [patient, setPatient] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [pageError, setPageError] = useState('')

  useEffect(() => {
    let isCurrent = true
    setIsLoading(true)
    setPageError('')
    setPatient(null)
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

  const authorizedRecords = patient?.records || []
  const visibleRecords = authorizedRecords.filter((record) =>
    matchesSearch(
      searchValue,
      record.date,
      record.description,
      record.author,
    ),
  )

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
                    <td>
                      <span
                        aria-disabled="true"
                        className="physician-view-record is-disabled"
                        title="A consulta do arquivo depende da integração de compartilhamento de chaves."
                      >
                        Conteúdo cifrado
                      </span>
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
            A autorização on-chain permite consultar os metadados acima. A
            abertura do conteúdo clínico cifrado ainda depende do compartilhamento
            seguro da chave do documento.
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
    </PhysicianLayout>
  )
}

export default PhysicianPatientHistoryPage
