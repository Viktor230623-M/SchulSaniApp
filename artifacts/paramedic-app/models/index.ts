/** Schluessel einer Rolle der eigenen Schule (GET /roles); Schulen legen eigene an. */
export type UserRole = string;

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  iservUsername?: string;
  /** Vom Server mitgeliefert; zeigt an, ob die Adresse bestaetigt ist. */
  phone: string;
  role: UserRole;
  /** Eigentum an der Schule, unabhaengig von der Rolle. */
  isOwner?: boolean;
  schoolId: string;
  isApproved?: boolean;
  /** Vom Server mit der Anmeldeantwort geliefert; einzige Quelle fuer Sichtbarkeit im Client. */
  permissions?: string[];
  /** `null`: Name noch nicht bestaetigt, Sperre aktiv. Zeitstempel: bestaetigt. */
  profileConfirmedAt: string | null;
  mustChangePassword?: boolean;
  /** Lokales Konto (Passwort vorhanden) vs. OIDC/Apple (kein Passwort). */
  hasPassword?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Zeile aus GET /roles — Anzeigename und Farbe kommen aus der Datenbank, nicht mehr fest kodiert. */
export interface RoleInfo {
  id: string;
  key: string;
  displayName: string;
  displayNameEn: string | null;
  color: string | null;
  sortOrder: number;
  isSystem: boolean;
  /** Deaktivierte Rollen lassen sich nicht neu vergeben. */
  isActive: boolean;
  templateKey: string | null;
  /** Rolle aus der Zeit vor V2, zum Zusammenfuehren vorgemerkt. */
  isLegacy: boolean;
  userCount: number;
}

/** Mitglied, das fuer eine Schicht in Frage kommt (GET /roster/candidates). */
export interface RosterCandidate {
  id: string;
  firstName: string;
  lastName: string;
}

/** Zeile aus GET /roles/permissions — Berechtigungskatalog mit deutscher Beschreibung. */
export interface PermissionDef {
  key: string;
  description: string;
  essential: boolean;
  hiddenFromUi: boolean;
}

export type MissionStatus = "pending" | "accepted" | "rejected" | "completed" | "archived";
export type MissionPriority = "high" | "medium" | "low";

export interface Mission {
  id: string;
  title: string;
  description: string;
  location: string;
  priority: MissionPriority;
  status: MissionStatus;
  requestedAt: string;
  scheduledFor: string;
  requestedBy?: string | null;
  assignedParamedicId?: string;
  acceptedAt?: string | null;
  arrivedAt?: string | null;
  completedAt?: string | null;
  completedBy?: string | null;
  /** null bis zum Abschluss; true = Erste Hilfe geleistet, ein Bericht ist faellig. */
  documentationRequired?: boolean | null;
  closeReason?: MissionCloseReason | null;
  reportState?: "none" | "draft" | "completed";
  /** Altangaben, nur mit reports.see_patient_info und nur bei alten Einsaetzen. */
  patientInfo?: string;
  notes?: string;
  translationsJson?: string | null;
}

export type MissionCloseReason = "no_help_needed" | "false_alarm";
export type MissionCompletion = { firstAidGiven: true } | { firstAidGiven: false; closeReason: MissionCloseReason };

export type DutyStatusType = "on_duty" | "off_duty";

export interface DutyStatus {
  userId: string;
  status: DutyStatusType;
  updatedAt: string;
}

export type NewsStatus = "pending" | "approved" | "rejected";

export interface ChatGroupMemberItem {
  userId: string;
  userName: string | null;
  muted: boolean;
}

export interface ChatGroupItem {
  id: string;
  title: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  keyVersion: number;
  conversationType?: "group" | "direct";
  unreadCount?: number;
  memberCount: number;
  isMuted: boolean;
  members: ChatGroupMemberItem[];
  /** Decrypted locally from the E2EE preview returned by the API. */
  lastMessagePreview?: string | null;
  lastMessageAuthorName?: string | null;
  lastMessageIsMine?: boolean;
  lastMessageAt?: string | null;
}

export interface ChatContact {
  id: string;
  name: string;
  hasEncryptionKey: boolean;
}

export interface ChatReadReceipt {
  messageId: string;
  readers: Array<{ userId: string; name: string; readAt: string }>;
}

