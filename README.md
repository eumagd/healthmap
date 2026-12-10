# HealthMap

HealthMap é uma dApp acadêmica da disciplina Blockchain e Web 3.0 da UFAL para registrar e compartilhar históricos médicos com integridade, autoria e controle de acesso pelo paciente.

## Estado atual

O projeto possui uma implementação ponta a ponta nas três camadas:

- os contratos foram implantados e testados;
- login, cadastro, administração e autorização funcionam com MetaMask;
- documentos são cifrados no navegador e armazenados fora da blockchain;
- o backend valida grants, categorias, prazo, escopo e hashes;
- paciente, médico e laboratório possuem fluxos integrados;
- auditoria on-chain e logs de acesso da API estão disponíveis;
- correções médicas seguem o modelo append-only;
- modo claro, escuro e automático foram implementados no frontend.

Estado atual da verificação:

| Verificação | Resultado |
|---|---|
| Contratos Hardhat | 27 testes aprovados |
| Backend Node Test | 39 testes aprovados |
| Lint do frontend | Aprovado |
| Build de produção do frontend | Aprovado |
| Fluxo manual com MetaMask | Não concluído |
| Script de dados da demonstração | Implementado para as identidades on-chain |

O projeto está preparado para o MVP acadêmico, mas ainda exige o ensaio manual local completo e ajustes finais de documentação e apresentação.

## Recursos implementados

### Blockchain

- `HealthRegistry`
  - cadastro de paciente, médico e laboratório;
  - médico e laboratório iniciam como pendentes;
  - validação e suspensão pelo owner;
  - chave pública X25519 registrada por identidade.
- `MedicalRecords`
  - criação de exames, diagnósticos e prescrições;
  - laboratório limitado a exames;
  - médico limitado por autorização WRITE;
  - correção por novo registro;
  - registro original preservado e marcado como substituído;
  - nenhuma função de exclusão.
- `AccessGrants`
  - categorias por máscara;
  - permissões READ e WRITE;
  - validade limitada a 365 dias;
  - escopo opcional por `recordIds`;
  - revogação pelo paciente;
  - validação usando o estado da blockchain.
- `AuditLog`
  - eventos para registro, correção, grant, revogação e leitura;
  - somente os contratos autorizados podem registrar eventos;
  - integração com logs de acesso da API.

Os testes cobrem cadastro, duplicidade, autorização administrativa, revogação, expiração, escopo, permissões de escrita, correção append-only e proteção de escritores da auditoria.

### Backend

- API Express em ESM.
- ethers v6 para leitura da blockchain.
- Login por nonce e assinatura da carteira.
- JWT HS256 com validade de oito horas.
- Lista em memória de sessões ativas para logout e invalidação no reinício da API.
- Cadastro e validação administrativa.
- Busca de médicos validados.
- Upload de blobs cifrados como documentos pendentes.
- Confirmação somente após conferir o registro on-chain.
- Storage local substituível por interface.
- SQLite provisório para usuários, nonces, documentos, chaves embrulhadas e logs de acesso.
- Auditoria combinando eventos on-chain e tentativas de acesso da API.
- CORS limitado à origem do frontend.

A autenticação usa:

- `HEALTHMAP_JWT_SECRET` opcional;
- segredo aleatório por processo quando a variável não estiver configurada;
- mínimo de 32 bytes quando a variável estiver configurada.

### Frontend

- React 19 e Vite.
- React Router.
- MetaMask com ethers v6.
- Proteção de rotas por perfil e status on-chain.
- Login sem senha por assinatura.
- Cadastro com derivação X25519 no navegador.
- Painel administrativo.
- Painel e upload do laboratório.
- Busca real de médicos validados.
- Criação e revogação de grants.
- Compartilhamento das chaves embrulhadas para médicos.
- Histórico real do paciente.
- Auditoria real do paciente.
- Exportação da auditoria em CSV.
- Consulta decifrada pelo médico.
- Inserção de diagnósticos e prescrições.
- Correção append-only pelo médico.
- Tema claro, escuro e sistema.

Os mocks clínicos foram removidos da pasta `frontend/src/data/`. As telas integradas ao backend agora usam contrato, API e storage.

## Criptografia

