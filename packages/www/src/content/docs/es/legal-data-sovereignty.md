---
title: Soberanía de los datos
description: "Cómo la arquitectura autoalojada de Rediacc apoya los requisitos de residencia y soberanía de los datos en las jurisdicciones de todo el mundo."
category: Legal
tags:
  - compliance
subcategory: foundations
order: 7
language: es
sourceHash: "3326dac0ddf1fdf6"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

Muchos países exigen que los datos personales se almacenen y traten dentro de sus fronteras, o restringen su transferencia al extranjero. Los datos de los repositorios de Rediacc permanecen en las máquinas que elige el cliente, así que situar esas máquinas en la jurisdicción exigida mantiene allí esos datos. Los forks se hacen en la misma máquina, y las copias de seguridad van al almacén alojado de Rediacc o a los destinos que configura el cliente.

Esta página lista las leyes implicadas. Que un despliegue concreto cumpla una ley depende de dónde estén las máquinas y los destinos de copia de seguridad, lo que decide el cliente.

## Qué cambia el autoalojamiento

| Propiedad | SaaS alojado | Rediacc autoalojado |
|----------|-------------|---------------------|
| Ubicación de los datos de los repositorios | Centros de datos del proveedor | Las máquinas del cliente |
| Transferencia transfronteriza de los datos de los repositorios | Depende del proveedor | Ninguna para los datos en ejecución, salvo lo que leen [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA. Con Rediacc AI, los chats van a Anthropic, que puede tratarlos en Estados Unidos, Europa, Asia y Australia, y almacena datos en Estados Unidos. Las copias de seguridad van a la región de la cuenta o al destino que elija el cliente |
| Credenciales de cifrado | A menudo gestionadas por el proveedor | Guardadas en la configuración del cliente |
| Copias de staging | Pueden salir del control del cliente | Fork en la misma máquina |

## Qué no es local

El servicio de cuentas de Rediacc (portal, licencias, registro de auditoría, almacén de configuración opcional) lo aloja Rediacc en la región elegida al registrarse. Contiene datos de cuenta, blobs de configuración cifrados y, si usas el almacenamiento de copias alojado por Rediacc, copias de seguridad cifradas. No puede leer los datos de repositorios que contienen. [El servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA son distintos: tratan en forma legible los comandos, su salida y lo que leen, mientras trabajan. Consulta [Regiones de datos](/es/docs/data-regions) para saber dónde vive cada tipo de dato y qué ubicaciones están garantizadas o son de mejor esfuerzo.

El servicio se ejecuta en Cloudflare, una empresa estadounidense, salvo que el cliente lo ejecute en su propio servidor. En la región de la UE, las configuraciones, las copias alojadas y los archivos de auditoría se guardan en la UE. Las configuraciones y las copias están cifradas con claves que guarda el cliente; los datos de la cuenta son legibles en Cloudflare. Todos los planes con cuenta pueden ejecutar en su lugar el servicio de cuentas en su propio servidor: consulta [Instalación on-premise](/es/docs/on-premise). Un servidor así necesita un certificado firmado por Rediacc. Cuando el certificado ha caducado, las máquinas no aceptan licencias nuevas ni renovadas de este servidor. Copiar y mover repositorios también espera hasta que se renueve. Las aplicaciones en ejecución siguen funcionando.

## Jurisdicciones

Cada entrada nombra la ley y el tipo de norma que aborda el autoalojamiento. Comprueba el texto vigente antes de basarte en él.

| Jurisdicción | Ley | Norma relevante |
|--------------|-----|---------------|
| Unión Europea | [RGPD](https://gdpr-info.eu/) | Las transferencias fuera de la UE/EEE necesitan un mecanismo de transferencia. Consulta [Cumplimiento del RGPD](/es/docs/legal-gdpr). |
| China | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Las transferencias transfronterizas pueden requerir una evaluación de seguridad. |
| Brasil | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Medidas de seguridad y transferencias internacionales restringidas. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | El gobierno puede restringir las transferencias a los países que designe. |
| Turquía | [KVKK](https://kvkk.gov.tr/en/) | Las transferencias internacionales están restringidas. |
| Corea del Sur | [PIPA](https://www.pipc.go.kr/eng/index.do) | Cifrado de los datos personales almacenados y transmitidos. |
| Japón | [APPI](https://www.ppc.go.jp/en/legal/) | Las transferencias requieren una protección adecuada en el destinatario. |
| Australia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 sobre la divulgación en el extranjero y APP 11 sobre seguridad. |
| Emiratos Árabes Unidos | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Medidas de seguridad y transferencias restringidas. |
| Arabia Saudí | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Restricciones a las transferencias y expectativas de localización. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Seguridad razonable y límites a las transferencias. |
| Rusia | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Los datos personales de los ciudadanos rusos se almacenan en servidores en Rusia. |

Para las leyes que exigen cifrado o medidas de seguridad, el cifrado en reposo por repositorio y el aislamiento por repositorio son las medidas técnicas que ofrece Rediacc.

## Mantener los datos dentro de la jurisdicción

1. Ejecuta las máquinas en el país o la región exigidos.
2. Apunta los destinos de copia de seguridad a un almacenamiento de la misma jurisdicción. Consulta [Destinos de copia de seguridad](/es/docs/backup-destinations).
3. Elige la región de la cuenta que corresponda al requisito legal. La elección es permanente.

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Regiones de datos](/es/docs/data-regions)
- [Cumplimiento del RGPD](/es/docs/legal-gdpr)
