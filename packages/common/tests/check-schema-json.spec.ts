/**
 * @jest-environment node
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';

const script = path.resolve(__dirname, '../../../scripts/checkSchemaJson.ts');
const tsx = require.resolve('tsx/cli');
let tempDir: string;
let schemaPath: string;
let dataPath: string;

function run(...args: string[]) {
    return spawnSync(process.execPath, [tsx, script, ...args], { encoding: 'utf8' });
}

beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-schema-json-'));
    schemaPath = path.join(tempDir, 'schema.json');
    dataPath = path.join(tempDir, 'data.json');
    fs.writeFileSync(schemaPath, JSON.stringify({
        type: 'object',
        required: ['name', 'date'],
        properties: {
            name: { type: 'string' },
            date: { type: 'string', format: 'date' }
        }
    }));
});

afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
});

test('accepts a valid document', () => {
    fs.writeFileSync(dataPath, JSON.stringify({ name: 'Example', date: '2026-12-03' }));
    const result = run(dataPath, schemaPath);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('VALID:');
});

test('reports all validation errors and checks formats without coercion', () => {
    fs.writeFileSync(dataPath, JSON.stringify({ name: 7, date: '2026-02-30' }));
    const result = run(dataPath, schemaPath);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('INVALID:');
    expect(result.stderr).toContain('/name');
    expect(result.stderr).toContain('/date');
});

test('reports malformed input and schema failures', () => {
    fs.writeFileSync(dataPath, '{');
    const invalidJson = run(dataPath, schemaPath);
    expect(invalidJson.status).toBe(1);
    expect(invalidJson.stderr).toContain('Validation failed:');

    fs.writeFileSync(dataPath, '{}');
    const missingSchema = run(dataPath, path.join(tempDir, 'missing.json'));
    expect(missingSchema.status).toBe(1);
    expect(missingSchema.stderr).toContain('Validation failed:');
});

test('requires exactly a data and schema path', () => {
    for (const args of [[], [dataPath], [dataPath, schemaPath, 'extra']]) {
        const result = run(...args);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('Usage:');
    }
});
