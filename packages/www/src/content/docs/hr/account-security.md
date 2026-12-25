---
title: "Sigurnost korisničkog računa i API"
description: "Načini prijave, API tokeni, sesije, model dopuštenja i autentifikacija CLI-ja."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: hr
sourceHash: "a28aac8898e51ee2"
---

# Sigurnost korisničkog računa i API

Rediacc autentificira osobe na portalu, skripte i agente putem API tokena, a CLI putem postupka s kodom uređaja. Tri sloja dopuštenja odlučuju što svatko od njih smije raditi.

## Načini prijave

![Auth Flow](/img/account-auth-flow.svg)

- **Lozinka.** Adresa e-pošte i lozinka.
- **Čarobna poveznica.** Poveznica za prijavu bez lozinke koja stiže e-poštom i vrijedi 15 minuta.
- **Dvofaktorska autentifikacija.** Aplikacija za autentifikaciju (TOTP) s rezervnim kodovima. Kada je 2FA uključen, za prijavu su potrebni lozinka ili čarobna poveznica te 6-znamenkasti kod.
- **Povezani računi.** Google, GitHub, Microsoft ili GitLab račun povezan na stranici **Postavke** prijavljuje vas bez lozinke. Sesija koja je započela na taj način mora dokazati lokalni faktor, primjerice kodom iz aplikacije za autentifikaciju, prije nego što promijeni vjerodajnice. Pogledajte [Jedinstvena prijava i povezani korisnički računi](/hr/docs/single-sign-on).

Profilom, lozinkom i 2FA upravljate na stranici [Aktivnost, sesije i postavke](/hr/docs/account-security-activity).

Nakon što postavljanje dvofaktorske autentifikacije prikaže rezervne kodove, gumbom **Kodovi su spremljeni** potvrđujete da ste ih pohranili. Isto poslije možete učiniti gumbom **Potvrdi rezervne kodove** u postavkama korisničkog računa. Ponovno generiranje kodova poništava tu potvrdu, a redak **Rezervni kodovi su spremljeni** na sigurnosnom kontrolnom popisu to prati. Vlasnici i administratori organizacije vide status dvofaktorske autentifikacije članova na stranici [Sigurnost organizacije](/hr/docs/organization-security).

## API tokeni

API tokeni autentificiraju operacije među strojevima, primjerice aktivaciju licence i provjere statusa.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Otvorite **Tokeni** na portalu i odaberite **+ Stvori token**.
2. Odaberite opsege i, po želji, tim.
3. Kopirajte token. Vrijednost se prikazuje samo jednom.

Token se veže uz IP adresu svojeg prvog zahtjeva, može se ograničiti na jedan tim i opoziva se kada njegov tvorac napusti organizaciju.

### Kada se IP adresa promijeni

Token se odbija sa svake adrese osim vlastite, na primjer nakon što vam pružatelj internetskih usluga dodijeli novu.

- **Interaktivni terminal s uključenim 2FA.** CLI traži 6-znamenkasti kod, premješta token na novu adresu i ponavlja naredbu. Rezervni kodovi ne prihvaćaju se za premještanje.
- **Skripte i CI.** Naredba ne uspijeva i navodi dva rješenja: jednom pokrenite bilo koju `rdc` naredbu u interaktivnom terminalu, primjerice `rdc auth status`, i unesite kod, ili pokrenite `rdc auth login`.
- **2FA isključen.** Token se ne može premjestiti. `rdc auth login` izdaje novi.
- **Pogrešni kodovi.** 5 pogrešnih kodova unutar 15 minuta zaključava premještanje, najprije na 5 minuta, a zatim svaki put dvostruko dulje, do najviše 1 sata. Nakon 4 zaključavanja token se ne može premjestiti do sljedećeg `rdc auth login`.

Svako premještanje pojavljuje se u dnevniku aktivnosti na portalu sa starom i novom adresom.

## Prijava u CLI

```bash
rdc auth login
```

Naredba ispisuje kod i adresu poput `/account/authorize`. Odobravanjem koda u pregledniku dovršava se prijava, što radi i na strojevima bez grafičkog sučelja. Za automatizaciju proslijedite token s `rdc auth login --token -` ili postavite `REDIACC_TOKEN`.

[Pohrana konfiguracija](/hr/docs/config-storage) koristi zasebno odobrenje koje je vezano uz prijavljeni korisnički račun i istječe nakon 10 minuta. [Sigurnosni model](/hr/docs/security-model) objašnjava tko što može vidjeti.

## Sesije

| Sesija | Trajanje | Produljenje |
|---|---|---|
| Pristupna | 15 minuta | Automatski putem sesije za osvježavanje |
| Za osvježavanje | 7 dana | Mijenja se pri svakoj upotrebi |
| S povišenim ovlastima | 10 minuta | Zahtijeva ponovnu autentifikaciju |

Sesije s povišenim ovlastima štite osjetljive radnje: promjene lozinke i adrese e-pošte, postavljanje 2FA, prijenos vlasništva i destruktivne administratorske radnje.

## Slojevi dopuštenja

![Permission Flow](/img/account-permission-flow.svg)

1. **Uloga u sustavu.** Pristup administraciji sustava.
2. **Uloga u organizaciji.** Vlasnik, administrator ili član.
3. **Uloga u timu.** Administrator tima ili član. Vlasnici i administratori organizacije preskaču provjere tima.

Zahtjev prema resursu tima mora proći svaki sloj koji se na njega primjenjuje.

## AI agenti

`rdc` svako pozivanje razvrstava kao ljudsko ili agentovo na temelju signala iz okruženja i podrijetla procesa. Agenti dobivaju manji skup dopuštenja, a svaka se odluka zapisuje u lokalni revizijski dnevnik CLI-ja, datoteku na stroju na kojem se `rdc` izvodi. Dnevnik provjerite s `rdc config audit verify`. Cijela matrica nalazi se na stranici [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety).

## Povezano

- [Upravljanje korisničkim računom](/hr/docs/account-management)
- [Aktivnost, sesije i postavke](/hr/docs/account-security-activity)
- [Jedinstvena prijava i povezani korisnički računi](/hr/docs/single-sign-on)
- [Sigurnosni model](/hr/docs/security-model)
- [Kanali izdanja](/hr/docs/release-channels)
