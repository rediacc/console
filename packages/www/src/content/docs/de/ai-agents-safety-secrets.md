---
title: Secrets, Schwärzung und Forks für KI-Agenten
description: Wie die Vorbedingung --current, Schwärzungs-Platzhalter und Secrets pro Repository verhindern, dass ein KI-Agent Zugangsdaten liest oder ersetzt, und was ein Fork trotzdem erbt.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: de
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Sensible Änderungen folgen der Regel von `passwd(1)`: Um ein Secret zu ändern, muss man beweisen, dass man den aktuellen Wert kennt. Menschen und Agenten durchlaufen dieselbe Schranke, ohne Umweg über die Tastatur. Secrets werden außerdem beim Lesen geschwärzt, sodass ein Agent einen Wert verfolgen kann, ohne ihn zu sehen.

## Die Vorbedingung `--current`

1. Der Aufrufer übergibt den aktuellen Klartext mit `--current -`, über stdin.
2. Die CLI hasht ihn und vergleicht den Hash mit dem Digest des gespeicherten Werts.
3. Bei Übereinstimmung wird die Änderung geschrieben. Eine Abweichung wird abgelehnt und im Audit-Log festgehalten.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` liest einen Wert von stdin, sodass er weder in der Shell-Historie noch in der Prozessliste landet. Ein Aufruf liest nur einen Wert, daher wird zuerst der alte Wert entfernt, und `--current null` besagt dann, dass keiner vorhanden ist. Für ein Secret pro Repository lauten die beiden Befehle `rdc repo secret unset <repo> --key <KEY> --current -` und `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Ein Agent, der den alten Wert nie hatte, kann die Schranke nicht erfüllen. Die Schranke verhindert stille Rotation, verhindert das Ausspähen von Klartext (die Digest-Antwort enthält keinen) und fängt das Setzen eines Testwerts aus einer Produktions-Shell ab.

Um ohne den alten Wert zu rotieren, führt ein Mensch an einem interaktiven Terminal `rdc config field rotate --pointer <pointer> --new -` aus oder übergibt `--rotate-secret` an `rdc repo secret set`. Agenten und Skripte ohne Terminal brauchen weiterhin `--current`.

Um die Felder aufzulisten, die ein Aufrufer als sensibel behandeln muss, führen Sie `rdc config field list --sensitive --output json` aus. Es liefert jede Pointer-Vorlage mit ihrer Art (`secret`, `credential`, `pii` oder `identifier`).

### Next-Action-Hinweise

Eine fehlgeschlagene Vorbedingung liefert im JSON-Envelope ein Objekt `errors[].next`. Ein Agent gibt `next.options[].run` unverändert an den Menschen weiter, statt einen Befehl zu erfinden. Die Rotationsoption führt der Mensch aus, dem Agenten wird sie verweigert. Das Feldlayout steht unter [JSON-Ausgabe](/de/docs/ai-agents-json-output#structured-next-action-hints).

## Schwärzung

Lesebefehle wie `config show`, `config field get` und `config edit --dump --redacted` liefern für Secret-Felder Platzhalter:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Das 8-stellige Suffix ist ein kurzer Digest. Er unterscheidet zwei Werte und lässt sich nicht umkehren. `--reveal` funktioniert nur für einen Menschen an einem interaktiven Terminal. Agenten werden abgelehnt, und jede Freigabe und jede Ablehnung wird im Audit-Log festgehalten.

Der [Chat im Web-Portal](/de/docs/ai-console) schwärzt Secrets außerdem in der Tool-Ausgabe, bevor das Modell sie liest. Die Schwärzung kennt die genauen Werte der Secrets, die die Unterhaltung geöffnet hat (Config-Felder der Art `secret` oder `credential` sowie registrierte Repository-Secrets), auch in deren gängigen Schreibweisen. Zusätzlich schwärzt sie Werte, die zu bekannten Secret-Mustern passen, etwa Schlüssel-Wert-Paare, Befehlszeilen-Flags und Zugangsdaten in URLs. Das Modell liest anstelle jedes Werts einen Platzhalter.

Eine zweite Prüfung durchsucht den gesamten ausgehenden Prompt nach bekannten Werten. Ein Wert, der die erste Schwärzung umgangen hat, wird dort ersetzt, und das Ereignis wird als `secret_redacted_late` gezählt.

Wer den Chat liest, sieht weiterhin die echte Ausgabe. Jeder geschwärzte Wert erscheint als Chip mit dem Text „Vor der KI verborgen: “ gefolgt von der Bezeichnung des Secrets. Ein Klick auf den Chip zeigt den Wert an dieser Stelle. Der Wert stammt aus der Kopie der Ausgabe, die die Seite bereits besitzt, und es wird keine Anfrage gestellt, um ihn abzurufen.

Der Chat benennt die Grenze selbst: Bekannte Secrets werden vor der KI verborgen, das ist aber kein Versprechen, dass jedes Secret verborgen ist. Ein Secret, für das die Schwärzung weder einen Wert noch ein Muster kennt, erreicht das Modell als Klartext. Halten Sie Zugangsdaten daher nach Möglichkeit aus Dateien und Befehlsausgaben heraus ([Secrets pro Repository](/de/docs/repositories-secrets)). Secrets mit weniger als sechs Zeichen werden nicht immer geschwärzt.

## Was Rediacc nicht isoliert

Ein Fork beginnt als exakte Kopie des Original-Repositorys. Code, Daten und `.env`-Dateien sind im Fork identisch. Langlebige Zugangsdaten für einen Drittdienst (ein Zahlungsschlüssel, ein Cloud-Zugriffsschlüssel) im Repository kann daher von einem Agenten gelesen werden, der im Fork arbeitet, und der Drittdienst kann den Fork nicht von der Produktion unterscheiden.

| Grenze | Zuständig |
|---|---|
| Repository-Daten, Zugriffsbereich, Agenten-Schutz, Audit-Log, Secret-Injektion beim Deployment | Rediacc |
| Anwendungscode, der Secrets nutzt, und in ein Image eingebrannte Zugangsdaten | Repository-Entwickler |

Die eingebaute Gegenmaßnahme sind [Secrets pro Repository](/de/docs/repositories-secrets). Sie liegen getrennt von der Repository-Platte und werden nicht in einen Fork kopiert, daher startet ein Fork mit einer leeren Secrets-Map. Dieselbe `--current`-Schranke schützt sie. Eine Compose-Datei in einem Repository kann nicht auf die Secrets eines anderen Repositorys verweisen.

Zwei Maßnahmen schließen die verbleibenden Lücken:

1. Halten Sie Produktionszugangsdaten aus den eigenen Dateien des Repositorys heraus. Eine `.env`, die ins Image eingecheckt wurde, oder eine Zugangsdatei, die bei `up()` auf ein Volume geschrieben wird, landet in jedem Fork. Verschieben Sie vorhandene in Secrets pro Repository.
2. Beschränken Sie den ausgehenden Netzwerkverkehr eines Forks, wo die Anwendung das zulässt. Ein neuer Fork erhält die Richtlinie `registry`: Der Fork selbst erreicht nichts außerhalb, und nur sein Docker-Daemon lädt Images. Der Fork selbst kann weiterhin Namen über die Nameserver seiner Maschine auflösen; `none` beendet auch das. `rdc repo policy set <fork> --egress` beschränkt sie auf `none` oder erweitert sie um eine Host-Liste ([Egress eines Forks](/de/docs/repositories-limits#fork-egress)).

## Verwandte Themen

- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
- [Audit-Log](/de/docs/ai-agents-safety-audit)
- [Verschlüsselter Config-Store](/de/docs/config-storage)
