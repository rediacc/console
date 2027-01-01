---
title: "Noteikumi migrācijai darbības laikā"
description: "Konteineru atmiņa šajā versijā netiek saglabāta: ko dara --checkpoint un ko tas nozīmē lietotnei."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: lv
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Noteikumi migrācijai darbības laikā

> Strādājošu konteineru atmiņa šajā versijā netiek ne saglabāta, ne atjaunota. Katra lietotne startē no sava diska.

| Komanda | Ietekme |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Šajā versijā tiek noraidīta. Lietotne startē no sava diska. |
| `rdc repo up <repo> --skip-checkpoint` | Šajā versijā nav ietekmes: lietotne vienmēr startē no sava diska. |
| `renet hub start --checkpoint` un etiķete `rediacc.hub.checkpoint` | Šajā versijā nav ietekmes: dīkstāvošu konteineru noņem, un tā darbvieta saglabājas. |
| Etiķete `rediacc.checkpoint=true` | Šajā versijā nav ietekmes: tā neko nesaglabā un nedod konteineram nekādas papildu tiesības. Par to paziņo, lietotnei startējot. |

## Ko tas nozīmē lietotnei

- **Apturot atmiņa pazūd.** Tas, ko konteiners tur tikai atmiņā, pēc apturēšanas, pārvietošanas vai startēšanas citā ierīcē vairs nav pieejams, un atzarojums to nesaņem. To, kam jāsaglabājas, glabājiet sējumā.
- **Pārtrūkst arī savienojumi.** Katram pastāvīgam savienojumam (datubāzu pūliem, WebSocket, rindām) pašam jāsavienojas no jauna. Izmantojiet bibliotēkas, kas to dara.
- **Strādājošas lietotnes kopijā** ir tas, kas tajā brīdī ir diskā, kā pēc strāvas pārtraukuma. Ja vajadzīga kopija, kurā ir viss, vispirms apturiet lietotni.
- **Privilēģijas.** Pakalpojums, kam pašam vajadzīga spēja, piemēram, `NET_ADMIN`, norāda to savā compose failā ar `cap_add`. Kuras spējas tiek pieņemtas, teikts sadaļā [Spēju etiķetes](/lv/docs/services-privileges#capability-labels).
- **Restartēšanas politikas** tiek pārvaldītas automātiski. Neaiztieciet tās.
- **Adreses.** Ar citiem pakalpojumiem savienojieties pēc pakalpojuma nosaukuma, nevis Docker DNS nosaukumiem.

## Agrākas versijas saglabātā atmiņa

Lietotnei joprojām var būt atmiņa, ko saglabājusi agrāka versija. Nākamā startēšana to neizmanto: tā noliek to malā sējumā, un lietotne startē no sava diska. Startēšanas laikā tiek nosaukta komanda, kas to izdzēš.

## Saistītās lapas

- [Rediacc noteikumi](/lv/docs/rules-of-rediacc)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
- [Repozitoriji](/lv/docs/repositories)
- [Migrācija darbības laikā](/lv/docs/tutorial-live-migration)
