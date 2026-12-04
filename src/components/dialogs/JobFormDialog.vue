<template>
    <v-dialog :value="value" max-width="1500" width="95vw" persistent scrollable @input="$emit('input', $event)">
        <v-card>
            <v-card-title>
                {{ isEdit ? 'Edit Job' : 'New Job' }}
                <v-chip v-if="po" small outlined color="primary" class="ml-3">
                    <v-icon x-small left>{{ mdiFileDocumentOutline }}</v-icon>
                    PO {{ po.po.po_number || '#' + po.po.id }}
                </v-chip>
            </v-card-title>
            <v-card-text>
                <v-alert v-if="error" type="error" dense class="mb-3">{{ error }}</v-alert>
                <v-alert v-if="po && uncoveredParts.length" type="warning" dense text color="amber darken-2" class="mb-3">
                    PO parts with no gcode in this job (and not tracked by another job):
                    <strong>{{ uncoveredParts.map((p) => p.name + ' (' + p.item_label + ')').join(', ') }}</strong>.
                    You can still create the job; they stay unlinked.
                </v-alert>
                <v-row>
                    <!-- Job fields -->
                    <v-col cols="12" md="4">
                        <v-text-field v-model="form.name" label="Job name *" dense outlined :rules="[(v) => !!v || 'Required']" />
                        <div class="d-flex align-start">
                            <v-select
                                v-model="form.customer_id"
                                :items="customerOptions"
                                label="Customer"
                                dense
                                outlined
                                clearable
                                class="flex-grow-1" />
                            <v-btn icon class="ml-1" title="Add customer" @click="quickAdd.show = !quickAdd.show">
                                <v-icon>{{ mdiAccountPlus }}</v-icon>
                            </v-btn>
                        </div>
                        <div v-if="quickAdd.show" class="d-flex align-center mb-3">
                            <v-text-field v-model="quickAdd.name" label="New customer name" dense outlined hide-details class="mr-2" />
                            <v-btn small color="primary" :loading="quickAdd.saving" :disabled="!quickAdd.name" @click="saveQuickCustomer">Add</v-btn>
                        </div>
                        <v-row dense>
                            <v-col cols="4">
                                <v-text-field
                                    v-model.number="form.quantity"
                                    type="number"
                                    min="1"
                                    label="Quantity *"
                                    hint="copies of this job"
                                    persistent-hint
                                    dense
                                    outlined
                                    :error="!(form.quantity >= 1)" />
                            </v-col>
                            <v-col cols="4">
                                <v-select v-model="form.job_type" :items="jobTypeOptions" label="Type" dense outlined />
                            </v-col>
                            <v-col cols="4">
                                <v-select v-model="form.priority" :items="priorityOptions" label="Priority" dense outlined />
                            </v-col>
                        </v-row>
                        <v-text-field v-model="form.operator_name" label="Operator" dense outlined />
                        <v-menu v-model="dueMenu" :close-on-content-click="false" offset-y min-width="290">
                            <template #activator="{ on, attrs }">
                                <v-text-field
                                    v-model="form.due_date"
                                    label="Due date"
                                    dense
                                    outlined
                                    readonly
                                    clearable
                                    :prepend-inner-icon="mdiCalendar"
                                    v-bind="attrs"
                                    v-on="on" />
                            </template>
                            <v-date-picker v-model="form.due_date" @input="dueMenu = false" />
                        </v-menu>
                        <v-textarea v-model="form.description" label="Description" dense outlined rows="3" />
                        <v-switch
                            v-model="form.next_gcode_only"
                            label="Next-gcode only"
                            hint="Regular dispatch skips this job; it prints only on printers whose next-gcode points at it"
                            persistent-hint
                            dense
                            inset
                            class="mt-0" />
                    </v-col>

                    <!-- Items -->
                    <v-col cols="12" md="8">
                        <div class="d-flex align-center mb-2">
                            <span class="text-subtitle-1">G-code files</span>
                            <v-spacer />
                            <v-btn small outlined class="mr-2" @click="gcodesDialog = true">
                                <v-icon small left>{{ mdiCloudUploadOutline }}</v-icon> Upload gcode
                            </v-btn>
                            <v-btn small outlined color="primary" @click="pickerDialog = true">
                                <v-icon small left>{{ mdiFilePlus }}</v-icon> Add files
                            </v-btn>
                        </div>
                        <div v-if="items.length === 0" class="text--secondary text-caption mb-3">
                            No files yet. Add files from the fleet library. Printer, filament and grams are prefilled from the
                            file name (e.g. HS-Pro_0.2mm_part_PETG-CF_13h26m_258.879g) when present.
                        </div>
                        <v-card
                            v-for="(it, idx) in items"
                            :key="it.key"
                            outlined
                            class="mb-2 pa-2"
                            :class="{ 'po-warn-border': po && !rowHasParts(it) }">
                            <div class="d-flex align-center mb-1">
                                <v-icon small class="mr-1">{{ mdiFile }}</v-icon>
                                <span class="text-truncate flex-grow-1" :title="it.gcode_filename">{{ it.gcode_filename }}</span>
                                <v-btn x-small icon :loading="it.saving" title="Remove" @click="removeItem(idx)">
                                    <v-icon small>{{ mdiDelete }}</v-icon>
                                </v-btn>
                            </div>
                            <v-row dense>
                                <v-col cols="6" md="2">
                                    <v-text-field v-model.number="it.quantity" type="number" min="1" label="Runs / copy" dense outlined hide-details />
                                </v-col>
                                <v-col cols="6" md="2">
                                    <v-select v-model="it.printer_model" :items="modelOptions" label="Printer" dense outlined hide-details />
                                </v-col>
                                <v-col cols="6" md="2">
                                    <v-combobox v-model="it.filament_type" :items="filamentSuggestions" label="Filament" dense outlined hide-details />
                                </v-col>
                                <v-col cols="6" md="2">
                                    <v-combobox
                                        v-model="it.nozzle_diameter"
                                        :items="nozzleOptions"
                                        label="Nozzle (mm) *"
                                        dense
                                        outlined
                                        hide-details
                                        :error="!nozzleValid(it)" />
                                </v-col>
                                <!-- Grams + print time come from the file NAME (`..._PA-CF_12h0m_869.363g.gcode`);
                                     when the name has no token the field is empty and the operator types it. -->
                                <v-col cols="6" md="2">
                                    <v-text-field
                                        v-model.number="it.filament_grams"
                                        type="number"
                                        min="0"
                                        label="Grams / run"
                                        dense
                                        outlined
                                        hide-details="auto"
                                        :hint="it.filament_grams > 0 ? '' : 'not in file name — enter grams'"
                                        :persistent-hint="!(it.filament_grams > 0)"
                                        :color="it.filament_grams > 0 ? undefined : 'warning'" />
                                </v-col>
                                <v-col cols="6" md="2">
                                    <v-text-field
                                        v-model="it.print_time"
                                        label="Print time / run"
                                        placeholder="12h 30m"
                                        dense
                                        outlined
                                        hide-details="auto"
                                        :hint="printTimeHint(it)"
                                        :persistent-hint="printTimeSecs(it) === null"
                                        :color="printTimeSecs(it) === null ? 'warning' : undefined"
                                        :error="!!it.print_time && printTimeSecs(it) === null" />
                                </v-col>
                                <v-col cols="12">
                                    <v-switch
                                        v-model="it.skip_weight_margin"
                                        label="Skip weight safety margin check"
                                        hint="On: the scheduler only needs the exact grams on the spool (no safety reserve)"
                                        persistent-hint
                                        dense
                                        inset
                                        class="mt-0 pt-0" />
                                </v-col>
                            </v-row>
                            <!-- PO: which parts this plate produces -->
                            <div v-if="po" class="mt-2">
                                <gcode-part-links-editor v-model="it.parts" :options="partOptions" :disabled="it.saving" />
                                <div v-if="!isEdit && suggestedRuns(it) > 0" class="d-flex align-center text-caption mt-1">
                                    <span class="text--secondary">
                                        Suggested: {{ suggestedRuns(it) }} run{{ suggestedRuns(it) === 1 ? '' : 's' }} / copy
                                        to cover the unscheduled parts
                                    </span>
                                    <v-btn
                                        v-if="Number(it.quantity) !== suggestedRuns(it)"
                                        x-small
                                        text
                                        color="primary"
                                        @click="it.quantity = suggestedRuns(it)">
                                        Use suggestion
                                    </v-btn>
                                </div>
                            </div>
                        </v-card>
                    </v-col>
                </v-row>
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <v-btn text @click="close">Cancel</v-btn>
                <v-btn color="primary" :loading="saving" :disabled="!form.name || !(form.quantity >= 1) || !allNozzlesValid || !partsValid" @click="save">
                    {{ isEdit ? 'Save' : 'Create job' }}
                </v-btn>
            </v-card-actions>
        </v-card>

        <v-dialog v-model="pickerDialog" max-width="700">
            <v-card>
                <v-card-title>Fleet library</v-card-title>
                <v-card-text>
                    <fleet-gcode-picker v-if="pickerDialog" selection-mode="multiple" @files-selected="onFilesSelected" />
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn text @click="pickerDialog = false">Close</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <v-dialog v-model="gcodesDialog" max-width="1300" width="90vw" scrollable>
            <v-card>
                <v-card-title>
                    <v-icon left>{{ mdiFileDocumentMultipleOutline }}</v-icon>
                    Fleet G-code files
                    <v-spacer />
                    <v-btn icon title="Close" @click="gcodesDialog = false">
                        <v-icon>{{ mdiClose }}</v-icon>
                    </v-btn>
                </v-card-title>
                <v-divider />
                <v-card-text class="pa-0">
                    <fleet-gcode-manager v-if="gcodesDialog" />
                </v-card-text>
                <v-divider />
                <v-card-actions>
                    <span class="text-caption text--secondary">Uploaded files can then be added to this job with "Add files".</span>
                    <v-spacer />
                    <v-btn text @click="gcodesDialog = false">Close</v-btn>
                    <v-btn color="primary" text @click="openPickerFromGcodes">Add files</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </v-dialog>
