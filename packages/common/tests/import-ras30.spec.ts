import * as fs from 'fs';
import * as path from 'path';
import { IRas30Core, Ras30Importer } from '../src/import/ras30/import-ras30';
import { PLI } from '../src/lib/platform-independence';
import { APackage } from '../src/schema/pig/ts/pig-metaclasses';

const dataDir = path.resolve(__dirname, '../data/RAS30');
const infrastructure = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../semantic-infrastructure/CASCaRA_Semantic_Infrastructure.cas.jsonld'), 'utf8'));

function findJsonFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const filename = path.join(dir, entry.name);
        if (entry.isDirectory()) return findJsonFiles(filename);
        return entry.isFile() && entry.name.toLowerCase().endsWith('.json') ? [filename] : [];
    }).sort();
}

const jsonFiles = findJsonFiles(dataDir);

function sample(): IRas30Core {
    return JSON.parse(fs.readFileSync(jsonFiles[0], 'utf8')) as IRas30Core;
}

async function importData(data: unknown) {
    const read = jest.spyOn(PLI, 'readFileAsText').mockResolvedValue({ ok: true, status: 0, response: JSON.stringify(data) });
    try {
        return (await Ras30Importer.import('test.json', { deferConstraintChecks: true }))[0];
    } finally {
        read.mockRestore();
    }
}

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
            expect(doc['cas:import']).toEqual([
                { '@id': 'https://product-information-graph.org/ontology/ras30.cas.jsonld.zip' }
            ]);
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

describe('RAS 3.0 source validation', () => {
    it('accepts valid samples and boundary-length Unicode text', async () => {
        for (const file of jsonFiles) expect((await importData(JSON.parse(fs.readFileSync(file, 'utf8')))).ok).toBe(true);
        const data = sample();
        data.identityAndIntent.descriptionPurpose.summary = '😀'.repeat(140);
        expect((await importData(data)).ok).toBe(true);
    });

    it.each([
        ['id scheme', (data: IRas30Core) => { Object.assign(data.identityAndIntent.assetId, { idScheme: 'OTHER' }); }, '/identityAndIntent/assetId/idScheme'],
        ['lifecycle state', (data: IRas30Core) => { Object.assign(data.versioningAndLifecycle.lifecycleStatus, { state: 'draft\n' }); }, '/versioningAndLifecycle/lifecycleStatus/state'],
        ['lineage relationship', (data: IRas30Core) => { data.governanceAndProvenance = { lineageRelationship: 'invalid' as 'derivesFrom' }; }, '/governanceAndProvenance/lineageRelationship'],
        ['summary length', (data: IRas30Core) => { data.identityAndIntent.descriptionPurpose.summary = '😀'.repeat(141); }, '/identityAndIntent/descriptionPurpose/summary'],
        ['contact pattern', (data: IRas30Core) => { data.stewardshipAndAccess.contact.contactUri = 'http://example.org'; }, '/stewardshipAndAccess/contact/contactUri'],
        ['URI format', (data: IRas30Core) => { data.stewardshipAndAccess.accessLocation.primaryUri = 'not a URI'; }, '/stewardshipAndAccess/accessLocation/primaryUri'],
        ['date format', (data: IRas30Core) => { data.versioningAndLifecycle.createdDate = '2026-02-30'; }, '/versioningAndLifecycle/createdDate'],
        ['missing required composition', (data: IRas30Core) => { Reflect.deleteProperty(data.identityAndIntent, 'assetId'); }, '/identityAndIntent'],
        ['extra root field', (data: IRas30Core) => { Object.assign(data, { extra: 'unexpected' }); }, '/']
    ])('rejects invalid %s before transformation', async (_name, mutate, location) => {
        const data = sample();
        mutate(data);
        const result = await importData(data);
        expect(result.ok).toBe(false);
        expect(result.statusText).toContain('RAS schema validation failed');
        expect(result.statusText).toContain(location);
    });

    it('enforces generated property constraints when validating the transformed graph', () => {
        const options = { checkConstraints: [] };
        const types = new APackage().setJSONLD(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../ontology/ras30/ras30.cas.jsonld'), 'utf8')), options);
        const base = new APackage().setJSONLD(infrastructure, options);
        const data = sample();
        const validate = () => {
            const pkg = new APackage().setJSONLD(Ras30Importer.transform(data), options);
            return pkg.validate(pkg.get(), { stagedItems: [...base.getItems(), ...types.getItems(), ...pkg.getItems()] });
        };
        expect(validate().ok).toBe(true);
        Object.assign(data.versioningAndLifecycle.lifecycleStatus, { state: 'invalid' });
        expect(validate().statusText).toContain('ras30:LifecycleStatus.state');
        Object.assign(data.versioningAndLifecycle.lifecycleStatus, { state: 'draft\n' });
        expect(validate().statusText).toContain('ras30:LifecycleStatus.state');
        data.versioningAndLifecycle.lifecycleStatus.state = 'draft';
        data.identityAndIntent.descriptionPurpose.summary = '😀'.repeat(140);
        expect(validate().ok).toBe(true);
        data.identityAndIntent.descriptionPurpose.summary += 'x';
        expect(validate().statusText).toContain('ras30:DescriptionPurpose.summary');
        data.identityAndIntent.descriptionPurpose.summary = 'Valid';
        data.stewardshipAndAccess.contact.contactUri = 'http://example.org';
        expect(validate().statusText).toContain('ras30:Contact.contactUri');
    });
});
