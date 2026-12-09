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

  const registryFactory = await hre.ethers.getContractFactory("HealthRegistry");
  const registry = await registryFactory.deploy();
  await registry.waitForDeployment();
  addresses.HealthRegistry = await registry.getAddress();

  const recordsFactory = await hre.ethers.getContractFactory("MedicalRecords");
  const records = await recordsFactory.deploy(addresses.HealthRegistry);
  await records.waitForDeployment();
  addresses.MedicalRecords = await records.getAddress();

  const grantsFactory = await hre.ethers.getContractFactory("AccessGrants");
  const grants = await grantsFactory.deploy(
    addresses.HealthRegistry,
    addresses.MedicalRecords
  );
  await grants.waitForDeployment();
  addresses.AccessGrants = await grants.getAddress();
  await (await records.setAccessGrants(addresses.AccessGrants)).wait();

  for (const contractName of ["AuditLog"]) {
    const contractFactory = await hre.ethers.getContractFactory(contractName);
    const contract = await contractFactory.deploy();
    await contract.waitForDeployment();
    addresses[contractName] = await contract.getAddress();
  }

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