</template>

<script lang="ts">
import Vue from 'vue'
import Component from 'vue-class-component'
import { Prop, Watch } from 'vue-property-decorator'
import {
    mdiAccountPlus,
    mdiCalendar,
    mdiClose,
    mdiCloudUploadOutline,
    mdiDelete,
    mdiFile,
    mdiFileDocumentMultipleOutline,
    mdiFileDocumentOutline,
    mdiFilePlus,
} from '@mdi/js'
import FleetGcodePicker from '@/components/FleetGcodePicker.vue'
import FleetGcodeManager from '@/components/FleetGcodeManager.vue'
import GcodePartLinksEditor from '@/components/po/GcodePartLinksEditor.vue'
import { PoPartOption, cleanLinks, poPartOptions, suggestRuns } from '@/components/po/poFormat'
import { FleetPoDetail, PartLinkPayload } from '@/store/fleet/purchaseOrders/types'
import {
    FleetCustomer,
    FleetJobDetail,
    FleetJobItem,
    FLEET_PRINTER_MODELS,
    NOZZLE_SIZES,
    JobCreatePayload,
    JOB_PRIORITIES,
    JOB_PRIORITY_DEFAULT,
    JOB_PRIORITY_MAX,
    JOB_PRIORITY_MIN,
    JobItemCreatePayload,
    ItemPrinterModelChoice,
} from '@/store/fleet/jobs/types'
import { parseGcodeFilename, parsePrintTimeInput, formatPrintTimeInput } from '@/store/fleet/jobs/gcodeFilename'

