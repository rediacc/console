---
title: "Sigurnosni model: odobrenja, promjena ključa i oporavak"
description: "Zašto neke naredbe traže dodir pristupnog ključa, kako ih dopustiti do 8 sati, što se događa pri promjeni ključa i što se može oporaviti."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: hr
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Sigurnosni model: odobrenja, promjena ključa i oporavak

Ova stranica obuhvaća pristupne ključeve koji otključavaju i odobravaju, načine odobravanja opasnih naredbi, promjenu ključa i oporavak. Širi model opisan je na stranici [Sigurnosni model](/hr/docs/security-model).

## Uloge pristupnih ključeva

| Uloga | Pristupni ključ | Namjena |
|---|---|---|
| Ključ za otključavanje | Pristupni ključ s PRF-om: sigurnosni ključ, telefon, iCloud Keychain, Google Password Manager, 1Password | Otvara konfiguraciju |
| Ključ za odobravanje | Bilo koji pristupni ključ, uključujući Bitwarden | Potpisuje odobrenja; nikada ne otvara konfiguraciju |

Prema zadanim postavkama jedan pristupni ključ radi oboje kada može otključavati. Član ili organizacija mogu zahtijevati zaseban ključ za odobravanje. Svaki član čuva kod za oporavak. Preporučuje se zaseban ključ za odobravanje na drugom uređaju.

## Odobrenja

- **Sigurni način (zadano).** Jedan dodir po opasnoj naredbi. Svako odobrenje potpisuje točno tu naredbu i vrijedi jednom.
- **Opasno dopusti.** Organizacija ga omogućuje (prema zadanim postavkama isključeno). Član ga uključuje na 15 minuta do 8 sati. U tom se razdoblju opasne naredbe izvršavaju bez dodira pristupnog ključa, osim u niže navedenim iznimkama. Dok je uključen prikazuje se traka s obavijesti, a završava kada se konfiguracija zaključa.
- **Nije obuhvaćeno.** Grand repozitoriji i brisanja cijelih repozitorija traže odobrenje i kada je „Opasno dopusti” uključeno, a „Opasno dopusti” ne obuhvaća naredbe koje predloži AI. AI prije nekih koraka pita člana, a drugi se koraci mogu izvršiti bez pitanja.
- **Zakazane rutine.** Sigurnosne provjere, sigurnosne kopije i provjere ispravnosti primjenjuju samo vrste popravaka koje je administrator unaprijed odobrio, na odobrenim strojevima i repozitorijima. Sve ostalo čeka osobu.

## Koje naredbe traže pristupni ključ

U web-konzoli ove naredbe traže pristupni ključ. Svaka druga naredba izvršava se bez njega. Pregled (`--dry-run` ili naredba koja samo prikazuje pregled dok se ne zada `--apply`) ništa ne mijenja i ne treba pristupni ključ.

| Područje | Naredbe |
|---|---|
| Repozitoriji | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Sigurnosne kopije | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Strojevi | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klasteri i spremišta podataka | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfiguracija i trezor | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Ostalo | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Neke ga naredbe traže samo u određenim slučajevima:

- **Na izvornom repozitoriju, ne na kopiji:** `repo merge` i `repo pull`.
- **Uz opciju koja kupuje stroj:** `repo push --provision` i `repo migrate --provision`.
- **Uz opciju koja odbacuje podatke:** `ops up --discard-snapshots` i `ops up --discard-disks`.
- **Uz opciju koja naredbi za stroj dopušta da učini više:** `machine repair --with-backup`, `machine repair --window-override` i `machine restart-services --include-docker`.
- **Uz lozinku za prvu prijavu na stroj:** `machine add --password`.

Popis govori kako se naredba potvrđuje, a ne da se svaka naredba može izvršiti u web-konzoli.

### rdc u terminalu

