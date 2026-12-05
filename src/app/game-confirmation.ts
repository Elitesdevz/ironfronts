import { bindWindowDrag } from '../ui/window-drag';

export function showGameConfirmation(title: string, message: string, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ifg-command-dialog';
    const heading = document.createElement('h2');
    heading.textContent = title;
    const copy = document.createElement('p');
    copy.textContent = message;
    const actions = document.createElement('div');
    actions.className = 'ifg-command-dialog__actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.textContent = 'Confirm';
    confirm.className = 'is-primary';
    const abort = () => finish(false);
    const finish = (answer: boolean): void => {
      signal.removeEventListener('abort', abort);
      dialog.close();
      dialog.remove();
      resolve(answer);
    };
    cancel.addEventListener('click', () => finish(false));
    confirm.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(false); });
    actions.append(cancel, confirm);
    dialog.append(heading, copy, actions);
    bindWindowDrag(dialog, heading);
    document.body.append(dialog);
    signal.addEventListener('abort', abort, { once: true });
    dialog.showModal();
  });
}
