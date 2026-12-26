---
title: "Automātiskā palaišana un atkopšana"
description: "Kā automātiskā palaišana iedarbina repozitorijus sāknēšanas laikā, kā periodiskais saskaņotājs atkopj repozitorijus, kas apstājas vēlāk, un kā pārbaudīt atkopšanas stāvokli."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: lv
sourceHash: "03b14ffb143cdc05"
---

# Automātiskā palaišana un atkopšana

Repozitoriji, kuriem ieslēgta automātiskā palaišana, sāknēšanas laikā iedarbojas paši. Ja kāds vēlāk apstājas, periodisks saskaņotājs to atkal iedarbina bez uzvednēm un manuālas restartēšanas. Automātiskās palaišanas ieslēgšana un izslēgšana aprakstīta lapā [Automātiska palaišana pēc ierīces ieslēgšanas](/lv/docs/services-autostart).

## Kā darbojas automātiskā palaišana

Ieslēdzot automātisko palaišanu, repozitorija šifrētajam sējumam kā otru atbloķēšanas veidu pievieno nejaušu atslēgas failu, tāpēc ierīce to piemontē bez diska atslēgas. Diska atslēga darbojas tāpat kā līdz šim. Sāknēšanas laikā vienība `rediacc-autostart.service` piemontē katru automātiski palaižamo repozitoriju, iedarbina tā Docker dēmonu un izpilda Rediaccfile āķi `up()`. Izslēdzoties tā izpilda `down()`, aptur Docker un aizver sējumus.

> **Drošības piezīme:** atslēgas fails atver repozitoriju bez diska atslēgas. Ikviens, kam ierīcē ir root tiesības, var piemontēt automātiski palaižamos repozitorijus. Pirms ieslēdzat automātisko palaišanu sensitīviem repozitorijiem, izvērtējiet to pret savu apdraudējumu modeli.

Repozitorijiem, kas izveidoti pirms ātrās atbloķēšanas ar atslēgas failu ieviešanas, katrā piemontēšanā vairākas sekundes aizņem atslēgas atvasināšana. To pārveidošana ir operatora uzdevums ierīcē, kamēr repozitorijs ir atmontēts.

## Periodiskais saskaņotājs

Automātiskā palaišana sāknēšanā notiek vienreiz katrā sāknēšanā, un maršrutētāja uzraugs restartē tikai konteinerus piemontētā repozitorijā ar strādājošu Docker dēmonu. Par pārējo rūpējas saskaņotājs. Vienība `rediacc-autostart-reconcile.timer` nostrādā apmēram ik pēc 3 minūtēm un pārbauda katru automātiski palaižamo repozitoriju:

1. Vai sējums ir piemontēts?
2. Vai tā Docker dēmons darbojas?
3. Vai tā pakalpojumi ir palaisti?

Ja pārbaude neizdodas, saskaņotājs, izmantojot atslēgas failu, piemontē sējumu, iedarbina dēmonu un izpilda `up()`. Tas izlaiž darbspējīgus repozitorijus, repozitorijus, kam pašlaik tiek veidota [aukstā rezerves kopija](/lv/docs/backup-restore-cold), un repozitorijus, kam vēl nav beigusies pauze pirms nākamā mēģinājuma.

| Slānis | Ko risina |
|-------|---------|
| Maršrutētāja uzraugs | Konteiners, kas avarējis darbspējīgā repozitorijā |
| Saskaņotājs | Repozitorijs, kura sējums vai Docker dēmons ir pazudis |

## Gaidīšanas intervāli un kļūmju marķieri

Repozitoriju, kuru neizdodas atkopt, mēģina atkopt vēlreiz ar arvien lielākām pauzēm.

| Kļūmju skaits | Gaidīšana pirms nākamā mēģinājuma |
|---------------|------------------------------|
| 1 | 1 minūte |
| 2 | 2 minūtes |
| 3 | 5 minūtes |
| 4 | 15 minūtes |
| 5 | 30 minūtes |
| 6 un vairāk | 60 minūtes |

Pēc 5 kļūmēm pēc kārtas saskaņotājs ieraksta marķiera failu un reģistrē kļūdu. Marķieris saglabājas arī pēc žurnālu rotācijas un nozīmē, ka repozitorijam vajadzīga operatora uzmanība. Automātiskā atkopšana turpinās ar vienu mēģinājumu ik pēc 60 minūtēm. Pēc sekmīgas atkopšanas marķieris tiek noņemts.

Biežākie cēloņi:

- Neuzticama vai beigusies repozitorija licence.
- Izdzēsts atslēgas fails, tāpēc bez diska atslēgas piemontēt nevar.
- Bojāts Rediaccfile, piemēram, sintakses kļūda vai `up()`, kas vienmēr neizdodas.

## Atkopšanas pārbaude

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Katra marķiera faila nosaukums ir repozitorija GUID. Atrodiet atbilstošo nosaukumu ar `rdc repo list`. Kad cēlonis ir novērsts, nākamais mēģinājums notiek 60 minūšu laikā. Lai mēģinātu jau nākamajā taimera reizē, izdzēsiet marķieri un saglabāto gaidīšanas laiku:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Saistītās lapas

- [Automātiska palaišana pēc ierīces ieslēgšanas](/lv/docs/services-autostart)
- [Rezerves kopēšana un atjaunošana](/lv/docs/backup-restore)
