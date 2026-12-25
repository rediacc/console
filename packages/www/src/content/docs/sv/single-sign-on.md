---
title: Enkel inloggning och länkade konton
description: Logga in med Google, GitHub, Microsoft eller GitLab, länka de kontona till ett Rediacc-konto och se hur sessioner förblir bundna till en organisation.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sv
sourceHash: "8e3fac202dd4dc98"
---

# Enkel inloggning och länkade konton

Social inloggning låter en person komma in i portalen med ett befintligt konto hos Google, GitHub, Microsoft eller GitLab. Det finns i alla planer. En leverantör visas på inloggningssidan bara när servern har den konfigurerad.

## Social inloggning

1. Välj **Fortsätt med** en leverantör på inloggningssidan.
2. Leverantören ber om samtycke och skickar dig tillbaka till Rediacc.
3. En kort bekräftelsesida på **/account/sso/continue** slutför inloggningen.

Varje leverantör måste gå i god för e-postadressen, och ett leverantörskonto som inte kan det avvisas:

- **Google.** E-postadressen måste vara verifierad.
- **GitHub.** Kontot behöver en verifierad primär e-postadress och måste vara minst 7 dagar gammalt.
- **Microsoft.** Personliga konton och arbetskonton godtas. Ett konto identifieras av sitt tenant-id och objekt-id, så samma person i två tenants räknas som två konton.
- **GitLab.** E-postadressen måste vara bekräftad på gitlab.com.

Ett konto identifieras av leverantörens stabila id och aldrig av e-postadressen, så om du byter e-postadress hos leverantören öppnas fortfarande samma Rediacc-konto.

## Länka till ett befintligt konto

När leverantörens e-postadress matchar ett befintligt Rediacc-konto länkas ingenting automatiskt. Länkningen slutförs först efter något av följande:

- Webbläsaren har redan en session för det kontot.
- En 6-siffrig kod som skickats till kontots e-postadress anges.

Om e-postadressen inte har något konto skapas ett där registreringen är öppen, och e-postadressen markeras som verifierad. Inget konto skapas från ett [stängt land](/sv/docs/installation#closed-countries). I ett land där ett konto bara får användas i arbetet skapar en social inloggning inget konto: den första registreringen kräver en e-postadress och en bekräftelse på att kontot används i arbetet. På en instans i företagsläge är registreringen stängd och social inloggning avstängd tills ägaren aktiverar den.

**Inställningar** listar de länkade kontona. När du kopplar bort ett konto avslutas alla sessioner som loggades in genom den leverantören. Det enda återstående sättet att logga in kan inte kopplas bort, så ett lösenord eller en annan leverantör måste läggas till först.

## Låset för inloggningsuppgifter

En session som startade med ett socialt konto är inte en session med egna inloggningsuppgifter. En begäran om att byta lösenord, registrera en passkey, slå på eller av tvåfaktorsautentisering, byta e-postadress, ändra återställningsuppgifter eller koppla bort ett konto nekas med 403 `LOCAL_FACTOR_REQUIRED` tills sessionen har bekräftat en lokal faktor. En ny kod från autentiseringsappen eller en kontroll med passkey i samma session häver låset i 10 minuter. En magisk länk eller ett lösenord räknas inte, och en bekräftelse i en annan session gäller inte här.

Sessioner med social inloggning avslutas dessutom 12 timmar efter inloggningen, oavsett aktivitet.

## Sessioner bundna till en organisation

Varje session tillhör en organisation, som väljs vid inloggningen. Om du har flera organisationer och ingen anges binds sessionen till den som användes senast.

- En begäran som anger en annan organisation besvaras med 403 `ORG_SESSION_MISMATCH`, och portalen låser eventuella upplåsta konfigurationslager.
- När du väljer en annan organisation i arbetsytans meny i portalen öppnas en ny session bunden till målet, och den gamla avslutas. En session med social inloggning kan inte byta, och en organisation som kräver sin egen inloggning svarar 403 `SSO_REQUIRED` med sin inloggningsadress.
- En session som servern har återkallat besvaras med 401 `SESSION_REBIND`. För sessioner som skapades innan den här bindningen fanns måste du logga in en gång till.

CLI:t gör om dessa svar till begripliga meddelanden. Efter ett sådant loggar du in igen med `rdc auth login`, eller med inloggningsadressen i meddelandet, och upprepar kommandot.
