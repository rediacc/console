---
title: "Saugumo modelis: patvirtinimai, rakto keitimas ir atkūrimas"
description: "Kodėl kai kurios komandos prašo prieigos rakto palietimo, kaip jas leisti iki 8 valandų, ką padaro rakto keitimas ir ką galima atkurti."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: lt
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Saugumo modelis: patvirtinimai, rakto keitimas ir atkūrimas

Šiame puslapyje aprašomi atrakinantys ir tvirtinantys prieigos raktai, pavojingų komandų patvirtinimo režimai, rakto keitimas ir atkūrimas. Platesnis modelis aprašytas puslapyje [Saugumo modelis](/lt/docs/security-model).

## Prieigos raktų vaidmenys

| Vaidmuo | Prieigos raktas | Paskirtis |
|---|---|---|
| Atrakinimo raktas | Prieigos raktas su PRF: saugos raktas, telefonas, iCloud Keychain, Google Password Manager, 1Password | Atveria konfigūraciją |
| Tvirtinimo raktas | Bet koks prieigos raktas, taip pat Bitwarden | Pasirašo patvirtinimus; konfigūracijos niekada neatveria |

Pagal numatytuosius nustatymus vienas prieigos raktas atlieka abu vaidmenis, jei juo galima atrakinti. Narys arba organizacija gali reikalauti atskiro tvirtinimo rakto. Kiekvienas narys saugo atkūrimo kodą. Rekomenduojama turėti atskirą tvirtinimo raktą kitame įrenginyje.

## Patvirtinimai

- **Saugus režimas (numatytasis).** Vienas palietimas kiekvienai pavojingai komandai. Kiekvienas patvirtinimas pasirašo lygiai tą komandą ir galioja vieną kartą.
- **Leisti rizikingai.** Šį režimą leidžia organizacija (pagal numatytuosius nustatymus išjungtas). Narys įjungia jį laikotarpiui nuo 15 minučių iki 8 valandų. Per tą laiką pavojingos komandos vykdomos be palietimo, išskyrus toliau nurodytas išimtis. Kol režimas įjungtas, rodoma juosta, o užsirakinus konfigūracijai jis baigiasi.
- **Netaikoma.** Pagrindinėms (grand) saugykloms ir visos saugyklos ištrynimui patvirtinimo prašoma ir tada, kai įjungta „Leisti rizikingai“, o DI siūlomoms komandoms „Leisti rizikingai“ netaikoma. Prieš kai kuriuos veiksmus DI paklausia nario, o kiti veiksmai gali būti atliekami neklausiant.
- **Suplanuotos reguliarios užduotys.** Saugumo patikros, atsarginės kopijos ir būklės patikros taiko tik tų tipų pataisymus, kurias administratorius patvirtino iš anksto, ir tik patvirtintuose įrenginiuose bei saugyklose. Visa kita laukia žmogaus.

## Kurios komandos prašo prieigos rakto

Žiniatinklio konsolėje šios komandos prašo prieigos rakto. Visos kitos komandos vykdomos be jo. Peržiūra (`--dry-run` arba komanda, kuri tik rodo peržiūrą, kol nenurodoma `--apply`) nieko nekeičia ir prieigos rakto nereikalauja.

| Sritis | Komandos |
|---|---|
| Saugyklos | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Atsarginės kopijos | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Įrenginiai | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klasteriai ir duomenų talpyklos | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfigūracija ir seifas | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Kita | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Kai kurios komandos jo prašo tik tam tikrais atvejais:

- **Pradinėje saugykloje, ne kopijoje:** `repo merge` ir `repo pull`.
- **Su parinktimi, kuri nuperka įrenginį:** `repo push --provision` ir `repo migrate --provision`.
- **Su parinktimi, kuri pašalina duomenis:** `ops up --discard-snapshots` ir `ops up --discard-disks`.
- **Su parinktimi, kuri leidžia įrenginio komandai padaryti daugiau:** `machine repair --with-backup`, `machine repair --window-override` ir `machine restart-services --include-docker`.
- **Su slaptažodžiu pirmajam prisijungimui prie įrenginio:** `machine add --password`.

