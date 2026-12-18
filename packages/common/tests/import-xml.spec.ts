/*!
 * Unit tests for XML package import
 * Dynamically discovers and tests all .xml files in tests/data/XML/
 * Copyright 2025 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */

import * as fs from 'fs';
import * as path from 'path';
import { XmlImporter } from '../src/import/xml/import-xml';
import { TPigItem, APackage, PigItemType } from '../src/schema/pig/ts/pig-metaclasses';
import { DEF } from '../src/lib/definitions';

/**
 * Recursively find all *.xml files in a directory and its subdirectories
 * @param dir - Directory to search
 * @param fileList - Accumulated list of files (for recursion)
 * @returns Array of absolute file paths
 */
function findXmlFiles(dir: string, fileList: string[] = []): string[] {
    const files = fs.readdirSync(dir);

    files.forEach(file => {
        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);

        if (stat.isDirectory()) {
            // Recursively search subdirectories
            findXmlFiles(filePath, fileList);
        } else if (file.endsWith('.cas.xml')) {
            // Add XML files to the list
            fileList.push(filePath);
        }
    });

    return fileList;
}

// These tests cover parsing and item validation; graph constraints require resolved dependencies.
describe('Import XML (file system)', () => {
    // Automatically discover all *.xml files in tests/data/XML and subdirectories
    const testFilesDir = path.resolve(__dirname, '../data/XML');
    const xmlFiles: string[] = findXmlFiles(testFilesDir);

    let processedCount = 0;

    // Log discovered files for debugging
    beforeAll(() => {
        let str = `${xmlFiles.length} XML test files:`;
        xmlFiles.forEach(f => str += `\n  - ${path.relative(testFilesDir, f)}`);
        console.log(str);
    });
    // Ensure console flush before test ends
    afterEach(async () => {
        await new Promise(resolve => setImmediate(resolve));
    });

    // Create a separate Jest test for each filename
    xmlFiles.forEach((testFile) => {
        const relativePath = path.relative(testFilesDir, testFile);
        const testName = relativePath;

        it(`Import ${testName} and instantiates CASCaRA Metamodel classes`, async () => {
            // import and test
            const rsp = (await XmlImporter.import(testFile, { deferConstraintChecks: true }))[0];
            if (!rsp.ok)
                console.warn(`import XML ${testName}:`, rsp.status, rsp.statusText);

            // expect status 0 (success) or 691 (partial success with warnings)
            expect(rsp.status === 0 || rsp.status === 691).toBe(true);
            expect(rsp.response).toBeDefined();
            processedCount++;

            const instances = rsp.response as TPigItem[];

            // basic expectations
            expect(Array.isArray(instances)).toBe(true);
            expect(instances.length).toBeGreaterThan(0);

            // validate each instantiated item
            instances.forEach((itm, index) => {
                const st = itm.status();
                // Log any warnings for debugging
                if (!st.ok) {
                    console.warn(`  Item ${index} (${itm.get()?.id}): ${st.statusText}`);
                }
                expect(st.ok).toBe(true);
            });

            // console.log(`  ✓ ${testName}: ${instances.length} items`);
        });
    });

    // Verify that all discovered files were processed
    it('Check the number of files processed', () => {
        expect(processedCount).toBe(xmlFiles.length);
    });
});

