import { APackage, Entity, Link, PigItemType, PigItemTypeValue, TPigItem } from '../src/schema/pig/ts/pig-metaclasses';
import { checkConstraintsForPackage, ConstraintCheckType } from '../src/schema/pig/ts/pig-package-constraints';
import { XmlImporter } from '../src/import/xml/import-xml';

const packageType = () => new Entity().set({ id: 'cas:Package', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Package' }] });
const entity = (id: string, specializes?: string) => new Entity().set({ id, itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: id }], specializes });
const pkg = () => new APackage().set({ id: 'd:package', itemType: PigItemType.aPackage, instanceOf: 'cas:Package', context: [], graph: [] }, { checkConstraints: [] });
const checks = [ConstraintCheckType.aPackageInstanceOf];

test('requires a real cas:Package Entity even for a direct package instance', () => {
    const data = pkg();
    const missing = checkConstraintsForPackage(data, { checkConstraints: checks });
    expect(missing.ok).toBe(false);
    expect(missing.status).toBe(687);
    expect(missing.statusText).toBe("Package class 'cas:Package' of aPackage 'd:package' could not be resolved: class 'cas:Package' not found");
    const wrongType = new Link().set({ id: 'cas:Package', itemType: PigItemType.Link, instanceOf: 'owl:ObjectProperty', title: [{ value: 'Package' }], enumeratedEndpoint: ['cas:Entity'] });
    const invalid = checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [wrongType] });
    expect(invalid.status).toBe(688);
    expect(invalid.statusText).toContain('expected cas:Entity');
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [packageType()] }).ok).toBe(true);
});

test('checks only the direct package type and local definitions take precedence', () => {
    const data = pkg();
    data.instanceOf = 'o:Child';
    const child = entity('o:Child', 'o:MissingParent');
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [child] }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [entity('o:Child', 'o:Child')] }).ok).toBe(true);
    data.graph = [child];
    const wrongType = new Link().set({ id: 'o:Child', itemType: PigItemType.Link, instanceOf: 'owl:ObjectProperty', title: [{ value: 'Child' }], enumeratedEndpoint: ['cas:Entity'] });
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [wrongType] }).ok).toBe(true);
    data.graph = [wrongType];
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [child] }).status).toBe(688);
});

test('resolves the direct type through loaded-item resolvers', () => {
    const data = pkg();
    data.instanceOf = 'o:Child';
    const references = new Map<string, TPigItem>([['o:Child', entity('o:Child', 'cas:Package')]]);
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, resolveItem: id => references.get(id) }).ok).toBe(true);
});

test('rejects an XML package whose type definition is missing', async () => {
    const xml = `<cas:aPackage xmlns:cas="https://example.org/cas#" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" id="d:package" rdf:type="cas:Package"><graph></graph></cas:aPackage>`;
    const result = (await XmlImporter.import(new Blob([xml])))[0];
    expect(result.ok).toBe(false);
    expect(result.statusText).toContain("Package class 'cas:Package' of aPackage 'd:package' could not be resolved: class 'cas:Package' not found");
});

test.each([
    [PigItemType.anEntity, ConstraintCheckType.anEntityInstanceOf, PigItemType.Entity, 'anEntity', 'Entity'],
    [PigItemType.aRelationship, ConstraintCheckType.aRelationshipInstanceOf, PigItemType.Relationship, 'aRelationship', 'Relationship']
])('validates the direct %s class reference', (itemType, check, rootId, instanceKind, classKind) => {
    const data = pkg();
    const instance: TPigItem = JSON.parse(JSON.stringify({ id: 'd:item', itemType, instanceOf: 'o:Type' }));
    const definition = (id: string, specializes?: string, type: PigItemTypeValue = rootId): TPigItem =>
        JSON.parse(JSON.stringify({ id, itemType: type, specializes }));
    const child = definition('o:Type', 'o:MissingParent');
    data.graph = [instance];
    const validate = (stagedItems: TPigItem[]) => checkConstraintsForPackage(data, { checkConstraints: [check], stagedItems });
    expect(validate([]).statusText).toBe(`${classKind} class 'o:Type' of ${instanceKind} 'd:item' could not be resolved: class 'o:Type' not found`);
    expect(validate([child]).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: [check], resolveItem: id => id === child.id ? child : undefined }).ok).toBe(true);
    const wrongType = validate([definition('o:Type', undefined, PigItemType.Link)]);
    expect(wrongType.status).toBe(688);
    expect(wrongType.statusText).toBe(`${instanceKind} 'd:item' instanceOf 'o:Type' is invalid: type 'o:Type' is cas:Link, expected ${rootId}`);
    data.graph.push(child);
    expect(validate([definition('o:Type', undefined, PigItemType.Link)]).ok).toBe(true);
    instance.instanceOf = 'dcterms:SomeClass';
    expect(validate([]).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: [check], requireLoadedTypes: true }).status).toBe(687);
    expect(validate([definition('dcterms:SomeClass', undefined, PigItemType.Link)]).status).toBe(688);
    expect(checkConstraintsForPackage(data, { checkConstraints: [check], stagedItems: [definition('dcterms:SomeClass')], requireLoadedTypes: true }).ok).toBe(true);
    instance.instanceOf = 'http://schema.org/Thing';
    expect(validate([]).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: [check], requireLoadedTypes: true }).status).toBe(687);
    instance.instanceOf = '';
    expect(validate([]).status).toBe(674);
});

test('allows context package types by default but validates resolved types', () => {
    const data = pkg();
    data.instanceOf = 'schema:Package';
    expect(checkConstraintsForPackage(data, { checkConstraints: checks }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, requireLoadedTypes: true }).status).toBe(687);
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [entity('schema:Package')], requireLoadedTypes: true }).ok).toBe(true);
    const wrongType = new Link().set({ id: 'schema:Package', itemType: PigItemType.Link, instanceOf: 'owl:ObjectProperty', title: [{ value: 'Package' }], enumeratedEndpoint: ['cas:Entity'] });
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, stagedItems: [wrongType] }).status).toBe(688);
});
