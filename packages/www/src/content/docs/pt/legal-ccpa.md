---
title: "Conformidade com a CCPA"
description: "Como o modelo self-hosted da Rediacc responde aos requisitos da California Consumer Privacy Act relativos à proteção de dados dos consumidores."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: pt
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

A California Consumer Privacy Act (CCPA) é uma lei estadual que confere aos consumidores da Califórnia direitos sobre as suas informações pessoais, incluindo o direito de saber que dados são recolhidos, o direito de os eliminar e o direito de recusar a sua venda.

Referência: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Mapeamento dos Direitos dos Consumidores

A CCPA centra-se nos direitos dos consumidores relativos às informações pessoais. A Rediacc é uma ferramenta self-hosted implementada na sua infraestrutura, não um serviço de terceiros que recolhe ou vende dados de consumidores. A tabela seguinte mapeia os direitos da CCPA e a forma como a Rediacc apoia a conformidade da sua organização.

| Direito da CCPA | Requisito | Capacidade da Rediacc |
|-----------|-------------|-------------------|
| Direito de acesso (1798.100) | Divulgar categorias e finalidades dos dados recolhidos | Os registos de auditoria acompanham todas as operações com dados. Self-hosted: a sua organização mantém total visibilidade sobre os dados existentes em cada repositório. |
| Direito de eliminação (1798.105) | Eliminar informações pessoais do consumidor mediante pedido | `rdc repo delete` pára uma aplicação e remove o seu volume encriptado após pelo menos 7 dias. Para a apagar sem esta espera, uma pessoa acrescenta `--now` num terminal. Um fork eliminado é removido de imediato. [Apagamento](/pt/docs/legal-gdpr#erasure) indica as cópias que permanecem até serem tratadas. |
| Direito de recusa (1798.120) | Não vender nem partilhar informações pessoais | Os dados dos repositórios permanecem nos seus servidores. A Rediacc só os recebe como backups encriptados, se usar o seu armazenamento de backups alojado, e como aquilo que o serviço de comandos alojado e o chat com IA leem, se os utilizar. A Rediacc não vende informações pessoais. O armazenamento de configuração é encriptado no cliente, pelo que o seu servidor não o consegue ler. |
| Segurança de dados (1798.150) | Implementar medidas de segurança razoáveis | Encriptação AES-256 em repouso por repositório, isolamento de rede, acesso exclusivo por SSH, daemons Docker isolados, registo de auditoria. O armazenamento de configuração é encriptado no cliente. |

## Estatuto de Prestador de Serviços

A Rediacc não tem acesso aos dados de consumidores nos seus repositórios, exceto o que [o serviço de comandos alojado](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) e o chat com IA leem quando os utiliza. A sua equipa de TI opera a Rediacc na sua própria infraestrutura. A empresa Rediacc recebe, no entanto, dados da conta, dados de licenças e telemetria, como indica a [Política de Privacidade](/pt/privacy-policy), e configurações e backups encriptados se usar o seu armazenamento alojado. As implicações são as seguintes:

- Sem o serviço de comandos alojado e o chat com IA, a Rediacc não trata os dados dos repositórios nas máquinas do cliente
- Aos serviços alojados, como o armazenamento de configuração e de backups, o serviço de comandos alojado e o chat com IA, aplica-se o [Acordo de Tratamento de Dados](/pt/data-processing-agreement)
- As suas obrigações ao abrigo da CCPA são entre a sua organização e os seus consumidores

## Inventário de Dados

Cada repositório da Rediacc é uma unidade discreta e encriptada de dados com um GUID único. É possível inventariar com exatidão que dados existem e onde:

- `rdc machine status <machine> --repositories` lista todos os repositórios numa máquina com tamanho e estado de montagem
- Cada repositório está isolado ao nível do sistema de ficheiros, da rede e dos contentores
- As relações de fork são acompanhadas, permitindo identificar todas as cópias de um conjunto de dados

A CCPA exige o mapeamento de dados. O modelo de repositórios da Rediacc disponibiliza-o: um GUID por conjunto de dados, enumerável por máquina, com a linhagem dos forks registada.
