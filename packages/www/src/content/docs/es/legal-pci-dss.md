---
title: Cumplimiento de PCI DSS
description: "Cómo se corresponden el cifrado, el aislamiento por repositorio y el registro de auditoría de Rediacc con los requisitos de PCI DSS."
category: Legal
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: es
sourceHash: "9b62d022863d0938"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

PCI DSS v4.0.1 se aplica a toda organización que almacene, trate o transmita datos de titulares de tarjetas. Referencia: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc es una herramienta de infraestructura y no es un servicio certificado PCI. Su aislamiento por repositorio y su cifrado pueden reducir los sistemas que contienen datos de titulares de tarjetas. La delimitación del alcance, las pruebas y la evaluación siguen siendo trabajo de la organización con su evaluador.

## Correspondencia con los requisitos

| Requisito | Capacidad de Rediacc |
|-------------|--------------------|
| Req. 1, controles de seguridad de red | Cada repositorio se ejecuta en su propio daemon de Docker y su propia red, y los contenedores de repositorios distintos no se comunican. |
| Req. 2, configuraciones seguras | Los hooks del ciclo de vida del Rediaccfile hacen reproducible la configuración. Las credenciales de cifrado son aleatorias. |
| Req. 3, proteger los datos de cuenta almacenados | Cada repositorio está cifrado en reposo con su propia clave. |
| Req. 4, proteger los datos en tránsito | Las operaciones remotas se ejecutan por SSH, y las copias de seguridad transfieren volúmenes cifrados. |
| Req. 6, desarrollo seguro | Un fork ofrece un entorno de prueba sin conexión con producción. Un fork sigue conteniendo datos de producción, así que sanéalo o trátalo como incluido en el alcance. |
| Req. 7, restringir el acceso | El acceso a un repositorio no concede acceso a otro. Autenticación con claves SSH. |
| Req. 8, identificar y autenticar | Claves SSH, tokens de API con ámbito y vinculación a IP, verificación en dos pasos opcional. |
| Req. 9, acceso físico | El cliente controla las máquinas. Los volúmenes cifrados son ilegibles sin las credenciales. |
| Req. 10, registrar y supervisar | El registro de auditoría anota la autenticación, los tokens de API, el almacén de configuración, las licencias y las operaciones de máquinas, filtrable por usuario, equipo, tipo y fecha, con exportación JSON. |
| Req. 12.8, proveedores terceros | Rediacc no trata los datos de los repositorios, salvo las copias de seguridad alojadas, que guarda cifradas, y lo que leen [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA cuando la organización los usa. |

## Segmentación de red

El aislamiento es el valor predeterminado de cada repositorio, no un conjunto de reglas de cortafuegos que mantener. Un repositorio de procesamiento de pagos tiene su propio daemon de Docker y su propia red, separados de las demás aplicaciones de la misma máquina.

Que esta segmentación cumpla el Req. 1 para un entorno concreto de datos de titulares de tarjetas es decisión del evaluador. Los controles a nivel de host, el cortafuegos propio de la máquina y el acceso a la máquina quedan fuera del límite del repositorio.

## Alcance

El autoalojamiento puede reducir el alcance de estas maneras:

- Ningún proveedor de nube interviene en el flujo de datos de titulares de tarjetas a través de Rediacc.
- Las credenciales de cifrado se guardan en la configuración del cliente.
- El cliente gestiona la seguridad física.

El servicio de cuentas de Rediacc maneja datos de cuenta y de licencias, no el contenido de los repositorios. Mantén los datos de titulares de tarjetas fuera de las entradas del almacén de configuración y de los nombres y etiquetas de los repositorios.

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Arquitectura](/es/docs/architecture)
- [Seguridad de la cuenta](/es/docs/account-security)
