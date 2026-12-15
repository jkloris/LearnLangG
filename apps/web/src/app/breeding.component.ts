import { Component, computed, inject, signal, type OnDestroy } from '@angular/core';
import {
  cageOf,
  capacityOf,
  carried,
  cellsOf,
  itemId,
  letterBase,
  letterText,
  lifeStage,
  lookKey,
  moveTargets,
  partnerOf,
  phenotype,
  recordRoutine,
  saleValue,
  type ActionResult,
  type AgentInstance,
  type BreedingPack,
  type GameState,
  type GradeResult,
  type HusbandryOrder,
  type HusbandryRequest,
  type SentenceBuilderExercise,
} from '@sprachzoo/core';
import { FocusDirective } from './focus.directive';
import { GameService } from './game.service';
import { ERROR_LABELS, formatCost } from './presentation';
import { TileBuilderComponent } from './tile-builder.component';
import { varietyCanvas, varietyColors, varietyKey } from './variety-sprite';
import { ZooActions } from './zoo-actions.service';

interface Bird {
  readonly a: AgentInstance;
  readonly name: string;
  readonly sex: string;
  readonly young: boolean;
  /** The look in German: "grün · roter Kopf · gescheckt". */
  readonly look: string;
  readonly img: string | undefined;
  readonly cage: number | undefined;
  readonly partner: string | undefined;
  /** Hidden genes, as the stud book names them ("das Blau-Gen"). */
  readonly carries: readonly string[];
  readonly parents: string | undefined;
}

interface Active {
  readonly order: HusbandryOrder;
  readonly exercise: SentenceBuilderExercise;
  readonly timeLimitMs: number;
}

interface Outcome {
  readonly grade: GradeResult;
  readonly message: string;
  readonly tone: 'good' | 'bad' | 'info';
}

/**
 * Breeding colour varieties in one home: pick birds, then say in German what
 * the keepers should do (pair them in a breeding cage, take them out, move one,
 * enter a chick in the stud book, send one to a zoo that wrote, work out the
 * odds for a lucky egg). Each task has several phrasings that rotate; learnt
 * ones step aside. Time waits while this is open.
 */
