---
title: Izstrādes vides, kas gatavas dažās sekundēs
description: Dažās sekundēs atzarojiet produkcijas vides repozitoriju izolētā, vienreizlietojamā izstrādes vidē ar tiem pašiem datiem un pakalpojumiem.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: lv
sourceHash: "18f994c9e44e7db7"
---

# Izstrādes vides, kas gatavas dažās sekundēs

Testa vides attālinās no produkcijas vides manuālu izmaiņu, atšķirīgu versiju un novecojušu datu dēļ. [Atzarojums](/lv/docs/repositories) to novērš: tā ir repozitorija kopija, kurai ar avotu ir kopīgi nemainītie dati, tāpēc vide tiek palaista dažās sekundēs no īstiem datiem un īstām pakalpojumu definīcijām un gandrīz neaizņem papildu vietu diskā, līdz sāk atšķirties.

> Šajā lapā ir aprakstīts lietošanas gadījums, nevis klienta pieredzes stāsts.

## Ko atzarojums dod izstrādātājam

- **Atbilstība produkcijas videi.** Atzarojumā ir sākotnējā repozitorija faili, datubāzes un compose definīcijas atzarošanas brīdī.
- **Ātrums.** 1 GB un 100 GB repozitorija atzarošana aizņem aptuveni vienādu laiku. `--up` vienā solī piemontē repozitoriju un palaiž pakalpojumus.
- **Izolācija.** Atzarojumam ir savs Docker dēmons un savas privātās adreses. Darbs tajā nevar skart sākotnējo repozitoriju.
- **Zemas izmaksas.** Kopīgie bloki tiek glabāti vienreiz, tāpēc vietu aizņem tikai izmaiņas.
- **Droši piekļuves dati.** [Repozitorija noslēpumi](/lv/docs/repositories-secrets) netiek kopēti uz atzarojumiem, tāpēc izstrādes kopija ārējos pakalpojumos nevar darboties kā produkcijas vide.

Piekļuves dati, kas ierakstīti failos repozitorijā, tiek nokopēti kopā ar datiem. Skatiet [Ko Rediacc neizolē](/lv/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Vides izveide un likvidēšana

1. Atzarojiet repozitoriju un palaidiet atzarojumu:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Izlasiet starpniekservera maršrutus izvadē vai palaidiet `rdc machine status server-1 --containers`. Atzarojuma maršruti atrodas zem sākotnējā repozitorija apakšdomēna, piemēram, `api-fork-feature-x.my-app.server-1.example.com`.
3. Strādājiet atzarojumā. `rdc repo diff my-app:feature-x` parāda, kuri faili ir mainīti.
4. Kad darbs pabeigts, noņemiet atzarojumu:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Tās pašas komandas darbojas skriptā vai CI uzdevumā, jo `rdc` ir komandrindas rīks. Pievienojiet `--no-wait` pie `--up`, ja nākamajam solim nav vajadzīgi gatavi pakalpojumi.

## Saglabājiet stāvokli, ko vērts paturēt

Atzarojumu, kas izrādījies noderīgs, var iesaldēt nosauktā komitā un vēlāk atkal atvērt. Skatiet [Zarošana kā Git](/lv/docs/repo-branching).

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [Zarošana kā Git](/lv/docs/repo-branching)
- [rdc repo diff](/lv/docs/repo-diff)
- [Atgriešanās laikā un atkopšana](/lv/docs/time-travel-recovery)
- [Jaunināšana bez riska](/lv/docs/risk-free-upgrades)
