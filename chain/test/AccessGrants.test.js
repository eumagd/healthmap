const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("AccessGrants", function () {
  const RegistryRole = {
    Patient: 1,
    Doctor: 2,
    Lab: 3,
  };

  const Category = {
    Exam: 0,
    Diagnosis: 1,
    Prescription: 2,
  };

  const Permission = {
    Read: 1,
    Write: 2,
  };

  async function futureExpiration() {
    return BigInt((await time.latest()) + 3600);
  }

  async function deployContracts() {
    const [owner, patient, anotherPatient, doctor, lab, stranger] =
      await ethers.getSigners();
    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();

    const Records = await ethers.getContractFactory("MedicalRecords");
    const records = await Records.deploy(await registry.getAddress());
    await records.waitForDeployment();

    const Grants = await ethers.getContractFactory("AccessGrants");
    const grants = await Grants.deploy(
      await registry.getAddress(),
      await records.getAddress(),
    );
    await grants.waitForDeployment();
    await records.setAccessGrants(await grants.getAddress());

    const publicKey = ethers.zeroPadValue("0x10", 32);
    await registry.connect(patient).register(RegistryRole.Patient, publicKey);
    await registry.connect(anotherPatient).register(RegistryRole.Patient, publicKey);
    await registry.connect(doctor).register(RegistryRole.Doctor, publicKey);
    await registry.connect(lab).register(RegistryRole.Lab, publicKey);
    await registry.connect(owner).validate(doctor.address);
    await registry.connect(owner).validate(lab.address);

    const seedGrantId = await grants.connect(patient).grantAccess.staticCall(
      doctor.address,
      1 << Category.Diagnosis,
      Permission.Write,
      await futureExpiration(),
      [],
    );
    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Diagnosis,
      Permission.Write,
      await futureExpiration(),
      [],
    );

    await records.connect(lab).addRecord(
      patient.address,
      Category.Exam,
      ethers.keccak256(ethers.toUtf8Bytes("exame-1")),
      "ipfs://exame-1",
    );
    await records.connect(doctor).addRecord(
      patient.address,
      Category.Diagnosis,
      ethers.keccak256(ethers.toUtf8Bytes("diagnostico-1")),
      "ipfs://diagnostico-1",
    );
    await records.connect(lab).addRecord(
      anotherPatient.address,
      Category.Exam,
      ethers.keccak256(ethers.toUtf8Bytes("exame-outro-paciente")),
      "ipfs://exame-outro-paciente",
    );
    await grants.connect(patient).revokeAccess(seedGrantId);

    return { registry, records, grants, owner, patient, anotherPatient, doctor, lab, stranger };
  }

  it("cria concessao com token de referencia, categorias, permissoes e prazo", async function () {
    const { grants, patient, doctor } = await deployContracts();
    const categoriesMask = (1 << Category.Exam) | (1 << Category.Diagnosis);
    const expiresAt = await futureExpiration();
    const grantId = await grants.connect(patient).grantAccess.staticCall(
      doctor.address,
      categoriesMask,
      Permission.Read,
      expiresAt,
      [],
    );

    await expect(
      grants.connect(patient).grantAccess(
        doctor.address,
        categoriesMask,
        Permission.Read,
        expiresAt,
        [],
      ),
    )
      .to.emit(grants, "AccessGranted")
      .withArgs(grantId, patient.address, doctor.address, categoriesMask, Permission.Read, expiresAt);

    const grant = await grants.getGrant(grantId);
    expect(grant.id).to.equal(grantId);
    expect(grant.patient).to.equal(patient.address);
    expect(grant.grantee).to.equal(doctor.address);
    expect(grant.categoriesMask).to.equal(categoriesMask);
    expect(grant.permissions).to.equal(Permission.Read);
    expect(grant.expiresAt).to.equal(expiresAt);
    expect(grant.revoked).to.equal(false);
    expect(await grants.isGrantActive(grantId)).to.equal(true);
  });

  it("valida acesso por beneficiario, categoria, registro e permissao", async function () {
    const { registry, grants, owner, patient, doctor, lab } = await deployContracts();
    const expiresAt = await futureExpiration();
    const examMask = 1 << Category.Exam;
    const doctorGrantId = await grants.connect(patient).grantAccess.staticCall(
      doctor.address,
      examMask,
      Permission.Read | Permission.Write,
      expiresAt,
      [],
    );

    await grants.connect(patient).grantAccess(
      doctor.address,
      examMask,
      Permission.Read | Permission.Write,
      expiresAt,
      [],
    );

    expect(await grants.checkAccess(doctorGrantId, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(true);
    expect(await grants.checkAccess(doctorGrantId, doctor.address, 1, Category.Exam, Permission.Write)).to.equal(true);
    expect(await grants.checkAccess(doctorGrantId, lab.address, 1, Category.Exam, Permission.Read)).to.equal(false);
    expect(await grants.checkAccess(doctorGrantId, doctor.address, 2, Category.Diagnosis, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, Permission.Read)).to.equal(true);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Diagnosis, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, 0)).to.equal(false);

    await registry.connect(owner).suspend(doctor.address);
    expect(await grants.checkAccess(doctorGrantId, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, Permission.Read)).to.equal(false);

    const labGrantId = await grants.connect(patient).grantAccess.staticCall(
      lab.address,
      1 << Category.Exam,
      Permission.Read,
      await futureExpiration(),
      [],
    );
    await grants.connect(patient).grantAccess(
      lab.address,
      1 << Category.Exam,
      Permission.Read,
      await futureExpiration(),
      [],
    );
    expect(await grants.checkAccess(labGrantId, lab.address, 1, Category.Exam, Permission.Read)).to.equal(true);
  });

  it("limita concessao a registros selecionados do paciente e categoria", async function () {
    const { grants, patient, anotherPatient, doctor } = await deployContracts();
    const expiresAt = await futureExpiration();
    const grantId = await grants.connect(patient).grantAccess.staticCall(
      doctor.address,
      1 << Category.Exam,
      Permission.Read,
      expiresAt,
      [1],
    );

    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Exam,
      Permission.Read,
      expiresAt,
      [1],
    );

    expect(await grants.getGrantRecordIds(grantId)).to.deep.equal([1n]);
    expect(await grants.checkAccess(grantId, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(true);
    expect(await grants.checkAccess(grantId, doctor.address, 2, Category.Diagnosis, Permission.Read)).to.equal(false);

    await expect(
      grants.connect(patient).grantAccess(
        doctor.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [3],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidRecordScope");

    await expect(
      grants.connect(patient).grantAccess(
        doctor.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [2],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidRecordScope");

    await expect(
      grants.connect(patient).grantAccess(
        doctor.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [1, 1],
      ),
    ).to.be.revertedWithCustomError(grants, "DuplicateRecordId");

    await expect(
      grants.connect(anotherPatient).grantAccess(
        doctor.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [1],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidRecordScope");
  });

  it("restringe criacao e revogacao a identidades autorizadas e ao paciente", async function () {
    const { grants, patient, doctor, stranger } = await deployContracts();
    const expiresAt = await futureExpiration();
    const grantId = await grants.connect(patient).grantAccess.staticCall(
      doctor.address,
      1 << Category.Exam,
      Permission.Read,
      expiresAt,
      [],
    );

    await expect(
      grants.connect(stranger).grantAccess(
        doctor.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidPatient");

    await expect(
      grants.connect(patient).grantAccess(
        stranger.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidGrantee");

    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Exam,
      Permission.Read,
      expiresAt,
      [],
    );

    await expect(
      grants.connect(doctor).revokeAccess(grantId),
    ).to.be.revertedWithCustomError(grants, "UnauthorizedRevocation");

    await expect(
      grants.connect(patient).revokeAccess(grantId),
    )
      .to.emit(grants, "AccessRevoked")
      .withArgs(grantId, patient.address);

    expect(await grants.isGrantActive(grantId)).to.equal(false);
    expect(await grants.checkAccess(grantId, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(false);
    await expect(
      grants.connect(patient).revokeAccess(grantId),
    ).to.be.revertedWithCustomError(grants, "GrantAlreadyRevoked");
  });

  it("rejeita mascaras, permissoes e prazos invalidos e expira concessoes", async function () {
    const { grants, patient, doctor } = await deployContracts();
    const expiresAt = await futureExpiration();
    const grantId = await grants.connect(patient).grantAccess.staticCall(
      doctor.address,
      1,
      Permission.Read,
      expiresAt,
      [],
    );

    await expect(
      grants.connect(patient).grantAccess(doctor.address, 0, Permission.Read, expiresAt, []),
    ).to.be.revertedWithCustomError(grants, "InvalidCategories");
    await expect(
      grants.connect(patient).grantAccess(doctor.address, 8, Permission.Read, expiresAt, []),
    ).to.be.revertedWithCustomError(grants, "InvalidCategories");
    await expect(
      grants.connect(patient).grantAccess(doctor.address, 1, 0, expiresAt, []),
    ).to.be.revertedWithCustomError(grants, "InvalidPermissions");
    await expect(
      grants.connect(patient).grantAccess(doctor.address, 1, 4, expiresAt, []),
    ).to.be.revertedWithCustomError(grants, "InvalidPermissions");
    await expect(
      grants.connect(patient).grantAccess(doctor.address, 1, Permission.Read, BigInt(await time.latest()), []),
    ).to.be.revertedWithCustomError(grants, "InvalidExpiration");

    await grants.connect(patient).grantAccess(
      doctor.address,
      1,
      Permission.Read,
      expiresAt,
      [],
    );
    await time.increaseTo(expiresAt);

    expect(await grants.isGrantActive(grantId)).to.equal(false);
    expect(await grants.checkAccess(grantId, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(false);
  });

  it("rejeita enderecos de contratos invalidos no construtor", async function () {
    const Grants = await ethers.getContractFactory("AccessGrants");
    const [owner] = await ethers.getSigners();

    await expect(
      Grants.deploy(ethers.ZeroAddress, ethers.ZeroAddress),
    ).to.be.revertedWithCustomError(Grants, "InvalidRegistry");
    await expect(
      Grants.deploy(owner.address, owner.address),
    ).to.be.revertedWithCustomError(Grants, "InvalidRegistry");
  });
});
