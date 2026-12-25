---
title: "Rediaccfile dzīves cikls"
description: "Darbspējas pārbaudes, labošanas klases, noildzes un izslēgšanas secība Rediaccfile funkcijām."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: lv
sourceHash: "34c86df1d8a0ed66"
---

# Rediaccfile dzīves cikls

Papildus `up()` un `down()` Rediaccfile var ziņot par repozitorija darbspēju un to salabot. Katrai funkcijai ir laika ierobežojums, un `down()` vienmēr ir iespēja pabeigt, pirms konteineri apstājas. Pamatus skatiet lapā [Pakalpojumi](/lv/docs/services).

## Darbspēja

`health()` ar izejas kodu ziņo par paša repozitorija stāvokli: `0` kārtībā, `1` brīdinājums, `2` kļūda, `75` vēl iesilst (brīdinājums). To izpilda `rdc repo health`, `rdc machine health` un darbspējas pārbaude izvietošanas laikā.

- Izpildās katra Rediaccfile `health()`, un tiek ņemts vērā sliktākais līmenis.
- Repozitorijs, kurā neviens Rediaccfile nedefinē `health()`, ziņo, ka pārbaudes nav, nevis ka tas ir darbspējīgs.
- Noildze komandām `rdc repo health` un `rdc machine health` ir kļūda. Darbspējas pārbaude izvietošanas laikā to uzskata par iesilšanu un mēģina vēlreiz.

## Labošana

`repair()` izpilda `rdc repo repair`, kā arī `rdc machine repair` repozitorijam, kura `health()` nav kārtībā. Tā izpildās tikai tad, ja tā paša faila `health()` nav kārtībā, un pēc tam `health()` izpildās vēlreiz. Ja `repair()` neizdodas vai sasniedz noildzi, tā ir kļūda. Repozitorijs, kas vēl iesilst, jāatstāj mierā.

`repair()` saņem `REDIACC_HEALTH_LEVEL` (`warning` vai `error`) un `REDIACC_HEALTH_OUTPUT` (`health()` izvades beigas). Komentāra rinda deklarē, cik droša ir funkcija:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klase | Kas to izpilda |
|---|---|
| `auto-safe` | `rdc machine repair` un `rdc repo repair` to izpilda automātiski |
| `auto-with-backup` | Izpildās tikai ar `--with-backup`, pēc veiksmīga momentuzņēmuma |
| `operator-only` | Nekad automātiski. `rdc repo repair` vispirms jautā vai pieņem `--yes`, un `rdc machine repair` to nekad neizpilda |

`repair()` bez deklarācijas ir `operator-only`. `window=only` ierobežo izpildi ar ierīces apkopes logu (skatiet [Uzraudzība](/lv/docs/monitoring#repair)), ja vien nav norādīts `--window-override`. Ja klasi deklarē vairākas rindas, spēkā ir stingrākā.

## Noildzes

`up()` un `down()` katrai ir 10 minūtes. Rediaccfile var palielināt limitu ar komentāra rindu:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Atslēga | Noklusējums | Maksimums |
|---|---|---|
| `up` | 10 minūtes | 60 minūtes |
| `down` | 10 minūtes | 15 minūtes |
| `backup` | 30 sekundes | 300 sekundes |
| `health` | 30 sekundes | 300 sekundes |
| `repair` | 5 minūtes | 30 minūtes |

Direktīva limitu tikai palielina, un tas nepārsniedz maksimumu, tāpēc repozitorijs nevar saīsināt `down()` tik ļoti, ka to pārtrauktu pusceļā. Nezināmas atslēgas tiek ignorētas ar brīdinājumu. Iestājoties noildzei, funkcijai liek apstāties, un 10 sekundes vēlāk to pārtrauc piespiedu kārtā.

## Izslēgšanas secība

Repozitorija konteineri neapstājas, kamēr nav beigusies tā `down()`. Tas attiecas uz `rdc repo down --unmount`, `machine converge`, repozitorija Docker pakalpojuma restartēšanu un resursdatora izslēgšanu, un `down()` katrā apturēšanā izpildās vienreiz.

- Ja `down()` sasniedz noildzi darbībā, kurai tā jāpabeidz vispirms, piemēram, `repo down --unmount`, konteineri turpina darboties. `--force` turpina tik un tā.
- Ja `down()` sasniedz noildzi resursdatora izslēgšanas vai pakalpojuma restartēšanas laikā, to pārtrauc piespiedu kārtā un apturēšana turpinās.
- Docker dēmona vai resursdatora avārija, kā arī strāvas zudums `down()` izlaiž.

## Saistītās lapas

- [Pakalpojumi](/lv/docs/services)
- [Automātiskā palaišana un atkopšana](/lv/docs/autostart-recovery)
- [Uzraudzība](/lv/docs/monitoring)
