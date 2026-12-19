import { describe, expect, it } from 'vitest';
import { APP_VERSION, compareSemver } from './autoUpdater';

describe('autoUpdater semver check', () => {
  it('detects newer GitHub release tags accurately', () => {
    expect(APP_VERSION).toBe('2.1.0');
    expect(compareSemver('v2.2.0', '2.1.0')).toBe(1);
    expect(compareSemver('2.1.1', 'v2.1.0')).toBe(1);
    expect(compareSemver('v2.1.0', '2.0.0')).toBe(1);
    expect(compareSemver('v2.1.0', '2.1.0')).toBe(0);
    expect(compareSemver('v2.0.0', '2.1.0')).toBe(-1);
  });
});
