/**
 * Single source of truth for the fleet_daemon jobs API shapes
 * (GET /jobs, /jobs/{id}, /runs, /workers, /scheduler/status, /gcodes/{f}/meta).
 * Field names mirror the daemon rows exactly.
 */

export type JobStatus = 'pending' | 'in_progress' | 'on_hold' | 'complete' | 'cancelled'
/** 1 (lowest) .. 10 (highest). */
export type JobPriority = number
export type JobType = 'sample' | 'production'
export type RunStatus = 'queued' | 'uploading' | 'starting' | 'printing' | 'success' | 'failed' | 'cancelled'
export type RunSource = 'auto' | 'manual'
export type FleetPrinterModel = 'HS-3' | 'HS-Pro' | 'Tallboi'
/** Value of the job-item model select: explicit 'any' = no constraint, null = let the daemon autofill. */
export type ItemPrinterModelChoice = FleetPrinterModel | 'any' | null

export const JOB_STATUSES: JobStatus[] = ['pending', 'in_progress', 'on_hold', 'complete', 'cancelled']
export const JOB_PRIORITY_MIN = 1
export const JOB_PRIORITY_MAX = 10
export const JOB_PRIORITY_DEFAULT = 5
/** Priority at or above which a job is flagged as high priority on the dashboard. */
export const JOB_PRIORITY_HIGH = 8
export const JOB_PRIORITIES: JobPriority[] = Array.from(
    { length: JOB_PRIORITY_MAX - JOB_PRIORITY_MIN + 1 },
    (_, i) => JOB_PRIORITY_MIN + i
)

/** Chip color for a 1..10 priority: 8-10 red, 5-7 orange, 3-4 blue-grey, 1-2 grey. */
export function jobPriorityColor(p: number | null | undefined): string {
    const n = Number(p) || 0
    if (n >= JOB_PRIORITY_HIGH) return 'red'
    if (n >= 5) return 'orange'
    if (n >= 3) return 'blue-grey'
    return 'grey'
}
export const JOB_TYPES: JobType[] = ['sample', 'production']
export const ACTIVE_RUN_STATUSES: RunStatus[] = ['queued', 'uploading', 'starting', 'printing']
export const CLOSED_JOB_STATUSES: JobStatus[] = ['complete', 'cancelled']
export const FLEET_PRINTER_MODELS: FleetPrinterModel[] = ['HS-3', 'HS-Pro', 'Tallboi']

export interface FleetCustomer {
    id: number
    name: string
    contact: string | null
    notes: string | null
    created_at: string
    updated_at: string
    /** Added by GET /customers */
    job_count: number
}

export interface FleetJob {
    id: number
    customer_id: number | null
    /** Joined from fleet_customer */
    customer_name: string | null
    name: string
    description: string | null
    operator_name: string | null
    job_type: JobType
    priority: JobPriority
    status: JobStatus
    /** copies of the job; item quantities are runs per copy */
    quantity: number
    due_date: string | null
    started_at: string | null
    finished_at: string | null
    ready_to_ship: boolean
    shipped: boolean
    /** Set when the scheduler itself paused the job (gcode file missing, repeated
     *  dispatch failures); null for an operator hold. Cleared on resume. */
    hold_reason: string | null
    /** Last scheduler-initiated hold; persists after resume */
    auto_held_at: string | null
    /** Purchase order this job fulfills (null = none) */
    po_id?: number | null
    /** Joined from fleet_po */
    po_number?: string | null
    /** Regular dispatch skips the job; it runs only where a printer's next-gcode
     *  points at it. Newer daemons only. */
    next_gcode_only?: boolean
    created_at: string
    updated_at: string
    // Aggregates from the list query
    items_count: number
    qty_total: number
    qty_done: number
    qty_active: number
    qty_failed: number
    /** completed runs with a QC verdict (from their QR-linked part rows; any failed part fails the run) */
    qty_qc_passed: number
    qty_qc_failed: number
    /** QR-linked part rows of completed runs: failed / with any verdict (older daemons omit) */
    qty_qc_failed_parts?: number
    qty_qc_checked_parts?: number
}

