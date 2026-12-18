import { APP_URL, PANTRY, sessionCookieValue } from "./fixtures";

/**
 * Vite optimises dependencies on the first server render and reloads, and requests in
 * that window can fail. Load a signed-in page until it renders, before any test runs.
 */
export default async function warmUp() {
  const deadline = Date.now() + 90_000;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${APP_URL}/${PANTRY.id}/shopping`, {
        headers: { cookie: `better-auth.session_token=${sessionCookieValue()}` },
        redirect: "manual",
      });
      if (response.status === 200) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`Pantri didn't render a signed-in page in time (${last})`);
}
