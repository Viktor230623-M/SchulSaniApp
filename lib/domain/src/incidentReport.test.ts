import { describe, expect, it } from "vitest";
import {
  emptyReportContent,
  fromV1,
  isV1Content,
  normalizeReportContent,
  SECTION_KEYS,
  sectionHasContent,
  validateForCompletion,
  type ReportContentV2,
} from "./incidentReport";

function complete(): ReportContentV2 {
  const c = emptyReportContent();
  c.patient = { firstName: "Mia", lastName: "Beispiel", group: "7b", type: "student" };
  c.incident = {
    occurredAt: "2026-10-07T08:14:00.000Z",
    location: "Sporthalle",
    categories: ["injury_sport"],
    mechanism: "Beim Basketball umgeknickt",
    bodyRegions: ["foot_r"],
    noWitnesses: true,
  };
  c.care = { startedAt: "2026-10-07T08:16:00.000Z", measures: ["cooling", "elevation"] };
  c.responders = [{ userId: "u1", name: "Sam Sani" }];
  c.outcome = { disposition: "back_to_class", guardiansInformed: true };
  return c;
}

describe("validateForCompletion", () => {
  it("laesst einen vollstaendigen Bericht ohne Fehler durch", () => {
    const check = validateForCompletion(complete());
    expect(check.errors).toEqual([]);
    expect(check.requiredDone).toBe(check.requiredTotal);
  });

  it("verlangt alle Pflichtangaben nach DGUV V1 § 24 Abs. 6", () => {
    const check = validateForCompletion(emptyReportContent());
    expect(check.errors.map((e) => e.code)).toEqual([
      "patient_name", "occurred_at", "location", "mechanism", "injury", "witnesses",
      "care_started_at", "measures", "responders", "disposition",
    ]);
    expect(check.requiredDone).toBe(0);
  });

  it("akzeptiert eine unbekannte Person nur mit Beschreibung", () => {
    const c = complete();
    c.patient = { identityUnknown: true };
    expect(validateForCompletion(c).errors.map((e) => e.code)).toContain("patient_name");
    c.incident.injuryDescription = "Schuerfwunde am Knie, Person ging ohne Namen";
    expect(validateForCompletion(c).errors).toEqual([]);
  });

  it("verlangt Zeugen oder ein ausdrueckliches 'keine Zeugen'", () => {
    const c = complete();
    c.incident.noWitnesses = undefined;
    expect(validateForCompletion(c).errors.map((e) => e.code)).toEqual(["witnesses"]);
    c.incident.witnesses = "Sportlehrer Herr K.";
    expect(validateForCompletion(c).errors).toEqual([]);
  });

  it("blockiert unplausible Messwerte", () => {
    const c = complete();
    c.vitals = [{ id: "1", at: "2026-10-07T08:20:00.000Z", pulse: 400 }];
    expect(validateForCompletion(c).errors.map((e) => e.code)).toEqual(["vital_out_of_range"]);
  });

  it("warnt bei Rettungsdienst ohne Uebergabezeit und weist auf die Unfallanzeige hin", () => {
    const c = complete();
    c.outcome = { disposition: "ambulance_112", guardiansInformed: true };
    const check = validateForCompletion(c);
    expect(check.errors).toEqual([]);
    expect(check.warnings.map((w) => w.code)).toEqual(["handover_time"]);
    expect(check.infos.map((i) => i.code)).toEqual(["accident_report"]);
  });

  it("warnt bei Schuelern, wenn die Eltern-Frage offen ist", () => {
    const c = complete();
    c.outcome = { disposition: "back_to_class" };
    expect(validateForCompletion(c).warnings.map((w) => w.code)).toEqual(["guardians"]);
  });
});

