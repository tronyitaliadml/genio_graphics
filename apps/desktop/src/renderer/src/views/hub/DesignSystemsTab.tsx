import { BookOpen, Image as ImageIcon, Loader2, Plus, Save, Trash2, Upload } from 'lucide-react';
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDesignFiles } from '../../hooks/useDesignFiles';
import { fileListToWorkspaceImport } from '../../lib/file-ingest';
import { useCodesignStore } from '../../store';

const LEGACY_ACTIVE_BRAND_GUIDE_PATH = 'resources/brand/BRAND.md';
const RESOURCE_INDEX_PATH = 'resources/brand/resource-index.json';
const DEFAULT_GUIDE_ID = 'brand-guide';
const DEFAULT_GUIDE_PATH = 'resources/brand/guides/brand-guide.md';

interface ResourceAsset {
  path: string;
  usage: string;
  addedAt: string;
}

interface BrandGuideEntry {
  id: string;
  title: string;
  path: string;
  addedAt: string;
}

interface BrandResourceIndex {
  schemaVersion: 1;
  brandName: string;
  updatedAt: string;
  activeGuideId: string;
  guides: BrandGuideEntry[];
  assets: ResourceAsset[];
}

const DEFAULT_BRAND_GUIDE = `# Brand Pack

## Brand Identity
Describe the brand, audience, positioning, and commercial priorities.

## Visual Rules
- Preferred colors:
- Fonts:
- Logo usage:
- Image style:

## Newsletter Rules
- Standard width:
- Header:
- Product blocks:
- CTA:

## Social Post Rules
- Formats:
- Copy style:
- Visual rhythm:

## Must Not Do
- Do not invent prices, discounts, dates, or product details.
- If a required image or value is missing, ask or flag it.

## Reusable Prompts
- Use this brand guide and the resource index before creating layouts.
`;

function defaultGuide(now = new Date(0).toISOString()): BrandGuideEntry {
  return {
    id: DEFAULT_GUIDE_ID,
    title: 'Brand Guide',
    path: DEFAULT_GUIDE_PATH,
    addedAt: now,
  };
}

function emptyIndex(): BrandResourceIndex {
  const guide = defaultGuide();
  return {
    schemaVersion: 1,
    brandName: 'Brand Pack',
    updatedAt: new Date(0).toISOString(),
    activeGuideId: guide.id,
    guides: [guide],
    assets: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function parseResourceIndex(raw: string): BrandResourceIndex {
  const parsed = JSON.parse(raw) as unknown;
  if (!isRecord(parsed) || parsed['schemaVersion'] !== 1) return emptyIndex();
  const fallback = emptyIndex();
  const guides = Array.isArray(parsed['guides'])
    ? parsed['guides']
        .filter(isRecord)
        .map((entry) => ({
          id: parseString(entry['id']) ?? '',
          title: parseString(entry['title']) ?? '',
          path: parseString(entry['path']) ?? '',
          addedAt: parseString(entry['addedAt']) ?? new Date(0).toISOString(),
        }))
        .filter((entry) => entry.id.length > 0 && entry.title.length > 0 && entry.path.length > 0)
    : fallback.guides;
  const assets = Array.isArray(parsed['assets'])
    ? parsed['assets']
        .filter(isRecord)
        .map((entry) => ({
          path: parseString(entry['path']) ?? '',
          usage: parseString(entry['usage']) ?? '',
          addedAt: parseString(entry['addedAt']) ?? new Date(0).toISOString(),
        }))
        .filter((entry) => entry.path.length > 0)
    : [];
  const activeGuideId = parseString(parsed['activeGuideId']);
  const safeGuides = guides.length > 0 ? guides : fallback.guides;
  const safeActive = safeGuides.some((guide) => guide.id === activeGuideId)
    ? (activeGuideId ?? safeGuides[0]?.id ?? DEFAULT_GUIDE_ID)
    : (safeGuides[0]?.id ?? DEFAULT_GUIDE_ID);
  return {
    schemaVersion: 1,
    brandName: parseString(parsed['brandName']) ?? 'Brand Pack',
    updatedAt: parseString(parsed['updatedAt']) ?? new Date(0).toISOString(),
    activeGuideId: safeActive,
    guides: safeGuides,
    assets,
  };
}

function slugify(input: string): string {
  const slug = input
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase()
    .slice(0, 48);
  return slug.length > 0 ? slug : 'brand-guide';
}

function uniqueGuidePath(
  title: string,
  guides: readonly BrandGuideEntry[],
): {
  id: string;
  path: string;
} {
  const usedIds = new Set(guides.map((guide) => guide.id));
  const usedPaths = new Set(guides.map((guide) => guide.path));
  const base = slugify(title);
  for (let index = 1; index < 10_000; index += 1) {
    const id = index === 1 ? base : `${base}-${index}`;
    const path = `resources/brand/guides/${id}.md`;
    if (!usedIds.has(id) && !usedPaths.has(path)) return { id, path };
  }
  return { id: `${base}-${Date.now()}`, path: `resources/brand/guides/${base}-${Date.now()}.md` };
}

function mergeAssets(current: readonly ResourceAsset[], paths: readonly string[]): ResourceAsset[] {
  const byPath = new Map(current.map((asset) => [asset.path, asset]));
  const now = new Date().toISOString();
  for (const path of paths) {
    if (!byPath.has(path)) byPath.set(path, { path, usage: '', addedAt: now });
  }
  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path, 'en'));
}

