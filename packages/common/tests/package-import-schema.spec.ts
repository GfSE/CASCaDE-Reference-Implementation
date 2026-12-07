/** @jest-environment node */
import * as fs from 'fs';
import * as path from 'path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { SCH } from '../src/schema/pig/json/pig-schemata';

const schemaDirectory = path.resolve(__dirname, '../../vue/public/assets/jsonld');
const ajv = new Ajv({ allErrors: true });
addFormats(ajv);
for (const filename of fs.readdirSync(schemaDirectory).filter(name => name.endsWith('.json'))) {
    ajv.addSchema(JSON.parse(fs.readFileSync(path.join(schemaDirectory, filename), 'utf8')));
}
const packageSchema = JSON.parse(fs.readFileSync(path.join(schemaDirectory, 'aPackage.json'), 'utf8'));
const validateJsonLd = ajv.getSchema(packageSchema.$id)!;
const nativePackage = {
    context: [], id: 'd:package', instanceOf: 'cas:Package', itemType: 'cas:aPackage',
    modified: '2026-12-07T12:00:00Z', graph: []
};
const jsonLdPackage = {
    '@context': {}, '@id': 'd:package', '@type': 'cas:Package',
    'cas:itemType': { '@id': 'cas:aPackage' }, 'dcterms:modified': '2026-12-07T12:00:00Z', '@graph': []
};

test('package schemas allow omitted, empty, and multiple import URIs', () => {
    const uris = ['https://example.org/infrastructure.cas.jsonld', 'https://example.org/ontology.cas.xml'];
    expect(SCH.validateAPackageSchema(nativePackage)).toBe(true);
    expect(validateJsonLd(jsonLdPackage)).toBe(true);
    for (const imports of [[], uris]) {
        expect(SCH.validateAPackageSchema({ ...nativePackage, import: imports })).toBe(true);
        expect(validateJsonLd({ ...jsonLdPackage, 'cas:import': imports.map(uri => ({ '@id': uri })) })).toBe(true);
    }
});

test.each(['', 'relative/file', 'https://example.org/with space'])('package schemas reject invalid URI %s', uri => {
    expect(SCH.validateAPackageSchema({ ...nativePackage, import: [uri] })).toBe(false);
    expect(validateJsonLd({ ...jsonLdPackage, 'cas:import': [{ '@id': uri }] })).toBe(false);
});

test('package schemas reject invalid import shapes', () => {
    for (const value of ['https://example.org/package', [42], [null]]) {
        expect(SCH.validateAPackageSchema({ ...nativePackage, import: value })).toBe(false);
    }
    for (const value of ['https://example.org/package', ['https://example.org/package'], [{ '@value': 'https://example.org/package' }], [{ '@id': 'https://example.org/package', extra: true }]]) {
        expect(validateJsonLd({ ...jsonLdPackage, 'cas:import': value })).toBe(false);
    }
});

test('import-like configurable keys still receive configurable-property validation', () => {
    expect(validateJsonLd({ ...jsonLdPackage, 'cas:important': ['not a configurable value'] })).toBe(false);
    expect(validateJsonLd({ ...jsonLdPackage, 'cas:important': [{ '@value': 'valid' }] })).toBe(true);
});