A implementação usa envelope encryption:

1. Uma DEK AES-256-GCM aleatória é criada para cada documento.
2. O IV é aleatório e possui 12 bytes.
3. O blob armazenado contém versão, IV, ciphertext e tag.
4. Metadados clínicos são colocados no cabeçalho cifrado do blob.
5. O hash armazenado on-chain é SHA-256 do blob cifrado completo.
6. O par X25519 é derivado de uma assinatura específica no navegador.
7. A DEK é embrulhada para o paciente no upload.
8. O paciente desembrulha a DEK e reembrulha para o médico autorizado.
9. O backend devolve o blob e a chave somente após validar o grant.
10. O frontend verifica novamente o hash antes da decifragem.

Detalhes, formato do blob e AAD estão em [docs/crypto.md](docs/crypto.md).

## Arquitetura

```text
MetaMask / Browser
  ├── React + Vite
  ├── ethers v6
  ├── Web Crypto AES-GCM
  └── X25519 / HKDF
        │
        ├── transações on-chain ──────── Hardhat / contratos
        │
        └── API autenticada ───────────── Express
                                           ├── SQLite provisório
                                           ├── Storage local provisório
                                           └── leitura da blockchain
```

## Principais rotas

### Frontend

| Perfil | Rota | Finalidade |
|---|---|---|
| Público | `/login` | Login por carteira |
| Público | `/cadastro` | Cadastro por perfil |
| Admin | `/admin` | Validar profissionais |
| Laboratório | `/laboratorio` | Painel de documentos |
| Laboratório | `/laboratorio/exames/novo` | Inserir exame |
| Médico | `/medico` | Pacientes autorizados |
| Médico | `/medico/pacientes/:patientId` | Histórico autorizado |
| Médico | `/medico/pacientes/:patientId/registro/novo` | Novo diagnóstico ou prescrição |
| Médico | `/medico/pacientes/:patientId/registro/:recordId/correcao` | Correção append-only |
| Paciente | `/paciente` | Painel |
| Paciente | `/paciente/historico` | Histórico |
| Paciente | `/paciente/historico/:recordId` | Detalhe decifrado |
| Paciente | `/paciente/autorizacoes` | Revogar ou consultar autorizações |
| Paciente | `/paciente/compartilhar` | Conceder acesso |
| Paciente | `/paciente/auditoria` | Auditoria |

### API

| Método | Rota | Finalidade |
|---|---|---|
| GET | `/api/health` | Estado da API |
| POST | `/api/auth/nonce` | Criar nonce |
| POST | `/api/auth/verify` | Verificar assinatura e emitir sessão/JWT |
| GET | `/api/auth/me` | Obter perfil autenticado |
| POST | `/api/auth/logout` | Encerrar sessão |
| POST | `/api/users/nonce` | Criar nonce para provar controle da carteira no cadastro |
| POST | `/api/users/validate` | Pré-validar cadastro |
| POST | `/api/users` | Persistir dados cadastrais após verificar assinatura |
| GET | `/api/users/search?q=` | Buscar médicos validados |
| GET | `/api/users/pending` | Listar profissionais pendentes |
| GET | `/api/users/:address` | Consultar perfil autorizado |
| POST | `/api/documents` | Upload cifrado |
| POST | `/api/documents/:id/confirm` | Confirmar documento com `recordId` e chave embrulhada |
| GET | `/api/documents` | Listar documentos confirmados do laboratório |
| GET | `/api/documents/:recordId/key` | Obter chave embrulhada |
| GET | `/api/documents/:recordId/blob` | Obter blob cifrado |
| POST | `/api/documents/:recordId/share` | Compartilhar chave embrulhada com grant |
| GET | `/api/audit/:patient` | Consultar auditoria |

## Banco SQLite

Tabelas em [backend/src/db/schema.sql](backend/src/db/schema.sql):

- `users`
- `nonces`
- `documents`
- `wrapped_keys`
- `access_logs`

O SQLite é provisório e não deve ser tratado como fonte da verdade das permissões. Permissões, status de identidade e registros médicos são lidos da blockchain.

