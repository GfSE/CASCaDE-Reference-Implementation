/** @jest-environment node */
import { createPinia, setActivePinia } from 'pinia';
import { IDBFactory } from 'fake-indexeddb';
import { strToU8, zipSync } from 'fflate';
import * as fs from 'fs';
import * as path from 'path';
import { APackage } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { FmiImporter } from '../../common/src/import/fmi/import-fmi';
import { JsonldImporter } from '../../common/src/import/jsonld/import-jsonld';
import { ReqifImporter } from '../../common/src/import/reqif/import-reqif';
import { XmlImporter } from '../../common/src/import/xml/import-xml';
import { ItemCache } from '../src/stores/item-cache';
import { AssetCache, IAsset } from '../src/stores/asset-cache';
import { commitImport } from '../src/plugins/import/import-transaction';
import { resolvePackageImports } from '../src/plugins/import/resolve-package-imports';

const xmlUrl = 'https://example.org/types.cas.xml';
const zipUrl = 'https://example.org/base.cas.jsonld.zip';
const context = { cas: 'https://example.org/cas#', d: 'https://example.org/data#', o: 'https://example.org/ontology#', owl: 'http://www.w3.org/2002/07/owl#' };
const rootClass = { '@id': 'cas:Entity', '@type': 'owl:Class', 'cas:itemType': { '@id': 'cas:Entity' }, 'dcterms:title': [{ '@value': 'Entity' }] };
const packageClass = { '@id': 'cas:Package', '@type': 'owl:Class', 'cas:itemType': { '@id': 'cas:Entity' }, 'dcterms:title': [{ '@value': 'Package' }] };
const baseDoc = {
    '@context': context, '@id': 'd:base', '@type': 'cas:Package', 'cas:itemType': { '@id': 'cas:aPackage' },
    'dcterms:modified': '2026-01-01T00:00:00Z', '@graph': [rootClass, packageClass]
};
const typesXml = `<cas:aPackage xmlns:cas="${context.cas}" xmlns:d="${context.d}" xmlns:o="${context.o}" xmlns:owl="${context.owl}" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dcterms="http://purl.org/dc/terms/" id="d:types" rdf:type="cas:Package"><cas:import>${zipUrl}</cas:import><graph><cas:Entity id="o:Type" rdf:type="owl:Class"><dcterms:title>Type</dcterms:title><cas:specializes>cas:Entity</cas:specializes></cas:Entity></graph></cas:aPackage>`;

function root(imports: string[]) {
    const pkg = new APackage().setJSONLD({
        '@context': context, '@id': 'd:data', '@type': 'cas:Package', 'cas:itemType': { '@id': 'cas:aPackage' },
        'dcterms:modified': '2026-01-01T00:00:00Z', 'cas:import': imports.map(uri => ({ '@id': uri })),
        '@graph': [{ '@id': 'd:item', '@type': 'o:Type', 'cas:itemType': { '@id': 'cas:anEntity' }, 'dcterms:title': [{ '@value': 'Item' }], 'dcterms:modified': '2026-01-01T00:00:00Z' }]
    }, { checkConstraints: [] });
    return { ...pkg.status(), response: pkg.getItems() };
}

beforeEach(() => {
    Object.defineProperty(global, 'indexedDB', { configurable: true, value: new IDBFactory() });
    setActivePinia(createPinia());
    ItemCache().initialized = true;
    AssetCache().initialized = true;
});
afterEach(() => jest.restoreAllMocks());

const common = path.resolve(__dirname, '../../common');
const fmiDir = path.join(common, 'data', 'FMI');
const infrastructureUrl = 'https://product-information-graph.org/semantic-infrastructure/2026-12-17/CASCaRA-Semantic-Infrastructure.cas.jsonld';
const fmiModels = [...fs.readdirSync(fmiDir).filter(file => file.endsWith('.fmu')), 'plant_Euler_0_001.modelDescription.xml'];

