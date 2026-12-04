"use client";

import {
  permissionKeys,
  permissionLabels,
  type PermissionKey,
  type Permissions,
} from "@/lib/permissions";

/** The ticks the Owner chooses for a Collection Agent: what the agent is allowed to do. */
export function PermissionChecklist({
  value,
  onChange,
  disabled = false,
}: {
  value: Permissions;
  onChange: (next: Permissions) => void;
  disabled?: boolean;
}) {
  const toggle = (key: PermissionKey, on: boolean) => onChange({ ...value, [key]: on });

  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {permissionKeys.map((key) => (
        <li key={key}>
          <label
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors ${
              value[key]
                ? "border-blue-200 bg-blue-50/60 dark:border-blue-900 dark:bg-blue-950/30"
                : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
            }`}
          >
            <input
              type="checkbox"
              className="mt-0.5"
              checked={value[key]}
              disabled={disabled}
              onChange={(event) => toggle(key, event.target.checked)}
            />
            <span>
              <span className="block font-medium">{permissionLabels[key].label}</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {permissionLabels[key].hint}
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