interface ItemRow {
    key: string
    id: number | null
    gcode_filename: string
    quantity: number
    printer_model: ItemPrinterModelChoice
    filament_type: string | null
    filament_grams: number | null
    /** mm; required — the worker's nozzle must match */
    nozzle_diameter: number | string | null
    /** print time per run as typed (`12h 30m`); parsed to seconds on save */
    print_time: string
    /** true = scheduler weight check uses the exact grams (no safety margin) */
    skip_weight_margin: boolean
    saving: boolean
    /** JSON of the payload as last persisted (edit mode); used to detect changes on Save. */
    persisted: string | null
    /** PO parts this gcode produces (only used with a PO) */
    parts: PartLinkPayload[]
    /** JSON of cleanLinks(parts) as last persisted (edit mode) */
    partsPersisted: string | null
}

let rowSeq = 0

@Component({ components: { FleetGcodePicker, FleetGcodeManager, GcodePartLinksEditor } })
export default class JobFormDialog extends Vue {
    mdiAccountPlus = mdiAccountPlus
    mdiCalendar = mdiCalendar
    mdiClose = mdiClose
    mdiCloudUploadOutline = mdiCloudUploadOutline
    mdiDelete = mdiDelete
    mdiFile = mdiFile
    mdiFileDocumentMultipleOutline = mdiFileDocumentMultipleOutline
    mdiFileDocumentOutline = mdiFileDocumentOutline
    mdiFilePlus = mdiFilePlus

