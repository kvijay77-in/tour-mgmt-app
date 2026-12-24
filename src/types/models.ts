/**
 * Data Models for Cycling Tour Management App
 * Based on Requirements.md specifications and tour-data-api backend data model.
 * See docs/DataIntegrationDesign.md for alignment details.
 */

// ============================================================================
// ENUMS
// ============================================================================

/**
 * Tour status values
 * Flow: PLANNING → PROVISIONING → OPEN → ACTIVE → COMPLETED → ARCHIVED
 * CANCELLED can be set at any point. OPEN is the applicant registration period.
 * The backend returns PLANNING, PROVISIONING and CANCELLED tours to
 * ADMINISTRATOR only.
 */
export enum TourStatus {
  PLANNING = 'PLANNING',
  PROVISIONING = 'PROVISIONING',
  OPEN = 'OPEN',
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  ARCHIVED = 'ARCHIVED',
  CANCELLED = 'CANCELLED',
}

/**
 * Stage types in a ride
 */
export enum StageType {
  START = 'START',
  PIT_STOP = 'PIT_STOP',
  FINISH = 'FINISH',
}

/**
 * Ride status values
 * Aligned with backend: PLANNED, OPEN, STARTED, COMPLETED, CLOSED
 */
export enum RideStatus {
  PLANNED = 'PLANNED',
  ACTIVE = 'ACTIVE',
  OPEN = 'OPEN',
  STARTED = 'STARTED',
  COMPLETED = 'COMPLETED',
  CLOSED = 'CLOSED',
}

/**
 * Check-in status types
 * 
 * Note: NOT_CHECKED_IN is a UI-only status representing the absence of a check-in record.
 * It is never stored in the database. Only CHECKED_IN, NOT_RIDING, and QUIT_RIDING 
 * are actual database values.
 * 
 * Backend derives status from boolean flags:
 * - isNotRiding=true → NOT_RIDING
 * - isQuitRiding=true → QUIT_RIDING
 * - Both false → CHECKED_IN
 */
export enum CheckInStatus {
  NOT_CHECKED_IN = 'NOT_CHECKED_IN', // UI-only: derived from absence of CheckIn record
  CHECKED_IN = 'CHECKED_IN',
  FLOAT = 'FLOAT',
  NOT_RIDING = 'NOT_RIDING',
  QUIT_RIDING = 'QUIT_RIDING',
}

/**
 * Check-in method values
 */
export enum CheckInMethod {
  QR_SCAN = 'QR_SCAN',
  MANUAL = 'MANUAL',
  FALLBACK = 'FALLBACK',
  SELF_SERVICE = 'SELF_SERVICE',
}

/**
 * Tour rider registration status
 */
export enum TourRiderStatus {
  REGISTERED = 'REGISTERED',
  ACTIVE = 'ACTIVE',
  EXITED = 'EXITED',
  WITHDRAWN = 'WITHDRAWN',
}

/**
 * User roles for RBAC
 */
export enum UserRole {
  ADMINISTRATOR = 'ADMINISTRATOR',
  SUPER_USER = 'SUPER_USER',
  HOTEL_STAFF = 'HOTEL_STAFF',
  GUEST = 'GUEST',
}

/**
 * Dynamic pit-stop role format from Cognito groups.
 * Examples: PS_1_USER, PS_2_USER, PS_10_USER
 */
export type PitStopUserRole = `PS_${number}_USER`;

/**
 * Any role that can be assigned via Cognito groups.
 */
export type AppRole = UserRole | PitStopUserRole;

// ============================================================================
// TOUR
// ============================================================================

/**
 * Tour definition (from shared TourMaster table)
 */
export interface Tour {
  /** Free-form unique identifier (e.g., TOT-2026) */
  tourId: string;

  /** Tour name */
  name: string;

  /** Tour start date (ISO 8601 date) */
  startDate: string;

  /** Tour end date (ISO 8601 date) */
  endDate: string;

