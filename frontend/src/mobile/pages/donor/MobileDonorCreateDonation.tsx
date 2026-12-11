import { useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, MapPin, Package, ShieldCheck, Upload } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { FormInput, FormSelect } from "../../../components/common/FormControls";
import { LocationPicker } from "../../../components/LocationPicker";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { donationService } from "../../../services/redistributionService";
import type {
  DietaryType,
  FoodCategory,
  QuantityUnit,
  StorageRequirement,
} from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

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
  { id: 1 as const, label: "Food", icon: Package },
  { id: 2 as const, label: "Window", icon: ShieldCheck },
  { id: 3 as const, label: "Pickup", icon: MapPin },
];

function toLocalDateTimeInput(offsetHours: number): string {
  const dt = new Date(Date.now() + offsetHours * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function MobileDonorCreateDonation() {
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
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [foodImage, setFoodImage] = useState<File | null>(null);
  const [safetyConfirmed, setSafetyConfirmed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFoodImage(e.target.files?.[0] ?? null);
  };

  const handleNext = () => {
    setError(null);
    if (step === 1) {
      if (!foodName.trim()) {
        setError("Enter a food name before continuing.");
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
        setError("Expiry time must be after availability time.");
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!pickupAddress.trim() || !pickupCity.trim()) {
      setError("Pickup address and city are required.");
      return;
    }
    if (!safetyConfirmed) {
      setError("Please confirm food safety before publishing.");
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
      showToast("Food donation published!", "success");
      navigate(`/donor/donations/${created.id}`);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MobileAppShell
      title="Donate Food"
      subtitle={`Step ${step} of 3`}
      showBack
      backTo="/donor/donations"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white p-1.5 shadow-2xs">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = step === s.id;
            const done = step > s.id;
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
                className={`touch-target flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold ${
                  active
                    ? "bg-[#0F3828] text-white"
                    : done
                    ? "bg-[#E2F3EA] text-[#16865B]"
                    : "text-[#66756B]"
                }`}
              >
                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                {s.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
        >
          {error && <AlertBanner variant="error" message={error} />}

          {step === 1 && (
            <>
              <FormInput
                label="Food Name"
                placeholder="e.g. Fresh Vegetable Pulao"
                value={foodName}
                onChange={(e) => setFoodName(e.target.value)}
                required
              />
              <FormSelect
                label="Category"
                value={foodCategory}
                onChange={(e) => setFoodCategory(e.target.value as FoodCategory)}
                options={CATEGORIES}
              />
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#66756B]">
                  Packaging &amp; Notes
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Allergens, container counts, serving notes..."
                  className="w-full rounded-xl border border-[#123D2C]/15 bg-white px-3.5 py-2.5 text-sm text-[#17251D] focus:border-[#16865B] focus:outline-none"
                />
              </div>
              <label className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#123D2C]/25 bg-[#F7FAF8] px-4 py-3 text-xs font-semibold text-[#17251D]">
                <Upload className="h-4 w-4 text-[#16865B]" />
                <span className="truncate">{foodImage ? foodImage.name : "Attach Food Photo (Optional)"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageChange}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={handleNext}
                className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl bg-[#16865B] py-3.5 text-sm font-bold text-white"
              >
                Next: Quantity &amp; Window
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div className="grid grid-cols-2 gap-3">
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
              <FormInput
                label="Available From"
                type="datetime-local"
                value={availableFrom}
                onChange={(e) => setAvailableFrom(e.target.value)}
                required
              />
              <FormInput
                label="Best Before / Expiry"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                required
              />
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[#123D2C]/15 py-3 text-xs font-bold text-[#17251D]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="touch-target flex flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-[#16865B] py-3 text-sm font-bold text-white"
                >
                  Next: Pickup
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <FormInput
                label="Pickup Address"
                placeholder="Street, building, landmark"
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                required
              />
              <FormInput
                label="City"
                placeholder="e.g. Bengaluru"
                value={pickupCity}
                onChange={(e) => setPickupCity(e.target.value)}
                required
              />
              <LocationPicker
                label="GPS Pickup Pin (Optional)"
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
                label="Pickup Instructions"
                placeholder="Gate or contact instructions"
                value={pickupInstructions}
                onChange={(e) => setPickupInstructions(e.target.value)}
              />
              <label className="flex items-start gap-3 rounded-2xl bg-[#E8F5EE] p-3 text-xs text-[#17251D]">
                <input
                  type="checkbox"
                  checked={safetyConfirmed}
                  onChange={(e) => setSafetyConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#16865B]"
                />
                <span>
                  I confirm this surplus food is untouched, freshly handled, and safe for community redistribution.
                </span>
              </label>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[#123D2C]/15 py-3 text-xs font-bold text-[#17251D]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target flex flex-[2] items-center justify-center rounded-2xl bg-[#0F3828] py-3 text-sm font-bold text-white disabled:opacity-60"
                >
                  {submitting ? "Publishing..." : "Publish Donation"}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </MobileAppShell>
  );
}
