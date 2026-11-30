import { useState } from 'react'
import PatientLayout from '../components/PatientLayout.jsx'
import patientAuthorizations from '../data/patientAuthorizations.js'
import matchesSearch from '../utils/matchesSearch.js'
import './PatientAuthorizationsPage.css'

const authorizationStatuses = [
  { id: 'active', label: 'Ativas' },
  { id: 'expired', label: 'Expiradas' },
  { id: 'revoked', label: 'Revogadas' },
]

function PatientAuthorizationsPage() {
  const [searchValue, setSearchValue] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedStatus, setSelectedStatus] = useState('active')

  const statusCounts = authorizationStatuses.reduce((counts, { id }) => {
    counts[id] = patientAuthorizations.filter(
      (authorization) => authorization.status === id,
    ).length
    return counts
  }, {})

  const visibleAuthorizations = patientAuthorizations.filter(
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
                      <button
                        className="patient-revoke"
                        onClick={() =>
                          setNotice(
                            'A revogação efetiva será disponibilizada após a integração.',
                          )
                        }
                        type="button"
                      >
                        Revogar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {visibleAuthorizations.length === 0 && (
                <tr>
                  <td className="patient-empty-cell" colSpan="6">
                    Nenhuma autorização corresponde à busca.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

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
