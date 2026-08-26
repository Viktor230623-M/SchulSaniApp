import ExpoModulesCore

public class LiquidGlassModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LiquidGlass")

    View(LiquidGlassView.self) {
      Prop("cornerRadius") { (view: LiquidGlassView, value: Double) in
        view.cornerRadius = value
      }
      Prop("dark") { (view: LiquidGlassView, value: Bool) in
        view.dark = value
      }
    }
  }
}
