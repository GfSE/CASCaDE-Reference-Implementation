<template>
    <v-container fluid>
        <v-row>
            <!-- Import Column -->
            <v-col cols="4">
                <v-sheet border="md"
                         color="surface-light"
                         height="400"
                         rounded="lg">
                    <h2 class="column-title">Import Package</h2>
                    <ul>
                        <li v-for="(component, name) in importComponents" :key="name">
                            <component :is="component" />
                        </li>
                    </ul>
                </v-sheet>
            </v-col>

            <!-- Load Column -->
            <v-col cols="4">
                <v-sheet border="md"
                         color="surface-light"
                         height="400"
                         rounded="lg">
                    <h2 class="column-title">Load from Database</h2>
                    <div style="text-align: center;"><p><i>List of repositories available in a database<br/>(in preparation)</i></p></div>
                    <div v-if="itemCache.hasData" class="text-center mt-6">
                        <v-btn color="error" variant="elevated" class="text-none" :disabled="isDeleting" @click="confirmDelete = true">
                            Delete loaded graph
                        </v-btn>
                    </div>
                </v-sheet>
            </v-col>

            <!-- Export Column -->
            <v-col cols="4">
                <v-sheet border="md"
                         color="surface-light"
                         height="400"
                         rounded="lg">
                    <h2 class="column-title">Export Package</h2>
                    <ul>
                        <li v-for="(component, name) in exportComponents" :key="name">
                            <component :is="component" />
                        </li>
                    </ul>
                </v-sheet>
            </v-col>
        </v-row>
        <v-dialog v-model="confirmDelete" max-width="500" :persistent="isDeleting || !!successMessage || !!errorMessage">
            <v-card>
                <v-card-title>Delete loaded graph?</v-card-title>
                <v-card-text>
                    <template v-if="!successMessage && !errorMessage">This permanently removes all loaded packages, graph items and associated assets from this browser.</template>
                    <v-alert v-if="errorMessage" type="error">{{ errorMessage }}</v-alert>
                    <v-alert v-if="successMessage" type="success">{{ successMessage }}</v-alert>
                </v-card-text>
                <v-card-actions v-if="!successMessage && !errorMessage">
                    <v-spacer />
                    <v-btn :disabled="isDeleting" @click="confirmDelete = false">Cancel</v-btn>
                    <v-btn color="error" variant="elevated" :loading="isDeleting" :disabled="isDeleting" @click="deleteGraph">Delete</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </v-container>
</template>

<script setup lang="ts">
    import { inject, onUnmounted, ref, type Component } from 'vue';
    import { DEF } from '@cascara/common/lib/definitions';
    import { LOG } from '@cascara/common/lib/messages';
    import { deleteLoadedGraph } from '@/plugins/import/import-transaction';
    import { ItemCache } from '@/stores/item-cache';

    const itemCache = ItemCache();
    const importComponents = inject<Record<string, Component>>('importComponents', {});
    const exportComponents = inject<Record<string, Component>>('exportComponents', {});
    const confirmDelete = ref(false);
    const isDeleting = ref(false);
    const errorMessage = ref('');
    const successMessage = ref('');
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    let unmounted = false;

    onUnmounted(() => {
        unmounted = true;
        if (closeTimer !== undefined) clearTimeout(closeTimer);
    });

    async function deleteGraph(): Promise<void> {
        if (isDeleting.value || successMessage.value || errorMessage.value) return;
        isDeleting.value = true;
        try {
            await deleteLoadedGraph();
            successMessage.value = 'Loaded graph and assets deleted.';
        } catch (error) {
            LOG.error('[PageInterfaces] Failed to delete loaded graph:', error);
            errorMessage.value = `Failed to delete loaded graph: ${error instanceof Error ? error.message : String(error)}`;
        } finally {
            isDeleting.value = false;
            if (!unmounted) {
                closeTimer = setTimeout(() => {
                    confirmDelete.value = false;
                    successMessage.value = '';
                    errorMessage.value = '';
                    closeTimer = undefined;
                }, DEF.timeBetweenPages);
            }
        }
    }
</script>

<style scoped>
    .column-title {
        text-align: center;
        padding: 15px 0;
        margin: 0;
        font-size: 1.25rem;
    }

    ul {
        display: flex;
        flex-direction: column;
        align-items: center;
        list-style: none;
        padding: 0;
        margin: 10px 20px;
    }

    li {
        margin-bottom: 10px;
    }
</style>
