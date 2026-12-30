// Imprime (o guarda en PDF) solo una parte de la página: se copia a un iframe con los estilos de la
// aplicación, sin menú lateral ni cabecera. Lo usa el botón Imprimir del bloque «Selector de registro».
// Los elementos con la clase `no-print` no salen en la impresión.

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)
}

export function printArea(element: Element, title: string) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' })
  document.body.appendChild(frame)

  const frameDocument = frame.contentDocument
  if (!frameDocument) {
    frame.remove()
    return
  }

  // En desarrollo el CSS va en <style>; en producción, en ficheros (<link>): se copian los dos.
  const styles = [...document.querySelectorAll('style')].map(style => style.textContent ?? '').join('\n')
  const styleLinks = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
    .map(link => `<link rel="stylesheet" href="${escapeHtml(link.href)}">`)
    .join('\n')

  const content = element.cloneNode(true) as Element
  content.querySelectorAll('.no-print').forEach(node => node.remove())

  frameDocument.open()
  frameDocument.write(`<!doctype html>
    <html lang="es" class="light">
      <head>
        <meta charset="utf-8">
        <base href="${escapeHtml(window.location.origin)}/">
        <title>${escapeHtml(title)}</title>
        ${styleLinks}
        <style>${styles}</style>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          /* Se copian los estilos de toda la aplicación, también las reglas de impresión de otras páginas
             (la de /informe oculta todo lo que no es su informe): aquí todo lo copiado se ve. */
          body, body * { visibility: visible !important; }
          html, body { margin: 0; padding: 0; background: #fff; color: #111; overflow: visible; }
          .print-block { break-inside: avoid; page-break-inside: avoid; }
          /* En papel no hay scroll: lo que no cabe se recortaría. Tablas como en el informe anterior:
             letra pequeña, celdas estrechas y cabeceras que pueden partirse en dos líneas. */
          .overflow-x-auto, .overflow-auto { overflow: visible !important; }
          table { width: 100% !important; font-size: 8pt !important; table-layout: auto; }
          th, td { padding: 4pt !important; }
          th { white-space: normal !important; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        </style>
      </head>
      <body>${content.outerHTML}</body>
    </html>`)
  frameDocument.close()

  window.setTimeout(() => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    window.setTimeout(() => frame.remove(), 1000)
  }, 500)
}
