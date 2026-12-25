---
title: "Odpravljanje težav"
description: "Rešitve za pogoste težave s SSH, nastavitvijo stroja, repozitoriji, storitvami, orodjem Docker in terminalom ter kako stopite v stik s podporo."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: sl
sourceHash: "872f870150eec9b2"
---

# Odpravljanje težav

Večina težav se pokaže na enem od nekaj mest: pri povezavi SSH, nastavitvi stroja, storitvah repozitorija ali njegovem demonu Docker. Začnite z `rdc doctor`, ki preveri CLI, agenta Rediacc, Docker in aktivno konfiguracijo ter konča s kodo `0`, `1` (opozorila) ali `2` (napake).

## Povezava SSH ne uspe

1. Preizkusite povezavo z `rdc term connect server-1 -c "hostname"`. Ta v enem koraku preveri DNS, vrata SSH in preverjanje pristnosti s ključem.
2. Preverite naslov, uporabnika in vrata z `rdc machine list`.
3. Povežite se ročno z `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, da ločite težavo s CLI od težave z omrežjem.
4. Osvežite ključe gostitelja z `rdc machine scan-keys server-1`.

## Ključ gostitelja se ne ujema

Na novo nameščen strežnik ali spremenjeni ključi SSH povzročijo napako »host key verification failed«. Pridobite sveže ključe, kar posodobi konfiguracijo:

```bash
rdc machine scan-keys server-1
```

## Nastavitev stroja ne uspe

- Uporabnik SSH potrebuje `sudo` brez gesla.
- Strežnik potrebuje prost prostor na disku.
- Za podrobnejši izpis zaženite znova z `--debug`: `rdc machine setup server-1 --debug`.

Vzroki, značilni za posamezne distribucije (SELinux, AppArmor, upravljalniki paketov, manjkajoči modul jedra), so na strani [Odpravljanje težav: distribucije](/sl/docs/troubleshooting-distributions).

## Ustvarjanje repozitorija ne uspe

- Preverite, ali je nastavitev stroja dokončana in shramba podatkov torej obstaja.
- Preverite prost prostor na disku.
- Če agent Rediacc manjka, znova zaženite nastavitev, ki ga ponovno namesti.

## Storitve se ne zaženejo

1. Preverite, ali je Rediaccfile veljaven skript Bash.
2. Preverite, ali kliče `renet compose --` in ne `docker compose` ([Storitve](/sl/docs/services)).
3. Preverite, ali je slike mogoče prenesti, na primer z `renet compose -- pull` v `up()`.
4. Preberite dnevnike vsebnikov:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Dostop zavrnjen (Permission denied)

- Operacije na repozitorijih na strežniku tečejo prek `sudo`, zato mora uporabnik SSH imeti pravico do njegove uporabe.
- Preverite dovoljenja za mapo shrambe podatkov.

## Težave z orodjem Docker

Vsebniki, ki tečejo v demonu Docker gostitelja namesto v demonu repozitorija, manjkajoče omrežje znotraj `docker run` in demon, ki po nadgradnji agenta Rediacc ne deluje, so opisani na strani [Odpravljanje težav: Docker](/sl/docs/troubleshooting-docker).

## Napake z dovoljenji v VS Code

Napaka, kot je `scp: ... Permission denied` pri `rdc vscode connect`, izvira iz datotek, ki jih je pustila seja s starejšo različico agenta Rediacc. Trenutne različice ob povezavi popravijo lastništvo. Če napaka ostane, [znova zaženite demon repozitorija](/sl/docs/troubleshooting-docker) in se povežite še enkrat.

## Terminal se ne odpre

- Ukaze zaženite neposredno z `rdc term connect server-1 -c "ls -la"`.
- Dodajte `--external`, da vsilite ločeno okno terminala.
- V sistemu Linux namestite `gnome-terminal`, `xterm` ali drug posnemovalnik terminala.

## Stik s podporo

Kadar te rešitve ne pomagajo, na strani Podpora v portalu (`/account/support`) pošljete sporočilo ekipi Rediacc. Odgovor lahko pričakujete v 48 urah.

1. Zaženite `rdc doctor` in shranite njegov izpis.
2. Izberite zadevo: Splošno vprašanje, Tehnična podpora, Partnerstvo, Obnovitev po katastrofi ali Drugo.
3. Opišite težavo in navedite ukaz, besedilo napake in stroj, na katerega se nanaša.
4. Izberite **Pošlji sporočilo**.

## Povezane strani

- [Spremljanje](/sl/docs/monitoring)
- [Odpravljanje težav: Docker](/sl/docs/troubleshooting-docker)
- [Storitve](/sl/docs/services)
- [Zahteve](/sl/docs/requirements)
