// Minimal DOM double for camp.js UI tests. Not imported by playable source.

function parseAttrs(source) {
  const attrs = {};
  const re = /([:@\w-]+)(?:="([^"]*)")?/g;
  let match;
  while ((match = re.exec(source))) attrs[match[1]] = match[2] ?? '';
  return attrs;
}

function datasetFrom(attrs) {
  const dataset = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (!key.startsWith('data-')) continue;
    const name = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
    dataset[name] = value;
  }
  return dataset;
}

function stubContext() {
  return {
    imageSmoothingEnabled: false,
    fillStyle: '',
    fillRect() {},
    drawImage() {},
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
  };
}

function makeNode(tag, attrs, html, root) {
  const dataset = datasetFrom(attrs);
  const node = {
    tagName: String(tag).toUpperCase(),
    attrs,
    dataset,
    disabled: Object.hasOwn(attrs, 'disabled'),
    hidden: Object.hasOwn(attrs, 'hidden'),
    innerHTML: html,
    textContent: html.replace(/<[^>]+>/g, ''),
    className: attrs.class ?? '',
    scrollTop: 0,
    scrollLeft: 0,
    offsetLeft: 0,
    offsetWidth: 80,
    clientWidth: 320,
    isConnected: true,
    getAttribute(name) {
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        return dataset[key] ?? null;
      }
      return attrs[name] ?? null;
    },
    querySelector(selector) {
      return root.querySelector(selector);
    },
    querySelectorAll(selector) {
      return root.querySelectorAll(selector);
    },
    closest(selector) {
      if (selector === '[data-cp]' && dataset.cp != null) return node;
      return null;
    },
    getContext() {
      return stubContext();
    },
    click() {
      root.dispatch('click', {
        target: node,
      });
    },
  };
  return node;
}

export function createCampRoot() {
  const listeners = { click: [] };
  const root = {
    hidden: true,
    innerHTML: '',
    classList: {
      values: new Set(),
      add(name) { this.values.add(name); },
    },
    addEventListener(type, handler) {
      (listeners[type] ??= []).push(handler);
    },
    removeEventListener(type, handler) {
      listeners[type] = (listeners[type] ?? []).filter((entry) => entry !== handler);
    },
    contains() { return true; },
    replaceChildren() { root.innerHTML = ''; },
    dispatch(type, event) {
      for (const handler of [...(listeners[type] ?? [])]) handler(event);
    },
    querySelector(selector) {
      return root.querySelectorAll(selector)[0] ?? null;
    },
    querySelectorAll(selector) {
      const html = root.innerHTML;
      const nodes = [];
      if (selector === '.cp-body' && html.includes('cp-body')) {
        nodes.push(makeNode('div', { class: 'cp-body' }, '', root));
      } else if (selector === '.cp-pick' && html.includes('cp-pick')) {
        nodes.push(makeNode('div', { class: 'cp-pick' }, '', root));
      } else if (selector === '.cp-active' && html.includes('cp-active')) {
        nodes.push(makeNode('button', { class: 'cp-active' }, '', root));
      } else if (selector === '[data-clock]') {
        for (const match of html.matchAll(/data-clock="([^"]+)"/g)) {
          nodes.push(makeNode('span', { 'data-clock': match[1] }, '', root));
        }
      } else if (selector === 'canvas[data-unit]') {
        for (const match of html.matchAll(/<canvas\b([^>]*data-unit="[^"]+"[^>]*)>/g)) {
          nodes.push(makeNode('canvas', parseAttrs(match[1]), '', root));
        }
      } else if (selector === 'canvas[data-scene]') {
        for (const match of html.matchAll(/<canvas\b([^>]*data-scene="[^"]+"[^>]*)>/g)) {
          nodes.push(makeNode('canvas', parseAttrs(match[1]), '', root));
        }
      } else if (selector.startsWith('[data-cp="') && selector.endsWith('"]')) {
        const act = selector.slice(10, -2);
        const button = root.buttons().find((entry) => entry.dataset.cp === act);
        if (button) nodes.push(button);
      }
      return nodes;
    },
    buttons() {
      const html = root.innerHTML;
      const nodes = [];
      for (const match of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
        nodes.push(makeNode('button', parseAttrs(match[1]), match[2], root));
      }
      return nodes;
    },
    button(act) {
      return root.buttons().find((entry) => entry.dataset.cp === act) ?? null;
    },
    text() {
      return root.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    },
  };
  return root;
}

export function createMemoryLocalStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  return {
    data,
    writes,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      writes.push([key, String(value)]);
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}
