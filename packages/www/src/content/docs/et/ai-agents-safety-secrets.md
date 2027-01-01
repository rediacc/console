---
title: Saladused, varjamine ja hargnemised AI agentidele
description: Kuidas eeltingimus --current, varjatud asendajad ja hoidlapõhised saladused takistavad AI agendil mandaate lugemast või asendamast ning mida hargnemine ikkagi pärib.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: et
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Tundlikud muudatused järgivad käsu `passwd(1)` reeglit: saladuse muutmiseks tõesta, et praegune väärtus on teada. Inimesed ja agendid läbivad sama värava, klaviatuurist möödapääsu pole. Saladused varjatakse ka lugemisel, nii et agent saab väärtust jälgida seda nägemata.

## Eeltingimus `--current`

1. Kutsuja annab praeguse avateksti üle lipuga `--current -`, standardsisendi kaudu.
2. CLI räsib selle ja võrdleb räsi salvestatud väärtuse sõrmejäljega.
3. Kokkulangevus kirjutab muudatuse. Mittekokkulangevus lükatakse tagasi ja auditeeritakse.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` loeb väärtuse standardsisendist, mis hoiab selle väljas käsuajaloost ja protsessiloendist. Üks kutse loeb ainult ühe väärtuse, seega eemaldatakse esmalt vana väärtus ja `--current null` ütleb seejärel, et väärtust ei ole. Hoidlapõhise saladuse puhul on need kaks käsku `rdc repo secret unset <repo> --key <KEY> --current -` ja `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agent, kellel vana väärtust kunagi polnud, ei saa väravat läbida. Värav blokeerib vaikse rotatsiooni, blokeerib avateksti proovimise (sõrmejälje vastus seda ei sisalda) ja tabab testväärtuse seadmise tootmiskestast.

Rotatsiooniks ilma vana väärtuseta käivitab inimene interaktiivses terminalis käsu `rdc config field rotate --pointer <pointer> --new -` või annab käsule `rdc repo secret set` lipu `--rotate-secret`. Agendid ja terminalita skriptid vajavad ikkagi lippu `--current`.

Väljade loetlemiseks, mida kutsuja peab tundlikuks pidama, käivita `rdc config field list --sensitive --output json`. See tagastab iga viidamalli ja selle liigi (`secret`, `credential`, `pii` või `identifier`).

### Järgmise sammu vihjed

Ebaõnnestunud eeltingimus tagastab JSON-ümbrikus objekti `errors[].next`. Agent edastab `next.options[].run` inimesele sõna-sõnalt, mitte ei mõtle käsku ise välja. Rotatsiooni valik on inimesele käivitamiseks ja agendile keelatud. Väljade paigutus on lehel [JSON-väljund](/et/docs/ai-agents-json-output#structured-next-action-hints).

## Varjamine

Lugemised nagu `config show`, `config field get` ja `config edit --dump --redacted` tagastavad saladuste väljade asemel asendajad:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8-märgiline lõpp on lühike sõrmejälg. See eristab kaht väärtust ja seda ei saa tagasi pöörata. `--reveal` töötab ainult inimesele interaktiivses terminalis. Agentidele keeldutakse ning iga luba või keeldumine auditeeritakse.

Veebiportaali [vestlus](/et/docs/ai-console) varjab saladused ka tööriistade väljundis enne, kui mudel seda loeb. Varjaja teab täpseid väärtusi nende saladuste kohta, mille vestlus on avanud (konfiguratsiooniväljad liigiga `secret` või `credential` ning registreeritud hoidla saladused), laiendatuna nende levinud kirjapiltideks, ning varjab ka väärtusi, mis vastavad tuntud saladusemustritele, näiteks võtme-väärtuse paarid, käsurea lipud ja URL-ides olevad mandaadid. Mudel loeb iga väärtuse asemel asendajat.

Teine kontroll skaneerib kogu väljuvat viipa tuntud väärtuste suhtes. Väärtus, mis esimesest varjamisest mööda libises, asendatakse seal ning sündmus loetakse tähisena `secret_redacted_late`.

Vestlust lugev inimene näeb endiselt tegelikku väljundit. Iga varjatud väärtus kuvatakse märgisena „Tehisintellektilt peidetud: ", millele järgneb saladuse silt. Märgisele klõpsamine näitab väärtust selles kohas. Väärtus pärineb väljundi koopiast, mis lehel juba olemas on, ning selle toomiseks ei tehta ühtegi päringut.

Vestlus ise nimetab piiri: tuntud saladused on tehisintellektilt peidetud, kuid see ei tähenda, et iga saladus oleks. Saladus, mille jaoks varjajal pole väärtust ega mustrit, jõuab mudelini lihttekstina, seepärast hoia mandaadid võimaluse korral failidest ja käsuväljundist väljas ([hoidlapõhised saladused](/et/docs/repositories-secrets)). Vähem kui kuue märgiga saladusi ei varjata alati.

## Mida Rediacc ei eralda

Hargnemine algab lähtehoidla täpse koopiana. Kood, andmed ja `.env` failid on hargnemises identsed. Kolmanda osapoole teenuse pikaealine mandaat (makseivõti, pilve ligipääsuvõti) hoidla sees on seega loetav hargnemises töötavale agendile ning kolmanda osapoole teenus ei erista hargnemist tootmisest.

| Piir | Vastutaja |
|---|---|
| Hoidla andmed, ligipääsuulatus, agendi kaitsed, auditilogi, saladuste sissepritsimine juurutamisel | Rediacc |
| Saladusi kasutav rakenduse kood ja tõmmisesse sisse põletatud mandaadid | Hoidla arendaja |

Sisseehitatud leevendus on [hoidlapõhised saladused](/et/docs/repositories-secrets). Need asuvad hoidla kettast eraldi ega kopeerita hargnemisse, nii et hargnemine käivitub tühja saladuste kaardiga. Neid kaitseb sama värav `--current`. Ühe hoidla compose-fail ei saa viidata teise hoidla saladustele.

Kaks tava sulgevad ülejäänud lüngad:

1. Hoia tootmismandaadid hoidla enda failidest väljas. Tõmmisesse sisse pandud `.env` või `up()` ajal kettale kirjutatud mandaat kopeeritakse igasse hargnemisse. Tõsta olemasolevad hoidlapõhistesse saladustesse.
2. Piira hargnemise väljuvat võrku, kus rakendus seda lubab. Uus hargnemine saab poliitika `registry`: hargnemine ise ei pääse millegi välise juurde ja ainult selle Dockeri deemon laadib kujutisi alla. Hargnemine ise saab siiski lahendada nimesid oma masina nimeserverite kaudu ja `none` lõpetab ka selle. `rdc repo policy set <fork> --egress` kitsendab selle väärtusele `none` või laiendab hostide loendiks ([Hargnemise väljuv liiklus](/et/docs/repositories-limits#fork-egress)).

## Seotud

- [AI agendi ohutus](/et/docs/ai-agents-safety)
- [Auditilogi](/et/docs/ai-agents-safety-audit)
- [Konfiguratsioonisalv](/et/docs/config-storage)
