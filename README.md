# HealthMap

Aplicação acadêmica baseada em blockchain para registrar e gerenciar históricos médicos. A proposta é preservar a integridade dos registros e permitir que pacientes controlem o compartilhamento de suas informações com profissionais autorizados.

> **Estado atual:** O cadastro e o login por carteira estão integrados ao backend e ao `HealthRegistry`. Os contratos de registros médicos com hash estão implementados. As demais áreas ainda contêm dados demonstrativos até serem integradas aos serviços posteriores.

## Situação por camada

### Chain

- Projeto Hardhat 2 em `chain/`, CommonJS, Solidity `0.8.20`, rede local com chainId `31337`.
- Contratos presentes: `HealthRegistry`, `MedicalRecords`, `AccessGrants` e `AuditLog`.
- `HealthRegistry` implementa cadastro, consulta, validação e suspensão de identidades por perfil.
- `MedicalRecords` implementa registros com hash, autoria, data, rastreabilidade e correções. Laboratórios só registram exames; médicos precisam de uma concessão ativa com permissão `WRITE` para inserir ou corrigir diagnósticos e prescrições.
- `AccessGrants` implementa concessões por categoria e permissão, com escopo opcional por registro, expiração e revogação pelo paciente.
- O deploy conecta `MedicalRecords` ao contrato `AccessGrants`; essa configuração só pode ser feita pelo owner do `HealthRegistry` e uma única vez.
- Cada concessão recebe um `grantId` único usado como referência de autorização. Por ser dado on-chain público, ele não é um segredo nem substitui um token bearer criptográfico.
- `AuditLog` é apenas um esqueleto: a configuração de escritores ainda não está integrada ao deploy.
- O script `chain/scripts/deploy.js` implanta os quatro contratos e exporta artefatos e `addresses.json` para `frontend/src/contracts/` e `backend/src/chain/`.
- A suíte da chain testa o fluxo de identidades e registros médicos básicos.

Esses contratos são apenas para desenvolvimento local. Não use os esqueletos como sistema médico ou em uma rede pública.

### Backend

A API mínima de cadastro está em `backend/src/`. Ela usa Express, SQLite e ethers para validar a identidade registrada no `HealthRegistry`.

Inicie a API em outro terminal:

```powershell
npm --prefix backend install
npm run backend:start
```

A API ficará disponível em `http://localhost:3001`. O cadastro valida os dados em `POST /api/users/validate`, registra o usuário em `POST /api/users` e consulta por `GET /api/users/:address`.

O arquivo SQLite é criado em `backend/src/db/healthmap.sqlite`. Ele está ignorado pelo Git.

### Autenticação por carteira

O login usa nonce e assinatura EIP-191:

1. `POST /api/auth/nonce` recebe o endereço da carteira.
2. `POST /api/auth/verify` recebe endereço, perfil, nonce e assinatura.
3. `GET /api/auth/me` exige `Authorization: Bearer <token>` e revalida o estado/perfil na blockchain.
4. `POST /api/auth/logout` encerra a sessão autenticada.

Uma nonce expira em 10 minutos e não pode ser reutilizada. A sessão expira em 8 horas.
Nonces expiradas ou já utilizadas são removidas quando uma nova autenticação é iniciada.

### Interface de autenticação

O login solicita o endereço da carteira, gera uma nonce no backend e pede a assinatura da mensagem ao usuário. Após a verificação, a interface salva a sessão e redireciona para a área correspondente:

- `patient` → `/paciente`
- `doctor` → `/medico`
- `lab` → `/laboratorio`

As rotas protegidas impedem que uma sessão use uma área exclusiva de outro perfil.

### Frontend

O diretório `frontend/` contém a aplicação React/Vite com as telas de paciente, médico e laboratório. Os dados e ações que dependem de persistência ainda são demonstrativos e não estão conectados à blockchain ou a uma API. `frontend/src/contracts/` contém somente os artefatos exportados pelo deploy.

## Requisitos

- Node.js LTS e npm.
- PowerShell no Windows (os comandos abaixo também podem ser adaptados para outros terminais).

## Instalação e execução local

Execute os comandos a partir da raiz do repositório.

### 1. Instalar dependências e compilar contratos

```powershell
npm run install:all
npm run chain:compile
```

Uma saída `Nothing to compile` também é normal: significa que os contratos já estão compilados e não mudaram.

### 2. Iniciar a blockchain local

Em um terminal, execute na raiz:

```powershell
npm run chain:node
```

Mantenha esse terminal aberto. O nó Hardhat escuta em `http://127.0.0.1:8545`.

Se aparecer `EADDRINUSE` para a porta `8545`, já existe um processo usando essa porta — possivelmente outro nó Hardhat. Não inicie um segundo; use o que já está ativo ou pare o processo antigo com `Ctrl+C` no terminal correspondente.

### 3. Implantar os contratos

Com o nó ativo, abra outro terminal na raiz e execute:

```powershell
npm run chain:deploy
```

O resultado deve listar os endereços dos quatro contratos e `chainId: 31337`. O deploy gera/atualiza os arquivos em:

- `frontend/src/contracts/`
- `backend/src/chain/`

Esses endereços são válidos apenas para o estado atual do nó local. Ao reiniciar o nó Hardhat, o estado da blockchain é apagado; execute o deploy novamente para obter novos endereços.

### 4. Conferir a RPC

No PowerShell, com o nó ativo:

```powershell
curl.exe -X POST http://127.0.0.1:8545 -H "Content-Type: application/json" --data '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}'
```

Resposta esperada:

```json
{"jsonrpc":"2.0","id":1,"result":"0x7a69"}
```

`0x7a69` corresponde ao chainId `31337`. A URL da RPC não é uma página web: abrir `http://127.0.0.1:8545` no navegador não exibe uma interface. Para conectar uma carteira local, use RPC `http://127.0.0.1:8545` e chainId `31337`.

### Iniciar backend e frontend

Após o deploy, inicie o backend em um terminal:

```powershell
npm run backend:start
```

Inicie o frontend em outro terminal:

```powershell
npm --prefix frontend install
npm --prefix frontend run dev
```

Para validar as alterações do frontend, use `npm --prefix frontend run lint` e `npm --prefix frontend run build`.

### Executar testes e verificações

Na raiz do repositório:

```powershell
npm test
```

Esse comando executa os testes da chain e backend, além do lint e build do frontend. O teste integrado real também foi verificado com uma carteira local na Hardhat network após o deploy.

## Comandos disponíveis

Execute os comandos da tabela na raiz do repositório:


| Comando | Ação |
|---|---|
| `npm run chain:compile` | Compila os contratos |
| `npm run chain:node` | Inicia o nó local Hardhat |
| `npm run chain:deploy` | Implanta contratos e exporta artefatos |
| `npm run backend:start` | Inicia a API |
| `npm run front:dev` | Inicia o frontend |
| `npm test` | Executa testes da chain/backend, lint e build |

## Próximos passos previstos

1. Integrar os contratos de registros e concessões à API e às telas de compartilhamento, autorização e histórico.
2. Integrar auditoria dos registros e acessos.
3. Implementar armazenamento criptografado de documentos e conectá-lo às telas.

