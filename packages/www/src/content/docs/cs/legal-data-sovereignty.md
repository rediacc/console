---
title: "Datová suverenita"
description: "Jak architektura Rediacc provozovaná na vlastních serverech pomáhá plnit požadavky na umístění dat a datovou suverenitu v různých jurisdikcích."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: cs
sourceHash: "3326dac0ddf1fdf6"
---

Mnoho zemí vyžaduje, aby se osobní údaje ukládaly a zpracovávaly na jejich území, nebo omezuje jejich přenos do zahraničí. Data repozitářů v Rediacc zůstávají na strojích, které si zvolí zákazník, takže umístěním strojů do požadované jurisdikce tato data zůstanou v ní. Forky vznikají na stejném stroji a zálohy směřují do úložiště, které hostuje Rediacc, nebo do cílů, které zákazník nastaví.

Tato stránka uvádí příslušné zákony. Zda konkrétní nasazení zákon splňuje, závisí na tom, kde jsou stroje a cíle záloh, a o tom rozhoduje zákazník.

## Co mění provoz na vlastních serverech

| Vlastnost | Hostovaný SaaS | Rediacc na vlastních serverech |
|----------|-------------|---------------------|
| Umístění dat repozitářů | Datová centra poskytovatele | Stroje zákazníka |
| Přeshraniční přenos dat repozitářů | Závisí na poskytovateli | U běžících dat žádný, s výjimkou toho, co čtou [hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat. S Rediacc AI jdou chaty do společnosti Anthropic, která je může zpracovávat ve Spojených státech, v Evropě, Asii a Austrálii a data ukládá ve Spojených státech. Zálohy směřují do regionu účtu nebo do cíle, který zvolí zákazník |
| Šifrovací údaje | Často spravuje poskytovatel | Uložené v konfiguraci zákazníka |
| Testovací kopie | Mohou opustit kontrolu zákazníka | Fork na stejném stroji |

## Co není místní

Služba účtů Rediacc (portál, licencování, auditní log, volitelné úložiště konfigurací) je hostována společností Rediacc v regionu zvoleném při registraci. Uchovává údaje o účtu, zašifrované bloby konfigurací a při použití úložiště záloh, které hostuje Rediacc, také zašifrované zálohy. Data repozitářů v nich číst nemůže. [Hostovaná příkazová služba](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) a AI chat jsou jiné: během práce zpracovávají příkazy, jejich výstup a to, co čtou, v čitelné podobě. Kde jednotlivé druhy dat leží a která umístění jsou zaručená a která bez záruky, popisuje stránka [Datové regiony](/cs/docs/data-regions).

Služba běží u společnosti Cloudflare z USA, pokud ji zákazník neprovozuje na vlastním serveru. V regionu EU se konfigurace, hostované zálohy a auditní soubory ukládají v EU. Konfigurace a zálohy jsou zašifrované klíči, které má zákazník; údaje o účtu jsou u Cloudflare čitelné. Každý tarif s účtem může službu účtů místo toho provozovat na vlastním serveru: viz [Instalace on-premise](/cs/docs/on-premise). Takový server potřebuje certifikát podepsaný společností Rediacc. Jakmile certifikát vyprší, stroje od tohoto serveru nepřijmou žádné nové ani prodloužené licence. Kopírování a přesouvání repozitářů také čeká, dokud se certifikát neobnoví. Běžící aplikace pokračují.

## Jurisdikce

Každá položka uvádí zákon a typ pravidla, kterému provoz na vlastních serverech odpovídá. Než se na ni spolehnete, ověřte aktuální znění.

| Jurisdikce | Zákon | Příslušné pravidlo |
|--------------|-----|---------------|
| Evropská unie | [GDPR](https://gdpr-info.eu/) | Přenosy mimo EU/EHP vyžadují nástroj pro přenos. Viz [Soulad s GDPR](/cs/docs/legal-gdpr). |
| Čína | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Přeshraniční přenosy mohou vyžadovat posouzení bezpečnosti. |
| Brazílie | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Bezpečnostní opatření a omezené mezinárodní přenosy. |
| Indie | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Vláda může omezit přenosy do zemí, které určí. |
| Turecko | [KVKK](https://kvkk.gov.tr/en/) | Mezinárodní přenosy jsou omezené. |
| Jižní Korea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Šifrování osobních údajů při ukládání a přenosu. |
| Japonsko | [APPI](https://www.ppc.go.jp/en/legal/) | Přenosy vyžadují odpovídající ochranu u příjemce. |
| Austrálie | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 o předávání do zahraničí a APP 11 o zabezpečení. |
| Spojené arabské emiráty | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Bezpečnostní opatření a omezené přenosy. |
| Saúdská Arábie | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Omezení přenosů a očekávání ukládání dat v zemi. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Přiměřené zabezpečení a omezení přenosů. |
| Rusko | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Osobní údaje ruských občanů uložené na serverech v Rusku. |

U zákonů, které vyžadují šifrování nebo bezpečnostní opatření, poskytuje Rediacc jako technická opatření šifrování v klidu pro každý repozitář a izolaci jednotlivých repozitářů.

## Jak udržet data v jurisdikci

1. Provozujte stroje v požadované zemi nebo regionu.
2. Cíle záloh nasměrujte na úložiště ve stejné jurisdikci. Viz [Cíle záloh](/cs/docs/backup-destinations).
3. Zvolte region účtu, který odpovídá právnímu požadavku. Volba je trvalá.

## Související

- [Přehled souladu s předpisy](/cs/docs/legal-overview)
- [Datové regiony](/cs/docs/data-regions)
- [Soulad s GDPR](/cs/docs/legal-gdpr)
