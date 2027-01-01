---
title: DI agentų paslaptys, maskavimas ir atšakos
description: Kaip --current sąlyga, maskavimo pakaitalai ir saugyklų paslaptys neleidžia DI agentui perskaityti ar pakeisti prisijungimo duomenų ir ką atšaka vis tiek paveldi.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: lt
sourceHash: "3b6944cdcea76b02"
---

Jautrūs pakeitimai atliekami pagal `passwd(1)` taisyklę: norėdami pakeisti paslaptį, įrodykite, kad žinote dabartinę jos reikšmę. Žmonėms ir agentams taikoma ta pati patikra, ir klaviatūra jos apeiti negalima. Skaitant paslaptys maskuojamos, todėl agentas gali sekti reikšmę jos nematydamas.

## Sąlyga `--current`

1. Kvietėjas perduoda dabartinę reikšmę atviru tekstu su `--current -`, per stdin.
2. CLI apskaičiuoja jos maišą ir palygina su įrašytos reikšmės santrauka.
3. Jei sutampa, pakeitimas įrašomas. Jei nesutampa, jis atmetamas ir įrašomas į audito žurnalą.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` nuskaito reikšmę iš stdin, todėl ji nepatenka į komandų apvalkalo istoriją ir procesų sąrašą. Vienas iškvietimas nuskaito vieną reikšmę, todėl pirmiausia pašalinama sena, o tada `--current null` nurodo, kad reikšmės nėra. Atskiros saugyklos paslapčiai šios dvi komandos yra `rdc repo secret unset <repo> --key <KEY> --current -` ir `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agentas, niekada neturėjęs senos reikšmės, šios patikros neįveiks. Ji neleidžia nepastebimai pakeisti reikšmės, neleidžia išgauti atviro teksto (atsakyme su santrauka jo nėra) ir sustabdo, kai gamybinės aplinkos komandų eilutėje bandoma įrašyti bandomąją reikšmę.

Norėdamas pakeisti reikšmę be senosios, žmogus interaktyviame terminale paleidžia `rdc config field rotate --pointer <pointer> --new -` arba komandai `rdc repo secret set` perduoda `--rotate-secret`. Agentams ir scenarijams be terminalo vis tiek reikia `--current`.

Laukų, kuriuos kvietėjas turi laikyti jautriais, sąrašą parodo `rdc config field list --sensitive --output json`. Komanda grąžina kiekvieną rodyklės šabloną ir jo rūšį (`secret`, `credential`, `pii` arba `identifier`).

### Kito veiksmo užuominos

