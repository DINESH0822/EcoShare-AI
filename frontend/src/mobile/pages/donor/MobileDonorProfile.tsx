import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { LogOut, Upload, User as UserIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { FormInput, FormSelect } from "../../../components/common/FormControls";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { AccountSettingsPanel } from "../../../components/dashboard/AccountSettingsPanel";
import { LocationPicker } from "../../../components/LocationPicker";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import {
  donorService,
  resolveUploadedAssetUrl,
  userService,
} from "../../../services/stakeholderService";
import type { DonorType } from "../../../types/phase2";
import { MobileAppShell } from "../../layouts/MobileAppShell";

const DONOR_TYPES: Array<{ value: DonorType; label: string }> = [
  { value: "INDIVIDUAL", label: "Individual" },
  { value: "RESTAURANT", label: "Restaurant" },
  { value: "HOTEL", label: "Hotel" },
  { value: "CATERING_SERVICE", label: "Catering Service" },
  { value: "ORGANIZATION", label: "Organization" },
  { value: "OTHER", label: "Other" },
];

export function MobileDonorProfile() {
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"profile" | "account">("profile");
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

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await userService.uploadProfileImage(file);
      await refreshUser();
      showToast("Photo updated.", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate("/", { replace: true });
  };

  const avatarUrl = resolveUploadedAssetUrl(user?.profile_image?.url);

  return (
    <MobileAppShell title="Donor Profile" subtitle={user?.email}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white p-1.5 shadow-2xs">
          <button
            type="button"
            onClick={() => setTab("profile")}
            className={`touch-target rounded-xl py-2 text-xs font-bold ${
              tab === "profile" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
            }`}
          >
            Profile Details
          </button>
          <button
            type="button"
            onClick={() => setTab("account")}
            className={`touch-target rounded-xl py-2 text-xs font-bold ${
              tab === "account" ? "bg-[#0F3828] text-white" : "text-[#66756B]"
            }`}
          >
            Account &amp; Security
          </button>
        </div>

        {tab === "account" ? (
          <AccountSettingsPanel />
        ) : loading ? (
          <LoadingSpinner label="Loading donor profile..." />
        ) : (
          <div className="space-y-4">
            {error && <AlertBanner variant="error" message={error} />}

            <section className="flex items-center justify-between gap-3 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
              <div className="flex min-w-0 items-center gap-3">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName}
                    className="h-14 w-14 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#E2F3EA] text-[#0F3828]">
                    <UserIcon className="h-6 w-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold text-[#17251D]">{fullName}</p>
                  <p className="truncate text-xs text-[#66756B]">{user?.email}</p>
                </div>
              </div>
              <label className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#F0F5F1] px-3 py-2 text-xs font-bold text-[#17251D]">
                <Upload className="h-3.5 w-3.5 text-[#16865B]" />
                {uploading ? "..." : "Photo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="sr-only"
                />
              </label>
            </section>

            <form
              onSubmit={handleSubmit}
              className="space-y-4 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
            >
              <FormInput label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              <FormInput label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              <FormSelect
                label="Donor Type"
                value={donorType}
                onChange={(e) => setDonorType(e.target.value as DonorType)}
                options={DONOR_TYPES}
              />
              <FormInput
                label="Organization / Kitchen Name"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
              />
              <FormInput label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <FormInput label="City" value={city} onChange={(e) => setCity(e.target.value)} />
                <FormInput label="PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
              </div>

              <LocationPicker
                label="Default Pickup Pin"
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
                {saving ? "Saving..." : "Save Profile"}
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border border-[#D94F4F]/25 bg-white py-3.5 text-xs font-bold text-[#D94F4F]"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </MobileAppShell>
  );
}
