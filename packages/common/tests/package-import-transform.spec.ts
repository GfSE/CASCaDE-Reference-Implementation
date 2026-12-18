/** @jest-environment node */
import { DEF } from '../src/lib/definitions';
import { MVF } from '../src/lib/mvf';
import { getJSONLD } from '../src/export/jsonld/getJSONLD';
import { getXML } from '../src/export/xml/getXML';
import { JsonldImporter } from '../src/import/jsonld/import-jsonld';
import { XmlImporter } from '../src/import/xml/import-xml';
import { APackage, TPigItem } from '../src/schema/pig/ts/pig-metaclasses';

const one = 'https://example.org/infrastructure.cas.jsonld';
const two = 'https://example.org/ontology.cas.xml';
const three = 'https://example.org/other.cas.xml';
const jsonld = {
    '@context': { cas: DEF.casPath, d: 'https://example.org/data#', o: 'https://example.org/ontology#', owl: 'http://www.w3.org/2002/07/owl#' },
    '@id': 'd:package', '@type': 'cas:Package', 'cas:itemType': { '@id': 'cas:aPackage' },
    'dcterms:modified': '2026-12-07T12:00:00Z',
    '@graph': [{ '@id': 'cas:Package', '@type': 'owl:Class', 'cas:itemType': { '@id': 'cas:Entity' }, 'dcterms:title': [{ '@value': 'Package' }] }]
};
const xml = (imports: string) => `<cas:aPackage xmlns:cas="${DEF.casPath}" xmlns:d="https://example.org/data#" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#" xmlns:dcterms="http://purl.org/dc/terms/" id="d:package" rdf:type="cas:Package">
    <dcterms:modified>2026-12-07T12:00:00Z</dcterms:modified>${imports}
    <graph><cas:Entity id="cas:Package" rdf:type="owl:Class"><dcterms:title>Package</dcterms:title></cas:Entity></graph>
</cas:aPackage>`;
const options = { checkConstraints: [] };

function equivalentPackage(instanceOf: string) {
    const graph = [
        ...jsonld['@graph'],
        {
            '@id': 'd:item', '@type': instanceOf, 'cas:itemType': { '@id': 'cas:anEntity' },
            'dcterms:title': [{ '@value': 'Test item' }], 'dcterms:modified': '2026-12-07T12:00:00Z'
        }
    ];
    const document = { ...jsonld, '@graph': graph };
    const xmlDocument = xml('').replace('</graph>', `<cas:anEntity id="d:item" rdf:type="${instanceOf}"><dcterms:title>Test item</dcterms:title><dcterms:modified>2026-12-07T12:00:00Z</dcterms:modified></cas:anEntity></graph>`);
    return { document, xmlDocument };
}

test.each(['cas:Package', 'o:Missing'])('applies the same consistency checks to JSON-LD and XML (%s)', async instanceOf => {
    const { document, xmlDocument } = equivalentPackage(instanceOf);
    const [jsonResult] = await JsonldImporter.import(new Blob([JSON.stringify(document)]));
    const [xmlResult] = await XmlImporter.import(new Blob([xmlDocument]));

    expect(jsonResult.ok).toBe(xmlResult.ok);
    expect(jsonResult.status).toBe(xmlResult.status);
    if (instanceOf === 'cas:Package') {
        expect(jsonResult.ok).toBe(true);
    } else {
        expect(jsonResult.ok).toBe(false);
        expect(jsonResult.statusText).toContain('o:Missing');
        expect(xmlResult.statusText).toContain('o:Missing');
    }
});

test('maps native import vocabulary in both directions', () => {
    expect(MVF.fromJSONLD.get('cas:import')).toBe('import');
    expect(MVF.toJSONLD.get('import')).toBe('cas:import');
    expect(MVF.fromXML.get('cas:import')).toBe('import');
    expect(MVF.fromXML.get('owl:imports')).toBe('import');
    expect(MVF.toXML.get('import')).toBe('cas:import');
});

