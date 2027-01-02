import { Component, computed, inject } from '@angular/core';
import { conceptLabel } from '../presentation';
import { TrainingComponent } from '../training';
import { CastleService } from './castle.service';
import { CastleInfoComponent } from './castle-guide.component';
import { pct } from './castle-text';

/** The German tab: weakest words, words known from the zoo, grammar. */
@Component({
  selector: 'app-castle-german',
  imports: [CastleInfoComponent, TrainingComponent],
  template: `
    @if (castle.state()) {
      <div class="card">
        <h2>Your German <app-castle-info id="german" /></h2>
        <p class="row">
          <button type="button" class="primary" (click)="castle.practice()">Practice</button>
          <button type="button" (click)="castle.tileTest()">Tile test</button>
        </p>
        <p class="muted">Weakest words, as shown in the castle:</p>
        @for (w of weakWords(); track w.id) {
          <div class="row bar-row">
            <span class="w">{{ w.name }}</span><span class="bar"
              ><i [style.width.%]="w.m * 100"></i></span
            ><span class="muted">{{ pctOf(w.m) }}</span>
          </div>
        } @empty {
          <p class="muted">None yet: a tile test shows where you stand.</p>
        }
        @if (fromZoo().length > 0) {
          <p class="muted">Known from the zoo, not yet shown here:</p>
          <p>
            @for (w of fromZoo(); track w.id) {
              <span class="tag zoo">{{ w.name }}</span>
            }
          </p>
          <p class="row">
            <button type="button" class="small" (click)="proveZoo()">
              Prove it ({{ fromZoo().length }} words)
            </button>
          </p>
        }
      </div>
      <div class="card">
        <h2>Free training <app-castle-info id="training" /></h2>
        <app-training [tutor]="castle.core.tutor" (train)="castle.train($event)" />
      </div>
      <div class="card">
        <h2>Grammar <span class="muted">(castle / shared)</span></h2>
        @for (g of grammar(); track g.concept) {
          <div class="row bar-row">
            <span class="w">{{ g.label }}</span>
            <span class="bar"><i [style.width.%]="g.proven * 100"></i></span>
            <span class="muted">{{ pctOf(g.proven) }} / {{ pctOf(g.shared) }}</span>
          </div>
        }
      </div>
    }
  `,
})
export class CastleGermanComponent {
  readonly castle = inject(CastleService);
  readonly pctOf = pct;

  private readonly words = computed(() => {
    this.castle.learnerVersion();
    if (!this.castle.state()) return [];
    const core = this.castle.core;
    return this.castle.theme.items
      .words()
      .map((w) => ({ id: w.id, name: w.lemma, ...core.wordStatus(w.id) }));
  });

  readonly weakWords = computed(() =>
    this.words()
      .filter((w) => w.proven > 0)
      .sort((a, b) => a.proven - b.proven)
      .slice(0, 5)
      .map((w) => ({ id: w.id, name: w.name, m: w.proven })),
  );

  readonly fromZoo = computed(() => {
    this.castle.learnerVersion();
    if (!this.castle.state()) return [];
    const unproven = new Set(this.castle.core.unproven(this.words().map((w) => w.id)));
    return this.words()
      .filter((w) => unproven.has(w.id))
      .slice(0, 12);
  });

  readonly grammar = computed(() => {
    this.castle.learnerVersion();
    if (!this.castle.state()) return [];
    const tutor = this.castle.core.tutor;
    const concepts = [...new Set(this.castle.theme.pack.drills.map((d) => d.concept))];
    return concepts.map((concept) => ({
      concept,
      label: conceptLabel(concept, this.castle.theme),
      proven: tutor.provenGrammarSkill(concept),
      shared: tutor.grammarSkill(concept),
    }));
  });

  proveZoo(): void {
    void this.castle.prove(
      this.fromZoo().map((w) => w.id),
      'words from the zoo',
    );
  }
}
