---
title: "Saugumo modelis: patvirtinimai, rakto keitimas ir atkūrimas"
description: "Prieigos raktų vaidmenys, kaip patvirtinamos pavojingos komandos, kas nutinka pakeitus organizacijos raktą ir ką galima atkurti."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: lt
sourceHash: "ed66a23f2d519ccb"
---

# Saugumo modelis: patvirtinimai, rakto keitimas ir atkūrimas

Šiame puslapyje aprašomi atrakinantys ir tvirtinantys prieigos raktai, pavojingų komandų patvirtinimo režimai, rakto keitimas ir atkūrimas. Platesnis modelis aprašytas puslapyje [Saugumo modelis](/lt/docs/security-model).

## Prieigos raktų vaidmenys

| Vaidmuo | Prieigos raktas | Paskirtis |
|---|---|---|
| Atrakinimo raktas | Prieigos raktas su PRF: saugos raktas, telefonas, iCloud Keychain, Google Password Manager, 1Password | Atveria konfigūraciją |
| Tvirtinimo raktas | Bet koks prieigos raktas, taip pat Bitwarden | Pasirašo patvirtinimus; konfigūracijos niekada neatveria |

Pagal numatytuosius nustatymus vienas prieigos raktas atlieka abu vaidmenis, jei juo galima atrakinti. Narys arba organizacija gali reikalauti atskiro tvirtinimo rakto. Kiekvienas narys saugo atkūrimo kodą ir antrą atrakinimo raktą.

## Patvirtinimai

- **Saugus režimas (numatytasis).** Vienas palietimas kiekvienai pavojingai komandai. Kiekvienas patvirtinimas pasirašo lygiai tą komandą ir galioja vieną kartą.
- **Leisti rizikingai.** Šį režimą leidžia organizacija (pagal numatytuosius nustatymus išjungtas). Narys įjungia jį laikotarpiui nuo 15 minučių iki 8 valandų, kol jis įjungtas, rodoma juosta, o užsirakinus konfigūracijai jis baigiasi.
- **Netaikoma.** Pagrindinėms (grand) saugykloms ir visos saugyklos ištrynimui patvirtinimo prašoma ir tada, kai įjungta „Leisti rizikingai“, o DI siūlomoms komandoms „Leisti rizikingai“ netaikoma. Prieš kai kuriuos veiksmus DI paklausia nario, o kiti veiksmai gali būti atliekami neklausiant.
- **Suplanuotos reguliarios užduotys.** Saugumo patikros, atsarginės kopijos ir būklės patikros taiko tik tų tipų pataisymus, kurias administratorius patvirtino iš anksto, ir tik patvirtintuose įrenginiuose bei saugyklose. Visa kita laukia žmogaus.

## Kurios komandos prašo prieigos rakto

Žiniatinklio konsolėje šios komandos prašo prieigos rakto. Visos kitos komandos vykdomos be jo. Peržiūra (`--dry-run` arba komanda, kuri tik rodo peržiūrą, kol nenurodoma `--apply`) nieko nekeičia ir prieigos rakto nereikalauja.

| Sritis | Komandos |
|---|---|
| Saugyklos | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| Atsarginės kopijos | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| Įrenginiai | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| Klasteriai ir duomenų talpyklos | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfigūracija ir seifas | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Kita | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Kai kurios komandos jo prašo tik tam tikrais atvejais:

- **Pradinėje saugykloje, ne kopijoje:** `repo merge` ir `repo pull`.
- **Su parinktimi, kuri nuperka įrenginį:** `repo push --provision` ir `repo migrate --provision`.
- **Su parinktimi, kuri pašalina duomenis:** `ops up --discard-snapshots` ir `ops up --discard-disks`.
- **Su slaptažodžiu pirmajam prisijungimui prie įrenginio:** `machine add --password`.

Sąrašas nurodo, kaip komanda patvirtinama, o ne tai, kad kiekvieną komandą galima vykdyti žiniatinklio konsolėje.

## Rakto keitimas

Organizacijos rakto keitimas turi keturias pasekmes:

1. Naują raktą gauna kiekvienas dabartinis narys, kurio kodą administratorius palygino.
2. Pakeičiamas kiekvienos konfigūracijos ir jos istorijos raktas.
3. Pakeičiama paties serverio paslaptis.
4. Pašalinti nariai negauna nieko.

Du kodai palyginami telefonu arba gyvai: administratorius įveda kiekvieno nario kodą, o kiekvienas narys įveda seifo kodą prieš panaudojant naują raktą. Serveris nerodo nė vieno iš šių kodų. Organizacija vietoj to gali po rakto keitimo kiekvieną narį pakviesti iš naujo.

## Ką galima atkurti

![Atrakinimo ir atkūrimo keliai](/img/security-unlock-recovery.svg)

| Situacija | Atkūrimas |
|---|---|
| Prarastas įrenginys | Atrakinkite antru atrakinimo raktu ir pridėkite naują raktą vietoj prarastojo |
| Prarasti atrakinimo raktai | Atrakinkite atkūrimo rinkiniu ir užregistruokite naują atrakinimo raktą |
| Prarastas rinkinys | Sugeneruokite jį iš naujo veikiančiu atrakinimo raktu; senasis spaudinys nustoja galioti |
| Prarasta viskas | Savininkas ar administratorius prideda narį iš naujo |
| Paskutinis rakto turėtojas praranda viską | Atkurti neįmanoma, todėl prašoma antro atrakinimo rakto ir antro rakto turėtojo |
| Narys pašalintas | Jo raktai ir žetonai nustoja galioti iš karto |

Serveris neleidžia ištrinti atrakinimo rakto, pašalinti nario ar nariui išeiti, jei po to liktų mažiau nei du rakto turėtojai ir nebūtų atkūrimo kodo.

## Susiję puslapiai

- [Saugumo modelis](/lt/docs/security-model)
- [Saugumo pranešimai](/lt/docs/security-advisories#approvals)
- [DI agentų saugumas](/lt/docs/ai-agents-safety)
