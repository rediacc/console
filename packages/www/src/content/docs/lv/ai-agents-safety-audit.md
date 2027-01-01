---
title: "MI aģentu darbību audita žurnāls"
description: "Lasiet un pārbaudiet lokālo audita žurnālu, kurā redzama jebkura manipulācija un kurā tiek ierakstīta katra konfigurācijas maiņa, atteikums un atklāšana, kas veikta ar rdc."
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: lv
sourceHash: "e4ad9668090b51c9"
---

Katra konfigurācijas izmaiņa, katrs atteikums un katra `--reveal` atļauja, kas veikta ar `rdc`, ieraksta vienu rindu lokālajā audita žurnālā. Katrā rindā ir iepriekšējās rindas jaucējvērtība, tāpēc jebkuras rindas rediģēšana vai dzēšana pārrauj ķēdi visām rindām pēc tās. Žurnālā nekad nav noslēpumu vērtību, tāpēc to var droši nodot drošības pārbaudītājam vai pievienot kļūdas ziņojumam. Ķēdei ir ierobežojums: žurnāls ir fails datorā, kurā darbojas `rdc`, tāpēc persona, kas kontrolē šo datoru, tik un tā varētu nomainīt visu failu.

## Ko ieraksta rinda

Katra rinda ir JSON ar laiku, izpildītāju (`human` vai `agent` ar pazīmēm, pēc kurām tas atpazīts), komandu, skartajiem konfigurācijas ceļiem, rezultātu un iepriekšējās rindas jaucējvērtību. Rezultāts ir `ok`, `refused` (ar iemeslu) vai `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Žurnāls atrodas lietotāja Rediacc konfigurācijas direktorijā, to var lasīt tikai šis lietotājs, un tas tiek rotēts, sasniedzot 10 MB. Organizācijām, kas izmanto šifrēto konfigurāciju krātuvi, serveris uztur otru ķēdi katrai organizācijai un dienai.

## Žurnāla lasīšana

1. Uzskaitiet jaunākos ierakstus: `rdc config audit log --since 24h`.
2. Sašauriniet pēc ceļa: `rdc config audit log --path '/credentials/*'`.
3. Rādiet tikai aģentu darbības: `rdc config audit log --actor agent`.
4. Sekojiet jauniem ierakstiem reāllaikā: `rdc config audit tail` (Ctrl+C to aptur).

## Ķēdes pārbaude

Palaidiet `rdc config audit verify`. Tā vai nu ziņo, ka ķēde ir neskarta visos N ierakstos, vai norāda pirmo rindu, kurā fails ir rediģēts vai bojāts.

## Kā žurnālā nekad nav

- Atklāta teksta noslēpumu vērtību, paroles frāžu, pilnvaru un SSH atslēgu.
- Vecās un jaunās vērtības neizdevušās `--current` pārbaudes gadījumā. Redzams tikai 8 rakstzīmju jaucējvērtības prefikss.

## Saistītās lapas

- [MI aģentu drošība](/lv/docs/ai-agents-safety)
- [Noslēpumi, maskēšana un atzarojumi](/lv/docs/ai-agents-safety-secrets)
- [Drošības modelis](/lv/docs/security-model)
