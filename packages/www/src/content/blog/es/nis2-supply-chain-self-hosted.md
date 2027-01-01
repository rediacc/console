---
title: "El artículo 21(2)(d) es una pregunta sobre proveedores. El autoalojamiento acorta la respuesta."
description: "El artículo 21(2)(d) de NIS2 lleva al registro de proveedores a todo proveedor que esté en la ruta de los datos. Cuando las copias de seguridad y las copias de producción se ejecutan en los propios servidores del cliente y la clave se queda con el cliente, el registro se acorta y las preguntas difíciles se vuelven más fáciles."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: es
audience: "CISO y responsables de compras de entidades esenciales o importantes bajo NIS2 que renuevan contratos de copias de seguridad, recuperación ante desastres o tratamiento de datos."
readerProblem: "Cada proveedor SaaS en la ruta de los datos añade cuatro entradas al registro de proveedores que el comprador tiene que evaluar, vigilar y poder sustituir."
benefit: "Copias de seguridad, restauraciones y copias de producción que se ejecutan en los propios servidores del cliente, con la clave de cifrado en manos del cliente, de modo que el proveedor de software es una entrada de licencia y no un encargado del tratamiento."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
sourceHash: "73c45bc6de08dde5"
sourceCommit: "ba89aed61ae17a5a809f928bf9a9d4416d45f863"
translatedFrom: en
---

> **En resumen.** El artículo 21(2)(d) de NIS2 convierte a los proveedores que están en la ruta de los datos en un asunto del consejo de administración, y la mayoría de los esquemas de copias de seguridad llevan cuatro de ellos al registro de proveedores de golpe. Cuando el plano de datos se ejecuta en los propios servidores del cliente y el cliente tiene la clave, el proveedor de software sale de la ruta de los datos y el registro se reduce.
>
> - **Para quién es:** CISO y responsables de compras que renegocian acuerdos de copias de seguridad, recuperación ante desastres o tratamiento de datos.
> - **El problema:** un proveedor SaaS de copias de seguridad lleva al registro su aplicación, su nube, su custodia de claves y sus subencargados, y el comprador solo puede negociar un contrato.
> - **El resultado:** la relación con el proveedor pasa a ser una licencia de software. El proveedor de servidores sigue en el registro, como ya estaba.
> - **Una cifra:** en el registro ilustrativo de abajo, la sección de copias de seguridad pasa de un proveedor crítico con cuatro subencargados a una entrada IaaS crítica y una licencia no crítica.

## El problema

En 2020 sufrió una brecha el entorno de copias de seguridad de Blackbaud, un proveedor SaaS para organizaciones sin ánimo de lucro y centros educativos. Más de 13 000 organizaciones clientes recibieron la notificación a posteriori. Los acuerdos posteriores incluyeron 49,5 millones de dólares para los fiscales generales de los estados y una multa de 3 millones de dólares de la SEC por comunicaciones engañosas. Cada uno de esos clientes tenía un acuerdo de tratamiento de datos, muchos habían leído el informe SOC 2 y muchos tenían al proveedor en un registro de riesgos con un nivel y un responsable. Nada de eso frenó la cascada, porque los datos estaban en el lado del proveedor de la frontera.

### Qué pide el 21(2)(d)

La directiva pide a las entidades que adopten medidas que incluyan "d) la seguridad de la cadena de suministro, incluidos los aspectos de seguridad relativos a las relaciones entre cada entidad y sus proveedores o prestadores de servicios directos".

Para un comprador importan dos cosas. Primero, la obligación es de la entidad, no del proveedor: la ISO 27001 o el SOC 2 de un proveedor son una entrada para la evaluación de riesgos, no un sustituto de ella. Segundo, la práctica esperada va más allá del contrato. El Reglamento de Ejecución (UE) 2024/2690 de la Comisión describe un registro de proveedores TIC, clasificados por criticidad, evaluados según el riesgo para las operaciones y los datos y reevaluados con una periodicidad fija, incluidos los proveedores de los proveedores. En la práctica, todo proveedor con acceso lógico a los datos de producción tiene que estar en la lista, puntuado, vigilado y ser sustituible. "Sustituible" es donde fallan la mayoría de los esquemas.

### Las cuatro capas detrás de un contrato SaaS