  /** Number of ride definitions expected for this tour */
  rideCount: number;

  /** Tour status */
  status: TourStatus;

  /** Tour description */
  description?: string;

  /** Whether riders may self-check-in as Quit Riding by default */
  selfQuitRidingAllowed?: boolean;

  /** Timestamp when tour tables were provisioned */
  provisionedAt?: string;

  /** Whether riders can currently apply for this tour (derived by the backend) */
  registrationOpen?: boolean;

  /** Per-tour override of the ID_SEQUENCE formats */
  idSequenceConfig?: IdSequenceConfig | null;

  /** True once the tour has issued its first ID; the formats can no longer change */
  idSequenceLocked?: boolean;

  /** Number of pre-registration IDs issued */
  preRegistrationSeq?: number;

  /** Number of rider IDs issued */
  riderSeq?: number;

  /** Timestamp when tour was archived */
  archivedAt?: string;

  /** Whether online payments are on for this tour (set through the Payments API) */
  paymentsEnabled?: boolean;

  /** Created timestamp */
  createdAt: string;

  /** Updated timestamp */
  updatedAt: string;
}

// ============================================================================
// RIDER
// ============================================================================

/**
 * Rider profile information (from shared RiderProfile table)
 * Note: This data is read-only from the app's perspective
 */
export interface RiderProfile {
  /** Unique profile identifier (UUID) */
  profileId: string;

  /** Rider's full name */
  name: string;

  /** Contact email */
  email?: string;

  /** Contact phone */
  phone?: string;

  /** Emergency contact name */
  emergencyContactName?: string;

  /** Emergency contact phone */
  emergencyContactPhone?: string;

  /** S3 object key for rider photo */
  photoS3Key?: string;

  /** Created timestamp */
  createdAt?: string;

  /** Updated timestamp */
  updatedAt?: string;
}

/**
 * Tour-specific rider registration (from TourRider-{tourId} table)
 */
export interface TourRider {
  /** Tour-specific rider ID (e.g., R1, R57) */
  riderId: string;

  /** Reference to RiderProfile */
  profileId: string;

  /** Registration status */
  status: TourRiderStatus;

  /** QR code data (currently just riderId) */
  qrCodeData?: string;

  /** Registration timestamp */
  registeredAt?: string;

  prevStatus?: TourRiderStatus;
  exitedAt?: string;
  exitedBy?: string;
  baggageStatus?: BaggageStatus;
  baggageExitNote?: string;
  baggageExitedAt?: string;
  baggageExitedBy?: string;
  baggageReleasedAt?: string;
  baggageReleasedBy?: string;

  /** Created timestamp */
  createdAt?: string;

  /** Updated timestamp */
  updatedAt?: string;
}

/**
 * Combined rider info returned by dashboard API
 * Merges TourRider and RiderProfile data
 */
export interface Rider {
  /** Tour-specific rider ID (e.g., R1, R57) */
  riderId: string;

  /** Reference to RiderProfile */
  profileId?: string;

  /** Rider's full name */
  name: string;

  /** Contact email */
  email?: string;

  /** Contact phone */
  phone?: string;

  /** Emergency contact name */
  emergencyContactName?: string;

  /** Emergency contact phone */
  emergencyContactPhone?: string;

  /** S3 object key for rider photo */
  photoS3Key?: string;

  /** QR code data (embedded rider info) */
  qrCodeData?: string;

  /** Tour rider registration status */
  status?: string;

  /** Baggage custody state (event engine) */
  baggageStatus?: BaggageStatus;

  /** When retained baggage was released to the rider */
  baggageReleasedAt?: string | null;

  /** Rider profile dietary preference, drives variant defaults */
  dietaryPreference?: DietaryPreference | null;

  /** Configuration-driven rider profile attributes (backend-filtered by role) */
  attributes?: Record<string, unknown>;

  /** Keys whose values should be masked by default in UI */
  sensitiveKeys?: string[];
}

