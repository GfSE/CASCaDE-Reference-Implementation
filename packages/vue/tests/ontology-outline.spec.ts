import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { shallowMount } from '@vue/test-utils';
import { IDBFactory } from 'fake-indexeddb';
import { serialize, deserialize } from 'v8';
import PageOntology from '../src/components/PageOntology.vue';
import { ItemCache } from '../src/stores/item-cache';
import { AssetCache } from '../src/stores/asset-cache';
import { commitImport } from '../src/plugins/import/import-transaction';
import { APackage, Entity, Enumeration, Link, PigItemType, Property, Relationship } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { LOG } from '../../common/src/lib/messages';
// Page tests do not install Vuetify; these stubs resolve its components and retain outline slots.
import { vuetifyLayoutStubs } from './vuetify-layout-stubs';

interface Node {
    id: string;
    title: string;
    html: string;
    children: Node[];
}

function entity(id: string, specializes?: string): Entity {
    return new Entity().set({ id, specializes, itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: id, lang: 'en' }] });
}

function link(id: string, specializes?: string): Link {
    return new Link().set({ id, specializes, itemType: PigItemType.Link, instanceOf: 'owl:ObjectProperty', title: [{ value: id, lang: 'en' }], enumeratedEndpoint: ['cas:Entity'] });
}

function property(id: string, specializes?: string): Property {
    return new Property().set({ id, specializes, itemType: PigItemType.Property, instanceOf: 'owl:DatatypeProperty', title: [{ value: id, lang: 'en' }], datatype: 'xs:string' });
}

function root(nodes: Node[], id: string): Node {
    const result = nodes.find(node => node.id === id);
    if (!result) throw new Error(`Missing outline root ${id}`);
    return result;
}

