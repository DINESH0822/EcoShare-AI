import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Upload, User as UserIcon } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { FormInput, FormSelect } from "../../components/common/FormControls";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LocationPicker } from "../../components/LocationPicker";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import {
  resolveUploadedAssetUrl,
  userService,
  volunteerService,
} from "../../services/stakeholderService";
import type { TransportationType, VolunteerAvailability } from "../../types/phase2";

const AVAILABILITY_OPTIONS: Array<{ value: VolunteerAvailability; label: string }> = [
  { value: "AVAILABLE", label: "Available for Pickups" },
  { value: "BUSY", label: "Busy" },
  { value: "UNAVAILABLE", label: "Unavailable" },
];

const TRANSPORT_OPTIONS: Array<{ value: TransportationType; label: string }> = [
  { value: "NONE", label: "On Foot / Public Transit" },
  { value: "BICYCLE", label: "Bicycle" },
  { value: "TWO_WHEELER", label: "Two-Wheeler / Scooter" },
  { value: "CAR", label: "Car" },
  { value: "VAN", label: "Van / Light Truck" },
  { value: "OTHER", label: "Other" },
];

export function VolunteerProfilePage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [areasText, setAreasText] = useState("");
  const [availabilityStatus, setAvailabilityStatus] = useState<VolunteerAvailability>("AVAILABLE");
  const [preferredTimings, setPreferredTimings] = useState("");
  const [transportationType, setTransportationType] = useState<TransportationType>("NONE");
  const [vehicleAvailable, setVehicleAvailable] = useState(false);
  const [carryingCapacityKg, setCarryingCapacityKg] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [serviceRadiusKm, setServiceRadiusKm] = useState("10");

  useEffect(() => {
    let active = true;
    volunteerService
      .getProfile()
      .then(({ user: u, profile }) => {
        if (!active) return;
        setFullName(u.full_name);
        setPhone(u.phone);
        setAddress(profile.address ?? "");
        setCity(profile.city ?? "");
        setStateName(profile.state ?? "");
        setPinCode(profile.pin_code ?? "");
        setLatitude(profile.latitude !== null && profile.latitude !== undefined ? String(profile.latitude) : "");
        setLongitude(profile.longitude !== null && profile.longitude !== undefined ? String(profile.longitude) : "");
        setAreasText((profile.areas_of_service ?? []).join(", "));
        setAvailabilityStatus(profile.availability_status ?? "AVAILABLE");
        setPreferredTimings(profile.preferred_service_timings ?? "");
        setTransportationType(profile.transportation_type ?? "NONE");
        setVehicleAvailable(Boolean(profile.vehicle_available));
        setCarryingCapacityKg(
          profile.carrying_capacity_kg !== null && profile.carrying_capacity_kg !== undefined
            ? String(profile.carrying_capacity_kg)
            : ""
        );
        setEmergencyContact(profile.emergency_contact ?? "");
        setServiceRadiusKm(String(profile.service_radius_km ?? 10));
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
      await volunteerService.updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        pin_code: pinCode.trim(),
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        areas_of_service: areasText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        availability_status: availabilityStatus,
        preferred_service_timings: preferredTimings.trim(),
        transportation_type: transportationType,
        vehicle_available: vehicleAvailable,
        carrying_capacity_kg: carryingCapacityKg.trim() ? Number(carryingCapacityKg) : null,
        emergency_contact: emergencyContact.trim(),
        service_radius_km: serviceRadiusKm.trim() ? Number(serviceRadiusKm) : 10,
      });
      await refreshUser();
      showToast("Volunteer profile updated.", "success");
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
      showToast("Profile photo updated.", "success");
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
      title="Volunteer Profile"
      subtitle="Configure your service areas, transport capacity, and pickup availability."
    >
      {loading ? (
        <LoadingSpinner label="Loading volunteer profile..." />
      ) : (
        <div className="space-y-6">
          {error && <AlertBanner variant="error" message={error} />}

          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
            <div className="flex items-center gap-4">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName}
                  className="h-16 w-16 rounded-2xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700">
                  <UserIcon className="h-7 w-7" aria-hidden="true" />
                </div>
              )}
              <div>
                <p className="font-display text-base font-bold text-[#112a1f]">{fullName}</p>
                <p className="text-xs text-slate-500">{user?.email}</p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              {uploading ? "Uploading..." : "Upload Photo"}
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
            className="space-y-5 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs"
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
                label="Availability Status"
                value={availabilityStatus}
                onChange={(e) => setAvailabilityStatus(e.target.value as VolunteerAvailability)}
                options={AVAILABILITY_OPTIONS}
              />
              <FormInput
                label="Preferred Service Timings"
                placeholder="e.g. Weekdays 6PM - 10PM"
                value={preferredTimings}
                onChange={(e) => setPreferredTimings(e.target.value)}
              />
            </div>

            <FormInput
              label="Areas of Service (comma-separated)"
              placeholder="e.g. Indiranagar, Koramangala, HSR Layout"
              value={areasText}
              onChange={(e) => setAreasText(e.target.value)}
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <FormSelect
                label="Transportation Type"
                value={transportationType}
                onChange={(e) => setTransportationType(e.target.value as TransportationType)}
                options={TRANSPORT_OPTIONS}
              />
              <FormInput
                label="Carrying Capacity (kg)"
                type="number"
                step="0.5"
                min="0"
                value={carryingCapacityKg}
                onChange={(e) => setCarryingCapacityKg(e.target.value)}
              />
              <FormInput
                label="Service Radius (km)"
                type="number"
                min="1"
                max="250"
                value={serviceRadiusKm}
                onChange={(e) => setServiceRadiusKm(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={vehicleAvailable}
                onChange={(e) => setVehicleAvailable(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 bg-white text-emerald-700"
              />
              Vehicle is actively available for food rescue pickups
            </label>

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

            <div className="grid gap-4 sm:grid-cols-3">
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
              <FormInput
                label="Emergency Contact (Optional)"
                placeholder="Name / Phone"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
              />
            </div>

            <LocationPicker
              label="Volunteer Base Location (GPS or Pin)"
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
                className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save Volunteer Profile"}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardLayout>
  );
}
