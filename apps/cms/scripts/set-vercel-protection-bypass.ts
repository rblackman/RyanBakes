import { createInterface } from "node:readline/promises";
import { getCliClient } from "sanity/cli";

/**
 * Stores the Vercel "Protection Bypass for Automation" secret where the Presentation tool looks for
 * it, so the Studio can load Vercel preview deployments, which Vercel Authentication protects.
 *
 * Run it with `pnpm --filter cms preview:bypass` and paste the secret from the Vercel project's
 * Settings > Deployment Protection. Run it with `--remove` to delete the stored secret.
 *
 * The id and type match `@sanity/preview-url-secret` (vercelProtectionBypassSchemaId and
 * vercelProtectionBypassSchemaType). The id contains a dot, so the document is private: only
 * signed-in project members can read it, and it never shows in the Studio's lists.
 */
const documentId = "sanity-preview-url-secret.vercel-protection-bypass";
const documentType = "sanity.vercelProtectionBypass";

const client = getCliClient({ apiVersion: "2025-02-19" });

if (process.argv.includes("--remove")) {
	await client.delete(documentId);
	console.log("Removed the Vercel bypass secret. Presentation can no longer open Vercel previews.");
	process.exit(0);
}

const prompt = createInterface({ input: process.stdin, output: process.stdout });
const secret = (await prompt.question("Vercel Protection Bypass for Automation secret: ")).trim();
prompt.close();

if (!/^\S{16,}$/.test(secret)) {
	console.error(
		"That doesn't look like a Vercel bypass secret (no spaces, at least 16 characters). Nothing was saved.",
	);
	process.exit(1);
}

await client.createOrReplace({ _id: documentId, _type: documentType, secret });
console.log("Saved. Reload the Studio, then paste a Vercel preview URL into the Presentation address bar.");
