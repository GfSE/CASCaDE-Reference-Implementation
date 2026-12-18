import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick } from 'vue';
import { shallowMount } from '@vue/test-utils';
import { DEF } from '../../common/src/lib/definitions';
import { PLI } from '../../common/src/lib/platform-independence';
import { APackage, Entity, PigItemType } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { ItemCache } from '../src/stores/item-cache';
import ExportBase from '../src/plugins/export/export-base.vue';
import ttlPlugin from '../src/plugins/export/ttl/mount-export-ttl';
import xmlPlugin from '../src/plugins/export/xml/mount-export-xml';
import jsonldPlugin from '../src/plugins/export/jsonld/mount-export-jsonld';
import cypherPlugin from '../src/plugins/export/cypher/mount-export-cypher';
import { ExportConfig } from '../src/plugins/export/export-config';
import { selectExportPackages } from '../src/plugins/export/select-export-packages';
import { vuetifyLayoutStubs } from './vuetify-layout-stubs';

const namespace = DEF.casPath;
const infrastructureId = `${namespace}CASCaRA_Semantic_Infrastructure`;
const otherId = `${namespace}Other_Hosted`;
const makePackage = (id: string, context: APackage['context']) => new APackage().set({
    id, itemType: PigItemType.aPackage, instanceOf: 'cas:Package', context, graph: [],
    title: [{ value: id }], modified: '2026-01-01T00:00:00Z'
}, { checkConstraints: [] });
const context = [{ tag: 'cas:', uri: namespace }, { tag: 'alt:', uri: namespace }, { tag: 'd:', uri: 'https://example.org/data#' }];

function exportConfig(plugin: typeof ttlPlugin, name: string): ExportConfig {
    const app = createApp({});
    app.use(plugin);
    const component = app.component(name);
    if (!component || typeof component !== 'object' || !('props' in component)) throw new Error(`${name} export component not registered`);
    const props = component.props as { config: { default: () => ExportConfig } };
    return props.config.default();
}

function ttlConfig(): ExportConfig {
    return exportConfig(ttlPlugin, 'Export-TTL');
}

const container = { template: '<div><slot /></div>' };
const globals = { stubs: { ...vuetifyLayoutStubs, VDialog: container, VCardActions: container, VTextField: true, VCheckbox: true } };
type ExportVm = { openDialog(): void; exportPackages(): Promise<void>; optionValues: Record<string, boolean>; packageCount: number; errorMessage: string; successMessage: string };

beforeEach(() => {
    setActivePinia(createPinia());
    jest.useFakeTimers();
});
afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test('matches exact expanded package IDs including multiple packages in the same namespace', () => {
    DEF.hostedOntology.push({ tag: 'cas:', uri: namespace, packageId: otherId });
    try {
        const packages = [
            makePackage('alt:CASCaRA_Semantic_Infrastructure', context),
            makePackage(otherId, context),
            makePackage('cas:NotHosted', context),
            makePackage('d:Other', context)
        ];
        expect(packages.every(pkg => pkg.status().ok)).toBe(true);
        expect(selectExportPackages(packages, true, false).map(pkg => pkg.id)).toEqual(['cas:NotHosted', 'd:Other']);
        expect(selectExportPackages(packages, true, true)).toEqual(packages);
        expect(selectExportPackages(packages, false, false)).toEqual(packages);
        expect(packages).toHaveLength(4);
    } finally {
        DEF.hostedOntology.pop();
    }
});

test('uses the package context rather than the configured prefix spelling', () => {
    const alias = makePackage('alt:CASCaRA_Semantic_Infrastructure', context);
    alias.context = { alt: namespace };
    const rebound = makePackage('cas:CASCaRA_Semantic_Infrastructure', context);
    rebound.context = { cas: 'https://other.example/' };
    expect(selectExportPackages([alias, rebound], true, false).map(pkg => pkg.id)).toEqual([rebound.id]);
});

test('reports unresolved package prefixes and duplicate hosted package IDs', () => {
    const pkg = makePackage('d:example', context);
    pkg.context = [];
    expect(() => selectExportPackages([pkg], true, false)).toThrow("namespace 'd:' is missing or ambiguous");
    pkg.context = [{ tag: 'd:', uri: 'https://example.org/' }, { tag: 'd:', uri: 'https://other.example/' }];
    expect(() => selectExportPackages([pkg], true, false)).toThrow('missing or ambiguous');
    DEF.hostedOntology.push({ tag: 'other:', uri: namespace, packageId: infrastructureId });
    try {
        expect(() => selectExportPackages([pkg], true, false)).toThrow('Duplicate hosted ontology package ID');
    } finally {
        DEF.hostedOntology.pop();
    }
});

test('shows package ID resolution errors and prevents ZIP creation', async () => {
    const pkg = makePackage('d:example', context);
    pkg.context = [];
    ItemCache().items = [pkg];
    const zip = jest.spyOn(PLI, 'createZip');
    const wrapper = shallowMount(ExportBase, { props: { config: ttlConfig() }, global: globals });
    const vm = wrapper.vm as unknown as ExportVm;
    vm.openDialog();
    await nextTick();
    expect(wrapper.text()).toContain("Cannot resolve package ID 'd:example'");
    expect(vm.packageCount).toBe(0);
    await vm.exportPackages();
    expect(vm.errorMessage).toContain("Cannot resolve package ID 'd:example'");
    expect(zip).not.toHaveBeenCalled();
    wrapper.unmount();
});

