---
title: Administração de Contactos, Feedback e Newsletter
description: Como os administradores root analisam as mensagens de contacto, os relatórios de feedback da CLI, os subscritores da newsletter e as transferências de materiais de captação.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: pt
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administração de Contactos, Feedback e Newsletter

Estas páginas exclusivas de root, em **/account/admin**, reúnem o que os visitantes e os utilizadores enviam.

## Contacto

| Página | Caminho | Utilização |
|---|---|---|
| Visão geral | `/account/admin/contact` | Contagens de envios do formulário de contacto: total, últimos sete dias e por assunto |
| Envios | `/account/admin/contact/submissions` | Cada mensagem com nome, assunto, origem e idioma. Filtre por estado (new, read, replied, archived) e por assunto. Defina um estado ou elimine uma mensagem |

## Feedback

O feedback vem do comando `rdc feedback`.

| Página | Caminho | Utilização |
|---|---|---|
| Visão geral | `/account/admin/feedback` | Impressões digitais distintas e total de ocorrências, com uma ligação para os relatórios |
| Relatórios | `/account/admin/feedback/reports` | Relatórios agrupados por impressão digital, com comando, erro, ocorrências, autores, organizações, versões e primeira e última ocorrência. Altere aqui o estado de um grupo. Um grupo corrigido regista a versão que o corrigiu |

## Newsletter

| Página | Caminho | Utilização |
|---|---|---|
| Crescimento | `/account/admin/newsletter` | Subscritores por origem, taxa de conversão e transferências de materiais de captação |
| Subscritores | `/account/admin/newsletter/subscribers` | Subscritores com origem, idioma e estado (pending, confirmed ou unsubscribed). Filtre por estado ou origem e elimine um subscritor |
| Materiais de captação | `/account/admin/newsletter/lead-magnets` | Transferências dos recursos protegidos do site, com o material e a data |

## Relacionado

- [Portal de Administração](/pt/docs/admin-portal)
- [Administração de Parceiros](/pt/docs/admin-portal-partners)
