import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ERROR_CODES } from '@open-codesign/shared';
import { describe, expect, it } from 'vitest';
import { assertCartelliAssetAllowed } from './asset-guard';

describe('assertCartelliAssetAllowed', () => {
  it('allows files under configured roots and rejects paths outside', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'cartelli-asset-root-'));
    const outside = await mkdtemp(path.join(tmpdir(), 'cartelli-asset-outside-'));
    const allowedFile = path.join(root, 'ok.png');
    const deniedFile = path.join(outside, 'secret.txt');
    await writeFile(allowedFile, 'ok', 'utf8');
    await writeFile(deniedFile, 'no', 'utf8');

    const resolvedAllowed = await assertCartelliAssetAllowed(allowedFile, [root]);
    expect(path.basename(resolvedAllowed)).toBe('ok.png');
    await expect(assertCartelliAssetAllowed(deniedFile, [root])).rejects.toMatchObject({
      code: ERROR_CODES.IPC_BAD_INPUT,
    });
  });
});