@Component({
  selector: 'app-breeding',
  imports: [FocusDirective, TileBuilderComponent],
  template: `
    @if (view(); as v) {
      <div class="head">
        <h2>
          <span class="de">Zucht · Gehege {{ v.number }}</span>
          <small class="muted">Breeding</small>
        </h2>
        <span class="stat" title="Colour varieties bred so far / possible"
          >🎨 {{ v.seen }} / {{ v.varieties }}</span
        >
        <span class="stat" title="Phrasings learnt (said twice without a mistake)"
          >💬 {{ v.learnt }} / {{ v.phrasings }}</span
        >
        <button type="button" class="link close" title="Back to the zoo" (click)="close()">
          ×
        </button>
      </div>

      @if (active(); as a) {
        <div class="task">
          <p class="prompt">
            Say in German: <strong>{{ a.order.instruction }}</strong>
          </p>
          @if (!outcome()) {
            <div class="timer"><div [style.width.%]="timeLeftPct()"></div></div>
          }
          <app-tile-builder
            [tiles]="a.exercise.prompt.tiles"
            [disabled]="!!outcome()"
            (changed)="placed.set($event)"
            (submit)="submit()"
          />
          @if (outcome(); as o) {
            <div class="feedback" [class]="o.grade.verdict">
              <strong [class]="o.tone">{{ o.message }}</strong>
              @if (o.grade.verdict !== 'correct') {
                <span>
                  Correct: <span class="de">{{ o.grade.expected }}</span></span
                >
              }
              <ul>
                @for (e of o.grade.errors; track $index) {
                  <li>
                    {{ label(e.code) }}
                    @if (e.actual && e.expected) {
                      : <s class="de">{{ e.actual }}</s> →
                      <span class="de">{{ e.expected }}</span>
                    }
                  </li>
                }
              </ul>
              <button type="button" appFocus (click)="endTask()">Continue</button>
            </div>
          } @else {
            <div class="toolbar">
              <button type="button" (click)="submit()" [disabled]="placed().length === 0">
                Tell the keepers
              </button>
              <button type="button" class="link" (click)="endTask()">cancel</button>
            </div>
          }
        </div>
      } @else {
        @if (message(); as m) {
          <p class="note" [class]="m.tone">{{ m.text }}</p>
        }
        <div class="cols">
          <div class="birds">
            <h3>
              Vögel <small class="muted">{{ v.birds.length }} / {{ v.capacity }}</small>
            </h3>
            <ul>
              @for (b of v.birds; track b.a.uid) {
                <li>
                  <button
                    type="button"
                    class="bird"
                    [class.on]="selected().includes(b.a.uid)"
                    (click)="toggle(b.a.uid)"
                  >
                    @if (b.img) {
                      <img [src]="b.img" alt="" [class.young]="b.young" />
                    }
                    <span class="who">
                      <strong>{{ b.name }}</strong> {{ b.sex }}
                      @if (b.young) {
                        <small class="tag">Küken</small>
                      }
                      @if (b.a.unrecorded) {
                        <small class="tag warn" title="Not in the stud book yet">neu</small>
                      }
                      @if (b.cage !== undefined) {
                        <small class="tag cage" title="In a breeding cage"
                          >Käfig {{ b.cage + 1 }}{{ b.partner ? ' · ' + b.partner : '' }}</small
                        >
                      }
                      @if (b.a.lucky) {
                        <small class="tag" title="Lucky egg: chicks tonight">🍀</small>
                      }
                      <br />
                      <span class="de look">{{ b.look }}</span>
                      @if (b.carries.length > 0) {
                        <br /><small class="de muted">trägt {{ b.carries.join(', ') }}</small>
                      }
                      @if (b.parents) {
                        <br /><small class="de muted">Eltern: {{ b.parents }}</small>
                      }
                    </span>
                  </button>
                </li>
              }
            </ul>
          </div>

          <div class="side">
            <h3>Aufgaben <small class="muted">tasks</small></h3>
            @if (selectedBirds().length === 0) {
              <p class="muted">
                Pick one bird (move, stud book, send away, take out of the cage) or a female and a
                male (breeding cage).
              </p>
            }
            <div class="choices column">
              @for (t of tasks(); track t.label) {
                <button type="button" class="command" (click)="start(t.request)">
                  {{ t.label }}
                </button>
              }
            </div>
            @if (moving()) {
              <p class="muted">Where to?</p>
              <div class="choices">
                @for (h of v.targets; track h.uid) {
                  <button type="button" (click)="startMove(h.uid)">Gehege {{ h.number }}</button>
                } @empty {
                  <span class="muted">No other enclosure has room for a parrot.</span>
                }
              </div>
            }
            @for (t of v.chicks; track t.uid) {
              <button type="button" class="command" (click)="start({ task: 'record', uid: t.uid })">
                📖 Zuchtbuch: {{ t.name }} eintragen
              </button>
            }

            <h3>Zuchtkäfige <small class="muted">breeding cages</small></h3>
            <p class="muted">
              {{ v.cages }} in this enclosure. A pair in a cage has chicks far more often ({{
                v.cageChance
              }}
              a day instead of {{ v.naturalChance }}); more cages don’t make it likelier.
            </p>
            <button type="button" (click)="placeCage()">
              + Zuchtkäfig aufstellen ({{ v.cageCost }})
            </button>

            <h3>Zuchtbuch <small class="muted">stud book</small></h3>
            <p class="muted">
              @if (v.routine) {
                The keepers now enter new chicks themselves.
              } @else {
                {{ v.practice }} / {{ v.routineAfter }} perfect entries until the keepers enter
                chicks themselves.
              }
            </p>

            <h3>Briefe <small class="muted">letters</small></h3>
            @for (o of v.offers; track o.uid) {
              <div class="letter">
                <p class="de">{{ o.text }}</p>
                @if (showBase().includes(o.uid)) {
                  <p class="muted">{{ o.base }}</p>
                }
                <div class="toolbar">
                  <button
                    type="button"
                    [disabled]="selectedBirds().length !== 1"
                    title="Send the selected bird to this zoo"
                    (click)="sendTo(o.uid)"
                  >
                    Ausgewählten Vogel schicken
                  </button>
                  <button type="button" class="link" (click)="toggleBase(o.uid)">English</button>
                  <small class="muted">{{ o.days }}</small>
                </div>
              </div>
            } @empty {
              <p class="muted">No letters right now. Other zoos write now and then.</p>
            }
          </div>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .head h2 {
      margin: 0;
      display: flex;
      gap: 0.5rem;
      align-items: baseline;
    }
    .head .close {
      margin-left: auto;
      font-size: 1.4rem;
    }
    .stat {
      font-weight: 700;
    }
    .cols {
      display: grid;
      grid-template-columns: minmax(16rem, 1fr) minmax(16rem, 1fr);
      gap: 1rem;
      margin-top: 0.5rem;
    }
    @media (max-width: 760px) {
      .cols {
        grid-template-columns: 1fr;
      }
    }
    h3 {
      margin: 0.75rem 0 0.25rem;
      font-size: 1rem;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      max-height: 60vh;
      overflow: auto;
    }
    .bird {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      width: 100%;
      text-align: left;
    }
    .bird.on {
      outline: 3px solid var(--accent);
    }
    .bird img {
      width: 40px;
      height: 40px;
      image-rendering: pixelated;
      flex: none;
    }
    .bird img.young {
      width: 28px;
      height: 28px;
      margin: 6px;
    }
    .look {
      font-size: 0.9rem;
    }
    .tag {
      border-radius: 6px;
      padding: 0 0.3rem;
      background: #eee6d6;
      margin-left: 0.2rem;
    }
    .tag.warn {
      background: #ffe0a3;
    }
    .tag.cage {
      background: #dbe7ff;
    }
    .letter {
      border: 1px solid #d9cdb4;
      border-radius: 8px;
      padding: 0.4rem 0.6rem;
      margin-bottom: 0.4rem;
      background: #fffaf0;
    }
    .letter p {
      margin: 0 0 0.3rem;
    }
    .note.bad {
      color: #b03a2e;
    }
    .note.good {
      color: #2e7d32;
    }
    .task {
      margin-top: 0.5rem;
    }
  `,
})
export class BreedingComponent implements OnDestroy {
  readonly game = inject(GameService);
  private readonly actions = inject(ZooActions);

