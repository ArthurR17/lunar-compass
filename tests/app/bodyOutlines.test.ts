import { describe, expect, it } from 'vitest';
import { bodyOutlineStyle } from '../../src/ui/skyCanvas';

describe('sky body outlines', () => {
  it('uses dashed outlines only for occluded bodies by default', () => {
    expect(bodyOutlineStyle('Earth', true)).toBeUndefined();
    expect(bodyOutlineStyle('Earth', false)).toBe('dashed');
    expect(bodyOutlineStyle('Sun', false)).toBe('dashed');
  });

  it('keeps a continuous Earth outline independently of terrain visibility', () => {
    expect(bodyOutlineStyle('Earth', true, true)).toBe('solid');
    expect(bodyOutlineStyle('Earth', false, true)).toBe('solid');
    expect(bodyOutlineStyle('Sun', false, true)).toBe('dashed');
  });
});
