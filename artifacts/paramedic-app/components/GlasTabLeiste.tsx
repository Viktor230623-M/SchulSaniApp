import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SEITENRAND = 10;
const HOEHE = 64;
import { istDunklesThema, withAlpha, type ThemeColors } from "@/constants/theme";
import { LiquidGlassView, nativeGlassAvailable } from "@/modules/liquid-glass/src/LiquidGlassView";

// `@react-navigation/bottom-tabs` haengt nur mittelbar ueber expo-router im
// Baum und laesst sich aus diesem Paket nicht aufloesen. Die Form, die
// expo-router an `tabBar` uebergibt, steht deshalb hier -- absichtlich locker
// gehalten, damit sie nicht bricht, wenn die Navigation weitere Felder
// mitschickt.
interface TabRoute {
  key: string;
  name: string;
  params?: object | undefined;
}

interface TabLeisteProps {
  state: { index: number; routes: TabRoute[] };
  descriptors: Record<string, { options: TabOptionen }>;
  navigation: {
    emit: (ereignis: any) => any;
    navigate: (...args: any[]) => void;
  };
}

interface TabOptionen {
  title?: string | undefined;
  tabBarLabel?: unknown;
  tabBarAccessibilityLabel?: string | undefined;
  tabBarIcon?: ((props: { color: string; focused: boolean; size: number }) => React.ReactNode) | undefined;
}

/**
 * Platz, den ein Bildschirm unten freilassen muss, damit sein letztes Element
 * nicht unter der schwebenden Leiste verschwindet. Der Sicherheitsabstand des
 * Geraets kommt beim Verwenden dazu.
 *
 * Nur die Web-Leiste schwebt ueber dem Inhalt. Die nativen Tab-Leisten auf
 * iOS/Android reservieren ihren Platz selbst — dort ist kein zusaetzlicher
 * Abstand noetig, sonst entsteht unten eine leere Flaeche.
 */
export const LEISTE_PLATZ = Platform.OS === "web" ? HOEHE + 24 : 0;

/** Kleinst- und groesstmoegliche Beschriftungsgroesse in der Leiste. */
const MIN_LABEL_GROESSE = 7.5;
const MAX_LABEL_GROESSE = 10;
// Gemessene mittlere Zeichenbreite von Inter_600SemiBold (0.57-0.61em je
// Zeichen) plus Puffer: schmal, damit lange Labels wie "Abwesenheit" auf
// schmalen Geraeten nicht umkippen. adjustsFontSizeToFit schrumpft nur auf
// iOS; hier rechnet jede Plattform selbst.
const ZEICHENBREITE = 0.63;

/**
 * Schriftgroesse, bei der das Label in die Tab-Breite passt. Genau genug,
 * weil die Pille einen Puffer hat; bei sehr schmalen Geraeten wird auf
 * MIN_LABEL_GROESSE geklemmt statt das Label zu verstecken.
 */
function passendeGroesse(label: string, breite: number): number {
  if (!label || breite <= 0) return MAX_LABEL_GROESSE;
  const groesse = breite / (label.length * ZEICHENBREITE);
  return Math.min(MAX_LABEL_GROESSE, Math.max(MIN_LABEL_GROESSE, groesse));
}

/**
 * Schwebende Leiste aus Glas statt der durchgehenden Leiste am unteren Rand —
 * nur noch das Web nutzt sie; iOS/Android bekommen die echte native
 * Tab-Leiste (siehe app/(tabs)/_layout.tsx).
 *
 * Drei Schichten machen das Material glaessig statt matt: der Weichzeichner
 * (im Web blur mit Saettigung), die helle Oberkante, auf die das Licht faellt,
 * und der diagonale Specular-Schein.
 */
export function GlasTabLeiste({
  state,
  descriptors,
  navigation,
  theme,
}: TabLeisteProps & { theme: ThemeColors }) {
  const insets = useSafeAreaInsets();
  const { width: fensterBreite } = useWindowDimensions();
  const dunkel = istDunklesThema(theme.background);
  // Textbreite pro Tab: Fenster minus Seitenraender und Pille-Innenabstand,
  // geteilt durch die Tabs, minus Feld-Padding. 2px Extra-Puffer: schon ein
  // Pixel Ueberlauf schaltet die Ellipse ein.
  const textBreiteProTab =
    (fensterBreite - SEITENRAND * 2 - 6) / Math.max(state.routes.length, 1) - 4 - 2;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.rahmen, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <Glasflaeche
        theme={theme}
        dunkel={dunkel}
        radius={HOEHE / 2}
        intensity={dunkel ? 70 : 60}
        style={styles.hauptPille}
        innerStyle={styles.pilleInnen}
      >
        {state.routes.map((route) => (
          <Feld
            key={route.key}
            route={route}
            aktiv={state.routes[state.index]?.key === route.key}
            descriptors={descriptors}
            navigation={navigation}
            theme={theme}
            textBreite={textBreiteProTab}
          />
        ))}
      </Glasflaeche>
    </View>
  );
}

