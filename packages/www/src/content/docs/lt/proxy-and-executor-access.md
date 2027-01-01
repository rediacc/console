---
title: Vykdytojo prieiga ir įrenginių leidimai
description: Kaip žmonės ir komandų paslauga pasiekia įrenginius ir kaip apriboti adresus, iš kurių SSH raktai gali jungtis
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: lt
sourceHash: "2db6e84fc71217bb"
---

# Vykdytojo prieiga ir įrenginių leidimai

Žmonės ir komandų paslauga pasiekia įrenginius trumpalaikiais leidimais, o organizacija gali apriboti tinklo adresus, iš kurių gali jungtis kiekvienas SSH raktas. Vykdymo modelį žr. [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor).

## Įrenginių leidimai

Įrenginio leidimas yra SSH sertifikatas, galiojantis apie 8 valandas ir pasirašytas sertifikavimo įstaigos, kurią valdo organizacijos administratoriai. Įrenginiai pasitiki šia įstaiga, o ne atskirais raktais. Pašalintas narys netenka prieigos prie įrenginių, kai baigiasi leidimo galiojimas, arba iš karto, kai skubiai nutraukiama prieiga prie įrenginių.

## Įrašykite įrenginio tapatybę

Komandų paslauga jungiasi tik prie įrenginių, kurių SSH raktas (host key) įrašytas. Pasikeitęs SSH raktas atmetamas, kol administratorius nepatvirtina naujojo.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` parodo nuskaitymo rezultatą jo neįrašant. Tas pats veiksmas yra ir žiniatinklio konsolėje: ten parodomas kontrolinis atspaudas, kurį reikia patvirtinti.

## Apribokite šaltinio adresus

Konfigūracijos skyriuje `access` laikomi leidžiami SSH raktų IPv4 ir IPv6 adresų intervalai, nustatomi visai konfigūracijai, atskiram raktui arba atskiram įrenginiui. Tada įrenginys priima raktą tik iš adresų, iš kurių jungiasi jo vykdytojas.

1. Užregistruokite raktą su Rediacc debesijoje veikiančio vykdytojo intervalais:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Šie du intervalai yra pastebėti Rediacc debesijoje veikiančio vykdytojo išeinančio srauto intervalai, o ne paskelbtas sąrašas, todėl jie gali keistis.

2. Priskirkite raktą įrenginiui:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` ir `--clear-ranges` pakoreguoja to įrenginio intervalus.

3. Peržiūrėkite, tada įrašykite prieigos eilutes į įrenginį:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Galiojančias eilutes peržiūrėkite su `rdc machine access show <machine>`.

`machine setup` iš naujo pritaiko prieigos eilutes, todėl atkurtas įrenginys atgauna savo apribojimus.

## Atmesti įrašymai

| Klaida | Reikšmė | Ką daryti |
|---|---|---|
| `ACCESS_LOCKOUT` | Įrašymas užblokuotų dabartinį SSH seansą, nes jo adresas nepatenka į naudojamo rakto intervalus. Niekas neįrašyta. | Pridėkite dabartinį adresą prie intervalų arba įrašykite iš leidžiamo adreso |
| `ACCESS_FILE_CHANGED` | Failas įrenginyje per tą laiką pasikeitė. Niekas nepritaikyta. | Pakartokite įrašymą |

## Susiję puslapiai

- [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor)
- [Saugumo modelis](/lt/docs/security-model)
- [Žiniatinklio konsolė](/lt/docs/web-console)