Organizacija može postaviti da `rdc` traži pristupni ključ i u terminalu. Prekidač **Traži pristupni ključ u terminalu** nalazi se na stranici Sigurnost organizacije. Organizacijama stvorenima od verzije 5.0.0 nadalje on je od početka uključen, a starijima je od početka isključen. Vlasnik ili administrator uključuje ga nakon potvrde identiteta, a isključuje pristupnim ključem.

Dok je prekidač uključen:

- `rdc` traži pristupni ključ za iste naredbe kao i web-konzola, a također kada naredba prikazuje tajnu (`--reveal`) ili povezuje konfiguraciju pomoću tajne stroja (`vault enable --machine-secret`).
- `rdc` ispisuje poveznicu i kontrolni kod. Otvorite poveznicu u pregledniku ili na telefonu, usporedite kod i potvrdite pristupnim ključem. Zatim se naredba nastavlja.
- Pristupni ključ traži se samo za konfiguraciju iz trezora. Za konfiguraciju koja je samo datoteka na računalu nikada se ne traži.
- Skripta, raspored i računalo upisano tajnom stroja ne mogu izvršavati te naredbe jer ondje nema nikoga tko bi odgovorio. `rdc` se odmah zaustavlja s pogreškom. Jedini je način za njih isključiti prekidač za cijelu organizaciju.
- Osoba bez pristupnog ključa odmah dobiva pogrešku. Dodaje pristupni ključ na stranici Trezor i ponovno pokreće naredbu. Tko je jedini vlasnik organizacije i nema pristupni ključ, najprije čini isto, i onda kada želi isključiti prekidač.

Prekidač štiti od pogrešaka. Ne zaustavlja nekoga tko ima ukradeni uređaj: `rdc` prije verzije 5.0.0 ne traži ključ, a verzija koju je netko izmijenio može preskočiti to pitanje. Zaštitite uređaje šifriranjem diska i zaključavanjem zaslona, a izgubljeni uređaj odmah uklonite.

## Promjena ključa

Promjena ključa organizacije ima četiri učinka:

1. Svaki trenutačni član čiji je kod administrator usporedio dobiva novi ključ.
2. Svaka konfiguracija i njezina povijest šifriraju se novim ključem.
3. Zamjenjuje se vlastita tajna poslužitelja.
4. Uklonjeni članovi ne dobivaju ništa.

Dva se koda uspoređuju telefonski ili osobno: administrator upisuje kod svakog člana, a svaki član upisuje kod trezora prije nego što se novi ključ upotrijebi. Poslužitelj ne prikazuje nijedan od tih kodova. Organizacija umjesto toga može nakon promjene ključa ponovno pozvati svakog člana.

## Što se može oporaviti

![Putevi otključavanja i oporavka](/img/security-unlock-recovery.svg)

| Situacija | Oporavak |
|---|---|
| Izgubljen ključ za otključavanje, zaseban ključ za odobravanje pri ruci | Otključajte kompletom za oporavak, izgubljeni ključ uklonite ključem za odobravanje, a zatim dodajte novi ključ za otključavanje |
| Izgubljen ključ za otključavanje, bez ključa za odobravanje | Otključajte kompletom za oporavak i na stranici **Utori za ključeve** prijavite da je ključ izgubljen. Može se ukloniti nakon 3 do 7 dana, a zatim dodajte novi ključ za otključavanje |
| Izgubljen komplet | Ponovno ga generirajte s pomoću ispravnog ključa za otključavanje; stari ispis prestaje vrijediti |
| Sve je izgubljeno | Vlasnik ili administrator ponovno dodaje člana |
| Posljednji nositelj ključa izgubi sve | Oporavak nije moguć, zato se traže komplet za oporavak i drugi nositelj ključa |
| Član je uklonjen | Njegovi ključevi i tokeni nestaju odmah |

Poslužitelj odbija brisanje ključa za otključavanje, uklanjanje člana ili odlazak člana nakon kojeg bi ostalo manje od dva nositelja ključa i nijedan kod za oporavak.

## Povezano

- [Sigurnosni model](/hr/docs/security-model)
- [Sigurnosne obavijesti](/hr/docs/security-advisories#approvals)
- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
