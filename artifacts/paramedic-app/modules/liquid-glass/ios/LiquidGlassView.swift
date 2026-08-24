import ExpoModulesCore
import SwiftUI
import UIKit

/**
 * Echte Liquid-Glass-Flaeche fuer die schwebende Tableiste.
 *
 * Das Material ist eine SwiftUI-View hinter einem UIHostingController, damit
 * die Beruehrung weiterhin ueber die React-Native-Kinder laeuft (die den
 * nativen View ueberlagern). Verwendet .ultraThinMaterial — das native
 * Liquid-Glass-Material von Apple ist erst in einer kuenftigen iOS-Version
 * verfuegbar und wuerde gegen das aktuelle SDK nicht kompilieren.
 *
 * Sollte das gesamte Modul nicht verfuegbar sein (Expo Go, bestimmte
 * EAS-Profile), zeichnet die JS-Seite einen transparenten Fallback aus
 * BlurView mit Farbton und Specular-Schein.
 */
public class LiquidGlassView: UIView {
  public var cornerRadius: Double = 31 {
    didSet { zeichnen() }
  }
  public var dark: Bool = false {
    didSet { zeichnen() }
  }

  private let host: UIHostingController<Glasflaeche>

  override init(frame: CGRect) {
    host = UIHostingController(rootView: Glasflaeche(ecke: 31, dunkel: false))
    super.init(frame: frame)

    host.view.translatesAutoresizingMaskIntoConstraints = false
    host.view.backgroundColor = .clear
    // Beruehrung bleibt bei den RN-Kindern ueber diesem View.
    host.view.isUserInteractionEnabled = false
    addSubview(host.view)
    NSLayoutConstraint.activate([
      host.view.leadingAnchor.constraint(equalTo: leadingAnchor),
      host.view.trailingAnchor.constraint(equalTo: trailingAnchor),
      host.view.topAnchor.constraint(equalTo: topAnchor),
      host.view.bottomAnchor.constraint(equalTo: bottomAnchor),
    ])
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) ist nicht vorgesehen")
  }

  private func zeichnen() {
    host.rootView = Glasflaeche(ecke: cornerRadius, dunkel: dark)
  }
}

private struct Glasflaeche: View {
  var ecke: Double
  var dunkel: Bool

  var body: some View {
    RoundedRectangle(cornerRadius: ecke, style: .continuous)
      .fill(.ultraThinMaterial)
      .shadow(color: .black.opacity(dunkel ? 0.35 : 0.22), radius: 20, y: 10)
      .preferredColorScheme(dunkel ? .dark : .light)
  }
}