export interface FleetJobItem {
    id: number
    job_id: number
    gcode_filename: string
    quantity: number
    printer_model: FleetPrinterModel | null
    filament_type: string | null
    filament_grams: number | null
    nozzle_diameter: number | null
    /** slicer print time per run (seconds): file-name token or operator input; null = unknown */
    print_time_secs: number | null
    /** true = scheduler weight check needs exactly filament_grams (no safety margin); older daemons omit it */
    skip_weight_margin?: boolean
    notes: string | null
    created_at: string
    updated_at: string
    // Run counters from GET /jobs/{id}
    success_count: number
    active_count: number
    failed_count: number
    cancelled_count: number
    qc_passed: number
    qc_failed: number
    /** failed QR-linked part rows across the item's runs (older daemons omit) */
    qc_failed_parts?: number
    /** quantity (runs per copy) × job.quantity */
    total_runs: number
    runs_per_copy: number
    remaining: number
    /** PO parts this gcode produces (GET /jobs/{id}; only when the job is linked to a PO) */
    parts?: JobItemPartLinkRow[]
}

/** One gcode -> PO part link as returned by GET /jobs/{id} and PUT /jobs/{id}/items/{item}/parts. */
export interface JobItemPartLinkRow {
    part_id: number
    part_name: string
    /** PO item the part belongs to */
    item_id: number
    /** parts per plate (run) */
    qty_per_run: number
}

export interface FleetJobRun {
    id: number
    item_id: number
    job_id: number
    printer_hostname: string
    printer_filename: string
    status: RunStatus
    source: RunSource
    moonraker_job_id: string | null
    history_id: string | null
    dispatched_at: string
    started_at: string | null
    completed_at: string | null
    error: string | null
    notes: string | null
    // Joined fields
    gcode_filename: string
    job_name: string
    history_status: string | null
    print_duration_secs: number | null
    total_duration_secs: number | null
    filament_used_mm: number | null
    /** run verdict: any failed part -> fail; else any passed part -> pass; else the base row's own verdict */
    qc_status: string | null
    qc_inspector: string | null
    qc_date: string | null
    /** QR-linked part rows of the run (older daemons omit) */
    qc_failed_parts?: number | null
    qc_passed_parts?: number | null
    qr_parts?: number | null
    qc_parts?: FleetRunQcPart[]
    po_id?: number | null
    po_number?: string | null
    parts_printed: number | null
    parts_passed: number | null
    history_start_time: string | null
    history_end_time: string | null
}

export interface FleetRunQcPart {
    id: string
    qr_code: string
    qc_status: string | null
    qc_note: string | null
    qc_inspector: string | null
    qc_date: string | null
}

export interface FleetJobDetail {
    job: FleetJob
    items: FleetJobItem[]
    runs: FleetJobRun[]
}

export interface FleetWorkerActiveRun {
    id: number
    job_id: number
    item_id: number
    printer_hostname: string
    status: RunStatus
    source: RunSource
    started_at: string | null
    dispatched_at: string
    job_name: string
    gcode_filename: string
}

export interface FleetWorkerMachineState {
    is_primed: number | null
    is_purging: number | null
    enable_prime: number | null
    /** 1 while the printer is in maintenance mode; newer daemons only */
    is_maintenance?: number | null
    /** reason picked on KlipperScreen ('' = none given); newer daemons only */
    maintenance_reason?: string | null
}

/** One row of GET /workers — every connected printer, worker or not. */
export interface FleetWorker {
    printer_hostname: string
    enabled: boolean
    note: string | null
    worker_updated_at: string | null
    printer_model: FleetPrinterModel | null
    in_printer_list: boolean
    connected: boolean
    klippy_state: string | null
    print_state: string | null
    filename: string | null
    progress: number | null
    /** print_stats.print_duration (seconds); newer daemons only */
    print_duration?: number | null
    /** slicer time for the running file (item print_time_secs or file-name token); newer daemons only */
    estimated_time?: number | null
    filament_type: string | null
    remaining_weight: number | null
    nozzle_size: number | null
    /** toolhead.nozzle_life / remaining_nozzle_life (same units); newer daemons only */
    nozzle_life?: number | null
    remaining_nozzle_life?: number | null
    machine_state: FleetWorkerMachineState | null
    primed: boolean | null
    /** machine_state.is_maintenance === 1 (the scheduler skips it); newer daemons only */
    maintenance?: boolean
    eligible: boolean
    reason: string | null
    eval_item_id: number | null
    eval_job_name: string | null
    evaluated_at: string | null
    active_run: FleetWorkerActiveRun | null
    /** Pinned next print (PUT /workers/{hostname}/next-gcode); null = none. Newer daemons only. */
    next_gcode?: FleetWorkerNextGcode | null
}

