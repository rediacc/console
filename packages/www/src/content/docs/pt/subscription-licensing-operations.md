---
title: "O Que Cada Operação Precisa"
description: "Que operações de repositório precisam de uma licença válida, o que continua a funcionar depois de uma subscrição terminar e como se recuperam as falhas de licenciamento."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: pt
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# O Que Cada Operação Precisa

Uma licença de repositório associa um repositório a uma máquina e a uma subscrição. As operações são verificadas num de quatro níveis, e o nível decide o que uma licença expirada ou uma subscrição caducada impede.

| Nível | Operações | Expiração verificada |
|---|---|---|
| Aprovisionamento | `repo create`, `repo fork`, `repo commit` | Sim, e uma licença é emitida primeiro |
| Completo | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, backups agendados | Sim |
| Operar | `repo up`, `repo up --all`, `repo exec`, arranque automático num reinício | Não |
| Nenhum | `repo down`, `repo delete`, listagens e comandos só de leitura | Nenhuma licença necessária |

As assinaturas, a associação à máquina e a associação ao repositório são impostas em todos os níveis. Só as janelas de tempo são relaxadas para o nível operar, pelo que uma licença expirada nunca pode impedir um repositório de funcionar ou de ser encerrado.

Uma máquina acima do limite do plano não aceita trabalho novo; o que está em execução continua. Consulte [Máquinas e clusters](/pt/docs/subscription-licensing-slots).

## Depois de uma subscrição terminar

Os repositórios em execução continuam a funcionar. Duas regras aplicam-se a tudo o resto:

- **As operações que precisam do servidor de conta** param de imediato, porque o servidor recusa assinar: `create`, `fork` e qualquer atualização ou renovação.
- **As operações que só precisam de uma licença válida instalada** continuam até esta expirar em definitivo: `resize`, `expand` e a transferência de backups. A licença de um repositório expira em definitivo 60 dias depois da data de fim da subscrição. A licença de um fork dura no máximo 7 dias, pelo que as máquinas com muitos forks dependem da [autorrenovação](/pt/docs/subscription-licensing-renewal).

Uma subscrição caducada pára, por isso, o crescimento da frota de imediato, e o crescimento dos repositórios existentes ao fim de 60 dias.

## Máquinas offline

A validação acontece na máquina, pelo que os comandos em execução não precisam de ligação ao servidor de conta. A verificação de assinaturas não pode ser desativada. Uma licença expirada tem de ser substituída antes de um `resize` ou `expand`, a partir da estação de trabalho ou pela própria máquina ao renovar-se.

## Mover uma VM

O ID de uma máquina deriva de identificadores de hardware e muda quando um fornecedor migra uma VM. Uma licença é aceite durante 40 dias a contar do dia em que foi emitida, mesmo quando o ID da máquina já não coincide. Uma atualização dentro desse prazo associa-a ao novo ID. Num plano disponibilizado sem custos a uma organização que nunca pagou, essa tolerância é de 72 horas. Dentro desse prazo, os repositórios continuam a funcionar sem nenhum passo manual e, depois da atualização, a máquina movida conta como a mesma máquina no [número de máquinas](/pt/docs/subscription-licensing-slots). Verifique com `rdc machine status <machine> --system --licenses`.

## Recuperação de falhas

| Resultado | Comportamento |
|---|---|
| `missing` | O `rdc` autoriza se necessário, atualiza as licenças e tenta de novo uma vez. Normal na primeira utilização dentro de um datastore acabado de fazer fork |
| `expired` | O `rdc` atualiza as licenças e tenta de novo uma vez |
| `machine_mismatch` | Falha; volte a emitir a partir da máquina atual |
| `repository_mismatch` | Falha; atualize as licenças explicitamente com `rdc plan refresh` |
| `identity_mismatch` | Falha; o repositório não corresponde à licença instalada, por exemplo um ficheiro copiado de outro datastore |
| `invalid_signature`, `sequence_regression` | Falha como um problema de integridade |
| `cert_expired` | Todas as operações dos níveis Aprovisionamento e Completo falham, enquanto o `repo up` e o arranque automático continuam a funcionar. Renove o certificado de delegação |
| `cert_invalid` | Falha; volte a emitir o certificado depois de corrigir o limite violado |

Os casos de falha não consomem chamadas de atualização nem de emissão da conta.

## Relacionado

- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Repositórios](/pt/docs/repositories)
