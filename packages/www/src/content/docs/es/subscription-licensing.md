---
title: Suscripción y licencias
description: "Cómo encajan los planes, las máquinas y las licencias de repositorio, y cómo comprobar y actualizar las licencias desde la CLI."
category: Guides
tags:
  - account
subcategory: account
order: 7
language: es
sourceHash: "bbce4734116655b2"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Suscripción y licencias

Las licencias deciden cuántas máquinas cubre una suscripción y si se puede crear, redimensionar o copiar un repositorio. Cooperan tres partes. El servidor de cuentas firma las licencias y sigue el uso. `rdc` en la estación de trabajo solicita las licencias y las instala en las máquinas por SSH. El agente de Rediacc de cada máquina valida localmente la licencia instalada, sin llamar al servidor de cuentas.

## Dos tipos de límite

- **Las licencias** cubren máquinas: cada licencia cubre hasta 5 máquinas al mismo tiempo. Una máquina que añades es gratis durante sus primeros 7 días. Consulta [Máquinas y clústeres](/es/docs/subscription-licensing-slots).
- **Las licencias de repositorio** son archivos firmados que autorizan un repositorio en una máquina. Llevan los límites del plan y un vencimiento. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations).

Los límites de cada plan salen de una única tabla del paquete compartido, y una prueba garantiza que las celdas de licencias y equipos de la [página de precios](/es/pricing) coincidan con esa misma tabla. Enterprise lo vende un partner certificado en el país del cliente, o Rediacc directamente.

| Plan | Licencias | Máquinas | Tamaño del repositorio (GB) | Configuraciones al mes | Usuarios | Repositorios | CPU por máquina |
|---|---|---|---|---|---|---|---|
| Licencia gratuita | 1 | Cualquier número | 3 | 0 | 1 | 1 | 16 |
| Gratis | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | De 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 por licencia | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} por licencia | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | De 1 a {{limit:BUSINESS.floatingMax}} | 5 por licencia | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} por licencia | Sin límite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o más | 5 por licencia | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} por licencia | Sin límite | Sin límite | Sin límite |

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

También sirve definir `REDIACC_TOKEN` y `REDIACC_ACCOUNT_SERVER` en el entorno. Limita el ámbito del token a las operaciones que necesita la automatización. Consulta [La CLI y el agente de servidor](/es/docs/cli-and-server-agent) para la división entre estación de trabajo y servidor.

<a id="license-check"></a>

## Qué envía la comprobación de licencia

`rdc` pide una licencia al servidor de cuentas cuando se crea, copia, mueve o restaura una app. La máquina la renueva por sí sola, cada 30 días aproximadamente, o cada 4 días aproximadamente para una copia. La licencia sin cuenta se renueva cada 48 horas. Las apps en marcha nunca necesitan este contacto.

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
| Solo con una Free License, la aceptación de los Términos y la declaración sobre los países cerrados | Prueba | La aceptación, 3 años; la declaración, 5 años desde el final del año en que se hizo |

