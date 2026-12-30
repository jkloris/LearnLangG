import { Component, computed, inject } from '@angular/core';
import { CASTLE_GAME, UNTAGGED_GAME } from '@sprachzoo/core';
import { SaveFiles } from './save-files.service';

const NAMES: Readonly<Record<string, string>> = {
  [UNTAGGED_GAME]: 'the zoo',
  [CASTLE_GAME]: 'the castle',
};

/** Asks what to restore from a backup: everything, or (under "More options") one game. */
@Component({
  selector: 'app-restore-dialog',
  template: `
    @if (files.pending(); as p) {
      <div class="overlay">
        <div class="dialog" role="dialog" aria-modal="true" aria-label="Restore a backup">
          <h2>Restore {{ p.name }}?</h2>
          <p class="muted">Saved {{ when() }} · {{ p.backup.answers.length }} answers</p>
          @if (p.backup.format === 1) {
            <p>
              This older backup holds only the zoo. Your zoo and its learning history are replaced;
              your castle stays as it is.
            </p>
          } @else {
            <p>
              Your zoo, your castle and your whole learning history are replaced by the backup’s.
            </p>
          }
          <div class="toolbar">
            <button type="button" class="primary" (click)="files.restore({ kind: 'all' })">
              {{ p.backup.format === 1 ? 'Restore the zoo' : 'Restore everything' }}
            </button>
            <button type="button" (click)="files.pending.set(undefined)">Cancel</button>
          </div>
          @if (p.backup.format === 2 && p.games.length > 0) {
            <details class="more-options">
              <summary>More options</summary>
              <p class="muted small">
                Restore one game only: its save and the answers given in it. The other game and its
                answers stay as they are now.
              </p>
              <div class="toolbar">
                @for (g of p.games; track g) {
                  <button type="button" (click)="files.restore({ kind: 'game', game: g })">
                    Only {{ name(g) }}
                  </button>
                }
              </div>
            </details>
          }
        </div>
      </div>
    }
  `,
})
export class RestoreDialogComponent {
  readonly files = inject(SaveFiles);
  readonly when = computed(() => {
    const p = this.files.pending();
    return p ? new Date(p.backup.createdAt).toLocaleString() : '';
  });

  name(g: string): string {
    return NAMES[g] ?? g;
  }
}
