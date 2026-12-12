import type { GameStateView } from '@shared/stateTypes';
import { el } from './dom';
import { HOW_TO_PLAY } from './MainMenu';
import { colorCss } from './profile';

export interface RoomPanelCallbacks {
  onStart(): void;
  onResume(): void;
  onSettings(): void;
  onLeave(): void;
}

function playerList(state: GameStateView, localId: string, detail: (id: string) => string): HTMLElement {
  const items: HTMLElement[] = [];
  state.players.forEach((p, id) => {
    const dot = el('span', { className: 'dot' });
    dot.style.background = colorCss(p.colorIndex);
    const tags = [id === state.hostId ? 'host' : '', id === localId ? 'you' : '', p.connected ? '' : 'reconnecting…']
      .filter(Boolean)
      .join(', ');
    items.push(
      el('li', {}, [
        dot,
        el('span', { textContent: p.name }),
        el('span', { className: 'muted', textContent: [tags, detail(id)].filter(Boolean).join(' · ') }),
      ]),
    );
  });
  return el('ul', { className: 'players' }, items);
}

/** Before a dive: room code, crew list, start button. */
export class LobbyPanel {
  readonly root: HTMLElement;
  private readonly code = el('div', { className: 'code' });
  private readonly kind = el('p', { className: 'hint' });
  private readonly list = el('div');
  private readonly startButton: HTMLButtonElement;
  private readonly waiting = el('p', { className: 'hint' });
  private readonly status = el('p', { className: 'status' });
  private roomId = '';

  constructor(callbacks: RoomPanelCallbacks) {
    this.startButton = el('button', { className: 'play', textContent: 'Start the dive', onclick: () => callbacks.onStart() });
    const copy = el('button', {
      className: 'small',
      textContent: 'Copy',
      onclick: () => {
        void navigator.clipboard?.writeText(this.roomId).then(
          () => (copy.textContent = 'Copied'),
          () => (copy.textContent = 'Select it manually'),
        );
      },
    });
    this.root = el('div', { className: 'panel', id: 'lobby-panel', hidden: true }, [
      el('h1', { textContent: 'The raft' }),
      el('p', { className: 'subtitle', textContent: 'Share this code so friends can join:' }),
      el('div', { className: 'inline' }, [this.code, copy]),
      this.kind,
      el('h2', { textContent: 'Crew' }),
      this.list,
      this.startButton,
      this.waiting,
      this.status,
      el('div', { className: 'button-row' }, [
        el('button', { className: 'secondary', textContent: 'Walk around', onclick: () => callbacks.onResume() }),
        el('button', { className: 'secondary', textContent: 'Settings', onclick: () => callbacks.onSettings() }),
        el('button', { className: 'secondary', textContent: 'Leave', onclick: () => callbacks.onLeave() }),
      ]),
      el('h2', { textContent: 'How to play' }),
      el('ul', { className: 'how' }, HOW_TO_PLAY.map((line) => el('li', { textContent: line }))),
    ]);
  }

  update(state: GameStateView, localId: string, roomId: string, isPrivate: boolean | null): void {
    this.roomId = roomId;
    this.code.textContent = roomId;
    this.kind.textContent =
      isPrivate === null ? '' : isPrivate ? 'Private room: only people with the code can join.' : 'Public room: anyone can find it in the list.';
    this.list.replaceChildren(playerList(state, localId, () => ''));
    const isHost = state.hostId === localId;
    this.startButton.hidden = !isHost;
    this.waiting.textContent = isHost ? 'You’re the host. Start when your crew is ready (up to 6).' : 'Waiting for the host to start…';
  }

  setStatus(text: string): void {
    this.status.textContent = text;
  }
}

/** Esc during a dive. */
export class PauseMenu {
  readonly root: HTMLElement;
  private readonly status = el('p', { className: 'status' });

  constructor(callbacks: RoomPanelCallbacks) {
    this.root = el('div', { className: 'panel', id: 'pause-menu', hidden: true }, [
      el('h1', { textContent: 'Paused' }),
      el('p', { className: 'subtitle', textContent: 'The dive continues for your crew while you’re here.' }),
      el('button', { className: 'play', textContent: 'Resume', onclick: () => callbacks.onResume() }),
      this.status,
      el('div', { className: 'button-row' }, [
        el('button', { className: 'secondary', textContent: 'Settings', onclick: () => callbacks.onSettings() }),
        el('button', { className: 'secondary', textContent: 'Leave the dive', onclick: () => callbacks.onLeave() }),
      ]),
    ]);
  }

  setStatus(text: string): void {
    this.status.textContent = text;
  }
}

const OUTCOME_TEXT: Record<string, [string, string]> = {
  escaped: ['You escaped!', 'The raft cast off with the haul.'],
  tide: ['The tide came in', 'Only the haul on the raft with someone aboard was kept.'],
  lost: ['The dark took everyone', 'The haul is lost to the deep.'],
};

/** After a dive. */
export class ResultsPanel {
  readonly root: HTMLElement;
  private readonly title = el('h1');
  private readonly subtitle = el('p', { className: 'subtitle' });
  private readonly haul = el('div', { className: 'haul' });
  private readonly list = el('div');
  private readonly againButton: HTMLButtonElement;
  private readonly waiting = el('p', { className: 'hint' });

  constructor(callbacks: RoomPanelCallbacks) {
    this.againButton = el('button', { className: 'play', textContent: 'Dive again', onclick: () => callbacks.onStart() });
    this.root = el('div', { className: 'panel', id: 'results-panel', hidden: true }, [
      this.title,
      this.subtitle,
      this.haul,
      el('h2', { textContent: 'Relics delivered' }),
      this.list,
      this.againButton,
      this.waiting,
      el('div', { className: 'button-row' }, [
        el('button', { className: 'secondary', textContent: 'Settings', onclick: () => callbacks.onSettings() }),
        el('button', { className: 'secondary', textContent: 'Leave', onclick: () => callbacks.onLeave() }),
      ]),
    ]);
  }

  update(state: GameStateView, localId: string): void {
    const [title, subtitle] = OUTCOME_TEXT[state.outcome] ?? ['Dive over', ''];
    this.title.textContent = title;
    this.subtitle.textContent = subtitle;
    this.haul.textContent = `Haul: ${state.haul}  ·  ${state.relicsDelivered} relic${state.relicsDelivered === 1 ? '' : 's'}`;
    this.list.replaceChildren(playerList(state, localId, (id) => `${state.players.get(id)?.delivered ?? 0} delivered`));
    const isHost = state.hostId === localId;
    this.againButton.hidden = !isHost;
    this.waiting.textContent = isHost ? '' : 'Waiting for the host to start the next dive…';
  }
}