export interface ChatMessageItem {
  id: string;
  groupId: string;
  authorId: string;
  authorName: string | null;
  content: string;
  status: "visible" | "removed";
  createdAt: string;
  isMine: boolean;
}

export interface ChatMemberCandidate {
  id: string;
  name: string;
  hasEncryptionKey: boolean;
}

export interface ChatHistoryPage {
  messages: ChatMessageItem[];
  legacyPendingCount: number;
  nextCursor: string | null;
  unreadableCount: number;
}

export interface LegacyChatMessage {
  id: string;
  authorId: string;
  authorName: string | null;
  createdAt: string;
  content: string;
}

export interface MeetingSignup {
  userId: string;
  name: string;
  signedAt: string;
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: "announcement" | "training" | "update" | "alert";
  status: NewsStatus;
  publishedAt: string;
  author: string;
  authorId: string;
  imageUrl?: string;
  isRead: boolean;
  rejectionReason?: string;
  translationsJson?: string | null;
  // Meeting: ein Beitrag kann ein Termin sein, zu dem sich Nutzer anmelden.
  meetingAt?: string | null;
  meetingEndAt?: string | null;
  meetingLocation?: string | null;
  meetingNotifyOnSignup?: boolean;
  meetingSignupCount?: number;
  meetingSignups?: MeetingSignup[] | null;
  signedUp?: boolean;
}

export type NotificationType =
  | "mission_assigned"
  | "mission_cancelled"
  | "mission_completed"
  | "mission_created"
  | "status_changed"
  | "news"
  | "loa_update"
  | "reminder"
  | "high_priority_alert"
  | "chat";

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  isRead: boolean;
  priority: "normal" | "high";
  createdAt: string;
  relatedId?: string;
}

export type LOAStatus = "pending" | "approved" | "rejected" | "appealed";

export interface LOARequest {
  id: string;
  userId: string;
  userName: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: LOAStatus;
  createdAt: string;
  adminNote?: string;
  appealNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  translationsJson?: string | null;
}

export interface ShiftMember {
  userId: string;
  userName: string;
}

/** Schicht aus dem Dienstplan (GET /roster) mit aufgeloesten Mitgliedern. */
export interface Shift {
  id: string;
  schoolId: string;
  title: string;
  location: string | null;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
  members: ShiftMember[];
}

export type ActivityType =
  | "login"
  | "logout"
  | "mission_accepted"
  | "mission_rejected"
  | "mission_completed"
  | "duty_status_changed"
  | "loa_requested"
  | "loa_approved"
  | "loa_rejected"
  | "news_created"
  | "news_approved"
  | "news_rejected";

