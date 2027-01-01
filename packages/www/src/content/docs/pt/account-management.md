---
title: Gestão de Conta
description: Organizações, membros, funções e equipas no Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: pt
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Gestão de Conta

Ao registar uma conta, é criada automaticamente uma organização. A organização é o contentor de nível superior para máquinas, repositórios, subscrições e as pessoas convidadas a trabalhar nelas. Existe exatamente uma organização por conta, e todas as equipas e recursos pertencem-lhe. Os planos, a faturação e o licenciamento estão descritos em [Subscrição e Licenciamento](/pt/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organizações

Cada organização tem um nome único, que por omissão é o e-mail do proprietário, uma subscrição e uma equipa predefinida à qual todos os membros aderem automaticamente. As contas novas começam no plano Gratuito. A região de dados escolhida no registo é permanente, e o selo de região no portal mostra-a. Consulte [Regiões de Dados](/pt/docs/data-regions).

## Limites do plano

Cada plano define o número de licenças que uma subscrição inclui e os limites que daí decorrem. Uma licença cobre até 5 máquinas. Consulte [Máquinas e clusters](/pt/docs/subscription-licensing-slots) para saber como uma máquina é contada.

| Plano | Licenças | Máquinas | Tamanho do repositório (GB) | Configurações por mês | Utilizadores | Repositórios | CPUs por máquina |
|---|---|---|---|---|---|---|---|
| Licença gratuita | 1 | Qualquer número | 3 | 0 | 1 | 1 | 16 |
| Gratuito | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 por licença | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} por licença | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 a {{limit:BUSINESS.floatingMax}} | 5 por licença | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} por licença | Sem limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ou mais | 5 por licença | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} por licença | Sem limite | Sem limite | Sem limite |

O tamanho do repositório e as configurações por mês do Enterprise são valores predefinidos que um orçamento Enterprise pode aumentar.

## Membros e funções

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Função | Capacidades |
|---|---|
| Owner | Controlo total: faturação, transferência de propriedade, todos os membros e equipas |
| Admin | Convidar e remover membros, gerir equipas, revogar tokens de API |
| Member | Ver os dados da organização, criar tokens de API, usar as equipas atribuídas |

Só o proprietário gere a faturação: iniciar um plano, alterar o perfil de faturação, fazer upgrade ou cancelar. Um plano cancelado mantém-se até ao fim do período já pago, e depois a conta passa para o plano Gratuito. Consulte [Cancelar e livre resolução](/pt/docs/subscription-licensing#cancelling-and-withdrawing).

### Convidar um membro

1. Abra **Organization > Members** no portal.
2. Introduza o e-mail profissional em **Convidar Membro**.
3. Selecione **Enviar Convite**. O convite fica pendente até ser aceite.

Os convites pendentes contam para o limite de utilizadores do plano. Ao remover um membro, os seus tokens de API e tokens de armazenamento de configuração são revogados de imediato.

## Equipas

As equipas delimitam os recursos dentro de uma organização. Todas as organizações começam com uma equipa predefinida.

![Team Structure](/img/account-team-structure.svg)

| Função na equipa | Capacidades |
|---|---|
| Team Admin | Adicionar e remover membros da equipa |
| Member | Usar os recursos da equipa |

Os proprietários e administradores da organização acedem a todas as equipas sem serem membros.

## Relacionado

- [Segurança da Conta e API](/pt/docs/account-security)
- [Subscrição e Licenciamento](/pt/docs/subscription-licensing)
- [Certificados de delegação](/pt/docs/license-chain-delegation)
- [Avisos do Portal e Notificações por E-mail](/pt/docs/portal-notifications)
