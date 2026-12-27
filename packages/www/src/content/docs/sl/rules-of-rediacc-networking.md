---
title: "Omrežna pravila"
description: "Naslovi storitev, imena storitev, poti, posredovanje vrat in shramba znotraj repozitorija Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: sl
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Omrežna pravila

Vsak repozitorij ima svoj demon Docker in svoj zasebni obseg naslovov, vsaka storitev pa iz njega dobi en naslov. Ta pravila opisujejo, kako se storitve med seboj najdejo, kako promet do njih pride od zunaj in kje so njihovi podatki.

## Naslovi in izolacija

- **En naslov na storitev.** Storitve se vežejo na `0.0.0.0` ali `localhost`, vsaka pa še vedno konča na svojem naslovu. Vezava na `${SERVICE_IP}` še deluje, ni pa potrebna.
- **Preverjanja stanja** lahko uporabljajo `localhost` ali `${SERVICE_IP}`.
- **Do sporov glede vrat med repozitoriji ne more priti.**
- **Repozitoriji ne morejo dostopati drug do drugega.** Povezave na naslove zunaj lastnega obsega repozitorija so blokirane. Poskrbljeno je tudi za forke: povezave forka na naslove izvirnika dosežejo lastne storitve forka, zato bere svojo kopijo podatkov in nikoli podatkov izvirnika.
- **Navaden `docker run` nima omrežja.** Demon repozitorija onemogoči mostično omrežje, zato ročno zagnan vsebnik nima dostopa do omrežja. Uporabite `renet compose` ali enkratnemu vsebniku podajte `--network host`.

## Imena storitev

Storitve se med seboj povezujejo z imenom storitve iz compose, na primer `db` ali `redis`. Vsako ime se znotraj repozitorija razreši v pravi naslov. Lastna imena DNS, ki jih ponuja Docker, v gostiteljskem omrežju ne delujejo.

`${DB_IP}` ali surovih naslovov ne shranjujte v datoteke ali podatkovne zbirke. Fork preusmeri naslove svojega izvirnika, a samo za eno generacijo: fork forka še vedno hrani naslove, ki ne vodijo nikamor. Imena se vedno pravilno razrešijo.

## Poti

Ime storitve iz compose je prvi del naslova URL poti.

| Repozitorij | URL |
|------------|-----|
| Izvirnik | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Z žetonom Cloudflare forki uporabljajo nadomestno potrdilo (wildcard) izvirnika in ne potrebujejo novega. Brez žetona dobi vsak naslov forka [svoje potrdilo](/sl/docs/networking-tls). Prilagojene domene uporabljajo oznake Traefik in pripadajo izvirnemu repozitoriju, zato za forke niso primerne. Nastavitev domen in TLS je opisana na strani [Nastavitev javnega prometa](/sl/docs/setup-infrastructure).

Vrata, ki niso HTTP, posredujte z oznakami:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Shramba

- Vse, kar shrani Docker, vključno s slikami, poimenovanimi nosilci in plastmi vsebnikov, je znotraj šifriranega repozitorija. Varnostno se kopira in forka skupaj z repozitorijem.
- Zaradi preglednosti so priporočljivi priklopi map pod `${REDIACC_WORKING_DIR}`. Varni so tudi poimenovani nosilci.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Posnetki stanja zajamejo celoten repozitorij, vključno s podatki v priklopljenih mapah.
- Shramba podatkov je bazen stalne velikosti. `rdc machine status <machine> --system` pokaže prosti prostor. Kako jo povečate, piše v razdelku [Povečanje shrambe podatkov](/sl/docs/setup-datastore#grow-a-datastore).

## Povezane strani

- [Pravila Rediacc](/sl/docs/rules-of-rediacc)
- [Omrežje](/sl/docs/networking)
- [Storitve](/sl/docs/services)
