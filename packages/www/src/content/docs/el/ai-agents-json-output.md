---
title: "Αναφορά εξόδου JSON"
description: "Αναφορά για το περίβλημα εξόδου JSON του rdc, τα πεδία σφάλματος, τις υποδείξεις για την επόμενη ενέργεια και την έξοδο της δοκιμαστικής εκτέλεσης."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: el
sourceHash: "baed6a002b65c46c"
---

Κάθε εντολή `rdc` μπορεί να εμφανίσει το αποτέλεσμά της ως ένα περίβλημα JSON, ώστε ένα script ή ένας πράκτορας AI να αναλύει σταθερή δομή αντί για κείμενο. Η έξοδος γίνεται JSON από μόνη της όταν το `rdc` εκτελείται χωρίς τερματικό (με διοχέτευση, σε subshell ή από πράκτορα). Προσθέστε `--output json` (ή `-o json`) για να την επιβάλετε.

## Περίβλημα

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Πεδίο | Τύπος | Περιγραφή |
|-------|------|-------------|
| `success` | boolean | Αν η εντολή ολοκληρώθηκε |
| `command` | string | Η πλήρης διαδρομή της εντολής, όπως `repo up` |
| `data` | object, array ή null | Τα δεδομένα σε επιτυχία, `null` σε σφάλμα |
| `errors` | array ή null | Αντικείμενα σφάλματος σε αποτυχία, `null` σε επιτυχία |
| `warnings` | string[] | Μη κρίσιμες προειδοποιήσεις |
| `metrics` | object | Μεταδεδομένα εκτέλεσης, όπως `duration_ms` |

Για να μειώσετε τη χρήση token, περιορίστε τα δεδομένα σε επιλεγμένα κλειδιά με το `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Σφάλματα

Μια αποτυχημένη εντολή επιστρέφει `success: false`, `data: null` και ένα ή περισσότερα αντικείμενα σφάλματος.

| Πεδίο | Τύπος | Περιγραφή |
|-------|------|-------------|
| `code` | string | Σταθερός κωδικός για ανάγνωση από μηχανή, όπως `NOT_FOUND` |
| `message` | string | Περιγραφή για ανθρώπους |
| `retryable` | boolean | Αν η ίδια εντολή μπορεί να πετύχει με νέα προσπάθεια |
| `guidance` | string | Υπόδειξη σε ελεύθερο κείμενο (παλαιό πεδίο, προτιμήστε το `next`) |
| `next` | object | Δομημένη υπόδειξη για την επόμενη ενέργεια, υπάρχει μόνο σε σφάλματα με καθορισμένο τρόπο ανάκαμψης |

Νέα προσπάθεια επιδέχονται μόνο τα `NETWORK_ERROR`, `RATE_LIMITED` και `API_ERROR`, καθώς και το `REDIACC_RATE_LIMITED` του φιλοξενούμενου διακομιστή MCP, μετά τα δευτερόλεπτα που αναφέρει το μήνυμά του. Τα σφάλματα ελέγχου ταυτότητας, μη εύρεσης και μη έγκυρου ορίσματος χρειάζονται πρώτα διόρθωση.

### Κωδικοί από κλήσεις εργαλείων MCP

Το αποτέλεσμα ενός εργαλείου MCP περιέχει τον ίδιο κωδικό σφάλματος στο `structuredContent.code`. Εκτός από τους κωδικούς του συμβολαίου του CLI, το επίπεδο MCP έχει πέντε δικούς του, και ο φιλοξενούμενος διακομιστής προσθέτει το `REDIACC_RATE_LIMITED`.

| Κωδικός | Σημασία |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Η εξουσιοδότηση έληξε. Το αποτέλεσμα περιέχει ένα `reauthUrl` για νέα. |
| `REDIACC_GRANT_REVOKED` | Η εξουσιοδότηση ανακλήθηκε στον λογαριασμό. |
| `REDIACC_KEY_ROTATED` | Το κλειδί της διαμόρφωσης άλλαξε μετά την εξουσιοδότηση, οπότε χρειάζεται νέα έγκριση. |
| `POLICY_DENIED` | Η ρητή συγκατάθεση ή το ανώτατο όριο της πολιτικής του οργανισμού δεν επιτρέπει το εργαλείο. |
| `NEEDS_CONFIRMATION` | Η κλήση χρειάζεται επιβεβαίωση του χρήστη πριν εκτελεστεί. |
| `REDIACC_RATE_LIMITED` | Περισσότερες από 60 κλήσεις σε ένα λεπτό, ή περισσότερες από 5 ταυτόχρονα, για μία εξουσιοδότηση. Το μήνυμα αναφέρει τα δευτερόλεπτα αναμονής. |

Ένας εκτελεστής που εκτελεί εντολή η οποία αλλάζει τη διαμόρφωση μπορεί επίσης να απαντήσει `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` ή `AUDIT_UNAVAILABLE`, και μια συνεδρία που έχασε ο εκτελεστής απαντά `EXECUTOR_SESSION_UNKNOWN`. Δείτε [Proxy και εκτελεστής](/el/docs/proxy-and-executor).

### Δομημένες υποδείξεις για την επόμενη ενέργεια

Σε σφάλματα όπως το `PRECONDITION_MISMATCH`, το `next` περιέχει τις ακριβείς εντολές που θα προταθούν στον χρήστη. Ο πράκτορας μεταφέρει το `next.options[].run` αυτολεξεί και ποτέ δεν επινοεί δική του εντολή.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

Το `next.summary` είναι μια απόφαση σε μία γραμμή, το `next.options[]` περιέχει τις εναλλακτικές, και κάθε επιλογή έχει ένα `description` και μια εντολή `run`.

### Υπόδειξη μετά από αποτυχία και σχόλια

Μετά από μια αποτυχημένη εντολή (κάθε έξοδο διάφορη του μηδενός εκτός από σφάλμα χρήσης), το `rdc` εμφανίζει `Unexpected? rdc feedback report --last` στο stderr. Στην έξοδο JSON η ίδια υπόδειξη προστίθεται στο `next.options[]`. Η υπόδειξη δεν εμφανίζεται σε σφάλματα χρήσης ούτε σε αποτυχημένες εντολές `rdc feedback`. Η ρύθμιση `REDIACC_FEEDBACK_HINT=0` την απενεργοποιεί.

Το `rdc feedback report` εμφανίζει ακριβώς τι θα σταλεί. Τίποτα δεν στέλνεται πριν δοθεί το `--yes` ή επιβεβαιώσει ένας άνθρωπος.

## Δοκιμαστική εκτέλεση

Οι παρακάτω εντολές δέχονται το `--dry-run` και αναφέρουν τι θα συνέβαινε, με `"dryRun": true` στο `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` και `repo sync download`. Άλλες εντολές που το δέχονται αναφέρονται στο `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Ανάλυση του περιβλήματος

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Σχετικά

- [Ασφάλεια πρακτόρων AI](/el/docs/ai-agents-safety)
- [Πρότυπο AGENTS.md](/el/docs/agents-md-template)
- [Ρύθμιση διακομιστή MCP](/el/docs/ai-agents-mcp)
- [Απομακρυσμένο MCP](/el/docs/ai-agents-mcp-remote)
