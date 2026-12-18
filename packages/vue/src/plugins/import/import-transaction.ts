/*!
 * Transactional import of packages and assets
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
/**
 * Serializes imports, validates a staged graph and persists items and assets atomically
 * before updating the in-memory caches.
 * All imports must validate successfully before any changes are committed to the caches or IndexedDB.
 */
import { toRaw } from 'vue';
import { APackage, IAPackage, PigItemType, TPigItem } from '@cascara/common/schema/pig/ts/pig-metaclasses';
import { IRsp } from '@cascara/common/lib/messages';
import { ItemCache } from '@/stores/item-cache';
import { AssetCache, IAsset } from '@/stores/asset-cache';
import { resolvePackageImports } from '@/plugins/import/resolve-package-imports';

export type ImportMode = 'replace' | 'update';

export interface ImportValidationOptions {
    /** Require instanceOf targets to resolve in the staged or loaded graph; do not allow unresolved foreign ontology references. */
    requireLoadedTypes?: boolean;
}

export interface ImportSummary {
    selectedCount: number;  // number of selected import results, excluding dependencies
    dependencyCount: number;  // number of additional results loaded via package imports
}

export function dependencyImportMessage(count: number): string {
    return count ? ` ${count} additional package(s) loaded via package imports.` : '';
}

function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('cascara-db', 3);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('itemCache')) db.createObjectStore('itemCache');
            if (!db.objectStoreNames.contains('assetCache')) db.createObjectStore('assetCache');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

let importQueue: Promise<void> = Promise.resolve();

async function serializeGraphMutation<T>(operation: () => Promise<T>): Promise<T> {
    const previous = importQueue;
    let release!: () => void;
    importQueue = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try {
        return await operation();
    } finally {
        release();
    }
}

/**
 * Serialize imports so each transaction stages against the preceding committed graph.
 * The staged (incoming) graph contains items from the selected packages and their dependencies; each package
 * is validated against it, using loaded (existing) items as a fallback. The effective graph contains the items
 * selected for commit after applying the staged items to the loaded graph and choosing versions, with package
 * graphs linked to those selected items. It is validated again because version selection can change the
 * resulting graph.
 *
 * @param imports - Import results for selected packages; each successful response must contain
 *                  an item array beginning with an APackage. Constraint checks must be deferred.
 * @param stagedAssets - Assets extracted by the selected importers. The array is copied before
 *                       assets from dependency imports are appended.
 * @param mode - 'replace' discards existing items and assets; 'update' applies staged items and assets to loaded caches.
 * @param options - Optional graph validation settings, applied to both validation passes.
 * @returns Counts of selected import results and additional dependency results after a successful commit.
 * @throws If import resolution, validation, cache loading or persistence fails. The caller must report
 *         the error; the queue is released even on failure. Caches are updated only after persistence succeeds.
 */
export async function commitImport(imports: IRsp<unknown>[], stagedAssets: IAsset[], mode: ImportMode, options?: ImportValidationOptions): Promise<ImportSummary> {
    return serializeGraphMutation(() => commitStagedImport(imports, stagedAssets, mode, options));
}

/** Delete the loaded graph and its assets atomically, publishing the empty caches only after commit. */
export async function deleteLoadedGraph(): Promise<void> {
    return serializeGraphMutation(async () => {
        const cache = ItemCache();
        const assetCache = AssetCache();
        const db = await openDatabase();
        try {
            await new Promise<void>((resolve, reject) => {
                const tx = db.transaction(['itemCache', 'assetCache'], 'readwrite');
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error ?? new Error('Failed to delete the loaded graph.'));
                tx.onabort = () => reject(tx.error ?? new Error('Graph deletion was aborted.'));
                try {
                    tx.objectStore('itemCache').clear();
                    tx.objectStore('assetCache').clear();
                } catch (error) {
                    tx.abort();
                    reject(error);
                }
            });
        } finally {
            db.close();
        }
        cache.items = [];
        cache.initialized = true;
        cache.loadError = null;
        assetCache.assets = [];
        assetCache.initialized = true;
        assetCache.loadError = null;
    });
}

