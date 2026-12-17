---
title: "Conformidade com o PCI DSS"
description: "Como a encriptação, o isolamento por repositório e o registo de auditoria do Rediacc se relacionam com os requisitos do PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: pt
sourceHash: "ada48290802138bd"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

O PCI DSS v4.0.1 aplica-se a qualquer organização que guarde, trate ou transmita dados de titulares de cartões. Referência: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

O Rediacc é uma ferramenta de infraestrutura e não é um serviço certificado PCI. O seu isolamento de repositórios e a encriptação podem reduzir os sistemas que contêm dados de titulares de cartões. A delimitação do âmbito, as provas e a avaliação continuam a ser trabalho da organização com o seu avaliador.

## Correspondência com os requisitos

| Requisito | Capacidade do Rediacc |
|-------------|--------------------|
| Req. 1, controlos de segurança de rede | Cada repositório corre no seu próprio daemon Docker e rede, e os contentores de repositórios diferentes não comunicam. |
| Req. 2, configurações seguras | Os hooks de ciclo de vida do Rediaccfile tornam a configuração reproduzível. As credenciais de encriptação são geradas pelo operador. |
| Req. 3, proteger os dados de conta armazenados | Cada repositório é encriptado em repouso com a sua própria chave. |
| Req. 4, proteger os dados em trânsito | As operações remotas correm por SSH, e os backups transferem volumes encriptados. |
| Req. 6, desenvolvimento seguro | Um fork dá um ambiente de teste sem ligação à produção. Um fork continua a conter dados de produção, por isso sanitize-o ou trate-o como estando no âmbito. |
| Req. 7, restringir o acesso | O acesso a um repositório não dá acesso a outro. Autenticação por chave SSH. |
| Req. 8, identificar e autenticar | Chaves SSH, tokens de API com âmbito e associação a IP, autenticação de dois fatores opcional. |
| Req. 9, acesso físico | O cliente controla as máquinas. Os volumes encriptados são ilegíveis sem as credenciais. |
| Req. 10, registar e monitorizar | O registo de auditoria regista a autenticação, os tokens de API, o armazenamento de configuração, o licenciamento e as operações de máquinas, filtráveis por utilizador, equipa, tipo e data, com exportação JSON. |
| Req. 12.8, fornecedores terceiros | Os dados dos repositórios não são tratados pelo Rediacc. |

## Segmentação de rede

O isolamento é o comportamento predefinido de cada repositório, não um conjunto de regras de firewall a manter. Um repositório de processamento de pagamentos tem o seu próprio daemon Docker e rede, separados das outras aplicações da mesma máquina.

Saber se esta segmentação satisfaz o Req. 1 num determinado ambiente de dados de titulares de cartões é decisão do avaliador. Os controlos ao nível do anfitrião, a firewall da própria máquina e o acesso à máquina estão fora da fronteira do repositório.

## Âmbito

O autoalojamento pode reduzir o âmbito das seguintes formas:

- Nenhum fornecedor de nuvem fica no fluxo de dados de titulares de cartões através do Rediacc.
- As credenciais de encriptação ficam na configuração local do operador.
- O cliente gere a segurança física.

O serviço de contas do Rediacc trata dados da conta e de licenciamento, não o conteúdo dos repositórios. Mantenha os dados de titulares de cartões fora das entradas do armazenamento de configuração e dos nomes e etiquetas dos repositórios.

## Relacionado

- [Visão geral da conformidade](/pt/docs/legal-overview)
- [Arquitetura](/pt/docs/architecture)
- [Segurança da Conta](/pt/docs/account-security)
