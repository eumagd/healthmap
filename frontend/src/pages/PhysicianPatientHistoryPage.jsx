import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import PhysicianLayout from '../components/PhysicianLayout.jsx'
import patientRecords from '../data/patientRecords.js'
import physicianPatients from '../data/physicianPatients.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PhysicianPatientHistoryPage.css'

function PhysicianPatientHistoryPage() {
  const { patientId } = useParams()
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const patient = physicianPatients.find(({ id }) => id === patientId)
  const authorizedRecords = patient
    ? patientRecords.filter((record) => patient.recordIds.includes(record.id))
    : []
  const visibleRecords = authorizedRecords.filter((record) =>
    matchesSearch(
      searchValue,
      record.date,
      record.description,
      record.responsible,
      record.type,
    ),
  )

  if (!patient) {
    return (
      <PhysicianLayout
        notice={notice}
        onNotice={setNotice}
        onSearchChange={setSearchValue}
        pageTitle="Paciente não encontrado"
        searchValue={searchValue}
      >
        <section className="physician-card physician-patient-not-found">
          <h1>Paciente não encontrado</h1>
          <p>Não há acesso demonstrativo a este paciente.</p>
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
          <h1>{patient.name}</h1>
          <p>
            Identidade {patient.identity} · acesso via token
          </p>
        </div>
        <button
          className="physician-new-record"
          onClick={() =>
            setNotice(
              'A criação de registros clínicos será disponibilizada em uma próxima etapa.',
            )
          }
          type="button"
        >
          Novo registro
        </button>
      </div>

      <p className="physician-access-summary">
        <strong>Permissões ativas:</strong> {patient.permissionsSummary} ·
        restam {patient.expiresIn}. {patient.restrictedSummary}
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
                    <td>{record.responsible}</td>
                    <td>
                      <button
                        className="physician-view-record"
                        onClick={() =>
                          setNotice(
                            'A visualização do documento será disponibilizada após a integração.',
                          )
                        }
                        type="button"
                      >
                        Ver
                      </button>
                    </td>
                  </tr>
                ))}
                {visibleRecords.length === 0 && (
                  <tr>
                    <td className="physician-empty-cell" colSpan="4">
                      {authorizedRecords.length === 0
                        ? 'Nenhum registro demonstrativo está disponível para este paciente.'
                        : 'Nenhum registro autorizado corresponde à busca.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="physician-restricted-records">
            Histórico de cirurgias — sem permissão
          </p>
        </section>

        <div className="physician-access-details">
          <section
            aria-labelledby="access-token-title"
            className="physician-card physician-token-card"
          >
            <h2 id="access-token-title">Token de acesso</h2>
            <code>{patient.authorizationToken}</code>
            <p>
              Expira em {patient.authorizationExpiresAt} · revogável pelo
              paciente
            </p>
            <span className="physician-token-status">Ativo</span>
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
