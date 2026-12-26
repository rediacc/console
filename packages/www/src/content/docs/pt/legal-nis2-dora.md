---
title: "NIS2 e DORA"
description: "Como o Rediacc responde aos requisitos da diretiva de cibersegurança NIS2 e da resiliência operacional digital DORA da UE."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: pt
sourceHash: "8703b08bc5497725"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

A NIS2 e a DORA estabelecem requisitos de cibersegurança e de resiliência operacional para os setores críticos e para o setor financeiro da UE. O Rediacc fornece controlos técnicos e provas de incidentes. A classificação como entidade essencial, as avaliações de risco e as notificações continuam a cargo da organização.

## NIS2

A [Diretiva (UE) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) abrange as entidades "essenciais" e "importantes".

| Requisito | Capacidade do Rediacc |
|-------------|--------------------|
| Gestão de riscos (art. 21.º) | Encriptação em repouso por repositório, isolamento por repositório, acesso às máquinas apenas por SSH, registo de auditoria. |
| Tratamento de incidentes (art. 21.º, n.º 2, alínea b) | Os registos de fluxos de rede por repositório e uma linha cronológica de investigação com eles estão planeados para os planos pagos e ainda não estão disponíveis nas contas alojadas pela Rediacc. Os registos de fluxo mostram o volume e o destino, não o conteúdo. |
| Continuidade das atividades (art. 21.º, n.º 2, alínea c) | `rdc repo push` e `rdc repo pull` para destinos de backup encriptados, e forks para reversão. |
| Cadeia de abastecimento (art. 21.º, n.º 2, alínea d) | Os dados dos repositórios ficam nas máquinas do cliente, exceto os backups alojados e o que [o serviço de comandos alojado](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e o chat com IA leem. Os backups alojados são guardados encriptados na Cloudflare, uma empresa norte-americana. O serviço de conta do Rediacc continua a ser um fornecedor, a menos que o cliente o execute. Com a Rediacc AI, a Anthropic é mais um fornecedor na cadeia. |
| Segurança das redes (art. 21.º, n.º 2, alínea e) | Um daemon Docker e uma rede por repositório. |
| Encriptação (art. 21.º, n.º 2, alínea h) | Cada repositório encriptado em repouso com a sua própria chave. Armazenamento de configuração encriptado no cliente. |
| Controlo de acesso (art. 21.º, n.º 2, alínea i) | Chaves SSH, tokens de API com âmbito e associação a IP, autenticação de dois fatores opcional. |
| Notificação de incidentes (art. 23.º) | Declarar um incidente inicia os relógios de 24 horas e 72 horas. O mês para o relatório final conta a partir da notificação. |

### Notificação de incidentes

Declarar um incidente regista o momento do conhecimento e executa três relógios a partir dele: 24 horas para o alerta precoce, 72 horas para a notificação e um mês civil após a notificação para o relatório final. Um relatório assinado para cada fase em PDF, JSON e STIX 2.1, com um mapa de campos para a Diretiva, está planeado e ainda não está disponível nas contas alojadas pela Rediacc.

Saber se um incidente é significativo, e o que é enviado à CSIRT ou à autoridade competente, continua a ser uma avaliação e uma apresentação do cliente. Consulte [Resposta a Incidentes](/pt/docs/incident-response) e [Relatórios de Incidentes](/pt/docs/incident-reports).

## DORA

O [Regulamento (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) abrange bancos, seguradoras, empresas de investimento e prestadores de serviços de criptoativos.

| Requisito | Capacidade do Rediacc |
|-------------|--------------------|
| Gestão do risco das TIC (art. 6.º) | Encriptação, isolamento, registo de auditoria e backup como camada de controlo técnico. |
| Proteção (art. 9.º) | Encriptação em repouso por repositório, isolamento por repositório, acesso apenas por SSH. |
| Deteção (art. 10.º) | Os detetores de anomalias para tráfego invulgar estão planeados e ainda não estão disponíveis nas contas alojadas pela Rediacc. O registo de auditoria apoia a revisão por utilizador e por equipa. |
| Resposta e recuperação (art. 11.º) | Forks para reversão e testes de recuperação, além de backup em vários destinos. |
| Risco de terceiros das TIC (art. 28.º a 30.º) | Os dados dos repositórios ficam na infraestrutura da instituição, exceto os backups alojados e o que o serviço de comandos alojado e o chat com IA leem. Os backups alojados são guardados encriptados na Cloudflare, uma empresa norte-americana. A utilização do serviço de conta do Rediacc pode ainda ter de ser registada como serviço de TIC. |
| Testes de resiliência (art. 24.º a 27.º) | Teste num fork em vez da produção. |

### Testar num fork

1. Faça fork do repositório de produção com `rdc repo fork`.
2. Execute os testes no fork.
3. Elimine o fork com `rdc repo delete name:tag`.

O fork é uma cópia na mesma máquina que contém dados de produção, pelo que os controlos de acesso e qualquer sanitização se lhe aplicam como à produção.

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Destinos de Backup](/pt/docs/backup-destinations)
- [Resposta a Incidentes de Segurança](/pt/docs/security-incident-response)
