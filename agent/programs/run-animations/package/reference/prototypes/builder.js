// REFERENCE ONLY. The bench console enforces Trusted Types (innerHTML throws), so the prototypes
// were injected with this tiny markup-to-DOM builder. Real code should render through the app's framework.
window.__rfpBuild = function build(markup) {
  const SVG = 'http://www.w3.org/2000/svg';
  const frag = document.createDocumentFragment();
  const stack = [{ el: frag, svg: false }];
  const re = /<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(markup))) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) { if (m[5].trim()) top.el.appendChild(document.createTextNode(m[5].replace(/\s+/g, ' '))); continue; }
    if (m[1]) { stack.pop(); continue; }
    const tag = m[2], isSvg = top.svg || tag === 'svg';
    const el = isSvg ? document.createElementNS(SVG, tag) : document.createElement(tag);
    const ar = /([\w:-]+)="([^"]*)"/g; let a;
    while ((a = ar.exec(m[3]))) { if (a[1] === 'style') el.style.cssText = a[2]; else el.setAttribute(a[1], a[2]); }
    top.el.appendChild(el);
    if (!m[4]) stack.push({ el, svg: isSvg });
  }
  return frag;
};
