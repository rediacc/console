---
title: Suscripción y licencias
description: "Cómo encajan los planes, las máquinas y las licencias de repositorio, y cómo comprobar y actualizar las licencias desde la CLI."
category: Guides
tags:
  - account
subcategory: account
order: 7
language: es
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# Suscripción y licencias

Las licencias deciden cuántas máquinas cubre una suscripción y si se puede crear, redimensionar o copiar un repositorio. Cooperan tres partes. El servidor de cuentas firma las licencias y sigue el uso. `rdc` en la estación de trabajo solicita las licencias y las instala en las máquinas por SSH. El agente de Rediacc de cada máquina valida localmente la licencia instalada, sin llamar al servidor de cuentas.

## Dos tipos de límite

- **Las licencias** cubren máquinas: hasta 5 al mismo tiempo cada una. Una máquina que añades es gratis durante sus primeros 7 días. Consulta [Máquinas y clústeres](/es/docs/subscription-licensing-slots).
- **Las licencias de repositorio** son archivos firmados que autorizan un repositorio en una máquina. Llevan los límites del plan y un vencimiento. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations).

Los límites de cada plan salen de una única tabla del paquete compartido, y una prueba garantiza que las celdas de licencias flotantes y equipos de la [página de precios](/es/pricing) coincidan con esa misma tabla.

| Plan | Licencias flotantes | Máquinas | Tamaño del repositorio (GB) | Configuraciones al mes | Usuarios | Repositorios | CPU por máquina |
|---|---|---|---|---|---|---|---|
| Licencia gratuita | 1 | Cualquier número | 3 | 0 | 1 | 1 | 16 |
| Gratis | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | De 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 por licencia | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | De 1 a {{limit:BUSINESS.floatingMax}} | 5 por licencia | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sin límite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o más | 5 por licencia | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sin límite | Sin límite | Sin límite |

El tamaño del repositorio y las configuraciones al mes de Enterprise son valores por defecto que un presupuesto de Enterprise puede ampliar.

## Cómo se licencia un comando de repositorio

1. Inicia sesión con `rdc auth login`.
2. Ejecuta un comando de repositorio como `rdc repo create` o `rdc repo up`.
3. Si falta la licencia necesaria o ha caducado, `rdc` solicita una nueva al servidor de cuentas.
4. `rdc` escribe la licencia firmada en la máquina, que la valida localmente antes de que continúe la operación.

Una primera operación con licencia que no encuentra ninguna inicia un traspaso de autorización en una terminal interactiva: la CLI imprime una URL, intenta abrir el navegador y reintenta una vez tras la aprobación. Los entornos no interactivos nunca esperan a un navegador. Necesitan en su lugar un token con ámbito:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

También sirve definir `REDIACC_TOKEN` y `REDIACC_ACCOUNT_SERVER` en el entorno. Limita el ámbito del token a las operaciones que necesita la automatización. Consulta [La CLI y el agente de servidor](/es/docs/rdc-vs-renet) para la división entre estación de trabajo y servidor.

<a id="license-check"></a>

## Qué envía la comprobación de licencia

`rdc` pide una licencia al servidor de cuentas cuando se crea, copia, mueve o restaura una app. La máquina la renueva por sí sola, cada 30 días aproximadamente, o cada 4 días aproximadamente para una copia. Las apps en marcha nunca necesitan este contacto.