Neįvykdžius sąlygos, JSON struktūroje (envelope) grąžinamas objektas `errors[].next`. Agentas žmogui pažodžiui perduoda `next.options[].run`, o ne sugalvoja komandą pats. Reikšmės keitimo variantą turi paleisti žmogus, o agentui jis neleidžiamas. Laukų struktūra aprašyta puslapyje [JSON išvestis](/lt/docs/ai-agents-json-output#structured-next-action-hints).

## Maskavimas

Skaitymo komandos, pavyzdžiui, `config show`, `config field get` ir `config edit --dump --redacted`, vietoj slaptų laukų grąžina pakaitalus:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8 simbolių priesaga yra trumpa santrauka. Ji leidžia atskirti dvi reikšmes, bet pačios reikšmės iš jos atkurti neįmanoma. `--reveal` veikia tik žmogui interaktyviame terminale. Agentams atsisakoma, o kiekvienas leidimas ar atsisakymas įrašomas į audito žurnalą.

[Žiniatinklio portalo pokalbis](/lt/docs/ai-console) taip pat maskuoja paslaptis įrankių išvestyje dar prieš ją perskaitant modeliui. Maskavimo filtras žino tikslias pokalbyje atvertų paslapčių reikšmes (`secret` ar `credential` rūšies konfigūracijos laukus ir registruotas saugyklų paslaptis) ir įprastas jų rašymo formas. Jis maskuoja ir reikšmes, atitinkančias žinomus paslapčių šablonus, pavyzdžiui, rakto ir reikšmės poras, komandų eilutės parametrus ir prisijungimo duomenis URL adresuose. Vietoj kiekvienos reikšmės modelis mato pakaitalą.

Antroji patikra visame siunčiamame užklausos tekste ieško žinomų reikšmių. Pro pirmąjį maskavimą prasprūdusi reikšmė pakeičiama čia, o įvykis skaičiuojamas kaip `secret_redacted_late`.

Pokalbį skaitantis žmogus vis tiek mato tikrąją išvestį. Kiekviena maskuota reikšmė rodoma kaip žymelė su užrašu „Paslėpta nuo DI: “ ir paslapties pavadinimu. Paspaudus žymelę, toje vietoje parodoma reikšmė. Ji imama iš išvesties kopijos, kurią puslapis jau turi, ir jokia užklausa jai gauti nesiunčiama.

Pokalbyje aiškiai nurodyta riba: žinomos paslaptys nuo DI paslepiamos, bet tai nėra pažadas, kad paslepiama kiekviena. Paslaptis, kurios reikšmės ar šablono maskavimo filtras neturi, pasiekia modelį atviru tekstu, todėl prisijungimo duomenų, kai įmanoma, nelaikykite failuose ir komandų išvestyje ([saugyklos paslaptys](/lt/docs/repositories-secrets)). Mažiau nei šešių simbolių paslaptys maskuojamos ne visada.

## Ko Rediacc neizoliuoja

Atšaka iš pradžių yra tiksli pirminės saugyklos kopija. Kodas, duomenys ir `.env` failai atšakoje yra tokie patys. Todėl saugykloje esančius ilgalaikius trečiosios šalies paslaugos prisijungimo duomenis (mokėjimų raktą, debesijos prieigos raktą) gali perskaityti atšakoje dirbantis agentas, o trečiosios šalies paslauga negali atskirti atšakos nuo gamybinės aplinkos.

| Riba | Atsakingas |
|---|---|
| Saugyklos duomenys, prieigos apimtis, agentų apsaugos, audito žurnalas, paslapčių įterpimas diegiant | Rediacc |
| Paslaptis naudojantis programos kodas ir į atvaizdą įrašyti prisijungimo duomenys | Saugyklos programuotojas |

Įtaisyta apsauga yra [saugyklos paslaptys](/lt/docs/repositories-secrets). Jos laikomos atskirai nuo saugyklos disko ir nekopijuojamos į atšaką, todėl atšaka paleidžiama su tuščiu paslapčių rinkiniu. Jas saugo ta pati `--current` patikra. Vienos saugyklos compose failas negali nurodyti kitos saugyklos paslapčių.

Likusias spragas užpildo du įpročiai:

1. Nelaikykite gamybinės aplinkos prisijungimo duomenų pačios saugyklos failuose. Į atvaizdą įtrauktas `.env` arba prisijungimo duomenys, `up()` metu įrašyti į tomą, nukopijuojami į kiekvieną atšaką. Jau esančius perkelkite į saugyklos paslaptis.
2. Jei programa leidžia, apribokite atšakos išeinantį tinklo srautą. Nauja atšaka gauna `registry` politiką: pati atšaka nepasiekia nieko išorėje, o atvaizdus atsisiunčia tik jos Docker demonas. Pati atšaka vis tiek gali ieškoti vardų per savo mašinos vardų serverius, o `none` nutraukia ir tai. `rdc repo policy set <fork> --egress` ją susiaurina iki `none` arba praplečia iki serverių sąrašo ([Atšakos išeinantis srautas](/lt/docs/repositories-limits#fork-egress)).

## Susiję puslapiai

- [DI agentų saugumas](/lt/docs/ai-agents-safety)
- [Audito žurnalas](/lt/docs/ai-agents-safety-audit)
- [Šifruota konfigūracijų duomenų saugykla](/lt/docs/config-storage)
