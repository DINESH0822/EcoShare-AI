import { useState, type FormEvent } from "react";
import { ArrowLeft, Building2, Truck, Utensils } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { FormInput, FormSelect } from "../../../components/common/FormControls";
import { useAuth } from "../../../context/AuthContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { useAndroidBackButton } from "../../../shared/hooks/useAndroidBackButton";
import type { PublicRegisterRole } from "../../../types/auth";
import { getDashboardPathForRole } from "../../../utils/roleRoutes";

const ROLES: Array<{ id: PublicRegisterRole; label: string; icon: typeof Utensils }> = [
  { id: "DONOR", label: "Donor", icon: Utensils },
  { id: "NGO", label: "NGO", icon: Building2 },
  { id: "VOLUNTEER", label: "Volunteer", icon: Truck },
];

const DONOR_TYPE_OPTIONS = [
  { value: "INDIVIDUAL", label: "Individual" },
  { value: "RESTAURANT", label: "Restaurant / Cafe" },
  { value: "HOTEL", label: "Hotel / Catering" },
  { value: "CATERING_SERVICE", label: "Catering Service" },
  { value: "ORGANIZATION", label: "Institution / Organization" },
  { value: "OTHER", label: "Other" },
];

const VEHICLE_OPTIONS = [
  { value: "NONE", label: "On Foot / Public Transit" },
  { value: "BICYCLE", label: "Bicycle" },
  { value: "TWO_WHEELER", label: "Two-Wheeler / Scooter" },
  { value: "CAR", label: "Car" },
  { value: "VAN", label: "Van / Light Truck" },
  { value: "OTHER", label: "Other" },
];

export function MobileRegisterPage({
  initialRole = "DONOR",
}: {
  initialRole?: PublicRegisterRole;
}) {
  const { register } = useAuth();
  const navigate = useNavigate();

  useAndroidBackButton();

  const [role, setRole] = useState<PublicRegisterRole>(initialRole);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [donorType, setDonorType] = useState("RESTAURANT");
  const [vehicleType, setVehicleType] = useState("TWO_WHEELER");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (phone.trim().length < 7) {
      setError("Please enter a valid contact phone number.");
      return;
    }
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      setError("Password must be 8+ characters with letters and numbers.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (role === "NGO" && !organizationName.trim()) {
      setError("Organization name is required for NGO accounts.");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await register({
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
        organization_name: organizationName.trim() || undefined,
        registration_number: registrationNumber.trim() || undefined,
        donor_type: role === "DONOR" ? donorType : undefined,
        vehicle_type: role === "VOLUNTEER" ? vehicleType : undefined,
        city: city.trim() || undefined,
        address: address.trim() || undefined,
      });
      navigate(getDashboardPathForRole(created.role), { replace: true });
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="pt-safe pb-safe min-h-screen bg-[#EFF4F0] text-[#17251D]">
      <div className="flex items-center gap-2 px-4 py-3">
        <Link
          to="/"
          aria-label="Back to welcome"
          className="touch-target flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#17251D] shadow-2xs"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="font-display text-base font-bold text-[#0F3828]">Create Account</h1>
      </div>

      <div className="mx-auto max-w-md px-4 pb-8">
        <div className="rounded-3xl border border-[#123D2C]/10 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#F0F5F1] p-1">
            {ROLES.map((r) => {
              const Icon = r.icon;
              const active = role === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRole(r.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                    active ? "bg-[#0F3828] text-white shadow-xs" : "text-[#66756B]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {r.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {error && <AlertBanner variant="error" message={error} />}

            <FormInput
              label="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <FormInput
              label="Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <FormInput
              label="Phone Number"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />

            {role === "DONOR" && (
              <>
                <FormSelect
                  label="Donor Type"
                  value={donorType}
                  onChange={(e) => setDonorType(e.target.value)}
                  options={DONOR_TYPE_OPTIONS}
                />
                <FormInput
                  label="Kitchen / Business Name (Optional)"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                />
              </>
            )}

            {role === "NGO" && (
              <>
                <FormInput
                  label="Organization Name"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  required
                />
                <FormInput
                  label="Registration Number (Optional)"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                />
              </>
            )}

            {role === "VOLUNTEER" && (
              <FormSelect
                label="Transport Type"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                options={VEHICLE_OPTIONS}
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <FormInput
                label="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <FormInput
                label="Address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>

            <FormInput
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <FormInput
              label="Confirm Password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="touch-target mt-2 w-full rounded-2xl bg-[#16865B] px-5 py-3.5 text-sm font-bold text-white active:bg-[#0F3828] disabled:opacity-60"
            >
              {isSubmitting ? "Creating Account..." : "Create EcoShare Account"}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-[#66756B]">
            Already registered?{" "}
            <Link to="/login" className="font-bold text-[#16865B]">
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
