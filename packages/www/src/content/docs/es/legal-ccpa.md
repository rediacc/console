---
title: "Cumplimiento de CCPA"
description: "Cómo el modelo autoalojado de Rediacc cumple con los requisitos de la Ley de Privacidad del Consumidor de California para la protección de datos del consumidor."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: es
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

La Ley de Privacidad del Consumidor de California (CCPA) es una ley estatal que otorga a los consumidores de California derechos sobre su información personal, incluyendo el derecho a saber qué datos se recopilan, el derecho a eliminarlos y el derecho a optar por no participar en su venta.

Referencia: [Fiscal General de California, CCPA](https://oag.ca.gov/privacy/ccpa)

## Mapeo de derechos del consumidor

CCPA se centra en los derechos del consumidor relacionados con la información personal. Rediacc es una herramienta autoalojada desplegada en tu infraestructura, no un servicio de terceros que recopila o vende datos del consumidor. La tabla a continuación muestra cómo Rediacc apoya el cumplimiento de CCPA de tu organización.

| Derecho CCPA | Requisito | Capacidad de Rediacc |
|-------------|-----------|---------------------|
| Derecho a saber (1798.100) | Divulgar categorías y propósitos de los datos recopilados | Los registros de auditoría rastrean todas las operaciones de datos. Autoalojado: tu organización mantiene visibilidad completa sobre los datos existentes en cada repositorio. |
| Derecho a eliminar (1798.105) | Eliminar la información personal del consumidor a solicitud | `rdc repo delete` detiene una aplicación y elimina su volumen cifrado al cabo de al menos 7 días. Para borrarla sin esta espera, una persona añade `--now` en un terminal. Un fork eliminado se quita de inmediato. [Supresión](/es/docs/legal-gdpr#erasure) nombra las copias que permanecen hasta que alguien se ocupe de ellas. |
| Derecho a optar por no participar (1798.120) | No vender ni compartir información personal | Los datos de los repositorios permanecen en tus servidores. Rediacc solo los recibe como copias de seguridad cifradas, si usas su almacenamiento de copias alojado, y como lo que leen el servicio de comandos alojado y el chat de IA, si los usas. Rediacc no vende información personal. El almacén de configuración se cifra en el cliente, así que su servidor no puede leerlo. |
| Seguridad de datos (1798.150) | Implementar medidas de seguridad razonables | Cifrado AES-256 en reposo por repositorio, aislamiento de red, acceso solo por SSH, Docker daemons aislados, registro de auditoría. El almacén de configuración se cifra en el cliente. |

## Estado como proveedor de servicios

Rediacc no tiene acceso a los datos de consumidores de tus repositorios, salvo lo que leen [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA cuando los usas. Tu equipo de TI opera Rediacc en tu propia infraestructura. La empresa Rediacc sí recibe datos de cuenta, datos de licencias y telemetría, como indica la [Política de privacidad](/es/privacy-policy), y configuraciones y copias cifradas si usas su almacenamiento alojado. Las implicaciones:

- Sin el servicio de comandos alojado y el chat de IA, Rediacc no trata los datos de los repositorios que están en las máquinas del cliente
- Para los servicios alojados, como el almacenamiento de configuración y de copias, el servicio de comandos alojado y el chat de IA, se aplica el [Acuerdo de encargo de tratamiento de datos](/es/data-processing-agreement)
- Tus obligaciones bajo CCPA son entre tu organización y tus consumidores

## Inventario de datos

Cada repositorio de Rediacc es una unidad de datos discreta y cifrada con un GUID único. Puedes inventariar exactamente qué datos existen y dónde:

- `rdc machine status <machine> --repositories` lista todos los repositorios en una máquina con tamaño y estado de montaje
- Cada repositorio está aislado a nivel de sistema de archivos, red y contenedores
- Se rastrean las relaciones de fork, para que puedas identificar todas las copias de un conjunto de datos

CCPA requiere mapeo de datos. El modelo de repositorios de Rediacc lo proporciona: un GUID por conjunto de datos, enumerable por máquina, con linaje de forks rastreado.
