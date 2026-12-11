import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Building2, ExternalLink, FileText, LogOut, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { ConfirmDialog } from "../../../components/common/ConfirmDialog";
import { FormInput, FormSelect } from "../../../components/common/FormControls";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { StatusBadge, VerificationBadge } from "../../../components/common/StatusBadges";
import { AccountSettingsPanel } from "../../../components/dashboard/AccountSettingsPanel";
import { LocationPicker } from "../../../components/LocationPicker";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { ngoService, resolveUploadedAssetUrl } from "../../../services/stakeholderService";
import type { NGOVerificationStatus, NGOVerificationStatusData, StoredFileRef } from "../../../types/phase2";
import { MobileAppShell } from "../../layouts/MobileAppShell";

const REG_TYPE_OPTIONS = [
  { value: "", label: "Select registration type" },
  { value: "TRUST", label: "Public Charitable Trust" },
  { value: "SOCIETY", label: "Registered Society" },
  { value: "SECTION_8", label: "Section 8 Non-Profit Company" },
  { value: "CHARITABLE_COMPANY", label: "Charitable Organization" },
  { value: "OTHER", label: "Other Registered Body" },
];

export function MobileNGOProfile({
  initialTab = "org",
}: {
  initialTab?: "org" | "verification" | "account";
}) {
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"org" | "verification" | "account">(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [verificationStatus, setVerificationStatus] = useState<NGOVerificationStatus>("PENDING");
  const [verifData, setVerifData] = useState<NGOVerificationStatusData | null>(null);
  const [organizationName, setOrganizationName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [registrationType, setRegistrationType] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [dailyCapacityMeals, setDailyCapacityMeals] = useState("0");
  const [documents, setDocuments] = useState<StoredFileRef[]>([]);
  const [docToDelete, setDocToDelete] = useState<StoredFileRef | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  const applyProfile = (p: Awaited<ReturnType<typeof ngoService.getProfile>>["profile"]) => {
    setVerificationStatus(p.verification_status);
    setOrganizationName(p.organization_name ?? "");
    setRegistrationNumber(p.registration_number ?? "");
    setRegistrationType(p.registration_type ?? "");
    setContactPerson(p.contact_person ?? "");
    setPhoneNumber(p.phone_number ?? "");
    setAddress(p.address ?? "");
    setCity(p.city ?? "");
    setStateName(p.state ?? "");
    setPinCode(p.pin_code ?? "");
    setLatitude(p.latitude !== null && p.latitude !== undefined ? String(p.latitude) : "");
    setLongitude(p.longitude !== null && p.longitude !== undefined ? String(p.longitude) : "");
    setDailyCapacityMeals(String(p.daily_capacity_meals ?? 0));
    setDocuments(p.supporting_documents ?? []);
  };

  useEffect(() => {
    let active = true;
    Promise.all([ngoService.getProfile(), ngoService.getVerificationStatus().catch(() => null)])
      .then(([{ profile }, verif]) => {
        if (!active) return;
        applyProfile(profile);
        setVerifData(verif);
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { profile } = await ngoService.updateProfile({
        organization_name: organizationName.trim(),
        registration_number: registrationNumber.trim() || null,
        registration_type: registrationType,
        contact_person: contactPerson.trim(),
        phone_number: phoneNumber.trim() || null,
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pin_code: pinCode.trim(),
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        daily_capacity_meals: Number(dailyCapacityMeals) || 0,
      });
      applyProfile(profile);
      await refreshUser();
      showToast("NGO profile saved.", "success");
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const { profile } = await ngoService.uploadDocument(file);
      applyProfile(profile);
      showToast("Document uploaded.", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setUploadingDoc(false);
      e.target.value = "";
    }
  };

  const confirmDeleteDoc = async () => {
    if (!docToDelete) return;
    setDeletingDoc(true);
    try {
      const { profile } = await ngoService.deleteDocument(docToDelete.id);
      applyProfile(profile);
      setDocToDelete(null);
      showToast("Document removed.", "info");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setDeletingDoc(false);
    }
  };

  return (
    <MobileAppShell title="NGO Profile" subtitle={user?.email}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white p-1.5 shadow-2xs">
          <button
            type="button"
            onClick={() => setTab("org")}
            className={`touch-target rounded-xl py-2 text-xs font-bold ${
              tab === "org" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
            }`}
          >
            Organization
          </button>
          <button
            type="button"
            onClick={() => setTab("verification")}
            className={`touch-target rounded-xl py-2 text-xs font-bold ${
              tab === "verification" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
            }`}
          >
            Verification
          </button>
          <button
            type="button"
            onClick={() => setTab("account")}
            className={`touch-target rounded-xl py-2 text-xs font-bold ${
              tab === "account" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
            }`}
          >
            Account
          </button>
        </div>

        {tab === "account" ? (
          <AccountSettingsPanel />
        ) : loading ? (
          <LoadingSpinner label="Loading NGO details..." />
        ) : tab === "verification" ? (
          <div className="space-y-4">
            <section className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#16865B]" />
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  {verifData?.organization_name || organizationName}
                </h2>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <VerificationBadge status={verifData?.verification_status ?? verificationStatus} />
                {verifData && <StatusBadge status={verifData.account_status} />}
              </div>
              {verifData?.rejection_reason && (
                <p className="mt-2 text-xs text-[#D94F4F]">
                  Rejection Reason: {verifData.rejection_reason}
                </p>
              )}
            </section>

            <section className="space-y-3 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#17251D]">
                  Supporting Documents
                </h3>
                <label className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#E2F3EA] px-3 py-2 text-xs font-bold text-[#0F3828]">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingDoc ? "..." : "Upload"}
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    onChange={handleDocUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              {documents.length === 0 ? (
                <p className="text-xs text-[#66756B]">No supporting documents uploaded yet.</p>
              ) : (
                <ul className="space-y-2">
                  {documents.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between gap-2 rounded-2xl bg-[#F7FAF8] p-3 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2 font-medium text-[#17251D]">
                        <FileText className="h-4 w-4 shrink-0 text-[#16865B]" />
                        <span className="truncate">{doc.original_name}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <a
                          href={resolveUploadedAssetUrl(doc.url) ?? "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg p-2 text-[#16865B]"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setDocToDelete(doc)}
                          className="rounded-lg p-2 text-[#D94F4F]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-4">
            {error && <AlertBanner variant="error" message={error} />}
            <form
              onSubmit={handleSubmit}
              className="space-y-4 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E2F3EA] text-[#0F3828]">
                  <Building2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-sm font-bold text-[#17251D]">
                    {organizationName || "Organization"}
                  </p>
                  <VerificationBadge status={verificationStatus} />
                </div>
              </div>

              <FormInput
                label="Organization Name"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                required
              />
              <FormInput
                label="Registration Number"
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
              />
              <FormSelect
                label="Registration Type"
                value={registrationType}
                onChange={(e) => setRegistrationType(e.target.value)}
                options={REG_TYPE_OPTIONS}
              />
              <div className="grid grid-cols-2 gap-3">
                <FormInput
                  label="Contact Person"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                />
                <FormInput
                  label="Daily Meals Cap"
                  type="number"
                  min="0"
                  value={dailyCapacityMeals}
                  onChange={(e) => setDailyCapacityMeals(e.target.value)}
                />
              </div>
              <FormInput label="Phone" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
              <FormInput label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <FormInput label="City" value={city} onChange={(e) => setCity(e.target.value)} />
                <FormInput label="PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
              </div>

              <LocationPicker
                label="NGO Center Pin"
                latitude={latitude !== "" ? Number(latitude) : null}
                longitude={longitude !== "" ? Number(longitude) : null}
                onChange={(loc) => {
                  setLatitude(String(loc.latitude));
                  setLongitude(String(loc.longitude));
                  if (loc.address && !address) setAddress(loc.address);
                  if (loc.city && !city) setCity(loc.city);
                  if (loc.state && !stateName) setStateName(loc.state);
                  if (loc.pin_code && !pinCode) setPinCode(loc.pin_code);
                }}
              />

              <button
                type="submit"
                disabled={saving}
                className="touch-target w-full rounded-2xl bg-[#16865B] py-3.5 text-sm font-bold text-white"
              >
                {saving ? "Saving..." : "Save NGO Profile"}
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate("/", { replace: true });
          }}
          className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border border-[#D94F4F]/25 bg-white py-3.5 text-xs font-bold text-[#D94F4F]"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>

      <ConfirmDialog
        open={Boolean(docToDelete)}
        title="Delete Supporting Document"
        description={`Remove "${docToDelete?.original_name ?? ""}"?`}
        confirmLabel="Delete"
        tone="danger"
        isProcessing={deletingDoc}
        onConfirm={() => void confirmDeleteDoc()}
        onCancel={() => setDocToDelete(null)}
      />
    </MobileAppShell>
  );
}
