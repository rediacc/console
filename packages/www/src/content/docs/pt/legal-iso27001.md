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
sourceHash: "b908cd695dff320c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Arquitetura](/pt/docs/architecture)
- [Repositórios](/pt/docs/repositories)
