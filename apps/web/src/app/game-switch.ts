import { Injectable, signal } from '@angular/core';

export type GameId = 'zoo' | 'castle';

const KEY = 'sprachzoo.game';

/**
 * Which game is on screen. The two games share only the learner (the answer
 * log); each keeps its own save and time. The last one played opens next time.
 */
@Injectable({ providedIn: 'root' })
export class GameSwitch {
  readonly current = signal<GameId>(read());

  go(id: GameId): void {
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // Private mode: the choice just isn't remembered.
    }
    this.current.set(id);
  }
}

function read(): GameId {
  try {
    return localStorage.getItem(KEY) === 'castle' ? 'castle' : 'zoo';
  } catch {
    return 'zoo';
  }
}
