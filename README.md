# HealthMap

Aplicação acadêmica baseada em blockchain para registrar e gerenciar históricos médicos. A proposta é preservar a integridade dos registros e permitir que pacientes controlem o compartilhamento de suas informações com profissionais autorizados.

> **Estado atual:** A chain local compila e implanta os quatro contratos-base. O backend ainda não tem API e o frontend ainda não tem aplicação executável. As telas existentes são protótipos HTML estáticos. Os contratos, exceto parte do `HealthRegistry`, ainda são esqueletos e não implementam o fluxo do produto.

## Situação por camada

### Chain

- Projeto Hardhat 2 em `chain/`, CommonJS, Solidity `0.8.20`, rede local com chainId `31337`.
- Contratos presentes: `HealthRegistry`, `MedicalRecords`, `AccessGrants` e `AuditLog`.
- `HealthRegistry` tem uma implementação inicial de cadastro, consulta, validação e suspensão.
- `MedicalRecords` e `AccessGrants` têm assinaturas/interfaces previstas, mas não têm lógica implementada.
- `AuditLog` é apenas um esqueleto: a configuração de escritores ainda não está integrada ao deploy.
- O script `chain/scripts/deploy.js` implanta os quatro contratos e exporta artefatos e `addresses.json` para `frontend/src/contracts/` e `backend/src/chain/`.
- Ainda não há testes de contrato.

Esses contratos são apenas para desenvolvimento local. Não use os esqueletos como sistema médico ou em uma rede pública.

### Backend

O diretório `backend/src/chain/` contém os artefatos exportados pela chain. Ainda não há servidor Express, rotas, serviços, banco SQLite, autenticação ou armazenamento de documentos. Portanto, **não há comando para iniciar uma API neste momento**.

### Frontend

O diretório `screens/` contém protótipos HTML estáticos das telas de paciente, médico e laboratório. Eles não estão ligados à blockchain nem a uma API. Ainda não há aplicação React/Vite executável. `frontend/src/contracts/` contém somente os artefatos exportados pelo deploy.

## Requisitos

- Node.js LTS e npm.
- PowerShell no Windows (os comandos abaixo também podem ser adaptados para outros terminais).

## Instalação e execução local

Execute os comandos a partir da pasta `healthmap/chain`.

### 1. Instalar dependências e compilar

```powershell
npm install
npm run compile
```

Uma saída `Nothing to compile` também é normal: significa que os contratos já estão compilados e não mudaram.

### 2. Iniciar a blockchain local

Em um terminal, execute:

```powershell
npm run node
```

Mantenha esse terminal aberto. O nó Hardhat escuta em `http://127.0.0.1:8545`.

Se aparecer `EADDRINUSE` para a porta `8545`, já existe um processo usando essa porta — possivelmente outro nó Hardhat. Não inicie um segundo; use o que já está ativo ou pare o processo antigo com `Ctrl+C` no terminal correspondente.

### 3. Implantar os contratos

Em **outro terminal**, entre novamente na pasta `healthmap/chain` e execute:

```powershell
npm run deploy:local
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

## Comandos disponíveis na chain

Na pasta `healthmap/chain`:

| Comando | Ação |
|---|---|
| `npm run compile` | Compila os contratos |
| `npm run node` | Inicia o nó local Hardhat |
| `npm run deploy:local` | Implanta contratos no nó local e exporta artefatos |
| `npm test` | Executa os testes Hardhat; ainda não há testes do projeto |

## Próximos passos previstos

1. Completar e testar os contratos, começando por cadastro e registros médicos.
2. Criar a API Express, o SQLite e os serviços de armazenamento.
3. Implementar a aplicação frontend e conectar as telas aos contratos e à API.
4. Integrar autorização, criptografia e auditoria antes de qualquer demonstração ponta a ponta.

