---
title: Aplicação móvel
description: Alertas no navegador e na app da loja, a definição do servidor, o desbloqueio com o telemóvel e as versões de teste não assinadas da app Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: pt
sourceHash: "3f0caea4971b12db"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Aplicação móvel

A app Rediacc é um invólucro nativo leve em torno do portal web. Abre o portal do servidor que aloja a conta, pelo que cada ecrã corresponde a esse servidor.

## Alertas

Os alertas transportam apenas identificadores, nunca dados de repositórios, e abrem a aprovação, o caso ou a conversa automatizada que indicam.

- **Os alertas do navegador** funcionam em qualquer instalação. O portal pode ser instalado como app a partir do navegador, e o navegador mostra uma notificação do sistema mesmo com o separador fechado. Ativam-se no cartão de definições.
- **Os alertas da app da loja** são notificações nativas enviadas a partir da cloud Rediacc. As instalações geridas por uma empresa só os retransmitem depois de o administrador ativar a retransmissão. A retransmissão leva um identificador de instalação e um identificador opaco, nunca conteúdo.

## Escolher o servidor

O primeiro ecrã pergunta em que servidor Rediacc está a conta. A cloud Rediacc oferece eu, us e asia. Uma empresa que executa o Rediacc por conta própria introduz o seu endereço, por exemplo `https://portal.example.com`. O endereço é verificado com a informação pública do servidor e a versão da sua API antes de ser guardado. Podem guardar-se vários servidores, e a app abre o selecionado.

## Desbloqueio com o telemóvel

O desbloqueio da configuração usa uma passkey do telemóvel. A chave é desbloqueada no telemóvel e o servidor nunca a vê. Num servidor personalizado, o iOS inicia sessão através da folha de autenticação web do sistema, nas páginas do próprio servidor.

## Versões não assinadas

As versões de teste não são assinadas até existirem contas de loja: um APK de depuração Android, um pacote Android e uma versão para o simulador iOS. A [página de transferências](/pt/downloads) lista-as com as respetivas somas SHA-256, e uma versão deve ser verificada com a sua soma antes de ser instalada. As versões Android correm num emulador com um fornecedor de credenciais de teste, pelo que o fluxo de desbloqueio é testado sem telemóvel físico.
