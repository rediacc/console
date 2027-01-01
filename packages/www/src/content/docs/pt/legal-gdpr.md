---
title: "Conformidade com o RGPD"
description: "Como a arquitetura autoalojada do Rediacc se relaciona com os requisitos do RGPD em matéria de proteção de dados e privacidade."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: pt
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

O Regulamento Geral sobre a Proteção de Dados (RGPD) rege a forma como os dados pessoais de indivíduos na UE são recolhidos, tratados e conservados. Texto integral: [Regulamento (UE) 2016/679](https://gdpr-info.eu/).

O Rediacc é autoalojado, pelo que os dados dos repositórios ficam nas máquinas do cliente e é o cliente que decide o que contêm. Esta página relaciona os artigos relevantes com o comportamento do produto. A responsabilidade jurídica continua a ser do responsável pelo tratamento.

## Correspondência com os artigos

| Artigo | Requisito | Capacidade do Rediacc |
|---------|-------------|--------------------|
| [Art. 5.º](https://gdpr-info.eu/art-5-gdpr/), princípios | Minimização, integridade, confidencialidade | Os forks são feitos na mesma máquina, sem transferência pela rede. Cada repositório é encriptado em repouso com a sua própria chave. |
| [Art. 17.º](https://gdpr-info.eu/art-17-gdpr/), apagamento | Eliminar dados pessoais a pedido | O `rdc repo delete` pára uma aplicação, e a sua máquina remove o disco após pelo menos 7 dias, ou de imediato quando uma pessoa acrescenta `--now`. Consulte Apagamento abaixo. |
| [Art. 25.º](https://gdpr-info.eu/art-25-gdpr/), desde a conceção | Privacidade por defeito | A encriptação está sempre ativa. Os repositórios estão isolados uns dos outros. O armazenamento de configuração é encriptado no cliente. |
| [Art. 28.º](https://gdpr-info.eu/art-28-gdpr/), subcontratante | Tratamento por terceiros | Os forks e clones ficam nas máquinas do cliente. Os backups vão para destinos que o cliente escolhe; o armazenamento alojado da Rediacc corre na Cloudflare, uma empresa norte-americana, e recebe-os encriptados. A Rediacc é o subcontratante do que o serviço de comandos alojado e o chat com IA leem. |
| [Art. 30.º](https://gdpr-info.eu/art-30-gdpr/), registos | Registos de tratamento | O registo de auditoria abrange a autenticação, os tokens de API, as operações do armazenamento de configuração, o licenciamento e as operações de máquinas, com exportação JSON a partir da página de atividade do portal. |
| [Art. 32.º](https://gdpr-info.eu/art-32-gdpr/), segurança | Medidas técnicas adequadas | Encriptação em repouso, isolamento por repositório, acesso às máquinas apenas por SSH, tokens de API com âmbito e autenticação de dois fatores opcional. |
| [Art. 33.º](https://gdpr-info.eu/art-33-gdpr/), notificação de violações | Notificação em 72 horas | Os relógios dos incidentes contam 72 horas desde o conhecimento, e os relatórios por fases mapeiam os seus campos para o art. 33.º, n.º 3. |

## Apagamento

Um pedido diz normalmente respeito a uma só pessoa. Elimine os registos dessa pessoa na própria aplicação. As cópias feitas antes ainda os contêm: forks, backups e os discos indicados abaixo.

O `rdc repo delete` pára uma aplicação, e a sua máquina conserva o volume encriptado durante pelo menos 7 dias, para que um erro possa ser desfeito. Para apagar uma aplicação sem esta espera, uma pessoa executa `rdc repo delete <repo>@<machine> --now` num terminal. O mesmo comando termina a espera de uma aplicação que já foi eliminada. O volume de um fork é removido de imediato.

O seguinte sobrevive ao volume, a menos que seja tratado:

- **Os backups na nuvem** expiram algum tempo depois da eliminação, se uma pessoa a tiver aprovado. Depois de uma eliminação sem essa aprovação, por exemplo por um script ou uma IA, ficam até que uma pessoa os elimine com `rdc backup purge`. Uma pessoa acrescenta `--now --purge-backups` para que sejam eliminados mais cedo: a eliminação começa quando termina o [atraso das eliminações](/pt/docs/backup-restore-retention#delayed-destruction) definido na conta, por omissão após 7 dias. Com um atraso de 0, começa de imediato.
- **As entradas de configuração.** A entrada de configuração de uma aplicação ou de um fork eliminados permanece, com a chave de disco que abre os seus backups, até ser purgada, por exemplo com `rdc repo admin archive purge <name>`. Depois de `--now`, o comando mostra como apagar também a chave.
- **Discos antigos depois de uma mudança.** O `rdc repo migrate` deixa o disco antigo na máquina antiga durante pelo menos 7 dias, e com `--keep-source` até que uma pessoa o elimine. O `rdc repo deleted list` mostra cada disco que é conservado, com o momento mais cedo da sua remoção.
- **Cópias que foram postas de lado.** Uma cópia que um push ou um pull [pôs de lado](/pt/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) fica até que uma pessoa a elimine.

As cópias noutras máquinas, os backups noutros destinos e as exportações continuam a ser do cliente para remover.

## Notificação de violações

Nos planos pagos, a Resposta a Incidentes inicia os relógios de 24 horas e 72 horas quando um incidente é declarado. O mês para o relatório final conta a partir da notificação. Os registos de fluxos de rede dos repositórios escolhidos estão planeados e ainda não estão disponíveis nas contas alojadas pela Rediacc. Mostram o volume e o destino, não o conteúdo. Saber se uma violação é notificável, e o que se apresenta, continua a ser uma avaliação do responsável pelo tratamento. Consulte [Relatórios de Incidentes](/pt/docs/incident-reports).

## Cópias fora de produção

Um fork da produção leva os dados de produção. O hook `up()` do Rediaccfile pode executar scripts de sanitização depois de um fork, como remover dados pessoais das bases de dados e tokens das sessões, para que as cópias de desenvolvimento tenham a estrutura sem identidades. O Rediacc não executa esses scripts automaticamente; são do próprio cliente.

## Responsável pelo tratamento e subcontratante

Quanto aos dados dos repositórios, o cliente é responsável pelo tratamento e subcontratante. Quanto àquilo que [o serviço de comandos alojado](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e o chat com IA leem dos repositórios, o Rediacc é o subcontratante. Se a organização tiver aceitado o texto sobre a Rediacc AI, a Anthropic Ireland, Limited responde ao chat como subcontratante ulterior da Rediacc, e a Cloudflare, Inc. transmite-o. O Rediacc opera o serviço de conta, que trata dados da conta, como e-mails de membros, registos de licenciamento e eventos de auditoria, e guarda configurações e backups alojados que são encriptados com chaves detidas pelo cliente. O serviço corre na Cloudflare, uma empresa norte-americana, a menos que o cliente o execute no seu próprio servidor. A escolha da região é permanente: consulte [Regiões de Dados](/pt/docs/data-regions).

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Soberania dos Dados](/pt/docs/legal-data-sovereignty)
- [Armazenamento de Configuração](/pt/docs/config-storage)