test('TTL checkbox selects whole packages for ZIP export and updates its displayed count', async () => {
    const hosted = makePackage('cas:CASCaRA_Semantic_Infrastructure', context);
    const local = makePackage('d:local', context);
    const definition = new Entity().set({
        id: 'cas:LocalDefinition', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Local definition' }]
    });
    expect(definition.status().ok).toBe(true);
    local.graph = [definition];
    ItemCache().items = [hosted, local];
    const config = ttlConfig();
    expect(config.options?.find(option => option.key === 'includeHostedOntologies')).toMatchObject({ label: 'Include hosted ontologies', default: false });
    const transform = jest.spyOn(config, 'transformFn');
    const zip = jest.spyOn(PLI, 'createZip').mockReturnValue({ ok: true, status: 0, response: new Blob() });
    jest.spyOn(PLI, 'writeFile').mockResolvedValue({ ok: true, status: 0 });
    const wrapper = shallowMount(ExportBase, { props: { config }, global: globals });
    const vm = wrapper.vm as unknown as ExportVm;
    vm.openDialog();
    await nextTick();
    expect(vm.packageCount).toBe(1);
    expect(wrapper.text()).toContain('1 package(s) will be exported.');
    await vm.exportPackages();
    expect(transform).toHaveBeenCalledTimes(1);
    expect(transform.mock.calls[0][0].id).toBe('d:local');
    expect(Object.keys(zip.mock.calls[0][0])).toHaveLength(1);
    expect(Object.values(zip.mock.calls[0][0])[0]).toContain('cas:LocalDefinition');
    expect(vm.successMessage).toContain('1 package(s)');
    vm.optionValues.includeHostedOntologies = true;
    await nextTick();
    expect(vm.packageCount).toBe(2);
    await vm.exportPackages();
    expect(Object.keys(zip.mock.calls[1][0])).toHaveLength(2);
    expect(vm.successMessage).toContain('2 package(s)');
    wrapper.unmount();
});

test.each([
    ['Export-XML', xmlPlugin],
    ['Export-JSONLD', jsonldPlugin],
    ['Export-Cypher', cypherPlugin]
])('%s filters hosted packages by default and includes them when selected', async (name, plugin) => {
    ItemCache().items = [makePackage('cas:CASCaRA_Semantic_Infrastructure', context), makePackage('d:local', context)];
    const config = exportConfig(plugin, name);
    expect(config.options?.find(option => option.key === 'includeHostedOntologies')).toMatchObject({ label: 'Include hosted ontologies', default: false });
    const transform = jest.spyOn(config, 'transformFn');
    const zip = jest.spyOn(PLI, 'createZip').mockReturnValue({ ok: true, status: 0, response: new Blob() });
    jest.spyOn(PLI, 'writeFile').mockResolvedValue({ ok: true, status: 0 });
    const wrapper = shallowMount(ExportBase, { props: { config }, global: globals });
    const vm = wrapper.vm as unknown as ExportVm;
    vm.openDialog();
    await nextTick();
    expect(vm.packageCount).toBe(1);
    await vm.exportPackages();
    expect(transform.mock.calls.map(call => call[0].id)).toEqual(['d:local']);
    expect(Object.keys(zip.mock.calls[0][0])).toHaveLength(1);
    vm.optionValues.includeHostedOntologies = true;
    await nextTick();
    expect(vm.packageCount).toBe(2);
    await vm.exportPackages();
    expect(transform.mock.calls.slice(1).map(call => call[0].id)).toEqual(['cas:CASCaRA_Semantic_Infrastructure', 'd:local']);
    expect(Object.keys(zip.mock.calls[1][0])).toHaveLength(2);
    wrapper.unmount();
});

test('formats that have not opted in continue to export hosted packages', async () => {
    ItemCache().items = [makePackage('cas:CASCaRA_Semantic_Infrastructure', context)];
    const config = { ...ttlConfig(), filterHostedOntologies: undefined };
    const zip = jest.spyOn(PLI, 'createZip').mockReturnValue({ ok: true, status: 0, response: new Blob() });
    jest.spyOn(PLI, 'writeFile').mockResolvedValue({ ok: true, status: 0 });
    const wrapper = shallowMount(ExportBase, { props: { config }, global: globals });
    const vm = wrapper.vm as unknown as ExportVm;
    vm.openDialog();
    await nextTick();
    expect(vm.packageCount).toBe(1);
    await vm.exportPackages();
    expect(Object.keys(zip.mock.calls[0][0])).toHaveLength(1);
    wrapper.unmount();
});

test('reports nothing to export and keeps the checkbox available for hosted-only data', async () => {
    ItemCache().items = [makePackage('cas:CASCaRA_Semantic_Infrastructure', context)];
    const zip = jest.spyOn(PLI, 'createZip');
    const wrapper = shallowMount(ExportBase, { props: { config: ttlConfig() }, global: globals });
    const vm = wrapper.vm as unknown as ExportVm;
    vm.openDialog();
    await nextTick();
    expect(wrapper.text()).toContain('Nothing to export with the selected options.');
    expect(wrapper.findAllComponents({ name: 'v-checkbox' }).length).toBeGreaterThan(0);
    await vm.exportPackages();
    expect(vm.errorMessage).toContain('Nothing to export');
    expect(zip).not.toHaveBeenCalled();
    vm.optionValues.includeHostedOntologies = true;
    await nextTick();
    expect(vm.packageCount).toBe(1);
    wrapper.unmount();
});
