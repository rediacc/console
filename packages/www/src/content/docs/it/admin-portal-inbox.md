---
title: Amministrazione di contatti, feedback e newsletter
description: Come gli amministratori root esaminano i messaggi di contatto, le segnalazioni di feedback dalla CLI, gli iscritti alla newsletter e i download dei lead magnet.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: it
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Amministrazione di contatti, feedback e newsletter

Queste pagine riservate al root, sotto **/account/admin**, raccolgono ciò che visitatori e utenti inviano.

## Contatti

| Pagina | Percorso | Uso |
|---|---|---|
| Overview | `/account/admin/contact` | Conteggi degli invii del modulo di contatto: totale, ultimi sette giorni e per oggetto |
| Submissions | `/account/admin/contact/submissions` | Ogni messaggio con nome, oggetto, origine e lingua. Filtra per stato (new, read, replied, archived) e oggetto. Imposta uno stato o elimina un messaggio |

## Feedback

Il feedback arriva dal comando `rdc feedback`.

| Pagina | Percorso | Uso |
|---|---|---|
| Overview | `/account/admin/feedback` | Impronte distinte e occorrenze totali, con un link alle segnalazioni |
| Reports | `/account/admin/feedback/reports` | Segnalazioni raggruppate per impronta con comando, errore, occorrenze, autori, organizzazioni, versioni, prima e ultima comparsa. Qui si cambia lo stato di un gruppo. Un gruppo risolto registra la versione che lo ha corretto |

## Newsletter

| Pagina | Percorso | Uso |
|---|---|---|
| Growth | `/account/admin/newsletter` | Iscritti per origine, tasso di conversione e download dei lead magnet |
| Subscribers | `/account/admin/newsletter/subscribers` | Iscritti con origine, lingua e stato (pending, confirmed o unsubscribed). Filtra per stato o origine, ed elimina un iscritto |
| Lead magnets | `/account/admin/newsletter/lead-magnets` | Download delle risorse del sito ad accesso controllato, con il magnet e la data |

## Correlati

- [Portale di amministrazione](/it/docs/admin-portal)
- [Amministrazione dei partner](/it/docs/admin-portal-partners)
