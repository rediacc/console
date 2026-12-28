---
title: "Copii între sisteme"
description: "Trimiteți un depozit pe alt sistem, aduceți-l înapoi, listați ce a lăsat un push și migrați un depozit între sisteme."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: ro
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Copii între sisteme

`rdc repo push` și `rdc repo pull` copiază prin SSH un depozit criptat între două sisteme deja prezente în configurație. Copierea în sine nu implică niciun server de conturi și nicio stocare în cloud. Ambele comenzi au nevoie de o licență de depozit validă, iar o licență Free este suficientă ([De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations)). Pentru un istoric la momente precise, folosiți în schimb [instantaneele](/ro/docs/backup-restore-snapshots).

Fiecare comandă acționează asupra unui singur depozit, adresat printr-o referință (`name`, `name:tag` sau `name@machine`). Nu există o formă pentru toate depozitele.

## Un fork pe alt sistem

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Comanda creează un fork temporar, îl trimite la `server-1`, elimină forkul temporar de pe primul sistem și pornește copia pe celălalt sistem. Configurația o înregistrează ca `my-app-server-1:staging`. Fără `--up`, copia nu este pornită.

- Originalul continuă să ruleze și nu este modificat.
- Toate datele aplicației sunt copiate, inclusiv parolele stocate. Limitele de resurse, nu.
- După o întrerupere, rulați din nou aceeași comandă. Continuă de unde a rămas.

Dacă `server-1` nu are domeniu, copia nu are adresă publică. Pentru a-i atribui una:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Imaginea este copiată cu același GUID, deci este un backup sau o migrare, nu un fork. Pentru o copie independentă, [creați un fork pe celălalt sistem](#a-fork-on-another-machine). Primul push transferă întreaga imagine. Cele următoare trimit numai blocurile modificate față de o imagine de bază păstrată, fără opțiuni suplimentare. Copia ajunge ca artefact de backup, nu ca depozit în funcțiune. Pentru a o transforma într-un depozit în funcțiune, rulați:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opțiune | Efect |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destinația. Un nume de stocare este refuzat |
| `--provision <provider>` | Creează ținta printr-un furnizor cloud, dacă lipsește |
| `--checkpoint` | Nu este acceptată în această versiune. Aplicația pornește de pe discul ei |
| `--force` | Suprascrie un backup existent |
| `--bwlimit <limit>` | Limita de transfer, de exemplu `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Alegeți explicit imaginea de bază sau strategia delta pe blocuri |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Demontați depozitul dacă este montat. Pull refuză să înlocuiască un depozit aflat în uz, inclusiv unul bazat pe directoare.
2. Rulați pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` și `--strategy` funcționează ca la push.
3. Adăugați `--up` pentru montare și implementare în aceeași comandă sau rulați apoi `rdc repo up`.

## Când copia de la destinație poate fi mai nouă

Un push sau un pull înlocuiește copia de la destinație numai când aceasta este o stare anterioară a ceea ce se trimite. Orice reîmprospătare obișnuită este un astfel de caz și nu se întreabă nimic.

| Copia de la destinație | Ce se întâmplă |
|-----------------------------|--------------|
| Este ce a lăsat acolo un transfer anterior de aici | Este înlocuită |
| A fost folosită acolo între timp sau altceva a fost pus în locul ei | Transferul este refuzat înainte să se trimită ceva, chiar și cu `--force` |
| Nimic nu dovedește care dintre ele este mai veche | Este pusă deoparte, iar transferul continuă |

Rezultatul transferului numește copia pusă deoparte, cu dimensiunea și ultima scriere. Ea rămâne până când o persoană o șterge. `rdc machine health` o raportează și raportează și transferurile refuzate, cu codul de ieșire 1 până când cineva decide. Pe sistemul care păstrează copia, comanda următoare arată fiecare astfel de copie, cu comenzile care o readuc sau o șterg:

```bash
sudo renet repository put-aside --list
```

Primul transfer după o actualizare poate pune deoparte o copie o singură dată, pentru că niciun transfer anterior nu a lăsat o înregistrare. Se păstrează o singură copie pentru fiecare depozit. Când o a doua este în dubiu, transferul este refuzat.

Pornirea unui standby contează ca utilizare a lui, iar următorul push către el este refuzat. Pentru a încerca un standby, faceți acolo un fork al copiei și porniți forkul.

O scriere se ia în calcul după momentul ei. rdc nu vede o scriere care îi redă unui fișier dintr-un depozit bazat pe directoare exact momentul vechi, cum pot face `rsync --inplace -t` sau un container VeraCrypt.

Un pull nu verifică mai întâi spațiul liber. Pe sistemul care face pull poate fi nevoie de spațiu până la dimensiunea depozitului. Când discul se umple, pull eșuează, ce a adus este eliminat, iar copia de acolo rămâne cum era.

Decide rdc-ul care pornește transferul, așa că fiecare calculator și fiecare job care face push are nevoie de un rdc actual.

## Ce lasă un push

```bash
rdc repo list --machine server-1
```

Copia apare sub propriul nume. Un al doilea rând, cu un GUID brut, este baza păstrată care face ca următorul push să fie incremental. `rdc backup list --machine <machine>` citește numai folderele `hot/` și `cold/` ale execuțiilor programate, așa că nu afișează o copie trimisă prin push.

## Migrare

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrarea transferă în două faze: o copiere masivă în timp ce depozitul rulează și o oprire scurtă pentru delta. Ea mută depozitul: pe sistemul vechi nu mai rulează nimic după aceea. Discul lui este păstrat acolo cel puțin 7 zile, sau, cu `--keep-source`, până când o persoană îl șterge. Vedeți [discul vechi](/ro/docs/repositories-migrate#the-old-disk). Push lasă sursa neatinsă.

| Opțiune | Efect |
|--------|--------|
| `--provision <provider>` | Creează ținta printr-un furnizor precum `hetzner` sau `linode` |
| `--checkpoint` | Nu este acceptată în această versiune. Aplicația pornește de pe discul ei |
| `--skip-dns` | Sare peste actualizarea înregistrărilor DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Ca la push |

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Descărcarea backupului](/ro/docs/backup-download)
- [Depozite](/ro/docs/repositories)
