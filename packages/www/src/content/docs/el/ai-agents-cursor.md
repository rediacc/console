---
title: "Οδηγός ρύθμισης του Cursor"
description: "Ρυθμίστε το Cursor IDE ώστε να λειτουργεί με την υποδομή του Rediacc, με το .cursorrules και την ενσωμάτωση του τερματικού."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: el
sourceHash: "edd35d6dee0db98a"
---

Με λίγα λόγια: το `.cursorrules` φορτώνει το πλαίσιο του Rediacc στο AI του Cursor, και το τερματικό του επιτρέπει να εκτελεί εντολές `rdc` στα πραγματικά σας μηχανήματα.

## Γρήγορη ρύθμιση

1. Εγκαταστήστε το CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Αντιγράψτε το [πρότυπο AGENTS.md](/el/docs/agents-md-template) στον ριζικό φάκελο του έργου σας ως `.cursorrules`
3. Ανοίξτε το έργο στο Cursor

Το Cursor διαβάζει το `.cursorrules` κατά την εκκίνηση. Προσοχή: ισχύουν όρια στο παράθυρο πλαισίου, γι' αυτό κρατήστε το αρχείο εστιασμένο στα πραγματικά σας μηχανήματα και αποθετήρια και όχι σε γενικό, έτοιμο κείμενο.

## Διαμόρφωση του .cursorrules

Δημιουργήστε το `.cursorrules` στον ριζικό φάκελο του έργου σας με το πλαίσιο της υποδομής του Rediacc. Για την πλήρη έκδοση, δείτε το [πρότυπο AGENTS.md](/el/docs/agents-md-template).

Οι βασικές ενότητες που πρέπει να περιλάβετε:

- Το όνομα του εργαλείου CLI (`rdc`) και την εγκατάστασή του
- Συνηθισμένες εντολές με την επιλογή `--output json`
- Επισκόπηση της αρχιτεκτονικής (απομόνωση αποθετηρίων, Docker daemon)

## Ενσωμάτωση του τερματικού

Το Cursor μπορεί να εκτελεί εντολές `rdc` μέσω του ενσωματωμένου τερματικού του. Συνηθισμένα παραδείγματα:

### Έλεγχος κατάστασης

Ζητήστε από το Cursor: *"Ελέγξτε την κατάσταση του διακομιστή παραγωγής μου"*

Το Cursor εκτελεί στο τερματικό:
```bash
rdc machine status prod-1 -o json
```

### Ανάπτυξη αλλαγών

Ζητήστε από το Cursor: *"Αναπτύξτε την ενημερωμένη διαμόρφωση του nextcloud"*

Το Cursor εκτελεί στο τερματικό:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Προβολή αρχείων καταγραφής

Ζητήστε από το Cursor: *"Δείξτε μου τα πρόσφατα αρχεία καταγραφής του κοντέινερ mail"*

Το Cursor εκτελεί στο τερματικό:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Ρυθμίσεις του χώρου εργασίας

Για έργα ομάδας, προσθέστε ρυθμίσεις του Cursor ειδικές για το Rediacc στο `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Συμβουλές

- Η λειτουργία Composer του Cursor αποδίδει καλά σε εργασίες υποδομής με πολλά βήματα
- Χρησιμοποιήστε το `@terminal` στη συνομιλία του Cursor για να αναφερθείτε στην πρόσφατη έξοδο του τερματικού
- Η εντολή `rdc --help-all` δίνει στο Cursor την πλήρη αναφορά των εντολών
- Συνδυάστε το `.cursorrules` με ένα αρχείο `CLAUDE.md` για τη μέγιστη συμβατότητα με διαφορετικά εργαλεία AI
