export type UserRole =
  | "owner"
  | "sanitaeter"
  | "sanitaeter_leitung"
  | "sanitaeter_leitung_admin"
  | "admin"
  | "teacher";

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  iservUsername?: string;
  /** Vom Server mitgeliefert; zeigt an, ob die Adresse bestaetigt ist. */
  phone: string;
  role: UserRole;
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
  userCount: number;
}

/** Zeile aus GET /roles/permissions — Berechtigungskatalog mit deutscher Beschreibung. */
export interface PermissionDef {
  key: string;
  description: string;
  essential: boolean;
  hiddenFromUi: boolean;
}

export type MissionStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "completed"
  | "archived";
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
  assignedParamedicId?: string;
  patientInfo?: string;
  notes?: string;
  translationsJson?: string | null;
}

export type DutyStatusType = "on_duty" | "off_duty";

export interface DutyStatus {
  userId: string;
  status: DutyStatusType;
  updatedAt: string;
}

export type NewsStatus = "pending" | "approved" | "rejected";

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
  meetingSignups?: MeetingSignup[] | null;
  signedUp?: boolean;
}

/** Meldung zu einem News-Beitrag (GET /news/reports — Queue fuer Mods). */
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type ReportTargetType = "news" | "reply" | "chat_message";

export interface NewsReportItem {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  status: "open" | "resolved";
  resolvedAction: "none" | "news_rejected" | "content_removed" | null;
  createdAt: string;
  resolvedAt: string | null;
  newsTitle: string | null;
  newsAuthor: string | null;
  newsStatus: string | null;
  replyContent: string | null;
  replyAuthor: string | null;
  replyStatus: string | null;
  chatContent: string | null;
  chatAuthor: string | null;
  chatStatus: string | null;
  chatGroupTitle: string | null;
  reporter: string | null;
}

/** Antwort auf einen News-Beitrag (GET /news/:id/replies). */
export interface NewsReplyItem {
  id: string;
  schoolId: string;
  newsId: string;
  authorId: string;
  authorName: string | null;
  content: string;
  status: "visible" | "removed";
  removedById: string | null;
  removedAt: string | null;
  createdAt: string;
  isMine: boolean;
}

/** Dienstgruppen-Chatgruppe (GET /chat/groups). */
export interface ChatGroupItem {
  id: string;
  schoolId: string;
  title: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  isMember: boolean;
  isMuted: boolean;
  members: { userId: string; userName: string | null; muted: boolean }[];
}

/** Nachricht in einer Chatgruppe (GET /chat/groups/:id/messages). */
export interface ChatMessageItem {
  id: string;
  schoolId: string;
  groupId: string;
  authorId: string;
  authorName: string | null;
  content: string;
  status: "visible" | "removed";
  removedAt: string | null;
  createdAt: string;
  isMine: boolean;
}

/** Zeile aus GET /users/blocked — eigene Sperren mit Anzeigename. */
export interface BlockedUserItem {
  userId: string;
  name: string;
  blockedAt: string;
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

export type AppTheme =
  | "light"
  | "dark"
  | "red"
  | "teal"
  | "crimson"
  | "midnight"
  | "sunset"
  | "amethyst";
export type AppLanguage = "de" | "en";

// Category, measures and injury sites are free text. These lists only drive the
// suggestion chips — they never restrict what can be stored.
export const CATEGORY_SUGGESTIONS = [
  "injury_sport",
  "fall",
  "cut_wound",
  "bruise",
  "nosebleed",
  "head_injury",
  "faint",
  "dizziness",
  "nausea_vomiting",
  "headache",
  "abdominal_pain",
  "allergic_reaction",
  "asthma",
  "seizure",
  "insect_sting",
  "burn",
  "dental",
  "psychological",
  "circulatory",
] as const;

export const MEASURE_SUGGESTIONS = [
  "wound_cleaning",
  "plaster",
  "bandage",
  "cooling",
  "elevation",
  "recovery_position",
  "warmth_maintenance",
  "head_to_toe_exam",
  "infection_risk_explained",
  "rest",
  "fluids",
  "reassurance",
  "immobilization",
  "cpr",
  "aed",
  "epipen",
  "inhaler",
] as const;

export const BODY_REGIONS_FRONT = [
  "head",
  "face",
  "neck",
  "shoulder_l",
  "shoulder_r",
  "chest",
  "upper_arm_l",
  "upper_arm_r",
  "abdomen",
  "forearm_l",
  "forearm_r",
  "hand_l",
  "hand_r",
  "pelvis",
  "thigh_l",
  "thigh_r",
  "knee_l",
  "knee_r",
  "shin_l",
  "shin_r",
  "foot_l",
  "foot_r",
] as const;

export const BODY_REGIONS_BACK = [
  "back_head",
  "nape",
  "shoulder_blade_l",
  "shoulder_blade_r",
  "upper_back",
  "lower_back",
  "elbow_l",
  "elbow_r",
  "buttocks",
  "hamstring_l",
  "hamstring_r",
  "calf_l",
  "calf_r",
  "heel_l",
  "heel_r",
] as const;

export type IncidentOutcome =
  | "back_to_class"
  | "rest_then_return"
  | "sent_home"
  | "picked_up_by_parents"
  | "family_doctor"
  | "ambulance_112"
  | "hospital"
  | "other";

export type PatientType = "student" | "teacher" | "visitor" | "other";
export type AvpuScore = "A" | "V" | "P" | "U";
export type ReportStatus = "draft" | "submitted";

export interface ReportAddendum {
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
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
