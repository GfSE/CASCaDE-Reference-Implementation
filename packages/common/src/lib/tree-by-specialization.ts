/*!
 * Tree construction from specialization references
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
import { LOG } from './messages';

export interface SpecializationTreeNode<T> {
    item: T;
    children: SpecializationTreeNode<T>[];
}

/**
 * Builds a forest in input order without modifying the items. Missing parents and
 * cycles leave a node at the root; cycles are reported through onCycle or LOG.
 * Item IDs must be unique.
 */
export function buildTreeBySpecialization<T extends { id: string; specializes?: string }>(
    items: readonly T[],
    onCycle: (item: T) => void = item => LOG.error(`[buildTreeBySpecialization] Cyclic specialization involving '${item.id}'.`)
): SpecializationTreeNode<T>[] {
    const nodes = new Map<string, SpecializationTreeNode<T>>();
    for (const item of items) {
        if (nodes.has(item.id)) throw new Error(`Duplicate specialization item ID '${item.id}'.`);
        nodes.set(item.id, { item, children: [] });
    }

    const roots: SpecializationTreeNode<T>[] = [];
    const attachedParents = new Map<string, string>();
    for (const item of items) {
        const node = nodes.get(item.id)!;
        const parent = item.specializes ? nodes.get(item.specializes) : undefined;
        if (!parent) {
            roots.push(node);
            continue;
        }
        let ancestor: string | undefined = parent.item.id;
        while (ancestor && ancestor !== item.id) ancestor = attachedParents.get(ancestor);
        if (ancestor === item.id) {
            onCycle(item);
            roots.push(node);
            continue;
        }
        parent.children.push(node);
        attachedParents.set(item.id, parent.item.id);
    }
    return roots;
}