describe('ontology outline', () => {
    beforeEach(() => setActivePinia(createPinia()));

    it('nests types by specialization and reports unexpected top-level types', () => {
        const error = jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
        ItemCache().items = [
            entity('o:grandchild', 'o:child'),
            entity('o:child', 'cas:Entity'),
            property('o:propertyChild', 'cas:Property'),
            entity('o:standalone'),
            entity('o:orphan', 'o:missing'),
            entity('o:crossGroup', 'cas:Link'),
            link('cas:Link'),
            entity('cas:Entity'),
            property('cas:Property'),
            link('o:linkChild', 'cas:Link'),
            new Enumeration().set({ id: 'cas:Enumeration', itemType: PigItemType.Enumeration, instanceOf: 'owl:Class', title: [{ value: 'Enumeration', lang: 'en' }], datatype: 'xs:string', enumeratedValue: [] }),
            new Relationship().set({ id: 'cas:Relationship', itemType: PigItemType.Relationship, instanceOf: 'owl:Class', title: [{ value: 'Relationship', lang: 'en' }] })
        ];
        const wrapper = shallowMount(PageOntology, { global: { stubs: vuetifyLayoutStubs } });
        try {
            const nodes: Node[] = wrapper.getComponent({ name: 'NavOutline' }).props('nodes');
            expect(nodes.map(node => node.id)).toEqual(['cas:Enumeration', 'cas:Property', 'cas:Link', 'o:standalone', 'o:orphan', 'o:crossGroup', 'cas:Entity', 'cas:Relationship']);
            expect(root(nodes, 'cas:Entity').children[0].id).toBe('o:child');
            expect(root(nodes, 'cas:Entity').children[0].children[0].id).toBe('o:grandchild');
            expect(root(nodes, 'cas:Property').children[0].id).toBe('o:propertyChild');
            expect(root(nodes, 'cas:Link').children[0].id).toBe('o:linkChild');
            expect(root(nodes, 'cas:Property').html).toContain('cas:Property');
            expect(error).toHaveBeenCalledTimes(3);
            for (const id of ['o:standalone', 'o:orphan', 'o:crossGroup']) {
                expect(error).toHaveBeenCalledWith(`[PageOntology] Top-level type '${id}' does not mirror its metamodel item type 'cas:Entity'.`);
            }
        } finally {
            wrapper.unmount();
            error.mockRestore();
        }
    });

    it('keeps cyclic and self-specializing types visible without creating a cyclic tree', () => {
        const error = jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
        ItemCache().items = [entity('o:a', 'o:b'), entity('o:b', 'o:a'), entity('o:self', 'o:self'), entity('o:leaf', 'o:a')];
        const wrapper = shallowMount(PageOntology, { global: { stubs: vuetifyLayoutStubs } });
        try {
            const nodes: Node[] = wrapper.getComponent({ name: 'NavOutline' }).props('nodes');
            expect(nodes.map(node => node.id)).toEqual(['o:b', 'o:self']);
            expect(nodes[0].children[0].id).toBe('o:a');
            expect(nodes[0].children[0].children[0].id).toBe('o:leaf');
            expect(error).toHaveBeenCalledTimes(4);
            expect(error).toHaveBeenCalledWith("[PageOntology] Cyclic specialization involving 'o:b'; showing it at the top level.");
            expect(error).toHaveBeenCalledWith("[PageOntology] Cyclic specialization involving 'o:self'; showing it at the top level.");
            for (const id of ['o:b', 'o:self']) {
                expect(error).toHaveBeenCalledWith(`[PageOntology] Top-level type '${id}' does not mirror its metamodel item type 'cas:Entity'.`);
            }
        } finally {
            wrapper.unmount();
            error.mockRestore();
        }
    });

    it('lists types using properties and links and navigates to them', async () => {
        const propertyRoot = property('cas:Property');
        const propertyChild = property('o:property', 'cas:Property');
        const unusedProperty = property('o:unusedProperty', 'cas:Property');
        const composingProperty = property('o:composing', 'cas:Property');
        composingProperty.composes = ['o:property'];
        const linkRoot = link('cas:Link');
        const linkChild = link('o:link', 'cas:Link');
        const unusedLink = link('o:unusedLink', 'cas:Link');
        const entityRoot = entity('cas:Entity');
        const entityChild = entity('o:entity', 'cas:Entity');
        entityChild.title = [{ value: 'Entity title', lang: 'en' }];
        entityChild.enumeratedProperty = ['o:property', 'o:property'];
        entityChild.enumeratedTargetLink = ['o:link'];
        const relationshipRoot = new Relationship().set({ id: 'cas:Relationship', itemType: PigItemType.Relationship, instanceOf: 'owl:Class', title: [{ value: 'Relationship', lang: 'en' }] });
        relationshipRoot.enumeratedProperty = ['o:property'];
        relationshipRoot.enumeratedSourceLink = ['o:link'];
        relationshipRoot.enumeratedTargetLink = ['o:link'];
        const enumeration = new Enumeration().set({ id: 'cas:Enumeration', itemType: PigItemType.Enumeration, instanceOf: 'owl:Class', title: [{ value: 'Enumeration', lang: 'en' }], datatype: 'xs:string', enumeratedValue: [] });
        enumeration.enumeratedProperty = ['o:property'];
        ItemCache().items = [propertyRoot, propertyChild, unusedProperty, composingProperty, linkRoot, linkChild, unusedLink, entityRoot, entityChild, relationshipRoot, enumeration];
        const page = shallowMount(PageOntology, { global: { stubs: { ...vuetifyLayoutStubs, NavOutline: false } } });
        try {
            const outline = page.getComponent({ name: 'NavOutline' });
            const vm = outline.vm as typeof outline.vm & { selectNode(id: string): void; openedIds: string[]; selectedId: string };
            const usedByField = () => {
                const label = page.findAll('dt').find(dt => dt.text() === 'Used by');
                const value = label?.element.nextElementSibling;
                if (!(value instanceof HTMLElement)) throw new Error('Missing Used by field');
                return value;
            };

            vm.selectNode('o:property');
            await nextTick();
            await nextTick();
            expect(Array.from(usedByField().querySelectorAll('a')).map(a => a.dataset.itemId)).toEqual(['o:entity', 'cas:Relationship', 'cas:Enumeration']);
            expect(usedByField().textContent).toContain('Entity title');
            await page.get('a.cascara-type-ref[data-item-id="o:entity"]').trigger('click');
            await nextTick();
            expect(vm.selectedId).toBe('o:entity');
            expect(vm.openedIds).toEqual(['cas:Entity']);

            vm.selectNode('o:link');
            await nextTick();
            await nextTick();
            expect(Array.from(usedByField().querySelectorAll('a')).map(a => a.dataset.itemId)).toEqual(['o:entity', 'cas:Relationship']);
            vm.selectNode('cas:Property');
            await nextTick();
            await nextTick();
            expect(usedByField().textContent).toBe('—');
            vm.selectNode('cas:Link');
            await nextTick();
            await nextTick();
            expect(usedByField().textContent).toBe('—');
            for (const id of ['o:unusedProperty', 'o:unusedLink']) {
                vm.selectNode(id);
                await nextTick();
                await nextTick();
                expect(usedByField().textContent).toBe('—');
            }
        } finally {
            page.unmount();
        }
    });

    it('renders a replaced XML package icon after reloading the cache', async () => {
        const previousIndexedDB = Object.getOwnPropertyDescriptor(global, 'indexedDB');
        const previousClone = Object.getOwnPropertyDescriptor(global, 'structuredClone');
        Object.defineProperty(global, 'indexedDB', { configurable: true, value: new IDBFactory() });
        Object.defineProperty(global, 'structuredClone', { configurable: true, value: (value: unknown) => deserialize(serialize(value)) });
        try {
            ItemCache().initialized = true;
            AssetCache().initialized = true;
            const packageResult = (icon: string) => {
                const pkg = new APackage().setXML(`<cas:aPackage xmlns:cas="https://example.org/cas#" xmlns:d="https://example.org/data#" xmlns:o="https://example.org/ontology#" xmlns:owl="http://www.w3.org/2002/07/owl#" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dcterms="http://purl.org/dc/terms/" id="d:package" rdf:type="cas:Package">
                    <graph>
                        <cas:Entity id="cas:Package" rdf:type="owl:Class"><dcterms:title>Package</dcterms:title><cas:specializes>cas:Entity</cas:specializes></cas:Entity>
                        <cas:Entity id="cas:Entity" rdf:type="owl:Class"><dcterms:title>Entity</dcterms:title></cas:Entity>
                        <cas:Entity id="o:Change" rdf:type="owl:Class"><dcterms:title>Change</dcterms:title><cas:specializes>cas:Entity</cas:specializes>${icon}</cas:Entity>
                    </graph>
                </cas:aPackage>`, { checkConstraints: [] });
                expect(pkg.status().ok).toBe(true);
                return { ...pkg.status(), response: pkg.getItems() };
            };
            const icon = `<cas:icon><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g class="outline"><polygon points="20.5,18.79 20.5,11.54 15.98,12.84 15.98,20.34"/></g></svg></cas:icon>`;
            await commitImport([packageResult('')], [], 'replace');
            await commitImport([packageResult(icon)], [], 'update');
            expect((ItemCache().items.find(item => item.id === 'o:Change') as Entity).icon).toBeUndefined();
            await commitImport([packageResult(icon)], [], 'replace');
            setActivePinia(createPinia());
            await ItemCache().loadFromStorage();
            const page = shallowMount(PageOntology, { global: { stubs: { ...vuetifyLayoutStubs, NavOutline: false } } });
            try {
                const outline = page.getComponent({ name: 'NavOutline' });
                (outline.vm as typeof outline.vm & { selectNode(id: string): void }).selectNode('o:Change');
                await nextTick();
                await nextTick();
                expect(page.get('.meta-icon polygon').attributes('points')).toBe('20.5,18.79 20.5,11.54 15.98,12.84 15.98,20.34');
            } finally {
                page.unmount();
            }
        } finally {
            if (previousIndexedDB) Object.defineProperty(global, 'indexedDB', previousIndexedDB);
            else Reflect.deleteProperty(global, 'indexedDB');
            if (previousClone) Object.defineProperty(global, 'structuredClone', previousClone);
            else Reflect.deleteProperty(global, 'structuredClone');
        }
    });

    it('renders an SVG icon imported from XML in the content pane', async () => {
        const item = new Entity().setXML(`<cas:Entity xmlns:cas="https://example.org/cas#" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dcterms="http://purl.org/dc/terms/" id="cas:Entity" rdf:type="owl:Class">
            <dcterms:title>Entity</dcterms:title>
            <cas:icon><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g class="outline"><polygon points="3,4 9,2 15,4"/></g></svg></cas:icon>
        </cas:Entity>`);
        expect(item.status().ok).toBe(true);
        ItemCache().items = [item];
        const page = shallowMount(PageOntology, { global: { stubs: { ...vuetifyLayoutStubs, NavOutline: false } } });
        try {
            const outline = page.getComponent({ name: 'NavOutline' });
            (outline.vm as typeof outline.vm & { selectNode(id: string): void }).selectNode('cas:Entity');
            await nextTick();
            await nextTick();
            const svg = page.get('.meta-icon svg');
            expect(svg.attributes('viewBox')).toBe('0 0 24 24');
            expect(svg.get('polygon').attributes('points')).toBe('3,4 9,2 15,4');
        } finally {
            page.unmount();
        }
    });

    it('resolves cross-reference titles and allows selecting a deeply nested type', async () => {
        const error = jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
        const entityRoot = entity('cas:Entity');
        entityRoot.enumeratedProperty = ['o:propertyChild'];
        ItemCache().items = [entityRoot, property('cas:Property'), property('o:propertyChild', 'cas:Property')];
        const page = shallowMount(PageOntology, { global: { stubs: { ...vuetifyLayoutStubs, NavOutline: false } } });
        try {
            const outline = page.getComponent({ name: 'NavOutline' });
            const nodes: Node[] = outline.props('nodes');
            const entityNode = root(nodes, 'cas:Entity');
            expect(entityNode.html).toContain('class="cascara-type-ref"');
            expect(entityNode.html).toContain('data-item-id="o:propertyChild"');
            const vm = outline.vm as typeof outline.vm & { selectNode(id: string): void; openedIds: string[]; selectedId: string };
            vm.selectNode('cas:Entity');
            await nextTick();
            await nextTick();
            await page.get('a.cascara-type-ref').trigger('click');
            await nextTick();
            expect(vm.selectedId).toBe('o:propertyChild');
            expect(vm.openedIds).toEqual(['cas:Property']);
            const selections = outline.emitted('select') || [];
            expect(selections[selections.length - 1][0]).toMatchObject({ id: 'o:propertyChild' });
            expect(error).not.toHaveBeenCalled();
        } finally {
            page.unmount();
            error.mockRestore();
        }
    });
});
