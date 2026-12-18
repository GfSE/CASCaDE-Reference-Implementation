import { shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import PageInterfaces from '../src/components/PageInterfaces.vue';
import * as transaction from '../src/plugins/import/import-transaction';
import { ItemCache } from '../src/stores/item-cache';
import { AnEntity, PigItemType } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { DEF } from '../../common/src/lib/definitions';
import { LOG } from '../../common/src/lib/messages';
import { vuetifyLayoutStubs } from './vuetify-layout-stubs';

const container = { template: '<div><slot /></div>' };
const button = { props: ['color', 'disabled'], template: '<button :disabled="disabled" :data-color="color"><slot /></button>' };
const dialog = { props: ['modelValue'], template: '<div v-if="modelValue" data-dialog><slot /></div>' };

function makeItem() {
    return new AnEntity().set({
        id: 'd:item', itemType: PigItemType.anEntity, instanceOf: 'o:Type',
        title: [{ value: 'Item' }], modified: '2026-01-01T00:00:00Z'
    });
}

function mountPage() {
    return shallowMount(PageInterfaces, {
        global: {
            provide: { importComponents: {}, exportComponents: {} },
            stubs: { ...vuetifyLayoutStubs, VSheet: container, VDialog: dialog, VCardActions: container, VBtn: button }
        }
    });
}

beforeEach(() => {
    jest.useFakeTimers();
    setActivePinia(createPinia());
    ItemCache().initialized = true;
    ItemCache().items = [makeItem()];
});
afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test('shows the delete button only while graph items are loaded', async () => {
    ItemCache().items = [];
    const wrapper = mountPage();
    expect(wrapper.text()).not.toContain('Delete loaded graph');
    ItemCache().items = [makeItem()];
    await nextTick();
    expect(wrapper.text()).toContain('Delete loaded graph');
    ItemCache().items = [];
    await nextTick();
    expect(wrapper.text()).not.toContain('Delete loaded graph');
    wrapper.unmount();
});

test('requires confirmation before deleting and reports success', async () => {
    const deleteGraph = jest.spyOn(transaction, 'deleteLoadedGraph').mockImplementation(async () => { ItemCache().items = []; });
    const wrapper = mountPage();
    const open = wrapper.findAll('button').find(item => item.text() === 'Delete loaded graph');
    expect(open?.attributes('data-color')).toBe('error');
    await open?.trigger('click');
    expect(wrapper.text()).toContain('associated assets');
    expect(deleteGraph).not.toHaveBeenCalled();
    await wrapper.findAll('button').find(item => item.text() === 'Cancel')?.trigger('click');
    expect(deleteGraph).not.toHaveBeenCalled();
    await open?.trigger('click');
    await wrapper.findAll('button').find(item => item.text() === 'Delete')?.trigger('click');
    await nextTick();
    expect(deleteGraph).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[data-dialog]').text()).toContain('Loaded graph and assets deleted.');
    expect(wrapper.findAll('button').some(item => item.text() === 'Delete loaded graph')).toBe(false);
    expect(wrapper.findAll('button').some(item => item.text() === 'Delete')).toBe(false);
    jest.advanceTimersByTime(DEF.timeBetweenPages - 1);
    await nextTick();
    expect(wrapper.find('[data-dialog]').exists()).toBe(true);
    jest.advanceTimersByTime(1);
    await nextTick();
    expect(wrapper.find('[data-dialog]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Loaded graph and assets deleted.');
    ItemCache().items = [makeItem()];
    await nextTick();
    await wrapper.findAll('button').find(item => item.text() === 'Delete loaded graph')?.trigger('click');
    expect(wrapper.get('[data-dialog]').text()).toContain('associated assets');
    expect(wrapper.get('[data-dialog]').text()).not.toContain('Loaded graph and assets deleted.');
    wrapper.unmount();
});

test('reports deletion failures without a success message', async () => {
    jest.spyOn(transaction, 'deleteLoadedGraph').mockRejectedValue(new Error('storage unavailable'));
    jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
    const wrapper = mountPage();
    await wrapper.findAll('button').find(item => item.text() === 'Delete loaded graph')?.trigger('click');
    await wrapper.findAll('button').find(item => item.text() === 'Delete')?.trigger('click');
    await nextTick();
    expect(wrapper.get('[data-dialog]').text()).toContain('Failed to delete loaded graph: storage unavailable');
    expect(wrapper.text()).not.toContain('Loaded graph and assets deleted.');
    jest.advanceTimersByTime(DEF.timeBetweenPages);
    await nextTick();
    expect(wrapper.find('[data-dialog]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('storage unavailable');
    await wrapper.findAll('button').find(item => item.text() === 'Delete loaded graph')?.trigger('click');
    expect(wrapper.get('[data-dialog]').text()).toContain('associated assets');
    expect(wrapper.get('[data-dialog]').text()).not.toContain('storage unavailable');
    wrapper.unmount();
});

test('cancels the pending close timer on unmount', async () => {
    jest.spyOn(transaction, 'deleteLoadedGraph').mockResolvedValue();
    const wrapper = mountPage();
    await wrapper.findAll('button').find(item => item.text() === 'Delete loaded graph')?.trigger('click');
    await wrapper.findAll('button').find(item => item.text() === 'Delete')?.trigger('click');
    await nextTick();
    expect(jest.getTimerCount()).toBe(1);
    wrapper.unmount();
    expect(jest.getTimerCount()).toBe(0);
});
