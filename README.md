# HealthMap

Aplicação acadêmica baseada em blockchain para registrar e gerenciar históricos médicos. A proposta é preservar a integridade dos registros e permitir que pacientes controlem o compartilhamento de suas informações com profissionais autorizados.

## Estado atual

O cadastro e o login por carteira estão integrados à API e ao contrato `HealthRegistry`; a validação administrativa e o envio de exames cifrados também têm integração inicial. As páginas de paciente e médico e os painéis ainda usam dados demonstrativos. O fluxo ponta a ponta de autorização, leitura e auditoria continua pendente.

### Chain

- Projeto Hardhat 2 em `chain/`, CommonJS, Solidity `0.8.20`, rede local com chainId `31337`.
- Há quatro contratos: `HealthRegistry`, `MedicalRecords`, `AccessGrants` e `AuditLog`.
- Os testes em `chain/test/` cobrem os quatro contratos. Ainda falta validar o fluxo ponta a ponta da demo.
- `chain/scripts/deploy.js` implanta os quatro contratos e exporta artefatos e endereços para `frontend/src/contracts/` e `backend/src/chain/`.
- Ainda não há script `seed` para preparar João, Ana e o laboratório após o deploy.

### Backend

- API Express em ESM, com SQLite (`better-sqlite3`), armazenamento local de blobs e ethers v6. Implementa login por assinatura (`/api/auth`), validação e cadastro (`/api/users`), listagem de profissionais pendentes (`/api/users/pending`) e upload/confirmação de documentos (`/api/documents`).
- No upload, o backend confere o hash do blob cifrado, valida paciente e remetente na blockchain, e só confirma o documento depois de conferir o registro on-chain e guardar a chave embrulhada. Ainda não estão implementados os endpoints de leitura de documentos, grants ou auditoria.
- Os testes usam `node:test` e cobrem cadastro, autenticação, sessões, administração, upload, confirmação e storage local, com dependências simuladas quando aplicável.
- A sessão é um token aleatório armazenado em memória pela API; reiniciar o processo invalida as sessões. JWT está previsto para o Dia 4.
- A API usa a porta `3001` por padrão, configurável com `PORT`. O CORS aceita apenas `FRONTEND_ORIGIN`, cujo padrão é `http://localhost:5173`.
- SQLite e armazenamento em disco local são soluções provisórias para o MVP; devem poder ser substituídos antes de produção.

### Frontend

- Aplicação React/Vite. Login por assinatura está integrado à API; o cadastro valida os dados pela API e registra a identidade no contrato `HealthRegistry`, derivando a chave pública X25519 no navegador.
- A rota `/admin` permite ao deployer autenticar, consultar profissionais pendentes e validá-los no contrato.
- O formulário de novo exame do laboratório já cifra o arquivo no navegador, envia o blob cifrado ao backend, registra hash e referência na blockchain e confirma o upload na API. Tipo, data e observações do exame também ficam no blob cifrado.
- Os painéis e fluxos de histórico, compartilhamento, consulta/correção médica e auditoria ainda usam dados demonstrativos de `frontend/src/data/`; ainda não estão integrados à API ou aos contratos.
- No cadastro, a chave pública de criptografia é X25519 e é derivada de uma assinatura da carteira; não é um hash do endereço.
- As URLs da API usadas atualmente pelas telas de login/cadastro apontam para `http://localhost:3001`.

#### Derivação da chave no cadastro

Ao registrar uma identidade on-chain, o frontend solicita uma assinatura `personal_sign` de uma mensagem fixa que contém `HealthMap v1`, o endereço em minúsculas e o `chainId`. A mensagem informa que a assinatura não custa gás, não autoriza transações e não deve ser assinada em outro site. A mesma carteira na mesma rede produz a mesma mensagem.

