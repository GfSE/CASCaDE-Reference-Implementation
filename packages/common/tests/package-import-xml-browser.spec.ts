/** @jest-environment jsdom */
import { DEF } from '../src/lib/definitions';
import { getXML } from '../src/export/xml/getXML';
import { APackage } from '../src/schema/pig/ts/pig-metaclasses';

test('reads XML import elements with the browser DOM parser', () => {
    const pkg = new APackage().setXML(`<cas:aPackage xmlns:cas="${DEF.casPath}" xmlns:d="https://example.org/data#" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#" xmlns:dcterms="http://purl.org/dc/terms/" id="d:package" rdf:type="cas:Package">
        <owl:imports rdf:resource="https://example.org/a?x=1&amp;y=2"/>
        <cas:import>https://example.org/b</cas:import>
        <graph><cas:Entity id="cas:Package" rdf:type="owl:Class"><dcterms:title>Package</dcterms:title></cas:Entity></graph>
    </cas:aPackage>`, { checkConstraints: [] });
    expect(pkg.status().ok).toBe(true);
    expect(pkg.import).toEqual(['https://example.org/a?x=1&y=2', 'https://example.org/b']);

    const exported = getXML(pkg);
    expect(exported).toContain('<cas:import>https://example.org/a?x=1&amp;y=2</cas:import>');
    const reimported = new APackage().setXML(exported, { checkConstraints: [] });
    expect(reimported.status().ok).toBe(true);
    expect(reimported.import).toEqual(pkg.import);
});