  readonly selected = signal<readonly string[]>([]);
  readonly moving = signal(false);
  readonly showBase = signal<readonly string[]>([]);
  readonly message = signal<{ text: string; tone: 'good' | 'bad' | 'info' } | undefined>(undefined);
  readonly active = signal<Active | undefined>(undefined);
  readonly placed = signal<readonly string[]>([]);
  readonly outcome = signal<Outcome | undefined>(undefined);
  readonly timeLeftPct = signal(100);
  /** Bumped when the parrot image has loaded (portraits are drawn from it). */
  private readonly imageReady = signal(0);
  private readonly portraits = new Map<string, string>();
  private image: HTMLImageElement | undefined;
  private started = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private submitting = false;

  /** The home's bred species and its pack. */
  private readonly setting = computed(() => {
    const state = this.game.state();
    const uid = this.game.breeding();
    const home = state?.structures.find((s) => s.uid === uid);
    if (!state || !home) return undefined;
    const resident = state.agents.find(
      (a) => a.homeUid === home.uid && this.game.core.breeding(a.defId) !== undefined,
    );
    const pack = resident ? this.game.core.breeding(resident.defId) : undefined;
    return pack ? { state, home, pack } : undefined;
  });

  readonly view = computed(() => {
    const s = this.setting();
    if (!s) return undefined;
    this.imageReady();
    const { state, home, pack } = s;
    const theme = this.game.theme;
    const birds = state.agents
      .filter((a) => a.homeUid === home.uid && a.defId === pack.species && a.name !== undefined)
      .map((a) => this.bird(pack, a));
    const day = Math.floor(state.tick / this.game.core.balance.dayTicks);
    const offers = state.breeding.offers
      .filter((o) => o.species === pack.species)
      .map((o) => ({
        uid: o.uid,
        text: letterText(theme, pack, o),
        base: letterBase(theme, pack, o),
        days:
          o.expiresDay - day <= 0
            ? 'last day'
            : `${o.expiresDay - day} day${o.expiresDay - day === 1 ? '' : 's'} left`,
      }));
    const first = birds[0]?.a;
    const cageDef = theme.furnishing(pack.cage);
    const pct = (p: number): string => `${Math.round(p * 100)} %`;
    return {
      number: homeNumber(state, home.uid),
      birds,
      capacity: capacityOf(theme, home),
      chicks: birds.filter((b) => b.a.unrecorded).map((b) => ({ uid: b.a.uid, name: b.name })),
      cages: home.items?.filter((i) => i.defId === pack.cage).length ?? 0,
      cageCost: cageDef ? formatCost(theme, cageDef.cost) : '',
      cageChance: pct(pack.cageChance),
      naturalChance: pct(pack.naturalChance),
      offers,
      targets: first
        ? moveTargets(state, theme, first).map((t) => ({
            uid: t.uid,
            number: homeNumber(state, t.uid),
          }))
        : [],
      seen: state.breeding.seen.filter((k) => k.startsWith(`${pack.species}/`)).length,
      varieties: varietyCount(pack),
      learnt: pack.phrasings.filter((p) => (state.breeding.phrasings[p.id] ?? 0) >= pack.master)
        .length,
      phrasings: pack.phrasings.length,
      routine: recordRoutine(state, pack),
      practice: Math.min(state.practice.record ?? 0, pack.routine),
      routineAfter: pack.routine,
    };
  });

