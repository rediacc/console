---
title: "Lämna Rediacc"
description: "Ta ut varje applikation, dess data, nycklar och konfiguration, och kör den med vanlig Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: sv
sourceHash: "631e4f2935303e6f"
---

# Lämna Rediacc

De här stegen flyttar en applikation till en Linux-server som inte kör Rediacc. Applikationerna fortsätter under tiden att köras på sina maskiner. Gör steg 1 och 2 innan den betalda planen löper ut. Stegen gäller Docker-repositoryn på den lokala standardlagringen, inte Kubernetes-repositoryn eller Ceph. Ögonblicksbilder i en kunds egen bucket går bara att läsa med ett öppet Rediacc-konto, så ladda ned dem först.

- Den nya servern behöver Docker med Compose och `cryptsetup`. Ta dit avbildningen på en extern disk, eller kopiera den med `rsync --sparse`.
- Enheten måste ha plats för avbildningen, som kan bli lika stor som repositoryt. Den nya servern behöver också plats för de uppackade filerna.
- Kommandona använder taggen `latest` och konfigurationen `rediacc`. En annan tagg ersätter `latest` i pekarna och filnamnen. För en annan konfiguration lägger du till `--config <name>`. Dess fil är `<name>.json`.

## 1. Spara konfigurationen och nycklarna

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` hämtar den senaste konfigurationen och behåller den på den här enheten. Hoppa över det om konfigurationen aldrig har legat i [konfigurationslagringen](/sv/docs/config-storage).
2. Kopiera `~/.config/rediacc/rediacc.json` till en säker plats. Den innehåller SSH-nycklarna, disknyckeln för varje repository och de sparade hemligheterna i klartext.
3. De två andra kommandona skriver ut disknyckeln för ett repository, alltså fältet `credential`, och dess hemligheter. Spara båda i en lösenordshanterare. Kommandona kräver en interaktiv terminal.
4. Med ett huvudlösenord förblir hemligheterna i filen krypterade, och kommandona ovan frågar efter lösenordet. `rdc config master-password remove` gör om filen till klartext.

## 2. Kopiera applikationen och dess data

Applikationen är stoppad bara medan avbildningen kopieras.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Starta applikationen igen med `rdc repo up my-app`, det sista kommandot ovan. Kopian är `server-1/my-app.latest.<time>.img` på enheten, och ändringar som görs efteråt finns inte i den. Vid den slutliga flytten kör du de två första kommandona en gång till och låter applikationen vara stoppad. Varje körning skriver en egen fil. Med `--update` skickas bara skillnaderna, och den nya kopian ersätter den äldre.

Vill du ha äldre tillstånd laddar du även ned säkerhetskopiorna hos Rediacc. `rdc backup manifests -o json` visar ID:na, vart och ett med sitt repository och sin maskin:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Varje ögonblicksbild får en egen fil, `my-app.latest.<snapshot>.img`, så en och samma mapp kan rymma alla. Tokenen och alternativen beskrivs i [Ladda ned säkerhetskopior](/sv/docs/backup-download).

## 3. Öppna kopian utan Rediacc

Avbildningen är en vanlig krypterad Linux-disk. Öppna den nyaste filen på en valfri Linux-server med `cryptsetup` och ange disknyckeln från steg 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` behåller filägarna, vilket databaser behöver. En avbildning som hämtats med `--store` ligger direkt i mappen som anges med `--to`, utan maskinens mapp.

## 4. Starta applikationen med vanlig Docker

Ändra compose-filen först:

1. Lägg till `ports:` för varje tjänst som måste gå att nå. Tidigare skötte Rediaccs proxy detta.
2. Ersätt variablerna som Rediacc sätter, till exempel `SERVICE_IP`, `DB_IP` och andra namn av typen `<SERVICE>_IP`, samt `REDIACC_*`. Använd tjänstens namn för att ansluta och `0.0.0.0` för att lyssna.
3. Ersätt varje `REDIACC_SECRET_<KEY>`-variabel och, under `secrets:`, varje filsökväg som Rediacc tillhandahåller med applikationens egen `.env`-fil eller hemlighetsfil.
4. Flytta namngivna volymer. Deras data finns i `.rediacc/docker/data/volumes/<volume>/_data`.
5. Gör för hand det som `up()` i Rediaccfile gör innan funktionen startar containrarna.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Läs utdata från `docker compose config` före starten. Den varnar för varje variabel som inte är satt. Compose startar ändå och använder ett tomt värde, även för en bortglömd hemlighet.

Tjänsternas namn fortsätter att fungera mellan containrarna. Peka sedan domänen mot den nya servern, med valfri omvänd proxy för HTTPS.

## Vad händer när planen har löpt ut

| Vad | Efter slutet |
|---|---|
| Applikationer som körs | Fortsätter att köras och kan startas om. Se [Vad varje åtgärd kräver](/sv/docs/subscription-licensing-operations) |
| Förnyelse av licenser | Fortsätter, oavsett antal maskiner |
| Säkerhetskopior hos Rediacc | Inga nya. Återställning och nedladdning fungerar i 30 dagar, sedan tas säkerhetskopiorna bort. Påminnelser kommer via e-post |
| Säkerhetskopior i kundens egen bucket | Filerna ligger kvar i bucketen, men bara ett öppet Rediacc-konto kan läsa dem. Ladda ned dem som i steg 2, med `--from <store-id>` |
| Avslutat konto | Ägaren kan återställa det i 30 dagar. Därefter tas kontot och dess data bort, inklusive konfigurationslagringen |
