---
title: "Informes de incidentes: por etapas, firmados y verificables"
description: "Genera el aviso temprano, la notificación y el informe final de un incidente en JSON, STIX 2.1 o PDF, firmados y verificables, con los campos asignados a NIS2 y al RGPD."
category: Guides
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: es
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# Informes de incidentes

Un incidente declarado ([Respuesta a incidentes](/es/docs/incident-response)) produce tres informes por etapas para presentar ante un regulador. Los informes están previstos y todavía no están disponibles en las cuentas que aloja Rediacc. Rediacc genera los documentos a partir de las pruebas. Decidir si un incidente es significativo o notificable sigue siendo criterio del cliente, y cada informe lo dice. Rediacc no presenta nada en nombre del cliente.

## Etapas

Cada etapa conserva las secciones de la anterior.

| Etapa | Plazo | Añade |
|---|---|---|
| Aviso temprano | 24 horas tras tener conocimiento | Cabecera, línea de tiempo, indicadores de compromiso, sospecha de acción maliciosa e impacto transfronterizo |
| Notificación | 72 horas tras tener conocimiento | Evaluación inicial, impacto en los datos y técnicas ATT&CK |
| Final | Un mes natural después de la notificación | Causa raíz y medidas de mitigación |

El informe final sigue a una notificación, así que genera primero la notificación. Cada hecho indica cómo se conoce: observado en las pruebas, introducido por el cliente o inferido. Un hecho inferido lleva una confianza y un motivo. La evaluación, las categorías de datos, los Estados miembros, la causa sospechada, las acciones adoptadas, el punto de contacto y las técnicas se introducen en la página del incidente antes de generar.

## Generar un informe

Donde los informes estén disponibles, se generan así:

1. Abre la página del incidente y rellena los datos del cliente para la etapa.
2. Descarga la etapa en el formato necesario, o ejecuta:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` solo se aplica con `--stage` y por defecto es `json`. El archivo se nombra según el id del informe.

| Formato | Uso |
|---|---|
| JSON | La forma canónica y verificable |
| STIX 2.1 | Un paquete de indicadores para herramientas de inteligencia de amenazas |
| PDF | Un documento legible con el aviso legal, un código QR y el hash del informe en cada pie de página |

Los informes PDF están disponibles en todos los idiomas del sitio web.

## Verificar un informe

Cada informe está firmado, de modo que cualquier cambio posterior a la firma se detecta. Hay tres comprobaciones:

- **Página de verificación.** El código QR del PDF abre `/account/verify/report/<id>`. La comprobación se ejecuta en el navegador y no se sube nada. Un archivo JSON se comprueba por completo. Un PDF solo se puede cotejar con el hash de su informe, así que verifica el JSON del que procede.
- **CLI.** Para un informe JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  El comando termina con `1` cuando el contenido o la firma no coinciden.
- **Sello de pruebas.** Dentro de cada informe, el resultado de **Verificar las pruebas** para la ventana.

## Mapa de campos

Los campos del informe se asignan al art. 23(4) de NIS2 y al art. 33(3) del RGPD, de modo que el contenido pasa de un régimen a otro sin volver a escribirlo. La plantilla DORA de incidentes graves (Reglamento de Ejecución (UE) 2025/302, anexo I) es un conjunto de informes propio, con campos numerados propios, y no se deriva de las fases de NIS2. Por ejemplo, el momento de tener conocimiento se asigna al art. 23(4)(a) de NIS2 y al art. 33(1) del RGPD, y la cronología al art. 23(4)(d) y al art. 33(3)(a). Un campo sin equivalente en un régimen explica por qué.

## Lo que un informe no afirma

- Los registros de flujos prueban el volumen y el destino, no el contenido.
- Decidir si el incidente es significativo o notificable es criterio del cliente.

## Relacionado

- [Respuesta a incidentes](/es/docs/incident-response)
- [Análisis forense](/es/docs/forensics)
- [Respuesta a incidentes de seguridad](/es/docs/security-incident-response)
