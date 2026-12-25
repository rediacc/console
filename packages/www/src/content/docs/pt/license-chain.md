---
title: "Cadeia de Licenças e Delegação"
description: "Como o Rediacc torna evidente qualquer adulteração na emissão de licenças e como funciona a assinatura delegada nas implementações on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: pt
sourceHash: "b022967ff67ec012"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Cadeia de Licenças e Delegação

Cada licença emitida por um servidor de conta fica registada num livro de registo apenas de acréscimo, e cada entrada está ligada criptograficamente à anterior. A adulteração, os replays e a partilha de licenças tornam-se detetáveis na própria máquina. As implementações on-premise estendem isto com um certificado de delegação, que permite a um servidor local assinar licenças dentro dos limites de uma subscrição.

## Contra o que a cadeia protege

- **Entradas omitidas ou reordenadas.** Os números de sequência são monótonos por subscrição.
- **Histórico modificado.** Cada entrada fica ligada a todas as anteriores, pelo que alterar uma licença passada invalida todas as seguintes.
- **Reversão do servidor.** O agente Rediacc em cada servidor recorda a sequência mais alta que viu para cada repositório, pelo que um servidor que volte atrás no tempo é rejeitado.

Uma máquina rejeita uma licença que falhe qualquer uma destas verificações e comunica o motivo. Voltar a validar a licença já instalada é aceite, pelo que os repositórios arrancam normalmente de cada vez.

## O que uma máquina verifica

| Verificação | Falha significa |
|---|---|
| A assinatura é válida | A licença foi forjada ou alterada |
| A sequência não é inferior à última vista | O servidor reverteu a cadeia |
| Uma sequência repetida traz o mesmo hash de cadeia | Uma cadeia bifurcada reutilizou um número |
| O hash da cadeia coincide com o conteúdo da licença | Uma entrada da cadeia foi modificada |

Só as operações que validam ao nível completo leem ou fazem avançar o estado registado da cadeia. Arrancar um repositório nunca o move. Consulte [O que cada operação precisa](/pt/docs/subscription-licensing-operations).

## Como uma licença é emitida e renovada

A estação de trabalho pede uma licença enquanto está autenticada, e o servidor assina-a com o número de sequência seguinte. A renovação corre a partir da máquina, que não tem credenciais de conta: a própria licença instalada é a prova de direito. Uma renovação mantém a identidade do repositório e obtém novas janelas de validade. Uma renovação nunca é recusada por causa do número de máquinas, ao passo que uma nova licença pode ser. Consulte [Renovação de licenças nas máquinas](/pt/docs/subscription-licensing-renewal).

Uma renovação pode ser recusada com um destes códigos. Uma recusa deixa a licença instalada intacta.

| Código | Significado |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | A assinatura ou o hash da cadeia não coincide com o registo do servidor |
| `INVALID_LICENSE_PAYLOAD` | A licença está malformada |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | O certificado de delegação anexado falhou, expirou ou foi revogado |
| `LICENSE_IDENTITY_MISMATCH` | A máquina não é a licenciada e o período de tolerância de 40 dias já passou |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | A subscrição precisa de atenção |
| `MACHINE_REMOVED` | A máquina foi removida da conta. Consulte [Porque é que uma renovação é recusada](/pt/docs/subscription-licensing-renewal#porque-é-que-uma-renovação-é-recusada) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | O repositório pertence a uma subscrição diferente |
| `LICENSE_RENEWAL_FAILED` | Qualquer outra falha |

## Delegação para on-premise

Um servidor on-premise assina licenças com a sua própria chave, autorizada por um certificado de delegação do servidor de conta a montante. O agente Rediacc verifica os dois níveis: o certificado face ao Rediacc e depois a licença face ao certificado. Uma máquina rejeita uma licença que exceda o plano, o tamanho do repositório ou o total de emissões do certificado, ou que seja usada depois de o certificado caducar. É o próprio servidor on-premise que conta as máquinas e as emissões mensais. Cada subscrição tem um certificado ativo, e os clientes gerem-no no portal em **/account/delegation-certs**.

A validade, os valores predefinidos por plano, a imposição de um único certificado ativo e o fluxo no portal estão em [Certificados de delegação](/pt/docs/license-chain-delegation). A renovação offline, a deteção de forks e as auditorias estão em [Renovação e auditoria em ambiente isolado](/pt/docs/license-chain-air-gapped).

## Relacionado

- [Certificados de delegação](/pt/docs/license-chain-delegation)
- [Renovação e auditoria em ambiente isolado](/pt/docs/license-chain-air-gapped)
- [Instalação On-Premise](/pt/docs/on-premise)
- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
- [Canais de Lançamento](/pt/docs/release-channels)
