---
title: NIS2 y DORA
description: "Cómo aborda Rediacc los requisitos de la directiva de ciberseguridad NIS2 de la UE y de la resiliencia operativa digital de DORA."
category: Legal
tags:
  - compliance
subcategory: regulations
order: 8
language: es
sourceHash: "8703b08bc5497725"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

NIS2 y DORA establecen requisitos de ciberseguridad y de resiliencia operativa para los sectores críticos y el sector financiero de la UE. Rediacc aporta controles técnicos y pruebas de incidentes. La clasificación como entidad esencial, las evaluaciones de riesgos y las notificaciones siguen siendo responsabilidad de la organización.

## NIS2

La [Directiva (UE) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) abarca las entidades "esenciales" e "importantes".

| Requisito | Capacidad de Rediacc |
|-------------|--------------------|
| Gestión de riesgos (art. 21) | Cifrado en reposo por repositorio, aislamiento por repositorio, acceso a las máquinas solo por SSH, registro de auditoría. |
| Gestión de incidentes (art. 21(2)(b)) | Los registros de flujos de red por repositorio y una línea de tiempo de investigación con ellos están previstos para los planes de pago y todavía no disponibles en las cuentas que aloja Rediacc. Los registros de flujos muestran volumen y destino, no contenido. |
| Continuidad de la actividad (art. 21(2)(c)) | `rdc repo push` y `rdc repo pull` a destinos de copia de seguridad cifrados, y forks para revertir. |
| Cadena de suministro (art. 21(2)(d)) | Los datos de los repositorios permanecen en las máquinas del cliente, salvo las copias de seguridad alojadas y lo que leen [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA. Las copias de seguridad alojadas se guardan cifradas en Cloudflare, una empresa estadounidense. El servicio de cuentas de Rediacc sigue siendo un proveedor, salvo que lo ejecute el cliente. Con Rediacc AI, Anthropic es un proveedor más de la cadena. |
| Seguridad de la red (art. 21(2)(e)) | Un daemon de Docker y una red por repositorio. |
| Cifrado (art. 21(2)(h)) | Cada repositorio cifrado en reposo con su propia clave. Almacén de configuración cifrado en el cliente. |
| Control de acceso (art. 21(2)(i)) | Claves SSH, tokens de API con ámbito y vinculación a IP, verificación en dos pasos opcional. |
| Notificación de incidentes (art. 23) | Declarar un incidente inicia los relojes de 24 horas y 72 horas. El mes para el informe final cuenta desde la notificación. |

### Notificación de incidentes

Declare incident registra el momento de tener conocimiento y ejecuta tres relojes a partir de él: 24 horas para el aviso temprano, 72 horas para la notificación y un mes natural después de la notificación para el informe final. Un informe firmado para cada etapa en PDF, JSON y STIX 2.1, con un mapa de campos hacia la Directiva, está previsto y todavía no está disponible en las cuentas que aloja Rediacc.

Decidir si un incidente es significativo y qué se envía al CSIRT o a la autoridad competente sigue siendo criterio y trámite del cliente. Consulta [Respuesta a incidentes](/es/docs/incident-response) e [Informes de incidentes](/es/docs/incident-reports).

## DORA

El [Reglamento (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) abarca bancos, aseguradoras, empresas de inversión y proveedores de criptoactivos.

| Requisito | Capacidad de Rediacc |
|-------------|--------------------|
| Gestión del riesgo de TIC (art. 6) | Cifrado, aislamiento, registro de auditoría y copia de seguridad como capa de control técnico. |
| Protección (art. 9) | Cifrado en reposo por repositorio, aislamiento por repositorio, acceso solo por SSH. |
| Detección (art. 10) | Los detectores de anomalías para tráfico inusual están previstos y todavía no están disponibles en las cuentas que aloja Rediacc. El registro de auditoría permite la revisión por usuario y por equipo. |
| Respuesta y recuperación (art. 11) | Forks para la reversión y las pruebas de recuperación, además de copia de seguridad con varios destinos. |
| Riesgo de terceros de TIC (art. 28-30) | Los datos de los repositorios permanecen en la infraestructura de la entidad, salvo las copias de seguridad alojadas y lo que leen el servicio de comandos alojado y el chat de IA. Las copias de seguridad alojadas se guardan cifradas en Cloudflare, una empresa estadounidense. Puede que el uso del servicio de cuentas de Rediacc deba registrarse igualmente como servicio de TIC. |
| Pruebas de resiliencia (art. 24-27) | Prueba sobre un fork en lugar de sobre producción. |

### Pruebas sobre un fork

1. Haz un fork del repositorio de producción con `rdc repo fork`.
2. Ejecuta las pruebas sobre el fork.
3. Elimina el fork con `rdc repo delete name:tag`.

El fork es una copia en la misma máquina que contiene datos de producción, así que los controles de acceso y cualquier saneamiento se le aplican igual que a producción.

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Destinos de copia de seguridad](/es/docs/backup-destinations)
- [Respuesta a incidentes de seguridad](/es/docs/security-incident-response)
