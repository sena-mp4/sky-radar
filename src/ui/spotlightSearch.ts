/**
 * Keyboard-navigable Spotlight Search modal (`Ctrl+K` or `/`).
 * Searches all 76+ catalog destinations, NASA NEOs, live satellites, and 10 Earth landmarks.
 * Strictly DOM createElement + textContent (zero innerHTML, zero inline style=).
 */

export interface SpotlightItem {
  id: string;
  name: string;
  category: string;
  subtitle: string;
  kind: 'body' | 'satellite' | 'landmark';
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function fuzzyScore(query: string, item: SpotlightItem): number {
  const q = query.toLowerCase();
  const name = item.name.toLowerCase();
  const sub = `${item.category} ${item.subtitle}`.toLowerCase();
  if (name === q) return 1000;
  if (name.startsWith(q)) return 600 - name.length;
  const idx = name.indexOf(q);
  if (idx >= 0) return 400 - idx;
  if (sub.includes(q)) return 180;
  // Subsequence fuzzy match
  let qi = 0;
  for (let i = 0; i < name.length && qi < q.length; i++) {
    if (name[i] === q[qi]) qi++;
  }
  return qi === q.length ? 80 - (name.length - q.length) : 0;
}

export class SpotlightSearchModal {
  public readonly element: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly onSelect: (item: SpotlightItem) => void;
  private readonly onClose: () => void;

  private items: SpotlightItem[] = [];
  private results: SpotlightItem[] = [];
  private selectedIdx = 0;
  private open = false;

  constructor(onSelect: (item: SpotlightItem) => void, onClose: () => void) {
    this.onSelect = onSelect;
    this.onClose = onClose;

    this.element = el('div', 'spotlight-backdrop');
    this.element.hidden = true;
    this.element.setAttribute('role', 'dialog');
    this.element.setAttribute('aria-label', 'Spotlight Search');
    this.element.addEventListener('click', (e) => {
      if (e.target === this.element) this.onClose();
    });

    const card = el('div', 'spotlight-card');

    const inputRow = el('div', 'spotlight-input-row');
    this.input = document.createElement('input');
    this.input.type = 'search';
    this.input.className = 'spotlight-input';
    this.input.placeholder = 'Search worlds, Mars/Moon landmarks, comets, galaxies, ISS…';
    this.input.setAttribute('aria-label', 'Search Sky Radar destinations');
    this.input.addEventListener('input', () => {
      this.selectedIdx = 0;
      this.renderResults();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.results.length > 0) {
          this.selectedIdx = (this.selectedIdx + 1) % this.results.length;
          this.renderSelection();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.results.length > 0) {
          this.selectedIdx = (this.selectedIdx - 1 + this.results.length) % this.results.length;
          this.renderSelection();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const picked = this.results[this.selectedIdx];
        if (picked) {
          this.setOpen(false);
          this.onSelect(picked);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.onClose();
      }
    });

    const escTag = el('span', 'spotlight-kbd', 'ESC');
    inputRow.append(this.input, escTag);

    this.list = el('div', 'spotlight-list');
    card.append(inputRow, this.list);
    this.element.append(card);
  }

  public setItems(items: SpotlightItem[]): void {
    this.items = items;
    if (this.open) this.renderResults();
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(open: boolean): void {
    this.open = open;
    this.element.hidden = !open;
    if (open) {
      this.input.value = '';
      this.selectedIdx = 0;
      this.renderResults();
      window.setTimeout(() => this.input.focus(), 0);
    } else {
      this.input.blur();
    }
  }

  private renderResults(): void {
    const q = this.input.value.trim();
    if (!q) {
      const featured = this.items.filter(
        (i) =>
          i.id === 'earth' ||
          i.id === 'iss' ||
          i.id === 'lm-olympus-mons' ||
          i.id === 'comet-halley' ||
          i.id === 'trappist-1' ||
          i.id === 'saturn' ||
          i.id === 'sgr-a' ||
          i.id === 'andromeda-m31' ||
          i.id === 'sombrero-m104' ||
          i.id === 'whirlpool-m51' ||
          i.id === 'orion-nebula' ||
          i.id === 'lm-rio',
      );
      this.results = featured.length > 0 ? featured : this.items.slice(0, 12);
    } else {
      this.results = this.items
        .map((item) => ({ item, score: fuzzyScore(q, item) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 24)
        .map((x) => x.item);
    }

    this.list.textContent = '';
    if (this.results.length === 0) {
      this.list.append(el('div', 'spotlight-empty', 'No matching destinations.'));
      return;
    }

    for (let i = 0; i < this.results.length; i++) {
      const item = this.results[i];
      const row = el('button', 'spotlight-row');
      row.classList.toggle('active', i === this.selectedIdx);
      const left = el('span', 'spotlight-name', item.name);
      const right = el('span', 'spotlight-meta', `${item.category} · ${item.subtitle}`);
      row.append(left, right);
      row.addEventListener('click', () => {
        this.setOpen(false);
        this.onSelect(item);
      });
      this.list.append(row);
    }
  }

  private renderSelection(): void {
    const rows = this.list.querySelectorAll('.spotlight-row');
    rows.forEach((node, idx) => {
      node.classList.toggle('active', idx === this.selectedIdx);
      if (idx === this.selectedIdx && node instanceof HTMLElement) {
        node.scrollIntoView({ block: 'nearest' });
      }
    });
  }
}
