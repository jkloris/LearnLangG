import { validateThemePack } from '@sprachzoo/core';
import { germanProfile } from '@sprachzoo/lang-de';
import { describe, expect, it } from 'vitest';
import { zooPack } from './index.js';

describe('zoo theme pack', () => {
  it('validates against the German language profile', () => {
    expect(validateThemePack(zooPack, germanProfile)).toEqual({ ok: true, pack: zooPack });
  });
});
