import { describe, expect, it } from 'vitest';
import { APP_VERSION, compareSemver } from './autoUpdater';

describe('autoUpdater semver check', () => {
  it('detects newer GitHub release tags accurately', () => {
    expect(APP_VERSION).toBe('1.7.0');
    expect(compareSemver('v1.8.0', '1.7.0')).toBe(1);
    expect(compareSemver('1.7.1', 'v1.7.0')).toBe(1);
    expect(compareSemver('v2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('v1.7.0', '1.7.0')).toBe(0);
    expect(compareSemver('v1.6.0', '1.7.0')).toBe(-1);
  });
});
