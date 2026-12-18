import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { shallowMount } from '@vue/test-utils';
import { DEF } from '../../common/src/lib/definitions';
import { LOG } from '../../common/src/lib/messages';
import { APackage, PigItemType } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { ItemCache } from '../src/stores/item-cache';
import Neo4jExport from '../src/plugins/export/neo4j-api/export-neo4j.vue';
import * as neo4jExport from '../src/plugins/export/neo4j-api/neo4j-export';
import { vuetifyLayoutStubs } from './vuetify-layout-stubs';

const context = [{ tag: 'cas:', uri: DEF.casPath }, { tag: 'd:', uri: 'https://example.org/data#' }];
const makePackage = (id: string) => new APackage().set({
    id, itemType: PigItemType.aPackage, instanceOf: 'cas:Package', context, graph: [],
    title: [{ value: id }], modified: '2026-01-01T00:00:00Z'
}, { checkConstraints: [] });
const container = { template: '<div><slot /></div>' };
const globals = { stubs: { ...vuetifyLayoutStubs, VDialog: container, VCardActions: container, VTextField: true, VCheckbox: true } };
type Neo4jVm = { openDialog(): void; exportPackages(): Promise<void>; includeHostedOntologies: boolean; packageCount: number; errorMessage: string };

beforeEach(() => {
    setActivePinia(createPinia());
    jest.useFakeTimers();
    jest.spyOn(LOG, 'info').mockImplementation(() => undefined);
});
afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test('Neo4j export excludes hosted packages by default and includes them when selected', async () => {
    ItemCache().items = [makePackage('cas:CASCaRA_Semantic_Infrastructure'), makePackage('d:local')];
    const send = jest.spyOn(neo4jExport, 'exportToNeo4j').mockResolvedValue({ ok: true, message: 'Exported' });
    const wrapper = shallowMount(Neo4jExport, { global: globals });
    const vm = wrapper.vm as unknown as Neo4jVm;
    vm.openDialog();
    await nextTick();
    expect(vm.includeHostedOntologies).toBe(false);
    expect(wrapper.findComponent({ name: 'v-checkbox' }).attributes('label')).toBe('Include hosted ontologies');
    expect(vm.packageCount).toBe(1);
    await vm.exportPackages();
    expect(send.mock.calls[0][0]).toContain('d:local');
    expect(send.mock.calls[0][0]).not.toContain('cas:CASCaRA_Semantic_Infrastructure');
    vm.includeHostedOntologies = true;
    await nextTick();
    expect(vm.packageCount).toBe(2);
    await vm.exportPackages();
    expect(send.mock.calls[1][0]).toContain('d:local');
    expect(send.mock.calls[1][0]).toContain('cas:CASCaRA_Semantic_Infrastructure');
    vm.openDialog();
    expect(vm.includeHostedOntologies).toBe(false);
    wrapper.unmount();
});

test('Neo4j export reports hosted-only selections and never sends an empty graph', async () => {
    ItemCache().items = [makePackage('cas:CASCaRA_Semantic_Infrastructure')];
    const send = jest.spyOn(neo4jExport, 'exportToNeo4j');
    const wrapper = shallowMount(Neo4jExport, { global: globals });
    const vm = wrapper.vm as unknown as Neo4jVm;
    vm.openDialog();
    await nextTick();
    expect(vm.packageCount).toBe(0);
    expect(wrapper.text()).toContain('Nothing to export with the selected options.');
    expect(wrapper.findComponent({ name: 'v-checkbox' }).exists()).toBe(true);
    await vm.exportPackages();
    expect(vm.errorMessage).toContain('Nothing to export');
    expect(send).not.toHaveBeenCalled();
    vm.includeHostedOntologies = true;
    await nextTick();
    expect(vm.packageCount).toBe(1);
    wrapper.unmount();
});

test('Neo4j export reports unresolvable package IDs without connecting', async () => {
    const pkg = makePackage('d:local');
    pkg.context = [];
    ItemCache().items = [pkg];
    const send = jest.spyOn(neo4jExport, 'exportToNeo4j');
    jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
    const wrapper = shallowMount(Neo4jExport, { global: globals });
    const vm = wrapper.vm as unknown as Neo4jVm;
    vm.openDialog();
    await nextTick();
    expect(wrapper.text()).toContain("Cannot resolve package ID 'd:local'");
    await vm.exportPackages();
    expect(vm.errorMessage).toContain("Cannot resolve package ID 'd:local'");
    expect(send).not.toHaveBeenCalled();
    wrapper.unmount();
});
