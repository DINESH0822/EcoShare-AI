import { useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Package,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { FormInput, FormSelect } from "../../components/common/FormControls";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LocationPicker } from "../../components/LocationPicker";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { donationService } from "../../services/redistributionService";
import type {
  DietaryType,
  FoodCategory,
  QuantityUnit,
  StorageRequirement,
} from "../../types/redistribution";

const CATEGORIES: Array<{ value: FoodCategory; label: string }> = [
  { value: "COOKED_MEALS", label: "Cooked Meals" },
  { value: "BAKERY", label: "Bakery & Bread" },
  { value: "PRODUCE", label: "Fresh Produce" },
  { value: "DAIRY", label: "Dairy" },
  { value: "DRY_GRAINS", label: "Dry Grains & Staples" },
  { value: "BEVERAGES", label: "Beverages" },
  { value: "OTHER", label: "Other" },
];

const UNITS: Array<{ value: QuantityUnit; label: string }> = [
  { value: "MEALS", label: "Meals" },
  { value: "KG", label: "Kilograms (kg)" },
  { value: "TRAYS", label: "Trays" },
  { value: "BOXES", label: "Boxes" },
  { value: "LITERS", label: "Liters" },
];

const DIETARY: Array<{ value: DietaryType; label: string }> = [
  { value: "VEG", label: "Vegetarian" },
  { value: "VEGAN", label: "Vegan" },
  { value: "NON_VEG", label: "Non-Vegetarian" },
  { value: "MIXED", label: "Mixed" },
];

const STORAGE: Array<{ value: StorageRequirement; label: string }> = [
  { value: "AMBIENT", label: "Ambient / Room Temp" },
  { value: "HOT_HOLD", label: "Hot Hold (Insulated)" },
  { value: "REFRIGERATED", label: "Refrigerated (2-8°C)" },
  { value: "FROZEN", label: "Frozen" },
];

const STEPS = [
  { id: 1, title: "Food Details", icon: Package },
  { id: 2, title: "Quantity & Timing", icon: ShieldCheck },
  { id: 3, title: "Pickup & Publish", icon: MapPin },
] as const;

