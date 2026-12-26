---
title: "Διακλάδωση όπως στο Git"
description: "Χρησιμοποιήστε τα fork ως commit του Git: παγώστε ένα fork σε αμετάβλητο commit, δώστε ονόματα σε κλάδους, κάντε checkout commit σε εγγράψιμα fork και διατρέξτε το ιστορικό."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: el
sourceHash: "bc3cbc366cf18cbc"
---

# Διακλάδωση όπως στο Git

Το Rediacc μετατρέπει τα άμεσα fork σε ένα ιστορικό όπως του Git. Ένα **commit** είναι ένα παγωμένο fork, σταθερό σε επίπεδο byte, που δεν μπορεί να προσαρτηθεί. Ένας **κλάδος** είναι ένα όνομα που δείχνει σε ένα commit. Το `rdc repo checkout` μετατρέπει ξανά ένα commit σε εγγράψιμο fork, και το `rdc repo merge` συνδυάζει δύο γραμμές ιστορικού.

Τα commit τα κρατά το μηχάνημα. Η τοπική διαμόρφωση του CLI κρατά τα ονόματα των κλάδων, το `HEAD` και το reflog, που είναι ο ίδιος διαχωρισμός που κάνει το Git ανάμεσα σε αντικείμενα και αναφορές (refs).

## Πότε να το χρησιμοποιήσετε

- Παγώστε ένα fork που αξίζει να κρατήσετε, όπως το αποτέλεσμα της εκτέλεσης ενός πράκτορα AI σε fork της παραγωγής, και δώστε του όνομα.
- Κάντε commit πριν από μια ριψοκίνδυνη μετεγκατάσταση, για να έχετε ένα σημείο επαναφοράς που δεν μπορεί να αλλάξει.
- Συγκρίνετε δύο commit με το [`rdc repo diff`](/el/docs/repo-diff).
- Συγχωνεύστε πίσω μια ελεγμένη γραμμή εργασίας με το [`rdc repo merge`](/el/docs/repo-branching-merge).

Για ένα αντίγραφο μίας χρήσης αρκεί ένα απλό `rdc repo fork`. Τα commit αξίζουν όταν θέλετε να δώσετε όνομα σε μια κατάσταση ή να τη στείλετε αλλού.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Το fork πρέπει να είναι προσαρτημένο. Το commit καταγράφει μήνυμα, συντάκτη, ώρα και γονικό, και το fork εργασίας συνεχίζει αμετάβλητο. Το commit ενός αμετάβλητου αποθετηρίου απορρίπτεται: κάντε πρώτα checkout σε εγγράψιμο fork.

## Κλάδος

```bash
rdc repo branch my-app:work --branch staging
```

Αυτό απλώς καταγράφει ένα όνομα στην τοπική διαμόρφωση. Το fork χρειάζεται τουλάχιστον ένα commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Η πρώτη μορφή κάνει checkout ενός commit με ολόκληρο το GUID του, το οποίο εμφανίζει το `rdc repo commit`. Ένα συντομευμένο GUID δεν βρίσκεται. Με το `--from`, το πρώτο όρισμα είναι όνομα κλάδου σε αυτό το fork εργασίας. Το checkout είναι σχεδόν άμεσο για οποιοδήποτε μέγεθος αποθετηρίου.

## Διατρέξτε το ιστορικό

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

Το `log` διαβάζει την αλυσίδα γονικών που καταγράφηκε τη στιγμή του commit, χωρίς να προσαρτά τίποτα, με το νεότερο πρώτο. Το αποτέλεσμα JSON έχει `success`, `start` και έναν πίνακα `entries`. Κάθε καταχώριση έχει `guid`, `parent`, `immutable` και, όταν έχουν οριστεί, `message`, `author` και `committed_at`.

## Αμετάβλητα fork

Το `rdc repo fork --immutable` δημιουργεί ένα παγωμένο fork με ένα βήμα, χωρίς χωριστό commit. Είναι χρήσιμο ως βάση που πρέπει να είναι πανομοιότυπη σε δύο μηχανήματα για [μεταφορά delta](/el/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Περιορισμοί

- Τα ονόματα των κλάδων, το `HEAD` και το reflog βρίσκονται στην τοπική διαμόρφωση και όχι στο μηχάνημα. Το push ενός commit στέλνει το commit, όχι το όνομα του κλάδου.
- Ένα commit δεν μπορεί να προσαρτηθεί. Κάντε checkout για να το εκτελέσετε ή να το επεξεργαστείτε.
- Το ιστορικό είναι μία αλυσίδα με έναν γονικό κάθε φορά. Το `log` σταματά σε ένα commit του οποίου τα μεταδεδομένα λείπουν από το μηχάνημα που ερωτάται.

## Σχετικά

- [Συγχώνευση και καθαρισμός](/el/docs/repo-branching-merge)
- [Delta push και pull](/el/docs/repo-branching-delta)
- [rdc repo diff](/el/docs/repo-diff)
- [Αποθετήρια](/el/docs/repositories)
- [Οδηγός διακλάδωσης](/el/docs/tutorial-branching)
