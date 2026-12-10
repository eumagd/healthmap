const hre = require("hardhat");

async function main() {
  const [, patient, doctor, lab] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId !== 31337n) {
    throw new Error("Execute o seed somente na rede local HealthMap (chainId 31337).");
  }

  const addresses = require("../../frontend/src/contracts/addresses.json");
  const registryArtifact = require("../../frontend/src/contracts/HealthRegistry.json");
  const registry = new hre.ethers.Contract(
    addresses.HealthRegistry,
    registryArtifact.abi,
    (await hre.ethers.getSigners())[0],
  );

  const identities = [
    [patient, 1, hre.ethers.zeroPadValue("0x11", 32), "João (Paciente)"],
    [doctor, 2, hre.ethers.zeroPadValue("0x22", 32), "Ana Souza (Médica)"],
    [lab, 3, hre.ethers.zeroPadValue("0x33", 32), "Laboratório"],
  ];

  for (const [signer, expectedRole, legacyKey, label] of identities) {
    const current = await registry.getIdentity(signer.address);
    if (current.registeredAt === 0n) {
      throw new Error(
        `${label} ainda não tem identidade. Cadastre essa carteira em /cadastro para registrar a chave derivada pela carteira.`,
      );
    }
    if (Number(current.role) !== expectedRole) {
      throw new Error(`${label}: a carteira local está cadastrada com outro perfil.`);
    }
    if (current.encPublicKey === hre.ethers.ZeroHash) {
      throw new Error(`${label}: a identidade não possui uma chave de criptografia válida.`);
    }
    if (current.encPublicKey.toLowerCase() === legacyKey.toLowerCase()) {
      throw new Error(
        `${label}: esta carteira foi cadastrada por uma versão antiga do seed com chave provisória. Reinicie o nó local, faça deploy e cadastre a carteira pela aplicação.`,
      );
    }
    console.log(`${label}: identidade verificada em ${signer.address}`);
  }

  for (const [signer, label] of [
    [doctor, "Ana Souza"],
    [lab, "O laboratório"],
  ]) {
    const identity = await registry.getIdentity(signer.address);
    if (Number(identity.status) !== 2) {
      await (await registry.validate(signer.address)).wait();
      console.log(`${label}: validado pelo admin.`);
    } else {
      console.log(`${label}: já validado.`);
    }
  }
  console.log(
    "O seed não cadastra carteiras nem envia transações por elas; cadastros e chaves são criados pela MetaMask.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
