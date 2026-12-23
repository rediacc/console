---
title: "Conformidade com o RGPD"
description: "Como a arquitetura autoalojada do Rediacc se relaciona com os requisitos do RGPD em matéria de proteção de dados e privacidade."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: pt
sourceHash: "549b31c0d446ca2d"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

O Regulamento Geral sobre a Proteção de Dados (RGPD) rege a forma como os dados pessoais de indivíduos na UE são recolhidos, tratados e conservados. Texto integral: [Regulamento (UE) 2016/679](https://gdpr-info.eu/).

O Rediacc é autoalojado, pelo que os dados dos repositórios ficam nas máquinas do cliente e é o cliente que decide o que contêm. Esta página relaciona os artigos relevantes com o comportamento do produto. A responsabilidade jurídica continua a ser do responsável pelo tratamento.

## Correspondência com os artigos

| Artigo | Requisito | Capacidade do Rediacc |
|---------|-------------|--------------------|
| [Art. 5.º](https://gdpr-info.eu/art-5-gdpr/), princípios | Minimização, integridade, confidencialidade | Os forks são feitos na mesma máquina, sem transferência pela rede. Cada repositório é encriptado em repouso com a sua própria chave. |
| [Art. 17.º](https://gdpr-info.eu/art-17-gdpr/), apagamento | Eliminar dados pessoais a pedido | O `rdc repo delete` remove um repositório e os seus dados da máquina. Consulte Apagamento abaixo para os backups. |
| [Art. 25.º](https://gdpr-info.eu/art-25-gdpr/), desde a conceção | Privacidade por defeito | A encriptação está sempre ativa. Os repositórios estão isolados uns dos outros. O armazenamento de configuração é encriptado no cliente. |
| [Art. 28.º](https://gdpr-info.eu/art-28-gdpr/), subcontratante | Tratamento por terceiros | Os forks e clones ficam nas máquinas do cliente. Os backups vão para destinos que o cliente escolhe; o armazenamento alojado da Rediacc corre na Cloudflare, uma empresa norte-americana, e recebe-os encriptados. |
| [Art. 30.º](https://gdpr-info.eu/art-30-gdpr/), registos | Registos de tratamento | O registo de auditoria abrange a autenticação, os tokens de API, as operações do armazenamento de configuração, o licenciamento e as operações de máquinas, com exportação JSON a partir da página de atividade do portal. |
| [Art. 32.º](https://gdpr-info.eu/art-32-gdpr/), segurança | Medidas técnicas adequadas | Encriptação em repouso, isolamento por repositório, acesso às máquinas apenas por SSH, tokens de API com âmbito e autenticação de dois fatores opcional. |
| [Art. 33.º](https://gdpr-info.eu/art-33-gdpr/), notificação de violações | Notificação em 72 horas | Os relógios dos incidentes contam 72 horas desde o conhecimento, e os relatórios por fases mapeiam os seus campos para o art. 33.º, n.º 3. |

## Apagamento

O `rdc repo delete` remove o volume do repositório na máquina. Duas coisas sobrevivem-lhe, a menos que sejam tratadas:

- **Os backups na nuvem** expiram pela sua própria agenda. Acrescente `--purge-backups` para os eliminar de imediato.
- **As entradas de configuração arquivadas.** A entrada de configuração de um fork eliminado continua restaurável até ser purgada com `rdc repo admin archive purge <name>`, que elimina também a sua chave de disco.

As cópias noutras máquinas, os backups noutros destinos e as exportações continuam a ser do cliente para remover.

## Notificação de violações

Nos planos pagos, a Resposta a Incidentes regista dados de fluxos de rede dos repositórios escolhidos, fornece uma linha cronológica de investigação e inicia os relógios de 24 horas, 72 horas e um mês quando um incidente é declarado. Os registos de fluxo mostram o volume e o destino, não o conteúdo. Saber se uma violação é notificável, e o que se apresenta, continua a ser uma avaliação do responsável pelo tratamento. Consulte [Relatórios de Incidentes](/pt/docs/incident-reports).

## Cópias fora de produção

Um fork da produção leva os dados de produção. O hook `up()` do Rediaccfile pode executar scripts de sanitização depois de um fork, como remover dados pessoais das bases de dados e tokens das sessões, para que as cópias de desenvolvimento tenham a estrutura sem identidades. O Rediacc não executa esses scripts automaticamente; são do próprio cliente.

## Responsável pelo tratamento e subcontratante

Quanto aos dados dos repositórios, o cliente é responsável pelo tratamento e subcontratante. O Rediacc opera o serviço de contas, que trata dados da conta, como e-mails de membros, registos de licenciamento e eventos de auditoria, e guarda configurações e backups alojados que são encriptados com chaves detidas pelo cliente. O serviço corre na Cloudflare, uma empresa norte-americana, a menos que o cliente o execute no seu próprio servidor. A escolha da região é permanente: consulte [Regiões de Dados](/pt/docs/data-regions).

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Soberania dos Dados](/pt/docs/legal-data-sovereignty)
- [Armazenamento de Configuração](/pt/docs/config-storage)
