---
title: Noslēpumi, maskēšana un atzarojumi MI aģentiem
description: Kā priekšnosacījums --current, maskēšanas aizstājēji un repozitoriju noslēpumi neļauj MI aģentam lasīt vai aizstāt piekļuves datus un ko atzarojums tomēr pārmanto.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: lv
sourceHash: "3b6944cdcea76b02"
---

Uz sensitīvām izmaiņām attiecas `passwd(1)` noteikums: lai mainītu noslēpumu, jāpierāda, ka pašreizējā vērtība ir zināma. Cilvēki un aģenti iet caur tiem pašiem vārtiem, un apiet tos no tastatūras nevar. Noslēpumus maskē arī nolasot, tāpēc aģents var sekot vērtībai, to neredzot.

## Priekšnosacījums `--current`

1. Izsaucējs nodod pašreizējo vērtību atklātā tekstā ar `--current -`, caur stdin.
2. CLI aprēķina tās jaucējvērtību un salīdzina ar saglabātās vērtības jaucējvērtību.
3. Ja tie sakrīt, izmaiņa tiek ierakstīta. Ja nesakrīt, tā tiek atteikta un reģistrēta auditā.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` nolasa vērtību no stdin, tāpēc tā nenonāk čaulas vēsturē un procesu sarakstā. Viens izsaukums nolasa vienu vērtību, tāpēc vispirms tiek noņemta vecā vērtība, un pēc tam `--current null` norāda, ka vērtības nav. Atsevišķa repozitorija noslēpumam šīs divas komandas ir `rdc repo secret unset <repo> --key <KEY> --current -` un `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Aģents, kuram vecā vērtība nekad nav bijusi, caur vārtiem netiks. Vārti neļauj klusi nomainīt vērtību, neļauj izzināt atklāto tekstu (atbildē ar jaucējvērtību tā nav) un noķer testa vērtības iestatīšanu no produkcijas vides čaulas.

Lai nomainītu vērtību bez vecās, cilvēks interaktīvā terminālī izpilda `rdc config field rotate --pointer <pointer> --new -` vai komandai `rdc repo secret set` pievieno `--rotate-secret`. Aģentiem un skriptiem bez termināļa joprojām vajadzīgs `--current`.

Lai uzskaitītu laukus, ar kuriem izsaucējam jārīkojas kā ar sensitīviem, izpildiet `rdc config field list --sensitive --output json`. Komanda atgriež katra rādītāja veidni un tā veidu (`secret`, `credential`, `pii` vai `identifier`).

### Norādes par nākamo darbību

