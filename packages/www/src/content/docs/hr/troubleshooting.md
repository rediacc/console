---
title: "Rješavanje problema"
description: "Rješenja za česte probleme sa SSH-om, postavljanjem, repozitorijima, uslugama, sustavom Docker i terminalom te upute kako se obratiti podršci."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: hr
sourceHash: "872f870150eec9b2"
---

# Rješavanje problema

Većina problema pojavljuje se na nekoliko mjesta: u SSH vezi, pri postavljanju stroja, u uslugama repozitorija ili njegovu Docker daemonu. Počnite s `rdc doctor`, koji provjerava CLI, Rediacc agenta, Docker i aktivnu konfiguraciju te završava s `0`, `1` (upozorenja) ili `2` (pogreške).

## SSH veza ne uspijeva

1. Provjerite vezu s `rdc term connect server-1 -c "hostname"`. Naredba u jednom koraku provjerava DNS, SSH port i autentifikaciju ključem.
2. Potvrdite adresu, korisnika i port s `rdc machine list`.
3. Spojite se ručno s `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` kako biste razlikovali problem CLI-ja od mrežnog problema.
4. Osvježite ključeve poslužitelja s `rdc machine scan-keys server-1`.

## Ključ poslužitelja se ne podudara

Ponovno instaliran poslužitelj ili promijenjeni SSH ključevi uzrokuju poruku „host key verification failed”. Dohvatite nove ključeve, čime se ažurira konfiguracija:

```bash
rdc machine scan-keys server-1
```

## Postavljanje stroja ne uspijeva

- SSH korisniku je potreban `sudo` bez lozinke.
- Na poslužitelju mora biti slobodnog prostora na disku.
- Ponovite s `--debug` za opširan ispis: `rdc machine setup server-1 --debug`.

Uzroci specifični za distribuciju (SELinux, AppArmor, upravitelji paketa, modul jezgre koji nedostaje) opisani su na stranici [Rješavanje problema: distribucije](/hr/docs/troubleshooting-distributions).

## Stvaranje repozitorija ne uspijeva

- Potvrdite da je postavljanje stroja dovršeno, kako bi spremište podataka postojalo.
- Provjerite slobodan prostor na disku.
- Ako Rediacc agent nedostaje, ponovno pokrenite postavljanje kako biste ga ponovno instalirali.

## Usluge se ne pokreću

1. Provjerite je li Rediaccfile ispravan Bash.
2. Provjerite poziva li `renet compose --`, a ne `docker compose` ([Usluge](/hr/docs/services)).
3. Provjerite mogu li se slike preuzeti, na primjer s `renet compose -- pull` u `up()`.
4. Pročitajte dnevnike spremnika:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Pristup odbijen (Permission denied)

- Operacije na repozitorijima izvode se na poslužitelju preko `sudo`, pa ga SSH korisnik mora smjeti koristiti.
- Provjerite dopuštenja direktorija spremišta podataka.

## Problemi sa sustavom Docker

Spremnici koji rade na Docker daemonu domaćina umjesto na onom repozitorija, nedostatak mreže unutar `docker run` i daemon koji ne radi nakon nadogradnje Rediacc agenta opisani su na stranici [Rješavanje problema: Docker](/hr/docs/troubleshooting-docker).

## Pogreške dopuštenja u programu VS Code

Pogreška poput `scp: ... Permission denied` pri `rdc vscode connect` nastaje zbog datoteka koje je ostavila sesija sa starijom verzijom Rediacc agenta. Trenutačne verzije pri spajanju popravljaju vlasništvo nad datotekama. Ako se pogreška ponavlja, [ponovno pokrenite daemon repozitorija](/hr/docs/troubleshooting-docker) i spojite se još jednom.

## Terminal se ne otvara

- Naredbe pokrećite izravno s `rdc term connect server-1 -c "ls -la"`.
- Dodajte `--external` kako biste prisilno otvorili zaseban prozor terminala.
- Na sustavu Linux instalirajte `gnome-terminal`, `xterm` ili drugi emulator terminala.

## Obratite se podršci

Ako ova rješenja ne pomognu, sa stranice **Podrška** na portalu (`/account/support`) pošaljite poruku timu tvrtke Rediacc. Odgovore očekujte u roku od 48 sati.

1. Pokrenite `rdc doctor` i sačuvajte njegov ispis.
2. Odaberite predmet: Opći upit, Tehnička podrška, Partnerstvo, Oporavak od katastrofe ili Ostalo.
3. Opišite problem i navedite naredbu, tekst pogreške i stroj o kojem je riječ.
4. Odaberite **Pošalji poruku**.

## Povezano

- [Nadzor](/hr/docs/monitoring)
- [Rješavanje problema: Docker](/hr/docs/troubleshooting-docker)
- [Usluge](/hr/docs/services)
- [Zahtjevi](/hr/docs/requirements)
