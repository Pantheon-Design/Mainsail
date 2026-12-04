<template>
    <div class="fleet-gcode-manager">
        <v-card-text>
            <v-row>
                <v-col class="col-12 d-flex align-center">
                    <v-text-field
                        v-model="fleetSearch"
                        :append-icon="mdiMagnify"
                        label="Search Fleet Files"
                        single-line
                        outlined
                        clearable
                        hide-details
                        dense
                        style="max-width: 300px"></v-text-field>
                    <v-spacer></v-spacer>
                    <input
                        ref="fleetFileUpload"
                        type="file"
                        accept=".gcode,.g,.gc"
                        style="display: none"
                        multiple
                        @change="uploadFleetFile" />
                    <v-btn
                        title="Upload to Fleet Storage"
                        class="primary--text px-2 minwidth-0 ml-3"
                        @click="$refs.fleetFileUpload.click()">
                        <v-icon>{{ mdiCloudUploadOutline }}</v-icon>
                    </v-btn>
                    <v-btn
                        title="Create New Folder"
                        class="px-2 minwidth-0 ml-3"
                        @click="fleetMkdirDialog.show = true">
                        <v-icon>{{ mdiFolderPlus }}</v-icon>
                    </v-btn>
                    <v-btn
                        title="Refresh"
                        class="px-2 minwidth-0 ml-3"
                        @click="loadFleetFiles">
                        <v-icon>{{ mdiRefresh }}</v-icon>
                    </v-btn>
                </v-col>
            </v-row>
        </v-card-text>
        <v-alert v-if="error" type="error" dense dismissible class="mx-4 mb-0" @input="error = ''">{{ error }}</v-alert>
        <!-- Path navigation + Disk Usage -->
        <v-card-text class="py-1 d-flex align-center">
            <div>
                <b class="mr-1">Path:</b>
                <a class="text-decoration-none" @click="navigateToFleetPath('')">Fleet Library</a>
                <template v-for="(segment, i) in fleetPathSegments">
                    <span :key="'sep-' + i"> / </span>
                    <a :key="'seg-' + i" class="text-decoration-none" @click="navigateToFleetPath(fleetPathUpTo(i))">{{ segment }}</a>
                </template>
            </div>
            <v-spacer />
            <v-tooltip v-if="fleetDiskUsage" top>
                <template #activator="{ on, attrs }">
                    <span v-bind="attrs" v-on="on" class="text-no-wrap">
                        <v-icon small class="mr-1">{{ mdiHarddisk }}</v-icon>
                        <b>Free:</b> {{ formatFilesize(fleetDiskUsage.free) }}
                    </span>
                </template>
                <span>
                    Used: {{ formatFilesize(fleetDiskUsage.used) }}<br />
                    Free: {{ formatFilesize(fleetDiskUsage.free) }}<br />
                    Total: {{ formatFilesize(fleetDiskUsage.total) }}
                </span>
            </v-tooltip>
        </v-card-text>
        <v-divider></v-divider>
        <!-- Fleet Files Table -->
        <v-card-text v-if="fleetFilesLoading" class="text-center py-6">
            <v-progress-circular indeterminate color="primary" />
            <div class="mt-2">Loading fleet files...</div>
        </v-card-text>
        <v-data-table
            v-else
            :items="fleetFilesFiltered"
            :headers="fleetHeaders"
            class="files-table"
            :items-per-page="25"
            :footer-props="{
                itemsPerPageOptions: [10, 25, 50, 100, -1],
            }"
            item-key="filename"
            :sort-desc="true"
            mobile-breakpoint="0"
            :custom-sort="fleetSortItems">
            <template #no-data>
                <div class="text-center">No fleet files found</div>
            </template>
            <template v-if="fleetCurrentPath !== ''" #body.prepend>
                <tr class="file-list-cursor" @click="navigateFleetUp">
                    <td class="px-0 text-center" style="width: 32px">
                        <v-icon>{{ mdiFolderUpload }}</v-icon>
                    </td>
                    <td colspan="5">..</td>
                </tr>
            </template>
            <template #item="{ item }">
                <tr :class="{ 'file-list-cursor': item.is_directory }" @click="onFleetRowClick(item)">
                    <td class="px-0 text-center" style="width: 32px">
                        <v-icon v-if="item.is_directory">{{ mdiFolder }}</v-icon>
                        <v-icon v-else>{{ mdiFile }}</v-icon>
                    </td>
                    <td>{{ fleetDisplayName(item.filename) }}</td>
                    <td class="text-no-wrap">{{ item.is_directory ? '--' : formatFilesize(item.size) }}</td>
                    <td class="text-no-wrap">{{ item.modified ? new Date(item.modified).toLocaleDateString() : '--' }}</td>
                    <td class="text-center">
                        <template v-if="!item.is_directory">
                            <v-tooltip top>
                                <template #activator="{ on, attrs }">
                                    <v-chip x-small v-bind="attrs" v-on="on">
                                        {{ (item.cached_on || []).length }} printers
                                    </v-chip>
                                </template>
                                <span v-if="(item.cached_on || []).length">{{ item.cached_on.join(', ') }}</span>
                                <span v-else>Not cached on any printer</span>
                            </v-tooltip>
                        </template>
                    </td>
                    <td class="text-no-wrap">
                        <template v-if="!item.is_directory">
                            <v-btn
                                x-small
                                color="primary"
                                class="mr-1"
                                title="Send to all printers"
                                @click.stop="pushFleetFileToAll(item.filename)">
                                <v-icon x-small class="mr-1">{{ mdiCloudUploadOutline }}</v-icon>
                                Push
                            </v-btn>
                        </template>
                        <v-btn
                            x-small
                            class="mr-1"
                            title="Move / Rename"
                            @click.stop="openFleetMoveDialog(item)">
                            <v-icon x-small>{{ mdiRenameBox }}</v-icon>
                        </v-btn>
                        <v-btn
                            x-small
                            color="error"
                            title="Delete"
                            @click.stop="fleetDeleteDialog = { show: true, filename: item.filename }">
                            <v-icon x-small>{{ mdiDelete }}</v-icon>
                        </v-btn>
                    </td>
                </tr>
            </template>
        </v-data-table>
        <!-- Fleet delete confirmation dialog -->
        <v-dialog v-model="fleetDeleteDialog.show" max-width="400">
            <v-card>
                <v-card-title>Delete Fleet File</v-card-title>
                <v-card-text>
                    Delete <b>{{ fleetDeleteDialog.filename }}</b> from central storage and all printers?
                </v-card-text>
                <v-card-actions>
                    <v-spacer></v-spacer>
                    <v-btn text @click="fleetDeleteDialog.show = false">Cancel</v-btn>
                    <v-btn color="error" text @click="deleteFleetFile">Delete</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
        <!-- Fleet create directory dialog -->
        <v-dialog v-model="fleetMkdirDialog.show" max-width="400">
            <v-card>
                <v-card-title>Create Folder</v-card-title>
                <v-card-text>
                    <v-text-field
                        v-model="fleetMkdirDialog.name"
                        label="Folder name"
                        autofocus
                        @keypress.enter="createFleetDirectory"></v-text-field>
                </v-card-text>
                <v-card-actions>
                    <v-spacer></v-spacer>
                    <v-btn text @click="fleetMkdirDialog.show = false">Cancel</v-btn>
                    <v-btn color="primary" text :disabled="!fleetMkdirDialog.name" @click="createFleetDirectory">Create</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
        <!-- Fleet move/rename dialog -->
        <v-dialog v-model="fleetMoveDialog.show" max-width="500">
            <v-card>
                <v-card-title>Move / Rename</v-card-title>
                <v-card-text>
                    <div class="mb-2"><b>From:</b> {{ fleetMoveDialog.source }}</div>
                    <v-text-field
                        v-model="fleetMoveDialog.destination"
                        label="New path"
                        autofocus
                        @keypress.enter="executeFleetMove"></v-text-field>
                </v-card-text>
                <v-card-actions>
                    <v-spacer></v-spacer>
                    <v-btn text @click="fleetMoveDialog.show = false">Cancel</v-btn>
                    <v-btn color="primary" text :disabled="!fleetMoveDialog.destination || fleetMoveDialog.destination === fleetMoveDialog.source" @click="executeFleetMove">Move</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>

