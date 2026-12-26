---
title: "Stocarea configurațiilor: chei și recuperare"
description: Chei de deblocare, chei de aprobare, kitul de recuperare, membri și schimbarea cheii organizației
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: ro
sourceHash: "4b0fbbc67679a59f"
---

# Chei și recuperare

Fiecare membru deschide configurația cu propriile chei de deblocare și aprobă comenzile periculoase cu o cheie de aprobare. Această pagină prezintă tipurile de chei, kitul de recuperare, administrarea membrilor și schimbarea cheii organizației. Pentru configurare, vedeți [Stocarea configurațiilor](/ro/docs/config-storage).

## Tipuri de chei

| Rol | Ce chei de acces | La ce servește |
|---|---|---|
| **Cheie de deblocare** | O cheie de acces (passkey) care produce un secret PRF | Deschide configurația |
| **Cheie de aprobare** | Orice cheie de acces | Semnează aprobările pentru comenzile periculoase |
| **Cod de recuperare** | Codul `RC1-` din kitul de recuperare | Deschide configurația când nu aveți o cheie de deblocare la îndemână |

O organizație poate activa **Obligativitatea cheilor de acces** pe pagina Seif. Membrii deblochează atunci cu o cheie de acces, iar codul de recuperare este singura altă cale. Cheile de deblocare se adaugă și se elimină pe pagina **Seif** din portal, fără a recripta nimic.

## Compatibilitatea cheilor de acces

| Furnizor | Cheie de deblocare | Cheie de aprobare |
|---|:---:|:---:|
| YubiKey și alte chei de securitate FIDO2 | Da | Da |
| iCloud Keychain (macOS 15+, iOS 18+) | Da | Da |
| Google Password Manager | Da | Da |
| 1Password, Dashlane | Da | Da |
| Extensia Bitwarden | Nu | Da |
| Windows Hello | Nu | Da |

Un computer fără un autentificator PRF local poate folosi un telefon: browserul afișează un cod QR, iar telefonul aprobă solicitarea. PRF hibrid necesită iOS 18.4+ sau un Android actual.

## Kitul de recuperare

La înscriere, fiecare membru primește un kit cu numele spațiului de configurații, adresa de e-mail a contului, codul, un cod QR al acestuia și pașii de recuperare. Înainte de a continua înscrierea, o verificare a salvării cere ultimele 4 caractere ale codului sau scanarea codului QR. Folosirea codului de recuperare anunță toți membrii spațiului de configurații, iar membrul păstrează apoi codul sau îl înlocuiește.

## Protecția împotriva blocării accesului

Serverul refuză să șteargă o cheie de deblocare, să elimine un membru sau să accepte plecarea unui membru dacă ar rămâne astfel mai puțin de doi deținători de chei și niciun cod de recuperare. Secretele de sistem și autorizațiile de agent nu se numără ca deținători de chei. Dacă ultimul deținător de chei pierde toate cheile de deblocare și kitul, spațiul de configurații nu poate fi recuperat.

## Membri

Administrați membrii în portal, pe pagina **Membrii seifului**.

1. **Adăugare.** Noul membru creează în browser o pereche de chei, iar browserul deblocat al unui administrator sigilează cheia organizației pentru această pereche.
2. **Verificare.** Înainte ca cheia să fie partajată, membrul citește codul de pe propriul ecran, la telefon sau față în față, iar administratorul îl introduce. Apoi administratorul citește codul seifului, iar membrul îl introduce înainte de a deschide cheia. Portalul afișează ambele coduri pe pagina cu metodele de deblocare.
3. **Eliminare.** Cheile și tokenurile membrului sunt șterse imediat. Sunt necesare autentificarea cu doi factori și reautentificarea.

## Schimbarea cheii organizației

Folosiți pagina **Seif** din portal sau rulați:

```bash
rdc vault rotate-key
```

- Cheia nouă ajunge la fiecare membru al cărui cod a fost introdus de administrator. Fiecare dintre ei introduce la următoarea deblocare codul seifului, citit de administrator. Toți ceilalți sunt invitați din nou.
- Un administrator care deblochează cu o cheie de acces salvează mai întâi un nou kit de recuperare. Cel vechi funcționează până când schimbarea se încheie.
- Fiecare configurație, istoricul și politica ei sunt recriptate.
- Membrii eliminați nu primesc nimic.
- Secretele de sistem și autorizațiile de agent încetează și trebuie emise din nou.

O organizație poate alege în schimb **Reinvitare după schimbarea cheii**: noua cheie ajunge numai la administrator, iar ceilalți membri se alătură din nou printr-o invitație.

## Pagini conexe

- [Stocarea configurațiilor](/ro/docs/config-storage)
- [Securitate](/ro/docs/config-storage-security)
- [Modelul de securitate](/ro/docs/security-model)
