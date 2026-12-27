---
title: "Čo ktorá operácia vyžaduje"
description: "Ktoré operácie s repozitárom vyžadujú platnú licenciu, čo funguje ďalej po skončení predplatného a ako sa zotaviť z chýb licencovania."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: sk
sourceHash: "2aae94fb62c6febe"
---

# Čo ktorá operácia vyžaduje

Licencia repozitára viaže jeden repozitár na jeden stroj a jedno predplatné. Operácie sa kontrolujú na jednej zo štyroch úrovní a úroveň rozhoduje o tom, čo zastaví vypršaná licencia alebo skončené predplatné.

| Úroveň | Operácie | Kontrola vypršania |
|---|---|---|
| Vytváranie | `repo create`, `repo fork`, `repo commit` | Áno a najprv sa vydá licencia |
| Plná | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, plánované zálohy | Áno |
| Prevádzka | `repo up`, `repo up --all`, `repo exec`, automatické spustenie po reštarte | Nie |
| Žiadna | `repo down`, `repo delete`, výpisy a príkazy iba na čítanie | Licencia netreba |

Podpisy, väzba na stroj a väzba na repozitár sa vynucujú na každej úrovni. Pri prevádzke sa uvoľňujú iba časové okná, takže vypršaná licencia nikdy nezabráni repozitáru bežať ani sa vypnúť.

Stroj nad limitom balíka neprijíma novú prácu; to, čo beží, beží ďalej. Pozrite si [Stroje a klastre](/sk/docs/subscription-licensing-slots).

## Po skončení predplatného

Bežiace repozitáre fungujú ďalej. Na všetko ostatné sa vzťahujú dve pravidlá:

- **Operácie, ktoré potrebujú server účtov,** prestanú fungovať okamžite, pretože server odmietne podpisovať: `create`, `fork` a akákoľvek aktualizácia či predĺženie licencie.
- **Operácie, ktoré potrebujú iba platnú nainštalovanú licenciu,** fungujú až do jej definitívneho vypršania: `resize`, `expand` a prenos záloh. Licencia repozitára definitívne vyprší 60 dní po dátume skončenia predplatného. Licencia forku platí najviac 7 dní, preto sa stroje s množstvom forkov spoliehajú na [samočinné predlžovanie](/sk/docs/subscription-licensing-renewal).

Skončené predplatné teda zastaví rast počtu repozitárov okamžite a rast existujúcich repozitárov po 60 dňoch.

## Stroje bez pripojenia

Overovanie prebieha na stroji, takže príkazy na prevádzku nepotrebujú spojenie so serverom účtov. Overovanie podpisov sa nedá vypnúť. Vypršanú licenciu treba pred `resize` alebo `expand` nahradiť, buď z pracovnej stanice, alebo tým, že si ju stroj predĺži sám.

## Presun virtuálneho stroja

ID stroja sa odvodzuje z identifikátorov hardvéru a zmení sa, keď poskytovateľ migruje virtuálny stroj. Licencia sa prijíma 40 dní odo dňa, keď bola vydaná, aj keď ID stroja už nesedí. Aktualizácia v tomto čase ju naviaže na nové ID. Pri balíku poskytovanom bezplatne organizácii, ktorá nikdy neplatila, je táto dodatočná lehota 72 hodín. V tomto čase bežia repozitáre ďalej bez akéhokoľvek ručného zásahu a po aktualizácii sa presunutý stroj počíta ako ten istý stroj do [počtu strojov](/sk/docs/subscription-licensing-slots). Overíte to príkazom `rdc machine status <machine> --system --licenses`.

## Náprava po chybách

| Výsledok | Správanie |
|---|---|
| `missing` | `rdc` v prípade potreby vykoná autorizáciu, aktualizuje licencie a skúsi to raz znova. Bežné pri prvom použití v dátovom úložisku, ktoré práve vzniklo ako fork |
| `expired` | `rdc` aktualizuje licencie a skúsi to raz znova |
| `machine_mismatch` | Zlyhá; nechajte licenciu vydať znova z aktuálneho stroja |
| `repository_mismatch` | Zlyhá; aktualizujte licencie výslovne príkazom `rdc plan refresh` |
| `identity_mismatch` | Zlyhá; repozitár nezodpovedá nainštalovanej licencii, napríklad ide o súbor skopírovaný z iného dátového úložiska |
| `invalid_signature`, `sequence_regression` | Zlyhá ako problém s integritou |
| `cert_expired` | Zlyhá každá operácia na úrovniach Vytváranie a Plná, `repo up` a automatické spustenie fungujú ďalej. Predĺžte platnosť delegačného certifikátu |
| `cert_invalid` | Zlyhá; po odstránení porušeného limitu nechajte certifikát vydať znova |

Neúspešné prípady nespotrebúvajú volania účtu na aktualizáciu ani vydanie licencie.

## Súvisiace

- [Predplatné a licencovanie](/sk/docs/subscription-licensing)
- [Reťaz licencií a delegovanie](/sk/docs/license-chain)
- [Repozitáre](/sk/docs/repositories)
