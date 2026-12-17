<template>
    <v-btn color='secondary' variant='elevated' class='text-none import-btn' @click='dialog = true'>{{ config.buttonLabel }}</v-btn>
    <v-dialog v-model='dialog' max-width='600'>
        <v-card>
            <v-card-title>{{ config.dialogTitle }}</v-card-title>

            <v-card-text>
                <v-file-input v-model='selectedFiles'
                              :accept='config.accept'
                              :label='config.inputLabel'
                              prepend-icon='mdi-folder-open'
                              multiple
                              :loading='isLoading'
                              :disabled='isLoading'
                              :hint='config.hint'
                              persistent-hint>
                </v-file-input>

                <!-- Optional auxiliary single-file input (e.g. a SEF file for XSL-Transformation) -->
                <v-file-input v-if='config.auxiliaryFile'
                              v-model='selectedAuxiliaryFile'
                              :accept='config.auxiliaryFile.accept'
                              :label='config.auxiliaryFile.label'
                              :prepend-icon='config.auxiliaryFile.icon || "mdi-file-code"'
                              :loading='isLoading'
                              :disabled='isLoading'
                              :hint='config.auxiliaryFile.hint'
                              persistent-hint
                              :multiple='false'>
                </v-file-input>

                <!-- Error Display -->
                <v-alert v-if="errorMessages.length > 0"
                         type="error"
                         dismissible
                         class="mt-4">
                    <div v-for="(error, index) in errorMessages"
                         :key="index"
                         class="text-caption">
                        {{ error }}
                    </div>
                </v-alert>

                <!-- Success Display -->
                <v-alert v-if='successMessage'
                         type='success'
                         dismissible
                         class='mt-4'
                         @click:close='successMessage = ""'>
                    {{ successMessage }}
                </v-alert>

                <!-- Progress Indicator -->
                <v-progress-linear v-if='isLoading'
                                   indeterminate
                                   color='primary'
                                   class='mt-4'>
                </v-progress-linear>
            </v-card-text>

            <v-card-actions>
                <v-spacer></v-spacer>
                <v-btn :color="isLoading ? undefined : 'grey'" variant='elevated' class='import-btn' @click='onCancel' :disabled='isLoading'>
                    Cancel
                </v-btn>
                <template v-if='hasCachedData'>
                    <v-btn :color="isSubmitDisabled ? undefined : 'primary'"
                           variant='elevated'
                           class='import-btn'
                           @click='onSubmit("replace")'
                           :disabled='isSubmitDisabled'
                           :loading="isLoading && submitMode === 'replace'">
                        Replace
                    </v-btn>
                    <v-btn :color="isSubmitDisabled ? undefined : 'primary'"
                           variant='elevated'
                           class='import-btn'
                           @click='onSubmit("update")'
                           :disabled='isSubmitDisabled'
                           :loading="isLoading && submitMode === 'update'">
                        Update
                    </v-btn>
                </template>
                <v-btn v-else
                       :color="isSubmitDisabled ? undefined : 'primary'"
                       variant='elevated'
                       class='import-btn'
                       @click='onSubmit("replace")'
                       :disabled='isSubmitDisabled'
                       :loading='isLoading'>
                    Import
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<script lang="ts">
    import { DEF } from '@cascara/common/lib/definitions';
    import { Options, Vue } from 'vue-class-component';
    import { ItemCache } from '@/stores/item-cache';
    import { IAsset } from '@/stores/asset-cache';
    import { Msg, IRsp, LOG } from '@cascara/common/lib/messages';
    import { ImportOptions } from '@cascara/common/import/import-options';
    import { ImportConfig } from '@/plugins/import/import-config';
    import { commitImport, dependencyImportMessage } from '@/plugins/import/import-transaction';

    /**
     * Generic import dialog, driven by a format-specific ImportConfig (see import-config.ts).
     * Used by import-jsonld, import-xml, import-fmi and import-reqif via their respective mount-import-*.ts files, 
     * which `extend` this component and supply the `config` prop.
     */
    @Options({
        props: {
            config: {
                type: Object as () => ImportConfig,
                required: true
            }
        },
        data() {
            return {
                dialog: false,
                selectedFiles: [] as File[],
                selectedAuxiliaryFile: null as File | null,
                isLoading: false,
                submitMode: null as 'replace' | 'update' | null,
                errorMessages: [] as string[],
                successMessage: ''
            };
        },
        computed: {
            /**
             * Whether the item cache already holds data (in memory or persisted).
             * Drives which submit button(s) are shown: 'Import' when empty,
             * 'Replace' and 'Update' when the cache already holds data.
             */
            hasCachedData(): boolean {
                return ItemCache().hasData;
            },

            /**
             * Whether the submit button should be disabled: no files selected,
             * an import is already running, or a required second file is missing
             */
            isSubmitDisabled(): boolean {
                const config = this.config as ImportConfig;
                return !this.selectedFiles.length
                    || this.isLoading
                    || !!(config.auxiliaryFile && config.auxiliaryFile.required !== false && !this.selectedAuxiliaryFile);
            }
        },
        methods: {
            /**
             * Handle submit button click
             * @param mode 'replace' fully replaces the cache (used for the 'Import' and 'Replace'
             *             buttons), 'update' merges the imported items into the existing cache,
             *             preserving object identity of already-cached, unchanged items (see
             *             ItemCache.update()).
             */
            async onSubmit(mode: 'replace' | 'update') {
                const config = this.config as ImportConfig;
                const errors: string[] = [];
                if (!this.selectedFiles.length) {
                    errors.push('Please select at least one file');
                }
                if (config.auxiliaryFile && config.auxiliaryFile.required !== false && !this.selectedAuxiliaryFile) {
                    errors.push(config.auxiliaryFile.requiredMessage || `Please select a ${config.auxiliaryFile.label}`);
                }
                if (errors.length > 0) {
                    this.errorMessages = errors;
                    return;
                }

                this.isLoading = true;
                this.submitMode = mode;
                this.errorMessages = [];
                this.successMessage = '';

                try {
                    const assets: IAsset[] = [];
                    const options: ImportOptions = { deferConstraintChecks: true, stageAssets: batch => assets.push(...batch) };
                    const results = await this.importAllFiles(options);
                    const { selectedCount, dependencyCount } = await commitImport(results, assets, mode);
                    const action = mode === 'update' ? 'updated' : 'imported';
                    this.successMessage = `Successfully ${action} ${selectedCount} package(s).${dependencyImportMessage(dependencyCount)}`;
                    setTimeout(async () => {
                        await this.$router.push({ name: 'Document' });
                        this.dialog = false;
                        this.onCancel();
                    }, DEF.timeBetweenPages);

                } catch (error: any) {
                    this.errorMessages = [`Import failed: ${error?.message || String(error)}`];
                    LOG.error('Import error:', error);
                } finally {
                    this.isLoading = false;
                    this.submitMode = null;
                }
            },

            /**
             * Import all selected files (outer loop). Each file may itself expand into
             * several packages if it is a ZIP archive containing multiple matching entries
             * (inner loop, handled inside the format-specific importer).
             * Returns a flattened array of IRsp results, one per imported package.
             */
            async importAllFiles(options: ImportOptions): Promise<IRsp<unknown>[]> {
                const results: IRsp<unknown>[] = [];

                for (const file of this.selectedFiles) {
                    try {
                        const rspList = await (this.config as ImportConfig).importFn(file, this.selectedAuxiliaryFile, options);
                        if (!rspList.length) results.push(Msg.create(600, `${file.name}: No packages were found.`));
                        else results.push(...rspList);
                    } catch (error: any) {
                        // Convert exception to IRsp format
                        results.push(Msg.create(600, `${file.name}: ${error?.message || String(error)}`));
                    }
                }

                return results;
            },

            logFailedImports(failed: IRsp<unknown>[]) {
                if (failed.length > 0) {
                    this.errorMessages = failed.map((r: IRsp<unknown>) =>
                        `${r.statusText || 'Unknown error'} (${r.status})`
                    );
                    // LOG.error('Failed imports:', failed);
                }
            },

            /**
             * Handle cancel button click
             */
            onCancel() {
                this.dialog = false;
                this.selectedFiles = [];
                this.selectedAuxiliaryFile = null;
                this.submitMode = null;
                this.errorMessages = [];
                this.successMessage = '';
            }
        }
    })

    export default class ImportBaseComponent extends Vue {
        config!: ImportConfig;
        dialog!: boolean;
        selectedFiles!: File[];
        selectedAuxiliaryFile!: File | null;
        isLoading!: boolean;
        submitMode!: 'replace' | 'update' | null;
        errorMessages!: string[];
        successMessage!: string;
    }
</script>