test.each(fmiModels)('validates FMI model %s after loading semantic infrastructure', async model => {
    const infrastructure = fs.readFileSync(path.join(common, 'ontology', 'Semantic-Infrastructure', 'CASCaRA-Semantic-Infrastructure.cas.jsonld'));
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async input => {
        if (String(input) !== infrastructureUrl) throw new Error(`Unexpected request ${String(input)}`);
        return new Response(infrastructure);
    });
    const assets: IAsset[] = [];
    const results = await FmiImporter.import(path.join(fmiDir, model), { deferConstraintChecks: true, stageAssets: batch => assets.push(...batch) });
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe(0);
    if (!Array.isArray(results[0].response) || !(results[0].response[0] instanceof APackage)) throw new Error('Expected FMI package');
    const pkg = results[0].response[0];
    expect(pkg.import).toEqual([infrastructureUrl]);
    expect(pkg.context).toEqual(expect.arrayContaining([{ tag: 'cas:', uri: JSON.parse(infrastructure.toString())['@context'].cas }]));
    await expect(commitImport(results, assets, 'replace')).resolves.toEqual({ selectedCount: 1, dependencyCount: 1 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(ItemCache().packages.map(item => item.id)).toEqual(expect.arrayContaining([pkg.id, 'cas:CASCaRA-Semantic-Infrastructure']));
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    expect(ItemCache().packages.map(item => item.id)).toEqual(expect.arrayContaining([pkg.id, 'cas:CASCaRA-Semantic-Infrastructure']));
}, 30000);

test('does not commit an FMI package if its dependency cannot be loaded', async () => {
    const results = await FmiImporter.import(path.join(fmiDir, 'plant_Euler_0_001.modelDescription.xml'), { deferConstraintChecks: true });
    expect(results[0].status).toBe(0);
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('missing', { status: 404, statusText: 'Not Found' }));
    await expect(commitImport(results, [], 'replace')).rejects.toThrow(/Not Found/);
    expect(ItemCache().items).toHaveLength(0);
});

const reqifDir = path.join(common, 'data', 'ReqIF');
const reqifFiles = fs.readdirSync(reqifDir).filter(file => file.endsWith('.reqif'));

test.each(reqifFiles)('validates ReqIF document %s after loading semantic infrastructure', async file => {
    const infrastructure = fs.readFileSync(path.join(common, 'ontology', 'Semantic-Infrastructure', 'CASCaRA-Semantic-Infrastructure.cas.jsonld'));
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async input => {
        if (String(input) !== infrastructureUrl) throw new Error(`Unexpected request ${String(input)}`);
        return new Response(infrastructure);
    });
    const results = await ReqifImporter.import(path.join(reqifDir, file), { deferConstraintChecks: true });
    expect(results).toHaveLength(1);
    expect(results[0].status).toBe(0);
    if (!Array.isArray(results[0].response) || !(results[0].response[0] instanceof APackage)) throw new Error('Expected ReqIF package');
    const pkg = results[0].response[0];
    expect(pkg.import).toEqual([infrastructureUrl]);
    expect(pkg.context).toEqual(expect.arrayContaining([{ tag: 'cas:', uri: JSON.parse(infrastructure.toString())['@context'].cas }]));
    await expect(commitImport(results, [], 'replace')).resolves.toEqual({ selectedCount: 1, dependencyCount: 1 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(ItemCache().packages.map(item => item.id)).toEqual(expect.arrayContaining([pkg.id, 'cas:CASCaRA-Semantic-Infrastructure']));
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    expect(ItemCache().packages.map(item => item.id)).toEqual(expect.arrayContaining([pkg.id, 'cas:CASCaRA-Semantic-Infrastructure']));
}, 30000);

test('does not commit a ReqIF package if its dependency cannot be loaded', async () => {
    const results = await ReqifImporter.import(path.join(reqifDir, 'Related-Terms.reqif'), { deferConstraintChecks: true });
    expect(results[0].status).toBe(0);
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('missing', { status: 404, statusText: 'Not Found' }));
    await expect(commitImport(results, [], 'replace')).rejects.toThrow(/Not Found/);
    expect(ItemCache().items).toHaveLength(0);
});