/** Validate a detached effective graph and persist items and assets in one IndexedDB transaction. */
async function commitStagedImport(imports: IRsp<unknown>[], stagedAssets: IAsset[], mode: ImportMode, options?: ImportValidationOptions): Promise<ImportSummary> {
    if (!imports.length) throw new Error('No packages were imported.');
    const failure = imports.find(importResult => !importResult.ok);
    if (failure) throw new Error(`${failure.statusText} (${failure.status})`);

    const selectedCount = imports.length;
    stagedAssets = [...stagedAssets];
    // The returned import results are in discovery order; dependencyOrder puts imported and nested packages first.
    const dependencyOrder: APackage[] = [];
    imports = await resolvePackageImports(imports, stagedAssets, dependencyOrder);

    const cache = ItemCache();
    const assetCache = AssetCache();
    const existing = mode === 'update' ? await cache.get() : [];
    const existingAssets = mode === 'update' ? await assetCache.get() : [];
    if (mode === 'update' && (cache.loadError || assetCache.loadError)) {
        throw new Error(`Cannot update caches after storage load failed: ${cache.loadError || assetCache.loadError}`);
    }
    // Flatten nested package graphs once, while detecting cycles along the current traversal path.
    const incoming: TPigItem[] = [];
    const active = new Set<TPigItem>();
    const visited = new Set<TPigItem>();
    const collect = (item: TPigItem) => {
        if (active.has(item)) throw new Error(`Cyclic nested package graph at '${item.id}'.`);
        if (visited.has(item)) return;
        visited.add(item);
        incoming.push(item);
        if (item.itemType === PigItemType.aPackage) {
            active.add(item);
            for (const child of (item as APackage).graph) collect(child);
            active.delete(item);
        }
    };
    for (const importResult of imports) {
        if (!Array.isArray(importResult.response) || !(importResult.response[0] instanceof APackage)) {
            throw new Error('Import did not return a package.');
        }
        for (const item of importResult.response as TPigItem[]) collect(item);
    }

    // Validate every imported package, even when a newer loaded version may be retained later.
    // All staged items are visible; loaded items are only a fallback.
    for (const pkg of dependencyOrder) {
        const result = pkg.validate(pkg.get() as IAPackage, { ...options, stagedItems: incoming, loadedItems: existing });
        if (!result.ok) throw new Error(`${pkg.id}: ${result.statusText} (${result.status})`);
    }

    // Choose versions without modifying live instances; package graphs are re-linked below.
    const chosen = new Map<string, TPigItem>();
    for (const item of existing) chosen.set(item.id, item);
    for (const item of incoming) {
        const old = chosen.get(item.id);
        if (old && old.itemType !== item.itemType) throw new Error(`Conflicting item types for '${item.id}'.`);
        if (!old || (item.modified && item.modified > (old.modified ?? ''))) {
            if (old?.revision && !item.priorRevision?.length) {
                const copy: TPigItem = Object.assign(Object.create(Object.getPrototypeOf(toRaw(item))), toRaw(item));
                copy.priorRevision = [old.revision];
                chosen.set(item.id, copy);
            } else {
                chosen.set(item.id, item);
            }
        }
    }

    const records = new Map<string, TPigItem>();
    for (const item of chosen.values()) {
        if (item.itemType !== PigItemType.aPackage) records.set(item.id, item);
    }

    const packages = Array.from(chosen.values()).filter(item => item.itemType === PigItemType.aPackage) as APackage[];
    // IDs are compared by prefix, so a used prefix must not denote different namespaces across packages.
    const namespaces = new Map<string, string>();
    for (const pkg of packages) {
        const context = pkg.context;
        const entries: [string, string][] = Array.isArray(context)
            ? context.map(ns => [ns.tag.replace(/:$/, ''), ns.uri])
            : context && typeof context === 'object' ? Object.entries(context) : [];
        const serialized = JSON.stringify(pkg.get());
        for (const [prefix, uri] of entries) {
            // Prefixes used only as JSON-LD field names are already normalized by the importer.
            if (!serialized.includes(`"${prefix}:`)) continue;
            const previous = namespaces.get(prefix);
            if (previous && previous !== uri) {
                throw new Error(`Conflicting namespace '${prefix}:' in package '${pkg.id}': '${previous}' and '${uri}'.`);
            }
            namespaces.set(prefix, uri);
        }
    }
    // Build detached package copies first, then link their graphs to the selected canonical items.
    // The second pass also resolves references to nested packages regardless of their ordering.
    for (const pkg of packages) {
        const data = pkg.get() as IAPackage;
        data.graph = pkg.graph.map(item => (records.get(item.id) ?? item).get()) as TPigItem[];
        const copy = new APackage().set(data, { checkConstraints: [] });
        if (!copy.status().ok) throw new Error(copy.status().statusText);
        records.set(copy.id, copy);
    }
    for (const pkg of packages) {
        const copy = records.get(pkg.id) as APackage;
        copy.graph = pkg.graph.map(item => {
            const resolved = records.get(item.id);
            if (!resolved) throw new Error(`Missing graph item '${item.id}' in package '${pkg.id}'.`);
            return resolved;
        });
    }

    // Version selection can retain loaded items; ensure the graph actually committed is valid too.
    const effectiveItems = Array.from(records.values());
    for (const item of effectiveItems) {
        if (item.itemType !== PigItemType.aPackage) continue;
        const pkg = item as APackage;
        const result = pkg.validate(pkg.get() as IAPackage, { ...options, stagedItems: effectiveItems });
        if (!result.ok) throw new Error(`${pkg.id}: ${result.statusText} (${result.status})`);
    }

    const assets = new Map<string, IAsset>();
    for (const asset of existingAssets) assets.set(asset.filename, asset);
    for (const asset of stagedAssets) {
        const old = assets.get(asset.filename);
        if (!old || (asset.modified ?? '') > (old.modified ?? '')) {
            const updated = { ...asset };
            if (old?.revision && !updated.priorRevision?.length) updated.priorRevision = [old.revision];
            assets.set(asset.filename, updated);
        }
    }
    const finalAssets = Array.from(assets.values()).map(asset => ({ ...toRaw(asset), blob: toRaw(asset.blob) }));
    const finalItems = Array.from(records.values());
    // Persist both stores in one transaction; publish to the live caches only after it completes.
    const db = await openDatabase();
    try {
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(['itemCache', 'assetCache'], 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error ?? new Error('Import transaction aborted.'));
            try {
                const items = tx.objectStore('itemCache');
                items.clear();
                for (const item of finalItems) {
                    items.put(item.itemType === PigItemType.aPackage ? (item as APackage).getWithProxies() : item.get(), item.id);
                }
                tx.objectStore('assetCache').put(finalAssets, 'assets');
            } catch (error) {
                tx.abort();
                reject(error);
            }
        });
    } finally {
        db.close();
    }
    cache.items = finalItems;
    cache.initialized = true;
    cache.loadError = null;
    assetCache.assets = finalAssets;
    assetCache.initialized = true;
    assetCache.loadError = null;
    return { selectedCount, dependencyCount: imports.length - selectedCount };
}