    @Prop({ type: Boolean, default: false }) value!: boolean
    /** When set, the dialog edits this job (items are saved per row). */
    @Prop({ type: Object, default: null }) job!: FleetJobDetail | null
    /**
     * Purchase order (detail) the job is for: new jobs get po_id, the PO's
     * customer / due date / name, and every gcode gets a "parts on this plate" editor.
     */
    @Prop({ type: Object, default: null }) po!: FleetPoDetail | null

    form = this.emptyForm()
    items: ItemRow[] = []
    quickAdd = { show: false, name: '', saving: false }
    dueMenu = false
    pickerDialog = false
    gcodesDialog = false
    saving = false
    error = ''

    jobTypeOptions = [
        { text: 'Production', value: 'production' },
        { text: 'Sample', value: 'sample' },
    ]
    // 10 = highest priority (listed first), 1 = lowest.
    priorityOptions = [...JOB_PRIORITIES].reverse().map((p) => ({
        text: p === JOB_PRIORITY_MAX ? `${p} (highest)` : p === JOB_PRIORITY_MIN ? `${p} (lowest)` : String(p),
        value: p,
    }))
    modelOptions = [{ text: 'Any printer', value: 'any' }, ...FLEET_PRINTER_MODELS.map((m) => ({ text: m, value: m }))]
    /** Shown only while the fleet database's filament table has no materials. */
    filamentPresets = ['PETG-CF', 'PA-CF', 'PA-GF', 'PETG', 'PLA', 'ABS', 'TPU']

    /** Filament dropdown: distinct materials of the fleet `fleet_filament` table
     *  (loaded on open), falling back to filamentPresets when it is empty or
     *  unreachable. The combobox still accepts any typed value. Materials that
     *  differ only in case / spaces / '_' vs '-' (the daemon's
     *  normalize_filament treats them as one) are listed once. */
    get filamentSuggestions(): string[] {
        const materials: string[] = this.$store.getters['fleet/spools/getMaterials'] ?? []
        const seen = new Set<string>()
        const out: string[] = []
        for (const m of materials) {
            const name = (m ?? '').trim()
            const key = name.toUpperCase().replace(/_/g, '-').replace(/\s+/g, '')
            if (!key || seen.has(key)) continue
            seen.add(key)
            out.push(name)
        }
        return out.length ? out : this.filamentPresets
    }

    nozzleOptions = NOZZLE_SIZES.map((n) => String(n))

    nozzleValue(row: ItemRow): number | null {
        const n = parseFloat(String(row.nozzle_diameter ?? '').replace('mm', ''))
        return isNaN(n) || n <= 0 ? null : n
    }

    nozzleValid(row: ItemRow): boolean {
        return this.nozzleValue(row) !== null
    }

    get allNozzlesValid(): boolean {
        return this.items.every((r) => this.nozzleValid(r))
    }

    printTimeSecs(row: ItemRow): number | null {
        return parsePrintTimeInput(row.print_time)
    }

