import { DEF } from '../src/lib/definitions';
import { APackage, AProperty, ATargetLink, PigItemType, PigItemTypeValue, TPigItem } from '../src/schema/pig/ts/pig-metaclasses';
import { checkConstraintsForPackage, ConstraintCheckType } from '../src/schema/pig/ts/pig-package-constraints';

const pkg = () => new APackage().set({ id: 'd:package', itemType: PigItemType.aPackage, instanceOf: 'cas:Package', context: [], graph: [] }, { checkConstraints: [] });
const item = (id: string, itemType: PigItemTypeValue, specializes?: string): TPigItem =>
    JSON.parse(JSON.stringify({ id, itemType, instanceOf: 'owl:Class', specializes }));

test.each([
    [PigItemType.Entity, ConstraintCheckType.EntitySpecializes],
    [PigItemType.Relationship, ConstraintCheckType.RelationshipSpecializes],
    [PigItemType.Property, ConstraintCheckType.PropertySpecializes],
    [PigItemType.Link, ConstraintCheckType.LinkSpecializes],
    [PigItemType.Enumeration, ConstraintCheckType.EnumerationSpecializes]
])('checks %s specialization against loaded graph and context', (type, check) => {
    const data = pkg();
    const child = item('o:child', type, 'o:parent');
    data.graph = [child];
    const validate = (stagedItems: TPigItem[] = []) => checkConstraintsForPackage(data, { checkConstraints: [check], stagedItems });
    expect(validate().status).toBe(675);
    expect(validate([item('o:parent', type)]).ok).toBe(true);
    expect(validate([item('o:parent', PigItemType.anEntity)]).status).toBe(675);
    expect(checkConstraintsForPackage(data, { checkConstraints: [check], resolveItem: id => id === 'o:parent' ? item(id, type) : undefined }).ok).toBe(true);
    child.specializes = 'dcterms:parent';
    expect(validate().ok).toBe(true);
    expect(validate([item('dcterms:parent', PigItemType.anEntity)]).status).toBe(675);
    child.specializes = 'http://schema.org/Thing';
    expect(validate().ok).toBe(true);
    child.specializes = 'cas:Entity';
    expect(validate().status).toBe(675);
    child.specializes = 'hosted:parent';
    DEF.hostedOntology.push({ tag: 'hosted:', uri: 'https://example.org/hosted#', packageId: 'https://example.org/hosted#package', description: 'test' });
    try {
        expect(validate().status).toBe(675);
    } finally {
        DEF.hostedOntology.pop();
    }
});

test('does not resolve the schema-validated OWL instanceOf of class definitions', () => {
    const data = pkg();
    data.graph = [item('o:class', PigItemType.Entity), item('cas:Package', PigItemType.Entity)];
    const checks = [ConstraintCheckType.aPackageInstanceOf, ConstraintCheckType.EntitySpecializes];
    expect(checkConstraintsForPackage(data, { checkConstraints: checks }).ok).toBe(true);
});

test('resolves staged definitions before loaded definitions and rejects wrong staged types', () => {
    const data = pkg();
    data.graph = [item('o:child', PigItemType.Entity, 'o:parent')];
    const checkConstraints = [ConstraintCheckType.EntitySpecializes];
    const loadedItems = [item('o:parent', PigItemType.Entity)];
    expect(checkConstraintsForPackage(data, { checkConstraints, loadedItems }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints, loadedItems, stagedItems: [item('o:parent', PigItemType.Link)] }).status).toBe(675);
    expect(checkConstraintsForPackage(data, { checkConstraints, loadedItems: [item('o:parent', PigItemType.Link)], stagedItems: loadedItems }).ok).toBe(true);
});

test('checks embedded property and link types on the package using loaded resolvers', () => {
    const data = pkg();
    data.hasProperty = [new AProperty().set({ itemType: PigItemType.aProperty, instanceOf: 'dcterms:title', value: 'test' })];
    data.hasTargetLink = [new ATargetLink().set({ itemType: PigItemType.aTargetLink, instanceOf: 'schema:link', idRef: 'd:target' })];
    const propertyCheck = [ConstraintCheckType.aPropertyInstanceOf];
    const linkCheck = [ConstraintCheckType.aLinkInstanceOf];
    expect(checkConstraintsForPackage(data, { checkConstraints: propertyCheck }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: linkCheck }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: propertyCheck, requireLoadedTypes: true }).status).toBe(673);
    expect(checkConstraintsForPackage(data, { checkConstraints: linkCheck, requireLoadedTypes: true }).status).toBe(673);
    const resolveItem = (id: string) => id === 'dcterms:title' ? item(id, PigItemType.Property) : id === 'schema:link' ? item(id, PigItemType.Link) : undefined;
    expect(checkConstraintsForPackage(data, { checkConstraints: propertyCheck, resolveItem, requireLoadedTypes: true }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: linkCheck, resolveItem, requireLoadedTypes: true }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: propertyCheck, resolveItem: id => item(id, PigItemType.Link) }).status).toBe(673);
    expect(checkConstraintsForPackage(data, { checkConstraints: linkCheck, resolveItem: id => item(id, PigItemType.Property) }).status).toBe(673);
    data.hasProperty[0].instanceOf = 'http://purl.org/dc/terms/contributor';
    expect(checkConstraintsForPackage(data, { checkConstraints: propertyCheck }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints: propertyCheck, requireLoadedTypes: true }).status).toBe(673);
    data.hasProperty[0].instanceOf = 'o:missing';
    data.hasTargetLink[0].instanceOf = 'o:missing';
    expect(checkConstraintsForPackage(data, { checkConstraints: propertyCheck }).status).toBe(673);
    expect(checkConstraintsForPackage(data, { checkConstraints: linkCheck }).status).toBe(673);
});

