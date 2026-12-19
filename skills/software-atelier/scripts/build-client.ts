import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const skillRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(skillRoot, ".tmp");

export async function buildClient(): Promise<void> {
  await mkdir(outDir, { recursive: true });

  const jsResult = await Bun.build({
    entrypoints: [join(skillRoot, "src/infrastructure/web/client/main.tsx")],
    outdir: outDir,
    naming: "client.js",
    target: "browser",
    minify: false,
    sourcemap: "inline",
  });

  if (!jsResult.success) {
    const messages = jsResult.logs.map((l) => l.message).join("\n");
    throw new Error(`Client JS build failed:\n${messages}`);
  }

  const cssProc = Bun.spawn(
    [
      "bunx",
      "@tailwindcss/cli",
      "-i",
      join(skillRoot, "src/infrastructure/web/client/styles.css"),
      "-o",
      join(outDir, "styles.css"),
    ],
    { cwd: skillRoot, stdout: "pipe", stderr: "pipe" },
  );

  const exitCode = await cssProc.exited;
  if (exitCode !== 0) {
    const stderr = await new Response(cssProc.stderr).text();
    throw new Error(`Tailwind CSS build failed (exit ${exitCode}):\n${stderr}`);
  }
}

if (import.meta.main) {
  await buildClient();
  console.log("Built .tmp/client.js and .tmp/styles.css");
}