As tentativas de leitura de documentos identificados são registradas em `access_logs`, inclusive leituras do próprio paciente. Esse log SQLite é a fonte de auditoria para acessos da API; o contrato `AuditLog` registra eventos on-chain de registros e autorizações, não cada leitura HTTP.

Nenhum dado clínico em claro é armazenado no SQLite. O banco guarda metadados técnicos, endereços, categoria, hash, referência de storage e chaves embrulhadas.

## Estrutura

```text
chain/
  contracts/
  scripts/
  test/
backend/
  src/
    chain/
    db/
    storage/
    app.js
frontend/
  src/
    components/
    contracts/
    pages/
    services/
    styles/
docs/
```

## Requisitos

- Node.js LTS.
- npm.
- MetaMask.
- PowerShell no Windows.
- Hardhat 2.
- Rede local `chainId 31337`.

## Instalação e execução local

### 1. Instalar dependências

```powershell
npm run install:all
```

### 2. Compilar contratos

```powershell
npm run chain:compile
```

### 3. Iniciar o nó Hardhat

Em um terminal:

```powershell
npm run chain:node
```

### 4. Implantar contratos

Em outro terminal:

```powershell
npm run chain:deploy
```

O deploy atualiza:

- `frontend/src/contracts/`
- `backend/src/chain/`

Ao reiniciar o nó Hardhat, o estado da blockchain é perdido. Os contratos devem ser implantados novamente.

### 5. Iniciar backend e frontend

```powershell
npm run backend:dev
npm run front:dev
```

O atalho abaixo inicia nó, backend e frontend em paralelo, mas não executa deploy:

```powershell
npm run dev
```

Portas padrão:

| Serviço | Porta |
|---|---:|
| Hardhat | 8545 |
| Backend | 3001 |
| Frontend | 5173 |

O backend aceita a origem configurada em `FRONTEND_ORIGIN`, cujo padrão é `http://localhost:5173`.

### 6. Cadastrar os personagens da demonstração

No frontend, faça o cadastro de cada carteira pela tela `/cadastro`, uma por vez:

- conta Hardhat #1: João, paciente;
- conta Hardhat #2: Ana Souza, médica;
- conta Hardhat #3: laboratório.

