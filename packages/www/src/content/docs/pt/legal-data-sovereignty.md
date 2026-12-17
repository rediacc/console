---
title: "Soberania dos Dados"
description: "Como a arquitetura autoalojada do Rediacc apoia os requisitos de residência e soberania dos dados em jurisdições de todo o mundo."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: pt
sourceHash: "368ad40858af1a1b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Muitos países exigem que os dados pessoais sejam guardados e tratados dentro das fronteiras nacionais, ou restringem as transferências para o estrangeiro. Os dados dos repositórios no Rediacc ficam nas máquinas que o cliente escolhe, pelo que colocar essas máquinas na jurisdição exigida mantém esses dados lá. Os forks são feitos na mesma máquina, e os backups vão apenas para os destinos que o cliente configura.

Esta página lista as leis envolvidas. Saber se uma implementação concreta satisfaz uma lei depende do local onde estão as máquinas e os destinos de backup, o que o cliente decide.

## O que o autoalojamento muda

| Propriedade | SaaS alojado | Rediacc autoalojado |
|----------|-------------|---------------------|
| Localização dos dados dos repositórios | Centros de dados do fornecedor | As máquinas do cliente |
| Transferência transfronteiriça dos dados dos repositórios | Depende do fornecedor | Nenhuma, a menos que o cliente escolha um destino de backup no estrangeiro |
| Credenciais de encriptação | Frequentemente geridas pelo fornecedor | Guardadas na configuração local do operador |
| Cópias de staging | Podem sair do controlo do cliente | Fork na mesma máquina |

## O que não é local

O serviço de contas do Rediacc (portal, licenciamento, registo de auditoria, armazenamento de configuração opcional) é alojado pelo Rediacc na região escolhida no registo. Contém dados da conta e blobs de configuração encriptados, não dados de repositórios. Consulte [Regiões de Dados](/pt/docs/data-regions) para saber onde vive cada tipo de dados e que localizações são garantidas ou de melhor esforço.

## Jurisdições

Cada entrada indica a lei e o tipo de regra a que o autoalojamento responde. Verifique o texto em vigor antes de se basear nele.

| Jurisdição | Lei | Regra relevante |
|--------------|-----|---------------|
| União Europeia | [RGPD](https://gdpr-info.eu/) | As transferências para fora da UE/EEE precisam de um mecanismo de transferência. Consulte [Conformidade com o RGPD](/pt/docs/legal-gdpr). |
| China | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | As transferências transfronteiriças podem exigir uma avaliação de segurança. |
| Brasil | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Medidas de segurança e transferências internacionais restritas. |
| Índia | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | As transferências podem ser restringidas a países listados. |
| Turquia | [KVKK](https://kvkk.gov.tr/en/) | As transferências internacionais são restritas. |
| Coreia do Sul | [PIPA](https://www.pipc.go.kr/eng/index.do) | Encriptação dos dados pessoais em armazenamento e transmissão. |
| Japão | [APPI](https://www.ppc.go.jp/en/legal/) | As transferências exigem proteção adequada no destinatário. |
| Austrália | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 sobre divulgação no estrangeiro e APP 11 sobre segurança. |
| Emirados Árabes Unidos | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Medidas de segurança e transferências restritas. |
| Arábia Saudita | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Restrições às transferências e expectativas de localização. |
| Singapura | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Segurança razoável e limites às transferências. |
| Rússia | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Os dados pessoais de cidadãos russos são guardados em servidores na Rússia. |

Para as leis que exigem encriptação ou medidas de segurança, a encriptação em repouso por repositório e o isolamento por repositório são as medidas técnicas que o Rediacc oferece.

## Manter os dados dentro da jurisdição

1. Execute as máquinas no país ou região exigidos.
2. Aponte os destinos de backup para armazenamento na mesma jurisdição. Consulte [Destinos de Backup](/pt/docs/backup-destinations).
3. Escolha a região da conta que corresponde ao requisito legal. A escolha é permanente.

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Regiões de Dados](/pt/docs/data-regions)
- [Conformidade com o RGPD](/pt/docs/legal-gdpr)
