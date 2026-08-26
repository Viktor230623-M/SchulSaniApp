const fs = require("node:fs");
const path = require("node:path");

const { withDangerousMod } = require("expo/config-plugins");

/**
 * Kopiert die Vector-Drawables der nativen Tab-Leiste nach
 * android/app/src/main/res/drawable/.
 *
 * NativeTabs referenziert die Android-Icons ueber `drawable="tab_news"` — die
 * XML-Dateien muessen also in den Android-Ressourcen liegen. android/ ist
 * prebuild-generiert und nicht im Repo, alles darin ist nach dem naechsten
 * `expo prebuild --clean` weg. Quelle der Wahrheit ist deshalb
 * assets/android/drawable/; dieses Plugin legt die Dateien bei jedem Prebuild
 * wieder ab.
 */
const withTabDrawables = (config) =>
  withDangerousMod(config, [
    "android",
    (cfg) => {
      const quelle = path.join(cfg.modRequest.projectRoot, "assets/android/drawable");
      const ziel = path.join(
        cfg.modRequest.platformProjectRoot,
        "app/src/main/res/drawable",
      );

      fs.mkdirSync(ziel, { recursive: true });
      for (const datei of fs.readdirSync(quelle)) {
        if (!datei.endsWith(".xml")) continue;
        fs.copyFileSync(path.join(quelle, datei), path.join(ziel, datei));
      }

      return cfg;
    },
  ]);

module.exports = withTabDrawables;
