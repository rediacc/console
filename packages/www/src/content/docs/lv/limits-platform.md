---
title: "Atbalstītās sistēmas un kontrolpunktu ierobežojumi"
description: "Atbalstītās operētājsistēmas un kodola prasības."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: lv
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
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

Opcija `--checkpoint` šajā versijā netiek pieņemta. Lietotne startē no sava diska. Ko tas nozīmē lietotnei, ir aprakstīts lapā [Noteikumi migrācijai darbības laikā](/lv/docs/rules-of-rediacc-criu).

## Saistītās lapas

- [Prasības](/lv/docs/requirements)
- [Ierobežojumi un kvotas](/lv/docs/limits)
