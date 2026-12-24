import { describe, expect, it } from 'vitest';
import { APP_VERSION, compareSemver } from './autoUpdater';

describe('autoUpdater semver check', () => {
  it('detects newer GitHub release tags accurately', () => {
    expect(APP_VERSION).toBe('2.2.0');
    expect(compareSemver('v2.3.0', '2.2.0')).toBe(1);
    expect(compareSemver('2.2.1', 'v2.2.0')).toBe(1);
    expect(compareSemver('v2.2.0', '2.1.5')).toBe(1);
    expect(compareSemver('v2.2.0', '2.2.0')).toBe(0);
    expect(compareSemver('v2.1.5', '2.2.0')).toBe(-1);
  });
});
