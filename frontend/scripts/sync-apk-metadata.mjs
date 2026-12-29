#!/usr/bin/env node
import { execSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, "..");
const APK_PATH = path.join(FRONTEND_DIR, "public", "downloads", "EcoShare-AI.apk");
const OUT_PATH = path.join(FRONTEND_DIR, "src", "shared", "constants", "apkMetadata.generated.json");

const ANDROID_API_VERSION_MAP = {
  24: "Android 7.0",
  25: "Android 7.1",
  26: "Android 8.0",
  27: "Android 8.1",
  28: "Android 9",
  29: "Android 10",
  30: "Android 11",
  31: "Android 12",
  32: "Android 12L",
  33: "Android 13",
  34: "Android 14",
  35: "Android 15",
  36: "Android 16",
  37: "Android 17",
};

function readZipEntries(apkBuffer) {
  let eocdOffset = -1;
  const searchStart = Math.max(0, apkBuffer.length - 65557);
  for (let i = apkBuffer.length - 22; i >= searchStart; i--) {
    if (apkBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Invalid APK: ZIP End of Central Directory record not found.");
  }

  const cdSize = apkBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = apkBuffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  let pos = cdOffset;
  while (pos < cdOffset + cdSize) {
    if (apkBuffer.readUInt32LE(pos) !== 0x02014b50) break;
    const compMethod = apkBuffer.readUInt16LE(pos + 10);
    const compSize = apkBuffer.readUInt32LE(pos + 20);
    const nameLen = apkBuffer.readUInt16LE(pos + 28);
    const extraLen = apkBuffer.readUInt16LE(pos + 30);
    const commentLen = apkBuffer.readUInt16LE(pos + 32);
    const lfhOffset = apkBuffer.readUInt32LE(pos + 42);
    const name = apkBuffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    entries.set(name, { compMethod, compSize, lfhOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function readZipEntryBuffer(apkBuffer, entry) {
  const lNameLen = apkBuffer.readUInt16LE(entry.lfhOffset + 26);
  const lExtraLen = apkBuffer.readUInt16LE(entry.lfhOffset + 28);
  const dataOffset = entry.lfhOffset + 30 + lNameLen + lExtraLen;
  const raw = apkBuffer.subarray(dataOffset, dataOffset + entry.compSize);
  if (entry.compMethod === 0) return raw;
  if (entry.compMethod === 8) return zlib.inflateRawSync(raw);
  throw new Error(`Unsupported ZIP compression method ${entry.compMethod}`);
}

function parseBinaryAndroidManifest(manifestBuf) {
  if (manifestBuf.readUInt16LE(0) !== 0x0003) {
    throw new Error("Invalid binary AndroidManifest.xml header.");
  }

  let off = 8;
  const strings = [];
  const parsed = {
    applicationId: null,
    versionCode: null,
    versionName: null,
    minSdkVersion: null,
    targetSdkVersion: null,
    debuggable: false,
  };

  while (off + 8 <= manifestBuf.length) {
    const chunkType = manifestBuf.readUInt16LE(off);
    const chunkHeaderSize = manifestBuf.readUInt16LE(off + 2);
    const chunkSize = manifestBuf.readUInt32LE(off + 4);
    if (chunkSize < 8) break;

    if (chunkType === 0x0001) {
      const strCount = manifestBuf.readUInt32LE(off + 8);
      const flags = manifestBuf.readUInt32LE(off + 16);
      const strStart = off + manifestBuf.readUInt32LE(off + 20);
      const isUtf8 = (flags & 0x100) !== 0;

      for (let i = 0; i < strCount; i++) {
        let so = strStart + manifestBuf.readUInt32LE(off + chunkHeaderSize + i * 4);
        if (isUtf8) {
          let charLen = manifestBuf[so++];
          if (charLen & 0x80) charLen = ((charLen & 0x7f) << 8) | manifestBuf[so++];
          let byteLen = manifestBuf[so++];
          if (byteLen & 0x80) byteLen = ((byteLen & 0x7f) << 8) | manifestBuf[so++];
          void charLen;
          strings.push(manifestBuf.subarray(so, so + byteLen).toString("utf8"));
        } else {
          let len = manifestBuf.readUInt16LE(so);
          so += 2;
          if (len & 0x8000) {
            len = ((len & 0x7fff) << 16) | manifestBuf.readUInt16LE(so);
            so += 2;
          }
          strings.push(manifestBuf.subarray(so, so + len * 2).toString("utf16le"));
        }
      }
    } else if (chunkType === 0x0102) {
      const tag = strings[manifestBuf.readUInt32LE(off + 20)];
      const attrStart = manifestBuf.readUInt16LE(off + 24);
      const attrSize = manifestBuf.readUInt16LE(off + 26);
      const attrCount = manifestBuf.readUInt16LE(off + 28);

      if (tag === "manifest" || tag === "uses-sdk" || tag === "application") {
        const attrs = {};
        for (let i = 0; i < attrCount; i++) {
          const ao = off + chunkHeaderSize + attrStart + i * attrSize;
          const attrName = strings[manifestBuf.readUInt32LE(ao + 4)];
          const valType = manifestBuf[ao + 15];
          const valData = manifestBuf.readInt32LE(ao + 16);
          attrs[attrName] = valType === 3 ? strings[valData] : valData;
        }
        if (tag === "manifest") {
          parsed.applicationId = attrs.package ?? parsed.applicationId;
          parsed.versionCode =
            typeof attrs.versionCode === "number" ? attrs.versionCode : parsed.versionCode;
          parsed.versionName =
            attrs.versionName != null ? String(attrs.versionName) : parsed.versionName;
        } else if (tag === "uses-sdk") {
          parsed.minSdkVersion =
            typeof attrs.minSdkVersion === "number" ? attrs.minSdkVersion : parsed.minSdkVersion;
          parsed.targetSdkVersion =
            typeof attrs.targetSdkVersion === "number"
              ? attrs.targetSdkVersion
              : parsed.targetSdkVersion;
        } else if (tag === "application") {
          parsed.debuggable = Boolean(attrs.debuggable && attrs.debuggable !== 0);
        }
      }
    }

    off += chunkSize;
  }

  return parsed;
}

function inspectApkSigningBlock(apkBuffer) {
  const magic = Buffer.from("APK Sig Block 42", "ascii");
  const magicOff = apkBuffer.lastIndexOf(magic);
  if (magicOff < 8) {
    return {
      schemes: [],
      signerSubject: null,
      certSha256: null,
    };
  }

  const tailSize = Number(apkBuffer.readBigUInt64LE(magicOff - 8));
  const startOff = magicOff + 16 - tailSize - 8;
  if (startOff < 0 || startOff + 8 > apkBuffer.length) {
    return { schemes: [], signerSubject: null, certSha256: null };
  }

  const headSize = Number(apkBuffer.readBigUInt64LE(startOff));
  if (headSize !== tailSize) {
    return { schemes: [], signerSubject: null, certSha256: null };
  }

  const schemes = [];
  let signerSubject = null;
  let certSha256 = null;
  let p = startOff + 8;

  while (p + 12 <= magicOff - 8) {
    const pairLen = Number(apkBuffer.readBigUInt64LE(p));
    p += 8;
    const id = apkBuffer.readUInt32LE(p);

    if (id === 0x7109871a || id === 0xf05368c0) {
      schemes.push(id === 0x7109871a ? "v2" : "v3");
      if (!signerSubject) {
        let q = p + 4;
        const _signersLen = apkBuffer.readUInt32LE(q);
        q += 4;
        const _signerLen = apkBuffer.readUInt32LE(q);
        q += 4;
        const _signedDataLen = apkBuffer.readUInt32LE(q);
        q += 4;
        void _signersLen;
        void _signerLen;
        void _signedDataLen;
        const digestsLen = apkBuffer.readUInt32LE(q);
        q += 4 + digestsLen;
        const certsLen = apkBuffer.readUInt32LE(q);
        q += 4;
        if (certsLen >= 4) {
          const certLen = apkBuffer.readUInt32LE(q);
          q += 4;
          const certDer = apkBuffer.subarray(q, q + certLen);
          const x509 = new crypto.X509Certificate(certDer);
          signerSubject = x509.subject.replace(/\r?\n/g, ", ").trim();
          certSha256 = x509.fingerprint256.replace(/:/g, "").toLowerCase();
        }
      }
    }
    p += pairLen;
  }

  return { schemes, signerSubject, certSha256 };
}

function resolveReleaseDate(apkPath) {
  try {
    const relPath = path.relative(FRONTEND_DIR, apkPath).replace(/\\/g, "/");
    const dirtyStatus = execSync(`git status --porcelain -- "${relPath}"`, {
      cwd: FRONTEND_DIR,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString("utf8")
      .trim();
    if (!dirtyStatus) {
      const gitDate = execSync(`git log -1 --format=%cs -- "${relPath}"`, {
        cwd: FRONTEND_DIR,
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString("utf8")
        .trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(gitDate)) {
        return gitDate;
      }
    }
  } catch {
    // Fallback to file mtime if git metadata is unavailable
  }
  return fs.statSync(apkPath).mtime.toISOString().slice(0, 10);
}

function generateApkMetadata() {
  if (!fs.existsSync(APK_PATH)) {
    throw new Error(`APK file not found at ${APK_PATH}`);
  }

  const apkBuffer = fs.readFileSync(APK_PATH);
  const sha256 = crypto.createHash("sha256").update(apkBuffer).digest("hex");
  const sizeBytes = apkBuffer.length;
  const sizeMb = `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;

  const entries = readZipEntries(apkBuffer);
  const manifestEntry = entries.get("AndroidManifest.xml");
  if (!manifestEntry) {
    throw new Error("AndroidManifest.xml not found inside APK.");
  }

  const manifestBuf = readZipEntryBuffer(apkBuffer, manifestEntry);
  const manifest = parseBinaryAndroidManifest(manifestBuf);
  const signing = inspectApkSigningBlock(apkBuffer);
  const releaseDate = resolveReleaseDate(APK_PATH);

  const minSdk = manifest.minSdkVersion ?? 26;
  const targetSdk = manifest.targetSdkVersion ?? 37;
  const minOsName = ANDROID_API_VERSION_MAP[minSdk] || `Android API ${minSdk}`;
  const isSigned = Boolean(signing.schemes.length > 0 && signing.certSha256);
  const isDebugCertificate = Boolean(
    signing.signerSubject && /CN\s*=\s*Android Debug/i.test(signing.signerSubject)
  );
  const isDebugBuild = Boolean(manifest.debuggable || isDebugCertificate);
  const requireVerifiedRelease = process.argv.includes("--verify-release");

  if (requireVerifiedRelease && (!isSigned || isDebugBuild)) {
    throw new Error(
      `APK at ${APK_PATH} is not a valid release-signed build (signed=${isSigned}, debuggable=${manifest.debuggable}, debugCert=${isDebugCertificate}).`
    );
  }

  const releaseStatus = !isSigned
    ? "UNSIGNED_INVALID"
    : isDebugBuild
      ? "QA_DEBUG"
      : "VERIFIED_RELEASE";
  const releaseStatusLabel = !isSigned
    ? "Unsigned Build (Do Not Distribute)"
    : isDebugBuild
      ? "QA / Internal Testing Build (Debug-Signed)"
      : "Verified Release-Signed Build";
  const releaseStatusNote = !isSigned
    ? "This APK carries no v2/v3 release signature and cannot be installed."
    : isDebugBuild
      ? "Signed with an Android debug certificate for QA testing. Not a Google Play or production release APK."
      : "Signed with private production release certificate (non-debuggable).";

  const metadata = {
    canonicalDownloadUrl: "https://eco-share-ai.vercel.app/download",
    canonicalWebAppUrl: "https://eco-share-ai.vercel.app",
    fileName: path.basename(APK_PATH),
    downloadPath: `/downloads/${path.basename(APK_PATH)}`,
    sizeBytes,
    sizeLabel: sizeMb,
    sha256,
    applicationId: manifest.applicationId || "com.ecoshare.ai",
    versionName: manifest.versionName || "1.0",
    versionCode: manifest.versionCode ?? 1,
    minSdkVersion: minSdk,
    targetSdkVersion: targetSdk,
    minOsLabel: `${minOsName}+ (API ${minSdk}+)`,
    debuggable: manifest.debuggable,
    signingSchemes: signing.schemes,
    signerSubject: signing.signerSubject || "Unknown",
    certSha256: signing.certSha256,
    isDebugSigned: Boolean(isDebugBuild || !isSigned),
    releaseStatus,
    releaseStatusLabel,
    releaseStatusNote,
    releaseDate,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, `${JSON.stringify(metadata, null, 2)}\n`, "utf8");
  console.log(
    `[apk:metadata] Synced ${metadata.fileName} (${metadata.versionName} code=${metadata.versionCode}, minSdk=${metadata.minSdkVersion}, status=${metadata.releaseStatus}, sha256=${metadata.sha256.slice(0, 12)}...)`
  );
}

generateApkMetadata();