function Glasflaeche({
  theme,
  dunkel,
  radius,
  intensity,
  style,
  innerStyle,
  children,
}: {
  theme: ThemeColors;
  dunkel: boolean;
  radius: number;
  /** Blur-Intensitaet der BlurView; die groessere Pille liest dicker als der Knopf. */
  intensity: number;
  style?: any;
  /** Stil der inneren, materialbeschneidenden Schicht (z. B. Zeilenrichtung). */
  innerStyle?: any;
  children: React.ReactNode;
}) {
  const nativ = Platform.OS === "ios" && nativeGlassAvailable;
  const weichzeichner = !nativ && (Platform.OS === "ios" || Platform.OS === "web");

  // Zwei Schichten: aussen traegt die Flaeche den Schatten, innen wird das
  // Material an den Ecken beschnitten. Haette die aeussere Schicht overflow
  // hidden, kaemme auf iOS/Android kein Schatten mehr heraus (masksToBounds
  // kappt ihn an allen vier Kanten) — die Leiste wuerde flach und an den
  // Raendern abgeschnitten wirken.
  return (
    <View
      style={[
        styles.schatten,
        {
          borderRadius: radius,
          shadowColor: dunkel ? "#000" : theme.tabBarBorder,
        },
        style,
      ]}
    >
      <View
        style={[
          styles.glas,
          {
            borderRadius: radius,
            // Alles aus dem Thema, nichts fest verdrahtet: sonst haengt ueber
            // jedem Thema dieselbe weisse Leiste.
            borderColor: theme.tabBarBorder,
            // Licht faellt von oben auf das Material: die Oberkante ist heller
            // als der Rest der Kante.
            borderTopColor: dunkel ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.55)",
            // Ohne Weichzeichner traegt die Farbe allein und muss deutlich
            // dichter sein, sonst wird die Leiste vor hellem Inhalt unlesbar.
            backgroundColor: weichzeichner || nativ ? "transparent" : withAlpha(theme.card, 0.86),
          },
          innerStyle,
        ]}
      >
      {nativ && (
        <LiquidGlassView
          cornerRadius={radius}
          dark={dunkel}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      )}

      {weichzeichner && (
        <>
          {Platform.OS === "web" ? (
            // Web: ein Durchgang mit Saettigung statt BlurView -- der
            // Saettigungsschub gehoert zum Glass-Look, die native BlurView auf
            // iOS bringt ihn von selbst mit. 200% wie bei Apples Material,
            // damit der Untergrund farblich durchschlaegt statt grau zu werden.
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { borderRadius: radius, backdropFilter: "blur(24px) saturate(200%)" },
              ] as any}
            />
          ) : (
            <BlurView
              intensity={intensity}
              tint={dunkel ? "dark" : "light"}
              style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
              pointerEvents="none"
            />
          )}
          {/* Der Farbton liegt ueber dem Weichzeichner, nicht darunter. Als
              Hintergrund der Elternflaeche wuerde ihn die BlurView verdecken,
              die den Untergrund neu zeichnet -- die Leiste saehe in jedem
              Thema gleich aus. */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: radius, backgroundColor: withAlpha(theme.card, 0.5) },
            ]}
          />
        </>
      )}

      {/* Ueber dem nativen Glas nur eine leichte Toenung, damit das
          Themengruen oder -blau durchscheint; Kanten und Glanz bringt der
          Glass-Effekt selbst mit. */}
      {nativ && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: radius, backgroundColor: withAlpha(theme.card, 0.35) },
          ]}
        />
      )}

      {/* Diagonaler heller Verlauf: der Specular-Schein, der das Material als
          Glas lesbar macht statt als matte Scheibe. Ueber dem nativen Glas
          bleibt er aus -- der Glass-Effekt bringt seinen eigenen Glanz mit. */}
      {!nativ && (
        <LinearGradient
          colors={
            dunkel
              ? ["rgba(255,255,255,0.10)", "rgba(255,255,255,0.02)", "rgba(255,255,255,0)"]
              : ["rgba(255,255,255,0.20)", "rgba(255,255,255,0.05)", "rgba(255,255,255,0)"]
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 0.7, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
        />
      )}

      {children}
      </View>
    </View>
  );
}

