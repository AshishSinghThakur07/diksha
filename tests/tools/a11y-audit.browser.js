// tests/tools/a11y-audit.browser.js
// A dependency-free accessibility audit to paste into a browser console / run through the in-app browser's JavaScript tool.
// It returns a list of findings for the CURRENT page (empty list = nothing found). It is NOT a replacement for axe-core or a
// manual screen-reader pass — it checks the mechanical basics we can verify without a download:
//
//   • every form control has an accessible name        • every button / link has an accessible name
//   • images have alternative text                     • aria-labelledby / aria-describedby / for= point at real ids
//   • ids are unique                                   • exactly one h1; headings do not skip levels
//   • main landmark exists; dialogs are named + modal  • no positive tabindex
//   • text contrast (WCAG AA 4.5:1, 3:1 for large text), computed from the rendered colours
//
// Usage:  copy the whole file into the console, then read the returned object, or `JSON.stringify(auditPage())`.

/* global document, getComputedStyle, NodeFilter, location */

(() => {
  const findings = [];
  const add = (rule, el, detail) => findings.push({ rule, el: describe(el), detail });

  const describe = (el) => {
    if (!el || !el.tagName) return String(el);
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/).slice(0, 2).join('.')}` : '';
    const text = (el.innerText || el.value || '').trim().slice(0, 30);
    return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`;
  };

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };

  const textOf = (id) => {
    const el = document.getElementById(id);
    return el ? (el.innerText || el.textContent || '').trim() : '';
  };

  const accessibleName = (el) => {
    const labelledby = el.getAttribute('aria-labelledby');
    if (labelledby) {
      const t = labelledby.split(/\s+/).map(textOf).join(' ').trim();
      if (t) return t;
    }
    const aria = (el.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    if (el.labels && el.labels.length) {
      const t = [...el.labels].map((l) => l.innerText.trim()).join(' ').trim();
      if (t) return t;
    }
    const title = (el.getAttribute('title') || '').trim();
    if (title) return title;
    if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(el.type) && el.value) return el.value;
    const text = (el.innerText || el.textContent || '').trim();
    if (text) return text;
    const img = el.querySelector('img[alt]');
    if (img && img.alt.trim()) return img.alt.trim();
    return '';
  };

  // ── names ──
  document.querySelectorAll('input:not([type=hidden]), select, textarea').forEach((el) => {
    if (!visible(el)) return;
    if (!accessibleName(el)) add('control-name', el, 'form control has no accessible name');
  });
  document.querySelectorAll('button, [role=button]').forEach((el) => {
    if (!visible(el)) return;
    if (!accessibleName(el)) add('button-name', el, 'button has no accessible name');
  });
  document.querySelectorAll('a[href]').forEach((el) => {
    if (!visible(el)) return;
    if (!accessibleName(el)) add('link-name', el, 'link has no accessible name');
  });
  document.querySelectorAll('img').forEach((el) => {
    if (!el.hasAttribute('alt')) add('img-alt', el, 'image has no alt attribute');
  });
  document.querySelectorAll('[role=progressbar]').forEach((el) => {
    if (!accessibleName(el)) add('progressbar-name', el, 'progressbar has no accessible name');
    if (!el.hasAttribute('aria-valuenow')) add('progressbar-value', el, 'progressbar has no aria-valuenow');
  });
  document.querySelectorAll('[role=switch]').forEach((el) => {
    if (!accessibleName(el)) add('switch-name', el, 'switch has no accessible name');
    if (!el.hasAttribute('aria-checked')) add('switch-state', el, 'switch has no aria-checked');
  });

  // ── references and ids ──
  const seen = new Map();
  document.querySelectorAll('[id]').forEach((el) => {
    seen.set(el.id, (seen.get(el.id) || 0) + 1);
  });
  seen.forEach((n, id) => {
    if (n > 1) add('duplicate-id', document.getElementById(id), `id "${id}" used ${n} times`);
  });
  ['aria-labelledby', 'aria-describedby', 'aria-controls'].forEach((attr) => {
    document.querySelectorAll(`[${attr}]`).forEach((el) => {
      el.getAttribute(attr).split(/\s+/).filter(Boolean).forEach((id) => {
        if (!document.getElementById(id)) add('aria-ref', el, `${attr} points at missing id "${id}"`);
      });
    });
  });

  // ── structure ──
  const h1s = [...document.querySelectorAll('h1')].filter(visible);
  if (h1s.length !== 1) add('h1-count', document.body, `expected exactly one visible h1, found ${h1s.length}`);
  let last = 0;
  [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible).forEach((h) => {
    const level = Number(h.tagName[1]);
    if (last && level > last + 1) add('heading-skip', h, `jumps from h${last} to h${level}`);
    last = level;
  });
  if (!document.querySelector('main, [role=main]')) add('landmark-main', document.body, 'no main landmark');
  document.querySelectorAll('[tabindex]').forEach((el) => {
    if (Number(el.getAttribute('tabindex')) > 0) add('tabindex', el, 'positive tabindex');
  });
  document.querySelectorAll('[role=dialog], [role=alertdialog]').forEach((el) => {
    if (!accessibleName(el)) add('dialog-name', el, 'dialog has no accessible name');
    if (el.getAttribute('aria-modal') !== 'true') add('dialog-modal', el, 'dialog is not aria-modal');
  });
  document.querySelectorAll('table').forEach((el) => {
    if (!visible(el)) return;
    if (!accessibleName(el) && !el.querySelector('caption')) add('table-name', el, 'table has no accessible name');
    if (!el.querySelector('th')) add('table-headers', el, 'table has no header cells');
  });

  // ── contrast ──
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x));
    return { r, g, b, a };
  };
  const over = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  });
  const backgroundOf = (el) => {
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.push(n);
    for (const n of chain.reverse()) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) bg = over(c, bg);
    }
    return bg;
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [hi, lo] = lum(a) > lum(b) ? [a, b] : [b, a];
    return (lum(hi) + 0.05) / (lum(lo) + 0.05);
  };
  const hasImageBackground = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (getComputedStyle(n).backgroundImage !== 'none') return true;
    }
    return false;
  };
  const checked = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || checked.has(el) || !node.textContent.trim() || !visible(el)) continue;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    if (el.closest('.sr-only, [aria-hidden=true]')) continue; // not exposed to assistive technology
    if (hasImageBackground(el)) continue; // gradients / images cannot be measured here: check by eye
    checked.add(el);
    const s = getComputedStyle(el);
    const fg = parse(s.color);
    if (!fg) continue;
    const bg = backgroundOf(el);
    const text = over(fg, bg);
    const size = parseFloat(s.fontSize);
    const bold = parseInt(s.fontWeight, 10) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    const min = large ? 3 : 4.5;
    const r = ratio(text, bg);
    const disabled = el.closest('[disabled], [aria-disabled=true]');
    if (r < min && !disabled) add('contrast', el, `${r.toFixed(2)}:1 (needs ${min}:1) — ${s.color} on rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`);
  }

  return { url: location.pathname, count: findings.length, findings: findings.slice(0, 40) };
})();
