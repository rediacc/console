---
title: "Model bezpieczeństwa: agenci i zasady"
description: "Do czego sięga dostęp agenta i zdalny adres URL MCP, jak długo działają i jak ograniczają je zasady organizacji i zespołu."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: pl
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Model bezpieczeństwa: agenci i zasady

Agent AI łączy się z Rediacc przez zdalny adres URL MCP. Ta strona mówi, do czego ten adres może sięgnąć i jakie zasady go ograniczają. Szerszy model opisuje [Model bezpieczeństwa](/pl/docs/security-model).

## Agenci i zdalne MCP

![Przebieg zdalnego MCP](/img/security-remote-mcp-flow.svg)

Dostęp agenta to posiadacz klucza stojący za zdalnym adresem URL MCP. Otwiera jedną konfigurację albo tylko maszyny i repozytoria, które wskazuje. Dostęp, który wskazuje maszyny, ale nie wskazuje żadnych repozytoriów, obejmuje repozytoria znajdujące się na tych maszynach. Nigdy nie niesie klucza organizacji. Agent czyta najwyżej to, co czyta osoba, dla której działa. Hostowana usługa poleceń może przechowywać otwarte części w swojej pamięci operacyjnej między wywołaniami, dopóki dostęp agenta się nie zakończy ([szczegóły](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Czas życia.** Adres URL działa domyślnie 7 dni i najwyżej 30 dni, potem wygasa lub zostaje unieważniony. Klient z wygasłym dostępem jest odsyłany do ponownej autoryzacji.
- **Zakres.** Dostęp sięga jednej konfiguracji w jednym regionie (eu, us lub asia). Adres URL użyty w innym regionie jest odrzucany, ze wskazaniem właściwego regionu, i nigdy nie jest przekazywany dalej. Instalacje lokalne to jeden region.
- **Zatwierdzanie.** Agent działa tylko tam, gdzie pozwalają na to zarówno zgoda człowieka, jak i górna granica zasad. Niektóre kroki czekają na zatwierdzenie przez człowieka, a inne kroki mogą się wykonać bez pytania.
- **Ograniczenia.** Agent nie może edytować zasad, czytać wartości sekretów ani poszerzać własnego dostępu.
- **Zasięg szkód.** Sam adres URL niczego nie otwiera. Wyciekłe poświadczenie działa jako ten użytkownik na jego jednej konfiguracji, dopóki dostęp agenta nie wygaśnie lub nie zostanie unieważniony. Unieważnij go w portalu konta.

Wyniki narzędzi trafiają do dostawcy modelu, którego podłącza użytkownik. Rediacc go nie wybiera. Zobacz [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety).

### Instalacje lokalne

W instalacjach lokalnych na ścieżce nie ma żadnego hostowanego komponentu. Dostęp do hosta zastępuje granicę usługi hostowanej, a wywołania narzędzi działają w usłudze poleceń klienta.

## Zasady

![Górna granica zasad](/img/security-policy-ceiling.svg)

Agent działa tylko tam, gdzie pozwalają na to zarówno zgoda człowieka, jak i część wspólna zasad organizacji i zespołu.

Zasady są osobnym zapieczętowanym rekordem. Serwer nie może go przeczytać, a rekord odtworzony ponownie lub podmieniony nie przechodzi kontroli integralności.

- **Kto je zapisuje.** Zasady organizacji zapisuje tylko właściciel lub administrator organizacji. Zasady zespołu zapisuje administrator tego zespołu albo właściciel lub administrator organizacji.
- **Jak.** Zapis wymaga 2FA, sesji z podwyższonymi uprawnieniami i zatwierdzenia.
- **Kto je czyta.** Każdy członek i każda usługa poleceń, która go obsługuje.
- **Blokady.** Ustawienie zablokowane przez organizację jest ignorowane w zasadach zespołu.
- **Brak zasad.** Konfiguracja bez rekordu zasad stosuje wartość domyślną według roli: właściciele i administratorzy mogą działać, członkowie nie. Przez usługę poleceń nawet właściciel lub administrator zmienia oryginalną aplikację tylko z kluczem dostępu do tego jednego kroku. Prośba o niego pojawia się w konsoli webowej, także na karcie asystenta, a `rdc --proxy` wypisuje link do strony zatwierdzania. Podłączona AI nie zmienia żadnego oryginału.

## Powiązane

- [Model bezpieczeństwa](/pl/docs/security-model)
- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
- [Model bezpieczeństwa: konsola, maszyny i przeglądarka](/pl/docs/security-model-console)
