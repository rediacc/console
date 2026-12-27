---
title: "Conformidade com o SOC 2"
description: "Como o registo de auditoria, o fluxo de alterações e os controlos de acesso do Rediacc apoiam as provas dos Trust Services Criteria do SOC 2."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: pt
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

O SOC 2 é um quadro de atestação do AICPA. Um auditor testa se os controlos de uma organização funcionam face a cinco Trust Services Criteria: segurança, disponibilidade, integridade do processamento, confidencialidade e privacidade. Referência: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

O Rediacc não possui um relatório SOC 2 para as ferramentas autoalojadas e não pode tornar uma organização conforme. Fornece controlos técnicos e provas que um auditor pode amostrar.

## Correspondência com os critérios

| Critérios | Capacidade do Rediacc |
|----------|--------------------|
| Segurança (CC6) | Encriptação em repouso por repositório, acesso às máquinas por chave SSH, um daemon Docker e uma rede por repositório. As credenciais são guardadas na configuração do cliente. |
| Disponibilidade (A1) | Backups encriptados com `rdc repo push` e `rdc repo pull`, e forks para reversão. Consulte [Destinos de Backup](/pt/docs/backup-destinations). |
| Integridade do processamento (PI1) | Os hooks `up` e `down` do Rediaccfile tornam as implementações repetíveis. O `rdc repo admin validate` verifica a integridade do repositório. |
| Confidencialidade (C1) | Encriptação e isolamento por repositório. O armazenamento de configuração é encriptado no cliente, e o servidor guarda apenas texto cifrado. |
| Privacidade (P1-P8) | Os dados dos repositórios ficam nas máquinas do cliente, exceto os backups alojados, que são encriptados, e o que [o serviço de comandos alojado](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e o chat com IA leem. As credenciais de encriptação são guardadas na configuração do cliente. |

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

## Configurações de segurança da organização

Proprietários e administradores definem estes controles para toda a organização na página Segurança da org do portal. A exportação de conformidade dessa página traz cada configuração com o valor atual, o valor em cada nível de segurança e os critérios abaixo, para que um auditor possa conferir uma amostra da exportação com esta tabela. Consulte [Segurança da organização](/pt/docs/organization-security).

| Configuração | Chave da exportação | Critérios SOC 2 |
|---|---|---|
| Exigir autenticação em dois fatores | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Prazo de tolerância dos dois fatores (dias) | `identity.twoFactorGraceDays` | CC6.1 |
| Tempo limite de inatividade da sessão (minutos) | `session.idleMinutes` | CC6.1 |
| Duração da sessão (horas) | `session.absoluteHours` | CC6.1 |
| Máximo dos tokens de API (dias) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Os tokens de API têm de expirar | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Máximo das concessões de agente (dias) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| As IAs ligadas não podem pedir a eliminação de originais | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Máximo da janela sem supervisão (horas) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| E-mails de segurança obrigatórios | `notice.mandatorySecurityMails` | CC7.2 |
| Domínios de convite | `membership.inviteDomains` | CC6.2 |
| Máximo do bloqueio por inatividade do armazenamento (minutos) | `config.maxIdleLockMinutes` | CC6.1 |
| Máximo da janela de aprovação (minutos) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Permitir por sua conta e risco | `config.dangerousAllow` | CC6.3, CC8.1 |
| Convidar novamente após mudança de chave | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Mínimo de verificação adicional | `config.stepupMinimum` | CC6.1 |
| Modos de IA desativados | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Validade do passe SSH (dias) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Tomada do repositório por outra organização | `repository.takeover` | CC6.2, CC6.3 |
| Arranque mais aberto de uma cópia de uma aplicação | `exposure.copiesStart` | CC6.1, CC6.6 |
| Fechar automaticamente cada aplicação perante uma falha crítica | `exposure.autoClose` | CC6.6, CC7.3 |
| Estado mais aberto de uma aplicação (ainda não disponível) | `exposure.appState` | CC6.6 |
| Exigir chave de acesso para desbloquear | `config.requirePasskey` | CC6.1 |
| Chave de aprovação separada | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Isolamento por equipa | `config.teamIsolation` | CC6.1, CC6.3 |
| Contacto de segurança | `notice.securityContact` | CC7.3 |

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Modelo de Segurança](/pt/docs/security-model)
- [Repositórios](/pt/docs/repositories)
