---
title: "Konfigurāciju krātuves atslēgas un atkopšana"
description: "Atbloķēšanas atslēgas, apstiprināšanas atslēgas, atkopšanas komplekts, dalībnieki un organizācijas atslēgas maiņa"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: lv
sourceHash: "4b0fbbc67679a59f"
---

# Atslēgas un atkopšana

Katrs dalībnieks atver konfigurāciju ar savām atbloķēšanas atslēgām un bīstamas komandas apstiprina ar apstiprināšanas atslēgu. Šajā lapā aprakstīti atslēgu veidi, atkopšanas komplekts, dalībnieku pārvaldība un organizācijas atslēgas maiņa. Par iestatīšanu skatiet [Konfigurāciju krātuve](/lv/docs/config-storage).

## Atslēgu veidi

| Loma | Kuras piekļuves atslēgas | Ko tā dara |
|---|---|---|
| **Atbloķēšanas atslēga** | Piekļuves atslēga, kas rada PRF noslēpumu | Atver konfigurāciju |
| **Apstiprināšanas atslēga** | Jebkura piekļuves atslēga | Paraksta bīstamu komandu apstiprinājumus |
| **Atkopšanas kods** | `RC1-` kods no atkopšanas komplekta | Atver konfigurāciju, ja atbloķēšanas atslēga nav pie rokas |

Organizācija lapā Seifs var ieslēgt **Prasīt piekļuves atslēgas**. Tad dalībnieki atbloķē ar piekļuves atslēgu, un vienīgais cits veids ir atkopšanas kods. Atbloķēšanas atslēgas pievieno un noņem lapā Seifs, neko nešifrējot no jauna.

## Piekļuves atslēgu saderība

| Sniedzējs | Atbloķēšanas atslēga | Apstiprināšanas atslēga |
|---|:---:|:---:|
| YubiKey un citas FIDO2 drošības atslēgas | Jā | Jā |
| iCloud Keychain (macOS 15+, iOS 18+) | Jā | Jā |
| Google Password Manager | Jā | Jā |
| 1Password, Dashlane | Jā | Jā |
| Bitwarden paplašinājums | Nē | Jā |
| Windows Hello | Nē | Jā |

Galddators bez lokāla PRF autentifikatora var izmantot tālruni: pārlūks parāda QR kodu, un tālrunis apstiprina pieprasījumu. Hibrīdajam PRF vajadzīga iOS 18.4+ vai jaunākā Android versija.

## Atkopšanas komplekts

Reģistrējoties katrs dalībnieks saņem komplektu, kurā ir krātuves nosaukums, konta e-pasta adrese, kods, koda QR un atkopšanas soļi. Lai pārliecinātos, ka komplekts ir saglabāts, pirms reģistrācijas turpināšanas prasa ievadīt koda pēdējās 4 rakstzīmes vai noskenēt tā QR kodu. Ja atkopšanas kods tiek izmantots, par to tiek paziņots visiem krātuves dalībniekiem, un pēc tam dalībnieks kodu patur vai nomaina.

## Aizsardzība pret piekļuves zaudēšanu

Serveris atsakās dzēst atbloķēšanas atslēgu, noņemt dalībnieku vai pieņemt dalībnieka aiziešanu, ja pēc tam paliktu mazāk nekā divi atslēgu turētāji un nebūtu atkopšanas koda. Ierīču noslēpumi un aģentu atļaujas par atslēgu turētājiem netiek uzskatīti. Ja pēdējais atslēgas turētājs zaudē visas atbloķēšanas atslēgas un komplektu, krātuvi atkopt nevar.

## Dalībnieki

Dalībniekus pārvalda portāla lapā **Seifa dalībnieki**.

1. **Pievienošana.** Jaunais dalībnieks pārlūkā izveido atslēgu pāri, un administratora atbloķētais pārlūks aizzīmogo tam organizācijas atslēgu.
2. **Pārbaude.** Pirms atslēgas kopīgošanas dalībnieks pa tālruni vai klātienē nolasa kodu no sava ekrāna, un administrators to ieraksta. Pēc tam administrators nolasa seifa kodu, un dalībnieks to ieraksta, pirms atver atslēgu. Portāls rāda abus kodus atbloķēšanas metožu lapā.
3. **Noņemšana.** Dalībnieka atslēgas un pilnvaras tiek izdzēstas uzreiz. Nepieciešama divu faktoru autentifikācija un atkārtota autentifikācija.

## Organizācijas atslēgas maiņa

Izmantojiet lapu Seifs vai izpildiet:

```bash
rdc vault rotate-key
```

- Jauno atslēgu saņem katrs dalībnieks, kura kodu administrators ir ierakstījis. Katrs no viņiem nākamajā atbloķēšanas reizē ieraksta seifa kodu, ko nolasa administrators. Visi pārējie tiek uzaicināti no jauna.
- Administrators, kurš atbloķē ar piekļuves atslēgu, vispirms saglabā jaunu atkopšanas komplektu. Vecais darbojas, līdz maiņa ir pabeigta.
- Visas konfigurācijas, to vēsture un politika tiek šifrētas no jauna.
- Noņemtie dalībnieki neko nesaņem.
- Ierīču noslēpumi un aģentu atļaujas zaudē spēku, un tie jāizsniedz no jauna.

Organizācija var izvēlēties arī **Uzaicināt no jauna pēc atslēgas maiņas**: jauno atslēgu saņem tikai administrators, un visi pārējie dalībnieki pievienojas vēlreiz ar uzaicinājumu.

## Saistītās lapas

- [Konfigurāciju krātuve](/lv/docs/config-storage)
- [Konfigurāciju krātuves drošība](/lv/docs/config-storage-security)
- [Drošības modelis](/lv/docs/security-model)