    printTimeHint(row: ItemRow): string {
        if (!row.print_time) return 'not in file name — enter e.g. 12h 30m'
        return this.printTimeSecs(row) === null ? 'use d / h / m, e.g. 1d 2h 30m' : ''
    }

    get isEdit() {
        return !!this.job
    }

    get partOptions(): PoPartOption[] {
        return poPartOptions(this.po)
    }

    rowHasParts(row: ItemRow): boolean {
        return row.parts.some((p) => p.part_id > 0)
    }

    /** Runs per copy that cover the largest unscheduled need of the plate's parts. */
    suggestedRuns(row: ItemRow): number {
        const runs = suggestRuns(cleanLinks(row.parts), this.partOptions)
        const copies = Math.max(1, Number(this.form.quantity) || 1)
        return Math.ceil(runs / copies)
    }

    /** PO parts nobody makes yet: not tracked by any linked job and not on a plate here. */
    get uncoveredParts(): PoPartOption[] {
        const mapped = new Set<number>()
        for (const r of this.items) r.parts.forEach((p) => mapped.add(p.part_id))
        return this.partOptions.filter((p) => !p.tracked && !mapped.has(p.part_id))
    }

    get partsValid(): boolean {
        return this.items.every((r) => r.parts.every((p) => p.part_id > 0 && Number(p.qty_per_run) >= 1))
    }

    get customerOptions() {
        return (this.$store.getters['fleet/customers/getCustomers'] as FleetCustomer[]).map((c) => ({
            text: c.name,
            value: c.id,
        }))
    }

    emptyForm() {
        return {
            name: '',
            customer_id: null as number | null,
            job_type: 'production',
            priority: JOB_PRIORITY_DEFAULT as number,
            quantity: 1,
            operator_name: '',
            description: '',
            due_date: '' as string | null,
            next_gcode_only: false,
        }
    }

    @Watch('value')
    onOpen(open: boolean) {
        if (!open) return
        this.error = ''
        this.quickAdd = { show: false, name: '', saving: false }
        // Refresh the filament dropdown source; on failure the last loaded
        // list (or the presets) stays.
        this.$store.dispatch('fleet/spools/loadFilaments').catch((e: Error) => {
            console.warn('Job form: filament list not loaded, using presets', e.message)
        })
        if (this.job) {
            const j = this.job.job
            this.form = {
                name: j.name,
                customer_id: j.customer_id,
                job_type: j.job_type,
                priority: j.priority,
                quantity: j.quantity ?? 1,
                operator_name: j.operator_name ?? '',
                description: j.description ?? '',
                due_date: j.due_date ? j.due_date.slice(0, 10) : '',
                next_gcode_only: !!j.next_gcode_only,
            }
            this.items = this.job.items.map((i) => {
                const row = this.rowFromItem(i)
                row.persisted = JSON.stringify(this.itemPayload(row))
                row.partsPersisted = JSON.stringify(cleanLinks(row.parts))
                return row
            })
        } else {
            this.form = this.emptyForm()
            this.items = []
            if (this.po) {
                const p = this.po.po
                this.form.name = p.po_number ? `PO ${p.po_number}` : `PO #${p.id}`
                this.form.customer_id = p.customer_id
                this.form.due_date = p.due_date ? String(p.due_date).slice(0, 10) : ''
            }
        }
    }

    rowFromItem(i: FleetJobItem): ItemRow {
        return {
            key: `item-${i.id}`,
            id: i.id,
            gcode_filename: i.gcode_filename,
            quantity: i.quantity,
            printer_model: i.printer_model ?? 'any',
            filament_type: i.filament_type,
            filament_grams: i.filament_grams,
            nozzle_diameter: i.nozzle_diameter,
            print_time: formatPrintTimeInput(i.print_time_secs),
            skip_weight_margin: !!i.skip_weight_margin,
            saving: false,
            persisted: null,
            parts: (i.parts ?? []).map((l) => ({ part_id: l.part_id, qty_per_run: l.qty_per_run })),
            partsPersisted: null,
        }
    }

    openPickerFromGcodes() {
        this.gcodesDialog = false
        this.pickerDialog = true
    }