Esse cadastro assina a derivação da chave criptográfica e registra a chave pública correspondente à carteira. Em seguida, com a conta admin (#0), execute:

```powershell
npm run chain:seed
```

O seed verifica os papéis e as chaves dessas identidades e valida Ana e o laboratório; não cadastra contas nem consome o nonce das carteiras de paciente/laboratório. O cadastro off-chain (nome, CPF/CNPJ, CRM, especialidade e e-mail) também é feito pela aplicação.

Ao reiniciar o nó, o estado local da chain é perdido. Limpe o SQLite de desenvolvimento, repita `npm run chain:deploy`, cadastre novamente os personagens pela aplicação e execute o seed.

Opcional no PowerShell:

```powershell
$env:HEALTHMAP_JWT_SECRET = "substitua-por-uma-chave-de-pelo-menos-32-bytes"
$env:PORT = "3001"
$env:FRONTEND_ORIGIN = "http://localhost:5173"
npm run backend:dev
```

## Scripts

| Comando | Finalidade |
|---|---|
| `npm run install:all` | Instala dependências das três camadas |
| `npm run dev` | Inicia nó, backend e frontend |
| `npm run chain:compile` | Compila contratos |
| `npm run chain:node` | Inicia o nó local |
| `npm run chain:deploy` | Implanta contratos e exporta artefatos |
| `npm run chain:seed` | Verifica os personagens e valida Ana e o laboratório |
| `npm run chain:test` | Executa testes Solidity |
| `npm run backend:test` | Executa testes da API |
| `npm run front:lint` | Executa lint |
| `npm run front:build` | Gera build do frontend |
| `npm test` | Executa todas as verificações disponíveis |

## Validação

Comandos individuais:

```powershell
npm run chain:test
npm run backend:test
npm run front:lint
npm run front:build
```

Resultados da última verificação:

- `chain`: 27 testes aprovados;
- `backend`: 39 testes aprovados;
- `frontend`: lint aprovado;
- `frontend`: build aprovado;
- build informa apenas um aviso de tamanho do bundle principal.

## Andamento por Dia

### Dia 1 — estrutura e protótipo

Concluído:

- ambiente Hardhat;
- rede local;
- estrutura dos contratos;
- protótipo React;
- deploy e exportação de artefatos.

### Dia 2 — cadastro e registro

Concluído:

- `HealthRegistry`;
- `MedicalRecords`;
- login por assinatura;
- cadastro por perfil;
- derivação X25519;
- administração inicial;
- persistência cadastral no SQLite.

### Dia 3 — acesso e upload

Concluído:

- `AccessGrants`;
- upload cifrado;
- storage local;
- confirmação on-chain;
- painel real do laboratório;
- listagem de documentos confirmados;
- embrulhamento inicial da DEK;
- permissões WRITE do médico.

### Dia 4 — API e autorização

Concluído:

- JWT HS256;
- nonce e sessão;
- busca de médicos;
- criação e revogação de grants;
- escopo por documento;
- leitura protegida por grant;
- compartilhamento de chaves;
- escrita médica;
- correção append-only pela interface;
- validação por categoria, prazo e revogação.

### Dia 5 — auditoria e fluxo ponta a ponta

Concluído:

- `AuditLog`;
- `access_logs`;
- endpoint de auditoria;
- interface real de auditoria;
- exportação da auditoria em CSV;
- histórico real do paciente;
- painel real do laboratório;
- detalhe decifrado do registro;
- revogação pela interface;
- fluxo médico integrado.
- script `chain/scripts/seed.js` para verificar e validar as identidades da demonstração;
- teste automatizado do fluxo ponta a ponta lab/paciente/médica/revogação/correção.

### Dia 6 — segurança e demo

Concluído no estado atual:

- modo claro/escuro;
- validações de segurança;
- documentação técnica da criptografia;
- revisão final de interface;
- exportação da auditoria.
- prova de controle da carteira no cadastro com nonce assinado e de uso único;
- auditoria de leituras permitidas e negadas da API, incluindo leituras do paciente;
- revisão de segurança e LGPD do código, com correções para cadastro e registros de acesso;
- teste automatizado que confirma a negação de leituras após revogação;
- regressão técnica completa: contratos, backend, lint e build do frontend.

Ainda pendente (atividades manuais de demo/apresentação):

- roteiro final da demo;
- ensaio manual completo com MetaMask;
- validação manual da revogação seguida de acesso negado.
- preparação da apresentação.

## Pendências técnicas

- Ensaiar manualmente o fluxo completo com as três identidades no MetaMask.
- Executar teste automatizado de interface ponta a ponta no navegador.
- Completar o roteiro da demonstração e a documentação final do fluxo.
- Avaliar IPFS como adaptador opcional; a implementação atual é disco local.
- Preparar substituição futura de SQLite e storage em disco.

## Limitações provisórias

- SQLite e armazenamento em disco local são provisórios.
- A lista de sessões JWT em memória é provisória.
- Reiniciar o backend invalida todas as sessões ativas.
- Reiniciar o nó Hardhat perde contratos e dados da chain.
- O segredo JWT aleatório é regenerado ao reiniciar sem `HEALTHMAP_JWT_SECRET`.
- Não existe recuperação da chave privada de criptografia.
- Perder a carteira significa perder acesso aos documentos cifrados.
- Revogar um grant não remove conteúdo já baixado e decifrado.
- Documentos novos exigem novo compartilhamento de chave.
- Remover o blob off-chain não apaga o registro ou hash on-chain.
- Dados on-chain são legíveis por nós da rede, apesar de não conterem PII ou texto clínico.
- A validação administrativa de CRM e CNPJ é simulada.
- No MVP não há Sepolia, IPFS padrão, recuperação de chave, indexador externo ou escalabilidade.

## Segurança

- Nenhum dado pessoal ou clínico em claro é salvo on-chain.
- Hash de CPF não é usado.
- Private keys e DEKs não são persistidas.
- Assinatura de derivação é separada da assinatura de login.
- Não é usado `tx.origin`.
- Escritas seguem `msg.sender` e validações de papel/status.
- Backups, logs e banco não devem conter texto clínico em claro.
- Segredos, SQLite e blobs locais devem permanecer fora do Git.