Ja priekšnosacījums neizpildās, JSON apvalkā ir objekts `errors[].next`. Aģents nodod `next.options[].run` cilvēkam burtiski, nevis izdomā komandu pats. Nomaiņas variants jāizpilda cilvēkam, un aģentam tas tiek atteikts. Lauku uzbūve aprakstīta lapā [JSON izvade](/lv/docs/ai-agents-json-output#structured-next-action-hints).

## Maskēšana

Lasīšanas komandas, piemēram, `config show`, `config field get` un `config edit --dump --redacted`, slepeno lauku vietā atgriež aizstājējus:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8 rakstzīmju galotne ir īsa jaucējvērtība. Tā ļauj atšķirt divas vērtības, un no tās nevar atgūt sākotnējo vērtību. `--reveal` darbojas tikai cilvēkam interaktīvā terminālī. Aģentiem tiek atteikts, un katra atļauja vai atteikums tiek reģistrēts auditā.

Arī [tīmekļa portāla tērzēšana](/lv/docs/ai-console) maskē noslēpumus rīku izvadē, pirms modelis to izlasa. Maskētājs zina precīzas to noslēpumu vērtības, ko saruna ir atvērusi (konfigurācijas laukus ar veidu `secret` vai `credential` un reģistrētos repozitoriju noslēpumus), arī visos to ierastajos pierakstos, un maskē arī vērtības, kas atbilst zināmiem noslēpumu paraugiem, piemēram, atslēgas un vērtības pārus, komandrindas karodziņus un piekļuves datus URL adresēs. Modelis katras vērtības vietā lasa aizstājēju.

Otra pārbaude meklē zināmās vērtības visā izejošajā uzvednē. Vērtība, kas izslīdējusi cauri pirmajai maskai, tiek aizstāta tur, un notikums tiek uzskaitīts kā `secret_redacted_late`.

Cilvēks, kas lasa tērzēšanu, joprojām redz īsto izvadi. Katra maskētā vērtība ir attēlota kā birka ar uzrakstu „Paslēpts no MI: ” un noslēpuma nosaukumu. Noklikšķinot uz birkas, vērtība parādās tajā vietā. Vērtība nāk no izvades kopijas, kas lapā jau ir, un tās iegūšanai netiek sūtīts neviens pieprasījums.

Tērzēšana pati nosauc robežu: zināmie noslēpumi ir paslēpti no MI, un tas nav solījums, ka paslēpts ir katrs noslēpums. Noslēpums, kuram maskētājam nav ne vērtības, ne parauga, nonāk pie modeļa atklātā tekstā, tāpēc piekļuves datus, kur iespējams, neturiet failos un komandu izvadē ([repozitorija noslēpumi](/lv/docs/repositories-secrets)). Noslēpumi, kuros ir mazāk par sešām rakstzīmēm, ne vienmēr tiek maskēti.

## Ko Rediacc neizolē

Atzarojums sākumā ir precīza sākotnējā repozitorija kopija. Kods, dati un `.env` faili atzarojumā ir tādi paši. Tāpēc ilgtermiņa piekļuves datus trešās puses pakalpojumam (maksājumu atslēgu, mākoņa piekļuves atslēgu), kas atrodas repozitorijā, var izlasīt aģents, kas strādā atzarojumā, un trešās puses pakalpojums neatšķir atzarojumu no produkcijas vides.

| Robeža | Atbildīgais |
|---|---|
| Repozitorija dati, piekļuves tvērums, aģentu aizsargi, audita žurnāls, noslēpumu ievadīšana izvietošanas laikā | Rediacc |
| Lietotnes kods, kas izmanto noslēpumus, un attēlā iestrādātie piekļuves dati | Repozitorija izstrādātājs |

Iebūvētais risinājums ir [repozitorija noslēpumi](/lv/docs/repositories-secrets). Tie glabājas atsevišķi no repozitorija diska un netiek kopēti uz atzarojumu, tāpēc atzarojums startē ar tukšu noslēpumu karti. Tos aizsargā tie paši `--current` vārti. Viena repozitorija compose fails nevar atsaukties uz cita repozitorija noslēpumiem.

Atlikušās nepilnības novērš divi paradumi:

1. Neturiet produkcijas vides piekļuves datus repozitorija paša failos. Attēlā iekļauts `.env` vai piekļuves dati, kas `up()` laikā ierakstīti sējumā, tiek iekopēti katrā atzarojumā. Esošos pārceliet uz repozitorija noslēpumiem.
2. Ierobežojiet atzarojuma izejošo tīklu, kur lietotne to atļauj. Jauns atzarojums saņem politiku `registry`: pats atzarojums ārpusē nesasniedz neko, un attēlus lejupielādē tikai tā Docker dēmons. Pats atzarojums joprojām var uzmeklēt vārdus, izmantojot savas mašīnas vārdu serverus, un `none` pārtrauc arī to. `rdc repo policy set <fork> --egress` to sašaurina uz `none` vai paplašina ar resursdatoru sarakstu ([Atzarojuma izejošais tīkls](/lv/docs/repositories-limits#fork-egress)).

## Saistītās lapas

- [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety)
- [Audita žurnāls](/lv/docs/ai-agents-safety-audit)
- [Šifrētā konfigurāciju krātuve](/lv/docs/config-storage)
