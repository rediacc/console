---
title: "Proxy i izvršitelj"
description: "Kako se naredbe iz preglednika i tankog klijenta izvode preko usluge naredbi koja dokazuje svoj identitet prije nego što joj se išta pošalje"
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: hr
sourceHash: "fdd407b762b26c62"
---

# Proxy i izvršitelj

Prema zadanim postavkama `rdc` radi na računalu operatera s njegovom konfiguracijom i SSH ključevima i izravno se povezuje s poslužiteljima. Model s proxyjem dijeli to na dva dijela: na tanki klijent i na **uslugu naredbi** (izvršitelja), koja obavlja posao. Gumb Pokreni u [web-konzoli](/hr/docs/web-console) i CLI zastavica `--proxy` tanki su klijenti i govore isti protokol.

## Namjera naredbe

Tanki klijent šalje identifikator naredbe (njezinu putanju u CLI ugovoru, na primjer `repo up`) i njezine parametre. Usluga naredbi pronalazi naredbu u istom ugovoru i izvodi je preko vlastite SSH veze. Ispis se klijentu prenosi u hodu.

Usluga naredbi je CLI pokrenut kao poslužitelj naredbom `rdc serve`, na jedan od dva načina:

- **`--mode daemon`** radi na računalu koje organizacija nadzire i upisuje se kao svaki CLI (pogledajte [Upis i sinkronizacija](/hr/docs/config-storage-sync)). SSH nikad ne napušta mrežu organizacije i nijedan Rediacc sustav ne vidi tajnu. Potrebno je da `REDIACC_TOKEN` bude token korisničkog računa s opsezima `proxy:exec` i `audit:write`, koji stvara vlasnik ili administrator, a sluša na `127.0.0.1` osim ako `--host` kaže drukčije. Adresa koja nije lokalna (loopback) odbija se ako nisu zadani `--tls-cert` i `--tls-key`, a tada daemon poslužuje HTTPS, pa bearer tokeni nikad ne prolaze mrežom nezaštićeni.
- **`--mode container`** radi u spremniku koji Rediacc hostira u svakoj regiji, zasebnom za svaku organizaciju. Spremnik ne pohranjuje ključ konfiguracije. Tijekom rada u svojoj radnoj memoriji otvara dijelove konfiguracije: [što otvara i na koliko dugo](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Hostirane sesije

Hostirana usluga naredbi nikad ne prima ključ organizacije.

1. **Dokazani identitet.** Usluga potpisuje svoju ponudu sesije, a preglednik ili CLI provjerava potpis prema ključevima ugrađenima u klijent. Prepravljena ponuda ne prolazi provjeru i ništa joj se ne šalje.
2. **Vezana sesija.** Sadržaj poslan za jednu sesiju, organizaciju i odredište ne može se otvoriti u drugoj.
3. **Ključevi za dijelove konfiguracije.** Za svaku naredbu klijent šalje naredbu, njezino odobrenje i ključeve onih dijelova konfiguracije koje usluga za nju otvara. Usluga te dijelove drži dok naredba ne završi. AI razgovor, zakazana pokretanja i udaljeni MCP imaju [vlastita pravila](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Zapečaćen ispis.** Ispis se vraća šifriran, pa poslužitelj korisničkih računa i rubna mreža prenose samo šifrirani tekst.
5. **Ograničenja.** Sesija završava nakon 30 minuta neaktivnosti, najkasnije nakon 8 sati, te kad se konfiguracija zaključa u pregledniku.

Sesija pripada jednom ovlaštenju i jednom timu. Korisnik u dva tima dobiva dvije sesije s dvije konfiguracije, a konfiguracija jednog tima nikad se ne poslužuje drugome. Ovlaštenje traje 30 minuta od posljednje upotrebe. Kad izvršitelj više ne poznaje sesiju (`EXECUTOR_SESSION_UNKNOWN`, na primjer nakon ponovnog pokretanja), CLI otvara novu i jednom ponavlja naredbu.

Opasne naredbe nose odobrenje potpisano članovim ključem za odobravanje upravo za tu naredbu, a usluga svako odobrenje izvršava jednom. Rad bez nadzora, poput zakazanih rutina i ovlaštenja agenata, dobiva strojeve i repozitorije odobrene za njega, sa SSH ključem, postavkama i dijelom stanja iz konfiguracije.

## Promjene konfiguracije

Naredba koja u konfiguraciju dodaje repozitorij, poput `repo create` ili `repo fork`, sprema promjenu u spremište konfiguracija prije nego što dirne stroj. `repo delete` najprije radi na stroju, a konfiguraciju mijenja nakon toga. Ako se ta promjena ne može spremiti, unos ostaje, a drugo pokretanje `rdc repo delete` bez `--proxy` to rješava. Hostirana usluga nema ključ kojim bi mogla spremiti konfiguraciju. Ona vraća promjenu, a preglednik ili `rdc` je provjerava i sprema, unutar onoga što članov tim smije mijenjati. Istodobna promjena s drugog uređaja spaja se, a spremanje se ponavlja. Promjena preko udaljenog MCP-a čeka zapečaćena dok je čovjek ne odobri u pregledniku. Kad se novi repozitorij ne može spremiti, naredba staje prije ikakvog posla na stroju i javlja `CONFIG_WRITE_UNAVAILABLE` ili `CONFIG_WRITE_FAILED`, pa ne nastaje volumen ni fork bez unosa u konfiguraciji. Istek vremena ili izgubljeni tok nikad ne uklanjaju unos repozitorija čiji posao možda još traje. I naredba koja nešto mijenja završava pogreškom `AUDIT_UNAVAILABLE` kad se njezin revizijski događaj ne može isporučiti.

## Što se može izvoditi preko proxyja

Svaka naredba u ugovoru ima zastavicu `proxyCapable`, a usluga naredbi provodi je bez obzira na to što klijent pošalje.

| Vrsta naredbe | Preko proxyja |
|---|:---:|
| Na razini stroja, neinteraktivne (postavljanje, sigurnosna kopija, status, dnevnici) | Da |
| Na razini konfiguracije, u ugovoru označene za udaljenu upotrebu (na primjer `config show`, `config set`, `machine add`) | Da |
| Na razini konfiguracije, neoznačene (na primjer `config edit`; web-konzola ih šalje u svoj uređivač konfiguracije) | Ne |
| Interaktivne (terminali, VS Code sesije) | Ne, nema TTY-ja |
| Prijenosi sa strane klijenta, poput `rdc repo sync` | Ne, izvršitelj nema pristup datotekama klijenta |

Web-konzola čita istu zastavicu kad odlučuje dobiva li naredba gumb Pokreni.

## Odobrenje pristupnim ključem uz `--proxy`

Kada naredba treba pristupni ključ, primjerice za promjenu izvorne aplikacije, `rdc --proxy` ispisuje poveznicu na stranicu za odobrenje, QR kod i kontrolni kod te čeka. Stranica prikazuje isti kontrolni kod; prije potvrde oba se uspoređuju. Odobrenje vrijedi točno za tu naredbu, koja se zatim izvodi jednom. Naredba koja postavi pitanje završava bez ikakve promjene. Potvrdan odgovor pokreće novo izvođenje s vlastitim odobrenjem. Neke se naredbe ne mogu ovako odobriti i odbijaju se, među njima one koje ne navode poslužitelj, kao što su naredbe za klaster ili spremište podataka, te `rdc repo migrate`. AI agent ili skripta bez terminala ne dobiva upit.

## Poznati strojevi i pristup

Usluga naredbi odbija stroj za koji nije zabilježen identitet poslužitelja (`SSH_HOST_KEY_UNPINNED`). Zabilježite ga jednom naredbom `rdc machine scan-keys <machine>` ili potvrdite otisak u web-konzoli. Propusnice za strojeve, ograničenja izvorišne adrese i pripadne pogreške opisani su na stranici [Pristup izvršitelja i propusnice za strojeve](/hr/docs/proxy-and-executor-access).

## Poslovi

Svaka naredba na razini stroja izvodi se na stroju kao posao (job), pa prekinuta veza nikad ne zaustavlja rad. Kratki poslovi vraćaju rezultat u istom zahtjevu, a dulji vraćaju ID posla koji možete provjeravati ili čekati. Pogledajte stranicu [Poslovi, zapisi o poslovima i provjera stanja](/hr/docs/proxy-and-executor-jobs).

## Povezano

- [Web-konzola](/hr/docs/web-console)
- [Pohrana konfiguracija](/hr/docs/config-storage)
- [Sigurnosni model](/hr/docs/security-model)