    async onFilesSelected(paths: string[]) {
        this.pickerDialog = false
        for (const p of paths) {
            if (this.items.some((it) => it.gcode_filename === p)) continue
            // Prefill from the FILE NAME only (never from file contents):
            // leading HS-Pro / HS-3 / Tallboi -> printer, a PETG-CF-style token
            // -> filament, a 258.879g token -> grams, a 12h0m token -> print time.
            // Missing = left blank so the operator fills it in.
            const hint = parseGcodeFilename(p)
            const row: ItemRow = {
                key: `new-${++rowSeq}`,
                id: null,
                gcode_filename: p,
                quantity: hint.quantity ?? 1,
                printer_model: hint.printer_model ?? 'any',
                filament_type: hint.filament_type,
                filament_grams: hint.filament_grams,
                nozzle_diameter: hint.nozzle_diameter,
                print_time: formatPrintTimeInput(hint.print_time_secs),
                skip_weight_margin: false,
                saving: false,
                persisted: null,
                parts: this.defaultParts(),
                partsPersisted: null,
            }
            this.items.push(row)
            if (this.isEdit && this.job && this.nozzleValid(row)) {
                // In edit mode a newly picked file is created on the job right away.
                await this.createItemOnJob(row)
            }
        }
    }

    /** A PO with exactly one part: preselect it on a new plate (1 per plate). */
    defaultParts(): PartLinkPayload[] {
        return this.partOptions.length === 1 ? [{ part_id: this.partOptions[0].part_id, qty_per_run: 1 }] : []
    }

    /** Create payload: item fields plus the plate's PO parts when a PO is set. */
    createPayload(row: ItemRow): JobItemCreatePayload {
        const payload = this.itemPayload(row)
        if (this.po) payload.parts = cleanLinks(row.parts)
        return payload
    }

    itemPayload(row: ItemRow): JobItemCreatePayload {
        return {
            gcode_filename: row.gcode_filename,
            quantity: Math.max(1, Number(row.quantity) || 1),
            printer_model: row.printer_model ?? 'any',
            filament_type: row.filament_type ? String(row.filament_type).trim() : null,
            filament_grams: row.filament_grams != null && row.filament_grams > 0 ? Number(row.filament_grams) : null,
            nozzle_diameter: this.nozzleValue(row),
            // 0 / blank -> null: the daemon then keeps the stored value (edit) or
            // parses the `12h0m` token from the file name (create); still never the contents.
            print_time_secs: this.printTimeSecs(row),
            skip_weight_margin: !!row.skip_weight_margin,
            // Blank fields stay blank; the daemon must not read the gcode footer.
            autofill_from_gcode: false,
        }
    }

    async createItemOnJob(row: ItemRow) {
        if (!this.job) return
        row.saving = true
        try {
            const item: FleetJobItem = await this.$store.dispatch('fleet/jobs/addItem', {
                jobId: this.job.job.id,
                ...this.createPayload(row),
            })
            row.id = item.id
            row.key = `item-${item.id}`
            row.persisted = JSON.stringify(this.itemPayload(row))
            row.partsPersisted = JSON.stringify(cleanLinks(row.parts))
        } catch (e: any) {
            this.error = e?.message ?? String(e)
        } finally {
            row.saving = false
        }
    }

    /** Persist one existing row (edit mode). Throws on failure. */
    async saveItem(row: ItemRow) {
        if (!this.job || row.id === null) return
        row.saving = true
        try {
            const payload = this.itemPayload(row)
            await this.$store.dispatch('fleet/jobs/updateItem', {
                jobId: this.job.job.id,
                itemId: row.id,
                ...payload,
            })
            row.persisted = JSON.stringify(payload)
        } finally {
            row.saving = false
        }
    }

    /** Rows whose quantity / model / filament / grams differ from what the daemon has. */
    changedRows(): ItemRow[] {
        return this.items.filter((r) => r.id !== null && r.persisted !== JSON.stringify(this.itemPayload(r)))
    }

