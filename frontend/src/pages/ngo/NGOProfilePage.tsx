import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Building2, ExternalLink, FileText, LogOut, Trash2, Upload } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { FormInput, FormSelect } from "../../components/common/FormControls";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { VerificationBadge } from "../../components/common/StatusBadges";
import { AccountSettingsPanel } from "../../components/dashboard/AccountSettingsPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LocationPicker } from "../../components/LocationPicker";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import {
  ngoService,
  openProtectedDocument,
  resolveUploadedAssetUrl,
} from "../../services/stakeholderService";
import { isNativeMobileApp } from "../../shared/utils/platform";
import type { NGOVerificationStatus, StoredFileRef } from "../../types/phase2";

const REG_TYPE_OPTIONS = [
  { value: "", label: "Select registration type" },
  { value: "TRUST", label: "Public Charitable Trust" },
  { value: "SOCIETY", label: "Registered Society" },
  { value: "SECTION_8", label: "Section 8 Non-Profit Company" },
  { value: "CHARITABLE_COMPANY", label: "Charitable Organization" },
  { value: "OTHER", label: "Other Registered Body" },
];

export function NGOProfilePage() {
  const { refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const nativeMobile = isNativeMobileApp();
  const [mobileTab, setMobileTab] = useState<"org" | "account">("org");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [verificationStatus, setVerificationStatus] = useState<NGOVerificationStatus>("PENDING");
  const [organizationName, setOrganizationName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [registrationType, setRegistrationType] = useState("");
  const [officialEmail, setOfficialEmail] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [description, setDescription] = useState("");
  const [areasText, setAreasText] = useState("");
  const [beneficiariesServed, setBeneficiariesServed] = useState("0");
  const [foodCategoriesText, setFoodCategoriesText] = useState("");
  const [dailyCapacityMeals, setDailyCapacityMeals] = useState("0");
  const [operatingHours, setOperatingHours] = useState("");
  const [storageFacilitiesText, setStorageFacilitiesText] = useState("");
  const [logo, setLogo] = useState<StoredFileRef | null>(null);
  const [documents, setDocuments] = useState<StoredFileRef[]>([]);
  const [docToDelete, setDocToDelete] = useState<StoredFileRef | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  const applyProfile = (profile: Awaited<ReturnType<typeof ngoService.getProfile>>["profile"]) => {
    setVerificationStatus(profile.verification_status);
    setOrganizationName(profile.organization_name ?? "");
    setRegistrationNumber(profile.registration_number ?? "");
    setRegistrationType(profile.registration_type ?? "");
    setOfficialEmail(profile.official_email ?? "");
    setContactPerson(profile.contact_person ?? "");
    setPhoneNumber(profile.phone_number ?? "");
    setAddress(profile.address ?? "");
    setCity(profile.city ?? "");
    setStateName(profile.state ?? "");
    setPinCode(profile.pin_code ?? "");
    setLatitude(profile.latitude !== null && profile.latitude !== undefined ? String(profile.latitude) : "");
    setLongitude(profile.longitude !== null && profile.longitude !== undefined ? String(profile.longitude) : "");
    setDescription(profile.description ?? "");
    setAreasText((profile.areas_of_operation ?? []).join(", "));
    setBeneficiariesServed(String(profile.beneficiaries_served ?? 0));
    setFoodCategoriesText((profile.food_categories_required ?? []).join(", "));
    setDailyCapacityMeals(String(profile.daily_capacity_meals ?? 0));
    setOperatingHours(profile.operating_hours ?? "");
    setStorageFacilitiesText((profile.storage_facilities ?? []).join(", "));
    setLogo(profile.logo ?? null);
    setDocuments(profile.supporting_documents ?? []);
  };

  useEffect(() => {
    let active = true;
    ngoService
      .getProfile()
      .then(({ profile }) => {
        if (active) applyProfile(profile);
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const { profile } = await ngoService.updateProfile({
        organization_name: organizationName.trim(),
        registration_number: registrationNumber.trim() || null,
        registration_type: registrationType,
        official_email: officialEmail.trim() || null,
        contact_person: contactPerson.trim(),
        phone_number: phoneNumber.trim() || null,
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pin_code: pinCode.trim(),
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        description: description.trim(),
        areas_of_operation: areasText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        beneficiaries_served: Number(beneficiariesServed) || 0,
        food_categories_required: foodCategoriesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        daily_capacity_meals: Number(dailyCapacityMeals) || 0,
        operating_hours: operatingHours.trim(),
        storage_facilities: storageFacilitiesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      applyProfile(profile);
      await refreshUser();
      showToast("NGO organization profile updated.", "success");
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const { profile } = await ngoService.uploadLogo(file);
      applyProfile(profile);
      await refreshUser();
      showToast("Organization logo updated.", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setUploadingLogo(false);
      event.target.value = "";
    }
  };

  const handleDocumentUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const { profile } = await ngoService.uploadDocument(file);
      applyProfile(profile);
      showToast("Registration document uploaded.", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setUploadingDoc(false);
      event.target.value = "";
    }
  };

  const confirmDeleteDocument = async () => {
    if (!docToDelete) return;
    setDeletingDoc(true);
    try {
      const { profile } = await ngoService.deleteDocument(docToDelete.id);
      applyProfile(profile);
      setDocToDelete(null);
      showToast("Supporting document removed.", "info");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setDeletingDoc(false);
    }
  };

  const logoUrl = resolveUploadedAssetUrl(logo?.url);

  return (
    <DashboardLayout
      title="NGO Organization Profile"
      subtitle="Maintain organization registration details, handling capacity, and verification documents."
    >
      {loading ? (
        <LoadingSpinner label="Loading NGO profile..." />
      ) : (
        <div className="space-y-6">
          {nativeMobile && (
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white p-1.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setMobileTab("org")}
                className={`touch-target rounded-xl py-2 text-xs font-bold ${
                  mobileTab === "org" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
                }`}
              >
                Organization
              </button>
              <button
                type="button"
                onClick={() => setMobileTab("account")}
                className={`touch-target rounded-xl py-2 text-xs font-bold ${
                  mobileTab === "account" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
                }`}
              >
                Account &amp; Security
              </button>
            </div>
          )}

          {nativeMobile && mobileTab === "account" ? (
            <AccountSettingsPanel />
          ) : (
            <>
              {error && <AlertBanner variant="error" message={error} />}

          {/* Logo & Verification Summary */}
          <section className="flex flex-col gap-4 rounded-2xl border border-[#123D2C]/10 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-center gap-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={organizationName}
                  className="h-16 w-16 shrink-0 rounded-2xl border border-[#123D2C]/15 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[#16865B]/20 bg-[#E8F5EE] text-[#16865B]">
                  <Building2 className="h-7 w-7" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-display truncate text-base font-bold text-[#17251D]">
                    {organizationName || "Organization"}
                  </p>
                  <VerificationBadge status={verificationStatus} />
                </div>
                <p className="text-xs text-[#66756B]">
                  Reg. No: {registrationNumber || "Not provided"}
                </p>
              </div>
            </div>

            <label className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-4 py-2.5 text-xs font-semibold text-[#17251D] hover:bg-[#E8F5EE] sm:w-auto">
              <Upload className="h-4 w-4 text-[#16865B]" aria-hidden="true" />
              {uploadingLogo ? "Uploading..." : "Upload Organization Logo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                disabled={uploadingLogo}
                className="sr-only"
              />
            </label>
          </section>

          {/* Organization Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl border border-[#123D2C]/10 bg-white p-5 shadow-2xs sm:p-6"
          >
            <h2 className="font-display text-base font-bold text-[#112a1f]">
              Registration &amp; Contact Information
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput
                label="NGO Name"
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
              <FormInput
                label="Official Email"
                type="email"
                value={officialEmail}
                onChange={(e) => setOfficialEmail(e.target.value)}
              />
              <FormInput
                label="Primary Contact Person"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
              />
              <FormInput
                label="Contact Phone Number"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Organization Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your mission, communities served, and redistribution focus..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <FormInput
              label="Street Address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <FormInput label="City" value={city} onChange={(e) => setCity(e.target.value)} />
              <FormInput label="State" value={stateName} onChange={(e) => setStateName(e.target.value)} />
              <FormInput label="PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput
                label="Latitude (Optional)"
                type="number"
                step="any"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
              />
              <FormInput
                label="Longitude (Optional)"
                type="number"
                step="any"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
              />
            </div>

            <LocationPicker
              label="NGO Center Location (GPS or Pin)"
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

            <h2 className="font-display border-t border-slate-100 pt-5 text-base font-bold text-[#112a1f]">
              Operations, Capacity &amp; Storage
            </h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormInput
                label="Beneficiaries Served"
                type="number"
                min="0"
                value={beneficiariesServed}
                onChange={(e) => setBeneficiariesServed(e.target.value)}
              />
              <FormInput
                label="Daily Capacity (Meals)"
                type="number"
                min="0"
                value={dailyCapacityMeals}
                onChange={(e) => setDailyCapacityMeals(e.target.value)}
              />
              <FormInput
                label="Operating Hours"
                placeholder="e.g. Mon-Sun 08:00 - 20:00"
                value={operatingHours}
                onChange={(e) => setOperatingHours(e.target.value)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormInput
                label="Areas of Operation (comma-separated)"
                placeholder="Central, East Zone"
                value={areasText}
                onChange={(e) => setAreasText(e.target.value)}
              />
              <FormInput
                label="Food Categories Required"
                placeholder="Cooked Meals, Dry Grains, Produce"
                value={foodCategoriesText}
                onChange={(e) => setFoodCategoriesText(e.target.value)}
              />
              <FormInput
                label="Storage Facilities"
                placeholder="Refrigerated, Cold Room, Dry Storage"
                value={storageFacilitiesText}
                onChange={(e) => setStorageFacilitiesText(e.target.value)}
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save Organization Profile"}
              </button>
            </div>
          </form>

          {/* Supporting Registration Documents */}
          <section className="space-y-4 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#112a1f]">
                  Supporting Registration Documents
                </h2>
                <p className="text-xs text-slate-500">
                  Upload registration certificates or tax-exemption documents (PDF, JPEG, PNG, WebP ·
                  Max 5 MB).
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {uploadingDoc ? "Uploading..." : "Upload Document"}
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={handleDocumentUpload}
                  disabled={uploadingDoc}
                  className="sr-only"
                />
              </label>
            </div>

            {documents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-[#f6fbf8] p-4 text-xs text-slate-500">
                No documents uploaded yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-[#f6fbf8]">
                {documents.map((doc) => {
                  const fileUrl = resolveUploadedAssetUrl(doc.url);
                  return (
                    <li key={doc.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <FileText className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#112a1f]">
                            {doc.original_name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {doc.content_type} · {(doc.size_bytes / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {fileUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              void openProtectedDocument(doc.url, doc.original_name).catch((err) =>
                                showToast(extractApiErrorMessage(err), "error")
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            View
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDocToDelete(doc)}
                          aria-label={`Remove ${doc.original_name}`}
                          className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
            </>
          )}

          {nativeMobile && (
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
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(docToDelete)}
        title="Remove Registration Document"
        description={`Delete "${docToDelete?.original_name ?? ""}" from your NGO verification package?`}
        confirmLabel="Remove Document"
        tone="danger"
        isProcessing={deletingDoc}
        onConfirm={() => void confirmDeleteDocument()}
        onCancel={() => setDocToDelete(null)}
      />
    </DashboardLayout>
  );
}