Cuando un producto SaaS de copias de seguridad escribe un registro, lo tocan cuatro capas:

1. **La aplicación del proveedor.** El código que recibe y encamina los datos, que el proveedor opera y parchea.
2. **La nube del proveedor.** La región del hiperescalador o el centro de datos donde se ejecuta, a menudo bajo un acuerdo de subencargo.
3. **La custodia de claves del proveedor.** Las claves que protegen los datos en reposo. Normalmente las tiene el proveedor; las "claves gestionadas por el cliente" muchas veces siguen viviendo en un KMS en la nube al que puede llamar el IAM del proveedor.
4. **Los subencargados del proveedor.** Herramientas de CDN, observabilidad, facturación y soporte que pueden transportar los datos o metadatos sobre ellos.

Cada capa es una entrada del registro con su propio historial de incidentes. Renovar el contrato SaaS renueva las cuatro, y solo la primera es negociable. Los productos SaaS de copias de seguridad modernos han mejorado la separación de claves y ofrecen claves aportadas por el cliente (BYOK) en los niveles superiores, pero la forma de cuatro capas es la misma: una brecha en cualquier capa alcanza a todos los clientes a la vez, porque los datos de todos los clientes están en el mismo lado de la frontera.

## Qué cambia

Con Rediacc, el plano de datos se ejecuta en servidores que controla el cliente. La herramienta de línea de comandos se ejecuta en la estación de trabajo del operador y llega a las máquinas del propio cliente por SSH; el componente del servidor del cliente hace el trabajo allí. El operador nunca inicia sesión en infraestructura de Rediacc para hacer copias de seguridad, restaurar o copiar un repositorio. La arquitectura se describe en [Arquitectura](/es/docs/architecture).

Para el registro, de ahí salen tres cosas:

- **No hay nube de Rediacc en la ruta de los datos.** Las copias de seguridad van a una segunda máquina que controla el cliente, o a un almacenamiento de copias de seguridad alojado por Rediacc que solo recibe datos cifrados.
- **La clave se queda con el cliente.** La credencial de cifrado de cada repositorio se guarda en la configuración del operador y, con la herramienta de línea de comandos usada como se describe aquí, nunca se envía a Rediacc en forma legible ([Estructura de la configuración](/es/docs/architecture-config)). No hay depósito de claves, lo que también significa que Rediacc no puede recuperar una credencial perdida.
- **El almacén de configuración no puede leer la configuración.** Cuando la configuración se sincroniza a través del servidor de cuentas, se cifra en el cliente y el servidor guarda datos que no puede abrir ([Almacenamiento de configuración](/es/docs/config-storage)).

Para los operadores autoalojados, la relación con Rediacc es una licencia de software, no un acuerdo de tratamiento de datos. Un proveedor SaaS puede ofrecer claves gestionadas por el cliente; no puede ofrecer "no estamos en la ruta de los datos".

## Cómo se ve

Una fila de registro ilustrativa, escrita para mostrar la forma del cambio. La empresa, el proveedor y las cifras son inventados: un fabricante de 280 empleados clasificado como entidad importante.

| Campo | Antes: copias de seguridad SaaS |
|---|---|
| Proveedor | Acme Backup SaaS |
| Nivel | Crítico |
| Datos tratados | Base de datos de producción, datos personales de clientes, registros financieros |
| Subencargados | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Custodia de claves | Gestionada por el proveedor (claves aportadas por el cliente no disponibles en el nivel actual) |
| Plan de salida | "Exportación de datos en CSV en los 30 días siguientes a la rescisión" |

| Campo | Después: autoalojado en un proveedor IaaS |
|---|---|
| Proveedores | (1) [Rediacc](/es/legal-information), licencia de software; (2) el proveedor IaaS |
| Nivel | (1) No crítico, sin plano de datos; (2) Crítico, plano de datos bajo control del cliente |
| Datos tratados | (1) Ninguno; (2) Volúmenes cifrados, claves en manos del cliente |
| Subencargados | (1) Ninguno en uso autoalojado; (2) los que figuran en el DPA del proveedor IaaS |
| Custodia de claves | Cliente |
| Plan de salida | `rdc repo pull orders --from-machine backup-1` desde la segunda máquina, o `rdc backup restore orders@server-1 -m server-1 --as orders-restored` desde una snapshot guardada |

