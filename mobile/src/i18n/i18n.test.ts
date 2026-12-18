import { describe, expect, it } from 'vitest';
import { en } from './en';
import { sr } from './sr';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return flattenKeys(v as Record<string, unknown>, key);
    }
    return [key];
  });
}

describe('i18n parity', () => {
  it('has 100% matching translation keys between English and Serbian', () => {
    const enKeys = flattenKeys(en).sort();
    const srKeys = flattenKeys(sr).sort();
    expect(srKeys).toEqual(enKeys);
  });
});
