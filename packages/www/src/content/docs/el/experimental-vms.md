---
title: "Πειραματικά VM"
description: "Δημιουργήστε ένα τοπικό σύμπλεγμα VM για ανάπτυξη κώδικα και δοκιμές με το rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: el
sourceHash: "5b77a05c88b42191"
---

# Πειραματικά VM

Το `rdc ops` δημιουργεί ένα μικρό σύμπλεγμα εικονικών μηχανών σε έναν σταθμό εργασίας. Δεν χρειάζεται πάροχο cloud και χρησιμοποιεί την ίδια υποδομή με τις δοκιμές ενσωμάτωσης στο CI. Συνήθεις χρήσεις είναι η δοκιμή της πλατφόρμας σε απομόνωση, η αποσφαλμάτωση της διαμόρφωσης αποθετηρίων και η εκτέλεση δοκιμών τοπικά.

## Υποστήριξη πλατφορμών

| Πλατφόρμα | Backend | Κατάσταση |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Δοκιμάζεται στο CI |
| macOS Intel | QEMU με HVF | Δοκιμάζεται στο CI |
| Linux ARM64 | KVM (libvirt) | Υποστηρίζεται, χωρίς δοκιμή στο CI |
| macOS Apple Silicon | QEMU με HVF | Υποστηρίζεται, χωρίς δοκιμή στο CI |
| Windows | Hyper-V | Προγραμματισμένο |

Τα VM με KVM χρησιμοποιούν δικτύωση με γέφυρα και λαμβάνουν απευθείας IP στο `192.168.111.x`. Στο macOS, το QEMU χρησιμοποιεί δικτύωση σε λειτουργία χρήστη, και το SSH περνά από προωθημένες θύρες του localhost.

## Ρύθμιση

1. Εγκαταστήστε τα προαπαιτούμενα, ή ακολουθήστε τα χειροκίνητα βήματα παρακάτω:

   ```bash
   rdc ops setup
   ```

   Χειροκίνητα, σε Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, και μετά `sudo systemctl enable --now libvirtd`. Σε macOS: `brew install qemu cdrtools`.

2. Επαληθεύστε τα. Η εντολή αναφέρει επιτυχία ή αποτυχία για κάθε προαπαιτούμενο:

   ```bash
   rdc ops check
   ```

## Δημιουργία και χρήση συμπλέγματος

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Ένα πλήρες `rdc ops up` δημιουργεί τη γέφυρα (ID 1) και δύο worker (ID 11 και 12). Το `--basic` δημιουργεί μόνο τη γέφυρα και τον πρώτο worker.

## Επιλογές του `rdc ops up`

| Επιλογή | Αποτέλεσμα |
|---|---|
| `--basic` | Γέφυρα και ένας worker |
| `--lite` | Παράλειψη της δημιουργίας VM, ρύθμιση μόνο των κλειδιών SSH |
| `--force` | Εκ νέου δημιουργία των υπαρχόντων VM |
| `--parallel` | Παράλληλη δημιουργία των VM |
| `--skip-orchestration` | Μόνο VM, χωρίς τις υπηρεσίες του Rediacc |
| `--backend <kvm\|qemu>` | Παράκαμψη του backend που ανιχνεύτηκε |
| `--os <name>` | Εικόνα λειτουργικού συστήματος, προεπιλογή `ubuntu-24.04` |
| `--debug` | Αναλυτική έξοδος |

## Μέγεθος VM

Η γέφυρα έχει 1 CPU, 1024 MB RAM και δίσκο 8 GB. Οι worker έχουν από προεπιλογή 2 CPU, 4096 MB και 16 GB. Αυτές οι μεταβλητές αλλάζουν το μέγεθος των worker:

| Μεταβλητή | Προεπιλογή | Σημασία |
|---|---|---|
| `VM_CPU` | 2 | Πυρήνες CPU ανά worker |
| `VM_RAM` | 4096 | RAM σε MB ανά worker |
| `VM_DSK` | 16 | Δίσκος σε GB ανά worker |
| `VM_NET_BASE` | `192.168.111` | Πρόθεμα δικτύου (μόνο KVM) |
| `RENET_DATA_DIR` | Ένας κρυφός φάκελος στον προσωπικό κατάλογο | Θέση των δίσκων και της διαμόρφωσης των VM |

## Αντιμετώπιση προβλημάτων

Προσθέστε `--debug` σε οποιαδήποτε εντολή για αναλυτική έξοδο.

- **Το KVM δεν είναι διαθέσιμο:** ελέγξτε ότι υπάρχει το `/dev/kvm`, ενεργοποιήστε την εικονικοποίηση στο υλικολογισμικό και φορτώστε το `kvm_intel` ή το `kvm_amd` με `modprobe`.
- **Το libvirtd δεν εκτελείται:** `sudo systemctl enable --now libvirtd`.
- **Λείπει το QEMU στο macOS:** `brew install qemu cdrtools`.
- **Τα VM δεν ξεκινούν:** ελέγξτε τον ελεύθερο χώρο στον δίσκο που περιέχει τους δίσκους των VM (από προεπιλογή, ο δίσκος του προσωπικού καταλόγου), εκτελέστε `rdc ops check`, και μετά `rdc ops down` και `rdc ops up --force`.

## Σχετικά

- [Απαιτήσεις](/el/docs/requirements)
- [Το CLI και ο πράκτορας του διακομιστή](/el/docs/cli-and-server-agent)
- [Συμπλέγματα Kubernetes](/el/docs/kubernetes-clusters)
