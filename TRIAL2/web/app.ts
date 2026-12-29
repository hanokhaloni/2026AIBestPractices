import * as api from './api.js';
import { clearToken, currentToken, finishSignIn, startSignIn } from './auth.js';

const STATUS_TEXT = {
  pending: 'Waiting for the client',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
};

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- keeps the many lookups below readable
const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element as T;
};

const message = byId('message');
const projectSelect = byId<HTMLSelectElement>('project');
const statusSelect = byId<HTMLSelectElement>('status');
const recordForm = byId<HTMLFormElement>('record');
const newButton = byId<HTMLButtonElement>('new');
const list = byId<HTMLOListElement>('decisions');
const moreButton = byId<HTMLButtonElement>('more');
const cardTemplate = byId<HTMLTemplateElement>('card');

let projects: api.Project[] = [];
let nextCursor: string | null = null;
let requestId = crypto.randomUUID();
// Counts list requests, so a slow old answer cannot replace a newer one.
let listVersion = 0;

const currentProject = (): api.Project | undefined =>
  projects.find(({ id }) => id === projectSelect.value);

/** Runs a user action: one at a time per button, with any failure shown in plain words. */
async function run(work: () => Promise<void>, button?: HTMLButtonElement | null): Promise<void> {
  message.hidden = true;
  if (button) button.disabled = true;
  try {
    await work();
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'Something went wrong.';
    message.hidden = false;
    message.scrollIntoView({ block: 'nearest' });
    if (error instanceof api.SignedOutError) showSignedIn(false);
  } finally {
    if (button) button.disabled = false;
  }
}

function showSignedIn(signedIn: boolean): void {
  byId('welcome').hidden = signedIn;
  byId('workspace').hidden = !signedIn;
  byId('sign-out').hidden = !signedIn;
}

async function loadProjects(): Promise<void> {
  const selected = projectSelect.value;
  projects = (await api.listProjects()).items;
  projectSelect.replaceChildren(
    ...projects.map(({ id, name, pendingCount }) => {
      const label = pendingCount ? `${name} (${pendingCount} waiting)` : name;
      return new Option(label, id, false, id === selected);
    }),
  );
  if (projects.length === 0) {
    throw new Error('You are not a member of any project yet. Ask a project lead to add you.');
  }
}

async function loadDecisions(more = false): Promise<void> {
  const project = currentProject();
  if (!project) return;
  const version = ++listVersion;
  const page = await api.listDecisions(project.id, statusSelect.value, more ? nextCursor : null);
  if (version !== listVersion) return;
  const cards = page.items.map((decision) => renderCard(decision, project));
  if (more) list.append(...cards);
  else list.replaceChildren(...cards);
  nextCursor = page.nextCursor;
  moreButton.hidden = !nextCursor;
  byId('empty').hidden = list.childElementCount > 0;
  newButton.hidden = project.role !== 'lead' || !recordForm.hidden;
}

const refresh = async (): Promise<void> => {
  await loadProjects();
  await loadDecisions();
};

function renderCard(decision: api.Decision, project: api.Project): Node {
  const card = cardTemplate.content.cloneNode(true) as DocumentFragment;
  // textContent, never innerHTML: decision text is written by users.
  const fill = (name: string, value: string | null): HTMLElement => {
    const element = card.querySelector<HTMLElement>(`[data-${name}]`);
    if (!element) throw new Error(`Missing card part: ${name}`);
    element.textContent = value;
    element.hidden = !value;
    return element;
  };
  fill('title', decision.title);
  fill('detail', decision.detail);
  fill('impact', decision.impact);
  fill('status', STATUS_TEXT[decision.status]).dataset['value'] = decision.status;
  fill(
    'recorded',
    `Decided ${day(`${decision.decidedOn}T00:00`)}. ` +
      `Recorded by ${decision.recordedByName}, ${day(decision.recordedAt)}.`,
  );
  fill(
    'responded',
    decision.respondedAt &&
      `${STATUS_TEXT[decision.status]} by ${decision.respondedByName}, ${day(decision.respondedAt)}.`,
  );
  fill('reason', decision.responseReason);

  const form = card.querySelector<HTMLFormElement>('[data-respond]');
  if (form && project.role === 'client' && decision.status === 'pending') {
    form.hidden = false;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const button = event.submitter as HTMLButtonElement;
      const reason = form.querySelector('input')?.value.trim();
      void run(async () => {
        await api.respond(project.id, decision.id, {
          answer: button.value,
          ...(reason ? { reason } : {}),
        });
        await refresh();
      }, button);
    });
  }
  return card;
}

const day = (value: string): string =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' });

function showRecordForm(visible: boolean): void {
  recordForm.hidden = !visible;
  newButton.hidden = visible || currentProject()?.role !== 'lead';
  if (visible) recordForm.querySelector('input')?.focus();
}

byId('sign-in').addEventListener('click', (event) => {
  void run(startSignIn, event.currentTarget as HTMLButtonElement);
});
byId('sign-out').addEventListener('click', () => {
  clearToken();
  location.assign('/');
});
projectSelect.addEventListener('change', () => {
  showRecordForm(false);
  void run(loadDecisions);
});
statusSelect.addEventListener('change', () => void run(loadDecisions));
moreButton.addEventListener('click', () => void run(() => loadDecisions(true), moreButton));
newButton.addEventListener('click', () => showRecordForm(true));
byId('cancel').addEventListener('click', () => showRecordForm(false));
recordForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const project = currentProject();
  if (!project) return;
  void run(async () => {
    const body = Object.fromEntries(new FormData(recordForm));
    // The id changes only after success, so pressing again after a failure cannot record twice.
    await api.recordDecision(project.id, body, requestId);
    requestId = crypto.randomUUID();
    recordForm.reset();
    showRecordForm(false);
    await refresh();
  }, event.submitter as HTMLButtonElement);
});

void run(async () => {
  showSignedIn(false);
  await finishSignIn();
  if (!currentToken()) return;
  showSignedIn(true);
  await refresh();
});
