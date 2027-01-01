---
title: Kūrimo aplinkos, paleidžiamos per kelias sekundes
description: Per kelias sekundes atšakokite gamybinę saugyklą į izoliuotą, vienkartinę kūrimo aplinką su tais pačiais duomenimis ir paslaugomis.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: lt
sourceHash: "18f994c9e44e7db7"
---

# Kūrimo aplinkos, paleidžiamos per kelias sekundes

Bandomosios aplinkos ima skirtis nuo gamybinės dėl rankinių pakeitimų, nesutampančių versijų ir pasenusių duomenų. [Atšaka](/lt/docs/repositories) to išvengia: tai saugyklos kopija, nepakeistus duomenis besidalijanti su šaltiniu, todėl aplinka per kelias sekundes paleidžiama iš tikrų duomenų ir tikrų paslaugų aprašų ir beveik neužima papildomos vietos diske, kol nepradeda skirtis.

> Šiame puslapyje aprašomas naudojimo atvejis, o ne kliento atvejo tyrimas.

## Ką atšaka duoda programuotojui

- **Atitiktis gamybinei aplinkai.** Atšaka turi pirminės saugyklos failus, duomenų bazes ir compose aprašus, buvusius atšakojimo akimirką.
- **Greitis.** 1 GB ir 100 GB saugyklos atšakojamos maždaug per tiek pat laiko. `--up` tuo pačiu veiksmu prijungia saugyklą ir paleidžia paslaugas.
- **Izoliacija.** Atšaka turi savo Docker demoną ir savo privačius adresus. Darbas joje negali paveikti pirminės saugyklos.
- **Maža kaina.** Bendri blokai laikomi vieną kartą, todėl vietą užima tik pakeitimai.
- **Saugūs prisijungimo duomenys.** [Saugyklos paslaptys](/lt/docs/repositories-secrets) į atšakas nekopijuojamos, todėl kūrimo kopija negali jungtis prie išorinių paslaugų gamybinės aplinkos vardu.

Prisijungimo duomenys, įrašyti į failus saugyklos viduje, nukopijuojami kartu su duomenimis. Žr. [Ko Rediacc neizoliuoja](/lt/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Aplinkos sukūrimas ir pašalinimas

1. Atšakokite saugyklą ir paleiskite ją:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Tarpinio serverio maršrutus perskaitykite išvestyje arba paleiskite `rdc machine status server-1 --containers`. Atšakos maršrutai yra po pirminės saugyklos subdomenu, pavyzdžiui, `api-fork-feature-x.my-app.server-1.example.com`.
3. Dirbkite atšakoje. `rdc repo diff my-app:feature-x` parodo, kurie failai pasikeitė.
4. Baigę pašalinkite ją:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Tos pačios komandos veikia scenarijuje ar CI užduotyje, nes `rdc` yra komandų eilutės įrankis. Jei kitam veiksmui nereikia parengtų paslaugų, prie `--up` pridėkite `--no-wait`.

## Išsaugokite vertingą būseną

Naudinga pasirodžiusią atšaką galima užfiksuoti pavadintu įrašu (commit) ir vėliau vėl išskleisti. Žr. [Šakojimas kaip su Git](/lt/docs/repo-branching).

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories)
- [Šakojimas kaip su Git](/lt/docs/repo-branching)
- [rdc repo diff](/lt/docs/repo-diff)
- [Atkūrimas grįžtant laiku atgal](/lt/docs/time-travel-recovery)
- [Atnaujinimai be rizikos](/lt/docs/risk-free-upgrades)
