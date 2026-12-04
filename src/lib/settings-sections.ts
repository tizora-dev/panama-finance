/**
 * The pages inside Settings. A new settings area only needs a line here and a folder under
 * `app/(app)/settings/`, so the side menu stays short.
 */
export const settingsSections = [
  {
    href: "/settings/penalty",
    label: "Late penalty",
    description:
      "Charge a penalty when an instalment is paid late: amount or percentage, grace days.",
  },
  {
    href: "/settings/notifications",
    label: "Notifications",
    description: "When reminders and alerts start, and which kinds are switched on.",
  },
] as const;