test('loads recursive XML and zipped JSON-LD dependencies once before validation and persists them and assets', async () => {
    const archive = zipSync({ 'base.cas.jsonld': strToU8(JSON.stringify(baseDoc)), 'image.png': new Uint8Array([1, 2, 3]) });
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async input => {
        if (String(input) === xmlUrl) return new Response(typesXml);
        if (String(input) === zipUrl) return new Response(archive);
        throw new Error(`Unexpected request ${String(input)}`);
    });
    await expect(commitImport([root([xmlUrl, zipUrl])], [], 'replace')).resolves.toEqual({ selectedCount: 1, dependencyCount: 2 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:data', 'd:types', 'd:base', 'd:item', 'o:Type']));
    expect(AssetCache().assets.map(asset => asset.filename)).toContain('image.png');
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    await AssetCache().loadFromStorage();
    expect(ItemCache().packages.find(pkg => pkg.id === 'd:data')?.import).toEqual([xmlUrl, zipUrl]);
    expect(ItemCache().packages.find(pkg => pkg.id === 'd:types')?.import).toEqual([zipUrl]);
    expect(AssetCache().assets.map(asset => asset.filename)).toContain('image.png');
});

test('resolves a zipped XML dependency and a direct JSON-LD dependency', async () => {
    const xmlZip = 'https://example.org/types.cas.xml.zip?revision=1';
    const jsonUrl = 'https://example.org/base.cas.jsonld';
    const owlImportsXml = typesXml.replace(zipUrl, jsonUrl).replace(/cas:import/g, 'owl:imports');
    const archive = zipSync({ 'types.cas.xml': strToU8(owlImportsXml) });
    jest.spyOn(global, 'fetch').mockImplementation(async input => {
        if (String(input) === xmlZip) return new Response(archive);
        if (String(input) === jsonUrl) return new Response(JSON.stringify(baseDoc));
        throw new Error(`Unexpected request ${String(input)}`);
    });
    await expect(commitImport([root([xmlZip])], [], 'replace')).resolves.toEqual({ selectedCount: 1, dependencyCount: 2 });
    expect(ItemCache().items.map(item => item.id)).toEqual(expect.arrayContaining(['d:data', 'd:types', 'd:base', 'd:item', 'o:Type']));
});

test('failed dependency leaves memory and persistent data unchanged', async () => {
    const existing = new APackage().setJSONLD(baseDoc, { checkConstraints: [] });
    await commitImport([{ ...existing.status(), response: existing.getItems() }], [], 'replace');
    const items = ItemCache().items;
    const assets = AssetCache().assets;
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('missing', { status: 404, statusText: 'Not Found' }));
    await expect(commitImport([root([xmlUrl])], [], 'replace')).rejects.toThrow(/d:data.*Not Found/);
    expect(ItemCache().items).toBe(items);
    expect(AssetCache().assets).toBe(assets);
    setActivePinia(createPinia());
    await ItemCache().loadFromStorage();
    expect(ItemCache().packages.map(pkg => pkg.id)).toEqual(['d:base']);
});

test('rejects cyclic imports with the dependency chain', async () => {
    const cyclic = { ...baseDoc, 'cas:import': [{ '@id': zipUrl }] };
    const archive = zipSync({ 'base.cas.jsonld': strToU8(JSON.stringify(cyclic)) });
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(archive));
    await expect(commitImport([root([zipUrl])], [], 'replace')).rejects.toThrow(/Cyclic package import/);
    expect(ItemCache().items).toHaveLength(0);
});

