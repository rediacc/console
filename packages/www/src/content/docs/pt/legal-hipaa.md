---
title: "Conformidade com a HIPAA"
description: "Como a arquitetura de encriptação e isolamento do Rediacc se relaciona com os requisitos de salvaguarda da HIPAA para a proteção de informações de saúde."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: pt
sourceHash: "25d5c42c279aecac"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

A Health Insurance Portability and Accountability Act (HIPAA) define as normas dos EUA para a salvaguarda das informações de saúde protegidas (PHI) detidas por entidades abrangidas e pelos seus associados comerciais. Texto integral: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

O Rediacc fornece salvaguardas técnicas. A conformidade com a HIPAA exige também políticas, análise de risco, formação e acordos que nenhum software fornece.

## Salvaguardas técnicas

| Requisito | Referência | Capacidade do Rediacc |
|-------------|-----------|--------------------|
| Controlo de acesso | 45 CFR 164.312(a) | Autenticação por chave SSH, tokens de API com âmbito e associação a IP, isolamento entre repositórios. |
| Controlos de auditoria | 45 CFR 164.312(b) | O registo de auditoria abrange a autenticação, os tokens de API, o armazenamento de configuração, o licenciamento e as operações de máquinas, com revisão por utilizador e por equipa e exportação JSON. |
| Integridade | 45 CFR 164.312(c) | Os forks guardam uma cópia dos dados originais antes de uma alteração. O `rdc repo admin validate` verifica o repositório encriptado, o seu sistema de ficheiros e a sua configuração. |
| Encriptação | 45 CFR 164.312(a)(2)(iv) | Cada repositório é encriptado em repouso com a sua própria chave. O armazenamento de configuração é encriptado no cliente. |
| Segurança da transmissão | 45 CFR 164.312(e) | As operações remotas correm por SSH, e os backups transferem volumes encriptados. |

## Salvaguardas administrativas e físicas

| Requisito | Capacidade do Rediacc |
|-------------|--------------------|
| Acesso do pessoal | Tokens de API com âmbito e acesso baseado em equipas, com os tokens revogados quando a pessoa sai da equipa. |
| Incidentes de segurança | O registo de auditoria regista quem fez o quê nas operações que abrange. Os registos de fluxo para os planos pagos, que mostram o volume e o destino e não o conteúdo, estão planeados e ainda não estão disponíveis nas contas alojadas pela Rediacc. Não é gerado nenhum relatório específico da HIPAA. |
| Planeamento de contingência | Backup encriptado em vários destinos com `rdc repo push` e `rdc repo pull`, e forks para recuperação. |
| Segurança das instalações e dos dispositivos | O cliente controla as máquinas. Um repositório desmontado é um volume encriptado ilegível sem as credenciais. |

## Business Associate Agreements

O software do Rediacc corre na infraestrutura do cliente, e os dados dos repositórios não passam pelos sistemas do Rediacc, exceto os backups alojados, encriptados com chaves na posse do cliente, e o que [o serviço de comandos alojado](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e o chat com IA leem quando o cliente os utiliza. O próprio Rediacc não oferece nenhum BAA. A Rediacc AI não pode ser utilizada com dados de saúde. Normalmente é necessário um BAA com o fornecedor de infraestrutura, como um anfitrião de nuvem ou de colocation.

O armazenamento de configuração opcional sincroniza configurações encriptadas no cliente através do servidor de conta do Rediacc, que não as consegue desencriptar. Saber se o serviço de conta do Rediacc precisa de um BAA depende do que a organização lá guarda. Mantenha as PHI fora das entradas de configuração e dos nomes e etiquetas dos repositórios, e confirme a posição com um advogado.

## Cópias de desenvolvimento

Um fork de um repositório com PHI contém PHI. Os hooks `up()` do Rediaccfile podem executar os scripts da própria organização depois de um fork para remover PHI e tokens. O Rediacc não desidentifica os dados por si, por isso verifique o resultado antes de os programadores usarem a cópia.

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Modelo de Segurança](/pt/docs/security-model)