describe("fromV1", () => {
  const v1 = {
    title: undefined,
    patientType: "teacher",
    patientFirstName: " Alex ",
    patientLastName: "Muster",
    patientClass: "Kollegium",
    patientAge: 41,
    patientBirthDate: "1985-01-01",
    emergencyContactPhone: "0151 000000",
    location: "Flur A",
    category: "fall, head_injury",
    description: "Auf der Treppe gestolpert",
    injurySites: "head,knee_l",
    leadingSymptom: "Kopfschmerz",
    measures: "cooling,monitoring",
    treatmentNotes: "Kuehlpack 10 min",
    pulseBpm: 88,
    pulseRegular: "regular",
    spo2: 98,
    bloodPressure: "130/85",
    consciousnessAvpu: "A",
    painScore: 4,
    recheckTime2: "10:22",
    recheckPulse2: 80,
    recheckRegular2: "regular",
    progressNotes: "Beschwerden besser",
    outcome: "rest_then_return",
    outcomeNotes: "nach 20 min zurueck",
    witnesses: "Frau B.",
    signatures: ["Sam Sani", "Kim Helfer"],
    allergies: "keine bekannt",
  };

  it("uebertraegt alle Pflichtangaben", () => {
    const c = fromV1(v1, { incidentAt: "2026-03-02T09:14:00.000Z", careStartedAt: "2026-03-02T09:16:00.000Z" });
    expect(c.patient).toEqual({ firstName: "Alex", lastName: "Muster", group: "Kollegium", type: "staff", age: 41 });
    expect(c.incident.categories).toEqual(["fall", "head_injury"]);
    expect(c.incident.mechanism).toBe("Auf der Treppe gestolpert");
    expect(c.incident.injuryDescription).toBe("Kopfschmerz");
    expect(c.incident.bodyRegions).toEqual(["head", "knee_l"]);
    expect(c.care.measures).toEqual(["cooling", "monitoring"]);
    expect(c.responders).toEqual([{ name: "Sam Sani" }, { name: "Kim Helfer" }]);
    expect(c.outcome.disposition).toBe("rest_then_return");
    expect(validateForCompletion(c).errors).toEqual([]);
  });

  it("macht aus Einzelwerten und Kontrollmessungen eine Messreihe", () => {
    const c = fromV1(v1, { incidentAt: "2026-03-02T09:14:00.000Z" });
    expect(c.vitals).toHaveLength(2);
    expect(c.vitals[0]).toMatchObject({ pulse: 88, pulseRegular: true, spo2: 98, bpSystolic: 130, bpDiastolic: 85, avpu: "A", painScore: 4 });
    const recheck = new Date(c.vitals[1]!.at);
    expect([recheck.getHours(), recheck.getMinutes()]).toEqual([10, 22]);
    expect(c.vitals[1]).toMatchObject({ pulse: 80, pulseRegular: true });
    expect(c.timeline).toEqual([{ id: "v1-progress", at: "2026-03-02T09:14:00.000Z", text: "Beschwerden besser" }]);
  });

  it("verwirft nichts: Felder ohne V2-Gegenstueck landen in legacy", () => {
    const c = fromV1(v1);
    expect(c.legacy).toEqual({ patientBirthDate: "1985-01-01", emergencyContactPhone: "0151 000000" });
  });

  it("erkennt V1 und V2", () => {
    expect(isV1Content(v1)).toBe(true);
    expect(isV1Content(emptyReportContent())).toBe(false);
    expect(normalizeReportContent(v1).schemaVersion).toBe(2);
  });
});

describe("normalizeReportContent", () => {
  it("ergaenzt fehlende Listen eines V2-Inhalts", () => {
    const raw = { schemaVersion: 2, patient: { firstName: "A" }, incident: {} };
    const c = normalizeReportContent(raw);
    expect(c.vitals).toEqual([]);
    expect(c.incident.categories).toEqual([]);
    expect(c.care.measures).toEqual([]);
    expect(c.patient.firstName).toBe("A");
  });

  it("liefert fuer Unbrauchbares einen leeren Inhalt", () => {
    expect(normalizeReportContent(null)).toEqual(emptyReportContent());
  });
});

describe("sectionHasContent", () => {
  it("is false for every section of an empty report", () => {
    const c = emptyReportContent();
    for (const s of SECTION_KEYS) expect(sectionHasContent(c, s)).toBe(false);
  });

  it("ignores whitespace-only text", () => {
    const c = emptyReportContent();
    c.outcome.notes = "   ";
    c.notes = "\n";
    expect(sectionHasContent(c, "outcome")).toBe(false);
    expect(sectionHasContent(c, "notes")).toBe(false);
  });

  it("counts a documented 'no' and zero as content", () => {
    const c = emptyReportContent();
    c.outcome.guardiansInformed = false;
    c.assessment.painScore = 0;
    expect(sectionHasContent(c, "outcome")).toBe(true);
    expect(sectionHasContent(c, "assessment")).toBe(true);
  });

  it("finds nested values and list entries", () => {
    const c = emptyReportContent();
    c.outcome.emergencyServices = { calledAt: "2026-10-07T10:00:00.000Z" };
    c.timeline.push({ id: "t1", at: "2026-10-07T10:00:00.000Z", text: "Kühlung" });
    expect(sectionHasContent(c, "outcome")).toBe(true);
    expect(sectionHasContent(c, "timeline")).toBe(true);
    expect(sectionHasContent(c, "vitals")).toBe(false);
  });

  it("treats the report title as part of the patient section", () => {
    const c = emptyReportContent();
    c.title = "Sturz Pausenhof";
    expect(sectionHasContent(c, "patient")).toBe(true);
  });
});
