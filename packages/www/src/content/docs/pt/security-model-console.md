---
title: "Modelo de Segurança: Consola, Máquinas e Navegador"
description: "Como o serviço de comandos, os passes de máquina e o navegador protegem os segredos, e o que nenhuma conceção consegue impedir."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: pt
sourceHash: "af1132aef1930d98"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Modelo de segurança: consola, máquinas e navegador

Esta página trata do que protege um comando executado a partir da consola web, de como as pessoas chegam às máquinas e do que o navegador guarda. O modelo mais amplo está em [Modelo de segurança](/pt/docs/security-model).

## O serviço de comandos

O serviço de comandos executa comandos para a [consola web](/pt/docs/web-console) ([Proxy e Executor](/pt/docs/proxy-and-executor)).

- O navegador verifica a chave assinada do serviço, fixada na aplicação web e na CLI, antes de lhe selar o que quer que seja.
- O que o navegador sela fica associado à sessão, à organização e ao alvo.
- As sessões terminam após 30 minutos de inatividade e 8 horas no máximo.
- Cada comando e o seu resultado são selados de ponta a ponta. O serviço recebe apenas o que cada comando precisa, e o trabalho autónomo recebe apenas as máquinas e os repositórios aprovados para ele.
- Uma máquina sem identidade de anfitrião registada é recusada até um administrador a registar uma vez: analisar e depois confirmar.

O serviço alojado vê apenas o que um comando precisa, durante minutos. Um serviço autoalojado e a CLI correm nos anfitriões da própria organização, pelo que nenhum sistema do Rediacc vê o segredo.

## Acesso às máquinas

As pessoas chegam às máquinas com passes de máquina de curta duração: certificados SSH válidos durante cerca de 8 horas, emitidos por uma autoridade que os administradores detêm. Um membro removido perde o acesso às máquinas quando o passe expira, ou de imediato através do corte de emergência.

## No navegador

- A chave da organização fica dentro de um worker em segundo plano e não pode ser exportada.
- As páginas mostram os segredos mascarados e revelam um valor de cada vez, durante 2 minutos.
- Uma política de segurança de conteúdo rigorosa só permite scripts da própria origem da aplicação web.

## O que nenhuma conceção consegue impedir

- As ferramentas de programador no navegador desbloqueado da própria pessoa.
- Um script a correr na página enquanto está desbloqueada.
- Uma aplicação web maliciosa servida por um servidor não fidedigno.
- Extensões do navegador com acesso à página.

## Relacionado

- [Modelo de segurança](/pt/docs/security-model)
- [Consola web](/pt/docs/web-console)
- [Proxy e Executor](/pt/docs/proxy-and-executor)
