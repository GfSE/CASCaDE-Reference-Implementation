import { getJSONLD } from '../src/export/jsonld/getJSONLD';
import { getTTL } from '../src/export/ttl/getTTL';
import { getXML } from '../src/export/xml/getXML';
import { APackage, AnEntity, Entity, Enumeration, Link, PigItemType, Property, Relationship, TPigItem } from '../src/schema/pig/ts/pig-metaclasses';

const title = [{ value: 'Example' }];
const classes: [string, () => TPigItem, string, string][] = [
    ['Entity', () => new Entity().set({ id: 'o:Example', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title, specializes: 'o:Parent' }), 'owl:Class', 'rdfs:subClassOf'],
    ['Relationship', () => new Relationship().set({ id: 'o:Example', itemType: PigItemType.Relationship, instanceOf: 'owl:Class', title, specializes: 'o:Parent' }), 'owl:Class', 'rdfs:subClassOf'],
    ['Enumeration', () => new Enumeration().set({ id: 'o:Example', itemType: PigItemType.Enumeration, instanceOf: 'owl:Class', title, datatype: 'xs:string', enumeratedValue: [], specializes: 'o:Parent' }), 'owl:Class', 'rdfs:subClassOf'],
    ['Property', () => new Property().set({ id: 'o:Example', itemType: PigItemType.Property, instanceOf: 'owl:DatatypeProperty', title, datatype: 'xs:string', specializes: 'o:Parent' }), 'owl:DatatypeProperty', 'rdfs:subPropertyOf'],
    ['Link', () => new Link().set({ id: 'o:Example', itemType: PigItemType.Link, instanceOf: 'owl:ObjectProperty', title, enumeratedEndpoint: ['o:Target'], specializes: 'o:Parent' }), 'owl:ObjectProperty', 'rdfs:subPropertyOf']
];

describe.each(classes)('%s OWL classification', (_name, makeClass, expected, specialization) => {
    test.each([undefined, 'o:WrongType'])('exports correct class type when instanceOf is %s', instanceOf => {
        const item = makeClass();
        expect(item.status().ok).toBe(true);
        Object.defineProperty(item, 'instanceOf', { value: instanceOf, writable: true, configurable: true });

        expect(getJSONLD(item)).toMatchObject({ '@id': 'o:Example', '@type': expected });
        expect(getXML(item)).toContain(`rdf:type="${expected}"`);
        const ttl = getTTL(item, { addExplicitTypeToAllClasses: false });
        expect(ttl).not.toContain(`a ${expected}`);
        expect(ttl).toContain(`${specialization} o:Parent`);
        expect(getTTL(item, { addExplicitTypeToAllClasses: true })).toContain(`a ${expected}`);
        expect(item.instanceOf).toBe(instanceOf);

        const pkg = new APackage().set({ id: 'd:package', itemType: PigItemType.aPackage, instanceOf: 'cas:Package', context: [], graph: [] }, { checkConstraints: [] });
        pkg.graph = [item];
        expect(getJSONLD(pkg)).toMatchObject({ '@graph': [{ '@id': 'o:Example', '@type': expected }] });
        expect(getXML(pkg)).toContain(`rdf:type="${expected}"`);
        expect(getTTL(pkg, { addExplicitTypeToAllClasses: true })).toContain(`a ${expected}`);
        item.specializes = undefined;
        expect(getTTL(item)).toContain(`a ${expected}`);
        expect(getTTL(item, { addExplicitTypeToAllClasses: false })).toContain(`a ${expected}`);
        expect(getTTL(item, { addExplicitTypeToAllClasses: true })).toContain(`a ${expected}`);
        expect(getTTL(pkg, { addExplicitTypeToAllClasses: false })).toContain(`a ${expected}`);
        item.specializes = 'dcterms:Parent';
        expect(getTTL(item)).toContain(`a ${expected}`);
    });
});

test('export preserves the instanceOf of an ordinary instance', () => {
    const instance = new AnEntity().set({ id: 'd:item', itemType: PigItemType.anEntity, instanceOf: 'o:Type', title, modified: '2026-01-01T00:00:00Z' });
    expect(instance.status().ok).toBe(true);
    expect(getJSONLD(instance)).toMatchObject({ '@type': 'o:Type' });
    expect(getXML(instance)).toContain('rdf:type="o:Type"');
    expect(getTTL(instance)).toContain('a o:Type');
});
