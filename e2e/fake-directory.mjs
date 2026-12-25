/**
 * Browser tests only: answers in Microsoft's place, so the staff directory
 * pages can be tested without a real organization. Playwright loads it before
 * the app starts (NODE_OPTIONS in playwright.config.ts); the app itself never
 * does. The saved key picks what the directory says: "e2e-now" or "e2e-later".
 */
const real = globalThis.fetch;
const someone = (id, displayName, over = {}) => ({
  id,
  displayName,
  mail: `${id}@e2e.example`,
  department: "Wards",
  jobTitle: "Nurse",
  officeLocation: "Leeds",
  accountEnabled: true,
  userType: "Member",
  manager: { id: "sam" },
  ...over,
});
const sam = someone("sam", "Sam Lee", { department: "Board", jobTitle: "Director", manager: null });
const STAFF = {
  "e2e-now": [
    sam,
    someone("ada", "Ada Obi"),
    someone("kim", "Kim Park"),
    someone("room", "Board room", { jobTitle: null, manager: null }),
    someone("guest", "Guest Person", { userType: "Guest" }),
  ],
  "e2e-later": [sam, someone("ada", "Ada Obi", { mail: "ada.new@e2e.example", jobTitle: "Matron" }), someone("lee", "Lee Diaz")],
};

globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://login.microsoftonline.com/")) {
    const key = new URLSearchParams(init?.body).get("refresh_token");
    if (!STAFF[key]) return Response.json({ error: "invalid_grant" }, { status: 400 });
    return Response.json({ access_token: key, scope: "https://graph.microsoft.com/User.Read.All" });
  }
  if (url.startsWith("https://graph.microsoft.com/")) {
    return Response.json({ value: STAFF[new Headers(init?.headers).get("authorization")?.replace("Bearer ", "")] ?? [] });
  }
  return real(input, init);
};
