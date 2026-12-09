const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function exportArtifacts(contractNames, chainId) {
  const destinations = [
    path.join(__dirname, "../../frontend/src/contracts"),
    path.join(__dirname, "../../backend/src/chain"),
  ];

  for (const destination of destinations) {
    fs.mkdirSync(destination, { recursive: true });
  }

  const addresses = { chainId: Number(chainId) };

  for (const contractName of contractNames) {
    const artifact = await hre.artifacts.readArtifact(contractName);
    for (const destination of destinations) {
      fs.writeFileSync(
        path.join(destination, `${contractName}.json`),
        JSON.stringify(artifact, null, 2)
      );
    }
  }

  for (const destination of destinations) {
    fs.writeFileSync(
      path.join(destination, "addresses.json"),
      JSON.stringify(addresses, null, 2)
    );
  }
}

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  const addresses = {};

  const auditLogFactory = await hre.ethers.getContractFactory("AuditLog");
  const auditLog = await auditLogFactory.deploy();
  await auditLog.waitForDeployment();
  addresses.AuditLog = await auditLog.getAddress();

  const registryFactory = await hre.ethers.getContractFactory("HealthRegistry");
  const registry = await registryFactory.deploy();
  await registry.waitForDeployment();
  addresses.HealthRegistry = await registry.getAddress();

  const grantsFactory = await hre.ethers.getContractFactory("AccessGrants");
  const grants = await grantsFactory.deploy(
    addresses.HealthRegistry,
    addresses.AuditLog
  );
  await grants.waitForDeployment();
  addresses.AccessGrants = await grants.getAddress();

  const recordsFactory = await hre.ethers.getContractFactory("MedicalRecords");
  const records = await recordsFactory.deploy(
    addresses.HealthRegistry,
    addresses.AccessGrants,
    addresses.AuditLog
  );
  await records.waitForDeployment();
  addresses.MedicalRecords = await records.getAddress();

  await grants.setMedicalRecords(addresses.MedicalRecords);
  await auditLog.setWriter(addresses.MedicalRecords, true);
  await auditLog.setWriter(addresses.AccessGrants, true);

  addresses.chainId = Number(network.chainId);

  const destinations = [
    path.join(__dirname, "../../frontend/src/contracts"),
    path.join(__dirname, "../../backend/src/chain"),
  ];
  for (const destination of destinations) {
    fs.mkdirSync(destination, { recursive: true });
  }

  for (const contractName of Object.keys(addresses).filter((name) => name !== "chainId")) {
    const artifact = await hre.artifacts.readArtifact(contractName);
    for (const destination of destinations) {
      fs.writeFileSync(
        path.join(destination, `${contractName}.json`),
        JSON.stringify(artifact, null, 2)
      );
    }
  }

  for (const destination of destinations) {
    fs.writeFileSync(
      path.join(destination, "addresses.json"),
      JSON.stringify(addresses, null, 2)
    );
  }

  console.log(`HealthMap implanted na chain ${network.chainId}`);
  console.log(`Deployer: ${deployer.address}`);
  console.log(JSON.stringify(addresses, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
