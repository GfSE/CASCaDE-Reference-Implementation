import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { shallowMount } from '@vue/test-utils';
import ImportBase from '../src/plugins/import/import-base.vue';
import UrlQueries from '../src/components/UrlQueries.vue';
import ImportNeo4j from '../src/plugins/import/neo4j/import-neo4j.vue';
import * as transaction from '../src/plugins/import/import-transaction';
import { JsonldImporter } from '../../common/src/import/jsonld/import-jsonld';
import { Neo4jImporter } from '../../common/src/import/neo4j/import-neo4j';
import { LOG } from '../../common/src/lib/messages';
import { vuetifyLayoutStubs } from './vuetify-layout-stubs';

const stubs = { ...vuetifyLayoutStubs, VDialog: { template: '<div><slot /></div>' }, VCardActions: { template: '<div><slot /></div>' }, VFileInput: true, VTextField: true };
const globals = { stubs, mocks: { $route: { query: {} }, $router: { push: jest.fn(), replace: jest.fn() } } };

type DialogVm = {
    selectedFiles: File[];
    password: string;
    successMessage: string;
    errorMessages: string[];
    onSubmit(mode: 'replace' | 'update'): Promise<void>;
    runImport(url: string, mode: 'replace' | 'update'): Promise<void>;
};

beforeEach(() => {
    setActivePinia(createPinia());
    jest.useFakeTimers();
    globals.mocks.$router.push.mockClear();
    jest.spyOn(JsonldImporter, 'import').mockResolvedValue([]);
    jest.spyOn(Neo4jImporter, 'import').mockResolvedValue([]);
});

afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test.each([0, 1, 2])('import dialogs report %i additional packages only after success', async dependencyCount => {
    jest.spyOn(transaction, 'commitImport').mockResolvedValue({ selectedCount: 1, dependencyCount });
    const wrappers = [
        shallowMount(ImportBase, { props: { config: { buttonLabel: 'Import', dialogTitle: 'Import', importFn: async () => [] } }, global: globals }),
        shallowMount(UrlQueries, { global: globals }),
        shallowMount(ImportNeo4j, { global: globals })
    ];
    try {
        const [file, url, neo4j] = wrappers.map(wrapper => wrapper.vm as unknown as DialogVm);
        file.selectedFiles = [new File([''], 'example.cas.jsonld')];
        neo4j.password = 'password';
        await file.onSubmit('replace');
        await url.runImport('https://example.org/example.cas.jsonld', 'update');
        await neo4j.onSubmit('replace');
        await nextTick();
        for (const wrapper of wrappers) {
            expect(wrapper.text()).toContain('Successfully');
            if (dependencyCount) expect(wrapper.text()).toContain(`${dependencyCount} additional package(s) loaded via package imports.`);
            else expect(wrapper.text()).not.toContain('additional package(s)');
        }
        jest.advanceTimersByTime(1999);
        expect(globals.mocks.$router.push).not.toHaveBeenCalled();
        for (const wrapper of wrappers) expect(wrapper.text()).toContain('Successfully');
        jest.advanceTimersByTime(1);
        expect(globals.mocks.$router.push).toHaveBeenCalledTimes(3);
    } finally {
        wrappers.forEach(wrapper => wrapper.unmount());
    }
});

test('import dialogs show failures instead of dependency success messages', async () => {
    jest.spyOn(transaction, 'commitImport').mockRejectedValue(new Error('dependency unavailable'));
    jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
    const wrappers = [
        shallowMount(ImportBase, { props: { config: { buttonLabel: 'Import', dialogTitle: 'Import', importFn: async () => [] } }, global: globals }),
        shallowMount(UrlQueries, { global: globals }),
        shallowMount(ImportNeo4j, { global: globals })
    ];
    try {
        const [file, url, neo4j] = wrappers.map(wrapper => wrapper.vm as unknown as DialogVm);
        file.selectedFiles = [new File([''], 'example.cas.jsonld')];
        neo4j.password = 'password';
        await file.onSubmit('replace');
        await url.runImport('https://example.org/example.cas.jsonld', 'update');
        await neo4j.onSubmit('replace');
        await nextTick();
        for (const wrapper of wrappers) {
            expect(wrapper.text()).toContain('Import failed: dependency unavailable');
            expect(wrapper.text()).not.toContain('additional package(s)');
        }
    } finally {
        wrappers.forEach(wrapper => wrapper.unmount());
    }
});
