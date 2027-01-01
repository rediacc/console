---
title: Atividade, Sessões e Definições
description: Reveja as sessões de início de sessão e os eventos da conta, e gira o perfil, a palavra-passe e a autenticação de dois fatores.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: pt
sourceHash: "26539a11dfb215b1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Atividade, Sessões e Definições

Duas páginas do portal tratam da segurança pessoal: a Atividade mostra quem fez o quê e a partir de onde, e as Definições da conta reúnem os dados de início de sessão.

## Atividade e sessões

A página Atividade, em **/account/activity**, lista todas as sessões iniciadas, com o endereço IP e o dispositivo.

- **Revogar** termina uma sessão.
- **Revoke other sessions** termina todas, exceto a atual.

Abaixo das sessões está o histórico de eventos, com um filtro por tipo, a origem e o autor de cada evento e **Ver detalhes** para o registo completo.

O histórico tem dois âmbitos. O pessoal mostra apenas os eventos do próprio membro. O da organização mostra os eventos de todos os membros aos proprietários e administradores, e um seletor de âmbito restringe-o à equipa atual ou alarga-o a todas as equipas.

O `rdc` acrescenta a este histórico os seus comandos nas máquinas. Um evento destes contém os nomes da máquina e da aplicação, o comando, o seu resultado e, após uma falha, um texto de erro. É conservado durante três meses. Num [servidor de conta self-hosted](/pt/docs/on-premise), é conservado durante tanto tempo como os outros eventos desse servidor.

## Definições da conta

O separador Account da caixa de diálogo de definições, em **/account/settings**, reúne os dados de início de sessão. Um resumo de segurança mostra o número de sessões ativas e o evento de segurança mais recente, com uma ligação para a Atividade.

- **Perfil.** O nome da empresa e o e-mail da conta. A alteração do e-mail é verificada por mensagem.
- **Nome de apresentação.** Uma alteração é submetida com um motivo e só produz efeito depois de um administrador a aprovar. Um pedido pendente ou rejeitado mostra a respetiva nota.
- **Palavra-passe.** Altere a palavra-passe atual ou defina uma numa conta que só inicia sessão com ligações mágicas.
- **Autenticação de dois fatores.** Ative uma aplicação de autenticação ou desative-a confirmando um código de verificação.
- **Relatórios de feedback.** Escolha se os relatórios de falhas da CLI são partilhados com os administradores da organização e se a consola se oferece para enviar um relatório de erro quando um problema do Rediacc causa uma falha.

## Relacionado

- [Segurança da Conta e API](/pt/docs/account-security)
- [Gestão de Conta](/pt/docs/account-management)