/** Live state of a printer's next-gcode:
 *  waiting = set, printer not free yet; dispatching = it is being started;
 *  blocked = cannot run, regular jobs may run instead (that clears it);
 *  holding = cannot run and fallback is off, so the printer is kept idle;
 *  fallback_dispatching = blocked and a regular job is starting instead. */
export type FleetNextGcodeState = 'waiting' | 'dispatching' | 'blocked' | 'holding' | 'fallback_dispatching'

export interface FleetWorkerNextGcode {
    gcode_filename: string
    job_id: number
    job_name: string | null
    job_status: string | null
    next_gcode_only?: boolean | null
    item_id: number
    version: number
    /** false = the printer waits while the next-gcode is blocked */
    fallback?: boolean
    /** fallback=false only: max minutes the printer is held once the next-gcode is first
     *  found blocked on a free printer; null = held indefinitely. Newer daemons only. */
    hold_minutes?: number | null
    /** When the hold timer started (first blocked attempt); null = not started. */
    hold_started_at?: string | null
    /** hold_started_at + hold_minutes; once past, a still-blocked next-gcode is cleared (hold_expired). */
    hold_until?: string | null
    set_by: string | null
    note: string | null
    set_at: string | null
    pending_run_id: number | null
    pending_kind: 'next' | 'fallback' | null
    pending_reason: string | null
    state: FleetNextGcodeState
    blocked_reason: string | null
}

export type FleetNextGcodeEventType =
    | 'set'
    | 'replaced'
    | 'cleared'
    | 'started'
    | 'dispatch_failed'
    | 'superseded'
    | 'hold_started'
    | 'hold_expired'

/** Row of GET /workers/next-gcode/history (fleet_next_gcode_event), newest first. */
export interface FleetNextGcodeEvent {
    id: number
    created_at: string
    printer_hostname: string
    event: FleetNextGcodeEventType
    actor: 'api' | 'scheduler'
    version: number | null
    gcode_filename: string | null
    job_id: number | null
    job_name: string | null
    item_id: number | null
    run_id: number | null
    /** superseded: the regular job that ran instead */
    fallback_job_id: number | null
    fallback_job_name: string | null
    fallback_item_id: number | null
    fallback_gcode: string | null
    reason: string | null
    set_by: string | null
    note: string | null
    /** the next-gcode's fallback flag at the time of the event */
    fallback: boolean | null
    hold_minutes?: number | null
}

/** Response of PATCH /workers/{hostname} and entries of POST /workers/bulk `updated`. */
export interface FleetWorkerRow {
    printer_hostname: string
    enabled: boolean
    note: string | null
    updated_at: string | null
}

export interface FleetSchedulerEval {
    eligible: boolean
    reason: string | null
    item_id: number | null
    job_name: string | null
    evaluated_at: string | null
}

/** Operator override of the NAS gate on auto dispatch (POST /scheduler/force_dispatch). */
export interface FleetForceDispatch {
    /** once = next scheduler pass only; until_online = until the NAS mount is back (auto-clears) */
    mode: 'once' | 'until_online'
    set_at: number | null
}

/** The gate fields the daemon pushes as the `scheduler_status` WS event (subset of FleetSchedulerStatus). */
export interface FleetSchedulerStoragePatch {
    storage_available?: boolean | null
    storage_changed_at?: number | null
    dispatch_paused?: string | null
    force_dispatch?: FleetForceDispatch | null
}

export interface FleetSchedulerStatus {
    running: boolean
    interval_s: number
    require_primed: boolean
    filament_safety_factor: number
    filament_min_margin_g: number
    last_tick_at: string | null
    last_tick_ms: number | null
    last_error: string | null
    /** Fleet-wide: why nothing is dispatched right now (gcode storage down); null = dispatching */
    dispatch_paused?: string | null
    /** Central gcode storage (NAS mount) as seen by the last tick; false = Fleet cannot start jobs. null until first tick */
    storage_available?: boolean | null
    /** Epoch seconds of the last storage_available transition */
    storage_changed_at?: number | null
    /** Non-null while the operator has bypassed the NAS gate */
    force_dispatch?: FleetForceDispatch | null
    max_dispatch_failures?: number
    in_flight: Record<string, string>
    eval: Record<string, FleetSchedulerEval>
    pending_items?: number
    active_runs?: number
    enabled_workers?: number
    free_workers?: number
    db_error?: string
}

