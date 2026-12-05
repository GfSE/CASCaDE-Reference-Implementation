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
    const invalid = checkConstraintsForPackage(data, { checkConstraints: checks, referenceItems: [wrongType] });
    expect(invalid.status).toBe(688);
    expect(invalid.statusText).toContain('expected cas:Entity');
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, referenceItems: [packageType()] }).ok).toBe(true);
});

test('validates the complete specialization chain and local definitions take precedence', () => {
    const data = pkg();
    data.instanceOf = 'o:Child';
    const child = entity('o:Child', 'o:Parent');
    const parent = entity('o:Parent', 'cas:Package');
    const root = packageType();
    const referenceItems: TPigItem[] = [child, parent, root];
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, referenceItems }).ok).toBe(true);
    const missingParent = checkConstraintsForPackage(data, { checkConstraints: checks, referenceItems: [child, root] });
    expect(missingParent.status).toBe(687);
    expect(missingParent.statusText).toBe("Package class 'o:Child' of aPackage 'd:package' could not be resolved: class 'o:Parent' not found");
    const unrelated = checkConstraintsForPackage(data, { checkConstraints: checks, referenceItems: [entity('o:Child')] });
    expect(unrelated.status).toBe(688);
    expect(unrelated.statusText).toContain('does not specialize cas:Package');
    const cycle = checkConstraintsForPackage(data, { checkConstraints: checks, referenceItems: [entity('o:Child', 'o:Child')] });
    expect(cycle.status).toBe(688);
    expect(cycle.statusText).toContain('cyclic specialization');
    data.graph = [entity('o:Child')];
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, referenceItems }).ok).toBe(false);
});

test('resolves full ancestry through the persisted-item resolver', () => {
    const data = pkg();
    data.instanceOf = 'o:Child';
    const references = new Map<string, TPigItem>([['o:Child', entity('o:Child', 'cas:Package')], ['cas:Package', packageType()]]);
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, resolveReferenceItem: id => references.get(id) }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: checks, resolveExternalItem: () => PigItemType.Entity }).ok).toBe(false);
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
])('validates the full %s class ancestry', (itemType, check, rootId, instanceKind, classKind) => {
    const data = pkg();
    const instance: TPigItem = JSON.parse(JSON.stringify({ id: 'd:item', itemType, instanceOf: 'o:Type' }));
    const definition = (id: string, specializes?: string, type: PigItemTypeValue = rootId): TPigItem =>
        JSON.parse(JSON.stringify({ id, itemType: type, specializes }));
    const root = definition(rootId);
    const child = definition('o:Type', 'o:Parent');
    const parent = definition('o:Parent', rootId);
    const references = [child, parent, root];
    data.graph = [instance];
    const validate = (referenceItems: TPigItem[]) => checkConstraintsForPackage(data, { checkConstraints: [check], referenceItems });
    const missing = validate([]);
    expect(missing.status).toBe(687);
    expect(missing.statusText).toBe(`${classKind} class 'o:Type' of ${instanceKind} 'd:item' could not be resolved: class 'o:Type' not found`);
    expect(validate([child, root]).statusText).toContain("class 'o:Parent' not found");
    expect(validate([child, parent]).statusText).toContain(`class '${rootId}' not found`);
    expect(validate(references).ok).toBe(true);
    const lookup = new Map(references.map(item => [item.id, item]));
    expect(checkConstraintsForPackage(data, { checkConstraints: [check], resolveReferenceItem: id => lookup.get(id) }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: [check], resolveExternalItem: () => rootId }).status).toBe(687);
    const wrongType = validate([definition('o:Type', undefined, PigItemType.Link)]);
    expect(wrongType.status).toBe(688);
    expect(wrongType.statusText).toBe(`${instanceKind} 'd:item' instanceOf 'o:Type' is invalid: type 'o:Type' is cas:Link, expected ${rootId}`);
    expect(validate([child, definition('o:Parent', rootId, PigItemType.Link), root]).status).toBe(688);
    expect(validate([definition('o:Type')]).statusText).toContain(`does not specialize ${rootId}`);
    expect(validate([child, definition('o:Parent', 'o:Type')]).statusText).toContain('cyclic specialization');
    data.graph.push(child);
    expect(validate([definition('o:Type'), parent, root]).ok).toBe(true);
    data.graph[1] = definition('o:Type');
    expect(validate(references).status).toBe(688);
    instance.instanceOf = rootId;
    expect(validate([]).status).toBe(687);
    expect(validate([root]).ok).toBe(true);
    instance.instanceOf = 'dcterms:SomeClass';
    expect(validate([]).status).toBe(687);
    instance.instanceOf = '';
    expect(validate([]).status).toBe(674);
});
