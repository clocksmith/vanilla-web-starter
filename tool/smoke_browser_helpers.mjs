/**
 * Installed in every page as window.__starterSmoke. It must stay self-contained: it is sent to
 * the browser as text, so it cannot use anything declared outside its own body.
 */
export function pageHelpers() {
  const norm = (text) => (text ?? '').replace(/\s+/g, ' ').trim();

  const isVisible = (el) => {
    if (!el.isConnected || el.getClientRects().length === 0) return false;
    if (typeof el.checkVisibility === 'function')
      return el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true });
    return getComputedStyle(el).visibility !== 'hidden';
  };

  const describe = (el) => {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const role = roleOf(el);
    const name = norm(nameOf(el)).slice(0, 60);
    return `<${tag}${id}>${role ? ` role=${role}` : ''}${name ? ` "${name}"` : ''}`;
  };

  const INPUT_ROLES = {
    button: 'button',
    submit: 'button',
    reset: 'button',
    image: 'button',
    checkbox: 'checkbox',
    radio: 'radio',
    range: 'slider',
    number: 'spinbutton',
    search: 'searchbox',
  };
  const TAG_ROLES = {
    button: 'button',
    summary: 'button',
    textarea: 'textbox',
    option: 'option',
    h1: 'heading',
    h2: 'heading',
    h3: 'heading',
    h4: 'heading',
    h5: 'heading',
    h6: 'heading',
    ul: 'list',
    ol: 'list',
    li: 'listitem',
    nav: 'navigation',
    main: 'main',
    header: 'banner',
    footer: 'contentinfo',
    aside: 'complementary',
    form: 'form',
    section: 'region',
    article: 'article',
    dialog: 'dialog',
    table: 'table',
    tr: 'row',
    td: 'cell',
    th: 'columnheader',
    progress: 'progressbar',
    output: 'status',
    fieldset: 'group',
    hr: 'separator',
    p: 'paragraph',
  };

  function roleOf(el) {
    const explicit = norm(el.getAttribute('role')).split(' ')[0];
    if (explicit) return explicit;
    const tag = el.tagName.toLowerCase();
    if (tag === 'a' || tag === 'area') return el.hasAttribute('href') ? 'link' : null;
    if (tag === 'img') return el.getAttribute('alt') === '' ? 'presentation' : 'img';
    if (tag === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (tag === 'input') {
      const type = (el.getAttribute('type') ?? 'text').toLowerCase();
      if (type === 'hidden') return null;
      if (INPUT_ROLES[type]) return INPUT_ROLES[type];
      return el.hasAttribute('list') ? 'combobox' : 'textbox';
    }
    return TAG_ROLES[tag] ?? null;
  }

  function nameOf(el) {
    const labelledBy = norm(el.getAttribute('aria-labelledby'));
    if (labelledBy) {
      const text = labelledBy
        .split(' ')
        .map((id) => norm(el.ownerDocument.getElementById(id)?.textContent))
        .filter(Boolean)
        .join(' ');
      if (text) return text;
    }
    const ariaLabel = norm(el.getAttribute('aria-label'));
    if (ariaLabel) return ariaLabel;
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') {
      const labels = [...(el.labels ?? [])].map((label) => norm(label.textContent)).filter(Boolean);
      if (labels.length > 0) return labels.join(' ');
      const type = (el.getAttribute('type') ?? '').toLowerCase();
      if (['button', 'submit', 'reset'].includes(type) && el.value) return norm(el.value);
      return norm(
        el.getAttribute('alt') ?? el.getAttribute('placeholder') ?? el.getAttribute('title'),
      );
    }
    if (tag === 'img') return norm(el.getAttribute('alt') ?? el.getAttribute('title'));
    if (tag === 'fieldset') {
      const legend = norm(el.querySelector('legend')?.textContent);
      if (legend) return legend;
    }
    if (tag === 'table') {
      const caption = norm(el.querySelector('caption')?.textContent);
      if (caption) return caption;
    }
    return norm(el.textContent) || norm(el.getAttribute('title'));
  }

  /** target: a CSS selector string, or { role, name?, exact?, nameSource?, nameFlags? }. */
  function findAll(target) {
    if (typeof target === 'string') return [...document.querySelectorAll(target)].filter(isVisible);
    const matchName = (el) => {
      if (target.nameSource !== undefined)
        return new RegExp(target.nameSource, target.nameFlags).test(nameOf(el));
      if (target.name === undefined) return true;
      const wanted = norm(target.name);
      return target.exact === false ? nameOf(el).includes(wanted) : nameOf(el) === wanted;
    };
    return [...document.querySelectorAll('*')].filter(
      (el) => roleOf(el) === target.role && isVisible(el) && matchName(el),
    );
  }

  /** Where to click the first match, or why it cannot be clicked yet. */
  function locate(target) {
    const el = findAll(target)[0];
    if (!el) return { found: false };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    const blocked =
      el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true'
        ? 'it is disabled'
        : !hit
          ? 'its centre is outside the viewport'
          : el.contains(hit) || hit.contains(el)
            ? null
            : `it is covered by ${describe(hit)}`;
    return { found: true, x, y, blocked, description: describe(el) };
  }

  function focus(target) {
    const el = findAll(target)[0];
    if (!el) return { found: false };
    el.focus();
    return { found: true, focused: deepActive() === el, description: describe(el) };
  }

  function deepActive() {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active && active !== document.body && active !== document.documentElement
      ? active
      : null;
  }

  // Tab order. Radio buttons that share a name are one stop, as in the browser.
  const ids = new WeakMap();
  let nextId = 1;
  const stopId = (el) => {
    if (el.tagName === 'INPUT' && el.type === 'radio' && el.name) return `radio:${el.name}`;
    if (!ids.has(el)) ids.set(el, `stop:${nextId++}`);
    return ids.get(el);
  };

  /** Visible elements a person should be able to reach with Tab, in document order. */
  function tabStops() {
    const modals = [...document.querySelectorAll('dialog[open], [aria-modal="true"]')].filter(
      (el) => isVisible(el) && (el.tagName !== 'DIALOG' || el.matches(':modal')),
    );
    const scope = modals.at(-1) ?? document;
    const seen = new Set();
    const stops = [];
    for (const el of scope.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]',
    )) {
      if (el.tabIndex < 0 || el.matches(':disabled') || el.closest('[inert]') || !isVisible(el))
        continue;
      const id = stopId(el);
      if (seen.has(id)) continue;
      seen.add(id);
      stops.push({ id, description: describe(el) });
    }
    return stops;
  }

  function activeStop() {
    const el = deepActive();
    return el ? { id: stopId(el), description: describe(el) } : null;
  }

  function overflow(viewportWidth) {
    const pageWidth = document.documentElement.scrollWidth;
    if (pageWidth <= viewportWidth) return null;
    const widest = [...document.body.querySelectorAll('*')]
      .filter((el) => isVisible(el) && el.getBoundingClientRect().right > viewportWidth + 0.5)
      .slice(-3)
      .map((el) => `${describe(el)} ends at ${Math.round(el.getBoundingClientRect().right)}px`);
    return { pageWidth, widest };
  }

  const hasContent = () =>
    norm(document.body?.innerText ?? document.body?.textContent).length > 0 ||
    Boolean(document.body?.querySelector('canvas, svg, img, video, input, button'));

  const editable = () => {
    const el = deepActive();
    if (!el) return null;
    const isField =
      el.isContentEditable ||
      el.tagName === 'TEXTAREA' ||
      (el.tagName === 'INPUT' &&
        ['textbox', 'searchbox', 'spinbutton', 'combobox'].includes(roleOf(el)) &&
        !el.readOnly);
    return { isField: Boolean(isField) && !el.matches(':disabled'), description: describe(el) };
  };

  return {
    roleOf,
    nameOf,
    findAll,
    locate,
    focus,
    tabStops,
    activeStop,
    overflow,
    hasContent,
    editable,
    describe,
  };
}
