---
title: "Αντιμετώπιση προβλημάτων: διανομές"
description: "Διορθώστε αρνήσεις SELinux και AppArmor, σφάλματα του διαχειριστή πακέτων και μια λειτουργική μονάδα πυρήνα που λείπει σε υποστηριζόμενα λειτουργικά συστήματα διακομιστή."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: el
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Αντιμετώπιση προβλημάτων: διανομές

Τα υποστηριζόμενα λειτουργικά συστήματα διακομιστή είναι τα Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 και Oracle Linux 10 ([Απαιτήσεις](/el/docs/requirements)). Διαφέρουν στην πολιτική ασφαλείας και στον διαχειριστή πακέτων. Οι περισσότερες εγκαταστάσεις λειτουργούν χωρίς αλλαγές. Οι παρακάτω περιπτώσεις καλύπτουν τις εξαιρέσεις.

## Αρνήσεις SELinux

Το Fedora 43 και το Oracle Linux 10 εκτελούν το SELinux σε λειτουργία enforcing. Η ρύθμιση δεν εγκαθιστά προσαρμοσμένη πολιτική. Όταν η ρύθμιση αποτυγχάνει με αρνήσεις πρόσβασης, βρείτε τις στο αρχείο ελέγχου:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Αν μια άρνηση κατονομάζει μια διαδρομή αρχείου, ορίστε ξανά την ετικέτα της με `restorecon -v /path` αντί να απενεργοποιήσετε το SELinux. Για να διαπιστώσετε προσωρινά αν ευθύνεται το SELinux, εκτελέστε `sudo setenforce 0` και μετά `sudo setenforce 1`, μόλις ισχύσει η νέα ετικέτα.

## Αρνήσεις AppArmor

Το Ubuntu 24.04 και το openSUSE Leap 16.0 εκτελούν το AppArmor. Όταν ένα κοντέινερ αποκλείεται, αναζητήστε την άρνηση:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Μια υπηρεσία που μπλοκάρεται από το προφίλ μπορεί να ορίσει `security_opt: [apparmor=unconfined]` στο αρχείο compose της. Τότε εκτελείται χωρίς αυτή την προστασία, γι' αυτό κάντε το μόνο όταν δεν βοηθά τίποτα άλλο. Δείτε [Κανόνες του Rediacc](/el/docs/rules-of-rediacc).

## Σφάλματα του διαχειριστή πακέτων

| Λειτουργικό σύστημα | Σφάλμα | Διόρθωση |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Μια cache είναι για λίγο πίσω. Δοκιμάστε ξανά το `apt-get update` μετά από περίπου 15 δευτερόλεπτα |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Παρωχημένα μεταδεδομένα του αποθετηρίου πακέτων. Εκτελέστε `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Εκτελέστε μία φορά `sudo zypper refresh rediacc` |

## Λείπει μια λειτουργική μονάδα πυρήνα

Στα RHEL 10, Rocky Linux 10 και AlmaLinux 10, το `rdc machine setup` σταματά με μήνυμα που περιέχει `failed to load` και `module`. Λείπει μια λειτουργική μονάδα πυρήνα που χρειάζεται το Rediacc για τον αποθηκευτικό του χώρο.

Ο στάνταρ πυρήνας του RHEL 10 διανέμεται χωρίς αυτή τη λειτουργική μονάδα, κάτι που είναι απόφαση της διανομής και όχι βλάβη του Rediacc. Χρησιμοποιήστε αντ' αυτού το Oracle Linux 10: ο προεπιλεγμένος Unbreakable Enterprise Kernel του την περιλαμβάνει. Δείτε [Απαιτήσεις](/el/docs/requirements).

## Σχετικά

- [Αντιμετώπιση προβλημάτων](/el/docs/troubleshooting)
- [Απαιτήσεις](/el/docs/requirements)