// ============================================================================
// RIDE
// ============================================================================

/**
 * Stage information within a ride
 */
export interface Stage {
  /** Stage ID aligned with zero-based sequence (e.g., S000, S001) */
  stageId: string;
  
  /** Stage number (zero-based: Start is 0) */
  stageNumber: number;
  
  /** Stage type */
  type: StageType;

  /** Overrides the ride-level self check-in setting for this stage */
  selfCheckInAllowed?: boolean;

  /** Whether riders may self-report Not Riding at the Start stage */
  selfNotRidingAllowed?: boolean;
  
  /** Stage name/label */
  name: string;

  /** Location name */
  location?: string;
  
  /** Distance from start (in km) */
  distanceFromStart?: number;

  /** Planned pit stop opening offset (in minutes) */
  estimatedOpenTime?: number;

  /** Planned pit stop window duration (in minutes) */
  pitStopDuration?: number;

  /** Runtime pit stop status (OPEN/CLOSED) */
  pitStopStatus?: 'OPEN' | 'CLOSED' | null;

  /** Runtime timestamp when pit stop is opened */
  openedAt?: string;

  /** Runtime timestamp when pit stop is closed */
  closedAt?: string;
  
}

export interface FloatDefinition {
  floatNo: number;
  floatToStage: number;
}

/**
 * Daily ride configuration (from Ride-{tourId} table)
 */
export interface Ride {
  /** Unique ride identifier (e.g., RIDE001) */
  rideId: string;
  
  /** Ride date (ISO 8601 format: YYYY-MM-DD) */
  date: string;

  /** Ride sequence number for the day */
  rideNo?: number;
  
  /** Ride name/title (e.g., Day1, Day2) */
  name: string;
  
  /** Starting location */
  startLocation: string;
  
  /** Finish location */
  finishLocation: string;

  /** Optional description */
  description?: string;

  /** Ride-level default for self check-in at stages */
  selfCheckInAllowed?: boolean;

  /** Ride-level override for the tour's Quit Riding setting */
  selfQuitRidingAllowed?: boolean;
  
  /** Total distance (in km) */
  totalDistance: number;

  /** Planned flag-off time */
  flagOffTime?: string;

  /** Planned ride opening time (HH:MM) */
  openTime?: string;

  /** Planned ride closing time (HH:MM) */
  closeTime?: string;
  
  /** List of stages (Start, Pit Stops, Finish) */
  stages: Stage[];

  /** Optional float definitions for riders who join after Start */
  floats?: FloatDefinition[];
  
  /** Ride status */
  status: RideStatus;

  /** Timestamp when ride was opened */
  openedAt?: string;
  
  /** Timestamp when ride was started */
  startedAt?: string;
  
  /** Timestamp when ride was completed */
  completedAt?: string;
  
  /** Timestamp when ride was closed (locked) */
  closedAt?: string;
  
  /** Additional notes */
  notes?: string;

  /** Created timestamp */
  createdAt?: string;

  /** Updated timestamp */
  updatedAt?: string;
}

// ============================================================================
// CHECK-IN
// ============================================================================

/**
 * Check-in record for a rider at a specific stage (from CheckIn-{tourId} table)
 * 
 * Status is derived from boolean flags, not stored directly:
 * - isNotRiding=true → NOT_RIDING
 * - isQuitRiding=true → QUIT_RIDING
 * - Both false → CHECKED_IN
 */
export interface CheckIn {
  /** Unique check-in identifier (format: <riderId>#<stageNumber (3-digit padded)>#<ISO 8601 timestamp>) */
  checkInId: string;
  
  /** Rider ID */
  riderId: string;
  
  /** Ride ID */
  rideId: string;

  /** Stage number (zero-based: Start is 0) */
  stageNumber: number;
  
  /** Stage ID reference */
  stageId: string;
  
  /** Timestamp of check-in (ISO 8601) */
  timestamp: string;
  
  /** User who performed the check-in */
  checkedInBy: string;
  
