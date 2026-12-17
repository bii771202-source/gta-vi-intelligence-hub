import { runOllamaSmokeTest } from "./ollama-intake.ts";

runOllamaSmokeTest().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