  readonly selectedBirds = computed(() => {
    const v = this.view();
    const sel = this.selected();
    return v ? v.birds.filter((b) => sel.includes(b.a.uid)) : [];
  });

  /** What can be done with the selected birds. */
  readonly tasks = computed(() => {
    const s = this.setting();
    const sel = this.selectedBirds();
    if (!s) return [];
    const out: { label: string; request: HusbandryRequest }[] = [];
    const [x, y] = sel;
    if (sel.length === 2 && x && y) {
      out.push({
        label: `❤ Verpaaren: ${x.name} + ${y.name}`,
        request: { task: 'pair', a: x.a.uid, b: y.a.uid },
      });
    }
    if (sel.length === 1 && x) {
      if (x.cage !== undefined) {
        out.push({
          label: `↩ Aus dem Käfig: ${x.name}`,
          request: { task: 'unpair', uid: x.a.uid },
        });
        if (x.partner && !x.a.lucky) {
          out.push({
            label: `🍀 Chancen berechnen: ${x.name} + ${x.partner}`,
            request: { task: 'odds', uid: x.a.uid },
          });
        }
      }
      if (x.a.unrecorded) {
        out.push({ label: `📖 Eintragen: ${x.name}`, request: { task: 'record', uid: x.a.uid } });
      } else {
        const price = formatCost(this.game.theme, saleValue(s.state, this.game.theme, x.a));
        out.push({
          label: `✉ An einen Zoo verkaufen: ${x.name} (${price})`,
          request: { task: 'send', uid: x.a.uid },
        });
      }
    }
    return out;
  });