describe('Import XML - ID normalization', () => {
    it('Should normalize all IDs without namespace prefix', () => {
        // XML with IDs without namespace prefixes
        const xmlInput = `<?xml version="1.0" encoding="UTF-8"?>
            <${DEF.pfxNsMeta}aPackage xmlns:${DEF.pfxNsMeta.slice(0,-1)}="${DEF.casPath}"
                          xmlns:dcterms="http://purl.org/dc/terms/"
                          xmlns:skos="http://www.w3.org/2004/02/skos/core#"
                          xmlns:owl="http://www.w3.org/2002/07/owl#"
                          xmlns:xs="http://www.w3.org/2001/XMLSchema#"
                          xmlns:o="https://example.org/ontology#"
                          xmlns:d="https://example.org/data#"
                          id="TestPackage">
                <${DEF.pfxNsMeta}instanceOf>${DEF.pfxNsMeta}Package</${DEF.pfxNsMeta}instanceOf>
                <dcterms:modified>2026-01-01T12:00:00Z</dcterms:modified>
                <dcterms:title xml:lang="en">Test Package for ID Normalization</dcterms:title>
                <graph>
                    <!-- 1. Enumeration without namespace -->
                    <${DEF.pfxNsMeta}Enumeration id="Priority-Values">
                        <${DEF.pfxNsMeta}instanceOf>owl:Class</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">Priority</dcterms:title>
                        <skos:definition xml:lang="en">Enumerated values for priority.</skos:definition>
                        <datatype>xs:string</datatype>
                        <${DEF.pfxNsMeta}enumeratedValue id="priorityHigh">
                            <dcterms:title xml:lang="en">High</dcterms:title>
                        </${DEF.pfxNsMeta}enumeratedValue>
                        <${DEF.pfxNsMeta}enumeratedValue id="priorityLow">
                            <dcterms:title xml:lang="en">Low</dcterms:title>
                        </${DEF.pfxNsMeta}enumeratedValue>
                    </${DEF.pfxNsMeta}Enumeration>

                    <!-- 2. Entity class with enumeratedTargetLink -->
                    <${DEF.pfxNsMeta}Entity id="Requirement">
                        <${DEF.pfxNsMeta}instanceOf>owl:Class</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">Requirement</dcterms:title>
                        <${DEF.pfxNsMeta}enumeratedTargetLink>hasPriority</${DEF.pfxNsMeta}enumeratedTargetLink>
                    </${DEF.pfxNsMeta}Entity>

                    <!-- 3. Link class -->
                    <${DEF.pfxNsMeta}Link id="hasPriority">
                        <${DEF.pfxNsMeta}instanceOf>owl:ObjectProperty</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">has Priority</dcterms:title>
                        <${DEF.pfxNsMeta}enumeratedEndpoint>Priority-Values</${DEF.pfxNsMeta}enumeratedEndpoint>
                    </${DEF.pfxNsMeta}Link>

                    <!-- 4. Link class for Relationship source -->
                    <${DEF.pfxNsMeta}Link id="toSource">
                        <${DEF.pfxNsMeta}instanceOf>owl:ObjectProperty</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">to Source</dcterms:title>
                        <${DEF.pfxNsMeta}enumeratedEndpoint>Requirement</${DEF.pfxNsMeta}enumeratedEndpoint>
                    </${DEF.pfxNsMeta}Link>

                    <!-- 5. Link class for Relationship target -->
                    <${DEF.pfxNsMeta}Link id="toTarget">
                        <${DEF.pfxNsMeta}instanceOf>owl:ObjectProperty</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">to Target</dcterms:title>
                        <${DEF.pfxNsMeta}enumeratedEndpoint>Requirement</${DEF.pfxNsMeta}enumeratedEndpoint>
                    </${DEF.pfxNsMeta}Link>

                    <!-- 6. Relationship class -->
                    <${DEF.pfxNsMeta}Relationship id="dependsOn">
                        <${DEF.pfxNsMeta}instanceOf>owl:Class</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">depends on</dcterms:title>
                        <${DEF.pfxNsMeta}enumeratedSourceLink>toSource</${DEF.pfxNsMeta}enumeratedSourceLink>
                        <${DEF.pfxNsMeta}enumeratedTargetLink>toTarget</${DEF.pfxNsMeta}enumeratedTargetLink>
                    </${DEF.pfxNsMeta}Relationship>

                    <!-- 7. First anEntity instance -->
                    <${DEF.pfxNsMeta}anEntity id="Req-001">
                        <${DEF.pfxNsMeta}instanceOf>Requirement</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">System shall authenticate users</dcterms:title>
                        <dcterms:modified>2026-01-01T12:00:00Z</dcterms:modified>
                        <${DEF.pfxNsMeta}aTargetLink>
                            <${DEF.pfxNsMeta}instanceOf>hasPriority</${DEF.pfxNsMeta}instanceOf>
                            <idRef>priorityHigh</idRef>
                        </${DEF.pfxNsMeta}aTargetLink>
                    </${DEF.pfxNsMeta}anEntity>

                    <!-- 8. Second anEntity instance -->
                    <${DEF.pfxNsMeta}anEntity id="Req-002">
                        <${DEF.pfxNsMeta}instanceOf>Requirement</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">System shall log activities</dcterms:title>
                        <dcterms:modified>2026-01-01T12:00:00Z</dcterms:modified>
                        <${DEF.pfxNsMeta}aTargetLink>
                            <${DEF.pfxNsMeta}instanceOf>hasPriority</${DEF.pfxNsMeta}instanceOf>
                            <idRef>priorityLow</idRef>
                        </${DEF.pfxNsMeta}aTargetLink>
                    </${DEF.pfxNsMeta}anEntity>

                    <!-- 9. aRelationship instance -->
                    <${DEF.pfxNsMeta}aRelationship id="Dep-001">
                        <${DEF.pfxNsMeta}instanceOf>dependsOn</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:modified>2026-01-01T12:00:00Z</dcterms:modified>
                        <${DEF.pfxNsMeta}aSourceLink>
                            <${DEF.pfxNsMeta}instanceOf>toSource</${DEF.pfxNsMeta}instanceOf>
                            <idRef>Req-001</idRef>
                        </${DEF.pfxNsMeta}aSourceLink>
                        <${DEF.pfxNsMeta}aTargetLink>
                            <${DEF.pfxNsMeta}instanceOf>toTarget</${DEF.pfxNsMeta}instanceOf>
                            <idRef>Req-002</idRef>
                        </${DEF.pfxNsMeta}aTargetLink>
                    </${DEF.pfxNsMeta}aRelationship>
                </graph>
            </${DEF.pfxNsMeta}aPackage>`;

        // Import the package
        const pkg = new APackage().setXML(xmlInput, { checkConstraints: [] });

        // Check import status
        const status = pkg.status();
        if (!status.ok) {
            console.error('Import failed:', status.statusText);
        }
        expect(status.ok).toBe(true);

        // Get the package data
        const pkgData = pkg.get();
        expect(pkgData).toBeDefined();
        expect(pkgData.graph).toBeDefined();
        expect(Array.isArray(pkgData.graph)).toBe(true);

        // Find items in graph
        const enumeration = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Enumeration);
        const entityClass = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Entity);
        const linkClass = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Link && item.id === 'o:hasPriority');
        const toSourceLink = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Link && item.id === 'o:toSource');
        const toTargetLink = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Link && item.id === 'o:toTarget');
        const relationshipClass = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Relationship);
        const entity1 = pkgData.graph?.find((item: any) => item.itemType === PigItemType.anEntity && item.id === 'd:Req-001');
        const entity2 = pkgData.graph?.find((item: any) => item.itemType === PigItemType.anEntity && item.id === 'd:Req-002');
        const relationship = pkgData.graph?.find((item: any) => item.itemType === PigItemType.aRelationship);

        // 1. Check Enumeration ID normalization
        expect(enumeration).toBeDefined();
        expect(enumeration?.id).toBe('o:Priority-Values');  // Classes get 'o:' prefix

        // Check enumeratedValue IDs
        expect((enumeration as any)?.enumeratedValue).toBeDefined();
        expect(Array.isArray((enumeration as any)?.enumeratedValue)).toBe(true);
        expect((enumeration as any)?.enumeratedValue?.length).toBe(2);
        expect((enumeration as any)?.enumeratedValue?.[0]?.id).toBe('o:priorityHigh');  // enumeratedValue IDs get 'o:' prefix
        expect((enumeration as any)?.enumeratedValue?.[1]?.id).toBe('o:priorityLow');

        // 2. Check Entity class ID and enumeratedTargetLink
        expect(entityClass).toBeDefined();
        expect(entityClass?.id).toBe('o:Requirement');  // Classes get 'o:' prefix
        expect((entityClass as any)?.enumeratedTargetLink).toBeDefined();
        expect(Array.isArray((entityClass as any)?.enumeratedTargetLink)).toBe(true);
        expect((entityClass as any)?.enumeratedTargetLink?.[0]).toBe('o:hasPriority');  // Reference to class gets 'o:' prefix

        // 3. Check Link class ID and enumeratedEndpoint
        expect(linkClass).toBeDefined();
        expect(linkClass?.id).toBe('o:hasPriority');  // Classes get 'o:' prefix
        expect((linkClass as any)?.enumeratedEndpoint).toBeDefined();
        expect(Array.isArray((linkClass as any)?.enumeratedEndpoint)).toBe(true);
        expect((linkClass as any)?.enumeratedEndpoint?.[0]).toBe('o:Priority-Values');  // Reference to class gets 'o:' prefix

        // 4. Check toSource Link class ID and enumeratedEndpoint
        expect(toSourceLink).toBeDefined();
        expect(toSourceLink?.id).toBe('o:toSource');  // Classes get 'o:' prefix
        expect((toSourceLink as any)?.enumeratedEndpoint).toBeDefined();
        expect(Array.isArray((toSourceLink as any)?.enumeratedEndpoint)).toBe(true);
        expect((toSourceLink as any)?.enumeratedEndpoint?.[0]).toBe('o:Requirement');  // Reference to Entity class gets 'o:' prefix

        // 5. Check toTarget Link class ID and enumeratedEndpoint
        expect(toTargetLink).toBeDefined();
        expect(toTargetLink?.id).toBe('o:toTarget');  // Classes get 'o:' prefix
        expect((toTargetLink as any)?.enumeratedEndpoint).toBeDefined();
        expect(Array.isArray((toTargetLink as any)?.enumeratedEndpoint)).toBe(true);
        expect((toTargetLink as any)?.enumeratedEndpoint?.[0]).toBe('o:Requirement');  // Reference to Entity class gets 'o:' prefix

        // 6. Check Relationship class ID and enumerated links
        expect(relationshipClass).toBeDefined();
        expect(relationshipClass?.id).toBe('o:dependsOn');  // Classes get 'o:' prefix
        expect((relationshipClass as any)?.enumeratedSourceLink).toBeDefined();
        expect(Array.isArray((relationshipClass as any)?.enumeratedSourceLink)).toBe(true);
        expect((relationshipClass as any)?.enumeratedSourceLink?.[0]).toBe('o:toSource');  // Reference to Link class gets 'o:' prefix
        expect((relationshipClass as any)?.enumeratedTargetLink).toBeDefined();
        expect(Array.isArray((relationshipClass as any)?.enumeratedTargetLink)).toBe(true);
        expect((relationshipClass as any)?.enumeratedTargetLink?.[0]).toBe('o:toTarget');  // Reference to Link class gets 'o:' prefix

        // 7. Check first anEntity instance
        expect(entity1).toBeDefined();
        expect(entity1?.id).toBe('d:Req-001');  // Instances get 'd:' prefix
        expect((entity1 as any)?.instanceOf).toBe('o:Requirement');  // Reference to class gets 'o:' prefix
        expect((entity1 as any)?.hasTargetLink).toBeDefined();
        expect(Array.isArray((entity1 as any)?.hasTargetLink)).toBe(true);
        expect((entity1 as any)?.hasTargetLink?.length).toBe(1);
        expect((entity1 as any)?.hasTargetLink?.[0]?.instanceOf).toBe('o:hasPriority');  // Reference to class gets 'o:' prefix
        expect((entity1 as any)?.hasTargetLink?.[0]?.idRef).toBe('o:priorityHigh');  // Reference to enumerated value gets 'o:' prefix (resolved via link class)

        // 8. Check second anEntity instance
        expect(entity2).toBeDefined();
        expect(entity2?.id).toBe('d:Req-002');  // Instances get 'd:' prefix
        expect((entity2 as any)?.instanceOf).toBe('o:Requirement');  // Reference to class gets 'o:' prefix
        expect((entity2 as any)?.hasTargetLink).toBeDefined();
        expect(Array.isArray((entity2 as any)?.hasTargetLink)).toBe(true);
        expect((entity2 as any)?.hasTargetLink?.length).toBe(1);
        expect((entity2 as any)?.hasTargetLink?.[0]?.instanceOf).toBe('o:hasPriority');  // Reference to class gets 'o:' prefix
        expect((entity2 as any)?.hasTargetLink?.[0]?.idRef).toBe('o:priorityLow');  // Reference to enumerated value gets 'o:' prefix (resolved via link class)

        // 9. Check aRelationship instance
        expect(relationship).toBeDefined();
        expect(relationship?.id).toBe('d:Dep-001');  // Instances get 'd:' prefix
        expect((relationship as any)?.instanceOf).toBe('o:dependsOn');  // Reference to class gets 'o:' prefix
        expect((relationship as any)?.hasSourceLink).toBeDefined();
        expect(Array.isArray((relationship as any)?.hasSourceLink)).toBe(true);
        expect((relationship as any)?.hasSourceLink?.length).toBe(1);
        expect((relationship as any)?.hasSourceLink?.[0]?.instanceOf).toBe('o:toSource');  // Reference to Link class gets 'o:' prefix
        expect((relationship as any)?.hasSourceLink?.[0]?.idRef).toBe('d:Req-001');  // Reference to instance gets 'd:' prefix
        expect((relationship as any)?.hasTargetLink).toBeDefined();
        expect(Array.isArray((relationship as any)?.hasTargetLink)).toBe(true);
        expect((relationship as any)?.hasTargetLink?.length).toBe(1);
        expect((relationship as any)?.hasTargetLink?.[0]?.instanceOf).toBe('o:toTarget');  // Reference to Link class gets 'o:' prefix
        expect((relationship as any)?.hasTargetLink?.[0]?.idRef).toBe('d:Req-002');  // Reference to instance gets 'd:' prefix
    });
});

