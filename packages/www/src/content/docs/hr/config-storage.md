---
title: Pohrana konfiguracija
description: Šifrirana sinkronizacija konfiguracija CLI-ja među uređajima i članovima tima, s ključevima za otključavanje, odobrenjima i konfiguracijama po timu
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: hr
sourceHash: "1ee5ff3f323743c4"
---

# Pohrana konfiguracija

Pohrana konfiguracija održava konfiguracije CLI-ja jedne organizacije usklađenima među uređajima i članovima tima. Konfiguracije se prije prijenosa šifriraju na uređaju, pa poslužitelj pohranjuje samo šifrirani sadržaj i nikada ne drži ključ koji bi ga otvorio. Stranica [Sigurnost](/hr/docs/config-storage-security) navodi od čega to štiti, a od čega ne.

## Kako radi

- **Ključ organizacije.** Prema zadanim postavkama jedan ključ šifrira konfiguracije svih timova. Svaki član drži zapečaćenu kopiju.
- **Načini otključavanja.** Ključ za otključavanje, a to je pristupni ključ koji otvara trezor, ili kod za oporavak. Svaki od njih otvara konfiguraciju.
- **Ključevi za odobravanje.** Bilo koji pristupni ključ. Potpisuje opasne naredbe i nikada ne otvara konfiguraciju.

Otključavanje se obavlja po uređaju. Nakon jednog otključavanja svakodnevni rad s CLI-jem ne traži dodir pristupnog ključa.

## Postavljanje

Preduvjeti: dvofaktorska autentifikacija na korisničkom računu, pružatelj pristupnih ključeva s podrškom za PRF (ili telefon putem QR koda) te Chrome 133+, Edge 133+, Firefox 130+ ili Safari 17+.

1. Otvorite **Trezor** u postavkama portala i kliknite **Postavi trezor**.
2. Registrirajte ključ za otključavanje i kliknite **Stvori spremište konfiguracija**.
3. Spremite **komplet za oporavak**. Postavljanje se ne može dovršiti bez njega.
4. Dodajte drugi ključ za otključavanje, kako zbog gubitka jednog uređaja ne biste ostali bez pristupa.
5. Povežite CLI:

```bash
rdc vault enable
```

Naredba ispisuje poveznicu i kod za uparivanje. Otvorite poveznicu u pregledniku prijavljenom na isti korisnički račun, potvrdite kod i otključajte. Pojedinosti su na stranici [Upis i sinkronizacija](/hr/docs/config-storage-sync).

## Ključevi za otključavanje i ključevi za odobravanje

Prema zadanim postavkama jedan pristupni ključ obavlja oba posla kada može otključavati. Član ili cijela organizacija mogu zahtijevati zaseban ključ za odobravanje. Kompatibilnost pristupnih ključeva i komplet za oporavak opisani su na stranici [Ključevi i oporavak](/hr/docs/config-storage-keys).

## Odobrenja

Opasna naredba mijenja ili briše podatke na stroju ili u repozitoriju.

- **Sigurni način (zadano).** Svaka opasna naredba traži jedan dodir ključa za odobravanje, koji vrijedi za tu naredbu jednom.
- **Opasno dopusti.** Prema zadanim postavkama isključeno. Vlasnik ili administrator omogućuje ga za organizaciju, a zatim ga član uključuje na 15 minuta do 8 sati. Dok traje, prikazuje se traka s obavijesti.
- **Nije obuhvaćeno.** Grand repozitoriji i brisanja cijelih repozitorija traže odobrenje i kada je „Opasno dopusti” uključeno, a „Opasno dopusti” ne obuhvaća naredbe koje predloži AI. AI prije nekih koraka pita člana, a drugi se koraci mogu izvršiti bez pitanja.

## Konfiguracije po timu

Postavka organizacije određuje koliko konfiguracija tim može imati. Vlasnik ili administrator mijenja je na stranici Trezor nakon potvrde identiteta.

| Postavka | Ponašanje |
|---|---|
| **Jedna** (zadano) | Svaki tim ima jednu konfiguraciju. |
| **Više** | Tim može imati više od jedne. |

- Organizacije koje su već imale nekoliko konfiguracija za neki tim počinju s postavkom **Više**. Vraćanje na **Jedna** odbija se dok bilo koji tim ima više od jedne.
- Prva konfiguracija tima njegova je **zadana** i konzola nju otvara. Brisanjem zadane na njezino mjesto dolazi najstarija preostala konfiguracija tima.
- Uz postavku **Jedna**, `rdc vault enable` za tim koji već ima konfiguraciju nudi povezivanje s njom. Bez terminala naredba završava pogreškom u kojoj je naveden ID konfiguracije. Za povezivanje pokrenite je ponovno s `--config-id <id>`.

