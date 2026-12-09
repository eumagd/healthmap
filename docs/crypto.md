# Primitivas de criptografia de documentos

## Chave do documento

Cada documento usa uma DEK aleatória de 32 bytes, gerada com `crypto.getRandomValues`. A DEK cifra apenas um documento e não é persistida pelo navegador. As operações de cifra usam Web Crypto (`crypto.subtle`) com AES-256-GCM, `tagLength` de 128 bits e um IV aleatório de 12 bytes, que nunca deve ser reutilizado com a mesma chave.

## Formato do blob

O conteúdo claro antes da cifra é composto por:

1. 4 bytes com o tamanho do cabeçalho, como `uint32` big-endian;
2. o cabeçalho JSON codificado em UTF-8;
3. os bytes do arquivo.

O cabeçalho pode conter nome, mime, tamanho, título, tipo de exame, data e observações. Esses valores, assim como os bytes do arquivo, ficam dentro do blob cifrado.

O blob armazenado tem a seguinte estrutura binária:

| Campo | Tamanho |
|---|---:|
| Versão (`0x01`) | 1 byte |
| IV | 12 bytes |
| Texto cifrado e tag GCM | restante |

O AAD é o texto UTF-8 `healthmap/v1|` + endereço da carteira do paciente em minúsculas + `|` + categoria. A categoria e o endereço não são cifrados; são vinculados à autenticidade do blob pelo AAD. Qualquer divergência impede a decifragem.

`contentHash` é SHA-256 do blob binário inteiro, incluindo versão, IV e texto cifrado, codificado como `0x` seguido de 64 dígitos hexadecimais.

## Chave embrulhada

Para compartilhar a DEK com um destinatário, o navegador gera um par efêmero X25519 e calcula o segredo compartilhado com a chave pública X25519 do destinatário. Um segredo compartilhado inteiramente zero é rejeitado.

O segredo é usado como material de entrada para HKDF-SHA-256, com `salt = ephemeralPub || recipientPub` e `info = healthmap/wrap/v1`, produzindo 32 bytes para AES-256-GCM. A cifra da DEK usa um novo IV aleatório de 12 bytes, `tagLength` de 128 bits e AAD UTF-8 `healthmap/wrap/v1|` + endereço do destinatário em minúsculas + `|` + `contentHash`.

O valor transportado tem o formato `{ v: 1, ephemeralPub, iv, wrappedKey }`; `ephemeralPub`, `iv` e `wrappedKey` são strings base64. O endereço e o hash são necessários para desembrulhar a chave e validar seu contexto.

## Ordem das operações

### Upload

1. O navegador gera uma DEK aleatória de 32 bytes.
2. Codifica o cabeçalho JSON e concatena tamanho, cabeçalho e arquivo.
3. Cifra esses bytes com AES-256-GCM, usando IV novo e o AAD do paciente e categoria.
4. Calcula SHA-256 do blob completo para obter `contentHash`.
5. Embrulha a DEK para o paciente, usando a chave pública X25519 dele, o endereço e o `contentHash`.
6. Envia o blob cifrado, o hash e a chave embrulhada conforme a integração existente.

### Acesso do médico

1. O paciente obtém e desembrulha localmente as DEKs dos documentos autorizados.
2. Para cada médico autorizado, o navegador do paciente embrulha a DEK com a chave pública X25519 do médico, o endereço do médico e o `contentHash` do documento.
3. O médico obtém o blob e a chave embrulhada correspondente por meio da integração existente e valida o hash do blob.
4. No navegador do médico, a chave privada X25519 local desembrulha a DEK. Com a DEK, o blob é decifrado usando o endereço do paciente e a categoria corretos no AAD.

O servidor nunca vê a DEK nem qualquer chave privada. As chaves privadas permanecem no navegador; o servidor pode armazenar ou transportar apenas blobs cifrados e chaves embrulhadas.
