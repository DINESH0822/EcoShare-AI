import { useState, type FormEvent } from "react";
import { UserPlus } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { AlertBanner } from "../components/common/AlertBanner";
import { FormInput, FormSelect } from "../components/common/FormControls";
import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage } from "../services/apiClient";
import type { PublicRegisterRole } from "../types/auth";
import { getDashboardPathForRole } from "../utils/roleRoutes";

const ROLE_OPTIONS = [
  { value: "DONOR", label: "Food Donor (Restaurant, Hotel, Individual)" },
  { value: "NGO", label: "NGO / Redistribution Organization" },
  { value: "VOLUNTEER", label: "Volunteer Pickup & Delivery Partner" },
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

export function RegisterPage({ initialRole = "DONOR" }: { initialRole?: PublicRegisterRole }) {
  const { register } = useAuth();
  const navigate = useNavigate();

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

  const validateForm = (): string | null => {
    if (fullName.trim().length < 2) {
      return "Full name must be at least 2 characters.";
    }
    if (!email.trim()) {
      return "Email address is required.";
    }
    if (phone.trim().length < 7) {
      return "Please enter a valid contact phone number.";
    }
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      return "Password must be at least 8 characters and include both letters and numbers.";
    }
    if (password !== confirmPassword) {
      return "Passwords do not match.";
    }
    if (role === "NGO" && !organizationName.trim()) {
      return "Organization name is required for NGO accounts.";
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const createdUser = await register({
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
      navigate(getDashboardPathForRole(createdUser.role), { replace: true });
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-emerald-50/90 via-[#f6fbf8] to-white px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-xl rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-md sm:p-8">
        <div className="mb-6 space-y-2">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#112a1f]">
            Create your EcoShare AI Account
          </h1>
          <p className="text-sm text-slate-600">
            Register as a Donor, NGO, or Volunteer. Administrator accounts cannot be self-assigned.
          </p>
        </div>

        {error && <AlertBanner variant="error" message={error} className="mb-5" />}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <FormSelect
            label="Account Role"
            name="role"
            value={role}
            onChange={(e) => setRole(e.target.value as PublicRegisterRole)}
            options={ROLE_OPTIONS}
            required
          />

          {role === "NGO" && (
            <AlertBanner
              variant="info"
              title="NGO Verification Workflow"
              message="New NGO accounts start in PENDING status until reviewed and approved by an administrator."
            />
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              label="Full Name"
              name="full_name"
              placeholder="e.g. Ananya Rao"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <FormInput
              label="Phone Number"
              name="phone"
              type="tel"
              placeholder="+91 98765 43210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </div>

          <FormInput
            label="Email Address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          {role === "DONOR" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormSelect
                label="Donor Type"
                name="donor_type"
                value={donorType}
                onChange={(e) => setDonorType(e.target.value)}
                options={DONOR_TYPE_OPTIONS}
              />
              <FormInput
                label="Business / Kitchen Name"
                name="organization_name"
                placeholder="Optional if individual"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
              />
            </div>
          )}

          {role === "NGO" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput
                label="NGO Organization Name"
                name="organization_name"
                placeholder="e.g. Hope Food Relief Trust"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                required
              />
              <FormInput
                label="Registration Number"
                name="registration_number"
                placeholder="Optional charity reg. ID"
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
              />
            </div>
          )}

          {role === "VOLUNTEER" && (
            <FormSelect
              label="Primary Transport Mode"
              name="vehicle_type"
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value)}
              options={VEHICLE_OPTIONS}
            />
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              label="City"
              name="city"
              placeholder="e.g. Bengaluru"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <FormInput
              label="Street Address / Area"
              name="address"
              placeholder="Optional area or address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              label="Password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="Min. 8 chars (letters & numbers)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <FormInput
              label="Confirm Password"
              name="confirm_password"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 inline-flex w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          Already registered?{" "}
          <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
            Sign in instead
          </Link>
        </p>
      </div>
    </div>
  );
}