La dirección IP no se guarda con una licencia. Con una Free License, se conserva durante 72 horas un hash de ella generado con una clave. El país de la dirección decide si allí es posible una licencia nueva. Conservamos ese país el mismo tiempo que la declaración. Consulta [Países cerrados](/es/docs/installation#closed-countries).

Una petición de licencia no contiene los nombres de máquinas y apps ni el contenido de los archivos. Aparte, `rdc` escribe el [registro de actividad](/es/docs/account-security-activity) de tu organización: los nombres de la máquina y la app, el comando, su resultado y un texto de error, que se conservan tres meses. Con [tu propio servidor de cuentas](/es/docs/on-premise), las máquinas solo hablan con ese servidor.

## Cómo empiezan, se renuevan y terminan los planes de pago

Los planes de pago empiezan al momento y se facturan. El pago vence a los 14 días, y una cuenta cuya factura siga sin pagar unos 7 días después vuelve al plan que ya estaba pagado o, en su defecto, a un plan gratuito. La primera licencia de una empresa que contrata un año en el portal de cuentas y nunca nos ha pagado una factura comienza con una fecha de fin anterior, que la página del pedido indica. El pago da a la licencia su tiempo completo desde el primer día. No hay prueba de los planes de pago. Un partner certificado de Rediacc puede emitir una licencia de pruebas a un cliente que se plantea Enterprise en serio: hasta 30 días en hasta 10 máquinas, una sola vez por cliente.

Un plan mensual se renueva por factura. La factura del mes siguiente llega 14 días antes de que termine el mes pagado y vence en su último día. Los propietarios y administradores reciben recordatorios por correo. Desde la fecha de vencimiento, el portal también les muestra lo que queda por pagar, los datos bancarios y el día en que cambiaría el plan.

El plan anual de una empresa también se renueva por factura. Un correo enviado 60 días antes indica el precio del año siguiente. La factura llega 30 días antes de que termine el año pagado y vence en su último día. El plan anual de un particular termina al cabo de su año: llega un correo aproximadamente un mes antes y, a partir de entonces, se puede contratar de nuevo el mismo plan sin perder días pagados.

Cuando cambian las Condiciones del servicio, un plan pagado sigue con la versión aceptada hasta el final del período pagado. El período siguiente se factura cuando un propietario o administrador ha aceptado la nueva versión.

El plan Gratis (una cuenta registrada sin coste) es donde empieza toda cuenta nueva y es el suelo permanente. Una cuenta vuelve a él cuando termina una suscripción de pago, por cancelación o por una factura sin pagar. Los repositorios en ejecución siguen funcionando cuando termina una suscripción. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations) para saber qué se detiene y cuándo.

Los canales Edge y Stable tienen la misma cuenta, los mismos planes y los mismos límites. Consulta [Canales de versiones](/es/docs/release-channels).

## Pedidos, precios e IVA

La página de pedido pregunta quién contrata: una empresa, un organismo público u otra organización, o un particular. Encima del botón de pedido muestra el plan, el número de licencias, el periodo de facturación, el precio, el IVA y cuándo se renueva o termina el plan. El país de facturación decide la moneda: euros en la Unión Europea, Islandia, Liechtenstein, Noruega, Suiza, el Reino Unido, Andorra, Mónaco, San Marino y el Vaticano, y dólares estadounidenses en el resto del mundo. Si un país tiene más de una moneda, la página de pedido y el menú **Ubicación e idioma** permiten elegirla. El precio sale entonces de la lista de esa moneda y el IVA, del país de facturación. Un periodo pagado conserva su moneda. Las facturas se pagan por transferencia bancaria.

| Quién contrata | Precio mostrado | IVA en la factura |
|---|---|---|
| Empresa de otro país de la UE, número de IVA confirmado | Sin IVA | Ninguno, lo declara la propia empresa (inversión del sujeto pasivo) |
| Empresa de fuera de la UE | Sin IVA | Ninguno, salvo que la ley del país o estado nos obligue a cobrar allí un impuesto; se muestra antes del pedido |
| Cualquier otra empresa | Sin IVA | Se añade y se muestra antes del pedido |
| Particular en la UE | Precio total con IVA | Incluido e indicado en la factura |
| Particular fuera de la UE | Precio total | El impuesto de ese país, cuando corresponda, indicado en la factura |

Los clientes particulares pueden contratar Professional y Business, por meses o por años. La página [Dónde está disponible Rediacc](/es/availability) muestra, para cada país, qué pueden contratar las empresas y los particulares y por qué algo todavía no es posible. Enterprise, los presupuestos, los créditos de IA, las Políticas de Mantenimiento y los servicios de pago son solo para empresas y otras organizaciones. La [página de precios](/es/pricing) muestra el precio total de cada país de la UE en **Particular (con IVA)**. Los precios para empresas de esa página no incluyen IVA.

