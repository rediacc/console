---
title: "Conformidade com a ISO 27001"
description: "Como o Rediacc se relaciona com os controlos do Anexo A da ISO 27001 em gestão de ativos, criptografia, backup, registo e segurança de rede."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: pt
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

A ISO/IEC 27001:2022 é a norma internacional para sistemas de gestão de segurança da informação (SGSI). Referência: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

O Rediacc é um componente dos controlos técnicos de um SGSI. Não cobre todos os controlos e não certifica uma organização. A tabela relaciona os controlos que suporta.

## Correspondência com o Anexo A

A edição de 2022 agrupa o Anexo A em controlos organizacionais, de pessoas, físicos e tecnológicos. As etiquetas abaixo indicam o tema do controlo.

| Tema do controlo | Capacidade do Rediacc |
|---------------|--------------------|
| Inventário de ativos | Cada repositório tem um GUID único. O `rdc machine status <machine> --repositories` lista os repositórios de uma máquina. |
| Criptografia | Cada repositório é encriptado em repouso com a sua própria chave. As operações remotas correm por SSH. O armazenamento de configuração é encriptado no cliente. |
| Controlo de acesso | Chaves SSH, tokens de API com associação a IP e âmbito por equipa, autenticação de dois fatores opcional. |
| Backup | `rdc repo push` e `rdc repo pull` para destinos encriptados. O `rdc repo admin validate` verifica a integridade. Consulte [Destinos de Backup](/pt/docs/backup-destinations). |
| Registo e monitorização | O registo de auditoria regista a autenticação, os tokens de API, o armazenamento de configuração, o licenciamento e as operações de máquinas. O `rdc machine status` mostra a saúde da máquina. |
| Segurança de rede | Um daemon Docker e uma rede por repositório, pelo que os repositórios não comunicam entre si. |
| Desenvolvimento seguro | Os forks dão ambientes de teste com paridade com a produção. Um fork continua a conter dados de produção, a menos que seja sanitizado. |

## Gestão de ativos

Cada repositório é um ativo distinto:

- Tem um GUID atribuído na criação.
- O `rdc machine status <machine> --repositories` mostra os repositórios por máquina.
- As relações de fork registam a origem de um ambiente clonado.

## Gestão de alterações

O fluxo de trabalho com forks adapta-se a um processo de alterações:

1. **Fork.** O `rdc repo fork` copia o repositório de produção.
2. **Teste.** Aplique e valide a alteração no fork.
3. **Promoção.** O `rdc repo promote` troca o fork para produção.
4. **Auditoria.** O registo de auditoria regista cada operação com uma marca temporal e a identidade que a executou.

O registo de auditoria mostra o que foi feito, não se a alteração foi aprovada. A aprovação continua no processo da própria organização.

## Monitorização

- A exportação do registo de auditoria apoia as revisões de segurança periódicas.
- O `rdc machine status <machine> --system` mostra a saúde da máquina.
- O `rdc repo admin validate` verifica a integridade do repositório após um encerramento inesperado ou um backup.

## Configurações de segurança da organização

Proprietários e administradores definem estes controles para toda a organização na página Segurança da org do portal. A exportação de conformidade dessa página traz cada configuração com o valor atual, o valor em cada nível de segurança e os controles do Anexo A abaixo, para que um auditor possa conferir uma amostra da exportação com esta tabela. Consulte [Segurança da organização](/pt/docs/organization-security).

| Configuração | Chave da exportação | Controles do Anexo A |
|---|---|---|
| Exigir autenticação em dois fatores | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Prazo de tolerância dos dois fatores (dias) | `identity.twoFactorGraceDays` | A.8.5 |
| Tempo limite de inatividade da sessão (minutos) | `session.idleMinutes` | A.8.5 |
| Duração da sessão (horas) | `session.absoluteHours` | A.8.5 |
| Máximo dos tokens de API (dias) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Os tokens de API têm de expirar | `token.apiExpiryRequired` | A.5.18 |
| Máximo das concessões de agente (dias) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| As IAs ligadas não podem pedir a eliminação de originais | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Máximo da janela sem supervisão (horas) | `console.unattendedMaxHours` | A.8.2 |
| E-mails de segurança obrigatórios | `notice.mandatorySecurityMails` | A.8.15 |
| Domínios de convite | `membership.inviteDomains` | A.5.16 |
| Máximo do bloqueio por inatividade do armazenamento (minutos) | `config.maxIdleLockMinutes` | A.8.5 |
| Máximo da janela de aprovação (minutos) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Permitir por sua conta e risco | `config.dangerousAllow` | A.8.2 |
| Convidar novamente após mudança de chave | `config.reinviteAfterKeyChange` | A.5.18 |
| Mínimo de verificação adicional | `config.stepupMinimum` | A.5.17, A.8.5 |
| Modos de IA desativados | `console.aiModesDisabled` | A.8.2 |
| Validade do passe SSH (dias) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Tomada do repositório por outra organização | `repository.takeover` | A.5.15, A.5.18 |
| Arranque mais aberto de uma cópia de uma aplicação | `exposure.copiesStart` | A.5.15 |
| Fechar automaticamente cada aplicação perante uma falha crítica | `exposure.autoClose` | A.8.16 |
| Estado mais aberto de uma aplicação (ainda não disponível) | `exposure.appState` | A.5.15 |
| Exigir chave de acesso para desbloquear | `config.requirePasskey` | A.8.5 |
| Chave de aprovação separada | `config.requireSeparateApprovalKey` | A.8.2 |
| Isolamento por equipa | `config.teamIsolation` | A.5.15 |
| Contacto de segurança | `notice.securityContact` | A.5.24 |

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Arquitetura](/pt/docs/architecture)
- [Repositórios](/pt/docs/repositories)
