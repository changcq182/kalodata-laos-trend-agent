import { spawnSync } from "child_process";

const steps = [
  ["Collect products", "npm", ["run", "collect-explore-products"]],
  ["Evaluate products", "npm", ["run", "evaluate-products"]],
  ["Export report", "npm", ["run", "export-report"]]
];

for (const [label, command, args] of steps) {
  console.log(`\n=== ${label} ===`);

const result = spawnSync(command, args, {
  stdio: "inherit",
  shell: false
});

  if (result.status !== 0) {
    console.error(`Step failed: ${label}`);
    process.exit(result.status || 1);
  }
}

console.log("\nPipeline completed successfully.");