  /** Check-in method */
  method: CheckInMethod;

  /** True if rider is Not Riding for the day */
  isNotRiding: boolean;

  /** True if rider has Quit Riding */
  isQuitRiding: boolean;

  /** True if rider is floating to a later stage instead of riding from Start */
  isFloat?: boolean;

  /** Float definition number when multiple floats exist for the ride */
  floatNo?: number;

  /** True if check-in was done manually (not via QR scan) */
  isManualEntry?: boolean;
  
  /** Notes/remarks */
  notes?: string;

  /** Timestamp when this check-in was cancelled by an override flow */
  cancelledAt?: string;

  /** User who cancelled this check-in */
  cancelledBy?: string;

  /** Optional backend status field when a cancelled record is materialized explicitly */
  status?: string;

  /** Status the entry held before it was cancelled (only present on cancelled records) */
  prevStatus?: string;
  
  /** Location coordinates (if available) */
  location?: {
    latitude: number;
    longitude: number;
  };

  /** Created timestamp */
  createdAt?: string;

  /**
   * Device-only sync state for check-ins captured on this device and not yet
   * accepted by the backend (undefined once synced / for server records).
   */
  localSyncStatus?: 'PENDING' | 'FAILED';
}

// ============================================================================
// EVENT ENGINE (events, occurrences, activity records, hotels)
// See docs/Event-Engine-Design.md and temp/api-guide.md (Events, Hotels, Users).
// ============================================================================

export enum EventType {
  SINGLE = 'SINGLE',
  REPEATING = 'REPEATING',
}

