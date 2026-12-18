import { buildTreeBySpecialization } from '../src/lib/tree-by-specialization';
import { LOG } from '../src/lib/messages';

describe('buildTreeBySpecialization', () => {
    it('builds a forest from items regardless of input order without changing them', () => {
        const items = Object.freeze([
            Object.freeze({ id: 'grandchild', specializes: 'child', value: 3 }),
            Object.freeze({ id: 'child', specializes: 'root', value: 2 }),
            Object.freeze({ id: 'other', specializes: 'missing', value: 4 }),
            Object.freeze({ id: 'root', value: 1 }),
            Object.freeze({ id: 'sibling', specializes: 'root', value: 5 })
        ]);
        const forest = buildTreeBySpecialization(items);
        expect(forest.map(node => node.item.id)).toEqual(['other', 'root']);
        expect(forest[1].item).toBe(items[3]);
        expect(forest[1].children.map(node => node.item.id)).toEqual(['child', 'sibling']);
        expect(forest[1].children[0].children[0].item).toBe(items[0]);
        expect(buildTreeBySpecialization([])).toEqual([]);
    });

    it('reports cycles and keeps every item reachable', () => {
        const onCycle = jest.fn();
        const forest = buildTreeBySpecialization([
            { id: 'a', specializes: 'b' },
            { id: 'b', specializes: 'a' },
            { id: 'self', specializes: 'self' },
            { id: 'child', specializes: 'a' }
        ], onCycle);
        expect(forest.map(node => node.item.id)).toEqual(['b', 'self']);
        expect(forest[0].children[0].item.id).toBe('a');
        expect(forest[0].children[0].children[0].item.id).toBe('child');
        expect(onCycle.mock.calls.map(call => call[0].id)).toEqual(['b', 'self']);
    });

    it('logs cycles by default and rejects duplicate IDs', () => {
        const error = jest.spyOn(LOG, 'error').mockImplementation(() => undefined);
        try {
            buildTreeBySpecialization([{ id: 'self', specializes: 'self' }]);
            expect(error).toHaveBeenCalledWith("[buildTreeBySpecialization] Cyclic specialization involving 'self'.");
            expect(() => buildTreeBySpecialization([{ id: 'same' }, { id: 'same' }])).toThrow("Duplicate specialization item ID 'same'.");
        } finally {
            error.mockRestore();
        }
    });
});
