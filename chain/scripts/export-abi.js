const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const contractNames = [
    "HealthRegistry",
    "MedicalRecords",
    "AccessGrants",
    "AuditLog",
  ];
  const destinations = [
    path.join(__dirname, "../../frontend/src/contracts"),
    path.join(__dirname, "../../backend/src/chain"),
  ];

  for (const destination of destinations) {
    fs.mkdirSync(destination, { recursive: true });
  }

  for (const contractName of contractNames) {
    const artifact = await hre.artifacts.readArtifact(contractName);
    for (const destination of destinations) {
      fs.writeFileSync(
        path.join(destination, `${contractName}.json`),
        JSON.stringify(artifact, null, 2)
      );
    }
  }

  console.log("ABIs exportadas para frontend e backend.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
