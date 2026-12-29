import apkMetadataJson from "./apkMetadata.generated.json";

export interface ApkMetadata {
  canonicalDownloadUrl: string;
  canonicalWebAppUrl: string;
  fileName: string;
  downloadPath: string;
  sizeBytes: number;
  sizeLabel: string;
  sha256: string;
  applicationId: string;
  versionName: string;
  versionCode: number;
  minSdkVersion: number;
  targetSdkVersion: number;
  minOsLabel: string;
  debuggable: boolean;
  signingSchemes: string[];
  signerSubject: string;
  certSha256: string | null;
  isDebugSigned: boolean;
  releaseStatus: "QA_DEBUG" | "VERIFIED_RELEASE" | string;
  releaseStatusLabel: string;
  releaseStatusNote: string;
  releaseDate: string;
}

export const ANDROID_APK_METADATA: ApkMetadata = apkMetadataJson;

export const CANONICAL_ANDROID_DOWNLOAD_URL = ANDROID_APK_METADATA.canonicalDownloadUrl;
export const CANONICAL_WEB_APP_URL = ANDROID_APK_METADATA.canonicalWebAppUrl;

export const ANDROID_APK_URL = (() => {
  const configured = (import.meta.env.VITE_ANDROID_APK_URL as string | undefined)?.trim();
  if (configured && !/localhost|127\.0\.0\.1/i.test(configured)) {
    return configured;
  }
  return ANDROID_APK_METADATA.downloadPath;
})();

export const ANDROID_APK_FILENAME = ANDROID_APK_METADATA.fileName;
export const ANDROID_APK_VERSION = `v${ANDROID_APK_METADATA.versionName} (Code ${ANDROID_APK_METADATA.versionCode})`;
export const ANDROID_APK_RELEASE_DATE = ANDROID_APK_METADATA.releaseDate;
export const ANDROID_APK_MIN_OS = ANDROID_APK_METADATA.minOsLabel;
export const ANDROID_APK_SIZE_LABEL = ANDROID_APK_METADATA.sizeLabel;
export const ANDROID_APK_SIZE_BYTES = `${ANDROID_APK_METADATA.sizeBytes.toLocaleString("en-US")} bytes`;
export const ANDROID_APK_SHA256 = ANDROID_APK_METADATA.sha256;
export const ANDROID_APK_SIGNING_LABEL = ANDROID_APK_METADATA.releaseStatusLabel;
export const ANDROID_APP_PACKAGE = ANDROID_APK_METADATA.applicationId;
export const PROJECT_SUPPORT_URL = "https://github.com/DINESH0822/EcoShare-AI/issues";