describe('Import XML - variant type attributes', () => {
    it(`Should normalize ${DEF.pfxNsMeta}instanceOf and rdf:type`, () => {
        // XML with IDs without namespace prefixes
        const xmlInput = `<?xml version="1.0" encoding="UTF-8"?>
            <${DEF.pfxNsMeta}aPackage xmlns:${DEF.pfxNsMeta.slice(0,-1)}="${DEF.casPath}"
                          xmlns:dcterms="http://purl.org/dc/terms/"
                          xmlns:skos="http://www.w3.org/2004/02/skos/core#"
                          xmlns:owl="http://www.w3.org/2002/07/owl#"
                          xmlns:xs="http://www.w3.org/2001/XMLSchema#"
                          xmlns:o="https://example.org/ontology#"
                          xmlns:d="https://example.org/data#"
                          id="TestPackage">
                <${DEF.pfxNsMeta}instanceOf>${DEF.pfxNsMeta}Package</${DEF.pfxNsMeta}instanceOf>
                <dcterms:modified>2026-01-01T12:00:00Z</dcterms:modified>
                <dcterms:title xml:lang="en">Test Package for ID Normalization</dcterms:title>
                <graph>

                    <!-- 1. Entity class with ${DEF.pfxNsMeta}instanceOf -->
                    <${DEF.pfxNsMeta}Entity id="Requirement-1">
                        <${DEF.pfxNsMeta}instanceOf>owl:Class</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">Requirement</dcterms:title>
                    </${DEF.pfxNsMeta}Entity>

                    <!-- 2. Entity class with rdf:type -->
                    <${DEF.pfxNsMeta}Entity id="Requirement-2">
                        <rdf:type>owl:Class</rdf:type>
                        <dcterms:title xml:lang="en">Requirement</dcterms:title>
                    </${DEF.pfxNsMeta}Entity>

                </graph>
            </${DEF.pfxNsMeta}aPackage>`;

        // Import the package
        const pkg = new APackage().setXML(xmlInput, { checkConstraints: [] });

        // Check import status
        const status = pkg.status();
        if (!status.ok) {
            console.error('Import failed:', status.statusText);
        }
        expect(status.ok).toBe(true);

        // Get the package data
        const pkgData = pkg.get();
        expect(pkgData).toBeDefined();
        expect(pkgData.graph).toBeDefined();
        expect(Array.isArray(pkgData.graph)).toBe(true);

        // Find items in graph
        const entityClass1 = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Entity && item.id === 'o:Requirement-1');
        const entityClass2 = pkgData.graph?.find((item: any) => item.itemType === PigItemType.Entity && item.id === 'o:Requirement-2');

        // 2. Check Entity class ID and enumeratedTargetLink
        expect(entityClass1).toBeDefined();
        expect(entityClass1?.id).toBe('o:Requirement-1');  // Classes get 'o:' prefix
        expect((entityClass1 as any)?.instanceOf).toBe('owl:Class');  // Should be normalized to 'owl:Class'

        expect(entityClass2).toBeDefined();
        expect(entityClass2?.id).toBe('o:Requirement-2');  // Classes get 'o:' prefix
        expect((entityClass2 as any)?.instanceOf).toBe('owl:Class');  // Should be normalized to 'owl:Class'
    });
});

