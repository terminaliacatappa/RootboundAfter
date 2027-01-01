// RA-04K recovery overlay and banner. Player-facing copy only.

function stamp(el, tokens) {
  if (!el || !tokens) return;
  el.dataset.generation = String(tokens.generation ?? '');
  el.dataset.rev = String(tokens.rev ?? '');
}

function readTokens(el) {
  if (!el?.dataset) return null;
  const generation = Number(el.dataset.generation);
  const rev = Number(el.dataset.rev);
  if (!Number.isFinite(generation) || !Number.isFinite(rev)) return null;
  return { generation, rev };
}

export function createRecoveryView({
  root,
  document: doc = globalThis.document,
  tokens = () => null,
} = {}) {
  if (!root) throw new TypeError('recovery root is required');
  const documentRef = doc ?? root.ownerDocument;
  let handlers = {};
  let closed = false;
  let last = null;

  root.classList.add('ra-recovery');
  root.hidden = true;
  root.setAttribute('role', 'status');

  function clear() {
    root.replaceChildren();
    root.hidden = true;
    root.dataset.mode = '';
    root.dataset.surface = 'hidden';
  }

  function render(record) {
    if (closed) return;
    last = record;
    // Camp and combat already show the ordinary route and battle prompts.
    if (!record || record.surface === 'hidden' || (record.surface === 'banner' && !record.controls.length)) {
      clear();
      return;
    }
    root.hidden = false;
    root.dataset.mode = record.mode;
    root.dataset.surface = record.surface;
    root.replaceChildren();

    const panel = documentRef.createElement('div');
    panel.className = record.surface === 'overlay' ? 'ra-recovery-panel' : 'ra-recovery-banner';

    const title = documentRef.createElement('strong');
    title.className = 'ra-recovery-title';
    title.textContent = record.title;
    panel.appendChild(title);

    const body = documentRef.createElement('p');
    body.className = 'ra-recovery-body';
    body.textContent = record.body;
    panel.appendChild(body);

    const actions = documentRef.createElement('div');
    actions.className = 'ra-recovery-actions';
    const stampTokens = tokens() ?? null;
    for (const control of record.controls ?? []) {
      const button = documentRef.createElement('button');
      button.type = 'button';
      button.className = 'ra-recovery-btn';
      button.dataset.recoveryAction = control.id;
      button.textContent = control.label;
      stamp(button, stampTokens);
      button.addEventListener('click', () => {
        if (root.contains(button)) handlers.onAction?.(control.id, readTokens(button));
      });
      actions.appendChild(button);
    }
    if (actions.childNodes.length) panel.appendChild(actions);
    root.appendChild(panel);
  }

  function destroy() {
    closed = true;
    handlers = {};
    last = null;
    clear();
    root.classList.remove('ra-recovery');
  }

  return {
    render,
    destroy,
    setHandlers(next) { handlers = next ?? {}; },
    getRecord: () => last,
    getRoot: () => root,
  };
}

export function createRecordingRecoveryView() {
  const renders = [];
  let handlers = {};
  let last = null;
  return {
    renders,
    render(record) {
      last = record;
      renders.push(record);
    },
    destroy() { last = null; },
    setHandlers(next) { handlers = next ?? {}; },
    click(actionId, control) { handlers.onAction?.(actionId, control); },
    getRecord: () => last,
  };
}
