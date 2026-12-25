---
title: "Οδηγός ρύθμισης του Claude Code"
description: "Οδηγός βήμα προς βήμα για τη ρύθμιση του Claude Code ώστε να διαχειρίζεται αυτόνομα την υποδομή Rediacc."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: el
sourceHash: "3202010b720b586d"
---

Το Claude Code συνεργάζεται με το Rediacc μέσω του CLI `rdc`. Ένα αρχείο του έργου του δίνει μία φορά τις εντολές και τους κανόνες. Το CLI αναγνωρίζει το Claude Code ως πράκτορα και εφαρμόζει τις [δικλίδες ασφαλείας για πράκτορες](/el/docs/ai-agents-safety): οι ευαίσθητες αλλαγές χρειάζονται `--current`, το `rdc config edit` απορρίπτεται και τα αποθετήρια grand μένουν κλειστά, εκτός αν το επιτρέψει ρητά ένας άνθρωπος.

## Ρύθμιση

1. Εγκαταστήστε το CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Αντιγράψτε το [πρότυπο AGENTS.md](/el/docs/agents-md-template) στον ριζικό φάκελο του έργου με το όνομα `CLAUDE.md`.
3. Εκκινήστε το Claude Code στον φάκελο του έργου. Διαβάζει το `CLAUDE.md` κατά την εκκίνηση και το κρατά ως πλαίσιο (context).

Ένα ελάχιστο `CLAUDE.md` χρειάζεται τις συνηθισμένες ενέργειες και τρεις κανόνες:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Προέγκριση εντολών μόνο για ανάγνωση

Το Claude Code ζητά άδεια πριν εκτελέσει το `rdc`. Για να μην ερωτάστε στους ελέγχους μόνο για ανάγνωση, επιτρέψτε αυτά τα μοτίβα στις ρυθμίσεις του Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Μην προσθέσετε τα `rdc repo up` και `rdc repo delete` στη λίστα, ώστε το Claude Code να ρωτά κάθε φορά.

## Παραδείγματα εργασιών

Έλεγχος ενός μηχανήματος: ζητήστε την κατάσταση του `prod-1`. Το Claude Code εκτελεί `rdc machine status prod-1 -o json` και διαβάζει το μηχάνημα, τα αποθετήρια, τα κοντέινερ και τις υπηρεσίες.

Ανάπτυξη ενός αποθετηρίου:

1. Ζητήστε την ανάπτυξη του `mail` στο `prod-1`.
2. Το Claude Code κάνει προεπισκόπηση με `rdc repo up mail@prod-1 --dry-run -o json`.
3. Μετά την έγκριση εκτελεί `rdc repo up mail@prod-1 --yes`.

Διάγνωση ενός κοντέινερ με πρόβλημα:

1. Το Claude Code εμφανίζει τις καταστάσεις των κοντέινερ με `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Διαβάζει τα πρόσφατα αρχεία καταγραφής με `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Συγχρονισμός αρχείων: το `rdc repo sync upload mail@prod-1 --local ./config --dry-run` κάνει προεπισκόπηση και η ίδια εντολή χωρίς `--dry-run` μεταφέρει τα αρχεία.

## Συμβουλές

- Το Claude Code εκτελείται χωρίς τερματικό, επομένως η έξοδος είναι ήδη JSON και το `-o json` είναι προαιρετικό.
- Με το `rdc --help-all` το Claude Code ανακαλύπτει όλες τις εντολές.
- Το `--fields` κρατά χαμηλή τη χρήση του πλαισίου (context) όταν χρειάζονται μόνο ορισμένα κλειδιά.
- Όταν δεν ικανοποιείται μια προϋπόθεση, το Claude Code μεταφέρει στον χρήστη την εντολή που υπάρχει στο πεδίο `next.options[].run` του σφάλματος.

## Σχετικά

- [Ασφάλεια και δικλίδες πρακτόρων AI](/el/docs/ai-agents-safety)
- [Ρύθμιση διακομιστή MCP](/el/docs/ai-agents-mcp)
- [Αναφορά εξόδου JSON](/el/docs/ai-agents-json-output)