A assinatura é convertida em uma chave privada de 32 bytes com HKDF-SHA256, usando o salt `healthmap-v1` e o info `healthmap/x25519/v1`; dela é gerada a chave pública X25519 enviada em `register(role, encPublicKey)`. A assinatura e a chave privada não são enviadas à API, persistidas nem registradas em logs. No cadastro, a chave privada é apagada da memória assim que a chave pública é preparada para a transação.

Essa assinatura é somente para derivação de chaves: não é a assinatura de login e não aprova uma transação. A derivação depende da carteira e da rede selecionadas; mudar qualquer uma delas resulta em outra chave.

## Requisitos

- Node.js LTS e npm.
- PowerShell no Windows (os comandos abaixo também podem ser adaptados para outros terminais).

## Instalação e execução local

Execute os comandos da raiz do repositório.

### 1. Instalar dependências e compilar

```powershell
npm run install:all
npm run chain:compile
```

### 2. Iniciar a blockchain e implantar contratos

Em um terminal, inicie o nó e mantenha-o aberto:

```powershell
npm run chain:node
```

Em outro terminal, implante os contratos no nó local:

```powershell
npm run chain:deploy
```

O deploy atualiza os artefatos e endereços em `frontend/src/contracts/` e `backend/src/chain/`. O estado local da blockchain é apagado quando o nó é reiniciado; implante os contratos novamente após reiniciar.

### 3. Iniciar a API e o frontend

Em terminais separados, execute:

```powershell
npm run backend:dev
```

A API ficará em `http://localhost:3001` por padrão. Para configurar explicitamente a porta e a origem permitida pelo CORS no PowerShell:

```powershell
$env:PORT = "3001"
$env:FRONTEND_ORIGIN = "http://localhost:5173"
npm run backend:dev
```

O padrão de `FRONTEND_ORIGIN` já é `http://localhost:5173`. Inicie o frontend em outro terminal:

```powershell
npm run front:dev
```

`npm run dev` é um atalho que inicia nó Hardhat, backend e frontend em paralelo; ele **não** implanta os contratos. Para usar o fluxo integrado, siga a ordem acima com o nó já iniciado e os contratos implantados antes de iniciar os serviços da aplicação.

## Scripts da raiz

| Comando | Ação |
|---|---|
| `npm run install:all` | Instala dependências de chain, backend e frontend |
| `npm run dev` | Inicia chain node, backend e frontend em paralelo; não executa deploy |
| `npm run backend:dev` / `npm run backend:start` | Inicia a API em modo de desenvolvimento / produção |
| `npm run chain:compile` | Compila os contratos |
| `npm run chain:node` | Inicia o nó local Hardhat |
| `npm run chain:deploy` | Implanta contratos e exporta artefatos |
| `npm run chain:test` | Executa os testes de contrato |
| `npm run front:dev` | Inicia o frontend Vite |
| `npm run front:lint` | Executa o lint do frontend |
| `npm run front:build` | Gera o build do frontend |
| `npm test` | Executa testes da chain e backend, lint e build do frontend |

Para validar as camadas separadamente:

```powershell
npm run chain:test
npm --prefix backend test
npm run front:lint
npm run front:build
```

O SQLite e a sessão em memória são provisórios. A sessão atual não sobrevive ao reinício da API; o JWT está previsto para o Dia 4.

## Próximos passos previstos no cronograma

1. **Dia 4 — API e autorização:** implementar JWT e validação de leitura consultando os grants na blockchain (permissões, categoria, escopo, expiração e revogação); adicionar endpoints de leitura de blob/chave e de compartilhamento; integrar autorização do paciente e consulta, escrita e correção de registros pelo médico.
2. **Dia 5 — Auditoria e fluxo ponta a ponta:** integrar histórico, revogação e auditoria às fontes reais; registrar e exibir acessos; criar os dados de demonstração e executar o roteiro completo com João, Ana e o laboratório, incluindo correção append-only.
3. **Dia 6 — Segurança, documentação e demo:** revisar o checklist de segurança, documentar as limitações do MVP e os componentes provisórios, concluir ajustes de interface e preparar/ensaiar a demonstração.
