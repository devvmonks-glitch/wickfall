import { el } from './dom';

/** Shows benchmark output with a copy button for pasting into docs/test-devices.md. */
export class BenchmarkResults {
  readonly root: HTMLElement;
  private readonly text = el('textarea', { readOnly: true, rows: 18 });
  private readonly copyButton: HTMLButtonElement;

  constructor(onClose: () => void) {
    this.copyButton = el('button', { className: 'play', textContent: 'Copy results', onclick: () => void this.copy() });
    this.root = el('div', { className: 'panel', id: 'benchmark-results', hidden: true }, [
      el('h1', { textContent: 'Benchmark results' }),
      el('p', { className: 'hint', textContent: 'Paste these into docs/test-devices.md under the device you tested.' }),
      this.text,
      el('div', { className: 'button-row' }, [
        this.copyButton,
        el('button', {
          className: 'secondary',
          textContent: 'Close',
          onclick: () => {
            this.root.hidden = true;
            onClose();
          },
        }),
      ]),
    ]);
  }

  show(markdown: string): void {
    this.text.value = markdown;
    this.copyButton.textContent = 'Copy results';
    this.root.hidden = false;
  }

  private async copy(): Promise<void> {
    try {
      // Clipboard API needs a secure context (https or localhost); a LAN IP over http isn't one.
      await navigator.clipboard.writeText(this.text.value);
    } catch {
      this.text.select();
      document.execCommand('copy');
    }
    this.copyButton.textContent = 'Copied';
  }
}