function formatBytes(n: number | undefined): string {
  if (n === undefined) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function DesignSystemsTab() {
  const currentDesignId = useCodesignStore((s) => s.currentDesignId);
  const designs = useCodesignStore((s) => s.designs);
  const importFilesToWorkspace = useCodesignStore((s) => s.importFilesToWorkspace);
  const pushToast = useCodesignStore((s) => s.pushToast);
  const { files } = useDesignFiles(currentDesignId);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [brandName, setBrandName] = useState('Brand Pack');
  const [guides, setGuides] = useState<BrandGuideEntry[]>(() => [defaultGuide()]);
  const [activeGuideId, setActiveGuideId] = useState(DEFAULT_GUIDE_ID);
  const [guideContents, setGuideContents] = useState<Record<string, string>>({
    [DEFAULT_GUIDE_ID]: DEFAULT_BRAND_GUIDE,
  });
  const [assets, setAssets] = useState<ResourceAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingAssets, setImportingAssets] = useState(false);

  const currentDesign = designs.find((design) => design.id === currentDesignId);
  const workspaceReady = Boolean(currentDesignId && currentDesign?.workspacePath);
  const imageFiles = useMemo(
    () =>
      files
        .filter((file) => file.kind === 'image')
        .sort((a, b) => a.path.localeCompare(b.path, 'en')),
    [files],
  );
  const activeGuide = guides.find((guide) => guide.id === activeGuideId) ?? guides[0];
  const activeGuideContent =
    activeGuide === undefined ? DEFAULT_BRAND_GUIDE : (guideContents[activeGuide.id] ?? '');

  const readGuideContent = useCallback(
    async (guide: BrandGuideEntry): Promise<string> => {
      if (!currentDesignId || !window.codesign?.files?.read) return DEFAULT_BRAND_GUIDE;
      try {
        const file = await window.codesign.files.read(currentDesignId, guide.path);
        if (file.content.trim().length > 0) return file.content;
      } catch {
        if (guide.id === DEFAULT_GUIDE_ID) {
          try {
            const legacy = await window.codesign.files.read(
              currentDesignId,
              LEGACY_ACTIVE_BRAND_GUIDE_PATH,
            );
            if (legacy.content.trim().length > 0) return legacy.content;
          } catch {
            return DEFAULT_BRAND_GUIDE;
          }
        }
      }
      return DEFAULT_BRAND_GUIDE;
    },
    [currentDesignId],
  );

  const loadResources = useCallback(async () => {
    if (!currentDesignId || !window.codesign?.files?.read) return;
    setLoading(true);
    try {
      let index = emptyIndex();
      try {
        const indexFile = await window.codesign.files.read(currentDesignId, RESOURCE_INDEX_PATH);
        index = parseResourceIndex(indexFile.content);
      } catch {
        index = emptyIndex();
      }
      const contents: Record<string, string> = {};
      for (const guide of index.guides) contents[guide.id] = await readGuideContent(guide);
      setBrandName(index.brandName);
      setGuides(index.guides);
      setActiveGuideId(index.activeGuideId);
      setGuideContents(contents);
      setAssets(index.assets);
    } finally {
      setLoading(false);
    }
  }, [currentDesignId, readGuideContent]);

  useEffect(() => {
    void loadResources();
  }, [loadResources]);

  function updateGuideTitle(id: string, title: string) {
    setGuides((current) =>
      current.map((guide) =>
        guide.id === id ? { ...guide, title: title || 'Brand Guide' } : guide,
      ),
    );
  }

  function updateActiveGuideContent(content: string) {
    if (activeGuide === undefined) return;
    setGuideContents((current) => ({ ...current, [activeGuide.id]: content }));
  }

  function addBrandGuide() {
    const title = `Brand Guide ${guides.length + 1}`;
    const unique = uniqueGuidePath(title, guides);
    const guide: BrandGuideEntry = {
      id: unique.id,
      title,
      path: unique.path,
      addedAt: new Date().toISOString(),
    };
    setGuides((current) => [...current, guide]);
    setGuideContents((current) => ({ ...current, [guide.id]: DEFAULT_BRAND_GUIDE }));
    setActiveGuideId(guide.id);
  }

  function removeAsset(path: string) {
    setAssets((current) => current.filter((asset) => asset.path !== path));
  }

  async function saveBrandPack() {
    if (!currentDesignId || !window.codesign?.files?.write) return;
    const activeId = activeGuide?.id ?? guides[0]?.id ?? DEFAULT_GUIDE_ID;
    try {
      setSaving(true);
      const index: BrandResourceIndex = {
        schemaVersion: 1,
        brandName: brandName.trim() || 'Brand Pack',
        updatedAt: new Date().toISOString(),
        activeGuideId: activeId,
        guides,
        assets,
      };
      for (const guide of guides) {
        await window.codesign.files.write(
          currentDesignId,
          guide.path,
          guideContents[guide.id] ?? DEFAULT_BRAND_GUIDE,
        );
      }
      await window.codesign.files.write(
        currentDesignId,
        LEGACY_ACTIVE_BRAND_GUIDE_PATH,
        guideContents[activeId] ?? DEFAULT_BRAND_GUIDE,
      );
      await window.codesign.files.write(
        currentDesignId,
        RESOURCE_INDEX_PATH,
        `${JSON.stringify(index, null, 2)}\n`,
      );
      pushToast({
        variant: 'success',
        title: 'Brand resources saved',
        description: `${guides.length} guide${guides.length === 1 ? '' : 's'} and ${assets.length} image${assets.length === 1 ? '' : 's'}`,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Could not save resources',
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleImageFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files;
    if (!selected || selected.length === 0 || !workspaceReady) return;
    try {
      setImportingAssets(true);
      const input = await fileListToWorkspaceImport(selected);
      const imported = await importFilesToWorkspace({ source: 'workspace', ...input });
      const paths = imported.filter((file) => file.kind === 'asset').map((file) => file.path);
      setAssets((current) => mergeAssets(current, paths));
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Could not import images',
        description: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      setImportingAssets(false);
      event.currentTarget.value = '';
    }
  }

  if (!workspaceReady) {
    return (
      <section className="max-w-[var(--size-prose)] space-y-[var(--space-3)]">
        <h2 className="display m-0 text-[var(--text-lg)] tracking-[var(--tracking-heading)] text-[var(--color-text-primary)]">
          Brand Resources
        </h2>
        <p className="m-0 text-[var(--text-sm)] leading-[var(--leading-body)] text-[var(--color-text-muted)]">
          Open or create a design with a workspace to save brand guides and reusable image rules.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-[var(--space-5)]">
      <div className="flex flex-wrap items-start justify-between gap-[var(--space-3)]">
        <div className="max-w-[760px] space-y-[var(--space-1)]">
          <h2 className="display m-0 text-[var(--text-xl)] tracking-[var(--tracking-heading)] text-[var(--color-text-primary)]">
            Brand Resources
          </h2>
          <p className="m-0 text-[var(--text-sm)] leading-[var(--leading-body)] text-[var(--color-text-muted)]">
            Save reusable brand guides and image usage notes in the current workspace. Project Excel
            files should stay in the project workspace files, outside this brand resource index.
          </p>
        </div>
        <button
          type="button"
          onClick={saveBrandPack}
          disabled={saving || loading}
          className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-accent)] px-3 text-[var(--text-sm)] font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Save className="size-4" aria-hidden />
          )}
          Save Brand Pack
        </button>
      </div>

      <div className="grid gap-[var(--space-4)] xl:grid-cols-[minmax(420px,1.05fr)_minmax(360px,0.95fr)]">
        <div className="space-y-[var(--space-3)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[var(--color-text-primary)]">
              <BookOpen className="size-4" aria-hidden />
              <h3 className="m-0 text-[var(--text-md)] font-semibold">Brand guides</h3>
            </div>
            <button
              type="button"
              onClick={addBrandGuide}
              className="inline-flex h-8 items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 text-[var(--text-xs)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
            >
              <Plus className="size-3.5" aria-hidden />
              New guide
            </button>
          </div>

          <label className="grid gap-1 text-[var(--text-xs)] font-medium uppercase tracking-[var(--tracking-label)] text-[var(--color-text-muted)]">
            Brand pack name
            <input
              value={brandName}
              onChange={(event) => setBrandName(event.currentTarget.value)}
              className="h-9 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-background)] px-3 text-[var(--text-sm)] normal-case tracking-normal text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            {guides.map((guide) => {
              const active = guide.id === activeGuideId;
              return (
                <button
                  key={guide.id}
                  type="button"
                  onClick={() => setActiveGuideId(guide.id)}
                  className="inline-flex h-8 max-w-[240px] items-center rounded-[var(--radius-sm)] border px-2 text-[var(--text-xs)] transition-colors"
                  style={{
                    borderColor: active ? 'var(--color-accent)' : 'var(--color-border)',
                    background: active ? 'var(--color-accent-tint)' : 'var(--color-background)',
                    color: active ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
                  }}
                  title={guide.path}
                >
                  <span className="truncate">{guide.title}</span>
                </button>
              );
            })}
          </div>

          {activeGuide ? (
            <>
              <label className="grid gap-1 text-[var(--text-xs)] font-medium uppercase tracking-[var(--tracking-label)] text-[var(--color-text-muted)]">
                Guide title
                <input
                  value={activeGuide.title}
                  onChange={(event) => updateGuideTitle(activeGuide.id, event.currentTarget.value)}
                  className="h-9 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-background)] px-3 text-[var(--text-sm)] normal-case tracking-normal text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
                />
              </label>
              <label className="grid gap-1 text-[var(--text-xs)] font-medium uppercase tracking-[var(--tracking-label)] text-[var(--color-text-muted)]">
                Instructions and reusable prompts
                <textarea
                  value={activeGuideContent}
                  onChange={(event) => updateActiveGuideContent(event.currentTarget.value)}
                  spellCheck
                  className="min-h-[520px] resize-y rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-background)] p-3 text-[var(--text-sm)] leading-[1.55] normal-case tracking-normal text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                />
              </label>
              <p className="m-0 text-[var(--text-xs)] text-[var(--color-text-muted)]">
                Saved as {activeGuide.path}. The active guide is also mirrored to{' '}
                {LEGACY_ACTIVE_BRAND_GUIDE_PATH}.
              </p>
            </>
          ) : null}
        </div>

        <div className="space-y-[var(--space-3)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[var(--color-text-primary)]">
              <ImageIcon className="size-4" aria-hidden />
              <h3 className="m-0 text-[var(--text-md)] font-semibold">Images and usage</h3>
            </div>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={importingAssets}
              className="inline-flex h-8 items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-2 text-[var(--text-xs)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {importingAssets ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Upload className="size-3.5" aria-hidden />
              )}
              Add images
            </button>
            <input
              ref={imageInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={handleImageFiles}
            />
          </div>
          <div className="space-y-2">
            {assets.length === 0 ? (
              <p className="m-0 rounded-[var(--radius-sm)] border border-dashed border-[var(--color-border)] p-3 text-[var(--text-sm)] text-[var(--color-text-muted)]">
                No images indexed yet.
              </p>
            ) : (
              assets.map((asset) => {
                const file = imageFiles.find((item) => item.path === asset.path);
                return (
                  <div
                    key={asset.path}
                    className="grid gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border-muted)] bg-[var(--color-surface-raised)] p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <ImageIcon
                        className="size-4 shrink-0 text-[var(--color-text-muted)]"
                        aria-hidden
                      />
                      <span
                        className="min-w-0 flex-1 truncate text-[var(--text-sm)] font-medium text-[var(--color-text-primary)]"
                        title={asset.path}
                      >
                        {asset.path}
                      </span>
                      <span className="shrink-0 text-[10px] text-[var(--color-text-muted)]">
                        {formatBytes(file?.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAsset(asset.path)}
                        className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-danger)]"
                        title="Remove from brand resources"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </div>
                    <textarea
                      value={asset.usage}
                      onChange={(event) => {
                        const usage = event.currentTarget.value;
                        setAssets((current) =>
                          current.map((item) =>
                            item.path === asset.path ? { ...item, usage } : item,
                          ),
                        );
                      }}
                      placeholder="When should the agent use this image?"
                      className="min-h-16 resize-y rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-background)] p-2 text-[var(--text-sm)] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
                    />
                  </div>
                );
              })
            )}
          </div>
          <p className="m-0 text-[var(--text-xs)] text-[var(--color-text-muted)]">
            Removing an image here removes it from the brand resource index. The file remains in the
            workspace asset folder.
          </p>
        </div>
      </div>
    </section>
  );
}
