import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { shallowMount } from '@vue/test-utils';
import PageGraph from '../src/components/PageGraph.vue';
import { ItemCache } from '../src/stores/item-cache';
import { APackage, AnEntity, Entity, PigItemType, Relationship } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { LOG } from '../../common/src/lib/messages';
// Page tests do not install Vuetify; these stubs resolve its components and retain outline slots.
import { vuetifyLayoutStubs } from './vuetify-layout-stubs';

jest.mock('../src/lib/mermaid-render', () => ({
    renderMermaid: jest.fn(async () => ({ svg: '<svg></svg>' })),
    graphNodeKey: jest.fn(),
    drawDoubleLinks: jest.fn()
}));

interface Node {
    id: string;
    children: Node[];
}

function entity(id: string, specializes?: string): Entity {
    return new Entity().set({ id, specializes, itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: id, lang: 'en' }] });
}

function relationship(id: string, specializes?: string): Relationship {
    return new Relationship().set({ id, specializes, itemType: PigItemType.Relationship, instanceOf: 'owl:Class', title: [{ value: id, lang: 'en' }] });
}

describe('graph outline', () => {
    beforeEach(() => setActivePinia(createPinia()));

    it('shows package nodes followed by nested Entity and Relationship types without section folders', () => {
        const child = new AnEntity().set({ id: 'd:child', itemType: PigItemType.anEntity, instanceOf: 'o:child', title: [{ value: 'Child', lang: 'en' }], modified: '2026-01-01T00:00:00Z' });
        const pkg = new APackage();
        Object.assign(pkg, { id: 'd:package', title: [{ value: 'Package', lang: 'en' }], graph: [child] });
        ItemCache().items = [pkg, child, entity('o:grandchild', 'o:child'), relationship('o:relation', 'cas:Relationship'), entity('o:child', 'cas:Entity'), relationship('cas:Relationship'), entity('cas:Entity')];
        const error = jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
        const wrapper = shallowMount(PageGraph, { global: { stubs: vuetifyLayoutStubs } });
        try {
            const nodes: Node[] = wrapper.getComponent({ name: 'NavOutline' }).props('nodes');
            expect(nodes.map(node => node.id)).toEqual(['d:package', 'cas:Entity', 'cas:Relationship']);
            expect(nodes[0].children[0].id).toBe('d:package:cas:RecycleBin');
            expect(nodes[0].children[0].children[0].id).toBe('d:child');
            expect(nodes[1].children[0].id).toBe('o:child');
            expect(nodes[1].children[0].children[0].id).toBe('o:grandchild');
            expect(nodes[2].children[0].id).toBe('o:relation');
            expect(error).not.toHaveBeenCalled();
        } finally {
            wrapper.unmount();
            error.mockRestore();
        }
    });

    it('keeps unexpected roots and cyclic types visible and logs errors', () => {
        const error = jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
        ItemCache().items = [entity('o:standalone'), entity('o:a', 'o:b'), entity('o:b', 'o:a'), relationship('o:self', 'o:self')];
        const wrapper = shallowMount(PageGraph, { global: { stubs: vuetifyLayoutStubs } });
        try {
            const nodes: Node[] = wrapper.getComponent({ name: 'NavOutline' }).props('nodes');
            expect(nodes.map(node => node.id)).toEqual(['o:standalone', 'o:b', 'o:self']);
            expect(nodes[1].children[0].id).toBe('o:a');
            expect(error).toHaveBeenCalledTimes(5);
            expect(error).toHaveBeenCalledWith("[PageGraph] Cyclic specialization involving 'o:b'; showing it at the top level.");
            expect(error).toHaveBeenCalledWith("[PageGraph] Cyclic specialization involving 'o:self'; showing it at the top level.");
            expect(error).toHaveBeenCalledWith("[PageGraph] Top-level type 'o:standalone' does not mirror its metamodel item type 'cas:Entity'.");
            expect(error).toHaveBeenCalledWith("[PageGraph] Top-level type 'o:b' does not mirror its metamodel item type 'cas:Entity'.");
            expect(error).toHaveBeenCalledWith("[PageGraph] Top-level type 'o:self' does not mirror its metamodel item type 'cas:Relationship'.");
        } finally {
            wrapper.unmount();
            error.mockRestore();
        }
    });

    it('selects a nested graph type and opens its ancestors', async () => {
        ItemCache().items = [entity('cas:Entity'), entity('o:child', 'cas:Entity'), entity('o:grandchild', 'o:child')];
        const wrapper = shallowMount(PageGraph, { global: { stubs: { ...vuetifyLayoutStubs, NavOutline: false } } });
        try {
            const page = wrapper.vm as typeof wrapper.vm & { selectItem(id: string): void; selectedId: string };
            const outline = wrapper.getComponent({ name: 'NavOutline' }).vm as { selectedId: string; openedIds: string[] };
            page.selectItem('o:grandchild');
            await nextTick();
            expect(page.selectedId).toBe('o:grandchild');
            expect(outline.selectedId).toBe('o:grandchild');
            expect(outline.openedIds).toEqual(['cas:Entity', 'o:child']);
        } finally {
            wrapper.unmount();
        }
    });
});