export enum OccurrenceStatus {
  PLANNED = 'PLANNED',
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum ActivityOutcome {
  COMPLETED = 'COMPLETED',
  OPTED_OUT = 'OPTED_OUT',
  FLAGGED = 'FLAGGED',
}

/** PAYMENT marks an online payment; offline payments are MANUAL with a paymentOrderId. */
export type EventRecordMethod = 'QR_SCAN' | 'MANUAL' | 'SELF_SERVICE' | 'PAYMENT';

export enum BaggageStatus {
  ACTIVE = 'ACTIVE',
  RETAINED = 'RETAINED',
  WITH_RIDER = 'WITH_RIDER',
}

export type BaggageDisposition = BaggageStatus.RETAINED | BaggageStatus.WITH_RIDER;

export type DietaryPreference = 'VEG' | 'NON_VEG';

/** Who an event's activities are recorded for. Absent means TOUR_RIDER. */
export type ParticipantScope = 'TOUR_RIDER' | 'APPLICANT';

/** What recording an activity does to the participant. Absent means NONE. */
export type ActivityEffect =
  | 'NONE'
  | 'CREATE_PARTICIPANT'
  | 'SET_STATUS'
  | 'WITHDRAW_PARTICIPANT'
  | 'ALLOCATE_RIDER_ID'
  | 'CAPTURE_INPUT';

export type InputFieldType = 'TEXT' | 'SELECT' | 'MULTI_SELECT' | 'BOOLEAN' | 'PARTICIPANT_REF';

export interface InputOption {
  value: string;
  label: string;
}

/** A value the participant (or staff) provides when the activity is recorded. */
export interface InputField {
  key: string;
  label: string;
  type: InputFieldType;
  required: boolean;
  /** SELECT and MULTI_SELECT only */
  options?: InputOption[];
  /** PARTICIPANT_REF only: statuses the referenced applicant may have */
  refAllowedStatuses?: ApplicantStatus[];
  /** TEXT only */
  maxLength?: number;
}

/** One choice of a SET_STATUS activity. */
export interface DecisionOption {
  value: string;
  label: string;
  targetStatus: ApplicantStatus;
}

export type InputValue = string | boolean | string[];

export type ActivityInputs = Record<string, InputValue>;

/** Completing the activity by paying for it. The other fields apply only when enabled. */
export interface ActivityPayment {
  enabled: boolean;
  amountPaise?: number;
  description?: string;
  /** APPLICANT events only */
  onSuccessStatus?: ApplicantStatus | null;
}

export interface EventActivity {
  /** ACT-### identifier, unique within its event only */
  activityId: string;
  name: string;
  sequenceNo: number;
  enabled: boolean;
  mandatory: boolean;
  /** Empty means inherit the event's defaultAllowedTypeCodes */
  allowedTypeCodes: string[];
  allowOptOut: boolean;
  prerequisiteActivityIds: string[];
  restrictToAssignedUsers: boolean;
  variantOptions: string[];
  notes: string;
  /** Rider self-service at activity level; false at any level wins */
  selfServiceAllowed?: boolean;
  effect?: ActivityEffect;
  /** SET_STATUS only */
  decisionOptions?: DecisionOption[];
  /** APPLICANT events: statuses that may record the activity (default: all open ones) */
  eligibleStatuses?: ApplicantStatus[] | null;
  inputFields?: InputField[] | null;
  /** YYYY-MM-DD, inside the event dates */
  opensOn?: string | null;
  closesOn?: string | null;
  notifyOnRecordRuleId?: string | null;
  payment?: ActivityPayment | null;
}

export interface EventDefinition {
  /** EVT-... identifier */
  eventId: string;
  eventName: string;
  eventType: EventType;
  location: string;
  sequenceEnforced: boolean;
  defaultAllowedTypeCodes: string[];
  /** Whether riders must register for occurrences of this event */
  registrationEnabled?: boolean;
  /** Default permission for riders to self-serve event activities */
  selfServiceAllowed?: boolean;
  participantScope?: ParticipantScope;
  /** YYYY-MM-DD; absent on events created before dates were required */
  startDate?: string | null;
  endDate?: string | null;
  notificationConfig?: {
    completionNotifyEnabled?: boolean;
    completionRuleId?: string;
    reminderEnabled?: boolean;
    reminderRuleId?: string;
  };
  activities: EventActivity[];
  /** Read-only: set once any activity has a payment order */
  paymentLockedAt?: string | null;
  /** Read-only: activities whose payment block can no longer change */
  paymentLockedActivityIds?: string[] | null;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** Absent/null fields inherit the activity or occurrence default. */
export interface ActivityOverride {
  activityId: string;
  enabled?: boolean | null;
  selfServiceAllowed?: boolean | null;
  skipped?: boolean | null;
  /** Narrows the activity's effective allowed type codes for this occurrence only */
  allowedTypeCodes?: string[] | null;
  note?: string | null;
  /** Replaces the activity's window for this occurrence only */
  opensOn?: string | null;
  closesOn?: string | null;
  /** Input option values switched off for this occurrence, keyed by field key */
  disabledInputOptions?: Record<string, string[]> | null;
  updatedAt?: string;
  updatedBy?: string;
}

export interface EventOccurrence {
  eventId: string;
  /** YYYY-MM-DD#seq, or SINGLE#seq for a SINGLE event */
  dateSeq: string;
  /** eventId#dateSeq — contains '#', always URL-encode in paths. Never read the date from it. */
  occurrenceId: string;
  date: string;
  /** First and last day; both equal `date` for single-day occurrences */
  startDate?: string;
  endDate?: string;
  seq: number;
  status: OccurrenceStatus;
  activityOverrides: ActivityOverride[];
  selfServiceAllowed?: boolean | null;
  linkedOccurrenceRef?: string | null;
  restrictToAssignedUsers?: boolean;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface EventRegistration {
  occurrenceId?: string;
  riderId: string;
  eventId?: string;
  name?: string;
  registeredAt: string;
  registeredBy: string;
  source: 'RIDER' | 'STAFF';
}

export interface EventActivityRecord {
  occurrenceId: string;
  /** <riderId>#<activityId>#<timestamp> — URL-encode in paths */
  recordId: string;
  eventId: string;
  activityId: string;
  activityName: string;
  riderId: string;
  scannedBy?: string;
  timestamp: string;
  method: EventRecordMethod;
  outcome: ActivityOutcome;
  typeCode?: string | null;
  bagLabel?: string | null;
  variantSelected?: string | null;
  hotelId?: string | null;
  syncedAt?: string;
  isFlagged: boolean;
  createdAt?: string;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  /** Set by the backend; for APPLICANT records riderId holds the pre-registration ID */
  participantId?: string;
  participantType?: ParticipantScope;
  decision?: string | null;
  inputs?: ActivityInputs | null;
  statusBefore?: ApplicantStatus | null;
  statusAfter?: ApplicantStatus | null;
  allocatedRiderId?: string | null;
  /** Set on records created by an online or offline payment; they cannot be cancelled */
  paymentOrderId?: string | null;
  lateCompletion?: boolean;
}

// ============================================================================
// APPLICANTS AND ID FORMATS
// ============================================================================

export enum ApplicantStatus {
  PRE_REGISTERED = 'PRE_REGISTERED',
  CONFIRMED = 'CONFIRMED',
  WAIT_LISTED = 'WAIT_LISTED',
  NOT_ACCEPTED = 'NOT_ACCEPTED',
  TOUR_FEE_PAID = 'TOUR_FEE_PAID',
  REGISTERED = 'REGISTERED',
  WITHDRAWN = 'WITHDRAWN',
}

export interface ApplicantStatusHistoryEntry {
  status: ApplicantStatus;
  at: string;
  by: string;
  source: 'RIDER' | 'STAFF';
  eventId?: string | null;
  activityId?: string | null;
  recordId?: string | null;
  decision?: string | null;
  note?: string | null;
}

/** A value naming another applicant (e.g. preferred roommate). */
export interface ApplicantParticipantRef {
  eventId: string;
  activityId: string;
  fieldKey: string;
  /** Pre-registration ID of the referenced applicant */
  value: string;
  /** True when that applicant named this one back */
  mutual: boolean;
}

export interface ApplicantActivityInputs {
  inputs: ActivityInputs;
  recordId?: string;
  recordedAt?: string;
}

export interface Applicant {
  /** e.g. P12 */
  preRegistrationId: string;
  profileId: string;
  status: ApplicantStatus;
  prevStatus?: ApplicantStatus | null;
  statusLabel?: string;
  appliedAt: string;
  statusUpdatedAt?: string;
  statusUpdatedBy?: string;
  name?: string | null;
  email?: string | null;
  personalCode?: string | null;
  missingPersonalCode?: boolean;
  riderId?: string | null;
  riderIdAllocatedAt?: string | null;
  riderIdAllocatedBy?: string | null;
  /** Latest inputs per activityId */
  activityInputs?: Record<string, ApplicantActivityInputs>;
  participantRefs?: ApplicantParticipantRef[];
  /** Only on the single-applicant response */
  statusHistory?: ApplicantStatusHistoryEntry[];
  confirmedAt?: string | null;
  tourFeePaidAt?: string | null;
  registeredAt?: string | null;
  withdrawnAt?: string | null;
}

export type IdSequenceKind = 'PRE_REGISTRATION' | 'RIDER';

export interface IdFormat {
  /** 1–4 letters A–Z */
  prefix: string;
  startAt: number;
  maxValue: number;
  /** Zero-padded width of the number; 0 = no padding */
  padLength: number;
}

export type IdSequenceConfig = Partial<Record<IdSequenceKind, IdFormat>>;

/** Rider profile row of the admin personal-code list. */
export interface AdminRiderProfileSummary {
  profileId: string;
  name?: string | null;
  email?: string | null;
  personalCode?: string | null;
  updatedAt?: string | null;
  missingPersonalCode: boolean;
}

export interface Hotel {
  /** HTL-AAA-99 */
  hotelId: string;
  name: string;
  city: string;
  address: string;
  contact?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type RoomAllocationSource = 'MANUAL' | 'UPLOAD';

export interface RoomAllocation {
  stayDate: string;
  riderId: string;
  hotelId: string;
  roomNo: string;
  roomCapacity: number;
  sharingWith: string[];
  source?: RoomAllocationSource;
  uploadId?: string | null;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface RiderBaggageStatus {
  riderId: string;
  baggageStatus: BaggageStatus;
  baggageReleasedAt: string | null;
}

export interface EventAssignment {
  eventId: string;
  dates: string[] | 'ALL';
}

/** User-{tourId} record. assignedActivityIds is flat and applies to every assigned event (D-P). */
export interface TourUserAssignment {
  userId: string;
  username?: string;
  email?: string;
  name?: string;
  role: string;
  status?: string;
  assignedStage?: number | null;
  hotelId?: string | null;
  eventAssignments?: EventAssignment[] | null;
  assignedActivityIds?: string[] | null;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

// ============================================================================
// USER & RBAC
// ============================================================================

/**
 * Feature/permission labels for RBAC
 */
export enum Permission {
  // Dashboard
  VIEW_DASHBOARD = 'VIEW_DASHBOARD',
  VIEW_HISTORICAL_DASHBOARD = 'VIEW_HISTORICAL_DASHBOARD',
  