Más licencias, o el paso de Professional a Business, tienen efecto inmediato. Solo se factura la diferencia por los días que quedan del período pagado, y el final del período no cambia. Si esa factura queda impagada, solo se deshace el cambio y el plan pagado continúa. El paso de la facturación mensual a la anual abre un nuevo período, y los días no usados del mes pagado se descuentan de la nueva factura. Reducir licencias es posible a partir del siguiente período, a través de soporte.

## Cancelar y desistir

Un plan de pago se puede cancelar en cualquier momento. Sigue activo hasta el final del periodo ya pagado y no se emite ninguna factura más. Hay tres formas:

1. El propietario cancela en la página de suscripción del portal (**/account/subscription**). Hasta el último día, la cancelación se puede anular ahí.
2. La página [Cancelar contratos aquí](/es/cancel-contract) funciona sin iniciar sesión. Todas las páginas del sitio web la enlazan al pie.
3. Un correo a [contact@rediacc.com](mailto:contact@rediacc.com).

El portal y la página confirman la recepción de inmediato por correo, con fecha y hora. Tras una declaración en la página, el propietario de la cuenta también recibe un correo con un botón que la ejecuta. Sin el botón lo hace una persona, y la declaración cuenta desde el momento en que llegó.

Un particular también puede desistir de un pedido en un plazo de 14 días, sin motivo, en el portal o en la página [Desistir del contrato](/es/withdraw-contract). El dinero pagado se devuelve por transferencia bancaria en 14 días. Los días de uso solo se cobran si el cliente pidió al contratar que se empezara antes del final de esos 14 días. La cuenta tiene entonces el plan que tenía antes del pedido. Tras un desistimiento, el siguiente plan de la misma persona empieza cuando ha llegado su pago.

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

## Licencias de pruebas

La pestaña Test licenses de los ajustes de la cuenta (**/account/eval-licenses**) lista las licencias de pruebas emitidas a la organización, normalmente por un partner de Rediacc que hace una prueba de concepto. Cada fila muestra la edición, la fecha de emisión, el vencimiento con los días restantes y el estado. **Descargar** guarda el archivo de licencia de una licencia de pruebas activa y queda desactivado tras el vencimiento. El vencimiento es una parada definitiva. Las alertas por correo siguen la preferencia de vencimiento de licencias de pruebas de [Avisos del portal y notificaciones por correo](/es/docs/portal-notifications).

## Recomienda y gana

Cuando el programa está abierto, los clientes empresariales encuentran **/account/refer** en el portal. Contiene un enlace personal y un texto breve para compartir. La página indica la recompensa, que es dinero menos en una factura o más repositorios, y la persona invitada también puede recibir una. Sus reglas dicen cuándo llega y si hay un límite. No hay recompensa por las cuentas o la empresa propias, ni por alguien presentado por un partner de Rediacc. Una persona puede revisar primero a un nuevo invitado.

El dinero menos en una factura funciona de dos maneras. Para la persona invitada es un descuento y reduce el precio antes del IVA. Para el cliente que compartió el enlace es una recompensa: el IVA se calcula sobre el precio completo y la recompensa se resta del total. La factura la muestra debajo del total. La recompensa es un importe en dólares estadounidenses. Una factura en euros muestra el mismo valor en euros, al tipo de cambio de la lista de precios en euros. Si la factura es menor, el resto se pierde.

Un cliente que conoció Rediacc por un partner puede introducir el código del partner en la página de suscripción. El plazo que allí se muestra cuenta desde el primer registro de la empresa, no de cada cuenta. No es un código de descuento.

## Relacionado

- [Máquinas y clústeres](/es/docs/subscription-licensing-slots)
- [Qué necesita cada operación](/es/docs/subscription-licensing-operations)
- [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal)
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Instalación on-premise](/es/docs/on-premise)