<script lang="ts">
import Vue from 'vue'
import Component from 'vue-class-component'
import {
    mdiCloudUploadOutline,
    mdiDelete,
    mdiFile,
    mdiFolder,
    mdiFolderPlus,
    mdiFolderUpload,
    mdiHarddisk,
    mdiMagnify,
    mdiRefresh,
    mdiRenameBox,
} from '@mdi/js'
import { formatFilesize } from '@/plugins/helpers'
import { fleetDaemonEvents } from '@/plugins/fleetDaemonClient'
import { FleetGcodeFile } from '@/store/fleet/gcodes/types'

/**
 * Browser/manager for the CENTRAL fleet gcode library (fleet_daemon /gcodes):
 * upload, create folders, move/rename, delete and push to printers.
 * Used by the Files page (GcodefilesPanel) and the job create/edit dialog.
 */
@Component
export default class FleetGcodeManager extends Vue {
    mdiCloudUploadOutline = mdiCloudUploadOutline
    mdiDelete = mdiDelete
    mdiFile = mdiFile
    mdiFolder = mdiFolder
    mdiFolderPlus = mdiFolderPlus
    mdiFolderUpload = mdiFolderUpload
    mdiHarddisk = mdiHarddisk
    mdiMagnify = mdiMagnify
    mdiRefresh = mdiRefresh
    mdiRenameBox = mdiRenameBox
    formatFilesize = formatFilesize

