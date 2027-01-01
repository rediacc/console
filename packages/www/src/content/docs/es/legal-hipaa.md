---
title: Cumplimiento de HIPAA
description: "Cómo la arquitectura de cifrado y aislamiento de Rediacc se corresponde con los requisitos de salvaguardas de HIPAA para proteger la información de salud."
category: Legal
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: es
sourceHash: "25d5c42c279aecac"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

La Health Insurance Portability and Accountability Act (HIPAA) establece las normas de Estados Unidos para salvaguardar la información de salud protegida (PHI) que manejan las entidades cubiertas y sus socios comerciales. Texto completo: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc aporta salvaguardas técnicas. El cumplimiento de HIPAA también necesita políticas, análisis de riesgos, formación y acuerdos que ningún software proporciona.

## Salvaguardas técnicas

| Requisito | Referencia | Capacidad de Rediacc |
|-------------|-----------|--------------------|
| Control de acceso | 45 CFR 164.312(a) | Autenticación con claves SSH, tokens de API con ámbito y vinculación a IP, aislamiento entre repositorios. |
| Controles de auditoría | 45 CFR 164.312(b) | El registro de auditoría cubre la autenticación, los tokens de API, el almacén de configuración, las licencias y las operaciones de máquinas, con revisión por usuario y por equipo y exportación JSON. |
| Integridad | 45 CFR 164.312(c) | Los forks conservan una copia de los datos originales antes de un cambio. `rdc repo admin validate` comprueba el repositorio cifrado, su sistema de archivos y su configuración. |
| Cifrado | 45 CFR 164.312(a)(2)(iv) | Cada repositorio está cifrado en reposo con su propia clave. El almacén de configuración se cifra en el cliente. |
| Seguridad de la transmisión | 45 CFR 164.312(e) | Las operaciones remotas se ejecutan por SSH, y las copias de seguridad transfieren volúmenes cifrados. |

## Salvaguardas administrativas y físicas

| Requisito | Capacidad de Rediacc |
|-------------|--------------------|
| Acceso del personal | Tokens de API con ámbito y acceso basado en equipos, con los tokens revocados al quitar a alguien de un equipo. |
| Incidentes de seguridad | El registro de auditoría anota quién hizo qué en las operaciones que cubre. Los registros de flujos para los planes de pago, que muestran volumen y destino y no contenido, están previstos y todavía no están disponibles en las cuentas que aloja Rediacc. No se genera ningún informe específico de HIPAA. |
| Planificación de contingencias | Copia de seguridad cifrada con varios destinos mediante `rdc repo push` y `rdc repo pull`, y forks para la recuperación. |
| Seguridad de instalaciones y dispositivos | El cliente controla las máquinas. Un repositorio desmontado es un volumen cifrado ilegible sin las credenciales. |

## Acuerdos con socios comerciales

El software de Rediacc se ejecuta en la infraestructura del cliente. Los datos de los repositorios no pasan por los sistemas de Rediacc, salvo las copias de seguridad alojadas, que están cifradas con claves que guarda el cliente, y lo que leen [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA cuando el cliente los usa. Rediacc en sí no ofrece ningún BAA. Rediacc AI no debe usarse con datos de salud. Normalmente hace falta un BAA con el proveedor de infraestructura, como un proveedor de nube o de colocación.

El almacén de configuración opcional sincroniza configuraciones cifradas en el cliente a través del servidor de cuentas de Rediacc, que no puede descifrarlas. Que el servicio de cuentas de Rediacc necesite un BAA depende de lo que la organización almacene en él. Mantén la PHI fuera de las entradas de configuración y de los nombres y etiquetas de los repositorios, y confirma la postura con un asesor jurídico.

## Copias de desarrollo

Un fork de un repositorio con PHI contiene PHI. Los hooks `up()` del Rediaccfile pueden ejecutar los scripts propios de la organización tras un fork para eliminar la PHI y los tokens. Rediacc no desidentifica los datos por sí mismo, así que verifica el resultado antes de que los desarrolladores usen la copia.

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Almacenamiento de configuración](/es/docs/config-storage)
- [Modelo de seguridad](/es/docs/security-model)