## Imenovanje konfiguracija

Konfiguracija može imati naziv, na primjer `prod-eu`. Naziv se prije prijenosa šifrira u pregledniku ili CLI-ju, pa poslužitelj pohranjuje samo šifrirani sadržaj i nikada ga ne čita. Nazivi su jedinstveni unutar tima, uspoređuju se bez obzira na velika i mala slova i dodatne razmake, a mogu imati od 1 do 64 znaka. Konfiguracija bez naziva prikazuje svoj kratki ID.

```bash
rdc vault enable --name prod-eu
```

- **Postojeći naziv.** CLI se bez upita povezuje s konfiguracijom tog naziva u timu.
- **Novi naziv.** CLI stvara konfiguraciju s tim nazivom.
- **Zauzet naziv.** Naredba završava i navodi ID postojeće konfiguracije. Odaberite drugi naziv ili za povezivanje navedite `--config-id <id>`.
- **Zadano.** Bez `--name` koristi se naziv lokalne konfiguracije.

Na portalu naredba **Imenuj** daje naziv neimenovanoj konfiguraciji, a preimenovanje ga mijenja. Promjena ključa ponovno šifrira sve nazive.

## Promjene drugih članova
<!-- proof: config-change-toast -->

Kada drugi član pošalje promjene, portal za novu verziju doznaje u roku od pet minuta, ili odmah kad dobije fokus, a svaki čitatelj vidi tko ju je zapisao.

- **Skočna obavijest.** Otključan portal sam učitava noviju verziju i prikazuje obavijest poput `v43 by <name>, 2 min ago: machines/x changed`, s prve dvije promijenjene putanje i brojem ostalih.
- **Zaključano.** Zaključan portal ne učitava ništa i prikazuje `Config changed (v43 by <name>). Unlock to load.`, jednom po verziji.
- **Spajanje u uređivaču.** Uređivač konfiguracije nikada ne prepisuje nespremljene promjene. Prikazuje traku s obavijesti da postoji novija verzija i spaja pri spremanju: izmjene različitih polja se kombiniraju, a polje promijenjeno na obje strane navodi se na popisu kako biste za svaki redak zadržali svoju izmjenu ili preuzeli drugu verziju. Spremanje ostaje onemogućeno dok se ne odabere svaki redak i dok rezultat ne prođe provjeru sheme.
- **CLI.** `rdc vault status` prikazuje verziju u predmemoriji i verziju na poslužitelju, uz podatak tko ju je i kada zapisao. Bez mreže ispisuje `serverVersion: unknown`. Slanje koje i nakon tri pokušaja ostane u sukobu navodi verziju na poslužitelju i autora te upućuje na `rdc vault refresh`.

## Izolacija timova
<!-- proof: config-isolation -->

Prelazak na zaseban trezor za svaki tim nije dostupan u ovoj verziji.

Vlasnik organizacije može svakom timu dati vlastito spremište konfiguracija i ključ. Vlasnik potvrđuje pristupnim ključem, a zatim drži stranicu otvorenom dok preglednik premješta svaku spremljenu verziju konfiguracija svakog tima pod novi ključ tog tima. Komplet za oporavak prikazuje se jednom na kraju i otvara sva nova spremišta. Tko je imao ključ organizacije prije promjene, i dalje ga ima, pa ono što je već preuzeo ostaje čitljivo; izolacija štiti ono što se zapiše poslije.

## Još nije dostupno

Odabir druge zadane konfiguracije na portalu još nije dostupan. Dok se ne uključi izolacija timova, konfiguracije svih timova dijele jedan ključ organizacije, a ograničavanje po timovima je kontrola pristupa na strani poslužitelja, a ne kriptografska izolacija.

## Povezano

- [Ključevi i oporavak](/hr/docs/config-storage-keys): pristupni ključevi, komplet za oporavak, članovi i promjena ključa
- [Upis i sinkronizacija](/hr/docs/config-storage-sync): upis uređaja bez sučelja, čitanje bez mreže, verzije
- [Sigurnost](/hr/docs/config-storage-security): zaštita, ograničenja i rješavanje problema
- [Sigurnosni model](/hr/docs/security-model): tko što može vidjeti
- [Web-konzola](/hr/docs/web-console): otključavanje u pregledniku
