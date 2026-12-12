import { describe, expect, it } from 'vitest';
import { APP_VERSION, compareSemver } from './autoUpdater';

describe('autoUpdater semver check', () => {
  it('detects newer GitHub release tags accurately', () => {
    expect(APP_VERSION).toBe('1.3.0');
    expect(compareSemver('v1.4.0', '1.3.0')).toBe(1);
    expect(compareSemver('1.3.1', 'v1.3.0')).toBe(1);
    expect(compareSemver('v2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('v1.3.0', '1.3.0')).toBe(0);
    expect(compareSemver('v1.2.0', '1.3.0')).toBe(-1);
  });
});
