# English translations for school content

## Scope

The English setting already translates interface labels. It should also offer English for German report text, mission text, and room names while preserving the original German text as the authoritative record. Translation is a display aid, never a change to the stored report or an automatic rewrite of a legal export.

## Processing boundary

Reports and missions can contain health information. The app decrypts them on the device. Use on device translation after decryption so plaintext does not go to our server or a public translation API. On iOS 18 and later, Apple's Translation framework supports this processing on the device. Before Android support, choose an equivalent on device model. LibreTranslate may be useful for synthetic demo fixtures, but even a self hosted server would receive plaintext and would change the current end to end encryption promise if used for real reports.

The iOS implementation uses a local Expo module that calls Apple's Translation framework only after the app has decrypted text. It translates mission titles, descriptions, locations and patient information, report titles and free text in the read view, and duty titles and rooms. Original German values remain visible below their English display. The app requires iOS 26 or later because the direct session initializer used by the Expo bridge requires it. German and English language models must already be installed in iOS Translate settings. When the model is missing or translation fails, the German original remains visible. Android and web continue to show the original for free text. No translated plaintext is cached on the server or stored in reports.

The local module was scaffolded with `create-expo-module` solely to connect the app to Apple's framework. It adds no runtime package dependency, has no service fee, and its Swift code is maintained in this repository. The generator uses Expo's module template and is not a continuing dependency.

## Term control

Translate structured codes and controlled labels before free text. Maintain a reviewed glossary keyed by field and context, not unrestricted word replacement. Initial entries for review:

| Context | German source | English display |
| --- | --- | --- |
| Navigation | Einsatz | Mission |
| Navigation | Bericht | Report |
| Role | Schulsanitäterin or Schulsanitäter | School first aider |
| Duty | Sanitätsdienst | First aid duty |
| Report field | Altersangabe | Reported age |
| Room code | Z02 | Z02 |
| Room name | Sanitätsraum | First aid room |

Preserve names, room codes, times, doses, measurements, and quoted statements exactly. Review medical terms with qualified school staff before adding them to the glossary. Show the German original beside or one tap away from any generated translation, mark machine generated text clearly, and fall back to German when translation is unavailable or uncertain.

## Delivery path

1. Inventory the German fields in reports, missions, and room records. Separate controlled values from free text.
2. Add stable field identifiers and a small glossary with tests for ambiguous terms and unchanged codes.
3. Add an on device translation adapter for free text, with language availability and download handling. Cache only on the device for the current account and clear on logout.
4. Check each screen with German and English content, including long text, offline mode, and legal export behavior.

References: [Apple Translation framework](https://developer.apple.com/documentation/translation), [Apple TranslationSession](https://developer.apple.com/documentation/translation/translationsession), [LibreTranslate API](https://docs.libretranslate.com/guides/api_usage/).
