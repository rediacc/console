---
title: "Εργαλεία"
description: "Συγχρονίστε αρχεία, ανοίξτε τερματικά, προωθήστε θύρες και συνδέστε το VS Code με μηχανήματα και αποθετήρια μέσω SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: el
sourceHash: "968cd9b127ce6f47"
---

# Εργαλεία

Αυτές οι εντολές καλύπτουν την καθημερινή δουλειά σε μηχανήματα και αποθετήρια: το `repo sync` μεταφέρει αρχεία, το `term` ανοίγει shell, τα `repo logs` και `repo exec` φτάνουν στα κοντέινερ, και το `vscode` ανοίγει έναν επεξεργαστή κώδικα. Όλες εκτελούνται μέσω SSH. Οι ενημερώσεις του ίδιου του CLI περιγράφονται στην [Εγκατάσταση](/el/docs/installation).

## Συγχρονισμός αρχείων

Το `repo sync` χρησιμοποιεί rsync πάνω από SSH. Οι απομακρυσμένες διαδρομές είναι σχετικές ως προς την προσάρτηση του αποθετηρίου.

```bash
# Τα περιεχόμενα του φακέλου συγχωνεύονται με τον απομακρυσμένο φάκελο
rdc repo sync upload my-app --local ./src --remote /app/src

# Ένα αρχείο με ρητό προορισμό
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Λήψη ενός φακέλου, ή ενός αρχείου σε υπάρχοντα τοπικό φάκελο
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

Το `--local` δέχεται πολλές διαδρομές κατά τη μεταφόρτωση. Τα `--remote` και `--remote-file` αποκλείουν το ένα το άλλο, και το `--remote-file` δέχεται ακριβώς ένα τοπικό αρχείο.

| Επιλογή | Περιγραφή |
|--------|-------------|
| `--dry-run` | Προεπισκόπηση των αλλαγών χωρίς μεταφορά |
| `--mirror` | Διαγραφή των επιπλέον αρχείων στον προορισμό, μόνο για πηγές που είναι φάκελοι |
| `--verify` | Επαλήθευση των αθροισμάτων ελέγχου μετά τη μεταφορά |
| `--exclude <patterns...>` | Παράλειψη των διαδρομών που ταιριάζουν |

## Άνοιγμα τερματικού

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Με όνομα μηχανήματος ανοίγει ένα shell στον διακομιστή. Με όνομα αποθετηρίου ανοίγει ένα shell μέσα στο sandbox του αποθετηρίου, με το `DOCKER_HOST` στον δικό του daemon, οπότε το `docker ps` εμφανίζει μόνο τα δικά του κοντέινερ. Η `-c` εκτελεί μία εντολή και τερματίζει.

## Πρόσβαση στα κοντέινερ

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Και στις δύο εντολές το κοντέινερ ορίζεται με `-c`. Το `repo logs` δέχεται επίσης `--lines <n>` και `--timestamps`. Το `repo exec` δέχεται `-i` για να μένει ανοιχτή η τυπική είσοδος, όπως χρειάζεται ένα shell, και `-u <user>`.

Την κατάσταση των κοντέινερ σε όλο το μηχάνημα τη δίνει το `rdc machine status server-1 --containers`.

## Προώθηση θύρας

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Η σήραγγα ανοίγει μια τοπική θύρα που φτάνει στο κοντέινερ. Χωρίς `--port`, η εντολή εντοπίζει τη θύρα του μοναδικού κοντέινερ που εκτελείται.

## Χρήση του VS Code

Εγκαταστήστε την επέκταση [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) και έπειτα:

```bash
rdc vscode connect my-app
```

Η εντολή βρίσκει το VS Code, γράφει τη διαμόρφωση SSH και ανοίγει ένα παράθυρο Remote SSH στη διαδρομή του αποθετηρίου. Σχετικές εντολές:

Το `rdc vscode list` εμφανίζει τις συνδέσεις που δημιούργησε, το `rdc vscode cleanup --all` τις αφαιρεί όλες, το `-c <name>` αφαιρεί μία και το `rdc vscode check` επαληθεύει το VS Code και την επέκταση.

### VS Code στο πρόγραμμα περιήγησης

Χωρίς τοπικό VS Code, εκτελέστε τον επεξεργαστή κώδικα μέσα στο sandbox του αποθετηρίου και ανοίξτε τον σε οποιοδήποτε πρόγραμμα περιήγησης:

```bash
rdc vscode connect my-app --browser
```

Ο διακομιστής του επεξεργαστή εγκαθίσταται μία φορά στο μηχάνημα και εκτελείται μέσα στο sandbox, ώστε το δέντρο αρχείων και το τερματικό να βλέπουν ακριβώς ό,τι βλέπει το αποθετήριο. Μια σήραγγα SSH και ένα URL ανά συνεδρία ανοίγουν το πρόγραμμα περιήγησης. Ο διακομιστής συνεχίζει να εκτελείται αφού κλείσει η σήραγγα, έτσι μια επανασύνδεση τον χρησιμοποιεί ξανά. Διαχειριστείτε τον με `rdc vscode serve status my-app` και `rdc vscode serve stop my-app`.

| Επιλογή | Περιγραφή |
|--------|-------------|
| `--no-open` | Εμφανίζει το URL αντί να ανοίξει το πρόγραμμα περιήγησης |
| `--url-only` | Εμφανίζει μία γραμμή URL για script και κρατά τη σήραγγα ανοιχτή |
| `--server-provider <id>` | `openvscode` (προεπιλογή) ή `code-server` |
| `--server-archive <file>` | Εγκατάσταση από tarball που υπάρχει ήδη στο μηχάνημα, χωρίς διαδίκτυο |

## Σχετικά

- [Αποθετήρια](/el/docs/repositories)
- [Το CLI και ο πράκτορας του διακομιστή](/el/docs/cli-and-server-agent)
- [Σύνοψη εντολών RDC CLI](/el/docs/rdc-cheat-sheet)
- [Αντιμετώπιση προβλημάτων](/el/docs/troubleshooting)
