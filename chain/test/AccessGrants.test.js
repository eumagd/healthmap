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

  async function deployContracts() {
    const [owner, patient, anotherPatient, doctor, lab, stranger, pendingDoctor] =
      await ethers.getSigners();
    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();

    const AuditLog = await ethers.getContractFactory("AuditLog");
    const auditLog = await AuditLog.deploy();
    await auditLog.waitForDeployment();

    const Grants = await ethers.getContractFactory("AccessGrants");
    const grants = await Grants.deploy(await registry.getAddress(), await auditLog.getAddress());
    await grants.waitForDeployment();

    const Records = await ethers.getContractFactory("MedicalRecords");
    const records = await Records.deploy(
      await registry.getAddress(),
      await grants.getAddress(),
      await auditLog.getAddress(),
    );
    await records.waitForDeployment();
    await grants.setMedicalRecords(await records.getAddress());
    await auditLog.setWriter(await grants.getAddress(), true);
    await auditLog.setWriter(await records.getAddress(), true);

    const publicKey = ethers.zeroPadValue("0x10", 32);
    await registry.connect(patient).register(RegistryRole.Patient, publicKey);
    await registry.connect(anotherPatient).register(RegistryRole.Patient, publicKey);
    await registry.connect(doctor).register(RegistryRole.Doctor, publicKey);
    await registry.connect(lab).register(RegistryRole.Lab, publicKey);
    await registry.connect(pendingDoctor).register(RegistryRole.Doctor, publicKey);
    await registry.connect(owner).validate(doctor.address);
    await registry.connect(owner).validate(lab.address);

    await records.connect(lab).addRecord(
      patient.address,
      Category.Exam,
      ethers.keccak256(ethers.toUtf8Bytes("exame-1")),
      "local:exame-1",
    );
    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Diagnosis,
      Permission.Write,
      BigInt((await time.latest()) + 3600),
      [],
    );
    await records.connect(doctor).addRecord(
      patient.address,
      Category.Diagnosis,
      ethers.keccak256(ethers.toUtf8Bytes("diagnostico-1")),
      "local:diagnostico-1",
    );
    await records.connect(lab).addRecord(
      anotherPatient.address,
      Category.Exam,
      ethers.keccak256(ethers.toUtf8Bytes("exame-outro-paciente")),
      "local:exame-outro-paciente",
    );

    return {
      registry,
      auditLog,
      records,
      grants,
      owner,
      patient,
      anotherPatient,
      doctor,
      lab,
      stranger,
      pendingDoctor,
    };
  }

  async function futureExpiration() {
    return BigInt((await time.latest()) + 3600);
  }

  it("cria concessao com token de referencia, categorias, permissoes e prazo", async function () {
    const { grants, auditLog, patient, doctor } = await deployContracts();
    const categoriesMask = (1 << Category.Exam) | (1 << Category.Diagnosis);
    const expiresAt = await futureExpiration();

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
      .withArgs(2, patient.address, doctor.address, categoriesMask, Permission.Read, expiresAt)
      .and.to.emit(auditLog, "AuditEntry")
      .withArgs(patient.address, patient.address, 2, 2, (timestamp) => timestamp > 0);

    const grant = await grants.getGrant(2);
    expect(grant.patient).to.equal(patient.address);
    expect(grant.grantee).to.equal(doctor.address);
    expect(grant.categoriesMask).to.equal(categoriesMask);
    expect(grant.permissions).to.equal(Permission.Read);
    expect(grant.expiresAt).to.equal(expiresAt);
    expect(grant.revoked).to.equal(false);
    expect(await grants.isGrantActive(2)).to.equal(true);
  });

  it("valida beneficiario, categoria, registro, permissão e status atualizado on-chain", async function () {
    const { registry, grants, owner, patient, doctor } = await deployContracts();
    const expiresAt = await futureExpiration();
    const examMask = 1 << Category.Exam;

    await grants.connect(patient).grantAccess(
      doctor.address,
      examMask,
      Permission.Read | Permission.Write,
      expiresAt,
      [],
    );

    expect(await grants.checkAccess(2, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(true);
    expect(await grants.checkAccess(2, doctor.address, 1, Category.Exam, Permission.Write)).to.equal(true);
    expect(await grants.checkAccess(2, (await ethers.getSigners())[4].address, 1, Category.Exam, Permission.Read)).to.equal(false);
    expect(await grants.checkAccess(2, doctor.address, 2, Category.Diagnosis, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, Permission.Read)).to.equal(true);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Diagnosis, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, 0)).to.equal(false);

    await registry.connect(owner).suspend(doctor.address);
    expect(await grants.checkAccess(2, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, Permission.Read)).to.equal(false);
  });

  it("limita concessao a registros selecionados do paciente e categoria", async function () {
    const { grants, patient, anotherPatient, doctor } = await deployContracts();
    const expiresAt = await futureExpiration();

    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Exam,
      Permission.Read,
      expiresAt,
      [1],
    );

    expect(await grants.getGrantRecordIds(2)).to.deep.equal([1n]);
    expect(await grants.checkAccess(2, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(true);
    expect(await grants.checkAccess(2, doctor.address, 2, Category.Diagnosis, Permission.Read)).to.equal(false);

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

  it("restringe concessoes a paciente validado e medico validado", async function () {
    const { grants, patient, doctor, lab, stranger, pendingDoctor } = await deployContracts();
    const expiresAt = await futureExpiration();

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
        lab.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidGrantee");
    await expect(
      grants.connect(patient).grantAccess(
        pendingDoctor.address,
        1 << Category.Exam,
        Permission.Read,
        expiresAt,
        [],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidGrantee");
  });

  it("revoga apenas pelo paciente e bloqueia consultas após revogação", async function () {
    const { grants, auditLog, patient, doctor } = await deployContracts();
    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Exam,
      Permission.Read,
      await futureExpiration(),
      [],
    );

    await expect(
      grants.connect(doctor).revokeAccess(2),
    ).to.be.revertedWithCustomError(grants, "UnauthorizedRevocation");
    await expect(
      grants.connect(patient).revokeAccess(2),
    )
      .to.emit(grants, "AccessRevoked")
      .withArgs(2, patient.address)
      .and.to.emit(auditLog, "AuditEntry")
      .withArgs(patient.address, patient.address, 3, 2, (timestamp) => timestamp > 0);

    expect(await grants.isGrantActive(2)).to.equal(false);
    expect(await grants.checkAccess(2, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, Permission.Read)).to.equal(false);
    await expect(
      grants.connect(patient).revokeAccess(2),
    ).to.be.revertedWithCustomError(grants, "GrantAlreadyRevoked");
  });

  it("rejeita máscaras, permissões e expirações inválidas ou além de 365 dias", async function () {
    const { grants, patient, doctor } = await deployContracts();
    const expiresAt = await futureExpiration();

    await expect(
      grants.connect(patient).grantAccess(doctor.address, 0, Permission.Read, expiresAt, []),
    ).to.be.revertedWithCustomError(grants, "InvalidCategories");
    await expect(
      grants.connect(patient).grantAccess(doctor.address, 8, Permission.Read, expiresAt, []),
    ).to.be.revertedWithCustomError(grants, "InvalidCategories");
    await expect(
      grants.connect(patient).grantAccess(doctor.address, 1, 0, Permission.Read, []),
    ).to.be.revertedWithCustomError(grants, "InvalidPermissions");
    await expect(
      grants.connect(patient).grantAccess(doctor.address, 1, 4, expiresAt, []),
    ).to.be.revertedWithCustomError(grants, "InvalidPermissions");
    await expect(
      grants.connect(patient).grantAccess(
        doctor.address,
        1,
        Permission.Read,
        BigInt(await time.latest()),
        [],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidExpiration");
    await expect(
      grants.connect(patient).grantAccess(
        doctor.address,
        1,
        Permission.Read,
        BigInt((await time.latest()) + 365 * 24 * 60 * 60 + 2),
        [],
      ),
    ).to.be.revertedWithCustomError(grants, "InvalidExpiration");

    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Exam,
      Permission.Read,
      expiresAt,
      [],
    );
    await time.increaseTo(expiresAt);
    expect(await grants.isGrantActive(2)).to.equal(false);
    expect(await grants.checkAccess(2, doctor.address, 1, Category.Exam, Permission.Read)).to.equal(false);
    expect(await grants.hasPermission(patient.address, doctor.address, Category.Exam, Permission.Read)).to.equal(false);
  });

  it("valida endereço do registry e configuração única de MedicalRecords", async function () {
    const Grants = await ethers.getContractFactory("AccessGrants");
    const Records = await ethers.getContractFactory("MedicalRecords");
    const [owner] = await ethers.getSigners();

    const AuditLog = await ethers.getContractFactory("AuditLog");
    const auditLog = await AuditLog.deploy();
    await auditLog.waitForDeployment();

    await expect(
      Grants.deploy(ethers.ZeroAddress, await auditLog.getAddress()),
    ).to.be.revertedWithCustomError(Grants, "InvalidRegistry");
    await expect(
      Grants.deploy(owner.address, await auditLog.getAddress()),
    ).to.be.revertedWithCustomError(Grants, "InvalidRegistry");

    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();
    const grants = await Grants.deploy(await registry.getAddress(), await auditLog.getAddress());
    await grants.waitForDeployment();

    await expect(
      grants.setMedicalRecords(owner.address),
    ).to.be.revertedWithCustomError(grants, "InvalidMedicalRecords");
    await expect(
      grants.setMedicalRecords(ethers.ZeroAddress),
    ).to.be.revertedWithCustomError(grants, "InvalidMedicalRecords");
    const records = await Records.deploy(
      await registry.getAddress(),
      await grants.getAddress(),
      await auditLog.getAddress(),
    );
    await records.waitForDeployment();
    await grants.setMedicalRecords(await records.getAddress());
    await expect(
      grants.setMedicalRecords(await records.getAddress()),
    ).to.be.revertedWithCustomError(grants, "MedicalRecordsAlreadySet");
  });

  it("rejeita configuração de MedicalRecords por não-dono antes da configuração", async function () {
    const [owner, nonOwner] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();
    const AuditLog = await ethers.getContractFactory("AuditLog");
    const auditLog = await AuditLog.deploy();
    await auditLog.waitForDeployment();

    const Grants = await ethers.getContractFactory("AccessGrants");
    const grants = await Grants.deploy(await registry.getAddress(), await auditLog.getAddress());
    await grants.waitForDeployment();

    const Records = await ethers.getContractFactory("MedicalRecords");
    const records = await Records.deploy(
      await registry.getAddress(),
      await grants.getAddress(),
      await auditLog.getAddress(),
    );
    await records.waitForDeployment();
    const recordsAddress = await records.getAddress();

    expect(await grants.owner()).to.equal(owner.address);
    expect(await grants.medicalRecords()).to.equal(ethers.ZeroAddress);
    await expect(
      grants.connect(nonOwner).setMedicalRecords(recordsAddress),
    )
      .to.be.revertedWithCustomError(grants, "UnauthorizedMedicalRecordsSetter");
    expect(await grants.medicalRecords()).to.equal(ethers.ZeroAddress);
  });

  it("restringe a configuração ao implantador após configurar e preserva o endereço", async function () {
    const [owner, nonOwner] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();
    const AuditLog = await ethers.getContractFactory("AuditLog");
    const auditLog = await AuditLog.deploy();
    await auditLog.waitForDeployment();

    const Grants = await ethers.getContractFactory("AccessGrants");
    const grants = await Grants.deploy(await registry.getAddress(), await auditLog.getAddress());
    await grants.waitForDeployment();

    const Records = await ethers.getContractFactory("MedicalRecords");
    const records = await Records.deploy(
      await registry.getAddress(),
      await grants.getAddress(),
      await auditLog.getAddress(),
    );
    await records.waitForDeployment();
    const configuredAddress = await records.getAddress();
    await grants.connect(owner).setMedicalRecords(configuredAddress);

    const anotherRecords = await Records.deploy(
      await registry.getAddress(),
      await grants.getAddress(),
      await auditLog.getAddress(),
    );
    await anotherRecords.waitForDeployment();

    await expect(
      grants.connect(nonOwner).setMedicalRecords(await anotherRecords.getAddress()),
    )
      .to.be.revertedWithCustomError(grants, "UnauthorizedMedicalRecordsSetter");
    expect(await grants.medicalRecords()).to.equal(configuredAddress);
  });

  it("não transfere ao novo owner a permissão de configurar MedicalRecords", async function () {
    const [deployer, successor] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();
    const AuditLog = await ethers.getContractFactory("AuditLog");
    const auditLog = await AuditLog.deploy();
    await auditLog.waitForDeployment();

    const Grants = await ethers.getContractFactory("AccessGrants");
    const grants = await Grants.deploy(await registry.getAddress(), await auditLog.getAddress());
    await grants.waitForDeployment();
    await grants.transferOwnership(successor.address);

    const Records = await ethers.getContractFactory("MedicalRecords");
    const records = await Records.deploy(
      await registry.getAddress(),
      await grants.getAddress(),
      await auditLog.getAddress(),
    );
    await records.waitForDeployment();

    await expect(
      grants.connect(successor).setMedicalRecords(await records.getAddress()),
    ).to.be.revertedWithCustomError(grants, "UnauthorizedMedicalRecordsSetter");
    await grants.connect(deployer).setMedicalRecords(await records.getAddress());
    expect(await grants.medicalRecords()).to.equal(await records.getAddress());
  });
});
