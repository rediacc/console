---
title: Cumplimiento del RGPD
description: "Cómo la arquitectura autoalojada de Rediacc se corresponde con los requisitos del RGPD sobre protección de datos y privacidad."
category: Legal
tags:
  - compliance
subcategory: regulations
order: 1
language: es
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

El Reglamento General de Protección de Datos (RGPD) regula cómo se recogen, tratan y almacenan los datos personales de las personas de la UE. Texto completo: [Reglamento (UE) 2016/679](https://gdpr-info.eu/).

Rediacc es autoalojado, así que los datos de los repositorios permanecen en las máquinas del cliente y el cliente decide qué contienen. Esta página relaciona los artículos pertinentes con el comportamiento del producto. La responsabilidad jurídica sigue siendo del responsable del tratamiento.

## Correspondencia con los artículos

| Artículo | Requisito | Capacidad de Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principios | Minimización, integridad, confidencialidad | Los forks se hacen en la misma máquina sin transferencia por red. Cada repositorio está cifrado en reposo con su propia clave. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), supresión | Eliminar los datos personales a petición | `rdc repo delete` detiene una aplicación, y su máquina elimina el disco al cabo de al menos 7 días, o de inmediato cuando una persona añade `--now`. Consulta Supresión más abajo. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), desde el diseño | Privacidad por defecto | El cifrado está siempre activado. Los repositorios están aislados entre sí. El almacén de configuración se cifra en el cliente. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), encargado | Tratamiento por terceros | Los forks y clones permanecen en las máquinas del cliente. Las copias de seguridad van a los destinos que elige el cliente; el almacén alojado de Rediacc se ejecuta en Cloudflare, una empresa estadounidense, y las recibe cifradas. Rediacc es el encargado del tratamiento de lo que leen el servicio de comandos alojado y el chat de IA. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), registros | Registros de tratamiento | El registro de auditoría cubre la autenticación, los tokens de API, las operaciones del almacén de configuración, las licencias y las operaciones de máquinas, con exportación JSON desde la página de actividad del portal. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), seguridad | Medidas técnicas adecuadas | Cifrado en reposo, aislamiento por repositorio, acceso a las máquinas solo por SSH, tokens de API con ámbito y verificación en dos pasos opcional. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), notificación de brechas | Notificación en 72 horas | Los relojes de incidentes cuentan 72 horas desde que se tiene conocimiento, y los informes por etapas asignan sus campos al art. 33(3). |

## Supresión

Una solicitud suele referirse a una sola persona. Elimina los registros de esa persona en la propia aplicación. Las copias hechas antes todavía los contienen: forks, copias de seguridad y los discos que se indican más abajo.

`rdc repo delete` detiene una aplicación, y su máquina conserva el volumen cifrado al menos 7 días, para que un error se pueda deshacer. Para borrar una aplicación sin esta espera, una persona ejecuta `rdc repo delete <repo>@<machine> --now` en un terminal. El mismo comando pone fin a la espera de una aplicación que ya está eliminada. El volumen de un fork se elimina de inmediato.

Lo siguiente sobrevive al volumen si no se trata:

- **Las copias de seguridad en la nube** caducan un tiempo después de la eliminación, si una persona la aprobó. Tras una eliminación sin esa aprobación, por ejemplo hecha por un script o una IA, se quedan hasta que una persona las elimina con `rdc backup purge`. Una persona añade `--now --purge-backups` para que se eliminen antes: la eliminación empieza cuando termina el plazo de [destrucción diferida](/es/docs/backup-restore-retention#delayed-destruction) fijado en la cuenta, de 7 días por defecto. Con un plazo de 0 empieza de inmediato.
- **Las entradas de configuración.** La entrada de configuración de una aplicación o de un fork eliminados permanece, con la clave de disco que abre sus copias de seguridad, hasta que se purga, por ejemplo con `rdc repo admin archive purge <name>`. Después de `--now`, el comando muestra cómo borrar también la clave.
- **Discos antiguos después de un traslado.** `rdc repo migrate` deja el disco antiguo en la máquina antigua al menos 7 días, y con `--keep-source` hasta que una persona lo elimina. `rdc repo deleted list` muestra cada disco que se conserva, con el momento más temprano en que se quitará.
- **Copias que se apartaron.** Una copia que un push o un pull [apartó](/es/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) se conserva hasta que una persona la elimina.

Las copias en otras máquinas, las copias de seguridad en otros destinos y las exportaciones siguen siendo responsabilidad del cliente eliminarlas.

## Notificación de brechas

En los planes de pago, la respuesta a incidentes inicia los relojes de 24 horas y 72 horas cuando se declara un incidente. El mes para el informe final cuenta desde la notificación. Los registros de flujos de red de los repositorios elegidos están previstos y todavía no están disponibles en las cuentas que aloja Rediacc. Muestran volumen y destino, no contenido. Decidir si una brecha es notificable y qué se presenta sigue siendo criterio del responsable del tratamiento. Consulta [Informes de incidentes](/es/docs/incident-reports).

## Copias que no son de producción

Un fork de producción contiene datos de producción. El hook `up()` del Rediaccfile puede ejecutar scripts de saneamiento tras un fork, como eliminar los datos personales de las bases de datos y los tokens de las sesiones, de modo que las copias de desarrollo contengan la estructura sin identidades. Rediacc no ejecuta esos scripts automáticamente; son del propio cliente.

## Responsable y encargado del tratamiento

Para los datos de los repositorios, el cliente es responsable y encargado del tratamiento. Para lo que [el servicio de comandos alojado](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y el chat de IA leen de los repositorios, Rediacc es el encargado del tratamiento. Si la organización ha aceptado el texto sobre Rediacc AI, Anthropic Ireland, Limited responde el chat como subencargado de Rediacc, y Cloudflare, Inc. lo transmite. Rediacc opera el servicio de cuentas, que trata datos de cuenta como los correos de los miembros, los registros de licencias y los eventos de auditoría, y guarda configuraciones y copias de seguridad alojadas cifradas con claves que guarda el cliente. El servicio se ejecuta en Cloudflare, una empresa estadounidense, salvo que el cliente lo ejecute en su propio servidor. La elección de región es permanente: consulta [Regiones de datos](/es/docs/data-regions).

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Soberanía de los datos](/es/docs/legal-data-sovereignty)
- [Almacenamiento de configuración](/es/docs/config-storage)
