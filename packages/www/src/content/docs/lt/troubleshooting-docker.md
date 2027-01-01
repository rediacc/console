---
title: "Trikčių šalinimas: Docker"
description: "Išspręskite problemas, kai konteineriai atsiduria ne tame Docker demone, neturi tinklo arba atnaujinus Rediacc agentą neveikia saugyklos Docker demonas."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: lt
sourceHash: "baaa161ad9ff5978"
---

# Trikčių šalinimas: Docker

Kiekviena saugykla turi savo Docker demoną, izoliuotą nuo pagrindinio kompiuterio ir kitų saugyklų. Dauguma Docker netikėtumų kyla dėl to, kad kreipiamasi į ne tą demoną, arba dėl pačios izoliacijos.

## Docker komandos naudoja ne tą demoną

Kiekviena saugykla turi savo Docker demoną. Docker komandas vykdykite per saugyklos komandų apvalkalą, kuris parenka teisingą demoną:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Konteineriai, atsirandantys pagrindinio kompiuterio Docker, paprastai sukuriami dėl `sudo docker` Rediaccfile faile. `sudo` pašalina aplinką, parenkančią saugyklos Docker demoną, ir Rediacc tokį iškvietimą blokuoja. Pašalinkite `sudo`: Rediaccfile funkcijos jau vykdomos su reikiamomis teisėmis.

## `docker run` konteineryje nėra tinklo

Saugyklos komandų apvalkale paprasta `docker run` paleistas konteineris neturi maršrutizuojamo tinklo, todėl `apt update`, `pip install` ir `curl` nepavyksta dėl DNS. Taip padaryta tyčia: saugyklos izoliuotos viena nuo kitos, o su `renet compose` paleistos paslaugos gauna savo adresus. Vienkartiniam konteineriui pridėkite `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Gamybinėms paslaugoms naudokite Rediaccfile ([Paslaugos](/lt/docs/services)).

## Docker demonas neveikia po Rediacc agento atnaujinimo

Saugyklos Docker konfigūracija sukuriama iš naujo kiekvieną kartą paleidžiant, todėl perkėlimo veiksmų nereikia. Paleiskite saugyklų Docker demonus iš naujo su įdiegta versija, po vieną saugyklą. Taip iš naujo paleidžiami kiekvienos saugyklos konteineriai:

```bash
rdc machine restart-services server-1 --include-docker
```

Jei viena saugykla vis tiek neveikia, sustabdykite ją ir paleiskite, tada perskaitykite įrenginio patikros išvadas:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Susiję puslapiai

- [Trikčių šalinimas](/lt/docs/troubleshooting)
- [Paslaugos](/lt/docs/services)