    async removeItem(idx: number) {
        const row = this.items[idx]
        if (this.isEdit && this.job && row.id !== null) {
            row.saving = true
            this.error = ''
            try {
                await this.$store.dispatch('fleet/jobs/deleteItem', { jobId: this.job.job.id, itemId: row.id })
            } catch (e: any) {
                if (e?.status === 409 && confirm(`${e.message}\n\nDelete anyway?`)) {
                    try {
                        await this.$store.dispatch('fleet/jobs/deleteItem', {
                            jobId: this.job.job.id,
                            itemId: row.id,
                            force: true,
                        })
                    } catch (e2: any) {
                        this.error = e2?.message ?? String(e2)
                        row.saving = false
                        return
                    }
                } else {
                    this.error = e?.message ?? String(e)
                    row.saving = false
                    return
                }
            }
        }
        this.items.splice(idx, 1)
    }

    async saveQuickCustomer() {
        this.quickAdd.saving = true
        try {
            const c: FleetCustomer = await this.$store.dispatch('fleet/customers/createCustomer', {
                name: this.quickAdd.name.trim(),
            })
            this.form.customer_id = c.id
            this.quickAdd = { show: false, name: '', saving: false }
        } catch (e: any) {
            this.error = e?.message ?? String(e)
            this.quickAdd.saving = false
        }
    }

    dueDateIso(): string | null {
        if (!this.form.due_date) return null
        // Date picker gives YYYY-MM-DD; send end of that day in local time.
        const d = new Date(`${this.form.due_date}T23:59:59`)
        return isNaN(d.getTime()) ? null : d.toISOString()
    }

    async save() {
        this.saving = true
        this.error = ''
        try {
            if (this.job) {
                await this.$store.dispatch('fleet/jobs/updateJob', {
                    id: this.job.job.id,
                    name: this.form.name.trim(),
                    customer_id: this.form.customer_id ?? 0,
                    job_type: this.form.job_type,
                    priority: this.form.priority,
                    quantity: Math.max(1, Number(this.form.quantity) || 1),
                    operator_name: this.form.operator_name || '',
                    description: this.form.description || '',
                    due_date: this.dueDateIso() ?? '',
                    next_gcode_only: !!this.form.next_gcode_only,
                })
                // Item edits (quantity, model, filament, nozzle, grams) are saved here too;
                // rows picked in edit mode before a nozzle was entered are created now.
                for (const row of this.items) {
                    if (row.id === null) await this.createItemOnJob(row)
                }
                for (const row of this.changedRows()) {
                    await this.saveItem(row)
                }
                // Gcode -> PO part links changed on existing rows (PO-linked job).
                if (this.po) {
                    for (const row of this.items) {
                        const links = cleanLinks(row.parts)
                        if (row.id === null || row.partsPersisted === JSON.stringify(links)) continue
                        await this.$store.dispatch('fleet/purchaseOrders/setGcodeParts', {
                            jobId: this.job.job.id,
                            itemId: row.id,
                            parts: links,
                        })
                        row.partsPersisted = JSON.stringify(links)
                    }
                }
                this.$emit('saved', this.job.job.id)
            } else {
                const payload: JobCreatePayload = {
                    customer_id: this.form.customer_id,
                    name: this.form.name.trim(),
                    description: this.form.description || null,
                    operator_name: this.form.operator_name || null,
                    job_type: this.form.job_type as any,
                    priority: this.form.priority,
                    quantity: Math.max(1, Number(this.form.quantity) || 1),
                    due_date: this.dueDateIso(),
                    items: this.items.map((r) => this.createPayload(r)),
                    next_gcode_only: !!this.form.next_gcode_only,
                }
                if (this.po) payload.po_id = this.po.po.id
                const detail: FleetJobDetail = await this.$store.dispatch('fleet/jobs/createJob', payload)
                this.$emit('saved', detail.job.id)
            }
            this.close()
        } catch (e: any) {
            this.error = e?.message ?? String(e)
        } finally {
            this.saving = false
        }
    }

    close() {
        this.$emit('input', false)
    }
}
</script>

<style scoped>
.po-warn-border {
    border-color: #ffa000 !important;
}
</style>
