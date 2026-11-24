import { describe, expect, it } from 'vitest';
import { visibleHeight } from '../src/ui/viewport';

const vv = (height: number, scale = 1) => ({ height, scale, addEventListener: () => {} });
const mm = (standalone: boolean) => () => ({ matches: standalone });

describe('visibleHeight (1.2.2 cropped dock)', () => {
  it('layout viewport when nothing else is known', () => {
    expect(visibleHeight({ innerHeight: 740 })).toBe(740);
    expect(visibleHeight({ innerHeight: 740, visualViewport: null })).toBe(740);
  });
  it('a shorter visual viewport wins (nav bar not subtracted from dvh)', () => {
    expect(visibleHeight({ innerHeight: 740, visualViewport: vv(691.6) })).toBe(691);
  });
  it('ignores the visual viewport while pinch-zoomed', () => {
    expect(visibleHeight({ innerHeight: 740, visualViewport: vv(370, 2) })).toBe(740);
  });
  it('standalone: never taller than the screen minus system bars', () => {
    expect(visibleHeight({ innerHeight: 800, visualViewport: vv(800), screen: { availHeight: 752 }, matchMedia: mm(true) })).toBe(752);
    expect(visibleHeight({ innerHeight: 800, visualViewport: vv(800), screen: { availHeight: 752 }, matchMedia: mm(false) })).toBe(800);
  });
  it('null when nothing is measurable', () => {
    expect(visibleHeight({ innerHeight: 0, visualViewport: vv(0) })).toBeNull();
  });
});