describe('Import XML - modified date defaulting', () => {
    it('Should leave modified undefined for CASCaRA types without it, and default it to now for instances', () => {
        const xmlInput = `<?xml version="1.0" encoding="UTF-8"?>
            <${DEF.pfxNsMeta}aPackage xmlns:${DEF.pfxNsMeta.slice(0,-1)}="${DEF.casPath}"
                          xmlns:dcterms="http://purl.org/dc/terms/"
                          xmlns:skos="http://www.w3.org/2004/02/skos/core#"
                          xmlns:owl="http://www.w3.org/2002/07/owl#"
                          xmlns:xs="http://www.w3.org/2001/XMLSchema#"
                          xmlns:o="https://example.org/ontology#"
                          xmlns:d="https://example.org/data#"
                          id="TestPackage">
                <${DEF.pfxNsMeta}instanceOf>${DEF.pfxNsMeta}Package</${DEF.pfxNsMeta}instanceOf>
                <dcterms:modified>2026-01-01T12:00:00Z</dcterms:modified>
                <dcterms:title xml:lang="en">Test Package for modified-date defaulting</dcterms:title>
                <graph>
                    <!-- CASCaRA type without modified: must remain undefined -->
                    <${DEF.pfxNsMeta}Entity id="Requirement">
                        <${DEF.pfxNsMeta}instanceOf>owl:Class</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">Requirement</dcterms:title>
                    </${DEF.pfxNsMeta}Entity>

                    <!-- CASCaRA Link type, also without modified -->
                    <${DEF.pfxNsMeta}Link id="hasPriority">
                        <${DEF.pfxNsMeta}instanceOf>owl:ObjectProperty</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">has Priority</dcterms:title>
                        <${DEF.pfxNsMeta}enumeratedEndpoint>Requirement</${DEF.pfxNsMeta}enumeratedEndpoint>
                    </${DEF.pfxNsMeta}Link>

                    <!-- anEntity instance without modified: must be defaulted to 'now' -->
                    <${DEF.pfxNsMeta}anEntity id="Req-001">
                        <${DEF.pfxNsMeta}instanceOf>Requirement</${DEF.pfxNsMeta}instanceOf>
                        <dcterms:title xml:lang="en">System shall authenticate users</dcterms:title>
                    </${DEF.pfxNsMeta}anEntity>
                </graph>
            </${DEF.pfxNsMeta}aPackage>`;

        const pkg = new APackage().setXML(xmlInput, { checkConstraints: [] });
        const status = pkg.status();
        if (!status.ok) {
            console.error('Import failed:', status.statusText);
        }
        expect(status.ok).toBe(true);

        const items = pkg.getItems();

        const entityClass = items.find((item: any) => item.itemType === PigItemType.Entity && item.id === 'o:Requirement');
        const linkClass = items.find((item: any) => item.itemType === PigItemType.Link && item.id === 'o:hasPriority');
        const anEntityInstance = items.find((item: any) => item.itemType === PigItemType.anEntity);

        expect(entityClass).toBeDefined();
        expect((entityClass as any)?.get().modified).toBeUndefined();

        expect(linkClass).toBeDefined();
        expect((linkClass as any)?.get().modified).toBeUndefined();

        expect(anEntityInstance).toBeDefined();
        expect((anEntityInstance as any)?.get().modified).toBeDefined();
    });
});
