import { PLAYER_COLORS, sanitizeName, type RoomListing } from '@shared/protocol';
import { el } from './dom';
import { colorCss, loadProfile, saveProfile, type Profile } from './profile';

export interface MainMenuCallbacks {
  onQuickPlay(): void;
  onCreate(isPrivate: boolean): void;
  onJoinCode(code: string): void;
  onSettings(): void;
  listRooms(): Promise<RoomListing[]>;
}

export const HOW_TO_PLAY = [
  'Your lantern burns oil. If it runs dry, you collapse.',
  'Find golden relics in the dark and carry them back to the raft. Further out = more valuable.',
  'Hold F beside a teammate to share your flame. It revives collapsed friends.',
  'Drink oil cans with E. The raft’s brazier slowly refills you.',
  'Glooms keep away from well-fed lanterns. Run low on oil and they charge. They grow bolder as the tide nears.',
  'Ring the bell on the raft (E) once everyone standing is aboard to escape with the haul — before the tide comes in.',
];

export class MainMenu {
  readonly root: HTMLElement;
  private readonly status = el('p', { className: 'status' });
  private readonly nameInput = el('input', { type: 'text', maxLength: 16, placeholder: 'Your name', className: 'text' });
  private readonly codeInput = el('input', { type: 'text', maxLength: 32, placeholder: 'Room code', className: 'text' });
  private readonly privateBox = el('input', { type: 'checkbox' });
  private readonly swatches: HTMLButtonElement[] = [];
  private readonly roomList = el('div', { className: 'room-list' });
  private readonly buttons: HTMLButtonElement[] = [];
  private profile: Profile = loadProfile();
  private refreshTimer = 0;

  constructor(private readonly callbacks: MainMenuCallbacks) {
    this.nameInput.value = this.profile.name;
    this.nameInput.oninput = () => {
      this.profile.name = this.nameInput.value;
      saveProfile({ ...this.profile, name: sanitizeName(this.nameInput.value) });
    };
    const swatchRow = el('div', { className: 'swatches' });
    PLAYER_COLORS.forEach((_, i) => {
      const swatch = el('button', {
        className: 'swatch',
        title: 'Lantern color',
        onclick: () => {
          this.profile.colorIndex = i;
          saveProfile(this.getProfile());
          this.syncSwatches();
        },
      });
      swatch.style.background = colorCss(i);
      swatch.setAttribute('aria-label', `Color ${i + 1}`);
      this.swatches.push(swatch);
      swatchRow.append(swatch);
    });
    this.syncSwatches();

    const quick = this.button('Quick play', 'play', () => this.callbacks.onQuickPlay());
    const create = this.button('Create room', 'secondary', () => this.callbacks.onCreate(this.privateBox.checked));
    const join = this.button('Join', 'secondary', () => {
      const code = this.codeInput.value.trim();
      if (code) this.callbacks.onJoinCode(code);
      else this.setStatus('Type a room code first.', true);
    });
    this.codeInput.onkeydown = (e) => {
      if (e.key === 'Enter') join.click();
    };
    const refresh = this.button('Refresh', 'small', () => void this.refreshRooms());

    this.root = el('div', { className: 'panel menu', id: 'main-menu' }, [
      el('h1', { textContent: 'WICKFALL' }),
      el('p', { className: 'subtitle', textContent: 'Share the light. Bring back the relics. Don’t let the dark take you.' }),
      el('div', { className: 'row' }, [el('label', { textContent: 'Name' }), this.nameInput]),
      el('div', { className: 'row' }, [el('label', { textContent: 'Lantern' }), swatchRow]),
      quick,
      this.status,
      el('h2', { textContent: 'Play with friends' }),
      el('div', { className: 'inline' }, [create, el('label', { className: 'check' }, [this.privateBox, ' Private (code only)'])]),
      el('div', { className: 'inline' }, [this.codeInput, join]),
      el('h2', {}, ['Public rooms ', refresh]),
      this.roomList,
      el('h2', { textContent: 'How to play' }),
      el('ul', { className: 'how' }, HOW_TO_PLAY.map((line) => el('li', { textContent: line }))),
      el('p', { className: 'hint', textContent: 'WASD move · Shift sprint · Space jump · E interact · F share flame · Arrow keys turn · Esc pause' }),
      this.button('Settings', 'secondary', () => this.callbacks.onSettings()),
    ]);
  }

  getProfile(): Profile {
    return { name: sanitizeName(this.nameInput.value), colorIndex: this.profile.colorIndex };
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    window.clearInterval(this.refreshTimer);
    if (visible) {
      void this.refreshRooms();
      this.refreshTimer = window.setInterval(() => void this.refreshRooms(), 5000);
    }
  }

  setStatus(text: string, isError = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('error', isError);
  }

  setBusy(busy: boolean): void {
    for (const b of this.buttons) b.disabled = busy;
  }

  private async refreshRooms(): Promise<void> {
    try {
      const rooms = await this.callbacks.listRooms();
      this.roomList.replaceChildren(
        ...(rooms.length === 0
          ? [el('p', { className: 'hint', textContent: 'No public rooms right now. Create one!' })]
          : rooms.map((r) =>
              el('div', { className: 'room' }, [
                el('span', { textContent: `${r.metadata?.hostName || 'Someone'}’s crew` }),
                el('span', { className: 'muted', textContent: `${r.clients}/${r.maxClients} · ${r.metadata?.phase === 'run' ? 'diving' : 'in lobby'}` }),
                this.button('Join', 'small', () => this.callbacks.onJoinCode(r.roomId)),
              ]),
            )),
      );
    } catch {
      this.roomList.replaceChildren(el('p', { className: 'hint', textContent: 'Can’t reach the game server.' }));
    }
  }

  private syncSwatches(): void {
    this.swatches.forEach((s, i) => s.classList.toggle('active', i === this.profile.colorIndex));
  }

  private button(text: string, className: string, onclick: () => void): HTMLButtonElement {
    const b = el('button', { className, textContent: text, onclick });
    this.buttons.push(b);
    return b;
  }
}
