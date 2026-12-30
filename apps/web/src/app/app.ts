import { Component, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { CastleComponent } from './castle/castle.component';
import { GameSwitch } from './game-switch';
import { RestoreDialogComponent } from './restore-dialog.component';
import { ZooShellComponent } from './zoo-shell.component';

/**
 * The app: the zoo or the castle, whichever was played last. They share
 * only the learner; switching keeps each exactly as it was.
 */
@Component({
  selector: 'app-root',
  imports: [CastleComponent, RestoreDialogComponent, ZooShellComponent],
  template: `
    @if (switcher.current() === 'castle') {
      <app-castle />
    } @else {
      <app-zoo />
    }
    <app-restore-dialog />
    @if (updateReady()) {
      <div class="update-banner" role="status">
        A new version is ready: it starts the next time you open the app.
        <button type="button" class="link" (click)="updateReady.set(false)">OK</button>
      </div>
    }
  `,
})
export class App {
  readonly switcher = inject(GameSwitch);
  readonly updateReady = signal(false);

  constructor() {
    // The installed app updates in the background; the new version starts on the next launch.
    const updates = inject(SwUpdate);
    if (updates.isEnabled) {
      updates.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY') this.updateReady.set(true);
      });
    }
  }
}