/** One row of GET /jobs/forecast (open jobs: in_progress + pending). */
export interface FleetJobForecast {
    job_id: number
    name: string
    customer_name: string | null
    status: JobStatus
    priority: JobPriority
    due_date: string | null
    hold_reason: string | null
    qty_total: number
    qty_done: number
    qty_active: number
    /** printers with an active run on this job */
    workers: string[]
    workers_active: number
    secs_done: number
    secs_left: number
    /** false when an item with runs left has no print_time_secs (totals are short) */
    time_complete: boolean
    grams_done: number
    grams_left: number
    weight_complete: boolean
    materials: { filament_type: string; grams_done: number; grams_left: number }[]
}

/** GET /gcodes/{filename}/meta */
export interface FleetGcodeMeta {
    filename: string
    size: number
    filament_type: string | null
    nozzle_diameter: number | null
    filament_used_g: number | null
    printer_model: FleetPrinterModel | null
}

// -- Request payloads -----------------------------------------------------------

export interface JobItemCreatePayload {
    gcode_filename: string
    quantity: number
    /** 'any' = explicitly unconstrained; null = let the daemon autofill (only when autofill_from_gcode) */
    printer_model?: ItemPrinterModelChoice
    filament_type?: string | null
    filament_grams?: number | null
    /** mm; must equal the worker's toolhead.nozzle_size */
    nozzle_diameter?: number | null
    /** seconds per run; null = the daemon parses the `12h0m` file-name token */
    print_time_secs?: number | null
    /** true = scheduler weight check uses the exact grams (no safety margin); default false */
    skip_weight_margin?: boolean
    notes?: string | null
    /** false = the daemon must NOT read the gcode footer to fill blanks (UI prefills from the file name only) */
    autofill_from_gcode?: boolean
    /** PO parts this gcode produces (job must be linked to a PO) */
    parts?: { part_id: number; qty_per_run: number }[]
}

export interface JobItemUpdatePayload {
    quantity?: number
    printer_model?: ItemPrinterModelChoice
    filament_type?: string | null
    filament_grams?: number | null
    nozzle_diameter?: number | null
    print_time_secs?: number | null
    skip_weight_margin?: boolean
    notes?: string | null
    autofill_from_gcode?: boolean
}

export const NOZZLE_SIZES: number[] = [0.4, 0.5, 0.6, 0.8, 1.0]

export interface JobCreatePayload {
    customer_id: number | null
    name: string
    description?: string | null
    operator_name?: string | null
    job_type: JobType
    priority: JobPriority
    /** copies */
    quantity: number
    /** ISO 8601 */
    due_date?: string | null
    items: JobItemCreatePayload[]
    /** purchase order this job fulfills */
    po_id?: number | null
    /** only runs via a printer's next-gcode */
    next_gcode_only?: boolean
}

export interface JobUpdatePayload {
    customer_id?: number | null
    name?: string
    description?: string | null
    operator_name?: string | null
    job_type?: JobType
    priority?: JobPriority
    quantity?: number
    /** ISO 8601; '' clears */
    due_date?: string
    ready_to_ship?: boolean
    shipped?: boolean
    next_gcode_only?: boolean
}

export interface JobListFilters {
    status?: JobStatus
    customer_id?: number
    includeClosed?: boolean
    limit?: number
}

export interface RunListFilters {
    printer?: string
    status?: RunStatus
    job_id?: number
    active?: boolean
    limit?: number
}

export interface FleetJobsState {
    jobs: FleetJob[]
    currentJob: FleetJobDetail | null
    runs: FleetJobRun[]
    loading: boolean
    includeClosed: boolean
    /** GET /jobs/forecast for the dashboard */
    forecast: FleetJobForecast[]
    /** why the forecast is unavailable (older daemon / request failed); null = fine */
    forecastError: string | null
}

export interface FleetCustomersState {
    customers: FleetCustomer[]
    loading: boolean
}

export interface FleetWorkersState {
    workers: FleetWorker[]
    schedulerStatus: FleetSchedulerStatus | null
    loading: boolean
}
