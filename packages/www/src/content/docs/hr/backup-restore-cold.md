---
title: "Hladne snimke stanja"
description: "Zaustavite repozitorij za vrijeme zamrzavanja kako bi pohranjena slika bila dosljedna za aplikaciju, te saznajte što hladno pokretanje odbija."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: hr
sourceHash: "2836918c2216fdac"
---

# Hladne snimke stanja

Vruća snimka stanja dosljedna je kao nakon pada sustava: to je stanje nakon nestanka struje, bez zastoja. Većina baza podataka i redova čekanja oporavi se iz takvog stanja. Hladna snimka stanja zaustavlja spremnike repozitorija prije zamrzavanja, pa aplikacija otvara sliku bez prethodnog oporavka. Hladni način to jamstvo plaća kratkim prekidom rada.

```bash
rdc backup snapshot my-app --cold
```

## Što radi hladno pokretanje

Za svaki odabrani repozitorij:

1. Zaustavlja njegove spremnike putem kuke `down()` u datoteci Rediaccfile.
2. Zapisuje repozitorij na disk.
3. Potvrđuje da su spremnici zaustavljeni.
4. Trenutačno izrađuje kopiju repozitorija u tom trenutku.
5. Ponovno pokreće spremnike.

Prijenos počinje tek kada su svi repozitoriji ponovno pokrenuti. Zastoj čine zaustavljanje i pokretanje i on ne raste s veličinom repozitorija, jer kopija traje jednako bez obzira na veličinu. Repozitorij bez pokrenutih spremnika snima se bez zastoja.

Uobičajeno trajanje zaustavljanja i pokretanja po repozitoriju: 5-15 s za mali, 20-45 s za web-aplikaciju s predmemorijom, 60-120 s za bazu podataka s redovima čekanja i poštom. Repozitoriji se ponovno pokreću istodobno, pa ukupno stvarno trajanje pokretanja ovisi o računalu domaćinu.

## Što hladno pokretanje odbija

Hladno pokretanje nikada se neprimjetno ne pretvara u vruće.

- **Spremnici koji se nisu zaustavili.** Repozitorij se odbija. Ako se zaustavljanje ne može potvrditi, smatra se da nisu zaustavljeni.
- **Nečitljiva licenca.** Takav se repozitorij preskače bez zaustavljanja. Ako nijedna nije čitljiva, pokretanje se odbija prije nego što se išta zaustavi.
- **Drugo hladno pokretanje na istom spremištu podataka.** Odmah se odbija jer je zaključavanje zauzeto.

Ako se pokretanje prekine dok su spremnici zaustavljeni, ponovno se pokreću prije izlaska, a ako samo pokretanje nestane, ponovno ih pokreće oporavak stroja.

## Provjerite rezultat

Ako `up()` ne uspije nakon snimke stanja, spremnici se izravno ponovno pokreću, a nadzorni proces pokušava dalje dok se ne pokrenu, bez obzira na njihovu politiku ponovnog pokretanja.

1. Pokrenite `rdc machine status <machine> --containers` i usporedite s očekivanim skupom.
2. Pročitajte posljednji redak dnevnika pokretanja, `Cold backup: post-snapshot restart summary`. Ako `failed_repos` nije prazan, navodi repozitorije koje treba pregledati.

## Preklapanje rasporeda

Pokretanje koje traje dulje od intervala rasporeda ne stavlja drugo u red čekanja. Okidanja mjerača vremena tijekom pokretanja odbacuju se, bez upozorenja i bez nadoknade, a `Persistent=true` ih ne ponavlja. Naredbom `systemctl show <unit> -p ActiveEnterTimestamp` provjerite aktivira li se neka usluga dulje nego što se očekuje. Kako bi se izvršio svaki ciklus, upotrijebite `OnUnitInactiveSec` umjesto `OnCalendar`: tada svako pokretanje počinje nakon završetka prethodnoga, a doba dana se postupno pomiče.

## Vruće ili hladno

| | Vruće | Hladno |
|---|-----|------|
| Dosljednost | Kao nakon pada sustava | Dosljedno za aplikaciju |
| Zastoj | Nema | Zaustavljanje i pokretanje po repozitoriju |
| Učestalost | Svaki sat ili češće | Dnevno ili tjedno |

Oba načina zapisuju u isto spremište blokova, a podaci koje sadrže obje kopije pohranjuju se jednom. Repozitorij može imati vruću strategiju svaki sat i hladnu jednom tjedno. Strategije su opisane na stranici [Zakazane sigurnosne kopije](/hr/docs/backup-restore-schedules).

## Povezano

- [Snimke stanja za sigurnosne kopije](/hr/docs/backup-restore-snapshots)
- [Automatsko pokretanje i oporavak](/hr/docs/autostart-recovery)