  // Check-in
  CHECKIN_RIDER = 'CHECKIN_RIDER',
  CHECKIN_NOT_RIDING = 'CHECKIN_NOT_RIDING',
  CHECKIN_QUIT_RIDING = 'CHECKIN_QUIT_RIDING',
  MANUAL_CHECKIN = 'MANUAL_CHECKIN',
  
  // Admin features
  ADD_MODIFY_RIDE = 'ADD_MODIFY_RIDE',
  CLOSE_RIDE = 'CLOSE_RIDE',
  MANAGE_USERS = 'MANAGE_USERS',
  MANAGE_ROLES = 'MANAGE_ROLES',
  MANAGE_ARTIFACTS = 'MANAGE_ARTIFACTS',

  // Event engine (backend EVENT_MANAGE, EVENT_OCCURRENCE_MANAGE, EVENT_SCAN, HOTEL_ALLOC_MANAGE, USER_MANAGE, RIDER_EXIT)
  MANAGE_EVENTS = 'MANAGE_EVENTS',
  MANAGE_EVENT_OCCURRENCES = 'MANAGE_EVENT_OCCURRENCES',
  MANAGE_EVENT_REGISTRATIONS = 'MANAGE_EVENT_REGISTRATIONS',
  EVENT_SCAN = 'EVENT_SCAN',
  MANAGE_HOTEL_ALLOCATIONS = 'MANAGE_HOTEL_ALLOCATIONS',
  MANAGE_TOUR_USERS = 'MANAGE_TOUR_USERS',
  RIDER_EXIT = 'RIDER_EXIT',
  RIDER_PROFILE_DEFINITION_MANAGE = 'RIDER_PROFILE_DEFINITION_MANAGE',
  RIDER_PROFILE_ADMIN_EDIT = 'RIDER_PROFILE_ADMIN_EDIT',
  NOTIFICATION_MANAGE = 'NOTIFICATION_MANAGE',
  /** Backend APPLICANT_MANAGE */
  MANAGE_APPLICANTS = 'MANAGE_APPLICANTS',
  /** Backend PERSONAL_CODE_MANAGE */
  MANAGE_PERSONAL_CODES = 'MANAGE_PERSONAL_CODES',

