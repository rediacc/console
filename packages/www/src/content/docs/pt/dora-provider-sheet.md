---
title: "Ficha de informação do fornecedor para a DORA"
description: "Dados do fornecedor que uma entidade financeira copia para o seu registo de informação DORA: identidade jurídica, serviços, localização dos dados, subcontratantes, prazos de pré-aviso e lei aplicável."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: pt
sourceHash: "b9b586bdb0b8506b"
sourceCommit: "54a95e4e9723196587d88381ced36b0292ce7682"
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
| LEI | Não possui; disponível a pedido |

## Serviços e localização dos dados

### Serviços e tipos de registo

| Serviço | O que é | Tipo de serviço no registo |
|---|---|---|
| Serviço de conta alojado | O portal de conta e a API em `<region>.rediacc.cloud`: início de sessão, organizações, subscrições, emissão de licenças, armazenamento de configuração encriptado, armazenamento de backups alojado e registos de incidentes. | S19, serviço alojado |
| Software on-premise | A CLI `rdc` e o agente Rediacc no servidor, executados pela entidade financeira nas suas próprias máquinas. Os dados dos repositórios permanecem nessas máquinas. | S13 (licença de software) com S03 (gestão e apoio de projetos de TIC) quando se contrata apoio |

As linhas aplicáveis dependem do que a entidade financeira utiliza. Os tipos de registo são um mapeamento sugerido. A escolha final cabe à entidade, segundo as suas próprias regras de registo.

### Opção on-premise

Os repositórios, os respetivos daemons Docker e os dados correm em máquinas operadas pela entidade financeira, e o `rdc` chega a elas por SSH. O Rediacc não trata os dados dos repositórios em execução. Os backups alojados, quando usados, são guardados pela Rediacc encriptados com chaves detidas pelo cliente. A utilização do serviço de conta alojado continua a ser opcional, para as funcionalidades de licença, configuração e backup. Consulte [Arquitetura](/pt/docs/architecture) e [Soberania dos dados](/pt/docs/legal-data-sovereignty).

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
| Cloudflare, Inc. | Estados Unidos; rede global | 1 | Alojamento do portal de conta e da API (Workers), da base de dados de contas (D1), do armazenamento de backups e de objetos (R2), distribuição de conteúdos, DNS e proteção contra bots nos formulários (Turnstile) |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | A região AWS que serve a região da conta | 1 | Envio de correio eletrónico transacional, como ligações de início de sessão, avisos e faturas |
| Hostinger | União Europeia (servidores virtuais) | 1 | Ponto de telemetria e observabilidade que recebe dados de telemetria e registos do serviço |

Um fornecedor de modelos que o cliente liga a um agente de IA não é subcontratante, porque o Rediacc nem o escolhe nem lhe dá instruções.

### Prazos de pré-aviso

| Evento | Prazo |
|---|---|
| Adição ou substituição de um subcontratante | Pelo menos 30 dias antes da alteração, mediante atualização do Acordo de Tratamento de Dados e notificação para o e-mail da conta. Uma objeção razoável dentro desse prazo pode levar à cessação dos serviços afetados, com reembolso das taxas pagas antecipadamente. |
| Alteração substancial dos Termos de Serviço | Pelo menos 30 dias antes de produzir efeitos |
| Alteração de preços | 30 dias, com efeito no início do período de faturação seguinte |
| Correção de uma violação substancial antes da cessação | 30 dias após notificação escrita |
| Exportação dos dados da conta após a cessação | Em 30 dias, seguindo-se a eliminação dos sistemas ativos |
| Incidente de segurança no Rediacc | Aviso prévio em 24 horas, notificação em 72 horas e relatório final no prazo de um mês após a notificação, contados a partir do conhecimento do incidente pelo Rediacc. Consulte [Resposta a incidentes de segurança](/pt/docs/security-incident-response). |

Uma primeira notificação, em regime de melhor esforço, em 4 horas após o conhecimento da Rediacc, para organizações com perfil DORA, está prevista mas ainda não foi lançada. Continua a ser um melhor esforço e não uma garantia até existirem um suplente designado e uma segunda via de alerta. Até ao lançamento, o aviso prévio de 24 horas aplica-se a todas as organizações.

## Lei aplicável

Os Termos de Serviço regem-se pelas leis da República da Estónia. Sem prejuízo das disposições dos Termos sobre litígios, o Tribunal do Condado de Harju (Harju Maakohus), em Tallinn, tem competência exclusiva. A secção sobre arbitragem aplica-se apenas a clientes cujo estabelecimento principal se situe nos Estados Unidos.

## Notificações de incidentes e contacto

### Contacto para incidentes

| Finalidade | Contacto |
|---|---|
| Incidentes de segurança e comunicação de vulnerabilidades | [security@rediacc.com](mailto:security@rediacc.com) |
| Questões sobre contrato, proteção de dados e subcontratantes | [contact@rediacc.com](mailto:contact@rediacc.com) |

As notificações de incidentes do Rediacc chegam aos proprietários, aos administradores e ao contacto de segurança da organização afetada, no portal e por e-mail. Um endereço de contacto DORA próprio por organização está previsto mas ainda não foi lançado.

### Previsto e ainda não lançado

- Uma primeira notificação, em regime de melhor esforço, em 4 horas após o conhecimento para organizações com perfil DORA.
- Um endereço de contacto DORA por organização, como destinatário das notificações de incidentes.
- Rascunhos de relatórios de incidentes DORA nos modelos da Comissão, para a comunicação própria da entidade financeira.
- O bloco de identificação do Rediacc (denominação social, código de registo, EUID e LEI, quando existir) impresso em cada notificação de incidente.

### O que fica a cargo da entidade financeira

- O registo de informação e a respetiva avaliação de criticidade.
- A classificação dos incidentes e a escolha do que comunicar à autoridade competente.
- Os termos contratuais além desta ficha, o programa de testes e a informação ao órgão de administração.
