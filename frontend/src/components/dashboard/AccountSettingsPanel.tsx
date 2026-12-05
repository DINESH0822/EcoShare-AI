import { useState, type ChangeEvent, type FormEvent } from "react";
import { KeyRound, Upload, User as UserIcon } from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { resolveUploadedAssetUrl, userService } from "../../services/stakeholderService";
import { AlertBanner } from "../common/AlertBanner";
import { FormInput } from "../common/FormControls";
import { RoleBadge, StatusBadge } from "../common/StatusBadges";
import { NotificationsPanel } from "./NotificationsPanel";

export function AccountSettingsPanel() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [uploadingImage, setUploadingImage] = useState(false);

  if (!user) return null;

  const avatarUrl = resolveUploadedAssetUrl(user.profile_image?.url);

  const handleContactSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContactError(null);
    setSavingContact(true);
    try {
      await userService.updateAccount({
        full_name: fullName.trim(),
        phone: phone.trim(),
      });
      await refreshUser();
      showToast("Account contact details updated.", "success");
    } catch (err) {
      setContactError(extractApiErrorMessage(err));
    } finally {
      setSavingContact(false);
    }
  };

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmNewPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await userService.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      showToast("Password changed successfully.", "success");
    } catch (err) {
      setPasswordError(extractApiErrorMessage(err));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      await userService.uploadProfileImage(file);
      await refreshUser();
      showToast("Profile image updated.", "success");
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setUploadingImage(false);
      event.target.value = "";
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
          <h2 className="font-display text-base font-bold text-[#112a1f]">
            Account Identity &amp; Photo
          </h2>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={user.full_name}
                className="h-16 w-16 rounded-2xl border border-slate-200 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700">
                <UserIcon className="h-7 w-7" aria-hidden="true" />
              </div>
            )}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <RoleBadge role={user.role} />
                <StatusBadge status={user.account_status} />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {uploadingImage ? "Uploading..." : "Upload Profile Image"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageChange}
                  disabled={uploadingImage}
                  className="sr-only"
                />
              </label>
              <p className="text-[11px] text-slate-500">JPEG, PNG, or WebP · Max 2 MB</p>
            </div>
          </div>

          <form onSubmit={handleContactSubmit} className="mt-6 space-y-4 border-t border-slate-100 pt-5">
            {contactError && <AlertBanner variant="error" message={contactError} />}
            <FormInput label="Email Address" value={user.email} disabled />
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
            <button
              type="submit"
              disabled={savingContact}
              className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
            >
              {savingContact ? "Saving..." : "Save Contact Details"}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#112a1f]">Change Password</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Verify your current password before setting a new password.
          </p>

          <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
            {passwordError && <AlertBanner variant="error" message={passwordError} />}
            <FormInput
              label="Current Password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <FormInput
              label="New Password"
              type="password"
              autoComplete="new-password"
              hint="Minimum 8 characters with letters and numbers"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <FormInput
              label="Confirm New Password"
              type="password"
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              required
            />
            <button
              type="submit"
              disabled={savingPassword}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              {savingPassword ? "Updating Password..." : "Update Password"}
            </button>
          </form>
        </section>
      </div>

      <NotificationsPanel />
    </div>
  );
}
