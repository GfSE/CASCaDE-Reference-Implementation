/** @jest-environment node */
import { createPinia, setActivePinia } from 'pinia';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import * as fs from 'fs';
import * as path from 'path';
import { APackage, AProperty, PigItemType } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { JsonldImporter } from '../../common/src/import/jsonld/import-jsonld';
import { XmlImporter } from '../../common/src/import/xml/import-xml';
import { Ras30Importer } from '../../common/src/import/ras30/import-ras30';
import { ItemCache } from '../src/stores/item-cache';
import { AssetCache } from '../src/stores/asset-cache';
import { commitImport, deleteLoadedGraph } from '../src/plugins/import/import-transaction';

function packageResult(id: string, graph: object[], includePackageClass = true) {
    const pkg = new APackage().setJSONLD({
        '@context': { cas: 'https://example.org/cas#', d: 'https://example.org/data#', o: 'https://example.org/ontology#', owl: 'http://www.w3.org/2002/07/owl#' },
        '@id': id, '@type': 'cas:Package', 'cas:itemType': { '@id': 'cas:aPackage' },
        'dcterms:modified': '2026-01-01T00:00:00Z', '@graph': includePackageClass ? [packageClass, entityRoot, ...graph] : graph
    }, { checkConstraints: [] });
    return { ...pkg.status(), response: pkg.getItems() };
}

const packageClass = {
    '@id': 'cas:Package', '@type': 'owl:Class', 'cas:itemType': { '@id': 'cas:Entity' },
    'dcterms:title': [{ '@value': 'Package' }]
};
const entityRoot = {
    '@id': 'cas:Entity', '@type': 'owl:Class', 'cas:itemType': { '@id': 'cas:Entity' },
    'dcterms:title': [{ '@value': 'Entity' }]
};
const entityClass = {
    '@id': 'o:Type', '@type': 'owl:Class', 'cas:itemType': { '@id': 'cas:Entity' },
    'cas:specializes': { '@id': 'cas:Entity' }, 'dcterms:title': [{ '@value': 'Type' }]
};
const entity = {
    '@id': 'd:item', '@type': 'o:Type', 'cas:itemType': { '@id': 'cas:anEntity' },
    'dcterms:title': [{ '@value': 'Item' }], 'dcterms:modified': '2026-01-01T00:00:00Z'
};

beforeEach(() => {
    Object.defineProperty(global, 'indexedDB', { configurable: true, value: new IDBFactory() });
    setActivePinia(createPinia());
    ItemCache().initialized = true;
    AssetCache().initialized = true;
});

test('rejects a failed package without modifying either cache', async () => {
    const itemCache = ItemCache();
    const assetCache = AssetCache();
    const previousItems = itemCache.items;
    const previousAssets = assetCache.assets;
    await expect(commitImport([
        packageResult('d:one', [entityClass]),
        { ok: false, status: 600, statusText: 'broken' }
    ], [], 'replace')).rejects.toThrow('broken');
    expect(itemCache.items).toBe(previousItems);
    expect(assetCache.assets).toBe(previousAssets);
});

test('rejects an unresolved cross-package reference without modifying the cache', async () => {
    const previousItems = ItemCache().items;
    await expect(commitImport([packageResult('d:one', [entity])], [], 'replace')).rejects.toThrow();
    expect(ItemCache().items).toBe(previousItems);
});

test('rejects a missing package class without modifying either cache', async () => {
    const previousItems = ItemCache().items;
    const previousAssets = AssetCache().assets;
    await expect(commitImport([packageResult('d:one', [entityClass], false)], [], 'replace')).rejects.toThrow("Package class 'cas:Package' of aPackage 'd:one' could not be resolved: class 'cas:Package' not found");
    expect(ItemCache().items).toBe(previousItems);
    expect(AssetCache().assets).toBe(previousAssets);
});

test('rejects an entity with incomplete class ancestry without modifying either cache', async () => {
    const previousItems = ItemCache().items;
    const previousAssets = AssetCache().assets;
    const invalidClass = { ...entityClass, 'cas:specializes': { '@id': 'o:Missing' } };
    await expect(commitImport([packageResult('d:one', [entity, invalidClass])], [], 'replace'))
        .rejects.toThrow("specializes: o:Missing - not found in loaded or staged graph");
    expect(ItemCache().items).toBe(previousItems);
    expect(AssetCache().assets).toBe(previousAssets);
});

