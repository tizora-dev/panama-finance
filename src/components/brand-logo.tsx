// The product logo and the role pictures used in the header.

/** The product logo (a round green badge with transparent corners). Size it with a className such as "h-9 w-9". */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    // A plain image: the file is small and already the right size.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.png"
      alt="Finance Collection System logo"
      width={80}
      height={80}
      className={`shrink-0 object-contain drop-shadow-sm ${className}`}
    />
  );
}

/** A round picture that tells at a glance which kind of login this is. */
export function RoleAvatar({
  role,
  className = "h-9 w-9",
}: {
  role: "OWNER" | "AGENT";
  className?: string;
}) {
  const owner = role === "OWNER";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full text-white shadow-sm ring-2 ${
        owner
          ? "bg-gradient-to-br from-blue-500 to-indigo-700 ring-blue-200 dark:ring-blue-900"
          : "bg-gradient-to-br from-amber-400 to-orange-500 ring-amber-200 dark:ring-amber-900"
      } ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[55%] w-[55%]"
      >
        {owner ? (
          <>
            {/* crown */}
            <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" />
            <path d="M5.5 19h13" />
          </>
        ) : (
          <>
            {/* person with a tick */}
            <circle cx="10" cy="8" r="3.5" />
            <path d="M3 20c0-3.6 3.1-6 7-6" />
            <path d="m15 17 2 2 4-4.5" />
          </>
        )}
      </svg>
    </span>
  );
}
