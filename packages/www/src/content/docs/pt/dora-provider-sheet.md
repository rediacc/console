---
title: "Ficha de informação do fornecedor para a DORA"
description: "Dados do fornecedor que uma entidade financeira copia para o seu registo de informação DORA: identidade jurídica, serviços, localização dos dados, subcontratantes, prazos de pré-aviso e lei aplicável."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: pt
sourceHash: "367e2d8e5ac3e08f"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

Esta ficha reúne o que uma entidade financeira abrangida pelo [Regulamento (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) costuma copiar para o seu registo de informação sobre um prestador terceiro de serviços de TIC (Regulamento de Execução (UE) 2024/2956, modelos B_02.02, B_05.01 e B_05.02). Descreve o que o Rediacc fornece hoje. O que está previsto mas ainda não foi lançado aparece indicado como previsto. A classificação do serviço, a avaliação de criticidade e o próprio registo continuam a cargo da entidade financeira. Para o mapeamento regulamentar, consulte [NIS2 e DORA](/pt/docs/legal-nis2-dora).

## Identidade do fornecedor

| Campo | Valor |
|---|---|
| Denominação social | {{legalName}} |
| País de registo | Estónia |
| Registo | {{registerName}} |
| Código de registo | {{registryCode}} |
| EUID | A confirmar com o extrato do registo comercial estónio; fornecido a pedido |
| Número de IVA | {{vatNumber}} |
| Morada da sede | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estónia |
| LEI | Não possui |

## Serviços e localização dos dados

### Serviços e tipos de registo

| Serviço | O que é | Tipo de serviço no registo |
|---|---|---|
| Serviço de conta alojado | O portal de conta e a API em `<region>.rediacc.cloud`: início de sessão, organizações, subscrições, emissão de licenças, armazenamento de configuração encriptado, armazenamento de backups alojado, registos de incidentes, o serviço de comandos alojado e o Assistente de IA. | S19, serviço alojado |
| Software on-premise | A CLI `rdc` e o agente Rediacc no servidor, executados pela entidade financeira nas suas próprias máquinas. Os dados dos repositórios permanecem nessas máquinas. | S13 (licença de software) com S03 (gestão e apoio de projetos de TIC) quando se contrata apoio |

As linhas aplicáveis dependem do que a entidade financeira utiliza. Os tipos de registo são um mapeamento sugerido. A escolha final cabe à entidade, segundo as suas próprias regras de registo.

### Opção on-premise

Os repositórios, os respetivos daemons Docker e os dados correm em máquinas operadas pela entidade financeira, e o `rdc` chega a elas por SSH. O Rediacc só trata os dados dos repositórios em execução quando a entidade utiliza [o serviço de comandos alojado](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ou o Assistente de IA. Os backups alojados, quando usados, são guardados pela Rediacc encriptados com chaves detidas pelo cliente. A utilização do serviço de conta alojado continua a ser opcional, para as funcionalidades de licença, configuração e backup. Consulte [Arquitetura](/pt/docs/architecture) e [Soberania dos dados](/pt/docs/legal-data-sovereignty).

### Localização dos dados

Uma conta pertence a uma região e permanece nela. A região é escolhida no registo e não pode ser alterada depois.

| Região | Domínio | Localização | Garantia de localização |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | União Europeia | Armazenamento de configuração, backups alojados e ficheiros de auditoria sob a jurisdição da UE, garantido pela Cloudflare. A localização da base de dados é uma indicação de preferência. |
| Estados Unidos | `us.rediacc.cloud` | Leste da América do Norte | Indicações de localização, em regime de melhor esforço |
| Ásia-Pacífico | `asia.rediacc.cloud` | Ásia-Pacífico | Indicações de localização, em regime de melhor esforço |

As localizações são regiões da Cloudflare, não centros de dados nomeados. O correio eletrónico transacional da região Ásia-Pacífico sai pelo ponto de acesso da UE. Os pormenores estão em [Regiões de dados](/pt/docs/data-regions).

## Subcontratantes e prazos de pré-aviso

### Subcontratantes

A lista corresponde à secção 7 do [Acordo de Tratamento de Dados](/pt/data-processing-agreement). Todas as entradas são subcontratantes diretos do Rediacc (nível 1 da cadeia). O Acordo de Tratamento de Dados não indica nenhum nível mais profundo.

| Subcontratante | País | Nível | Função |
|---|---|---|---|
| Cloudflare, Inc. | Estados Unidos; rede global | 1 | Alojamento do portal de conta e da API (Workers), da base de dados de contas (D1), do armazenamento de cópias de segurança alojado pela Rediacc e do armazenamento de objetos (R2), distribuição de conteúdos, DNS, proteção contra bots nos formulários (Turnstile), os contentores do serviço de comandos alojado e do Assistente de IA, e o armazenamento dos relatórios de atividade (Analytics Engine). Apenas se o cliente tiver aceitado o texto sobre a Rediacc AI: transmissão do chat à Anthropic (AI Gateway) e o registo destes pedidos, sem perguntas nem respostas |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | A região AWS que serve a região da conta | 1 | Envio de correio eletrónico transacional, como ligações de início de sessão, avisos e faturas |
| Hostinger | União Europeia (servidores virtuais) | 1 | Ponto de telemetria e observabilidade que recebe dados de telemetria e registos do serviço |
| Anthropic Ireland, Limited | Irlanda; tratamento nos Estados Unidos, na Europa, na Ásia e na Austrália, armazenamento nos Estados Unidos; para verificações de segurança, apoio e incidentes de segurança, também noutros países onde a Anthropic ou o seu grupo trabalham | 1 | Apenas se o cliente tiver aceitado o texto sobre a Rediacc AI: resposta ao chat com um modelo de IA |

Um fornecedor de modelos que um cliente liga ao Assistente de IA ou ao seu próprio agente de IA não é um subcontratante, porque o cliente o escolhe e tem o contrato com ele. Os fornecedores da Rediacc AI são subcontratantes, porque a Rediacc os escolhe e tem o contrato com eles.

### Prazos de pré-aviso

| Evento | Prazo |
|---|---|
| Adição ou substituição de um subcontratante | Pelo menos 30 dias antes da alteração, mediante atualização do Acordo de Tratamento de Dados e notificação para o e-mail da conta. Uma objeção razoável dentro desse prazo pode levar à cessação dos serviços afetados, com reembolso das taxas pagas antecipadamente. Para a Rediacc AI, um proprietário ou administrador autoriza as duas empresas indicadas no respetivo texto ao aceitá-lo, e elas podem trabalhar a partir desse momento. |
| Alteração substancial dos Termos de Serviço | Pelo menos 30 dias antes de produzir efeitos |
| Alteração de preços | Pelo menos 30 dias (mensal) ou 60 dias (anual) antes do período de faturação em que se aplica |
| Sanação de um incumprimento substancial antes da cessação | 30 dias após um aviso em forma de texto |
| Exportação dos dados da conta após a cessação | Em 30 dias, seguindo-se a eliminação dos sistemas ativos |
| Incidente de segurança na Rediacc | Alerta precoce em 24 horas e notificação em 72 horas após a Rediacc ter conhecimento. Relatório final no prazo de um mês após a notificação, ou no prazo de 14 dias após estar disponível uma medida corretiva ou de atenuação para uma vulnerabilidade ativamente explorada. Consulte [Resposta a Incidentes de Segurança](/pt/docs/security-incident-response). |

A Rediacc faz o melhor esforço para enviar um primeiro aviso, nas 4 horas seguintes a ter conhecimento, às organizações com uma adenda DORA assinada. Continua a ser um melhor esforço e não uma garantia até existirem um suplente designado e uma segunda via de alerta. O alerta precoce em 24 horas aplica-se a todas as organizações.

## Lei aplicável

Os Termos de Serviço regem-se pelas leis da República da Estónia. Sem prejuízo das disposições dos Termos sobre litígios, o Tribunal do Condado de Harju (Harju Maakohus), em Tallinn, tem competência exclusiva. A secção sobre arbitragem aplica-se apenas a clientes cujo estabelecimento principal se situe nos Estados Unidos.

## Notificações de incidentes e contacto

### Contacto para incidentes

| Finalidade | Contacto |
|---|---|
| Incidentes de segurança e comunicação de vulnerabilidades | [security@rediacc.com](mailto:security@rediacc.com) |
| Questões sobre contrato, proteção de dados e subcontratantes | [contact@rediacc.com](mailto:contact@rediacc.com) |

Os avisos de incidente da Rediacc chegam aos proprietários e administradores de uma organização afetada no portal e por e-mail, e ao seu contacto de segurança por e-mail. Com uma adenda DORA assinada, o endereço de contacto DORA da organização, se estiver definido, também recebe o e-mail. Cada aviso identifica a Rediacc com a sua denominação social e código de registo, para o relatório da própria entidade financeira.

### O que fica a cargo da entidade financeira

- O registo de informação e a respetiva avaliação de criticidade.
- A classificação dos incidentes e a escolha do que comunicar à autoridade competente.
- Os termos contratuais além desta ficha, o programa de testes e a informação ao órgão de administração.