La entrada crítica pasa al proveedor IaaS, una relación que la mayoría de los equipos ya evalúan y para la que ya tienen un DPA. El proveedor de software pasa a ser una entrada de licencia.

## Pruebas

- **Ruta de los datos:** la estación de trabajo, el servidor del cliente y el destino de copias de seguridad del cliente son los únicos sitios por los que viajan los datos del repositorio en una instalación autoalojada ([Arquitectura](/es/docs/architecture)).
- **Custodia de claves:** las credenciales de los repositorios viven en la configuración del operador; el almacén de configuración sincronizado solo guarda datos cifrados en el cliente ([Almacenamiento de configuración](/es/docs/config-storage)).
- **Mapa por artículos:** lo que Rediacc cubre y no cubre para cada artículo de NIS2 y DORA es público en [NIS2 y DORA](/es/docs/legal-nis2-dora).

## Límites

El autoalojamiento cambia la lista de proveedores; no la elimina.

- **Siguen quedando otros proveedores.** El proveedor de hardware o IaaS, el hipervisor, el sistema operativo, el registro de contenedores y cada imagen base siguen siendo entradas del registro.
- **Todavía sin certificaciones.** Rediacc no tiene hoy ISO 27001, SOC 2 ni BSI C5. El argumento de la ruta de los datos acota lo que cubrirían esas certificaciones, pero no las sustituye para un comprador que exige certificados.
- **El GRC sigue siendo del equipo.** Rediacc mantiene un log local encadenado por hash de los cambios de configuración, rechazos y revelaciones hechos con `rdc`, que `rdc config audit verify` comprueba ([Registro de auditoría](/es/docs/ai-agents-safety-audit)). No ofrece un registro de proveedores, un marco de controles ni recopilación de evidencias; eso sigue viniendo de una plataforma GRC.
- **Las opciones alojadas son una elección.** Los equipos que optan por el almacenamiento de copias de seguridad alojado por Rediacc o por la consola alojada añaden a Rediacc como prestador de servicios para esa parte. Las copias de seguridad alojadas permanecen cifradas. La consola alojada [abre partes de la configuración](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) y maneja los comandos y sus resultados en forma legible mientras trabaja.
- **Una credencial perdida se pierde.** Sin depósito de claves, la copia de seguridad de las credenciales es responsabilidad del cliente.

### Seis preguntas para cualquier proveedor "preparado para NIS2"

1. **¿Dónde está la clave de nuestros datos en reposo?** "En nuestro HSM" o "en un KMS al que podemos llamar" mete al proveedor en la cadena de claves.
2. **¿Quién en el proveedor podría técnicamente leer nuestros datos, sin contar el contrato?** No quién tiene permiso; quién podría, con el log de auditoría apagado.
3. **¿Se prueba la restauración sobre una copia real de producción o sobre datos sintéticos?** Lo segundo prueba la integridad de los archivos, no la recuperación (consulta [efectividad continua](/es/blog/nis2-effectiveness-without-theatre)).
4. **¿El rastro de auditoría indica si actuó una persona o un agente de IA?** La actividad de los agentes crece deprisa, y un log que no sabe distinguirlos se leerá como una laguna.
5. **¿Qué subencargados tienen acceso lógico, incluidos los metadatos?** Las herramientas de facturación, observabilidad y soporte suelen ver metadatos, que pueden revelar la estructura aunque el contenido esté cifrado.
6. **¿Qué pasa con la ruta de los datos si al proveedor lo compra un comprador de fuera de la UE?** Una promesa de residencia hoy no es una promesa para dentro de tres años.

Un proveedor que responde cuatro de seis y nombra abiertamente las otras dos resulta más creíble que uno que responde las seis con total seguridad.

## Siguiente paso

Dibuja las cuatro capas del proveedor de copias de seguridad actual, pásale las seis preguntas y compáralo después con el mapa por artículos de [NIS2 y DORA](/es/docs/legal-nis2-dora). La residencia de los datos se trata en [Soberanía de los datos](/es/docs/legal-data-sovereignty), y la parte del coste, en [la factura real](/es/blog/nis2-the-real-bill).