function toLocalDateTimeInput(offsetHours: number): string {
  const dt = new Date(Date.now() + offsetHours * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function CreateDonationPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [foodName, setFoodName] = useState("");
  const [description, setDescription] = useState("");
  const [foodCategory, setFoodCategory] = useState<FoodCategory>("COOKED_MEALS");
  const [quantity, setQuantity] = useState("25");
  const [unit, setUnit] = useState<QuantityUnit>("MEALS");
  const [availableFrom, setAvailableFrom] = useState(() => toLocalDateTimeInput(0));
  const [expiresAt, setExpiresAt] = useState(() => toLocalDateTimeInput(8));
  const [dietaryType, setDietaryType] = useState<DietaryType>("VEG");
  const [storageRequirement, setStorageRequirement] = useState<StorageRequirement>("HOT_HOLD");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupCity, setPickupCity] = useState("");
  const [pickupInstructions, setPickupInstructions] = useState("");
  const [latitude, setLatitude] = useState<string>("");
  const [longitude, setLongitude] = useState<string>("");
  const [foodImage, setFoodImage] = useState<File | null>(null);
  const [safetyConfirmed, setSafetyConfirmed] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFoodImage(e.target.files?.[0] ?? null);
  };

  const handleNextStep = () => {
    setError(null);
    if (step === 1) {
      if (!foodName.trim()) {
        setError("Please enter a food name before continuing.");
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!quantity || Number(quantity) <= 0) {
        setError("Quantity must be greater than zero.");
        return;
      }
      if (new Date(expiresAt) <= new Date(availableFrom)) {
        setError("Expiry date/time must be after the availability date/time.");
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!pickupAddress.trim() || !pickupCity.trim()) {
      setError("Pickup address and city are required.");
      return;
    }
    if (!safetyConfirmed) {
      setError("Please confirm the food is fresh, untouched surplus safe for redistribution.");
      return;
    }
    if (new Date(expiresAt) <= new Date(availableFrom)) {
      setError("Expiry date/time must be after the availability date/time.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await donationService.create({
        food_name: foodName.trim(),
        description: description.trim(),
        food_category: foodCategory,
        quantity: Number(quantity),
        unit,
        available_from: new Date(availableFrom).toISOString(),
        expires_at: new Date(expiresAt).toISOString(),
        dietary_type: dietaryType,
        storage_requirement: storageRequirement,
        pickup_address: pickupAddress.trim(),
        pickup_city: pickupCity.trim(),
        pickup_instructions: pickupInstructions.trim(),
        latitude: latitude !== "" ? Number(latitude) : undefined,
        longitude: longitude !== "" ? Number(longitude) : undefined,
      });

      if (foodImage) {
        await donationService.uploadImage(created.id, foodImage);
      }

      showToast("Food donation published successfully.", "success");
      navigate(`/donor/donations/${created.id}`);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Create Food Donation"
      subtitle="Step-by-step surplus food publishing for verified NGOs."
      showBack
      backTo="/donor/donations"
    >
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Step Progress Header */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#123D2C]/10 bg-white p-2 shadow-2xs">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isActive = step === s.id;
            const isDone = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (s.id < step || (s.id === 2 && foodName.trim())) {
                    setError(null);
                    setStep(s.id);
                  }
                }}
                className={`touch-target flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? "bg-[#123D2C] text-white"
                    : isDone
                    ? "bg-[#E8F5EE] text-[#16865B]"
                    : "text-[#66756B]"
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">{s.title}</span>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-[#123D2C]/10 bg-white p-5 shadow-2xs sm:p-6"
        >
          {error && <AlertBanner variant="error" message={error} />}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  1. Food &amp; Packaging Details
                </h2>
                <p className="text-xs text-[#66756B]">
                  Describe the surplus food batch clearly so nearby NGOs can verify dietary fit.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormInput
                  label="Food Name"
                  placeholder="e.g. Fresh Vegetable Pulao & Dal"
                  value={foodName}
                  onChange={(e) => setFoodName(e.target.value)}
                  required
                />
                <FormSelect
                  label="Food Category"
                  value={foodCategory}
                  onChange={(e) => setFoodCategory(e.target.value as FoodCategory)}
                  options={CATEGORIES}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#66756B]">
                  Description &amp; Packaging Notes
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe meal contents, allergens, and container packaging..."
                  className="w-full rounded-xl border border-[#123D2C]/15 bg-white px-3.5 py-2.5 text-sm text-[#17251D] placeholder:text-[#94A198] focus:border-[#16865B] focus:outline-none focus:ring-2 focus:ring-[#16865B]/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#66756B]">
                  Food Photo (Optional · JPEG, PNG, WebP · Max 2 MB)
                </label>
                <label className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#123D2C]/25 bg-[#F7FAF8] px-4 py-3 text-xs font-semibold text-[#17251D] hover:bg-[#E8F5EE]">
                  <Upload className="h-4 w-4 text-[#16865B]" aria-hidden="true" />
                  <span className="truncate">{foodImage ? foodImage.name : "Upload Food Image"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageChange}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#16865B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#123D2C] sm:w-auto"
                >
                  Continue to Quantity &amp; Timing
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  2. Quantity, Storage &amp; Collection Window
                </h2>
                <p className="text-xs text-[#66756B]">
                  Set safe collection deadlines and storage requirements.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                <FormInput
                  label="Quantity"
                  type="number"
                  min="0.5"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
                <FormSelect
                  label="Unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as QuantityUnit)}
                  options={UNITS}
                />
                <FormSelect
                  label="Dietary"
                  value={dietaryType}
                  onChange={(e) => setDietaryType(e.target.value as DietaryType)}
                  options={DIETARY}
                />
                <FormSelect
                  label="Storage"
                  value={storageRequirement}
                  onChange={(e) => setStorageRequirement(e.target.value as StorageRequirement)}
                  options={STORAGE}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormInput
                  label="Available From"
                  type="datetime-local"
                  value={availableFrom}
                  onChange={(e) => setAvailableFrom(e.target.value)}
                  required
                />
                <FormInput
                  label="Best Before / Expiry Time"
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  required
                />
              </div>

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="touch-target inline-flex items-center justify-center gap-2 rounded-xl border border-[#123D2C]/15 bg-white px-5 py-3 text-sm font-semibold text-[#17251D] hover:bg-[#F0F5F1]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-[#16865B] px-5 py-3 text-sm font-semibold text-white hover:bg-[#123D2C]"
                >
                  Continue to Pickup &amp; Publish
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  3. Pickup Location &amp; Safety Confirmation
                </h2>
                <p className="text-xs text-[#66756B]">
                  Pin the pickup spot so volunteers and NGOs can compute accurate distance and routing.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormInput
                  label="Pickup Address"
                  placeholder="Street, building, landmark"
                  value={pickupAddress}
                  onChange={(e) => setPickupAddress(e.target.value)}
                  required
                />
                <FormInput
                  label="Pickup City"
                  placeholder="e.g. Bengaluru"
                  value={pickupCity}
                  onChange={(e) => setPickupCity(e.target.value)}
                  required
                />
              </div>

              <LocationPicker
                label="Pickup Pin & GPS Coordinates (Optional)"
                latitude={latitude !== "" ? Number(latitude) : null}
                longitude={longitude !== "" ? Number(longitude) : null}
                onChange={(loc) => {
                  setLatitude(String(loc.latitude));
                  setLongitude(String(loc.longitude));
                  if (loc.address && !pickupAddress) setPickupAddress(loc.address);
                  if (loc.city && !pickupCity) setPickupCity(loc.city);
                }}
              />

              <FormInput
                label="Pickup Instructions (Optional)"
                placeholder="e.g. Call kitchen supervisor at gate B"
                value={pickupInstructions}
                onChange={(e) => setPickupInstructions(e.target.value)}
              />

              <label className="flex items-start gap-3 rounded-xl border border-[#16865B]/20 bg-[#E8F5EE]/60 p-3.5 text-xs text-[#17251D]">
                <input
                  type="checkbox"
                  checked={safetyConfirmed}
                  onChange={(e) => setSafetyConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#16865B]"
                />
                <span>
                  I confirm this surplus food is freshly prepared, untouched, stored hygienically, and safe for community redistribution within the specified expiry window.
                </span>
              </label>

              <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="touch-target inline-flex items-center justify-center gap-2 rounded-xl border border-[#123D2C]/15 bg-white px-5 py-3 text-sm font-semibold text-[#17251D] hover:bg-[#F0F5F1]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-[#123D2C] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#16865B] disabled:opacity-60"
                >
                  {submitting ? "Publishing Donation..." : "Publish Donation"}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </DashboardLayout>
  );
}
