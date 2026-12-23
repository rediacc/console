---
title: Cumplimiento del RGPD
description: "Cómo la arquitectura autoalojada de Rediacc se corresponde con los requisitos del RGPD sobre protección de datos y privacidad."
category: Legal
tags:
  - compliance
subcategory: regulations
order: 1
language: es
sourceHash: "549b31c0d446ca2d"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

El Reglamento General de Protección de Datos (RGPD) regula cómo se recogen, tratan y almacenan los datos personales de las personas de la UE. Texto completo: [Reglamento (UE) 2016/679](https://gdpr-info.eu/).

Rediacc es autoalojado, así que los datos de los repositorios permanecen en las máquinas del cliente y el cliente decide qué contienen. Esta página relaciona los artículos pertinentes con el comportamiento del producto. La responsabilidad jurídica sigue siendo del responsable del tratamiento.

## Correspondencia con los artículos

| Artículo | Requisito | Capacidad de Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principios | Minimización, integridad, confidencialidad | Los forks se hacen en la misma máquina sin transferencia por red. Cada repositorio está cifrado en reposo con su propia clave. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), supresión | Eliminar los datos personales a petición | `rdc repo delete` elimina de la máquina un repositorio y sus datos. Consulta Supresión más abajo para las copias de seguridad. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), desde el diseño | Privacidad por defecto | El cifrado está siempre activado. Los repositorios están aislados entre sí. El almacén de configuración se cifra en el cliente. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), encargado | Tratamiento por terceros | Los forks y clones permanecen en las máquinas del cliente. Las copias de seguridad van a los destinos que elige el cliente; el almacén alojado de Rediacc se ejecuta en Cloudflare, una empresa estadounidense, y las recibe cifradas. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), registros | Registros de tratamiento | El registro de auditoría cubre la autenticación, los tokens de API, las operaciones del almacén de configuración, las licencias y las operaciones de máquinas, con exportación JSON desde la página de actividad del portal. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), seguridad | Medidas técnicas adecuadas | Cifrado en reposo, aislamiento por repositorio, acceso a las máquinas solo por SSH, tokens de API con ámbito y verificación en dos pasos opcional. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), notificación de brechas | Notificación en 72 horas | Los relojes de incidentes cuentan 72 horas desde que se tiene conocimiento, y los informes por etapas asignan sus campos al art. 33(3). |

## Supresión

`rdc repo delete` elimina el volumen del repositorio en la máquina. Dos cosas sobreviven si no se tratan:

- **Las copias de seguridad en la nube** caducan según su propio calendario. Añade `--purge-backups` para eliminarlas de inmediato.
- **Las entradas de configuración archivadas.** La entrada de configuración de un fork eliminado sigue siendo restaurable hasta que se purga con `rdc repo admin archive purge <name>`, que también elimina su clave de disco.

Las copias en otras máquinas, las copias de seguridad en otros destinos y las exportaciones siguen siendo responsabilidad del cliente eliminarlas.

## Notificación de brechas

En los planes de pago, la respuesta a incidentes registra los datos de flujos de red de los repositorios elegidos, ofrece una línea de tiempo de investigación e inicia los relojes de 24 horas, 72 horas y un mes cuando se declara un incidente. Los registros de flujos muestran volumen y destino, no contenido. Decidir si una brecha es notificable y qué se presenta sigue siendo criterio del responsable del tratamiento. Consulta [Informes de incidentes](/es/docs/incident-reports).

## Copias que no son de producción

Un fork de producción contiene datos de producción. El hook `up()` del Rediaccfile puede ejecutar scripts de saneamiento tras un fork, como eliminar los datos personales de las bases de datos y los tokens de las sesiones, de modo que las copias de desarrollo contengan la estructura sin identidades. Rediacc no ejecuta esos scripts automáticamente; son del propio cliente.

## Responsable y encargado del tratamiento

Para los datos de los repositorios, el cliente es responsable y encargado del tratamiento. Rediacc opera el servicio de cuentas, que trata datos de cuenta como los correos de los miembros, los registros de licencias y los eventos de auditoría, y guarda configuraciones y copias de seguridad alojadas cifradas con claves que guarda el cliente. El servicio se ejecuta en Cloudflare, una empresa estadounidense, salvo que el cliente lo ejecute en su propio servidor. La elección de región es permanente: consulta [Regiones de datos](/es/docs/data-regions).

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Soberanía de los datos](/es/docs/legal-data-sovereignty)
- [Almacenamiento de configuración](/es/docs/config-storage)
