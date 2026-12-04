/*!
 * Specialization hierarchy for type outlines
 * Copyright 2026 GfSE (https://gfse.org)
 * License and terms of use: Apache 2.0 (http://www.apache.org/licenses/LICENSE-2.0)
 */
import { LOG } from '@cascara/common/lib/messages'
import { buildTreeBySpecialization, SpecializationTreeNode } from '@cascara/common/lib/tree-by-specialization'

interface OutlineNode<T> {
    id: string
    children: T[]
}

export function buildSpecializationOutline<T extends { id: string, specializes?: string }, N extends OutlineNode<N>>(
    items: readonly T[], itemType: string, page: string, makeNode: (item: T) => N
): N[] {
    const roots = buildTreeBySpecialization(items, item => {
        LOG.error(`[${page}] Cyclic specialization involving '${item.id}'; showing it at the top level.`)
    })
    const makeTree = ({ item, children }: SpecializationTreeNode<T>): N => {
        const node = makeNode(item)
        node.children.push(...children.map(makeTree))
        return node
    }
    for (const root of roots) {
        if (root.item.id !== itemType) {
            LOG.error(`[${page}] Top-level type '${root.item.id}' does not mirror its metamodel item type '${itemType}'.`)
        }
    }
    return roots.map(makeTree)
}
