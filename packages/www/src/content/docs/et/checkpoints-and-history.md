---
title: "Kontrollpunktid ja ajalugu"
description: "Mida kontrollpunkt salvestab, kuidas lugeda ajalugu ja muudatusi, kuidas uuel koopial tagasi minna ja mida iga kontrollpunkt sinu paketis maksab."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: et
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Kontrollpunktid ja ajalugu

**Kontrollpunkt** on terve hoidla salvestatud olek: rakendus, selle andmebaas ja failid koos. `rdc repo commit` teeb selle hetkega igal hoidla suurusel, sest kontrollpunkt jagab töökoopiaga kõiki muutmata andmeid. Kontrollpunktid annavad operaatorile või tema heaks töötavale AI-agendile ajaloo, mida lugeda, võimaluse näha, mis muutus, ja ohutu viisi tagasi minna.

## Mis on kontrollpunkt

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Töökoopia peab olema haagitud ja see võib töötada. Kontrollpunkt salvestab sõnumi, autori, aja ja oma vanemkontrollpunkti, nii et kontrollpunktidest moodustub ajalugu. Töökoopia jätkab muutumatult. Käsk väljastab kontrollpunkti GUID-i ja märgib kohalikku konfiguratsiooni, kus kontrollpunkt asub.

Kontrollpunkt on kirjutuskaitstud. Seda ei saa haakida ega käivitada ning miski ei saa seda hiljem muuta, mistõttu on see usaldusväärne punkt, kuhu naasta. Selle käivitamiseks või muutmiseks võta see välja uude koopiasse (vaata [Tagasi minek](#go-back)).

## Krahhikindel

Töötava rakenduse kontrollpunkt on krahhikindel: see sisaldab seda, mis jääks kettale äkilise voolukatkestuse järel. Andmebaasid, millel on žurnaal või eelkirjutuslogi (PostgreSQL, MySQL, SQLite ja enamik teisi), taastuvad sellest olekust järgmisel käivitamisel, nagu pärast voolukatkestust. Kirjutused, mis on veel rakenduse mälus, kontrollpunkti ei jõua. Täiesti vaikse oleku saamiseks peata rakendus enne kontrollpunkti tegemist käsuga `rdc repo down`.

## Ajaloo lugemine

```bash
rdc repo log my-app:work
```

`log` loetleb töökoopia taga olevad kontrollpunktid, uusimad esimesena, koos iga sõnumi, autori ja ajaga. See loeb ainult ajaloo kirjeid, nii et see ei ava midagi ja püsib kiire, ükskõik kui palju kontrollpunkte on.

## Mis muutus

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` loetleb failid, mis lisati, muudeti, kustutati või nimetati ümber kahe seotud oleku vahel, näiteks kontrollpunkti ja töökoopia või kahe kontrollpunkti vahel. See töötab hoidla andmeid lugemata, nii et selle kulu sõltub muudatuse, mitte hoidla suurusest. `--content <path>` näitab ühe tekstifaili reapõhist erinevust. Kõik valikud on lehel [rdc repo diff](/et/docs/repo-diff).

## Tagasi minek

Tagasi minek ei kirjuta kunagi midagi üle. `checkout` kopeerib kontrollpunkti **uude** kirjutatavasse koopiasse ning töökoopia ja kõik kontrollpunktid jäävad samaks:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Esimene argument on töökoopia harunimi (vaata [Harunimed](#branch-names)) või ilma lipuga `--from` kontrollpunkti täielik GUID, nagu selle väljastavad `rdc repo commit` ja `rdc repo log`. Kujul `<guid>@<machine>` nimetab see ka masina, mis kontrollpunkti hoiab. Käivita uus koopia, kontrolli seda ning jäta alles või kustuta. Kui see peab tootmise asendama, teeb `rdc repo promote my-app:rollback-test` sellest tootmishoidla. Promote on hävitav, sest see asendab tootmise sisu, seega muudab see grand-hoidlat ja küsib alati kinnitust: pääsuvõtme puudutust, kui konfiguratsioon on [Konfiguratsioonisalves](/et/docs/config-storage).

## Liitmine

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Liitmine on teadlikult jäme. Ilma liputa `--resolve` võtab sihtmärk kogu lähteoleku. Lipuga `--resolve ours` või `--resolve theirs` tulevad ühel poolel muudetud failid sellelt poolelt ning mõlemal poolel muudetud failid võetakse tervikuna lipuga nimetatud poolelt. Reapõhiseid liitmisi ega konfliktimärke ei ole. Vaata [Liitmine ja puhastamine](/et/docs/repo-branching-merge).

## Puhastamine

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Midagi ei eemaldata automaatselt: säilituspoliitikat ei ole. Kontrollpunkt võtab kettaruumi ainult andmete jaoks, mis muutusid pärast selle tegemist, kuid see koguneb, nii et salvestusruum kasvab iga kontrollpunktiga, kuni käivitad `gc`. `gc` kustutab kontrollpunktid, milleni ei ulatu ükski harunimi ega `HEAD`, ja ainult koos lipuga `--apply`. See ei puuduta seda, mille promote on asendanud, ehk kirjeid sildiga `pre-promote-`.

## Harunimed

```bash
rdc repo branch my-app:work --branch before-migration
```

Harunimi osutab töökoopia viimasele kontrollpunktile, nii et `checkout` saab GUID-i asemel kasutada nime. Harunimed, `HEAD` ja varasemate asukohtade kirje asuvad kohalikus CLI konfiguratsioonis, mitte masinas, mis on sama jaotus, mida git teeb objektide ja viidete vahel. Kontrollpunkti saatmine teise masinasse viib kaasa kontrollpunkti, mitte selle harunimed.

## AI-agentidele

[MCP server](/et/docs/ai-agents-mcp) pakub samu toiminguid tööriistadena: `repo_commit`, `repo_log`, `repo_diff` ja `repo_checkout`. Agent saab teha kontrollpunkti enne riskantset sammu, lugeda, mida tema töö muutis, ja alustada uuesti kontrollpunktist uuel koopial, ilma tootmist puudutamata. Tootmishoidla muutmisest keeldutakse seni, kuni inimene seda ise ei luba; vaata [AI-agendi ohutus](/et/docs/ai-agents-safety).

## Mida kontrollpunkt maksab

Iga kontrollpunkt on uus hoidla oma litsentsiga ja sama kehtib iga väljavõtmise kohta.

- **Kontoga** (Tasuta konto või tasuline pakett) kasutab iga kontrollpunkt ja iga väljavõtmine ühe serveri seadistuse paketi kuisest mahust. [Paketi piirangud](/et/docs/subscription-licensing) näitavad seadistuste arvu kuus. Üks kontrollpunkt kasutab täpselt ühe seadistuse ja selle litsentsi hilisem uuendamine ei kasuta ühtegi.
- **Kontrollpunkte hoidlate piirangu hulka ei arvestata.** Piirang loeb ainult algseid hoidlaid, nii et pikk ajalugu ei vii paketti kunagi üle piiri.
- **Ilma kontota** (Tasuta litsents) kasutab iga kontrollpunkt ja iga väljavõtmine ühe neist 3 tasuta litsentsist, mida masin võib korraga hoida, ja igaüks kehtib 48 tundi.

Rohkem kontrollpunkte on üks põhjus tasulisele paketile üle minna: suurem seadistuste maht katab sagedased kontrollpunktid, näiteks ühe enne iga agendi käivitust.

**Seotud:** [Git-laadne hargnemine](/et/docs/repo-branching), [rdc repo diff](/et/docs/repo-diff), [Hargnemise õpetus](/et/docs/tutorial-branching), [AI-agendi ohutus](/et/docs/ai-agents-safety).