test.each(['together', 'update'] as const)('resolves a package class from another package: %s', async mode => {
    const types = packageResult('d:types', [entityClass]);
    const data = packageResult('d:data', [entity], false);
    if (mode === 'together') {
        await expect(commitImport([data, types], [], 'replace')).resolves.toEqual({ selectedCount: 2, dependencyCount: 0 });
    } else {
        await commitImport([types], [], 'replace');
        setActivePinia(createPinia());
        await expect(commitImport([data], [], 'update')).resolves.toEqual({ selectedCount: 1, dependencyCount: 0 });
    }
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    expect(ItemCache().packages.find(item => item.id === 'd:data')?.status().ok).toBe(true);
});

test('rejects a wrong staged type even when a loaded definition would match', async () => {
    await commitImport([packageResult('d:types', [entityClass])], [], 'replace');
    const previousItems = ItemCache().items;
    const wrongType = {
        '@id': 'o:Type', '@type': 'owl:DatatypeProperty', 'cas:itemType': { '@id': 'cas:Property' },
        'dcterms:title': [{ '@value': 'Wrong type' }], 'sh:datatype': { '@id': 'xs:string' }
    };
    await expect(commitImport([packageResult('d:data', [entity], false), packageResult('d:wrong', [wrongType])], [], 'update'))
        .rejects.toThrow(/o:Type.*expected cas:Entity/);
    expect(ItemCache().items).toBe(previousItems);
});

test('enforces requireLoadedTypes for context references during import', async () => {
    const result = packageResult('d:context', []);
    const pkg = result.response[0] as APackage;
    if (!Array.isArray(pkg.context)) throw new Error('Expected normalized namespace context');
    pkg.context.push({ tag: 'dcterms:', uri: 'http://purl.org/dc/terms/' });
    pkg.hasProperty = [new AProperty().set({ itemType: PigItemType.aProperty, instanceOf: 'dcterms:contributor', value: 'test' })];
    await expect(commitImport([result], [], 'replace', { requireLoadedTypes: true })).rejects.toThrow(/dcterms:contributor/);
    expect(ItemCache().items).toHaveLength(0);
    await expect(commitImport([result], [], 'replace')).resolves.toEqual({ selectedCount: 1, dependencyCount: 0 });
});

test('validates cross-package references and leaves caches unchanged on persistence failure', async () => {
    const previousItems = ItemCache().items;
    Object.defineProperty(global, 'indexedDB', { configurable: true, value: {
        open() {
            const request: { error: Error; onerror?: () => void } = { error: new Error('storage unavailable') };
            queueMicrotask(() => request.onerror?.());
            return request;
        }
    } });
    await expect(commitImport([
        packageResult('d:instances', [entity]),
        packageResult('d:types', [entityClass])
    ], [], 'replace')).rejects.toThrow('storage unavailable');
    expect(ItemCache().items).toBe(previousItems);
});

test('commits packages together and resolves loaded graph references on update', async () => {
    const asset = { filename: 'image.png', extension: '.png', mimeType: 'image/png', blob: new Blob(['image']) };
    await commitImport([packageResult('d:types', [entityClass])], [asset], 'replace');
    AssetCache().assets = [];
    AssetCache().initialized = false;
    await commitImport([packageResult('d:instances', [entity])], [], 'update');
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:types', 'd:instances', 'o:Type', 'd:item']));
    expect(AssetCache().assets.map(item => item.filename)).toEqual(['image.png']);

    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    await AssetCache().loadFromStorage();
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:types', 'd:instances', 'o:Type', 'd:item']));
    expect(ItemCache().packages.find(item => item.id === 'd:instances')?.status().ok).toBe(true);
    expect(AssetCache().assets.map(item => item.filename)).toEqual(['image.png']);
});

