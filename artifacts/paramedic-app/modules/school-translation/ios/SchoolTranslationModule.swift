import ExpoModulesCore
import Translation

public class SchoolTranslationModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SchoolTranslation")

    AsyncFunction("translate") { (value: String) async throws -> String in
      guard #available(iOS 26.0, *) else {
        throw NSError(domain: "SchoolTranslation", code: 1, userInfo: [NSLocalizedDescriptionKey: "Requires iOS 26 or later"])
      }

      let german = Locale.Language(identifier: "de")
      let english = Locale.Language(identifier: "en")
      let availability = LanguageAvailability()
      guard await availability.status(from: german, to: english) == .installed else {
        throw NSError(domain: "SchoolTranslation", code: 2, userInfo: [NSLocalizedDescriptionKey: "German and English translation languages must be installed on this device"])
      }

      let session = TranslationSession(installedSource: german, target: english)
      return try await session.translate(value).targetText
    }
  }
}
