import { useCallback, useEffect, useState } from 'react'
import { BrowserProvider, Contract } from 'ethers'
import AdminLayout from '../components/AdminLayout.jsx'
import { getStoredSession } from '../services/auth.js'
import HealthRegistryArtifact from '../contracts/HealthRegistry.json'
import contractAddresses from '../contracts/addresses.json'
import './AdminPage.css'

function roleLabel(role) {
  return role === 'doctor' ? 'Médico' : 'Laboratório'
}

function documentLabel(user) {
  return user.role === 'doctor' ? `CPF ${user.cpf}` : `CNPJ ${user.cnpj}`
}

function AdminPage() {
  const [users, setUsers] = useState([])
  const [searchValue, setSearchValue] = useState('')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [validatingAddress, setValidatingAddress] = useState('')

  const loadPendingUsers = useCallback(async () => {
    setLoading(true)
    setMessage('')
    const session = getStoredSession()
    try {
      const response = await fetch('http://localhost:3001/api/users/pending', {
        headers: { Authorization: `Bearer ${session?.token || ''}` },
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || 'Não foi possível listar os cadastros pendentes.')
      }
      setUsers(result.users)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPendingUsers()
  }, [loadPendingUsers])

  async function validateUser(address) {
    setValidatingAddress(address)
    setMessage('')

    if (!window.ethereum) {
      setMessage('Instale ou habilite uma carteira Ethereum para continuar.')
      setValidatingAddress('')
      return
    }

    try {
      const provider = new BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const network = await provider.getNetwork()
      if (network.chainId !== BigInt(contractAddresses.chainId)) {
        throw new Error('Conecte sua carteira à rede local Hardhat (chainId 31337).')
      }

      const signer = await provider.getSigner()
      const signerAddress = (await signer.getAddress()).toLowerCase()
      const registry = new Contract(
        contractAddresses.HealthRegistry,
        HealthRegistryArtifact.abi,
        signer,
      )
      const owner = (await registry.owner()).toLowerCase()
      if (signerAddress !== owner) {
        throw new Error('Conecte a conta administradora do contrato.')
      }

      const tx = await registry.validate(address)
      await tx.wait()
      setMessage('Cadastro validado com sucesso.')
      await loadPendingUsers()
    } catch (error) {
      setMessage(error.shortMessage || error.message || 'Não foi possível validar o cadastro.')
    } finally {
      setValidatingAddress('')
    }
  }

  const filteredUsers = users.filter((user) =>
    [user.name, user.address, roleLabel(user.role), user.cnpj, user.cpf, user.crm, user.specialty]
      .filter(Boolean)
      .some((value) => value.toLowerCase().includes(searchValue.toLowerCase())),
  )

  return (
    <AdminLayout pageTitle="Validações pendentes">
      <header className="admin-page-heading">
        <div>
          <h1>Validações pendentes</h1>
          <p>Valide médicos e laboratórios cadastrados na aplicação.</p>
        </div>
      </header>

      <label className="admin-search">
        <span>Buscar cadastro</span>
        <input
          onChange={(event) => setSearchValue(event.target.value)}
          placeholder="Nome, endereço, perfil ou documento"
          type="search"
          value={searchValue}
        />
      </label>

      {message && <p className="admin-message" role="status">{message}</p>}

      <section className="admin-card" aria-labelledby="admin-pending-title">
        <div className="admin-card-heading">
          <h2 id="admin-pending-title">Profissionais aguardando validação</h2>
          <span>{users.length}</span>
        </div>

        {loading ? (
          <p className="admin-empty">Carregando cadastros...</p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Perfil</th>
                  <th>Nome</th>
                  <th>Documento</th>
                  <th>Carteira</th>
                  <th>Ação</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.address}>
                    <td><span className="admin-role">{roleLabel(user.role)}</span></td>
                    <td>
                      <strong>{user.name}</strong>
                      {user.specialty && <small>{user.specialty}</small>}
                      {user.crm && <small>CRM {user.crm}</small>}
                      <small>{user.email}</small>
                    </td>
                    <td>{documentLabel(user)}</td>
                    <td><code>{user.address}</code></td>
                    <td>
                      <button
                        className="admin-validate"
                        disabled={validatingAddress === user.address}
                        onClick={() => validateUser(user.address)}
                        type="button"
                      >
                        {validatingAddress === user.address ? 'Validando...' : 'Validar'}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td className="admin-empty" colSpan="5">
                      Nenhum cadastro pendente corresponde à busca.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AdminLayout>
  )
}

export default AdminPage