test('passes the instance type policy through package set', () => {
    const data = pkg();
    data.hasProperty = [new AProperty().set({ itemType: PigItemType.aProperty, instanceOf: 'dcterms:contributor', value: 'test' })];
    const checkConstraints = [ConstraintCheckType.aPropertyInstanceOf];
    expect(new APackage().set(data.get(), { checkConstraints }).status().ok).toBe(true);
    const strict = new APackage().set(data.get(), { checkConstraints, requireLoadedTypes: true }).status();
    expect(strict.ok).toBe(false);
    expect(strict.statusText).toContain("instanceOf='dcterms:contributor'");
});

test('nested packages resolve types from the parent graph and optional reference items', () => {
    const parentType = { id: 'cas:Package', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Package' }] };
    const externalType = { id: 'o:External', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'External' }] };
    const childType = { id: 'o:Child', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Child' }], specializes: 'o:External' };
    const nested = { id: 'd:nested', itemType: PigItemType.aPackage, instanceOf: 'cas:Package', context: [], graph: [childType] };
    const parent = JSON.parse(JSON.stringify({ id: 'd:parent', itemType: PigItemType.aPackage, instanceOf: 'cas:Package', context: [], graph: [parentType, nested] }));
    const checkConstraints = [ConstraintCheckType.aPackageInstanceOf, ConstraintCheckType.EntitySpecializes];
    const withoutReferences = new APackage().set(parent, { checkConstraints });
    expect(withoutReferences.status().ok).toBe(false);
    expect(withoutReferences.status().statusText).toContain('o:External');
    const withReferences = new APackage().set(parent, { checkConstraints, stagedItems: [externalType] });
    expect(withReferences.status().ok).toBe(true);
    const withLoaded = new APackage().set(parent, { checkConstraints, loadedItems: [externalType] });
    expect(withLoaded.status().ok).toBe(true);
    const wrongType = { id: 'o:External', itemType: PigItemType.Link };
    const stagedWins = new APackage().set(parent, { checkConstraints, stagedItems: [externalType], loadedItems: [wrongType] });
    expect(stagedWins.status().ok).toBe(true);
    const withParentGraph = new APackage().set(JSON.parse(JSON.stringify({ ...parent, graph: [parentType, externalType, nested] })), { checkConstraints, loadedItems: [wrongType] });
    expect(withParentGraph.status().ok).toBe(true);
});

test('accepts a JSON-LD package context property unless loaded types are required', () => {
    const doc = {
        '@context': {
            cas: 'https://product-information-graph.org/ontology/metamodel#',
            d: 'https://example.org/data#',
            dcterms: 'http://purl.org/dc/terms/',
            owl: 'http://www.w3.org/2002/07/owl#'
        },
        '@id': 'd:package',
        '@type': 'cas:Package',
        'cas:itemType': { '@id': 'cas:aPackage' },
        'dcterms:contributor': [{ '@value': 'a contributor' }],
        '@graph': [{
            '@id': 'cas:Package',
            '@type': 'owl:Class',
            'cas:itemType': { '@id': 'cas:Entity' },
            'dcterms:title': [{ '@value': 'Package' }]
        }]
    };
    expect(new APackage().setJSONLD(doc).status().ok).toBe(true);
    const strict = new APackage().setJSONLD(doc, { requireLoadedTypes: true }).status();
    expect(strict.ok).toBe(false);
    expect(strict.statusText).toContain("instanceOf='dcterms:contributor'");
});

test('checks source link types under the configured policy', () => {
    const data = pkg();
    data.graph = [JSON.parse(JSON.stringify({ id: 'd:relationship', itemType: PigItemType.aRelationship, instanceOf: 'o:Type', hasSourceLink: [{ itemType: PigItemType.aSourceLink, instanceOf: 'dcterms:source', idRef: 'd:target' }] }))];
    const checkConstraints = [ConstraintCheckType.aLinkInstanceOf];
    expect(checkConstraintsForPackage(data, { checkConstraints }).ok).toBe(true);
    expect(checkConstraintsForPackage(data, { checkConstraints, requireLoadedTypes: true }).status).toBe(673);
    expect(checkConstraintsForPackage(data, { checkConstraints, stagedItems: [item('dcterms:source', PigItemType.Entity)] }).status).toBe(673);
    expect(checkConstraintsForPackage(data, { checkConstraints, stagedItems: [item('dcterms:source', PigItemType.Link)], requireLoadedTypes: true }).ok).toBe(true);
});
