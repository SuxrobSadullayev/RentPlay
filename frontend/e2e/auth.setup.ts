import { expect, test as setup } from "@playwright/test";
import { account, authFile, freshAuth, localDigits, t, type Role } from "./fixtures";

/**
 * Har rol uchun bir marta haqiqiy kirish formasi orqali kiradi va cookie'larni saqlaydi; qolgan testlar shu
 * holatdan boshlanadi (har testda qayta kirilmaydi). Yangi saqlangan holat bo'lsa — qayta kirilmaydi.
 */
for (const role of ["renter", "host", "admin"] as const satisfies readonly Role[]) {
  setup(`kirish: ${role}`, async ({ page }) => {
    const creds = account(role);
    setup.skip(!creds, `E2E_${role.toUpperCase()}_PHONE / E2E_PASSWORD berilmagan`);
    setup.skip(freshAuth(role), "saqlangan sessiya hali yangi");
    if (!creds) return;

    await page.goto("/uz/login?next=%2Fuz%2Faccount");
    await page.getByRole("tab", { name: t.auth.byPassword }).click();
    // Parol bo'limi (tabpanel) nomi ham "Parol" — maydonlar shu bo'lim ichidan qidiriladi.
    const form = page.getByRole("tabpanel", { name: t.auth.byPassword });
    await form.getByLabel(t.auth.phone).fill(localDigits(creds.phone));
    await form.getByLabel(t.auth.password, { exact: true }).fill(creds.password);
    await form.getByRole("button", { name: t.auth.submitLogin }).click();

    await page.waitForURL("**/uz/account");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.account.title);
    await page.context().storageState({ path: authFile(role) });
  });
}
