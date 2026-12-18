<template>
    <div v-if="state !== 'hidden'" class="mb-4">
        <span class="text-subtitle-2 font-weight-bold">Production</span>
        <v-progress-linear v-if="state === 'loading'" indeterminate color="primary" class="my-2" />
        <v-simple-table v-else-if="link && link.linked" dense>
            <tbody>
                <tr>
                    <td class="font-weight-bold" width="160">PO</td>
                    <td>
                        <template v-if="link.po_id">
                            {{ link.po_number || '#' + link.po_id }}
                            <span v-if="link.customer_name" class="text--secondary">· {{ link.customer_name }}</span>
                            <v-chip v-if="link.po_status" x-small outlined class="ml-1">{{ link.po_status }}</v-chip>
                        </template>
                        <span v-else class="text--secondary">job not linked to a PO</span>
                    </td>
                </tr>
                <tr>
                    <td class="font-weight-bold">Job</td>
                    <td>
                        #{{ link.job_id }} {{ link.job_name }}
                        <v-chip v-if="link.job_status" x-small outlined class="ml-1">{{ link.job_status }}</v-chip>
                    </td>
                </tr>
                <tr>
                    <td class="font-weight-bold">Run</td>
                    <td>
                        #{{ link.run_id }} · {{ link.run_status }}
                        <span v-if="link.run_source === 'manual'" class="orange--text">(manual)</span>
                        <span class="text--secondary">· {{ gcodeName }}</span>
                    </td>
                </tr>
            </tbody>
        </v-simple-table>
        <p v-else class="caption grey--text mb-0">
            Not part of a job run (manual print, or a file that is not in any job), so it counts toward no PO.
        </p>
    </div>
</template>

<script lang="ts">
import Vue from 'vue'
import Component from 'vue-class-component'
import { Prop, Watch } from 'vue-property-decorator'
import axios from 'axios'

interface HistoryJobLinkData {
    linked: boolean
    run_id?: number
    run_status?: string
    run_source?: string
    gcode_filename?: string
    job_id?: number
    job_name?: string
    job_status?: string
    po_id?: number | null
    po_number?: string | null
    po_status?: string | null
    customer_name?: string | null
}

/**
 * Which job run / job / PO a fleet_print_history row (base or QR-linked part)
 * belongs to: GET /history/{id}/job-link. Hidden on daemons without the route.
 */
@Component
export default class HistoryJobLink extends Vue {
    @Prop({ type: String, default: null }) recordId!: string | null

    link: HistoryJobLinkData | null = null
    state: 'hidden' | 'loading' | 'ready' = 'hidden'

    get gcodeName(): string {
        const f = this.link?.gcode_filename || ''
        return f.split('/').pop() || f
    }

    @Watch('recordId', { immediate: true })
    async onRecordId(id: string | null) {
        this.link = null
        if (!id) {
            this.state = 'hidden'
            return
        }
        this.state = 'loading'
        try {
            const base = this.$store.getters['gui/fleetDaemonUrl']
            const res = await axios.get(`${base}/history/${encodeURIComponent(id)}/job-link`)
            if (id !== this.recordId) return
            this.link = res.data
            this.state = 'ready'
        } catch {
            if (id === this.recordId) this.state = 'hidden'
        }
    }
}
</script>
