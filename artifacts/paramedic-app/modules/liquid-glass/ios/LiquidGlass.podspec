Pod::Spec.new do |s|
  s.name         = "LiquidGlass"
  s.version      = "0.1.0"
  s.summary      = "Echtes iOS-Liquid-Glass fuer die schwebende Tableiste"
  s.description  = "SwiftUI-Flaeche mit .glassEffect() (iOS 26) bzw. .ultraThinMaterial, exponiert als Expo-View."
  s.license      = "UNLICENSED"
  s.author       = "SchulSaniApp"
  s.homepage     = "https://sani.avo-network.com"
  s.platforms    = { :ios => "15.1" }
  s.source       = { :git => "" }
  s.source_files = "**/*.{h,m,mm,swift}"
  s.swift_version = "5.0"
  s.dependency    "ExpoModulesCore"
  s.requires_arc  = true
end
