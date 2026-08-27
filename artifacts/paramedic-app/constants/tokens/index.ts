/**
 * Die Gestaltungswerte der App an einer Stelle.
 *
 * Was hier nicht steht, gehoert nicht in einen Bildschirm: Schriftstufen,
 * Abstaende, Radien, Federn und die Zuordnung der haptischen Rueckmeldungen.
 */
export { TYPE, WEIGHT, betont, type TypeStyle } from "./typography";
export { SPACE, SCREEN_MARGIN, TAP_TARGET, NAV_BAR_HEIGHT, RADIUS, innererRadius } from "./layout";
export {
  SPRING_STANDARD,
  SPRING_SCHWUNG,
  SPRING_BLATT,
  DAUER,
  TIMING_EIN,
  TIMING_AUS,
} from "./motion";
export { haptik } from "./haptics";
export {
  semantischeFarben,
  systemFarbenVerfuegbar,
  trennerEinzug,
  type SemanticColors,
} from "./colors";
