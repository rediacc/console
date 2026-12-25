---
title: "Problēmu novēršana"
description: "Biežāko SSH, iestatīšanas, repozitoriju, pakalpojumu, Docker un termināļa problēmu risinājumi un kā sazināties ar atbalstu."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: lv
sourceHash: "872f870150eec9b2"
---

# Problēmu novēršana

Vairums problēmu parādās vienā no dažām vietām: SSH savienojumā, ierīces iestatīšanā, repozitorija pakalpojumos vai tā Docker dēmonā. Sāciet ar `rdc doctor`: tas pārbauda CLI, Rediacc aģentu, Docker un aktīvo konfigurāciju un beidzas ar `0`, `1` (brīdinājumi) vai `2` (kļūdas).

## Neizdodas SSH savienojums

1. Pārbaudiet savienojumu ar `rdc term connect server-1 -c "hostname"`. Tas vienā solī pārbauda DNS, SSH portu un autentifikāciju ar atslēgu.
2. Pārbaudiet adresi, lietotāju un portu ar `rdc machine list`.
3. Savienojieties ar roku, izmantojot `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, lai atšķirtu CLI problēmu no tīkla problēmas.
4. Atsvaidziniet resursdatora atslēgas ar `rdc machine scan-keys server-1`.

## Resursdatora atslēga nesakrīt

Pēc servera pārinstalēšanas vai SSH atslēgu maiņas parādās „host key verification failed”. Ielādējiet jaunās atslēgas, un konfigurācija tiks atjaunināta:

```bash
rdc machine scan-keys server-1
```

## Neizdodas ierīces iestatīšana

- SSH lietotājam vajadzīgs `sudo` bez paroles.
- Serverī vajadzīga brīva vieta diskā.
- Palaidiet vēlreiz ar `--debug`, lai iegūtu detalizētu izvadi: `rdc machine setup server-1 --debug`.

Distribūcijai raksturīgie cēloņi (SELinux, AppArmor, pakotņu pārvaldnieki, trūkstošs kodola modulis) ir aprakstīti lapā [Problēmu novēršana: distribūcijas](/lv/docs/troubleshooting-distributions).

## Neizdodas repozitorija izveide

- Pārliecinieties, ka ierīces iestatīšana ir pabeigta un datu krātuve pastāv.
- Pārbaudiet brīvo vietu diskā.
- Ja trūkst Rediacc aģenta, palaidiet iestatīšanu vēlreiz, lai to pārinstalētu.

## Pakalpojumi nepalaižas

1. Pārbaudiet, vai Rediaccfile ir derīgs Bash skripts.
2. Pārbaudiet, vai tas izsauc `renet compose --`, nevis `docker compose` ([Pakalpojumi](/lv/docs/services)).
3. Pārbaudiet, vai attēlus var lejupielādēt, piemēram, ar `renet compose -- pull` funkcijā `up()`.
4. Izlasiet konteinera žurnālus:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Piekļuve liegta (Permission denied)

- Repozitoriju darbības serverī izpilda ar `sudo`, tāpēc SSH lietotājam jābūt tiesībām to lietot.
- Pārbaudiet datu krātuves direktorija atļaujas.

## Docker problēmas

Konteineri, kas darbojas resursdatora Docker, nevis repozitorija Docker, tīkla trūkums `docker run` iekšienē un dēmons, kas nepalaižas pēc Rediacc aģenta atjaunināšanas, ir aprakstīti lapā [Problēmu novēršana: Docker](/lv/docs/troubleshooting-docker).

## VS Code atļauju kļūdas

Kļūdu, piemēram, `scp: ... Permission denied`, izpildot `rdc vscode connect`, izraisa faili, kas palikuši no sesijas ar vecāku Rediacc aģenta versiju. Pašreizējās versijas failu īpašumtiesības salabo savienošanās laikā. Ja kļūda saglabājas, [restartējiet repozitorija dēmonu](/lv/docs/troubleshooting-docker) un savienojieties vēlreiz.

## Terminālis neatveras

- Izpildiet komandas, neatverot termināli, ar `rdc term connect server-1 -c "ls -la"`.
- Pievienojiet `--external`, lai vienmēr atvērtu atsevišķu termināļa logu.
- Linux sistēmā instalējiet `gnome-terminal`, `xterm` vai citu termināļa emulatoru.

## Sazināšanās ar atbalstu

Ja šie risinājumi nepalīdz, portāla lapa „Atbalsts” (`/account/support`) nosūta ziņu Rediacc komandai. Atbilde gaidāma 48 stundu laikā.

1. Izpildiet `rdc doctor` un saglabājiet tā izvadi.
2. Izvēlieties tematu: Vispārīgs jautājums, Tehniskais atbalsts, Partnerība, Avārijas atkopšana vai Cits.
3. Aprakstiet problēmu, norādot komandu, kļūdas tekstu un ierīci.
4. Izvēlieties **Sūtīt ziņu**.

## Saistītās lapas

- [Uzraudzība](/lv/docs/monitoring)
- [Problēmu novēršana: Docker](/lv/docs/troubleshooting-docker)
- [Pakalpojumi](/lv/docs/services)
- [Prasības](/lv/docs/requirements)