test('validates dependencies before their importing packages and stops at the first error', async () => {
    const invalidBase = { ...baseDoc, '@graph': [packageClass, { ...rootClass, 'cas:specializes': { '@id': 'o:MissingBase' } }] };
    const invalidTypes = typesXml.replace('cas:Entity</cas:specializes>', 'o:MissingTypes</cas:specializes>');
    jest.spyOn(global, 'fetch').mockImplementation(async input => {
        if (String(input) === xmlUrl) return new Response(invalidTypes);
        if (String(input) === zipUrl) return new Response(zipSync({ 'base.cas.jsonld': strToU8(JSON.stringify(invalidBase)) }));
        throw new Error(`Unexpected request ${String(input)}`);
    });
    const previousItems = ItemCache().items;
    const previousAssets = AssetCache().assets;
    await expect(commitImport([root([xmlUrl])], [], 'replace')).rejects.toThrow(/d:base.*o:MissingBase/);
    expect(ItemCache().items).toBe(previousItems);
    expect(AssetCache().assets).toBe(previousAssets);
});

test('rejects unsupported schemes and file formats', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    await expect(commitImport([root(['ftp://example.org/types.cas.xml'])], [], 'replace')).rejects.toThrow(/must use HTTP or HTTPS/);
    await expect(commitImport([root(['https://example.org/types.ttl'])], [], 'replace')).rejects.toThrow(/unsupported format/);
    expect(fetchSpy).not.toHaveBeenCalled();
});

test.each(['.jsonld', '.xml', '.jsonld.zip', '.xml.zip', '.cas.jsonld.bak'])('rejects non-CASCaRA suffix %s before fetching', async suffix => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    await expect(commitImport([root([`https://example.org/package${suffix}?file=package.cas.xml`])], [], 'replace'))
        .rejects.toThrow(/unsupported format/);
    expect(fetchSpy).not.toHaveBeenCalled();
});

test.each([
    ['http://example.org/package.cas.jsonld', 'json'],
    ['https://example.org/package.CAS.JSONLD.ZIP?version=1', 'json'],
    ['https://example.org/package.cas.xml#section', 'xml'],
    ['https://example.org/package.CAS.XML.ZIP', 'xml']
])('accepts CASCaRA path %s', async (url, format) => {
    const pkg = new APackage().setJSONLD(baseDoc, { checkConstraints: [] });
    const result = [{ ...pkg.status(), response: pkg.getItems() }];
    const jsonSpy = jest.spyOn(JsonldImporter, 'import').mockResolvedValue(result);
    const xmlSpy = jest.spyOn(XmlImporter, 'import').mockResolvedValue(result);
    await expect(resolvePackageImports([root([url])], [])).resolves.toHaveLength(2);
    expect(jsonSpy).toHaveBeenCalledTimes(format === 'json' ? 1 : 0);
    expect(xmlSpy).toHaveBeenCalledTimes(format === 'xml' ? 1 : 0);
});

test.each([32, 33])('enforces the dependency depth limit for %i levels', async count => {
    const uri = (i: number) => `https://example.org/${i}.cas.jsonld`;
    jest.spyOn(JsonldImporter, 'import').mockImplementation(async source => {
        const index = Number(new URL(String(source)).pathname.slice(1).replace('.cas.jsonld', ''));
        const pkg = new APackage().setJSONLD({ ...baseDoc, 'cas:import': index + 1 < count ? [{ '@id': uri(index + 1) }] : [] }, { checkConstraints: [] });
        return [{ ...pkg.status(), response: pkg.getItems() }];
    });
    if (count === 32) await expect(resolvePackageImports([root([uri(0)])], [])).resolves.toHaveLength(33);
    else await expect(resolvePackageImports([root([uri(0)])], [])).rejects.toThrow(/depth exceeds 32/);
});

test.each([100, 101])('enforces the limit for %i distinct dependencies', async count => {
    const pkg = new APackage().setJSONLD(baseDoc, { checkConstraints: [] });
    const spy = jest.spyOn(JsonldImporter, 'import').mockResolvedValue([{ ...pkg.status(), response: pkg.getItems() }]);
    const urls = Array.from({ length: count }, (_, i) => `https://example.org/${i}.cas.jsonld`);
    if (count === 100) await expect(resolvePackageImports([root(urls)], [])).resolves.toHaveLength(101);
    else await expect(resolvePackageImports([root(urls)], [])).rejects.toThrow(/limit of 100 URLs/);
    expect(spy).toHaveBeenCalledTimes(100);
});
