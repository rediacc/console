---
title: "Ficha de información del proveedor para DORA"
description: "Datos del proveedor que una entidad financiera copia en su registro de información de DORA: identidad jurídica, servicios, ubicación de los datos, subcontratistas, plazos de preaviso y ley aplicable."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: es
sourceHash: "2e99d5a345f79c07"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Esta ficha recoge lo que una entidad financiera sujeta al [Reglamento (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) suele copiar en su registro de información sobre un proveedor terceros de servicios de TIC (Reglamento de Ejecución (UE) 2024/2956, plantillas B_02.02, B_05.01 y B_05.02). Describe lo que Rediacc ofrece hoy. Lo que está previsto y aún no se ha publicado figura como previsto. La clasificación del servicio, la evaluación de su criticidad y el propio registro corresponden a la entidad financiera. Para la correspondencia normativa, consulta [NIS2 y DORA](/es/docs/legal-nis2-dora).

## Identidad del proveedor

| Campo | Valor |
|---|---|
| Denominación legal | {{legalName}} |
| País de registro | Estonia |
| Registro | {{registerName}} |
| Código de registro | {{registryCode}} |
| EUID | Pendiente de confirmar con el extracto del registro mercantil estonio; se facilita previa solicitud |
| Número de IVA | {{vatNumber}} |
| Domicilio social | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonia |
| LEI | No se dispone de él |

## Servicios y ubicación de los datos

### Servicios y tipos de registro

| Servicio | En qué consiste | Tipo de servicio en el registro |
|---|---|---|
| Servicio de cuentas alojado | El portal de cuentas y la API en `<region>.rediacc.cloud`: inicio de sesión, organizaciones, suscripciones, emisión de licencias, almacenamiento cifrado de la configuración, almacenamiento alojado de copias de seguridad, registros de incidentes, el servicio de comandos alojado y el Asistente de IA. | S19, servicio alojado |
| Software local | La CLI `rdc` y el agente de Rediacc en el servidor, que la entidad financiera ejecuta en sus propias máquinas. Los datos de los repositorios permanecen en esas máquinas. | S13 (licencia de software) con S03 (gestión de proyectos y soporte de TIC) cuando se contrata soporte |

Las filas que corresponden dependen de lo que use la entidad financiera. Los tipos de registro son una correspondencia sugerida. La decisión final la toma la entidad con arreglo a las normas de su propio registro.

### Opción local

Los repositorios, sus daemons de Docker y sus datos se ejecutan en máquinas que opera la entidad financiera, y `rdc` accede a ellas por SSH. Rediacc trata datos de repositorios en ejecución solo cuando la entidad usa [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) o el Asistente de IA. Las copias de seguridad alojadas, cuando se usan, las guarda Rediacc cifradas con claves que guarda el cliente. El uso del servicio de cuentas alojado sigue siendo opcional para las funciones de licencia, configuración y copias de seguridad. Consulta [Arquitectura](/es/docs/architecture) y [Soberanía de los datos](/es/docs/legal-data-sovereignty).

### Ubicación de los datos

Una cuenta reside en una región y no sale de ella. La región se elige al registrarse y no puede cambiarse después.

| Región | Dominio | Ubicación | Garantía de ubicación |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Unión Europea | Almacenamiento de la configuración, las copias de seguridad alojadas y los archivos de auditoría bajo la jurisdicción de la UE, garantizado por Cloudflare. La ubicación de la base de datos es una indicación de localización. |
| Estados Unidos | `us.rediacc.cloud` | Este de Norteamérica | Indicaciones de localización, en la medida de lo posible |
| Asia-Pacífico | `asia.rediacc.cloud` | Asia-Pacífico | Indicaciones de localización, en la medida de lo posible |

Las ubicaciones son regiones de Cloudflare, no centros de datos concretos. El correo transaccional de la región Asia-Pacífico sale desde el punto de conexión de la UE. Los detalles están en [Regiones de datos](/es/docs/data-regions).

## Subcontratistas y plazos de preaviso

### Subcontratistas

La lista coincide con la sección 7 del [Acuerdo de tratamiento de datos](/es/data-processing-agreement). Todos son subcontratistas directos de Rediacc (nivel 1 de la cadena). El Acuerdo de tratamiento de datos no nombra ningún nivel inferior.

| Subcontratista | País | Nivel | Función |
|---|---|---|---|
| Cloudflare, Inc. | Estados Unidos; red global | 1 | Alojamiento del portal de cuentas y la API (Workers), la base de datos de cuentas (D1), el almacenamiento de copias de seguridad alojado por Rediacc y el almacenamiento de objetos (R2), la entrega de contenido, el DNS, la protección contra bots en los formularios (Turnstile), los contenedores del servicio de comandos alojado y del Asistente de IA, y el almacenamiento de los informes de actividad (Analytics Engine). Solo si el cliente ha aceptado el texto sobre Rediacc AI: la transmisión del chat a Anthropic (AI Gateway), y el registro de estas solicitudes, sin preguntas ni respuestas |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | La región de AWS que da servicio a la región de la cuenta | 1 | Envío de correo transaccional, como enlaces de inicio de sesión, avisos y facturas |
| Hostinger | Unión Europea (servidores virtuales) | 1 | Punto de conexión de telemetría y observabilidad que recibe datos de telemetría y registros del servicio |
| Anthropic Ireland, Limited | Irlanda; tratamiento en Estados Unidos, Europa, Asia y Australia, almacenamiento en Estados Unidos; para controles de seguridad, soporte e incidentes de seguridad también en otros países en los que trabajan Anthropic o su grupo | 1 | Solo si el cliente ha aceptado el texto sobre Rediacc AI: respuesta al chat con un modelo de IA |

Un proveedor de modelos que un cliente conecta al Asistente de IA o a su propio agente de IA no es subcontratista, porque el cliente lo elige y tiene el contrato con él. Los proveedores de Rediacc AI son subcontratistas, porque Rediacc los elige y tiene el contrato con ellos.

### Plazos de preaviso

| Evento | Plazo |
|---|---|
| Alta o sustitución de un subcontratista | Al menos 30 días antes del cambio, mediante la actualización del Acuerdo de tratamiento de datos y un aviso al correo de la cuenta. Una objeción razonable dentro de ese plazo puede dar lugar a la resolución de los servicios afectados, con reembolso de las cuotas prepagadas. Para Rediacc AI, un propietario o administrador autoriza las dos empresas nombradas en su texto al aceptarlo, y estas pueden trabajar desde ese momento. |
| Cambio sustancial de las Condiciones del servicio | Al menos 30 días antes de su entrada en vigor |
| Cambio de precio | Al menos 30 días (mensual) o 60 días (anual) antes del periodo de facturación en el que se aplica |
| Subsanación de un incumplimiento grave antes de la resolución | 30 días desde un aviso en forma de texto |
| Exportación de los datos de la cuenta tras la resolución | En un plazo de 30 días; después se eliminan de los sistemas activos |
| Incidente de seguridad en Rediacc | Alerta temprana en 24 horas y notificación en 72 horas, ambas contadas desde que Rediacc tiene conocimiento, e informe final en el plazo de un mes desde la notificación. Consulta [Respuesta a incidentes de seguridad](/es/docs/security-incident-response). |

Un primer aviso, con el mejor esfuerzo, en las 4 horas siguientes al conocimiento de Rediacc para las organizaciones con perfil DORA está previsto y aún no se ha publicado. Seguirá siendo un esfuerzo razonable y no una garantía hasta que existan un suplente designado y una segunda vía de alerta. Hasta entonces, la alerta temprana de 24 horas se aplica a todas las organizaciones.

## Ley aplicable

Las Condiciones del servicio se rigen por la legislación de la República de Estonia. Sin perjuicio de las disposiciones de las Condiciones sobre resolución de conflictos, el Tribunal del Condado de Harju (Harju Maakohus) en Tallin tiene jurisdicción exclusiva. La cláusula de arbitraje solo se aplica a los clientes cuyo establecimiento principal se encuentra en Estados Unidos.

## Avisos de incidentes y contacto

### Contacto para incidentes

| Finalidad | Contacto |
|---|---|
| Incidentes de seguridad e informes de vulnerabilidades | [security@rediacc.com](mailto:security@rediacc.com) |
| Consultas sobre contratos, protección de datos y subcontratistas | [contact@rediacc.com](mailto:contact@rediacc.com) |

Los avisos de incidentes de Rediacc llegan a los propietarios, a los administradores y al contacto de seguridad de la organización afectada, en el portal y por correo electrónico. Una dirección de contacto DORA independiente por organización está prevista y aún no se ha publicado.

### Previsto y aún no publicado

- Un primer aviso, con el mejor esfuerzo, en las 4 horas siguientes al conocimiento del incidente para las organizaciones con perfil DORA.
- Una dirección de contacto DORA por organización como destinataria de los avisos de incidentes.
- Borradores de informes de incidentes DORA en las plantillas de la Comisión, para la propia notificación de la entidad financiera.
- El bloque de identificación de Rediacc (denominación legal, código de registro, EUID y LEI, si se dispone de él) impreso en cada aviso de incidente.

### Qué corresponde a la entidad financiera

- El registro de información y su evaluación de criticidad.
- La clasificación de los incidentes y la decisión sobre qué presentar ante la autoridad competente.
- Las condiciones contractuales que van más allá de esta ficha, el programa de pruebas y la información para el órgano de dirección.
