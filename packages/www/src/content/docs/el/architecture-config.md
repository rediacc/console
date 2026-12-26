---
title: Δομή της διαμόρφωσης
description: Το αρχείο διαμόρφωσης του CLI, τι περιέχει κάθε ενότητα και πώς το επεξεργάζεστε με ασφάλεια
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: el
sourceHash: "498de775a1d24bed"
---

# Δομή της διαμόρφωσης

Κάθε διαμόρφωση είναι ένα αρχείο JSON στο `~/.config/rediacc/`. Η προεπιλεγμένη είναι το `rediacc.json`, και μια διαμόρφωση με όνομα χρησιμοποιεί το όνομά της ως όνομα αρχείου (`production.json`). Τα πεδία ομαδοποιούνται ανά σκοπό, και το `schemaVersion` του ανώτατου επιπέδου (σήμερα `3`) επιτρέπει στο CLI να απορρίπτει αρχεία που δεν καταλαβαίνει.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Ενότητες

| Ενότητα | Περιεχόμενο |
|---|---|
| `id`, `version` | Ένα σταθερό UUID και ένας μετρητής που αυξάνεται με κάθε αλλαγή, για τον εντοπισμό ταυτόχρονων επεξεργασιών στον χώρο διαμόρφωσης |
| `defaults` | Μη ευαίσθητες προεπιλογές, όπως `machine`, `language` και `universalUser` |
| `credentials` | Το ζεύγος κλειδιών SSH και οι γνωστοί host (known hosts), καθώς και το token API του DNS |
| `resources.machines` | Στοιχεία σύνδεσης SSH ανά μηχάνημα |
| `resources.repositories` | Το GUID και το κλειδί δίσκου κάθε αποθετηρίου |
| `resources.backupStrategies` | Χρονοδιάγραμμα, λειτουργία, διατήρηση και προορισμοί |
| `infra` | Ρυθμίσεις πιστοποιητικών και DNS |
| `encryption.mode` | `plaintext` (προεπιλογή) ή `master-password` |
| `remote` | Υπάρχει μόνο όταν η διαμόρφωση συγχρονίζεται με τον [κρυπτογραφημένο χώρο διαμόρφωσης](/el/docs/config-storage) |

Με το `master-password`, κάθε μυστικό κρυπτογραφείται χωριστά, και εμφανίζεται προτροπή μόνο όταν μια εντολή διαβάζει μυστικό, ώστε το `rdc machine list` να μην ρωτά ποτέ.

## Ασφαλής επεξεργασία

Προτιμήστε το CLI από έναν επεξεργαστή κειμένου.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- Το `config field set` αλλάζει μία τιμή. Τα ευαίσθητα πεδία χρειάζονται `--current`, που αποδεικνύει ότι γνωρίζετε την παλιά τιμή.
- Ένα μυστικό δεν γράφεται ποτέ στη γραμμή εντολών. Το `-` το διαβάζει από το stdin, έτσι ώστε να μη μείνει στο ιστορικό του shell ούτε στη λίστα διεργασιών. Μία κλήση διαβάζει μία τιμή, γι' αυτό το `config field unset` αφαιρεί πρώτα την παλιά και μετά το `--current null` δηλώνει ότι δεν υπάρχει καμία. Μια τιμή που δεν είναι μυστική, όπως μια θύρα, μπορεί να μείνει στην εντολή.
- Το `config edit` ανοίγει, για ανθρώπους, έναν επεξεργαστή με αποκρυμμένες τιμές. Το `--dump` εμφανίζει ένα αντίγραφο μόνο για ανάγνωση, που είναι ασφαλές για script και πράκτορες.
- Το `config audit` εμφανίζει κάθε αλλαγή, άρνηση και αποκάλυψη.

Το αρχείο περιέχει κλειδιά SSH, κλειδιά δίσκου και token, γι' αυτό γράφεται με δικαιώματα `0600`. Μην το κοινοποιείτε και μην το κάνετε commit. Τα ευαίσθητα πεδία [αποκρύπτονται από προεπιλογή](/el/docs/ai-agents-safety) και εμφανίζονται σε απλό κείμενο μόνο με `--reveal` σε διαδραστικό τερματικό.

## Συγχρονισμένες διαμορφώσεις

Μια συγχρονισμένη διαμόρφωση στέλνει μόνο κρυπτογραφημένο περιεχόμενο, και ο διακομιστής απορρίπτει μια εγγραφή που προσπαθεί να αλλάξει μια ευαίσθητη τιμή χωρίς να αποδεικνύει ότι η παλιά είναι γνωστή, ή που αφαιρεί ένα προστατευμένο πεδίο. Δείτε [Ασφάλεια του χώρου διαμόρφωσης](/el/docs/config-storage-security) και [Μοντέλο ασφαλείας](/el/docs/security-model).

## Σχετικά

- [Αρχιτεκτονική](/el/docs/architecture)
- [Χώρος διαμόρφωσης](/el/docs/config-storage)
- [Εγγραφή και συγχρονισμός](/el/docs/config-storage-sync)
