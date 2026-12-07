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

export interface ImportSummary {
    selectedCount: number;
    dependencyCount: number;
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

/** Serialize imports so each transaction stages against the preceding committed graph. */
export async function commitImport(results: IRsp<unknown>[], stagedAssets: IAsset[], mode: ImportMode): Promise<ImportSummary> {
    const previous = importQueue;
    let release!: () => void;
    importQueue = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try {
        return await commitStagedImport(results, stagedAssets, mode);
    } finally {
        release();
    }
}

/** Validate a detached effective graph and persist items and assets in one IndexedDB transaction. */
async function commitStagedImport(results: IRsp<unknown>[], stagedAssets: IAsset[], mode: ImportMode): Promise<ImportSummary> {
    if (!results.length) throw new Error('No packages were imported.');
    const failures = results.filter(result => !result.ok);
    if (failures.length) throw new Error(failures.map(result => `${result.statusText} (${result.status})`).join('\n'));

    const selectedCount = results.length;
    stagedAssets = [...stagedAssets];
    results = await resolvePackageImports(results, stagedAssets);

    const cache = ItemCache();
    const assetCache = AssetCache();
    const existing = mode === 'update' ? await cache.get() : [];
    const existingAssets = mode === 'update' ? await assetCache.get() : [];
    if (mode === 'update' && (cache.loadError || assetCache.loadError)) {
        throw new Error(`Cannot update caches after storage load failed: ${cache.loadError || assetCache.loadError}`);
    }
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
    for (const result of results) {
        if (!Array.isArray(result.response) || !(result.response[0] instanceof APackage)) {
            throw new Error('Import did not return a package.');
        }
        for (const item of result.response as TPigItem[]) collect(item);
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

    const referenceItems = Array.from(records.values());
    for (const item of referenceItems) {
        if (item.itemType !== PigItemType.aPackage) continue;
        const pkg = item as APackage;
        const result = pkg.validate(pkg.get() as IAPackage, { referenceItems });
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
    return { selectedCount, dependencyCount: results.length - selectedCount };
}