test.each([{ imports: [] }, { imports: [one] }, { imports: [one, two] }])('imports JSON-LD package references $imports', ({ imports }) => {
    const pkg = new APackage().setJSONLD({ ...jsonld, 'cas:import': imports.map(uri => ({ '@id': uri })) }, options);
    expect(pkg.status().ok).toBe(true);
    expect(pkg.get().import).toEqual(imports);
    expect(pkg.get().hasProperty).toBeUndefined();
    const exported = getJSONLD(pkg);
    expect(typeof exported).toBe('object');
    if (typeof exported === 'string') throw new Error('Expected JSON-LD object');
    expect(exported['cas:import']).toEqual(imports.map(uri => ({ '@id': uri })));
});

test.each([
    { imports: undefined },
    { imports: [] as string[] },
    { imports: [one] },
    { imports: [one, 'https://example.org/types.cas.xml?first=1&second=2', one] }
])('exports and reimports XML package references $imports', async ({ imports }) => {
    const pkg = new APackage().setXML(xml(''), options);
    expect(pkg.status().ok).toBe(true);
    pkg.import = imports;

    const exported = getXML(pkg);
    const elements = [...exported.matchAll(/<cas:import>(.*?)<\/cas:import>/g)].map(match => match[1]);
    expect(elements).toEqual((imports ?? []).map(uri => uri.replace(/&/g, '&amp;')));
    const [result] = await XmlImporter.import(new Blob([exported]), { deferConstraintChecks: true });
    expect(result.ok).toBe(true);
    const imported = (result.response as TPigItem[])[0] as APackage;
    expect(imported.import ?? []).toEqual(imports ?? []);
});

test('imports mixed XML references in document order', () => {
    const pkg = new APackage().setXML(xml(`<owl:imports rdf:resource="${one}"/><cas:import>${two}</cas:import><owl:imports>${three}</owl:imports>`), options);
    expect(pkg.status().ok).toBe(true);
    expect(pkg.get().import).toEqual([one, two, three]);
    expect(pkg.get().hasProperty).toBeUndefined();
});

test('importers preserve dependencies without fetching them', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    try {
        const ldBlob = new Blob([JSON.stringify({ ...jsonld, 'cas:import': [{ '@id': one }] })]);
        const xmlBlob = new Blob([xml(`<owl:imports rdf:resource="${one}"/><cas:import>${two}</cas:import>`)]);
        const [ldResult] = await JsonldImporter.import(ldBlob, { deferConstraintChecks: true });
        const [xmlResult] = await XmlImporter.import(xmlBlob, { deferConstraintChecks: true });
        expect(ldResult.ok).toBe(true);
        expect(xmlResult.ok).toBe(true);
        expect(((ldResult.response as TPigItem[])[0] as APackage).import).toEqual([one]);
        expect(((xmlResult.response as TPigItem[])[0] as APackage).import).toEqual([one, two]);
        expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
        fetchSpy.mockRestore();
    }
});

test.each(['cas:import', 'owl:imports'])('imports one %s XML element as an array', name => {
    const pkg = new APackage().setXML(xml(`<${name}>${one}</${name}>`), options);
    expect(pkg.status().ok).toBe(true);
    expect(pkg.import).toEqual([one]);
});

test('omitted references remain absent and reset on reuse', () => {
    const pkg = new APackage().setXML(xml(`<cas:import>${one}</cas:import>`), options);
    pkg.setXML(xml(''), options);
    expect(pkg.status().ok).toBe(true);
    expect(pkg.import).toBeUndefined();
    pkg.setJSONLD(jsonld, options);
    expect(pkg.status().ok).toBe(true);
    expect(pkg.import).toBeUndefined();
});

test.each(['<cas:import/>', '<owl:imports>relative/path</owl:imports>', '<owl:imports rdf:resource="https://example.org/a">https://example.org/b</owl:imports>', '<cas:import><idRef>https://example.org/a</idRef></cas:import>'])('rejects invalid XML import %s', item => {
    const pkg = new APackage().setXML(xml(item), options);
    expect(pkg.status().ok).toBe(false);
    expect(pkg.status().statusText).toMatch(/import/);
});
