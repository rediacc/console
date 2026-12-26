---
title: "Felsökning"
description: "Lösningar på vanliga problem med SSH, konfigurering, repositoryn, tjänster, Docker och terminalen, och hur du kontaktar supporten."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: sv
sourceHash: "872f870150eec9b2"
---

# Felsökning

De flesta problem visar sig på något av några få ställen: SSH-anslutningen, maskinkonfigureringen, tjänsterna i ett repository eller dess Docker-daemon. Börja med `rdc doctor`, som kontrollerar CLI:t, Rediacc-agenten, Docker och den aktiva konfigurationen och avslutas med `0`, `1` (varningar) eller `2` (fel).

## SSH-anslutningen misslyckas

1. Testa anslutningen med `rdc term connect server-1 -c "hostname"`. Det kontrollerar DNS, SSH-porten och nyckelautentiseringen i ett steg.
2. Kontrollera adress, användare och port med `rdc machine list`.
3. Anslut för hand med `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` för att skilja ett problem i CLI:t från ett nätverksproblem.
4. Uppdatera värdnycklarna med `rdc machine scan-keys server-1`.

## Värdnyckeln stämmer inte

En ominstallerad server eller ändrade SSH-nycklar ger ”host key verification failed”. Hämta de nya nycklarna, vilket uppdaterar konfigurationen:

```bash
rdc machine scan-keys server-1
```

## Konfigureringen av maskinen misslyckas

- SSH-användaren behöver `sudo` utan lösenord.
- Servern behöver ledigt diskutrymme.
- Kör igen med `--debug` för mer detaljerade utdata: `rdc machine setup server-1 --debug`.

Orsaker som beror på distributionen (SELinux, AppArmor, pakethanterare, en saknad kärnmodul) finns i [Felsökning: distributioner](/sv/docs/troubleshooting-distributions).

## Det går inte att skapa ett repository

- Kontrollera att konfigureringen av maskinen blev klar, så att datalagret finns.
- Kontrollera det lediga diskutrymmet.
- Kör konfigureringen igen för att installera om Rediacc-agenten om den saknas.

## Tjänsterna startar inte

1. Kontrollera att Rediaccfile är ett giltigt Bash-skript.
2. Kontrollera att den anropar `renet compose --`, inte `docker compose` ([Tjänster](/sv/docs/services)).
3. Kontrollera att avbildningarna kan hämtas, till exempel med `renet compose -- pull` i `up()`.
4. Läs containrarnas loggar:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Åtkomst nekad (Permission denied)

- Repositoryåtgärder körs med `sudo` på servern, så SSH-användaren måste få använda det.
- Kontrollera behörigheterna för datalagrets katalog.

## Problem med Docker

Containrar på värdens Docker i stället för repositoryts, inget nätverk i `docker run` och en daemon som inte fungerar efter en uppgradering av Rediacc-agenten beskrivs i [Felsökning: Docker](/sv/docs/troubleshooting-docker).

## Behörighetsfel i VS Code

Ett fel som `scp: ... Permission denied` vid `rdc vscode connect` beror på filer som en session med en äldre version av Rediacc-agenten har lämnat kvar. Nuvarande versioner rättar ägarskapet vid anslutning. Om felet kvarstår [startar du om repositoryts daemon](/sv/docs/troubleshooting-docker) och ansluter igen.

## Terminalen öppnas inte

- Kör kommandon direkt med `rdc term connect server-1 -c "ls -la"`.
- Lägg till `--external` för att tvinga fram ett separat terminalfönster.
- På Linux installerar du `gnome-terminal`, `xterm` eller en annan terminalemulator.

## Kontakta supporten

Om de här lösningarna inte hjälper kan du skicka ett meddelande till Rediacc-teamet från sidan Support i portalen (`/account/support`). Du kan räkna med svar inom 48 timmar.

1. Kör `rdc doctor` och spara det som skrivs ut.
2. Välj ett ämne: Allmän fråga, Teknisk support, Partnerskap, Katastrofåterställning eller Annat.
3. Beskriv problemet med kommandot, feltexten och vilken maskin det gäller.
4. Välj **Skicka meddelande**.

## Relaterat

- [Övervakning](/sv/docs/monitoring)
- [Felsökning: Docker](/sv/docs/troubleshooting-docker)
- [Tjänster](/sv/docs/services)
- [Systemkrav](/sv/docs/requirements)
