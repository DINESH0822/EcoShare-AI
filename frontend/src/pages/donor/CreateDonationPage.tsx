import { useState, type ChangeEvent, type FormEvent } from "react";
import { Upload } from "lucide-react";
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

function toLocalDateTimeInput(offsetHours: number): string {
  const dt = new Date(Date.now() + offsetHours * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function CreateDonationPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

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

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFoodImage(e.target.files?.[0] ?? null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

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
      subtitle="Publish surplus food details so verified NGOs can submit requests."
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs"
      >
        {error && <AlertBanner variant="error" message={error} />}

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
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Description &amp; Packaging Notes
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe meal contents, allergens, and container packaging..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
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
            label="Dietary Status"
            value={dietaryType}
            onChange={(e) => setDietaryType(e.target.value as DietaryType)}
            options={DIETARY}
          />
          <FormSelect
            label="Storage Requirement"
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

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Food Photo (Optional · JPEG, PNG, WebP · Max 2 MB)
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-[#f6fbf8] px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50">
            <Upload className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            {foodImage ? foodImage.name : "Select Food Image"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleImageChange}
              className="sr-only"
            />
          </label>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
          >
            {submitting ? "Publishing Donation..." : "Publish Donation"}
          </button>
        </div>
      </form>
    </DashboardLayout>
  );
}
