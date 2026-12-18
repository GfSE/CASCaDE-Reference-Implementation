import { PigItemType, PigItemTypeValue } from '../schema/pig/ts/pig-metaclasses';

/** OWL classification of a CASCaRA class definition, independent of instanceOf. */
export function owlTypeForItemType(itemType: PigItemTypeValue): string | undefined {
    switch (itemType) {
        case PigItemType.Entity:
        case PigItemType.Relationship:
        case PigItemType.Enumeration:
            return 'owl:Class';
        case PigItemType.Property:
            return 'owl:DatatypeProperty';
        case PigItemType.Link:
            return 'owl:ObjectProperty';
        default:
            return undefined;
    }
}