test.each([
    undefined,
    [],
    ['https://example.org/infrastructure.cas.jsonld', 'https://example.org/ontology.cas.xml']
])('preserves package imports through persistence: %j', async imports => {
    const result = packageResult('d:types', [entityClass]);
    const pkg = result.response[0] as APackage;
    pkg.set({ ...pkg.get(), import: imports }, { checkConstraints: [] });
    expect(pkg.status().ok).toBe(true);
    expect(pkg.get().import).toEqual(imports);
    expect(pkg.getWithProxies().import).toEqual(imports);

    const jsonSpy = jest.spyOn(JsonldImporter, 'import').mockResolvedValue([packageResult('d:json-dependency', [entityClass])]);
    const xmlSpy = jest.spyOn(XmlImporter, 'import').mockResolvedValue([packageResult('d:xml-dependency', [entityClass])]);
    try {
        await commitImport([{ ...pkg.status(), response: pkg.getItems() }], [], 'replace');
        setActivePinia(createPinia());
        await ItemCache().loadFromStorage();
        const restored = ItemCache().packages.find(item => item.id === 'd:types');
        expect(restored?.status().ok).toBe(true);
        expect(restored?.get().import).toEqual(imports);

        await commitImport([packageResult('d:other', [entity], false)], [], 'update');
        setActivePinia(createPinia());
        await ItemCache().loadFromStorage();
        expect(ItemCache().packages.find(item => item.id === 'd:types')?.get().import).toEqual(imports);
    } finally {
        jsonSpy.mockRestore();
        xmlSpy.mockRestore();
    }
});

test('invalid replacement preserves persisted items and assets', async () => {
    const asset = { filename: 'image.png', extension: '.png', mimeType: 'image/png', blob: new Blob(['image']) };
    await commitImport([packageResult('d:types', [entityClass])], [asset], 'replace');
    await expect(commitImport([packageResult('d:instances', [entity])], [], 'replace')).rejects.toThrow();
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    await AssetCache().loadFromStorage();
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:types', 'o:Type']));
    expect(AssetCache().assets.map(item => item.filename)).toEqual(['image.png']);
});

test('aborts both stores when writing assets throws synchronously', async () => {
    const asset = { filename: 'original.png', extension: '.png', mimeType: 'image/png', blob: new Blob(['image']) };
    await commitImport([packageResult('d:types', [entityClass])], [asset], 'replace');
    const previousItems = ItemCache().items;
    const previousAssets = AssetCache().assets;
    const put = IDBObjectStore.prototype.put;
    const spy = jest.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
        if (this.name === 'assetCache') throw new Error('asset write failed');
        return put.apply(this, args);
    });
    try {
        await expect(commitImport([packageResult('d:other', [entityClass])], [], 'replace')).rejects.toThrow('asset write failed');
    } finally {
        spy.mockRestore();
    }
    expect(ItemCache().items).toBe(previousItems);
    expect(AssetCache().assets).toBe(previousAssets);
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    await AssetCache().loadFromStorage();
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:types', 'o:Type']));
    expect(AssetCache().assets.map(item => item.filename)).toEqual(['original.png']);
});

test('deletes graph and lazily loaded assets from memory and persistent storage', async () => {
    const asset = { filename: 'original.png', extension: '.png', mimeType: 'image/png', blob: new Blob(['image']) };
    await commitImport([packageResult('d:types', [entityClass])], [asset], 'replace');
    AssetCache().assets = [];
    AssetCache().initialized = false;
    await deleteLoadedGraph();
    expect(ItemCache().items).toEqual([]);
    expect(AssetCache().assets).toEqual([]);
    expect(AssetCache().initialized).toBe(true);
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    await AssetCache().loadFromStorage();
    expect(ItemCache().items).toEqual([]);
    expect(AssetCache().assets).toEqual([]);
});

test('rolls back both stores and preserves memory when graph deletion fails', async () => {
    const asset = { filename: 'original.png', extension: '.png', mimeType: 'image/png', blob: new Blob(['image']) };
    await commitImport([packageResult('d:types', [entityClass])], [asset], 'replace');
    const items = ItemCache().items;
    const assets = AssetCache().assets;
    const clear = IDBObjectStore.prototype.clear;
    const spy = jest.spyOn(IDBObjectStore.prototype, 'clear').mockImplementation(function (this: IDBObjectStore) {
        if (this.name === 'assetCache') throw new Error('asset deletion failed');
        return clear.call(this);
    });
    try {
        await expect(deleteLoadedGraph()).rejects.toThrow('asset deletion failed');
    } finally {
        spy.mockRestore();
    }
    expect(ItemCache().items).toBe(items);
    expect(AssetCache().assets).toBe(assets);
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    await AssetCache().loadFromStorage();
    expect(ItemCache().items.map(item => item.id)).toContain('d:types');
    expect(AssetCache().assets.map(item => item.filename)).toEqual(['original.png']);
});

test('serializes graph deletion with imports in invocation order', async () => {
    await Promise.all([commitImport([packageResult('d:types', [entityClass])], [], 'replace'), deleteLoadedGraph()]);
    expect(ItemCache().items).toEqual([]);
    await Promise.all([deleteLoadedGraph(), commitImport([packageResult('d:types', [entityClass])], [], 'replace')]);
    expect(ItemCache().items.map(item => item.id)).toContain('d:types');
});

