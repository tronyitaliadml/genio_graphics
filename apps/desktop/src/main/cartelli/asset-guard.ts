import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { CodesignError, ERROR_CODES } from '@open-codesign/shared';

function isWithinRoot(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function realpathOrNull(value: string): Promise<string | null> {
  try {
    return await realpath(value);
  } catch {
    return null;
  }
}

export async function assertCartelliAssetAllowed(
  requestedPath: string,
  allowedRoots: readonly string[],
): Promise<string> {
  const resolvedRequested = await realpathOrNull(requestedPath);
  if (resolvedRequested === null) {
    throw new CodesignError('Cartelli asset not found', ERROR_CODES.IPC_NOT_FOUND);
  }
  const realRoots = (
    await Promise.all(
      allowedRoots
        .map((root) => root.trim())
        .filter((root) => root.length > 0)
        .map((root) => realpathOrNull(root)),
    )
  ).filter((root): root is string => root !== null);
  if (realRoots.some((root) => isWithinRoot(resolvedRequested, root))) return resolvedRequested;
  throw new CodesignError(
    'Cartelli asset path is outside the allowed folders',
    ERROR_CODES.IPC_BAD_INPUT,
  );
}
