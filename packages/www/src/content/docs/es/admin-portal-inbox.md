---
title: Administración de contacto, comentarios y boletín
description: Cómo los administradores root revisan los mensajes de contacto, los informes de comentarios de la CLI, los suscriptores del boletín y las descargas de recursos de captación.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: es
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administración de contacto, comentarios y boletín

Estas páginas exclusivas de root, bajo **/account/admin**, reúnen lo que envían los visitantes y los usuarios.

## Contacto

| Página | Ruta | Uso |
|---|---|---|
| Overview | `/account/admin/contact` | Recuentos de envíos del formulario de contacto: total, últimos siete días y por asunto |
| Submissions | `/account/admin/contact/submissions` | Cada mensaje con nombre, asunto, origen e idioma. Filtra por estado (nuevo, leído, respondido, archivado) y por asunto. Asigna un estado o elimina un mensaje |

## Comentarios

Los comentarios llegan desde el comando `rdc feedback`.

| Página | Ruta | Uso |
|---|---|---|
| Overview | `/account/admin/feedback` | Huellas distintas y total de apariciones, con un enlace a los informes |
| Reports | `/account/admin/feedback/reports` | Informes agrupados por huella con comando, error, apariciones, autores, organizaciones, versiones, y primera y última vez visto. Aquí se cambia el estado de un grupo. Un grupo corregido registra la versión que lo solucionó |

## Boletín

| Página | Ruta | Uso |
|---|---|---|
| Growth | `/account/admin/newsletter` | Suscriptores por origen, tasa de conversión y descargas de recursos de captación |
| Subscribers | `/account/admin/newsletter/subscribers` | Suscriptores con origen, idioma y estado (pendiente, confirmado o dado de baja). Filtra por estado u origen y elimina un suscriptor |
| Lead magnets | `/account/admin/newsletter/lead-magnets` | Descargas de los recursos restringidos del sitio web, con el recurso y la fecha |

## Relacionado

- [Portal de administración](/es/docs/admin-portal)
- [Administración de partners](/es/docs/admin-portal-partners)
