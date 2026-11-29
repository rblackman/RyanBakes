import { getCliClient } from "sanity/cli";

/**
 * Stores the Vercel "Protection Bypass for Automation" secret where the Presentation tool looks for
 * it, so the Studio can load Vercel preview deployments, which Vercel Authentication protects.
 *
 * Run it with `pnpm --filter cms preview:bypass` and paste the secret from the Vercel project's
 * Settings > Deployment Protection. `pnpm --filter cms preview:bypass:remove` deletes the stored secret.
 *
 * The id and type match `@sanity/preview-url-secret` (vercelProtectionBypassSchemaId and
 * vercelProtectionBypassSchemaType). The id contains a dot, so the document is private: only
 * signed-in project members can read it, and it never shows in the Studio's lists.
 */
const documentId = "sanity-preview-url-secret.vercel-protection-bypass";
const documentType = "sanity.vercelProtectionBypass";

async function main() {
	const client = getCliClient({ apiVersion: "2025-02-19" });

	if (process.argv.includes("--remove")) {
		await client.delete(documentId);
		console.log("Removed the Vercel bypass secret. Presentation can no longer open Vercel previews.");
		return;
	}

	const secret = (await readSecret("Vercel Protection Bypass for Automation secret: ")).trim();

	if (!/^\S{16,}$/.test(secret)) {
		console.error(
			"That doesn't look like a Vercel bypass secret (no spaces, at least 16 characters). Nothing was saved.",
		);
		process.exitCode = 1;
		return;
	}

	await client.createOrReplace({ _id: documentId, _type: documentType, secret });
	console.log("Saved. Reload the Studio, then paste a Vercel preview URL into the Presentation address bar.");
}

/**
 * Reads a line without echoing it, so the secret stays out of terminal scrollback and recordings.
 * Piped input (not a terminal) is read whole.
 */
function readSecret(question: string): Promise<string> {
	const { stdin, stdout } = process;

	if (!stdin.isTTY) {
		return new Promise((resolve, reject) => {
			let input = "";
			stdin.setEncoding("utf8");
			stdin.on("data", (chunk: string) => {
				input += chunk;
			});
			stdin.on("end", () => resolve(input.split(/\r?\n/)[0] ?? ""));
			stdin.on("error", reject);
		});
	}

	return new Promise((resolve) => {
		let input = "";
		stdout.write(question);
		stdin.setRawMode(true);
		stdin.setEncoding("utf8");
		stdin.resume();

		const finish = () => {
			stdin.setRawMode(false);
			stdin.pause();
			stdin.off("data", onData);
			stdout.write("\n");
		};

		const onData = (chunk: string) => {
			for (const char of chunk) {
				if (char === "\r" || char === "\n") {
					finish();
					resolve(input);
					return;
				}
				if (char === "\u0003") {
					// Ctrl+C: put the terminal back before leaving.
					finish();
					process.exit(130);
				}
				if (char === "\u007f" || char === "\b") {
					input = input.slice(0, -1);
				} else if (char >= " ") {
					input += char;
				}
			}
		};

		stdin.on("data", onData);
	});
}

main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});
