---
title: "Conformidade com o SOC 2"
description: "Como o registo de auditoria, o fluxo de alterações e os controlos de acesso do Rediacc apoiam as provas dos Trust Services Criteria do SOC 2."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: pt
sourceHash: "4bcfe05f407bf004"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

O SOC 2 é um quadro de atestação do AICPA. Um auditor testa se os controlos de uma organização funcionam face a cinco Trust Services Criteria: segurança, disponibilidade, integridade do processamento, confidencialidade e privacidade. Referência: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

O Rediacc não possui um relatório SOC 2 para as ferramentas autoalojadas e não pode tornar uma organização conforme. Fornece controlos técnicos e provas que um auditor pode amostrar.

## Correspondência com os critérios

| Critérios | Capacidade do Rediacc |
|----------|--------------------|
| Segurança (CC6) | Encriptação em repouso por repositório, acesso às máquinas por chave SSH, um daemon Docker e uma rede por repositório. As credenciais ficam na configuração local do operador. |
| Disponibilidade (A1) | Backups encriptados com `rdc repo push` e `rdc repo pull`, e forks para reversão. Consulte [Destinos de Backup](/pt/docs/backup-destinations). |
| Integridade do processamento (PI1) | Os hooks `up` e `down` do Rediaccfile tornam as implementações repetíveis. O `rdc repo admin validate` verifica a integridade do repositório. |
| Confidencialidade (C1) | Encriptação e isolamento por repositório. O armazenamento de configuração é encriptado no cliente, e o servidor guarda apenas texto cifrado. |
| Privacidade (P1-P8) | Os dados dos repositórios ficam nas máquinas do cliente. As credenciais de encriptação ficam com o cliente. |

## Trilho de auditoria

O registo de auditoria regista:

- **Autenticação.** Início e fim de sessão, alterações de palavra-passe, alterações da autenticação de dois fatores e revogação de sessões.
- **Autorização.** Criação e revogação de tokens de API, alterações de funções e pertença a equipas.
- **Configuração.** Push e pull do armazenamento de configuração, gestão de membros e falhas de acesso.
- **Licenciamento.** Emissão de licenças e alterações de subscrição.
- **Operações de máquinas.** Criação, arranque, paragem e eliminação de repositórios, fork, push e pull de backups, sincronização de ficheiros e sessões de terminal.

Os administradores da organização filtram por tipo e data na página de atividade do portal e exportam JSON para as suas próprias ferramentas. Consulte [Segurança da Conta](/pt/docs/account-security).

## Gestão de alterações

Um fork dá um caminho de alterações revisável a partir do estado de produção.

1. Faça fork do repositório de produção com `rdc repo fork`.
2. Aplique e teste a alteração no fork.
3. Promova o fork com `rdc repo promote`.

As operações de máquinas ficam registadas no registo de auditoria com uma marca temporal e a identidade que as executou. Os passos de aprovação e revisão são o processo da própria organização, já que o registo mostra o que foi feito e não se foi aprovado.

## Controlo de acesso

- **Máquinas.** Autenticação por chave SSH.
- **Tokens de API.** Permissões com âmbito e associação a IP opcional. Os tokens são revogados quando um membro sai da equipa.
- **Repositórios.** O acesso a um repositório não dá acesso a outro na mesma máquina.
- **Armazenamento de configuração.** Tokens rotativos e revogação imediata de membros. Consulte [Armazenamento de Configuração](/pt/docs/config-storage).

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Modelo de Segurança](/pt/docs/security-model)
- [Repositórios](/pt/docs/repositories)
