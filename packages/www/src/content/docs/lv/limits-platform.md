---
title: "Atbalstītās sistēmas un kontrolpunktu ierobežojumi"
description: "Atbalstītās operētājsistēmas, kodola prasības un kontrolpunktu un atjaunošanas ierobežojumi."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: lv
sourceHash: "1915c8ae616f4a08"
---

# Atbalstītās sistēmas un kontrolpunktu ierobežojumi

Attālajās ierīcēs jādarbojas vienai no tālāk uzskaitītajām CI testētajām sistēmām un **6.1 vai jaunākam** kodolam. Iestatīšana noraida vecākus kodolus ar skaidru kļūdu. Saraksts atbilst lapai [Prasības](/lv/docs/requirements).

## Atbalstītās operētājsistēmas

| OS | Minimālā versija | Noklusējuma kodols |
|---|---|---|
| Ubuntu | 24.04 LTS (ieteicama) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kodols 6.1 sniedz krātuves uzlabojumus, kas svarīgi lielām datu krātuvēm, un tas ir vajadzīgs tīkla izolācijai, kas atdala repozitorijus. Rocky Linux 10 un RHEL 10 netiek atbalstīti, jo to standarta kodolā nav krātuves moduļa, kas vajadzīgs Rediacc. Oracle Linux 10 darbojas, jo tā Unbreakable Enterprise Kernel šo moduli ietver.

Visas piecas sistēmas nodrošina Rediacc vajadzīgās kodola iespējas, tostarp cgroups v2. Landlock ir obligāts: Rediacc neatļauj čaulas un pārsūtīšanu ar repozitorija atslēgu, ja smilškastes pārbaude neziņo, ka tas ir pieejams. Četrās sistēmās Landlock ir ieslēgts pēc noklusējuma. Oracle Linux 10 tas jāpievieno palaišanas sarakstam `lsm=`. Skatiet [Prasības](/lv/docs/requirements).

## Kontrolpunktu un atjaunošanas ierobežojumi

Migrācijai darbības laikā ar CRIU ir šādi ierobežojumi:

- **Jāieslēdz atsevišķi.** Kontrolpunktu veido tikai konteineriem ar etiķeti `rediacc.checkpoint=true`. Datubāzes un bezstāvokļa pakalpojumi atjaunošanā startē no jauna.
- **Kodols.** Linux 6.1 vai jaunāks abās ierīcēs.
- **Resursdatora tīkls.** Konteineriem ar pielāgotām tīkla konfigurācijām kontrolpunktu nevar izveidot.
- **Atmiņa.** Kontrolpunkts ir tik liels, cik procesa rezidentā atmiņa. Process, kas kešo 4 GB, rada 4 GB kontrolpunktu.
- **TCP savienojumi.** Aktīvie savienojumi netiek saglabāti. Atjaunotais process redz aizvērtas ligzdas, un tam jāsavienojas no jauna.
- **Atzarojums darbības laikā tajā pašā ierīcē.** `rdc repo fork <name> --tag <tag> --checkpoint`, kam seko `rdc repo up`, darbojas, kamēr sākotnējais repozitorijs strādā. Atjaunotos procesus pāradresē no sākotnējā repozitorija adresēm uz atzarojuma adresēm, bet atjaunota TCP savienojuma pirmā atkārtotā izmantošana joprojām neizdodas.

## Saistītās lapas

- [Prasības](/lv/docs/requirements)
- [Ierobežojumi un kvotas](/lv/docs/limits)
