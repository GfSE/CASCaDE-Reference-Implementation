<!--
    PageOntology shows the ontology (types) as an Outline pane (left) plus a Content pane (right),
    following the same layout as PageDocument.vue.
    The Outline pane shows CASCaRA types nested according to their specialization relationships.
-->
<template>
    <v-container fluid class="page-ontology-container">
        <v-row class="fill-height">
            <!-- LEFT PANE -->
            <v-col cols="3" class="fill-height">
                <v-card class="pane-card">
                    <v-card-title tag="h2">Outline</v-card-title>
                    <v-divider />
                    <div class="pane-scroll pa-0">
                        <nav-outline ref="outlineRef" :nodes="outlineTree" @select="onOutlineSelect" />
                    </div>
                </v-card>
            </v-col>

            <!-- RIGHT PANE -->
            <v-col cols="9" class="fill-height">
                <v-card class="pane-card">
                    <v-card-title tag="h2">Content</v-card-title>
                    <v-divider />
                    <v-card-text class="pane-scroll">
                        <div v-if="resolvedHtml" ref="contentEl" v-html="resolvedHtml" @click="onContentClick"></div>
                        <div v-else>Select an item from the left</div>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>
    </v-container>
</template>

<script lang="ts">
    import { Vue, Options } from 'vue-class-component'
    import { ItemCache } from '@/stores/item-cache'
    import { buildSpecializationOutline } from '@/lib/specialization-outline'
    import { MultiLanguageText } from '@cascara/common/lib/helpers'
    import { PLI } from '@cascara/common/lib/platform-independence'
    import { getHTML, resolveAssetImagesInHtml, stringHTML } from '@cascara/common/export/html/getHTML'
    import { Entity, Enumeration, PigItemType, Relationship, TPigClass } from '@cascara/common/schema/pig/ts/pig-metaclasses'
    import NavOutline from './NavOutline.vue'
    import NavOutlineItem from './NavOutlineItem.vue'
    // OutlineNode is declared and exported from NavOutlineItem.vue; since the '*.vue'
    // module shim only exposes a default export to TypeScript, derive the type from the
    // component's own 'node' prop instead of importing it as a named type:
    type OutlineNode = InstanceType<typeof NavOutlineItem>['node']

    // The CASCaRA types, in their outline order:
    const CASCARA_TYPES: string[] = [
        PigItemType.Enumeration,
        PigItemType.Property,
        PigItemType.Link,
        PigItemType.Entity,
        PigItemType.Relationship
    ]

    @Options({
        name: 'PageOntology',
        components: {
            NavOutline
        },
        data() {
            return {
                // Fully resolved HTML (images inlined) of the currently selected outline
                // node; see PageDocument.vue for the rationale behind this explicit data
                // property (rather than a computed, since resolving is asynchronous):
                resolvedHtml: null as stringHTML | null,
                // Raw HTML (still containing unresolved image placeholders) of the
                // currently selected outline node; set by onOutlineSelect() below:
                selectedHtml: null as stringHTML | null
            }
        },
        watch: {
            selectedHtml: {
                immediate: true,
                async handler(html: stringHTML | null) {
                    const resolved = html === null ? null : await resolveAssetImagesInHtml(html)
                    if (html === this.selectedHtml) this.resolvedHtml = resolved
                }
            }
        },
        computed: {
            outlineTree(): OutlineNode[] {
                const cache = ItemCache()
                // Use the flat, deduplicated top-level 'items' list (not each package's
                // 'graph' array) so that an item shared by several packages is listed
                // only once in the Ontology outline, instead of once per package:
                const items = cache.items

                if (!items || items.length === 0) {
                    return []
                }

                // Show types from all loaded packages in the order given by CASCARA_TYPES:
                const lang = PLI.getBrowserLanguage()

                // Map of id -> preferred title for all CASCaRA Type items, so that
                // cross-references (e.g. Entity.enumeratedProperty, enumeratedTargetLink,
                // Relationship.enumeratedSourceLink/enumeratedTargetLink) can be rendered
                // as a link showing the referenced item's title instead of its bare id.
                // Covers all CASCARA_TYPES (Enumeration, Property, Link, Entity,
                // Relationship), since e.g. enumeratedTargetLink/enumeratedSourceLink
                // reference Link class items, not just Entity/Relationship items:
                const titleById = new Map<string, string>()
                for (const item of items) {
                    if (!CASCARA_TYPES.includes(item.itemType)) continue
                    const typedItem = item as TPigClass
                    if (!typedItem.id) continue
                    titleById.set(typedItem.id, new MultiLanguageText(typedItem.title).get(lang) || typedItem.id)
                }

                // List explicit enumerated uses separately for properties and links.
                const propertyUsedBy = new Map<string, Set<string>>()
                const linkUsedBy = new Map<string, Set<string>>()
                const addUses = (index: Map<string, Set<string>>, ids: string[], usingTypeId: string) => {
                    for (const id of ids) {
                        const usingTypes = index.get(id) ?? new Set<string>()
                        usingTypes.add(usingTypeId)
                        index.set(id, usingTypes)
                    }
                }
                for (const item of items) {
                    if (!item.id) continue
                    if (item.itemType === PigItemType.Enumeration || item.itemType === PigItemType.Entity || item.itemType === PigItemType.Relationship) {
                        addUses(propertyUsedBy, (item as Enumeration | Entity | Relationship).enumeratedProperty ?? [], item.id)
                    }
                    if (item.itemType === PigItemType.Entity || item.itemType === PigItemType.Relationship) {
                        addUses(linkUsedBy, (item as Entity | Relationship).enumeratedTargetLink ?? [], item.id)
                    }
                    if (item.itemType === PigItemType.Relationship) {
                        addUses(linkUsedBy, (item as Relationship).enumeratedSourceLink ?? [], item.id)
                    }
                }

                return CASCARA_TYPES.flatMap(itemType => {
                    const types = items.filter(item => item.itemType === itemType) as TPigClass[]
                    return buildSpecializationOutline(types, itemType, 'PageOntology', (item): OutlineNode => {
                        const title = new MultiLanguageText(item.title).get(lang) || item.id || '(untitled)'
                        const html = getHTML(item, {
                            lang,
                            resolveItemTitle: (id: string) => titleById.get(id),
                            usedBy: Array.from((itemType === PigItemType.Property ? propertyUsedBy : linkUsedBy).get(item.id) ?? [])
                        })[0]
                        return { id: item.id ?? title, title, html, children: [] }
                    })
                })
            }
        },
        methods: {
            // Callback from NavOutline whenever the selection changes (mouse click,
            // keyboard navigation, or programmatic selectNode()); drives the content
            // pane entirely through this one callback, with no other dependency on
            // NavOutline's internal selection/expansion state:
            onOutlineSelect(node: OutlineNode | null) {
                this.selectedHtml = node?.html ?? null
            },
            // Handles clicks on cross-reference links (e.g. Entity/Relationship's
            // enumeratedProperty, enumeratedTargetLink, enumeratedSourceLink) rendered
            // by getHTML()'s cascaraType(); navigates the Outline pane to the
            // referenced CASCaRA Type item instead of following the '#' href:
            onContentClick(event: MouseEvent) {
                const target = event.target as HTMLElement | null
                const link = target?.closest('a.cascara-type-ref') as HTMLElement | null
                if (!link) return
                event.preventDefault()
                const id = link.dataset.itemId
                if (id) (this.$refs.outlineRef as any)?.selectNode(id)
            }
        }
    })
    export default class PageOntology extends Vue { }
</script>

<style scoped>
    .page-ontology-container {
        height: 100%;
        padding: 0;
    }

    /* Cross-reference links rendered by getHTML()'s cascaraType() for fields
       like Entity.enumeratedProperty (see onContentClick()): */
    .pane-scroll :deep(a.cascara-type-ref) {
        cursor: pointer;
    }
</style>
