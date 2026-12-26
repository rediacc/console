---
title: "Trikčių šalinimas"
description: "Dažnų SSH, sąrankos, saugyklų, paslaugų, Docker ir terminalo problemų sprendimai ir kaip susisiekti su pagalbos tarnyba."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: lt
sourceHash: "872f870150eec9b2"
---

# Trikčių šalinimas

Dauguma problemų kyla vienoje iš kelių vietų: SSH ryšyje, įrenginio sąrankoje, saugyklos paslaugose arba jos Docker demone. Pradėkite nuo `rdc doctor`: ji patikrina CLI, Rediacc agentą, Docker ir aktyvią konfigūraciją, o išėjimo kodas būna `0`, `1` (įspėjimai) arba `2` (klaidos).

## Nepavyksta prisijungti per SSH

1. Patikrinkite ryšį komanda `rdc term connect server-1 -c "hostname"`. Ji vienu žingsniu patikrina DNS, SSH prievadą ir autentifikavimą raktu.
2. Komanda `rdc machine list` patikrinkite adresą, naudotoją ir prievadą.
3. Prisijunkite rankiniu būdu komanda `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, kad atskirtumėte CLI problemą nuo tinklo problemos.
4. Atnaujinkite serverio raktus komanda `rdc machine scan-keys server-1`.

## Nesutampa serverio raktas (host key)

Iš naujo įdiegus serverį ar pasikeitus SSH raktams, rodoma „host key verification failed“. Nuskaitykite naujus raktus, kartu bus atnaujinta ir konfigūracija:

```bash
rdc machine scan-keys server-1
```

## Nepavyksta įrenginio sąranka

- SSH naudotojui reikia `sudo` be slaptažodžio.
- Serveryje turi būti laisvos vietos diske.
- Paleiskite iš naujo su `--debug`, kad matytumėte išsamią išvestį: `rdc machine setup server-1 --debug`.

Konkrečioms distribucijoms būdingos priežastys (SELinux, AppArmor, paketų tvarkytuvės, trūkstamas branduolio modulis) aprašytos puslapyje [Trikčių šalinimas: distribucijos](/lt/docs/troubleshooting-distributions).

## Nepavyksta sukurti saugyklos

- Įsitikinkite, kad įrenginio sąranka baigta, taigi duomenų talpykla yra.
- Patikrinkite, ar yra laisvos vietos diske.
- Jei trūksta Rediacc agento, paleiskite sąranką dar kartą, kad jis būtų įdiegtas iš naujo.

## Nepasileidžia paslaugos

1. Patikrinkite, ar Rediaccfile yra taisyklingas Bash scenarijus.
2. Patikrinkite, ar jame kviečiama `renet compose --`, o ne `docker compose` ([Paslaugos](/lt/docs/services)).
3. Patikrinkite, ar atvaizdus galima atsisiųsti, pavyzdžiui, su `renet compose -- pull` funkcijoje `up()`.
4. Perskaitykite konteinerių žurnalus:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Prieiga uždrausta

- Saugyklų operacijos serveryje vykdomos per `sudo`, todėl SSH naudotojui turi būti leista jį naudoti.
- Patikrinkite duomenų talpyklos katalogo teises.

## Docker problemos

Ką daryti, kai konteineriai atsiranda serverio, o ne saugyklos Docker demone, kai `docker run` viduje nėra tinklo arba kai po Rediacc agento atnaujinimo nepasileidžia Docker demonas, aprašyta puslapyje [Trikčių šalinimas: Docker](/lt/docs/troubleshooting-docker).

## VS Code teisių klaidos

Tokia klaida kaip `scp: ... Permission denied` vykdant `rdc vscode connect` atsiranda dėl failų, likusių po seanso su senesne Rediacc agento versija. Dabartinės versijos prisijungiant sutvarko failų nuosavybę. Jei klaida kartojasi, [iš naujo paleiskite saugyklos Docker demoną](/lt/docs/troubleshooting-docker) ir prisijunkite dar kartą.

## Neatsiveria terminalas

- Vykdykite komandas tiesiogiai: `rdc term connect server-1 -c "ls -la"`.
- Pridėkite `--external`, kad priverstinai atsivertų atskiras terminalo langas.
- Linux sistemoje įdiekite `gnome-terminal`, `xterm` ar kitą terminalo emuliatorių.

## Susisiekite su pagalbos tarnyba

Jei šie sprendimai nepadeda, portalo puslapyje „Pagalba“ (`/account/support`) galite išsiųsti žinutę Rediacc komandai. Atsakymo tikėkitės per 48 valandas.

1. Įvykdykite `rdc doctor` ir išsaugokite išvestį.
2. Pasirinkite temą: Bendras klausimas, Techninė pagalba, Partnerystė, Atkūrimas po avarijos arba Kita.
3. Aprašykite problemą: nurodykite komandą, klaidos tekstą ir įrenginį.
4. Pasirinkite **Siųsti žinutę**.

## Susiję puslapiai

- [Stebėjimas](/lt/docs/monitoring)
- [Trikčių šalinimas: Docker](/lt/docs/troubleshooting-docker)
- [Paslaugos](/lt/docs/services)
- [Reikalavimai](/lt/docs/requirements)
