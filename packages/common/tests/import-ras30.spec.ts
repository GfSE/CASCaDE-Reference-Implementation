import * as fs from 'fs';
import * as path from 'path';
import { IRas30Core, Ras30Importer } from '../src/import/ras30/import-ras30';

const dataDir = path.resolve(__dirname, '../data/RAS30');
const infrastructure = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../ontology/Semantic-Infrastructure/CASCaRA-Semantic-Infrastructure.cas.jsonld'), 'utf8'));

function findJsonFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const filename = path.join(dir, entry.name);
        if (entry.isDirectory()) return findJsonFiles(filename);
        return entry.isFile() && entry.name.toLowerCase().endsWith('.json') ? [filename] : [];
    }).sort();
}

const jsonFiles = findJsonFiles(dataDir);

describe('RAS 3.0 transformation', () => {
    it('discovers RAS 3.0 JSON files', () => {
        expect(jsonFiles.length).toBeGreaterThan(0);
    });

    jsonFiles.forEach(filename => {
        it(`gives every entity a title or description and emits plain property values for ${path.relative(dataDir, filename)}`, () => {
            const data = JSON.parse(fs.readFileSync(filename, 'utf8')) as IRas30Core;
            const doc = Ras30Importer.transform(data, { modified: '2026-01-01T00:00:00Z' });
            const graph = doc['@graph'] as Record<string, unknown>[];
            expect(graph.length).toBeGreaterThan(0);
            expect(doc['@context']).toHaveProperty('cas', infrastructure['@context'].cas);
            expect(doc['@type']).toBe('cas:Manifest-RAS30');
            expect(doc).not.toHaveProperty('cas:hasRoot');
            const roots = graph.filter(item => item['@type'] === 'cas:PackageRoot');
            const core = graph.find(item => item['@type'] === 'ras30:Ras30core');
            expect(graph.find(item => item['@id'] === `${doc['@id']}-manifest`)).toBeUndefined();
            expect(roots).toHaveLength(1);
            expect(roots[0]['@id']).toBe(`${doc['@id']}-root`);
            expect(core).toBeDefined();
            expect(roots[0]['cas:lists']).toEqual([{ '@id': core?.['@id'], 'cas:itemType': { '@id': 'cas:aTargetLink' } }]);
            const expected = graph.filter(item => item !== core && item !== roots[0]).map(item => item['@id']);
            expect(core?.['cas:lists']).toEqual(expected.map(id => ({ '@id': id, 'cas:itemType': { '@id': 'cas:aTargetLink' } })));
            expect(new Set(expected).size).toBe(expected.length);
            for (const item of graph) {
                expect(item['dcterms:title'] || item['dcterms:description']).toBeTruthy();
                for (const value of Object.values(item)) {
                    if (!Array.isArray(value)) continue;
                    for (const entry of value) {
                        if (entry && typeof entry === 'object' && '@value' in entry) {
                            expect(entry).not.toHaveProperty('cas:itemType');
                        }
                    }
                }
            }
            const stewardship = graph.find(item => item['@type'] === 'ras30:StewardshipAndAccess');
            expect(stewardship?.['dcterms:title']).toEqual([{ '@value': 'Stewardship And Access' }]);
        });

        it(`labels optional governance without a lineage relationship for ${path.relative(dataDir, filename)}`, () => {
            const data = JSON.parse(fs.readFileSync(filename, 'utf8')) as IRas30Core;
            data.governanceAndProvenance = {};
            const doc = Ras30Importer.transform(data);
            const graph = doc['@graph'] as Record<string, unknown>[];
            expect(graph.find(item => item['@type'] === 'ras30:GovernanceAndProvenance')?.['dcterms:title'])
                .toEqual([{ '@value': 'Governance And Provenance' }]);
        });
    });
});