function Feld({
  route,
  aktiv,
  descriptors,
  navigation,
  theme,
  textBreite = 60,
}: {
  route: TabRoute;
  aktiv: boolean;
  descriptors: TabLeisteProps["descriptors"];
  navigation: TabLeisteProps["navigation"];
  theme: ThemeColors;
  textBreite?: number;
}) {
  const { options } = descriptors[route.key]!;
  const druck = useSharedValue(0);
  const hebung = useSharedValue(aktiv ? 1 : 0);
  const reduziert = useReducedMotion();

  React.useEffect(() => {
    // Bei Reduced Motion bleibt das Symbol stehen -- die Hebung ist reine
    // Deko und traegt nichts bei, was ein statischer Zustand nicht kann.
    if (reduziert) {
      hebung.value = 0;
      return;
    }
    hebung.value = withSpring(aktiv ? 1 : 0, { damping: 16, stiffness: 220 });
  }, [aktiv, reduziert]);

  const stil = useAnimatedStyle(() => ({
    transform: [
      { scale: 1 - druck.value * 0.12 },
      // Das aktive Symbol steigt leicht an, wie in der Vorlage beim Zeiger.
      // Auf dem Telefon gibt es kein Ueberfahren, also traegt es hier den
      // aktiven Zustand statt einer Beruehrungsvorschau.
      { translateY: -hebung.value * 2 },
    ],
  }));

  const pilleStil = useAnimatedStyle(() => ({
    opacity: hebung.value,
    transform: [{ scale: 0.92 + hebung.value * 0.08 }],
  }));

  function beiDruck() {
    const ereignis = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (!aktiv && !ereignis.defaultPrevented) {
      navigation.navigate(route.name, route.params);
    }
  }

  const farbe = aktiv ? theme.tabBarActive : theme.tabBarInactive;
  const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title;
  const labelGroesse = passendeGroesse(label ?? "", textBreite);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={aktiv ? { selected: true } : {}}
      accessibilityLabel={options.tabBarAccessibilityLabel ?? options.title}
      onPress={beiDruck}
      onPressIn={() => (druck.value = withTiming(1, { duration: 90 }))}
      onPressOut={() => (druck.value = withTiming(0, { duration: 140 }))}
      style={styles.feld}
    >
      {/* Die aktive Pille liegt als Hintergrund unter Icon und Label.
          Waere sie deren Eltern, wuerden inaktive Tabs unsichtbar, weil die
          Pille mit Opacity 0 ausblendet. */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.aktivePille, { backgroundColor: `${theme.tabBarActive}22` }, pilleStil]}
      />
      <Animated.View style={[styles.inhalt, stil]}>
        {options.tabBarIcon?.({ color: farbe, focused: aktiv, size: 22 })}
      </Animated.View>
      {label && (
        <Animated.Text
          style={[styles.label, styles.inhalt, { color: farbe, fontSize: labelGroesse }]}
          numberOfLines={1}
        >
          {label}
        </Animated.Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Absolut gesetzt und ohne eigene Flaeche: die Leiste liegt ueber dem Inhalt,
  // der ungehindert darunter durchlaeuft. Damit sie das letzte Element einer
  // Liste nicht verdeckt, gibt der Navigator jedem Bildschirm unten den Platz
  // aus LEISTE_PLATZ mit -- siehe app/(tabs)/_layout.tsx.
  rahmen: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SEITENRAND,
    flexDirection: "row",
    alignItems: "center",
  },
  // Schatten traegt die aeussere Schicht, damit overflow:hidden der inneren
  // (Material-Beschneidung) ihn nicht kappt. Sonst wirkt die schwebende
  // Leiste flach und oben/unten abgeschnitten.
  schatten: {
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 10,
  },
  glas: {
    flex: 1,
    alignSelf: "stretch",
    borderWidth: 1,
    overflow: "hidden",
  },
  hauptPille: {
    flex: 1,
    height: HOEHE,
  },
  // Die Zeilenrichtung lebt in der inneren Schicht, damit die Materialflaeche
  // (die darunter liegt) trotzdem die volle Pille fuellt.
  pilleInnen: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  feld: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    height: HOEHE - 6,
    paddingHorizontal: 2,
    // Ueber Weichzeichner, Toenung und Schein. Ohne feste Reihenfolge malt
    // WebKit die Glasschichten teils ueber Symbol und Beschriftung; sichtbar
    // wird der Tab dann erst, wenn ihn eine Beruehrung neu zeichnen laesst.
    zIndex: 1,
  },
  // Die aktive Pille liegt als Hintergrund unter Icon und Label und nimmt
  // die volle Feldbreite: So sitzt sie bei kurzen Labels wie "News" genauso
  // sauber wie bei langen wie "Abwesenheit". Icon und Label bleiben immer
  // sichtbar; nur die Pille blendet bei inaktiven Tabs aus.
  aktivePille: {
    borderRadius: 18,
  },
  /** Symbol und Beschriftung liegen ueber der aktiven Pille, nicht darunter. */
  inhalt: {
    zIndex: 1,
  },
  label: {
    maxWidth: "100%",
    fontSize: 10,
    lineHeight: 12,
    // Etwas Luft zwischen Symbol und Beschriftung -- ohne Abstand sitzen sie
    // aufeinander und die Leiste wirkt auf kleinem Raum gedraengt.
    marginTop: 2,
    fontFamily: "Inter_600SemiBold",
  },
});
