---
title: Cumplimiento de ISO 27001
description: "Cómo se corresponde Rediacc con los controles del Anexo A de ISO 27001 sobre gestión de activos, criptografía, copias de seguridad, registro y seguridad de red."
category: Legal
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: es
sourceHash: "b908cd695dff320c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

ISO/IEC 27001:2022 es la norma internacional para los sistemas de gestión de la seguridad de la información (SGSI). Referencia: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc es un componente de los controles técnicos de un SGSI. No cubre todos los controles ni certifica a una organización. La tabla relaciona los controles que apoya.

## Correspondencia con el Anexo A

La edición de 2022 agrupa el Anexo A en controles organizativos, de personas, físicos y tecnológicos. Las etiquetas siguientes nombran el tema del control.

| Tema del control | Capacidad de Rediacc |
|---------------|--------------------|
| Inventario de activos | Cada repositorio tiene un GUID único. `rdc machine status <machine> --repositories` lista los repositorios de una máquina. |
| Criptografía | Cada repositorio está cifrado en reposo con su propia clave. Las operaciones remotas se ejecutan por SSH. El almacén de configuración se cifra en el cliente. |
| Control de acceso | Claves SSH, tokens de API con vinculación a IP y ámbito de equipo, verificación en dos pasos opcional. |
| Copia de seguridad | `rdc repo push` y `rdc repo pull` a destinos cifrados. `rdc repo admin validate` comprueba la integridad. Consulta [Destinos de copia de seguridad](/es/docs/backup-destinations). |
| Registro y supervisión | El registro de auditoría anota la autenticación, los tokens de API, el almacén de configuración, las licencias y las operaciones de máquinas. `rdc machine status` muestra la salud de la máquina. |
| Seguridad de red | Un daemon de Docker y una red por repositorio, de modo que los repositorios no se comunican entre sí. |
| Desarrollo seguro | Los forks ofrecen entornos de prueba con paridad con producción. Un fork sigue conteniendo datos de producción salvo que se sanee. |

## Gestión de activos

Cada repositorio es un activo diferenciado:

- Tiene un GUID asignado en su creación.
- `rdc machine status <machine> --repositories` muestra los repositorios de cada máquina.
- Las relaciones de fork registran de dónde procede un entorno clonado.

## Gestión de cambios

El flujo de trabajo con forks encaja en un proceso de cambios:

1. **Fork.** `rdc repo fork` copia el repositorio de producción.
2. **Prueba.** Aplica y valida el cambio en el fork.
3. **Promoción.** `rdc repo promote` intercambia el fork con producción.
4. **Auditoría.** El registro de auditoría anota cada operación con una marca de tiempo y la identidad que la ejecutó.

El registro de auditoría muestra lo que se hizo, no si el cambio fue aprobado. La aprobación sigue dependiendo del proceso propio de la organización.

## Supervisión

- La exportación del registro de auditoría permite las revisiones de seguridad periódicas.
- `rdc machine status <machine> --system` muestra la salud de la máquina.
- `rdc repo admin validate` verifica la integridad del repositorio tras un apagado inesperado o una copia de seguridad.

## Relacionado

- [Resumen de cumplimiento](/es/docs/legal-overview)
- [Arquitectura](/es/docs/architecture)
- [Repositorios](/es/docs/repositories)
