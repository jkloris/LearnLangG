import { inject, Injectable } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { parseSleeveCode, sleeveParts, type CardGamePack, type Collectable } from '@sprachzoo/core';
import { sleeveName, sleeveRarityName, sleeveSvg, stickerSvg } from '@sprachzoo/theme-zoo';
import { GameService } from './game.service';
import { entityName } from './presentation';

/** Card sleeves and stickers drawn as SVG from their codes (built by our own code, so trusted). */
@Injectable({ providedIn: 'root' })
export class CardArtService {
  private readonly game = inject(GameService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly cache = new Map<string, SafeHtml>();
  private serial = 0;

  private get pack(): CardGamePack | undefined {
    return this.game.core.cardGame();
  }

  sprite = (agentId: string): string => {
    const def = this.game.theme.agent(agentId);
    const asset = def ? this.game.theme.pack.assets[def.sprite] : undefined;
    return asset?.kind === 'image' ? asset.src : '';
  };

  sleeve(code: string | undefined): SafeHtml | undefined {
    const pack = this.pack;
    if (!pack || code === undefined) return undefined;
    return this.memo(`s:${code}`, () => {
      const design = parseSleeveCode(code, sleeveParts(pack.sleeves));
      return design
        ? sleeveSvg(pack.sleeves, design, { sprite: this.sprite, key: this.key() })
        : '';
    });
  }

  sticker(agentId: string, gold: boolean): SafeHtml {
    return this.memo(`t:${agentId}:${gold}`, () =>
      stickerSvg(agentId, this.creatureName(agentId), gold, {
        sprite: this.sprite,
        key: this.key(),
      }),
    );
  }

  /** "eine schimmernde dunkelblaue Kartenhülle mit …" and its rarity. */
  sleeveText(code: string): { name: string; rarity: string } {
    const pack = this.pack;
    const design = pack ? parseSleeveCode(code, sleeveParts(pack.sleeves)) : undefined;
    if (!pack || !design) return { name: 'eine Kartenhülle', rarity: '' };
    return { name: sleeveName(pack.sleeves, design), rarity: sleeveRarityName(design) };
  }

  creatureName(agentId: string): string {
    return entityName(this.game.theme, 'agent', agentId);
  }

  /** What a pack item is, in words. */
  describe(item: Collectable): string {
    switch (item.kind) {
      case 'sleeve': {
        const t = this.sleeveText(item.code);
        return `${t.name} (${t.rarity})`;
      }
      case 'sticker':
        return `${item.gold ? 'goldener ' : ''}Sticker: ${this.creatureName(item.id)}`;
      case 'item':
        return this.pack?.prizes.find((p) => p.id === item.id)?.name.target ?? item.id;
      default: {
        const exhaustive: never = item;
        return exhaustive;
      }
    }
  }

  private key(): string {
    return `art${++this.serial}`;
  }

  private memo(key: string, draw: () => string): SafeHtml {
    let html = this.cache.get(key);
    if (!html) {
      html = this.sanitizer.bypassSecurityTrustHtml(draw());
      this.cache.set(key, html);
    }
    return html;
  }
}
