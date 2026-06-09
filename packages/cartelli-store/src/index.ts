// @open-codesign/cartelli-store — file-based, server-less persistence for the
// cartelli catalogs (shared network folder, up to ~3 concurrent users) plus a
// one-shot migrator from the legacy production SQLite.

export { type MigrationCounts, migrateDbToStore } from './migrate';
export {
  CARTELLI_STORE_SCHEMA_VERSION,
  type CatalogDir,
  ConflictError,
  FileStore,
  type Json,
  type VersionedRecord,
} from './store';
