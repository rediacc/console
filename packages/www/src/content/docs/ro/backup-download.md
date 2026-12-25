---
title: "Descărcarea backupului"
description: "Copiați imaginea criptată a unui depozit într-un director local sau pe un disc extern, păstrați câte un fișier pentru fiecare instantaneu sau reconstruiți-o din spațiul de backup, fără niciun sistem."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: ro
sourceHash: "081d4435f059ca03"
---

# Descărcarea backupului

`rdc backup download` păstrează o copie a imaginii criptate a unui depozit într-un director local sau pe un disc extern. Copia este același text cifrat care se află pe sistem, iar cheia de disc care o deschide rămâne în configurație. De aceea, folosiți [stocarea configurațiilor](/ro/docs/config-storage) ca să o păstrați în siguranță. Fără cheia de disc, imaginea nu poate fi deschisă.

## Descărcare de pe un sistem

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Montați discul. `--to` trebuie să fie un director existent, în care se poate scrie, și nu este creat niciodată.
2. Rulați comanda. La fiecare execuție se face temporar un instantaneu al depozitului, se trimit diferențele cu rsync și se compară un sha256 cu instantaneul de pe sistem.
3. Găsiți imaginea la `<machine>/<name>.<tag>.<time>.img`, cu un fișier `.state.json` lângă ea.

Fiecare execuție scrie un fișier propriu, deci copiile anterioare rămân. Pentru a economisi transfer și spațiu, adăugați `--update`: execuția transformă atunci cea mai nouă copie anterioară în noul instantaneu prin delta rsync, iar destinația are nevoie de loc pentru o singură copie, nu două. După aceea, copia mai veche nu mai există, iar rezultatul comenzii numește ambele instantanee. `--update <file>` alege altă copie. Spațiul liber este verificat mai întâi.

Opțiuni utile: `--all -m <machine>` copiază toate depozitele grand de pe sistem (`--include-forks` adaugă forkurile), `--bwlimit <rate>` limitează lățimea de bandă (`100Mbps`, `12.5M`), `--checkpoint` îngheață mai întâi depozitul, `--retries <n>` stabilește numărul de reîncercări după o eroare de rețea (implicit 3), `--skip-verify` omite comparația sha256, iar `--skip-space-check` afișează un avertisment în loc să refuze când spațiul liber poate fi insuficient.

### Execuții întrerupte

Fișierul de stare conține `status`, care rămâne `incomplete` (inutilizabil) până când o execuție este verificată. După o întrerupere, rulați din nou aceeași comandă. Se trimit numai diferențele, iar comanda se încheie cu codul 0 când starea este `complete`.

### Cerințe și discuri

Transferul are nevoie local de rsync 3.1.3 sau mai nou, fără alternativă prin SFTP. Pe macOS rulați `brew install rsync`, deoarece openrsync inclus în sistem nu poate efectua transferul. Pe Windows, instalați MSYS2 cu rsync sau folosiți aplicația desktop. FAT32 nu poate păstra un fișier mai mare de 4 GiB, iar execuția este refuzată. exFAT fără suport pentru fișiere rare (sparse) stochează întreaga dimensiune aparentă.

## Descărcare din spațiul de backup

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` reconstruiește imaginea din spațiul de fragmente (chunk store), fără a implica vreun sistem. Acceptă exact un nume de depozit și niciuna dintre opțiunile de descărcare de pe sistem de mai sus, deoarece preluarea din spațiu verifică fiecare fragment și se reia singură.

- **Token.** `REDIACC_TOKEN` are nevoie de permisiunile `backup:read` și `backup:restore`. O autentificare din CLI nu include niciodată `backup:restore`, deci creați tokenul în pagina Tokenuri API din portal, pe o echipă, ca proprietar sau administrator al organizației.
- **Instantaneu.** Se preia cel mai nou al depozitului indicat. Un fork are propriile instantanee, deci indicați-l ca `name:tag`. `--at <time|snapshot>` alege altul, iar `--from <storeId>` citește un anumit [spațiu de backup](/ro/docs/backup-destinations).
- **Script.** Când backupurile depozitului provin de pe două sisteme și `rdc` nu poate stabili care este cel vizat, un script este refuzat. Indicați sistemul o singură dată, ca `mail@<machine>`, și aceeași comandă funcționează în fiecare noapte. Pentru un sistem care nu este în configurație, mesajul de refuz afișează un cod de folosit în locul numelui.
- **Reluare.** O preluare întreruptă păstrează copia parțială, iar aceeași comandă continuă.

Imaginea este scrisă în `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` este ora UTC a instantaneului și identificatorul său scurt, deci fiecare instantaneu își păstrează propriul fișier și o descărcare nu modifică niciodată alta. În afara Linux, imaginea rămâne criptată și nu poate fi deschisă local, așa că trimiteți-o pe un sistem Linux cu `rdc backup upload`.

Pentru a economisi transfer și spațiu, `--update <file>` transformă o imagine mai veche din același director în instantaneul preluat. După aceea, imaginea mai veche nu mai există, iar rezultatul comenzii numește ambele instantanee.

## Încărcarea unei copii înapoi

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` trimite o imagine descărcată pe un sistem și o înregistrează ca depozit nou. Transferul se reia după o întrerupere, iar sistemul verifică sha256 și confirmă că imaginea este un depozit criptat valid înainte de a o pune la locul ei. Fișierul de stare de lângă imagine furnizează cheia de disc. Dacă fișierul s-a pierdut, `--from-repo <name>` indică depozitul care o furnizează. Alte opțiuni: `--as <name>` dă un nume depozitului, `--datastore <name>` alege datastore-ul, `--up` îl pornește, `--bwlimit` și `--retries` funcționează ca la descărcare, iar `--skip-verify` omite comparația sha256.

O imagine încărcată readuce propriile date ale clientului. Prima ei licență nu este amânată niciodată din cauza numărului de sisteme, chiar dacă depozitul pornește câteva zile mai târziu sau de pe alt calculator cu aceeași configurație. Dacă contul nu cunoaște depozitul din care a fost copiată imaginea, licența se consideră lucrare nouă, iar `rdc` anunță acest lucru înainte de transfer. Un `rdc` mai vechi care modifică configurația înainte de această primă licență pierde originea, iar licența se consideră atunci lucrare nouă: actualizați mai întâi toate instalările `rdc` care folosesc configurația.

## Instantanee de transfer rămase

Un transfer oprit forțat poate lăsa în urmă instantaneul său. `rdc machine prune <machine>` îl șterge (`--dry-run` îl listează mai întâi).

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Copii între sisteme](/ro/docs/backup-restore-machine-copy)
- [Curățare](/ro/docs/pruning)