Sąrašas nurodo, kaip komanda patvirtinama, o ne tai, kad kiekvieną komandą galima vykdyti žiniatinklio konsolėje.

### rdc terminale

Organizacija gali nustatyti, kad `rdc` prašytų prieigos rakto ir terminale. Jungiklis yra **Prašyti prieigos rakto terminale** puslapyje „Organizacijos saugumas“. Organizacijose, sukurtose nuo 5.0.0 versijos, jis iš pradžių įjungtas, o senesnėse iš pradžių išjungtas. Savininkas ar administratorius jį įjungia patvirtinęs savo tapatybę, o išjungia prieigos raktu.

Kol jungiklis įjungtas:

- `rdc` prašo prieigos rakto vykdant tas pačias komandas kaip žiniatinklio konsolėje, taip pat kai komanda parodo paslaptį (`--reveal`) arba susieja konfigūraciją su įrenginio paslaptimi (`vault enable --machine-secret`).
- `rdc` parodo nuorodą ir atitikties kodą. Atverkite nuorodą naršyklėje arba telefone, palyginkite kodą ir patvirtinkite prieigos raktu. Tada komanda vykdoma toliau.
- Prieigos rakto prašo tik konfigūracija iš seifo. Konfigūracija, kuri yra tik failas kompiuteryje, jo niekada neprašo.
- Scenarijus, suplanuota užduotis ir kompiuteris, susietas su įrenginio paslaptimi, negali vykdyti šių komandų, nes nėra kam atsakyti. `rdc` iš karto sustoja su klaida. Vienintelis būdas jiems yra išjungti jungiklį visai organizacijai.
- Asmuo be prieigos rakto iš karto gauna klaidą. Jis prideda prieigos raktą puslapyje „Seifas“ ir paleidžia komandą dar kartą. Kas yra vienintelis organizacijos savininkas ir neturi prieigos rakto, pirmiausia padaro tą patį, taip pat ir norėdamas išjungti jungiklį.

Jungiklis saugo nuo klaidų. Jis nesustabdo to, kas turi pavogtą įrenginį: senesnis nei 5.0.0 versijos `rdc` neklausia, o kieno nors pakeista programa gali klausimą praleisti. Apsaugokite įrenginius disko šifravimu ir ekrano užraktu, o prarastą įrenginį pašalinkite iš karto.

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
| Prarastas atrakinimo raktas, atskiras tvirtinimo raktas po ranka | Atrakinkite atkūrimo rinkiniu, tvirtinimo raktu pašalinkite prarastą raktą, tada pridėkite naują atrakinimo raktą |
| Prarastas atrakinimo raktas, tvirtinimo rakto nėra | Atrakinkite atkūrimo rinkiniu ir puslapyje **Raktų lizdai** praneškite, kad raktas prarastas. Jį bus galima pašalinti po 3–7 dienų, tada pridėkite naują atrakinimo raktą |
| Prarastas rinkinys | Sugeneruokite jį iš naujo veikiančiu atrakinimo raktu; senasis spaudinys nustoja galioti |
| Prarasta viskas | Savininkas ar administratorius prideda narį iš naujo |
| Paskutinis rakto turėtojas praranda viską | Atkurti neįmanoma, todėl prašoma atkūrimo rinkinio ir antro rakto turėtojo |
| Narys pašalintas | Jo raktai ir žetonai nustoja galioti iš karto |

Serveris neleidžia ištrinti atrakinimo rakto, pašalinti nario ar nariui išeiti, jei po to liktų mažiau nei du rakto turėtojai ir nebūtų atkūrimo kodo.

## Susiję puslapiai

- [Saugumo modelis](/lt/docs/security-model)
- [Saugumo pranešimai](/lt/docs/security-advisories#approvals)
- [DI agentų saugumas](/lt/docs/ai-agents-safety)