| Se envía | Finalidad | Se conserva |
|---|---|---|
| Un código de máquina: un hash del ID de hardware, el ID del sistema y las direcciones de las tarjetas de red | Vincular la licencia a la máquina y contar máquinas | 13 meses desde el último uso |
| El número de CPU | Comprobar el tamaño de máquina del plan | 400 días |
| Los ID de la app y de su original, si es un original o una copia, y el tamaño solicitado | Emitir la licencia correcta | En el historial de licencias, 13 meses después de la última licencia de la app, o tanto como el historial si no consta ninguna organización para la app. El resto, 400 días |
| El ID de la app, guardado con la organización a la que pertenece | Restaurar los datos propios del cliente en cualquier momento y proteger contra abusos | Mientras exista la cuenta; después, una suma de comprobación del ID sin la cuenta durante 24 meses. Con una Free License, el ID no tiene fecha de fin: una licencia así por app |
| El ID del almacenamiento | Vincular la licencia a él | 400 días |
| En apps que no son un único disco cifrado, como Kubernetes: el tipo, el tamaño, la hora de modificación y los permisos de acceso del almacenamiento. En las demás, el ID del disco cifrado | Detectar una licencia usada en otro lugar | No se conserva |
| La cuenta con la sesión iniciada | Saber quién la pidió | 400 días |
| Si el trabajo es nuevo o una restauración, y de qué app | Una restauración nunca espera | No se conserva |
| Si `rdc` se ejecuta para un agente de IA | La máquina se registra como del agente | Tanto como la máquina |
| En una renovación, la licencia actual o sus fechas | Acreditar la renovación y omitir lo que aún no toca | No se conserva |
| La versión de `rdc` | Rechazar versiones demasiado antiguas | No se conserva. Con una Free License, 3 años junto con la aceptación |
| Solo con una Free License, la aceptación de los Términos | Prueba | 3 años |

La dirección IP no se guarda con una licencia. Con una Free License, se conserva durante 72 horas un hash de ella generado con una clave.

Una petición de licencia no contiene los nombres de máquinas y apps ni el contenido de los archivos. Aparte, `rdc` escribe el [registro de actividad](/es/docs/account-security-activity) de tu organización: los nombres de la máquina y la app, el comando, su resultado y un texto de error, que se conservan tres meses. Con [tu propio servidor de cuentas](/es/docs/on-premise), las máquinas solo hablan con ese servidor.

## Prueba y plan Gratis de reserva

Los registros nuevos empiezan una prueba gratuita de 14 días en Professional o Business. Se pide una tarjeta de crédito al registrarse, y el primer cargo llega solo cuando termina la prueba, así que cancelar antes no cuesta nada. Cada cliente dispone de una prueba.

El plan Gratis (una cuenta registrada sin coste) es el suelo permanente y no se ofrece como opción al registrarse. Una cuenta llega a él cuando termina una suscripción: una prueba cancelada, un plan de pago cancelado o un pago fallido. Las cuentas creadas antes del modelo de pruebas conservan su acceso al plan Gratis. Los repositorios en ejecución siguen funcionando cuando termina una suscripción. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations) para saber qué se detiene y cuándo.

Las cuentas del canal Edge funcionan en el plan Gratis con los límites duplicados y no pueden comprar planes de pago. Consulta [Canales de versiones](/es/docs/release-channels).

## Comprobar y actualizar las licencias

Muestra el estado de la suscripción, o el de una máquina:

```bash
rdc plan status
rdc plan status -m <machine>
```

Actualiza la licencia de un repositorio en una máquina:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

La referencia `--repo` debe resolverse en la configuración local de `rdc`. Un repositorio que se encuentra en la máquina pero falta en la configuración se notifica como un fallo. Para los detalles de la licencia instalada, incluido el estado de la renovación, ejecuta `rdc machine status <machine> --licenses`.

## Licencias de evaluación

La pestaña Trials de los ajustes de la cuenta (**/account/eval-licenses**) lista las licencias de evaluación emitidas a la organización, normalmente por un partner de Rediacc que hace una prueba de concepto. Cada fila muestra la edición, la fecha de emisión, el vencimiento con los días restantes y el estado. **Download** guarda el archivo de licencia de una evaluación activa y queda desactivado tras el vencimiento. El vencimiento es una parada definitiva. Las alertas por correo siguen la preferencia de vencimiento de evaluaciones de [Avisos del portal y notificaciones por correo](/es/docs/portal-notifications).

## Relacionado

- [Máquinas y clústeres](/es/docs/subscription-licensing-slots)
- [Qué necesita cada operación](/es/docs/subscription-licensing-operations)
- [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal)
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Instalación on-premise](/es/docs/on-premise)
