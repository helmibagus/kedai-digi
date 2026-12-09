import { Input } from "@/components/ui/input";

/** Password (+ kode 2FA) untuk re-authentication aksi sensitif admin (PRD 6.4). */
export function ReauthFields({ id }: { id: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <div className="flex flex-col gap-1">
        <label htmlFor={`pw-${id}`} className="text-caption text-muted-foreground">
          Password kamu
        </label>
        <Input
          id={`pw-${id}`}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="w-44"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`code-${id}`} className="text-caption text-muted-foreground">
          Kode 2FA
        </label>
        <Input
          id={`code-${id}`}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          className="w-28"
        />
      </div>
    </div>
  );
}