export interface ActivityLog {
  id: string;
  userId: string;
  userName: string;
  activityType: ActivityType;
  description: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

export interface MissionActivityLog {
  id: string;
  userId: string;
  userName: string;
  missionId: string;
  missionTitle: string;
  action: "accepted" | "dismissed" | "unanswered" | "completed";
  weekKey: string;
  dayKey: string;
  createdAt: string;
  metadata?: Record<string, any>;
}

export interface ActivitySummary {
  userId: string;
  userName: string;
  firstName?: string;
  lastName?: string;
  role: UserRole;
  activityCount: number;
  lastActivity: string | null;
}

export type AppTheme = "light" | "dark";
/** Wahl in den Einstellungen; "system" folgt dem Erscheinungsbild des Geraets. */
export type ThemePreference = "system" | AppTheme;
export type AppLanguage = "de" | "en";

// Category, measures and injury sites are free text. These lists only drive the
// suggestion chips — they never restrict what can be stored.
export const CATEGORY_SUGGESTIONS = [
  "injury_sport", "fall", "cut_wound", "bruise", "nosebleed", "head_injury",
  "faint", "dizziness", "nausea_vomiting", "headache", "abdominal_pain",
  "allergic_reaction", "asthma", "seizure", "insect_sting", "burn",
  "dental", "psychological", "circulatory",
] as const;

export const MEASURE_SUGGESTIONS = [
  "wound_cleaning", "plaster", "bandage", "cooling", "elevation",
  "recovery_position", "warmth_maintenance", "head_to_toe_exam",
  "infection_risk_explained", "rest", "fluids", "reassurance",
  "immobilization", "cpr", "aed", "epipen", "inhaler",
] as const;

export const BODY_REGIONS_FRONT = [
  "head", "face", "neck", "shoulder_l", "shoulder_r", "chest",
  "upper_arm_l", "upper_arm_r", "abdomen", "forearm_l", "forearm_r",
  "hand_l", "hand_r", "pelvis", "thigh_l", "thigh_r",
  "knee_l", "knee_r", "shin_l", "shin_r", "foot_l", "foot_r",
] as const;

export const BODY_REGIONS_BACK = [
  "back_head", "nape", "shoulder_blade_l", "shoulder_blade_r", "upper_back",
  "lower_back", "elbow_l", "elbow_r", "buttocks", "hamstring_l", "hamstring_r",
  "calf_l", "calf_r", "heel_l", "heel_r",
] as const;

export type IncidentOutcome =
  | "back_to_class" | "rest_then_return" | "sent_home" | "picked_up_by_parents"
  | "family_doctor" | "ambulance_112" | "hospital" | "other";

export type PatientType = "student" | "teacher" | "visitor" | "other";
export type AvpuScore = "A" | "V" | "P" | "U";
export type ReportStatus = "draft" | "submitted";

export interface ReportAddendum {
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
  /** "correction" benennt den korrigierten Abschnitt; aeltere Nachtraege sind "addendum". */
  kind?: "addendum" | "correction";
  section?: import("@workspace/domain").SectionKey;
}

export interface IncidentReport {
  id: string;
  schoolId?: string | null;
  missionId?: string | null;
  /** Eigener Name fuer Protokolle ohne Einsatz; sonst leer. */
  title?: string | null;
  /** Vom Server mitgeliefert (nur bei Missions-Protokollen). */
  missionTitle?: string | null;
  authorId: string;
  status: ReportStatus;
  /** Inhalt im V2-Schema; V1-Berichte werden beim Entschluesseln im Speicher umgewandelt. */
  content?: import("@workspace/domain").ReportContentV2;
  /** Dokumentiert ein tatsaechliches Ereignis; geschuetzt vor der 30-Tage-Regel (D1). */
  documentationRequired?: boolean;
  documentationRequiredAt?: string | null;
  archivedAt?: string | null;
  archivedBy?: string | null;
  // Patient (restricted)
  patientType?: PatientType | null;
  patientFirstName?: string | null;
  patientLastName?: string | null;
  patientClass?: string | null;
  patientAge?: number | null;
  patientSex?: string | null;
  patientBirthDate?: string | null;
  teacherName?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  // Incident
  incidentAt?: string | null;
  location?: string | null;
  careStartedAt?: string | null;
  careEndedAt?: string | null;
  category?: string | null;
  description?: string | null;
  injurySites?: string | null;
  // Treatment
  measures?: string | null;
  treatmentNotes?: string | null;
  // Erstbefund (A–E)
  breathing?: string | null;
  skinColor?: string | null;
  pulseRegular?: string | null;
  orientation?: string | null;
  pupilsLeft?: string | null;
  pupilsRight?: string | null;
  pupilReaction?: string | null;
  // Befragung
  complaintHistory?: string | null;
  medications?: string | null;
  allergies?: string | null;
  // Vitals
  pulseBpm?: number | null;
  spo2?: number | null;
  respRate?: number | null;
  bloodPressure?: string | null;
  consciousnessAvpu?: AvpuScore | null;
  painScore?: number | null;
  // Verlauf (Wiederholungsmessungen)
  recheckTime2?: string | null;
  recheckPulse2?: number | null;
  recheckRegular2?: string | null;
  recheckTime3?: string | null;
  recheckPulse3?: number | null;
  recheckRegular3?: string | null;
  progressNotes?: string | null;
  // Outcome
  outcome?: IncidentOutcome | null;
  outcomeNotes?: string | null;
  leadingSymptom?: string | null;
  handoverProperty?: string | null;
  accompaniedBy?: string | null;
  // People
  responderIds?: string[] | null;
  witnesses?: string | null;
  signatures?: string[] | null;
  // Meta
  addenda?: ReportAddendum[] | null;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string | null;
}
