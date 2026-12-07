import * as fs from 'fs';
import * as path from 'path';
import { createPinia, setActivePinia } from 'pinia';
import { shallowMount } from '@vue/test-utils';
import PageDocument from '../src/components/PageDocument.vue';
import { ItemCache } from '../src/stores/item-cache';
import { APackage } from '../../common/src/schema/pig/ts/pig-metaclasses';
import { IRas30Core, Ras30Importer } from '../../common/src/import/ras30/import-ras30';
// Page tests do not install Vuetify; these stubs resolve its components and retain outline slots.
import { vuetifyLayoutStubs } from './vuetify-layout-stubs';

const dataDir = path.resolve(__dirname, '../../common/data/RAS30');
const files = fs.readdirSync(dataDir).filter(file => file.toLowerCase().endsWith('.json'));
const cases = files.flatMap(file => ['cas:PackageRoot', 'cas:Root'].map(rootType => ({ file, rootType })));

test.each(cases)('renders RAS entities under the manifest with $rootType: $file', ({ file, rootType }) => {
    setActivePinia(createPinia());
    const data = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8')) as IRas30Core;
    const pkg = new APackage().setJSONLD(Ras30Importer.transform(data), { checkConstraints: [] });
    expect(pkg.status().ok).toBe(true);
    const root = pkg.graph.find(item => item.instanceOf === 'cas:PackageRoot');
    expect(root).toBeDefined();
    root!.instanceOf = rootType;
    ItemCache().items = pkg.getItems();
    const wrapper = shallowMount(PageDocument, { global: { stubs: vuetifyLayoutStubs } });
    try {
        const outline = wrapper.getComponent({ name: 'NavOutline' }).props('nodes');
        expect(outline).toHaveLength(1);
        const packageNode = outline[0];
        expect(packageNode.children).toHaveLength(1);
        const core = packageNode.children[0];
        expect(core.id).toBe(pkg.graph.find(item => item.instanceOf === 'ras30:Ras30core')?.id);
        const expected = pkg.graph.filter(item => item.itemType === 'cas:anEntity' && item.id !== `${pkg.id}-root` && item.id !== core.id).map(item => item.id);
        expect(core.children.map((child: { id: string }) => child.id)).toEqual(expected);
    } finally {
        wrapper.unmount();
    }
});
