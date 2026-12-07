const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("HealthRegistry", function () {
  const Role = {
    None: 0,
    Patient: 1,
    Doctor: 2,
    Lab: 3,
  };

  const Status = {
    None: 0,
    Pending: 1,
    Validated: 2,
    Suspended: 3,
  };

  async function deployRegistry() {
    const [owner, patient, doctor, lab, stranger] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();

    return { registry, owner, patient, doctor, lab, stranger };
  }

  it("registra uma identidade valida para paciente", async function () {
    const { registry, patient } = await deployRegistry();
    const publicKey = ethers.zeroPadValue("0x1234", 32);

    await expect(registry.connect(patient).register(Role.Patient, publicKey))
      .to.emit(registry, "IdentityRegistered")
      .withArgs(patient.address, Role.Patient, publicKey);

    expect(await registry.hasIdentity(patient.address)).to.equal(true);

    const identity = await registry.getIdentity(patient.address);
    expect(identity.role).to.equal(Role.Patient);
    expect(identity.status).to.equal(Status.Validated);
    expect(identity.encPublicKey).to.equal(publicKey);
    expect(identity.registeredAt).to.be.greaterThan(0);
    expect(await registry.isValidated(patient.address, Role.Patient)).to.equal(true);
  });

  it("mantem medico e laboratorio pendentes ate validacao", async function () {
    const { registry, owner, doctor, lab } = await deployRegistry();
    const publicKey = ethers.zeroPadValue("0xabcd", 32);

    await registry.connect(doctor).register(Role.Doctor, publicKey);
    await registry.connect(lab).register(Role.Lab, publicKey);

    expect((await registry.getIdentity(doctor.address)).status).to.equal(Status.Pending);
    expect((await registry.getIdentity(lab.address)).status).to.equal(Status.Pending);
    expect(await registry.isValidated(doctor.address, Role.Doctor)).to.equal(false);

    await registry.connect(owner).validate(doctor.address);
    await registry.connect(owner).validate(lab.address);

    expect(await registry.isValidated(doctor.address, Role.Doctor)).to.equal(true);
    expect(await registry.isValidated(lab.address, Role.Lab)).to.equal(true);
  });

  it("rejeita cadastro duplicado, perfil e chave invalidos", async function () {
    const { registry, patient } = await deployRegistry();
    const publicKey = ethers.zeroPadValue("0x1234", 32);

    await registry.connect(patient).register(Role.Patient, publicKey);

    await expect(
      registry.connect(patient).register(Role.Patient, publicKey),
    ).to.be.revertedWithCustomError(registry, "AlreadyRegistered");

    await expect(
      registry.connect(patient).register(Role.None, publicKey),
    ).to.be.revertedWithCustomError(registry, "AlreadyRegistered");

    const stranger = (await ethers.getSigners())[4];
    await expect(
      registry.connect(stranger).register(Role.None, publicKey),
    ).to.be.revertedWithCustomError(registry, "InvalidRole");

    await expect(
      registry.connect(stranger).register(Role.Patient, ethers.ZeroHash),
    ).to.be.revertedWithCustomError(registry, "InvalidPublicKey");
  });

  it("permite consulta, suspensao e rejeita operacoes sobre identidade inexistente", async function () {
    const { registry, owner, patient, stranger } = await deployRegistry();

    expect(await registry.hasIdentity(stranger.address)).to.equal(false);
    expect((await registry.getIdentity(stranger.address)).status).to.equal(Status.None);

    await expect(
      registry.connect(owner).validate(stranger.address),
    ).to.be.revertedWithCustomError(registry, "IdentityNotFound");

    await expect(
      registry.connect(owner).suspend(stranger.address),
    ).to.be.revertedWithCustomError(registry, "IdentityNotFound");

    const publicKey = ethers.zeroPadValue("0x1234", 32);
    await registry.connect(patient).register(Role.Patient, publicKey);
    await registry.connect(owner).suspend(patient.address);

    expect((await registry.getIdentity(patient.address)).status).to.equal(Status.Suspended);
    expect(await registry.isValidated(patient.address, Role.Patient)).to.equal(false);
  });

  it("impede que usuario comum valide ou suspenda identidades", async function () {
    const { registry, patient, stranger } = await deployRegistry();
    const publicKey = ethers.zeroPadValue("0x1234", 32);

    await registry.connect(patient).register(Role.Patient, publicKey);

    await expect(
      registry.connect(stranger).validate(patient.address),
    ).to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount");

    await expect(
      registry.connect(stranger).suspend(patient.address),
    ).to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount");
  });
});
