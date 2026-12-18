import { checkConstraintsForPackage, ConstraintCheckType } from '../src/schema/pig/ts/pig-package-constraints';
import { IAPackage, TPigItem } from '../src/schema/pig/ts/pig-metaclasses';

// Constraint tests operate on native package data, before item instantiation.
function fixture(): { pkg: IAPackage; references: TPigItem[] } {
    return JSON.parse(JSON.stringify({
        pkg: {
            id: 'd:package', itemType: 'cas:aPackage', instanceOf: 'cas:Package',
            graph: [{
                id: 'd:item', itemType: 'cas:anEntity', instanceOf: 'o:Class',
                hasProperty: [{ itemType: 'cas:aProperty', instanceOf: 'o:Name', value: 'Alice' }],
                hasTargetLink: [{ itemType: 'cas:aTargetLink', instanceOf: 'o:Link', idRef: 'd:target' }]
            }]
        },
        references: [
            { id: 'cas:Entity', itemType: 'cas:Entity' },
            { id: 'o:Class', itemType: 'cas:Entity', specializes: 'cas:Entity', enumeratedProperty: ['o:Name'], enumeratedTargetLink: ['o:Link'] },
            { id: 'o:Name', itemType: 'cas:Property', datatype: 'xs:string', maxCount: 1, maxLength: 10 },
            { id: 'o:Link', itemType: 'cas:Link' }
        ]
    }));
}

const checks = [
    ConstraintCheckType.aPropertyInstanceOf, ConstraintCheckType.aLinkInstanceOf,
    ConstraintCheckType.anEntityInstanceOf, ConstraintCheckType.enumeratedProperties,
    ConstraintCheckType.enumeratedLinks, ConstraintCheckType.ValueRanges
];

test('resolves external property, link and entity definitions', () => {
    const { pkg, references } = fixture();
    expect(checkConstraintsForPackage(pkg, { checkConstraints: checks }).ok).toBe(false);
    expect(checkConstraintsForPackage(pkg, { checkConstraints: checks, stagedItems: references }).ok).toBe(true);
});

test('applies external property value restrictions', () => {
    const { pkg, references } = fixture();
    const item = pkg.graph[0];
    if (!('hasProperty' in item)) throw new Error('Expected an entity');
    item.hasProperty[0].value = 'a string longer than ten';
    expect(checkConstraintsForPackage(pkg, { checkConstraints: checks, stagedItems: references }).ok).toBe(false);
});

test('uses resolved definitions for value restrictions and required properties', () => {
    const { pkg, references } = fixture();
    const resolveItem = (id: string) => references.find(reference => reference.id === id);
    expect(checkConstraintsForPackage(pkg, { checkConstraints: checks, resolveItem }).ok).toBe(true);
    const instance = pkg.graph[0];
    if (!('hasProperty' in instance)) throw new Error('Expected an entity');
    instance.hasProperty[0].value = 'a string longer than ten';
    expect(checkConstraintsForPackage(pkg, { checkConstraints: checks, resolveItem }).status).toBe(679);
    instance.hasProperty = [];
    const property = references.find(reference => reference.id === 'o:Name');
    if (!property) throw new Error('Expected a property definition');
    Object.assign(property, { minCount: 1 });
    expect(checkConstraintsForPackage(pkg, { checkConstraints: [ConstraintCheckType.aPropertyInstanceOf], resolveItem }).ok).toBe(false);
});

test('resolves inherited class restrictions transitively and terminates on cycles', () => {
    const { pkg, references } = fixture();
    const type = references.find(reference => reference.id === 'o:Class');
    if (!type) throw new Error('Expected a class definition');
    Object.assign(type, { specializes: 'o:Parent', enumeratedProperty: [] });
    references.push(JSON.parse('{"id":"o:Parent","itemType":"cas:Entity","specializes":"o:Class","enumeratedProperty":["o:Name"]}'));
    const resolveItem = jest.fn((id: string) => references.find(reference => reference.id === id));
    expect(checkConstraintsForPackage(pkg, { checkConstraints: [ConstraintCheckType.enumeratedProperties], resolveItem }).ok).toBe(true);
    expect(resolveItem.mock.calls.filter(([id]) => id === 'o:Parent')).toHaveLength(1);
});

