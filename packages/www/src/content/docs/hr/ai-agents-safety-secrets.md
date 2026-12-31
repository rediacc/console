---
title: Tajne, skrivanje i forkovi za AI agente
description: Kako preduvjet --current, zamjenski zapisi i tajne po repozitoriju sprječavaju AI agenta da čita ili zamijeni vjerodajnice te što fork ipak nasljeđuje.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: hr
sourceHash: "3b6944cdcea76b02"
---

Osjetljive promjene slijede pravilo naredbe `passwd(1)`: da biste promijenili tajnu, dokažite da poznajete trenutačnu vrijednost. Za ljude i agente vrijedi ista provjera i ne može se zaobići za tipkovnicom. Tajne se skrivaju i pri čitanju, pa agent može pratiti vrijednost, a da je ne vidi.

## Preduvjet `--current`

1. Pozivatelj predaje trenutačni otvoreni tekst zastavicom `--current -`, preko standardnog ulaza (stdin).
2. CLI izračunava njegov hash i uspoređuje ga sa sažetkom spremljene vrijednosti.
3. Ako se podudaraju, promjena se zapisuje. Ako se ne podudaraju, promjena se odbija i bilježi u revizijskom dnevniku.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` čita vrijednost sa standardnog ulaza (stdin), pa ona ne ostaje u povijesti ljuske ni na popisu procesa. Jedan poziv čita jednu vrijednost, zato se najprije ukloni stara, a `--current null` zatim kaže da vrijednosti nema. Za tajnu pojedinog repozitorija te su dvije naredbe `rdc repo secret unset <repo> --key <KEY> --current -` i `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agent koji nikad nije imao staru vrijednost ne može proći tu provjeru. Ona sprječava neprimjetnu rotaciju i pokušaje otkrivanja otvorenog teksta (odgovor sa sažetkom ne sadrži ga) te zaustavlja postavljanje probne vrijednosti iz produkcijske ljuske.

Za rotaciju bez stare vrijednosti čovjek na interaktivnom terminalu pokreće `rdc config field rotate --pointer <pointer> --new -` ili naredbi `rdc repo secret set` dodaje `--rotate-secret`. Agentima i skriptama bez terminala i dalje je potreban `--current`.

Popis polja koja pozivatelj mora smatrati osjetljivima daje `rdc config field list --sensitive --output json`. Naredba vraća svaki predložak pokazivača i njegovu vrstu (`secret`, `credential`, `pii` ili `identifier`).

### Prijedlozi sljedećeg koraka

Neispunjen preduvjet vraća objekt `errors[].next` u JSON ovojnici. Agent čovjeku doslovno prenosi `next.options[].run` i ne izmišlja naredbu. Opciju rotacije treba pokrenuti čovjek, a agentu se ona odbija. Raspored polja opisan je u odjeljku [JSON izlaz](/hr/docs/ai-agents-json-output#structured-next-action-hints).

## Skrivanje

Čitanja kao što su `config show`, `config field get` i `config edit --dump --redacted` za tajna polja vraćaju zamjenske zapise:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Sufiks od 8 znakova kratak je sažetak. Po njemu se razlikuju dvije vrijednosti, a ne može se obrnuti u izvornu vrijednost. `--reveal` radi samo za čovjeka na interaktivnom terminalu. Agentima se odbija, a svako dopuštenje i odbijanje bilježi se u revizijskom dnevniku.

I [razgovor na web-portalu](/hr/docs/ai-console) maskira tajne u izlazu alata prije nego što ga model pročita. Filtar poznaje točne vrijednosti tajni koje je razgovor otvorio (konfiguracijska polja vrste `secret` ili `credential` i registrirane tajne repozitorija), proširene na njihove uobičajene zapise, a maskira i vrijednosti koje odgovaraju poznatim uzorcima tajni, kao što su parovi ključ i vrijednost, zastavice naredbenog retka i vjerodajnice unutar URL-ova. Umjesto svake takve vrijednosti model čita zamjensku oznaku.

Druga provjera pretražuje cijeli odlazni upit za poznatim vrijednostima. Vrijednost koja je promakla prvoj provjeri ondje se zamjenjuje, a događaj se broji kao `secret_redacted_late`.

Osoba koja čita razgovor i dalje vidi stvarni izlaz. Svaka maskirana vrijednost prikazana je kao pločica s natpisom „Skriveno od AI-ja: ” iza kojeg slijedi naziv tajne. Klik na pločicu prikazuje vrijednost na tom mjestu. Vrijednost dolazi iz kopije izlaza koju stranica već ima i ne šalje se nikakav zahtjev za njezino dohvaćanje.

Razgovor i sam navodi ograničenje: poznate tajne skrivene su od AI-ja, a to nije obećanje da je skrivena svaka tajna. Tajna za koju filtar nema ni vrijednost ni uzorak dolazi do modela kao otvoreni tekst, pa vjerodajnice po mogućnosti držite izvan datoteka i izlaza naredbi ([tajne po repozitoriju](/hr/docs/repositories-secrets)). Tajne s manje od šest znakova ne maskiraju se uvijek.

## Što Rediacc ne izolira

Fork počinje kao točna kopija izvornog repozitorija. Kod, podaci i datoteke `.env` u forku su identični. Dugotrajnu vjerodajnicu za uslugu treće strane (ključ za plaćanje, pristupni ključ za oblak) koja se nalazi u repozitoriju agent koji radi u forku stoga može pročitati, a usluga treće strane ne može razlikovati fork od produkcije.

| Granica | Odgovoran |
|---|---|
| Podaci repozitorija, opseg pristupa, zaštite za agente, revizijski dnevnik, ubacivanje tajni pri postavljanju | Rediacc |
| Aplikacijski kod koji koristi tajne i vjerodajnice ugrađene u sliku | Programer repozitorija |

Ugrađena su zaštita [tajne po repozitoriju](/hr/docs/repositories-secrets). One se čuvaju odvojeno od diska repozitorija i ne kopiraju se u fork, pa se fork pokreće s praznom mapom tajni. Štiti ih ista provjera `--current`. Compose datoteka jednog repozitorija ne može se pozivati na tajne drugog repozitorija.

Preostale praznine zatvaraju dvije prakse:

1. Produkcijske vjerodajnice držite izvan datoteka samog repozitorija. Datoteka `.env` ugrađena u sliku ili vjerodajnica zapisana na volumen tijekom `up()` kopira se u svaki fork. Postojeće premjestite u tajne po repozitoriju.
2. Ograničite odlazni mrežni promet forka ako aplikacija to dopušta. Novi fork dobiva pravilo `registry`: sam fork ne doseže ništa izvana, a slike preuzima samo njegov Docker daemon. Sam fork i dalje može razrješavati imena preko poslužitelja imena svojeg stroja, a `none` prekida i to. `rdc repo policy set <fork> --egress` sužava ga na `none` ili ga proširuje na popis hostova ([Izlazni promet forka](/hr/docs/repositories-limits#fork-egress)).

## Povezano

- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
- [Revizijski dnevnik](/hr/docs/ai-agents-safety-audit)
- [Šifrirano spremište konfiguracija](/hr/docs/config-storage)