  // Payments (backend PAYMENT_VIEW, PAYMENT_MANAGE, PAYMENT_REFUND, PAYMENT_RECONCILE)
  VIEW_PAYMENTS = 'VIEW_PAYMENTS',
  MANAGE_PAYMENTS = 'MANAGE_PAYMENTS',
  REFUND_PAYMENTS = 'REFUND_PAYMENTS',
  RECONCILE_PAYMENTS = 'RECONCILE_PAYMENTS',
}

/**
 * Role definition with permissions
 */
export interface Role {
  /** Role identifier */
  roleId: string;
  
  /** Role type */
  role: AppRole;
  
  /** Role display name */
  name: string;
  
  /** Role description */
  description: string;
  
  /** List of permissions */
  permissions: Permission[];
  
  /** For Pit Stop Crew: assigned stage number */
  assignedStage?: number;
}

/**
 * Application user
 */
export interface User {
  /** User ID (Cognito sub) */
  userId: string;
  
  /** Username */
  username: string;
  
  /** Email */
  email: string;
  
  /** Full name */
  name: string;
  
  /** Assigned role */
  role: Role;
  
  /** Account status */
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  
  /** Last login timestamp */
  lastLoginAt?: string;
  
  /** Created timestamp */
  createdAt: string;
  
  /** Updated timestamp */
  updatedAt: string;
}

// ============================================================================
// DASHBOARD
// ============================================================================

/**
 * Rider status for dashboard display
 */
export interface RiderStatus {
  /** Rider information */
  rider: Rider;
  
