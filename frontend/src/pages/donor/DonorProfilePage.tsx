import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { LogOut, Upload, User as UserIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { FormInput, FormSelect } from "../../components/common/FormControls";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { AccountSettingsPanel } from "../../components/dashboard/AccountSettingsPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LocationPicker } from "../../components/LocationPicker";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import {
  donorService,
  resolveUploadedAssetUrl,
  userService,
} from "../../services/stakeholderService";
import { isNativeMobileApp } from "../../shared/utils/platform";
import type { DonorType } from "../../types/phase2";

const DONOR_TYPES: Array<{ value: DonorType; label: string }> = [
  { value: "INDIVIDUAL", label: "Individual" },
  { value: "RESTAURANT", label: "Restaurant" },
  { value: "HOTEL", label: "Hotel" },
  { value: "CATERING_SERVICE", label: "Catering Service" },
  { value: "ORGANIZATION", label: "Organization" },
  { value: "OTHER", label: "Other" },
];

export function DonorProfilePage() {
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const nativeMobile = isNativeMobileApp();
  const [mobileTab, setMobileTab] = useState<"profile" | "account">("profile");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [donorType, setDonorType] = useState<DonorType>("INDIVIDUAL");
  const [organizationName, setOrganizationName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [createdAt, setCreatedAt] = useState("");

  useEffect(() => {
    let active = true;
    donorService
      .getProfile()
      .then(({ user: u, profile }) => {
        if (!active) return;
        setFullName(u.full_name);
        setPhone(u.phone);
        setDonorType(profile.donor_type ?? "INDIVIDUAL");
        setOrganizationName(profile.organization_name ?? "");
        setAddress(profile.address ?? "");
        setCity(profile.city ?? "");
        setStateName(profile.state ?? "");
        setPinCode(profile.pin_code ?? "");
        setLatitude(profile.latitude !== null && profile.latitude !== undefined ? String(profile.latitude) : "");
        setLongitude(profile.longitude !== null && profile.longitude !== undefined ? String(profile.longitude) : "");
        setCreatedAt(u.created_at);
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
      await donorService.updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        donor_type: donorType,
        organization_name: organizationName.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pin_code: pinCode.trim(),
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
      });
      await refreshUser();
      showToast("Donor profile saved.", "success");
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await userService.uploadProfileImage(file);
      await refreshUser();
      showToast("Profile image updated.", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  const avatarUrl = resolveUploadedAssetUrl(user?.profile_image?.url);

  return (
    <DashboardLayout
      title="Donor Profile"
      subtitle="Manage your contact details, pickup address, and organization information."
    >
      {loading ? (
        <LoadingSpinner label="Loading donor profile..." />
      ) : (
        <div className="space-y-6">
          {nativeMobile && (
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white p-1.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setMobileTab("profile")}
                className={`touch-target rounded-xl py-2 text-xs font-bold ${
                  mobileTab === "profile" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
                }`}
              >
                Profile Info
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

          <section className="flex flex-col gap-4 rounded-2xl border border-[#123D2C]/10 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-center gap-4">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName}
                  className="h-16 w-16 shrink-0 rounded-2xl border border-[#123D2C]/15 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[#16865B]/20 bg-[#E8F5EE] text-[#16865B]">
                  <UserIcon className="h-7 w-7" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0">
                <p className="font-display truncate text-base font-bold text-[#17251D]">{fullName}</p>
                <p className="truncate text-xs text-[#66756B]">{user?.email}</p>
                {createdAt && (
                  <p className="mt-1 text-[11px] text-[#94A198]">
                    Member since {new Date(createdAt).toLocaleDateString()}
                  </p>
                )}
              </div>
            </div>

            <label className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-4 py-2.5 text-xs font-semibold text-[#17251D] hover:bg-[#E8F5EE] sm:w-auto">
              <Upload className="h-4 w-4 text-[#16865B]" aria-hidden="true" />
              {uploading ? "Uploading..." : "Update Photo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </section>

          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl border border-[#123D2C]/10 bg-white p-5 shadow-2xs sm:p-6"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput
                label="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
              <FormInput
                label="Phone Number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
              <FormSelect
                label="Donor Type"
                value={donorType}
                onChange={(e) => setDonorType(e.target.value as DonorType)}
                options={DONOR_TYPES}
              />
              <FormInput
                label="Organization / Business Name"
                placeholder="Optional for individual donors"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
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
                placeholder="e.g. 12.9716"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
              />
              <FormInput
                label="Longitude (Optional)"
                type="number"
                step="any"
                placeholder="e.g. 77.5946"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
              />
            </div>

            <LocationPicker
              label="Donor Pickup Location (GPS or Pin)"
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

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="touch-target w-full rounded-xl bg-[#16865B] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#123D2C] disabled:opacity-60 sm:w-auto"
              >
                {saving ? "Saving..." : "Save Donor Profile"}
              </button>
            </div>
          </form>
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
    </DashboardLayout>
  );
}
