import * as fs from 'fs';
import * as path from 'path';
import { transformRas30TypesToCascara } from '../../../scripts/ras30-to-cas';

type Definition = {
    '@id': string;
    '@type': string;
    'cas:itemType': { '@id': string };
    'cas:specializes': { '@id': string };
};

const kinds = ['Entity', 'Relationship', 'Property', 'Link'] as const;

function checkHierarchy(graph: Definition[]): void {
    for (const kind of kinds) {
        const baseId = `ras30:${kind}`;
        const definitions = graph.filter(item => item['cas:itemType']['@id'] === `cas:${kind}`);
        const bases = definitions.filter(item => item['@id'] === baseId);
        expect(bases).toHaveLength(1);
        expect(bases[0]['cas:specializes']).toEqual({ '@id': `cas:${kind}` });
        for (const definition of definitions.filter(item => item['@id'] !== baseId)) {
            expect(definition['cas:specializes']).toEqual({ '@id': baseId });
        }
        if (kind !== 'Relationship') expect(definitions.length).toBeGreaterThan(1);
    }
}

test('generates RAS definitions under their corresponding base classes', () => {
    const generated = transformRas30TypesToCascara();
    const graph = generated['@graph'] as Definition[];
    checkHierarchy(graph);
    expect(graph.slice(0, 4).map(item => item['@id'])).toEqual([
        'ras30:Entity', 'ras30:Relationship', 'ras30:Property', 'ras30:Link'
    ]);
});

test('generates exact enumeration patterns and source string constraints', () => {
    const graph = transformRas30TypesToCascara()['@graph'] as Record<string, unknown>[];
    const property = (id: string) => {
        const found = graph.find(item => item['@id'] === id);
        if (!found) throw new Error(`Missing property ${id}`);
        return found;
    };
    const schema = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../design/RAS_30_Tramsformation/schema/RAS3.0_Core_Schema.json'), 'utf8'));
    for (const [id, values] of [
        ['ras30:AssetId.idScheme', schema.properties.identityAndIntent.properties.assetId.properties.idScheme.enum as string[]],
        ['ras30:LifecycleStatus.state', schema.properties.versioningAndLifecycle.properties.lifecycleStatus.properties.state.enum as string[]],
        ['ras30:GovernanceAndProvenance.lineageRelationship', schema.properties.governanceAndProvenance.properties.lineageRelationship.enum as string[]]
    ] as const) {
        const source = String(property(id)['sh:pattern']);
        expect(source).toBe(`^(${values.join('|')})$`);
        const pattern = new RegExp(source);
        for (const value of values) expect(pattern.test(value)).toBe(true);
        for (const invalid of ['', 'invalid', `${values[0]}extra`]) expect(pattern.test(invalid)).toBe(false);
    }
    expect(property('ras30:DescriptionPurpose.summary')['sh:maxLength']).toBe(schema.properties.identityAndIntent.properties.descriptionPurpose.properties.summary.maxLength);
    expect(property('ras30:Contact.contactUri')['sh:pattern']).toBe(schema.properties.stewardshipAndAccess.properties.contact.properties.contactUri.pattern);
    expect(property('ras30:License.licenseUrl')['sh:datatype']).toEqual({ '@id': 'xs:string' });
});

test('escapes enumeration values in generated patterns', () => {
    const graph = transformRas30TypesToCascara([{ name: 'Test', attributes: [
        { name: 'value', datatype: 'xs:string', cardinality: 'required', enumValues: ['a.b', 'x|y', 'a+b'] }
    ], compositions: [] }])['@graph'] as Record<string, unknown>[];
    const item = graph.find(value => value['@id'] === 'ras30:Test.value');
    const pattern = new RegExp(String(item?.['sh:pattern']));
    for (const value of ['a.b', 'x|y', 'a+b']) expect(pattern.test(value)).toBe(true);
    for (const value of ['axb', 'x', 'aaab']) expect(pattern.test(value)).toBe(false);
});

test('checked-in RAS ontology matches the type generator', () => {
    const filename = path.resolve(__dirname, '../ontology/ras30/ras30.cas.jsonld');
    const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
    const infrastructure = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../semantic-infrastructure/CASCaRA_Semantic_Infrastructure.cas.jsonld'), 'utf8'));
    const generated = transformRas30TypesToCascara();
    expect(saved['@context'].cas).toBe(infrastructure['@context'].cas);
    expect(saved['@context'].cas).toBe('https://product-information-graph.org/semantic-infrastructure/2026-12-17/');
    expect(saved['cas:import']).toEqual([{ '@id': `${infrastructure['@context'].cas}CASCaRA_Semantic_Infrastructure.cas.jsonld` }]);
    delete saved['dcterms:modified'];
    delete generated['dcterms:modified'];
    expect(saved).toEqual(generated);
    checkHierarchy(saved['@graph']);
});