test('stages nested packages whose type is defined in the enclosing graph', async () => {
    const parent = packageResult('d:parent', []);
    const child = packageResult('d:child', [entityClass], false);
    (parent.response[0] as APackage).graph.push(child.response[0]);
    await commitImport([parent], [], 'replace');
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:parent', 'd:child', 'o:Type']));
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:parent', 'd:child', 'o:Type']));
    expect(ItemCache().packages.find(item => item.id === 'd:child')?.status().ok).toBe(true);
});

test('rejects cyclic nested packages', async () => {
    const parent = packageResult('d:parent', []);
    const pkg = parent.response[0] as APackage;
    pkg.graph.push(pkg);
    await expect(commitImport([parent], [], 'replace')).rejects.toThrow('Cyclic nested package');
    expect(ItemCache().items).toHaveLength(0);
});

test('serializes simultaneous updates', async () => {
    await commitImport([packageResult('d:types', [entityClass])], [], 'replace');
    await Promise.all([
        commitImport([packageResult('d:one', [entity])], [], 'update'),
        commitImport([packageResult('d:two', [])], [], 'update')
    ]);
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:one', 'd:two']));
});

test('rejects packages using the same prefix for different namespaces', async () => {
    const first = packageResult('d:first', [entityClass]);
    const second = packageResult('d:second', [entity]);
    const pkg = second.response[0] as APackage;
    if (!Array.isArray(pkg.context)) throw new Error('Expected normalized namespace context');
    pkg.context = pkg.context.map(ns => ns.tag === 'd:' ? { ...ns, uri: 'https://other.example/data#' } : ns);
    await expect(commitImport([first, second], [], 'replace')).rejects.toThrow('Conflicting namespace');
    expect(ItemCache().items).toHaveLength(0);
});

test.each(['together', 'update'] as const)('imports RAS data and semantic ontologies: %s', async mode => {
    const common = path.resolve(__dirname, '../../common');
    const ontologyFiles = [
        path.join(common, 'ontology/ras30/ras30.cas.jsonld'),
        path.join(common, 'semantic-infrastructure/CASCaRA_Semantic_Infrastructure.cas.jsonld')
    ];
    const ontologies = (await Promise.all(ontologyFiles.map(file => JsonldImporter.import(file, { deferConstraintChecks: true })))).flat();
    const dataDir = path.join(common, 'data/RAS30');
    const files = fs.readdirSync(dataDir).filter(file => file.toLowerCase().endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    const data = (await Promise.all(files.map(file => Ras30Importer.import(path.join(dataDir, file), { deferConstraintChecks: true })))).flat();
    if (mode === 'update') {
        await commitImport(ontologies, [], 'replace');
        setActivePinia(createPinia());
        await ItemCache().loadFromStorage();
        await expect(commitImport(data, [], 'update')).resolves.toEqual({ selectedCount: data.length, dependencyCount: 0 });
    } else {
        await expect(commitImport([...data, ...ontologies], [], 'replace')).resolves.toEqual({ selectedCount: data.length + ontologies.length, dependencyCount: 0 });
    }
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    const manifests = ItemCache().packages.filter(pkg => pkg.id.endsWith('-package'));
    expect(manifests).toHaveLength(files.length);
    for (const pkg of manifests) {
        expect(pkg.status().ok).toBe(true);
        const root = pkg.graph.find(item => item.itemType === 'cas:anEntity' && item.instanceOf === 'cas:PackageRoot');
        const core = pkg.graph.find(item => item.itemType === 'cas:anEntity' && item.instanceOf === 'ras30:Ras30core');
        expect(pkg.graph.find(item => item.id === `${pkg.id}-manifest`)).toBeUndefined();
        if (!root || !('hasTargetLink' in root) || !core || !('hasTargetLink' in core)) {
            throw new Error('Expected package root and RAS core entities');
        }
        expect(root.hasTargetLink.filter(link => link.instanceOf === 'cas:lists').map(link => link.idRef)).toEqual([core.id]);
        const listed = core.hasTargetLink.filter(link => link.instanceOf === 'cas:lists').map(link => link.idRef);
        expect(listed).toEqual(pkg.graph.filter(item => item.itemType === 'cas:anEntity' && item.id !== root.id && item.id !== core.id).map(item => item.id));
    }
});