    declare $refs: {
        fleetFileUpload: HTMLInputElement
    }

    fleetSearch = ''
    fleetCurrentPath = ''
    fleetDeleteDialog = { show: false, filename: '' }
    fleetMkdirDialog = { show: false, name: '' }
    fleetMoveDialog = { show: false, source: '', destination: '' }
    error = ''

    get fleetFiles(): FleetGcodeFile[] {
        return this.$store.state.fleet?.gcodes?.files ?? []
    }

    get fleetFilesLoading(): boolean {
        return this.$store.state.fleet?.gcodes?.loading ?? false
    }

    get fleetDiskUsage() {
        return this.$store.state.fleet?.gcodes?.diskUsage ?? null
    }

    get fleetFilesFiltered(): FleetGcodeFile[] {
        if (!this.fleetSearch) return this.fleetFiles
        const q = this.fleetSearch.toLowerCase()
        return this.fleetFiles.filter((f: FleetGcodeFile) => f.filename.toLowerCase().includes(q))
    }

    get fleetHeaders() {
        return [
            { text: '', value: 'icon', sortable: false, width: '32px' },
            { text: 'Name', value: 'filename' },
            { text: 'Size', value: 'size', width: '100px' },
            { text: 'Modified', value: 'modified', width: '180px' },
            { text: 'Cached On', value: 'cached_on', sortable: false, width: '130px' },
            { text: 'Actions', value: 'actions', sortable: false, width: '200px' },
        ]
    }

    get fleetPathSegments(): string[] {
        if (!this.fleetCurrentPath) return []
        return this.fleetCurrentPath.split('/').filter(Boolean)
    }

    fleetPathUpTo(index: number): string {
        return this.fleetPathSegments.slice(0, index + 1).join('/')
    }

    fleetDisplayName(fullPath: string): string {
        const parts = fullPath.split('/')
        return parts[parts.length - 1]
    }

