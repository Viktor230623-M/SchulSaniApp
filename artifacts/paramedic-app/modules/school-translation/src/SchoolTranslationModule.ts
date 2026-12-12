import { NativeModule, requireOptionalNativeModule } from "expo";

export interface SchoolTranslationModule extends NativeModule {
  translate(value: string): Promise<string>;
}

export default requireOptionalNativeModule<SchoolTranslationModule>("SchoolTranslation");
