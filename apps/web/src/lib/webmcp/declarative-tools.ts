import type { DeclarativeToolDefinition } from './schemas';

const ROOT_ID = 'petshop-webmcp-declarative-tools';

function appendField(form: HTMLFormElement, field: DeclarativeToolDefinition['fields'][number]) {
  if (field.type === 'select') {
    const input = document.createElement('select');
    input.name = field.name;
    input.setAttribute('aria-label', field.label);
    if (field.required) input.required = true;

    for (const option of field.options ?? []) {
      const optionElement = document.createElement('option');
      optionElement.value = option;
      optionElement.textContent = option;
      input.append(optionElement);
    }

    form.append(input);
    return;
  }

  const input = document.createElement('input');
  input.name = field.name;
  input.type = field.type ?? 'text';
  input.setAttribute('aria-label', field.label);
  if (field.required) input.required = true;
  if (field.maxLength) input.maxLength = field.maxLength;
  form.append(input);
}

function navigateToToolResult(definition: DeclarativeToolDefinition, form: HTMLFormElement) {
  const params = new URLSearchParams();
  for (const field of definition.fields) {
    const value = new FormData(form).get(field.name);
    if (typeof value === 'string' && value.trim()) params.set(field.name, value.trim());
  }

  const query = params.toString();
  window.location.assign(`${definition.route}${query ? `?${query}` : ''}`);
}

export function unregisterDeclarativeTools() {
  document.getElementById(ROOT_ID)?.remove();
}

export function registerDeclarativeTools(definitions: DeclarativeToolDefinition[]) {
  unregisterDeclarativeTools();

  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.setAttribute('aria-hidden', 'true');
  root.style.position = 'absolute';
  root.style.width = '1px';
  root.style.height = '1px';
  root.style.overflow = 'hidden';
  root.style.clipPath = 'inset(50%)';

  for (const definition of definitions) {
    const form = document.createElement('form');
    form.method = 'get';
    form.action = definition.route;
    form.setAttribute('toolname', definition.name);
    form.setAttribute('tooldescription', definition.description);
    form.dataset.webmcpTool = definition.name;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      navigateToToolResult(definition, form);
    });

    for (const field of definition.fields) appendField(form, field);
    root.append(form);
  }

  document.body.append(root);
  return () => unregisterDeclarativeTools();
}