    fleetSortItems(items: FleetGcodeFile[]) {
        // Directories first, then name ascending
        return [...items].sort((a, b) => {
            if (a.is_directory !== b.is_directory) return a.is_directory ? -1 : 1
            return a.filename.toLowerCase().localeCompare(b.filename.toLowerCase())
        })
    }

    setPath(path: string) {
        this.fleetCurrentPath = path
        this.$store.commit('fleet/gcodes/setCurrentPath', path)
        this.loadFleetFiles()
    }

    navigateToFleetPath(path: string) {
        this.setPath(path)
    }

    navigateFleetUp() {
        const segments = [...this.fleetPathSegments]
        segments.pop()
        this.setPath(segments.join('/'))
    }

    onFleetRowClick(item: FleetGcodeFile) {
        if (item.is_directory) this.setPath(item.filename)
    }

    openFleetMoveDialog(item: FleetGcodeFile) {
        this.fleetMoveDialog = { show: true, source: item.filename, destination: item.filename }
    }

    reportError(e: unknown) {
        this.error = (e as any)?.message ?? String(e)
    }

    async loadFleetFiles() {
        try {
            await this.$store.dispatch('fleet/gcodes/loadFiles', this.fleetCurrentPath)
        } catch (e) {
            this.reportError(e)
        }
    }

    async pushFleetFileToAll(filename: string) {
        try {
            await this.$store.dispatch('fleet/gcodes/pushToAll', { filename })
            await this.loadFleetFiles()
        } catch (e) {
            this.reportError(e)
        }
    }

    async createFleetDirectory() {
        const name = this.fleetMkdirDialog.name.trim()
        if (!name) return
        this.fleetMkdirDialog.show = false
        const fullPath = this.fleetCurrentPath ? `${this.fleetCurrentPath}/${name}` : name
        try {
            await this.$store.dispatch('fleet/gcodes/createDirectory', fullPath)
            this.fleetMkdirDialog.name = ''
            await this.loadFleetFiles()
        } catch (e) {
            this.reportError(e)
        }
    }

    async executeFleetMove() {
        const { source, destination } = this.fleetMoveDialog
        if (!destination || destination === source) return
        this.fleetMoveDialog.show = false
        try {
            await this.$store.dispatch('fleet/gcodes/moveFile', { source, destination })
            await this.loadFleetFiles()
        } catch (e) {
            this.reportError(e)
        }
    }

    async deleteFleetFile() {
        const filename = this.fleetDeleteDialog.filename
        this.fleetDeleteDialog.show = false
        try {
            await this.$store.dispatch('fleet/gcodes/deleteFile', filename)
            await this.loadFleetFiles()
        } catch (e) {
            this.reportError(e)
        }
    }

    async uploadFleetFile(e: Event) {
        const target = e.target as HTMLInputElement
        if (!target.files?.length) return
        const uploaded: string[] = []
        for (const file of Array.from(target.files)) {
            try {
                await this.$store.dispatch('fleet/gcodes/uploadFile', { file, path: this.fleetCurrentPath })
                uploaded.push(this.fleetCurrentPath ? `${this.fleetCurrentPath}/${file.name}` : file.name)
            } catch (err) {
                this.reportError(err)
            }
        }
        target.value = ''
        await this.loadFleetFiles()
        if (uploaded.length) this.$emit('uploaded', uploaded)
    }

    mounted() {
        this.fleetCurrentPath = this.$store.state.fleet?.gcodes?.currentPath ?? ''
        this.loadFleetFiles()
        fleetDaemonEvents.$on('gcodes_updated', this.loadFleetFiles)
    }

    beforeDestroy() {
        fleetDaemonEvents.$off('gcodes_updated', this.loadFleetFiles)
    }
}
</script>

<style scoped>
.fleet-gcode-manager .file-list-cursor:hover {
    cursor: pointer;
}
</style>