  constructor() {
    const pack = this.setting()?.pack;
    const def = pack ? this.game.theme.agent(pack.species) : undefined;
    const asset = def ? this.game.theme.pack.assets[def.sprite] : undefined;
    if (asset?.kind === 'image') {
      const img = new Image();
      img.onload = () => {
        this.image = img;
        this.imageReady.update((n) => n + 1);
      };
      img.src = asset.src;
    }
  }

  ngOnDestroy(): void {
    this.stop();
  }

  close(): void {
    this.stop();
    this.game.closeBreeding();
  }

  toggle(uid: string): void {
    this.message.set(undefined);
    this.selected.update((sel) =>
      sel.includes(uid) ? sel.filter((x) => x !== uid) : [...sel, uid].slice(-2),
    );
    this.moving.set(this.selected().length === 1);
  }

  toggleBase(uid: string): void {
    this.showBase.update((l) => (l.includes(uid) ? l.filter((x) => x !== uid) : [...l, uid]));
  }

  startMove(to: string): void {
    const [x] = this.selectedBirds();
    if (x) this.start({ task: 'move', uid: x.a.uid, to });
  }

  sendTo(offer: string): void {
    const [x] = this.selectedBirds();
    if (x) this.start({ task: 'send', uid: x.a.uid, offer });
  }

  /** A breeding cage on a free cell of the enclosure (with the usual placement quiz). */
  async placeCage(): Promise<void> {
    const s = this.setting();
    if (!s) return;
    const taken = new Set((s.home.items ?? []).map((i) => `${s.home.x + i.x},${s.home.y + i.y}`));
    const free = cellsOf(this.game.theme, s.home).find((c) => !taken.has(`${c.x},${c.y}`));
    if (!free) {
      this.message.set({ text: 'No free cell left in this enclosure.', tone: 'bad' });
      return;
    }
    await this.actions.furnish(s.home.uid, s.pack.cage, free.x, free.y);
  }

  /** Builds the sentence for a request, after checking it can be done at all. */
  start(request: HusbandryRequest): void {
    const s = this.setting();
    if (!s) return;
    const order = this.game.core.husbandryOrder(s.pack.species, request);
    if (!order) {
      this.message.set({
        text:
          request.task === 'odds'
            ? 'Nothing to work out for this pair: every chick shows the same here.'
            : 'There is no sentence for that right now.',
        tone: 'info',
      });
      return;
    }
    const error = this.game.core.check(order.action);
    if (error) {
      this.message.set({
        text:
          error === 'noMatch'
            ? 'Does this bird really fit? Read the letter again.'
            : `Can’t do that: ${this.game.errorText(error)}.`,
        tone: 'bad',
      });
      return;
    }
    const plan = this.game.core.planHusbandry(order);
    this.message.set(undefined);
    this.moving.set(false);
    this.active.set({ order, exercise: plan.exercise, timeLimitMs: plan.timeLimitMs });
    this.placed.set([]);
    this.outcome.set(undefined);
    this.submitting = false;
    this.started = performance.now();
    this.timeLeftPct.set(100);
    this.stop();
    this.timer = setInterval(() => {
      const left = 1 - (performance.now() - this.started) / plan.timeLimitMs;
      this.timeLeftPct.set(Math.max(0, left * 100));
      if (left <= 0) void this.submit();
    }, 100);
  }

  async submit(): Promise<void> {
    const a = this.active();
    if (!a || this.submitting || this.outcome()) return;
    this.submitting = true;
    this.stop();
    const { submission, action } = await this.game.giveHusbandry(
      a.order,
      a.exercise,
      this.placed(),
      performance.now() - this.started,
    );
    this.outcome.set({ grade: submission.grade, ...describe(submission.grade, action, this.game) });
  }

  endTask(): void {
    this.stop();
    const done = this.outcome()?.grade.severity !== 'major' && this.outcome() !== undefined;
    this.active.set(undefined);
    this.outcome.set(undefined);
    if (done) this.selected.set([]);
    this.moving.set(this.selected().length === 1);
  }

