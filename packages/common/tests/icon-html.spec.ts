/** @jest-environment jsdom */
import { getHTML } from '../src/export/html/getHTML';
import { Entity, Enumeration, PigItemType, Relationship, TPigClass } from '../src/schema/pig/ts/pig-metaclasses';

const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g class="outline"><polygon points="20.5,18.79 20.5,11.54 15.98,12.84"/></g></svg>';
const iconField = (item: TPigClass): Element => {
    const container = document.createElement('div');
    container.innerHTML = getHTML(item)[0];
    const label = Array.from(container.querySelectorAll('dt')).find(dt => dt.textContent === 'Icon');
    if (!label?.nextElementSibling) throw new Error('Missing icon field');
    return label.nextElementSibling;
};

test.each([
    new Enumeration().set({ id: 'cas:Enumeration', itemType: PigItemType.Enumeration, instanceOf: 'owl:Class', title: [{ value: 'Enumeration' }], datatype: 'xs:string', enumeratedValue: [], icon: { value: svg } }),
    new Entity().set({ id: 'cas:Entity', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Entity' }], icon: { value: svg } }),
    new Relationship().set({ id: 'cas:Relationship', itemType: PigItemType.Relationship, instanceOf: 'owl:Class', title: [{ value: 'Relationship' }], icon: { value: svg } })
])('renders a bounded SVG icon for $itemType without enumerated properties', item => {
    expect(item.status().ok).toBe(true);
    const rendered = iconField(item).querySelector('svg');
    expect(rendered?.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(rendered?.style.width).toBe('auto');
    expect(rendered?.style.height).toBe('auto');
    expect(rendered?.style.maxWidth).toBe('40px');
    expect(rendered?.style.maxHeight).toBe('40px');
    expect(rendered?.querySelector('g')?.getAttribute('fill')).toBe('none');
    expect(rendered?.querySelector('g')?.getAttribute('stroke')).toBe('currentColor');
    expect(rendered?.querySelector('polygon')?.getAttribute('points')).toBe('20.5,18.79 20.5,11.54 15.98,12.84');
});

test.each([[20, 10], [100, 20], [20, 100]])('preserves intrinsic SVG dimensions %i x %i', (width, height) => {
    const value = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"></svg>`;
    const item = new Entity().set({ id: 'cas:Entity', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Entity' }], icon: { value } });
    const rendered = iconField(item).querySelector('svg');
    expect(rendered?.getAttribute('width')).toBe(String(width));
    expect(rendered?.getAttribute('height')).toBe(String(height));
    expect(rendered?.style.width).toBe('auto');
    expect(rendered?.style.height).toBe('auto');
    expect(rendered?.style.maxWidth).toBe('40px');
    expect(rendered?.style.maxHeight).toBe('40px');
});

test.each(['★', 'Some icon & <text>'])('renders text icon literally: %s', value => {
    const item = new Entity().set({ id: 'cas:Entity', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Entity' }], icon: { value } });
    const field = iconField(item);
    expect(field.textContent).toBe(value);
    expect(field.children).toHaveLength(0);
});

test('removes active content and external resources from SVG icons', () => {
    const value = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="alert(1)"><polygon points="0,0 1,0 1,1" onclick="alert(1)" fill="url(https://evil.example/a.svg#x)"/><script>alert(1)</script><style>polygon { fill: red }</style><foreignObject><iframe src="https://evil.example"></iframe></foreignObject><image href="https://evil.example/a.png"/><use href="https://evil.example/a.svg#x"/></svg>';
    const item = new Entity().set({ id: 'cas:Entity', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Entity' }], icon: { value } });
    const field = iconField(item);
    expect(field.querySelector('polygon')).not.toBeNull();
    expect(field.querySelector('style')).toBeNull();
    expect(field.innerHTML).not.toMatch(/script|foreignobject|iframe|<image|<use|onload|onclick|evil\.example/i);
});

test('renders an empty icon as a dash', () => {
    const item = new Entity().set({ id: 'cas:Entity', itemType: PigItemType.Entity, instanceOf: 'owl:Class', title: [{ value: 'Entity' }] });
    expect(iconField(item).textContent).toBe('—');
});