test('resolves link and enumeration definitions to validate target values', () => {
    const { pkg, references } = fixture();
    const link = references.find(reference => reference.id === 'o:Link');
    if (!link) throw new Error('Expected a link definition');
    Object.assign(link, { enumeratedEndpoint: ['o:Enum'] });
    references.push(JSON.parse('{"id":"o:Enum","itemType":"cas:Enumeration","enumeratedValue":[{"id":"d:other"}]}'));
    const resolveItem = (id: string) => references.find(reference => reference.id === id);
    expect(checkConstraintsForPackage(pkg, { checkConstraints: [ConstraintCheckType.enumeratedValues], resolveItem }).status).toBe(677);
});

test('prefers supplied definitions over resolver results', () => {
    const { pkg, references } = fixture();
    const incorrect = JSON.parse('{"id":"o:Name","itemType":"cas:Link"}') as TPigItem;
    const resolveItem = (id: string) => id === 'o:Name' ? incorrect : references.find(reference => reference.id === id);
    expect(checkConstraintsForPackage(pkg, { checkConstraints: [ConstraintCheckType.aPropertyInstanceOf], stagedItems: references, resolveItem }).ok).toBe(true);
});

test('uses resolved definitions for link class and endpoint type checks', () => {
    const { pkg, references } = fixture();
    pkg.graph.push(JSON.parse('{"id":"o:LocalClass","itemType":"cas:Entity","enumeratedTargetLink":["o:Link"]}'));
    pkg.graph.push(JSON.parse('{"id":"o:LocalLink","itemType":"cas:Link","enumeratedEndpoint":["o:Enum","o:Class"]}'));
    references.push(JSON.parse('{"id":"o:Enum","itemType":"cas:Enumeration","enumeratedValue":[{"id":"d:other"}]}'));
    const resolveItem = (id: string) => references.find(reference => reference.id === id);
    expect(checkConstraintsForPackage(pkg, { checkConstraints: [ConstraintCheckType.enumeratedLinkClasses], resolveItem }).ok).toBe(true);
    expect(checkConstraintsForPackage(pkg, { checkConstraints: [ConstraintCheckType.enumeratedEndpoints], resolveItem }).status).toBe(684);
});

test('rejects a wrong local definition even when the external type matches', () => {
    const { pkg, references } = fixture();
    pkg.graph.push(JSON.parse('{"id":"o:Name","itemType":"cas:Link"}'));
    const result = checkConstraintsForPackage(pkg, { checkConstraints: checks, stagedItems: references });
    expect(result.ok).toBe(false);
    expect(result.statusText).toContain('expected cas:Property');
});

test('enforces only the required properties of the instance class', () => {
    const { pkg, references } = fixture();
    references.push(JSON.parse('{"id":"o:Unrelated","itemType":"cas:Property","minCount":1}'));
    expect(checkConstraintsForPackage(pkg, { checkConstraints: checks, stagedItems: references }).ok).toBe(true);
    const instance = pkg.graph[0];
    if (!('hasProperty' in instance)) throw new Error('Expected an entity');
    instance.hasProperty = [];
    const name = references.find(item => item.id === 'o:Name');
    if (!name) throw new Error('Expected a property definition');
    Object.assign(name, { minCount: 1 });
    expect(checkConstraintsForPackage(pkg, { checkConstraints: checks, stagedItems: references }).ok).toBe(false);
});

test.each([
    ['2024-02-29', true], ['2024-04-08Z', true], ['2024-04-08+14:00', true],
    ['2023-02-29', false], ['2024-13-01', false], ['2024-04-08+14:01', false],
    ['2024-04-08T00:00:00Z', false], ['', false]
])('validates xs:date %s', (value, valid) => {
    const { pkg, references } = fixture();
    const instance = pkg.graph[0];
    if (!('hasProperty' in instance)) throw new Error('Expected an entity');
    instance.hasProperty[0].value = value;
    const definition = references.find(item => item.id === 'o:Name');
    if (!definition) throw new Error('Expected a property definition');
    Object.assign(definition, { datatype: 'xs:date' });
    expect(checkConstraintsForPackage(pkg, { checkConstraints: [ConstraintCheckType.ValueRanges], stagedItems: references }).ok).toBe(valid);
});