  label(code: GradeResult['errors'][number]['code']): string {
    return ERROR_LABELS[code];
  }

  private stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  private bird(pack: BreedingPack, a: AgentInstance): Bird {
    const state = this.setting()?.state;
    const theme = this.game.theme;
    const word = (id: string): string => {
      const item = theme.items.get(itemId(id));
      return item?.kind === 'word' ? item.lemma : id;
    };
    const look = a.genes ? phenotype(pack, a.genes) : {};
    const parts = [
      look.body ? word(look.body.word) : undefined,
      look.head ? `${headPhrase(word(look.head.word))} Kopf` : undefined,
      look.pattern ? word(look.pattern.word) : undefined,
    ].filter((p) => p !== undefined);
    const partner = state ? partnerOf(state, pack, a) : undefined;
    return {
      a,
      name: a.name ?? '?',
      sex: a.sex === 'm' ? '♂' : '♀',
      young: lifeStage(theme, a) === 'young',
      look: parts.join(' · '),
      img: this.portrait(pack, a),
      cage: state ? cageOf(state, pack, a) : undefined,
      partner: partner?.name,
      carries: a.genes
        ? carried(pack, a.genes)
            .filter((g) => g.carrier && !isShown(pack, a, g.carrier.allele))
            .map((g) => g.carrier?.phrase ?? '')
        : [],
      parents: a.parents ? `${a.parents[0]} & ${a.parents[1]}` : undefined,
    };
  }

  private portrait(pack: BreedingPack, a: AgentInstance): string | undefined {
    const colors = varietyColors(pack, a);
    if (!this.image || !colors) return undefined;
    const key = varietyKey(pack.species, colors);
    let url = this.portraits.get(key);
    if (url === undefined) {
      url = varietyCanvas(this.image, this.image.width, this.image.height, colors).toDataURL();
      this.portraits.set(key, url);
    }
    return url;
  }
}

/** "roter" for "ein roter Kopf" style lists: the adjective with -er (stem without final e). */
function headPhrase(adjective: string): string {
  return `${adjective.endsWith('e') ? adjective.slice(0, -1) : adjective}er`;
}

/** Whether a recessive allele already shows (both copies): then it's no hidden carrier. */
function isShown(pack: BreedingPack, a: AgentInstance, allele: string): boolean {
  const gene = pack.genes.find((g) => g.carrier?.allele === allele);
  const pair = gene && a.genes ? a.genes[gene.id] : undefined;
  return pair?.[0] === allele && pair[1] === allele;
}

/** A home's number among the homes of its kind (by building order), as the sentences count. */
function homeNumber(state: GameState, uid: string): number {
  const home = state.structures.find((s) => s.uid === uid);
  return state.structures.filter((s) => s.defId === home?.defId).findIndex((s) => s === home) + 1;
}

/** How many different looks the genes allow (mutations included). */
function varietyCount(pack: BreedingPack): number {
  let genomes: Record<string, [string, string]>[] = [{}];
  for (const gene of pack.genes) {
    genomes = genomes.flatMap((g) =>
      gene.alleles.flatMap((x) =>
        gene.alleles.map((y) => ({ ...g, [gene.id]: [x.id, y.id] as [string, string] })),
      ),
    );
  }
  return new Set(genomes.map((g) => lookKey(phenotype(pack, g)))).size;
}

function describe(
  grade: GradeResult,
  action: ActionResult,
  game: GameService,
): Pick<Outcome, 'message' | 'tone'> {
  if (!action.ok) {
    return {
      message: `Understood, but it can’t be done (${game.errorText(action.error)}).`,
      tone: 'bad',
    };
  }
  if (grade.severity === 'none') return { message: 'Understood! Done.', tone: 'good' };
  if (grade.severity === 'minor') {
    return {
      message: 'Understood, despite small mistakes — it will take a little longer.',
      tone: 'info',
    };
  }
  return { message: 'The keepers didn’t understand. That cost some money.', tone: 'bad' };
}
