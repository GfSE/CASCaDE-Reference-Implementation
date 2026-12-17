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

test('checked-in RAS ontology matches the type generator', () => {
    const filename = path.resolve(__dirname, '../ontology/ras30/ras30.cas.jsonld');
    const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
    const infrastructure = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../ontology/Semantic-Infrastructure/CASCaRA-Semantic-Infrastructure.cas.jsonld'), 'utf8'));
    const generated = transformRas30TypesToCascara();
    expect(saved['@context'].cas).toBe(infrastructure['@context'].cas);
    expect(saved['@context'].cas).toBe('https://product-information-graph.org/semantic-infrastructure/2026-12-17/cas-jsonld/');
    delete saved['dcterms:modified'];
    delete generated['dcterms:modified'];
    expect(saved).toEqual(generated);
    checkHierarchy(saved['@graph']);
});
