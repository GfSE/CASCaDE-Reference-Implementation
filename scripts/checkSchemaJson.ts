/**
 * Validate a JSON file against a JSON Schema.
 * Usage: npx tsx scripts/checkSchemaJson.ts <data.json> <schema.json>
 */
import * as fs from 'fs';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const [dataPath, schemaPath, ...extraArgs] = process.argv.slice(2);

if (!dataPath || !schemaPath || extraArgs.length > 0) {
    console.error('Usage: npx tsx scripts/checkSchemaJson.ts <data.json> <schema.json>');
    process.exitCode = 1;
} else {
    try {
        const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
        const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
        const ajv = new Ajv({ allErrors: true, coerceTypes: false });
        addFormats(ajv);
        const validate = ajv.compile(schema);

        if (validate(data)) {
            console.log(`VALID: ${dataPath}`);
        } else {
            console.error(`INVALID: ${dataPath}`);
            console.error(JSON.stringify(validate.errors, null, 2));
            process.exitCode = 1;
        }
    } catch (error) {
        console.error(`Validation failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
    }
}