  /** Current ride */
  ride: Ride;
  
  /** Last check-in record */
  lastCheckIn?: CheckIn;
  
  /** Overall status for the ride */
  overallStatus: CheckInStatus;
  
  /** Last stage where rider checked in */
  lastStage?: Stage;
  
  /** Check-in history for the current ride */
  checkInHistory: CheckIn[];
}

/**
 * Dashboard filter options
 */
export interface DashboardFilter {
  /** Filter by stage */
  stageId?: string;
  
  /** Filter by status */
  status?: CheckInStatus;
}

/**
 * Dashboard sort options
 */
export enum DashboardSortOption {
  RIDER_ID = 'RIDER_ID',
  STAGE = 'STAGE',
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Derive CheckInStatus from a CheckIn record's boolean flags.
 * Backend stores isNotRiding/isQuitRiding flags; status is derived.
 * 
 * Note: Business rules prevent both isNotRiding and isQuitRiding from being true
 * simultaneously. If both are somehow set, isNotRiding takes precedence.
 */
export const deriveCheckInStatus = (checkIn: CheckIn): CheckInStatus => {
  if (checkIn.isNotRiding) return CheckInStatus.NOT_RIDING;
  if (checkIn.isQuitRiding) return CheckInStatus.QUIT_RIDING;
  if (checkIn.isFloat) return CheckInStatus.FLOAT;
  return CheckInStatus.CHECKED_IN;
};

export const isCancelledCheckIn = (checkIn: CheckIn): boolean => {
  if (checkIn.status?.toUpperCase() === 'CANCELLED') {
    return true;
  }

  return Boolean(checkIn.cancelledAt || checkIn.cancelledBy);
};

// ============================================================================
// DASHBOARD API RESPONSE
// ============================================================================

/**
 * Dashboard summary statistics returned by the API
 */
export interface DashboardSummary {
  totalRiders: number;
  checkedIn: number;
  notRiding: number;
  quitRiding: number;
  notCheckedIn: number;
}

/**
 * Lightweight dashboard progress payload returned by
 * GET /v1/tours/{tourId}/rides/{rideId}/dashboard/progress
 */
export interface DashboardProgressData {
  rideId: string;
  checkIns: CheckIn[];
  /** Cancelled check-in entries for this ride (status=CANCELLED, prevStatus set) */
  cancelled: CheckIn[];
  summary: DashboardSummary;
  dataVersion?: string;
}

/**
 * Rider popup details payload returned by
 * GET /v1/tours/{tourId}/rides/{rideId}/riders/{riderId}/details
 */
export interface RiderDetailsData {
  rider: Rider;
  checkInTimeline: CheckIn[];
  latestStatus?: CheckInStatus;
  profileAttributes?: Record<string, unknown>;
  sensitiveKeys?: string[];
  definitionsVersion?: number;
}
