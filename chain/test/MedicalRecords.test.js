const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("MedicalRecords", function () {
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
    const [owner, patient, doctor, lab, otherDoctor, stranger] =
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

    const patientKey = ethers.zeroPadValue("0x10", 32);
    const doctorKey = ethers.zeroPadValue("0x20", 32);
    const labKey = ethers.zeroPadValue("0x30", 32);

    await registry.connect(patient).register(RegistryRole.Patient, patientKey);
    await registry.connect(doctor).register(RegistryRole.Doctor, doctorKey);
    await registry.connect(lab).register(RegistryRole.Lab, labKey);
    await registry.connect(otherDoctor).register(RegistryRole.Doctor, doctorKey);
    await registry.connect(owner).validate(doctor.address);
    await registry.connect(owner).validate(otherDoctor.address);
    await registry.connect(owner).validate(lab.address);

    return {
      registry,
      auditLog,
      grants,
      records,
      owner,
      patient,
      doctor,
      lab,
      otherDoctor,
      stranger,
    };
  }

  async function grantWrite(grants, patient, doctor, category = Category.Diagnosis) {
    const expiresAt = BigInt((await time.latest()) + 3600);
    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << category,
      Permission.Write,
      expiresAt,
      [],
    );
  }

  function hash(value) {
    return ethers.keccak256(ethers.toUtf8Bytes(value));
  }

  it("permite ao laboratorio criar exame e ao medico com WRITE criar diagnostico", async function () {
    const { grants, auditLog, records, patient, doctor, lab } = await deployContracts();
    const examHash = hash("exame-cifrado");
    const examRef = "local:exame-1";

    await expect(
      records.connect(lab).addRecord(patient.address, Category.Exam, examHash, examRef),
    )
      .to.emit(records, "RecordAdded")
      .withArgs(1, patient.address, lab.address, Category.Exam, examHash, examRef, (value) => value > 0, 0)
      .and.to.emit(auditLog, "AuditEntry")
      .withArgs(patient.address, lab.address, 0, 1, (timestamp) => timestamp > 0);

    await grantWrite(grants, patient, doctor);
    await records.connect(doctor).addRecord(
      patient.address,
      Category.Diagnosis,
      hash("diagnostico-cifrado"),
      "local:diagnostico-1",
    );

    expect(await records.recordCount()).to.equal(2);
    expect(await records.getPatientRecordIds(patient.address)).to.deep.equal([1n, 2n]);
  });

  it("rejeita medico sem concessao, com READ ou com concessao para outra categoria", async function () {
    const { grants, auditLog, records, patient, doctor } = await deployContracts();
    const diagnosisHash = hash("diagnostico");

    await expect(
      records.connect(doctor).addRecord(
        patient.address,
        Category.Diagnosis,
        diagnosisHash,
        "local:sem-grant",
      ),
    ).to.be.revertedWithCustomError(records, "MissingWritePermission");

    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Diagnosis,
      Permission.Read,
      BigInt((await time.latest()) + 3600),
      [],
    );
    await expect(
      records.connect(doctor).addRecord(
        patient.address,
        Category.Diagnosis,
        diagnosisHash,
        "local:read-only",
      ),
    ).to.be.revertedWithCustomError(records, "MissingWritePermission");

    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Prescription,
      Permission.Write,
      BigInt((await time.latest()) + 3600),
      [],
    );
    await expect(
      records.connect(doctor).addRecord(
        patient.address,
        Category.Diagnosis,
        diagnosisHash,
        "local:wrong-category",
      ),
    ).to.be.revertedWithCustomError(records, "MissingWritePermission");
  });

  it("nega escrita por concessoes expiradas ou revogadas", async function () {
    const { grants, records, patient, doctor } = await deployContracts();
    const expiresAt = BigInt((await time.latest()) + 60);
    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Diagnosis,
      Permission.Write,
      expiresAt,
      [],
    );
    await time.increaseTo(expiresAt);

    await expect(
      records.connect(doctor).addRecord(
        patient.address,
        Category.Diagnosis,
        hash("expirado"),
        "local:expirado",
      ),
    ).to.be.revertedWithCustomError(records, "MissingWritePermission");

    const activeExpiration = BigInt((await time.latest()) + 3600);
    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Diagnosis,
      Permission.Write,
      activeExpiration,
      [],
    );
    await grants.connect(patient).revokeAccess(2);

    await expect(
      records.connect(doctor).addRecord(
        patient.address,
        Category.Diagnosis,
        hash("revogado"),
        "local:revogado",
      ),
    ).to.be.revertedWithCustomError(records, "MissingWritePermission");
  });

  it("restringe categorias e cria registros apenas para pacientes e autores validados", async function () {
    const { registry, records, owner, patient, doctor, lab, stranger } =
      await deployContracts();
    const diagnosisHash = hash("registro");

    await expect(
      records.connect(doctor).addRecord(
        patient.address,
        Category.Exam,
        diagnosisHash,
        "local:medico-exame",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidCategory");
    await expect(
      records.connect(lab).addRecord(
        patient.address,
        Category.Diagnosis,
        diagnosisHash,
        "local:lab-diagnostico",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidCategory");
    await expect(
      records.connect(patient).addRecord(
        patient.address,
        Category.Diagnosis,
        diagnosisHash,
        "local:paciente",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidAuthor");
    await expect(
      records.connect(lab).addRecord(
        stranger.address,
        Category.Exam,
        diagnosisHash,
        "local:paciente-invalido",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidPatient");

    await registry.connect(stranger).register(
      RegistryRole.Doctor,
      ethers.zeroPadValue("0x40", 32),
    );
    await expect(
      records.connect(stranger).addRecord(
        patient.address,
        Category.Diagnosis,
        diagnosisHash,
        "local:medico-pendente",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidAuthor");

    await registry.connect(owner).suspend(patient.address);
    await expect(
      records.connect(lab).addRecord(
        patient.address,
        Category.Exam,
        diagnosisHash,
        "local:paciente-suspenso",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidPatient");
  });

  it("preserva o original e exige WRITE atual para corrigir o registro", async function () {
    const { grants, auditLog, records, patient, doctor } = await deployContracts();
    await grantWrite(grants, patient, doctor, Category.Prescription);

    const originalHash = hash("registro-original");
    const correctionHash = hash("registro-corrigido");
    await records.connect(doctor).addRecord(
      patient.address,
      Category.Prescription,
      originalHash,
      "local:original",
    );

    await grants.connect(patient).revokeAccess(1);
    await expect(
      records.connect(doctor).correctRecord(1, correctionHash, "local:sem-write"),
    ).to.be.revertedWithCustomError(records, "MissingWritePermission");

    await grantWrite(grants, patient, doctor, Category.Prescription);
    await expect(
      records.connect(doctor).correctRecord(1, correctionHash, "local:correcao"),
    )
      .to.emit(records, "RecordCorrected")
      .withArgs(1, 2)
      .and.to.emit(auditLog, "AuditEntry")
      .withArgs(patient.address, doctor.address, 0, 2, (timestamp) => timestamp > 0)
      .and.to.emit(auditLog, "AuditEntry")
      .withArgs(patient.address, doctor.address, 1, 2, (timestamp) => timestamp > 0);

    const original = await records.getRecord(1);
    const correction = await records.getRecord(2);
    expect(original.superseded).to.equal(true);
    expect(original.contentHash).to.equal(originalHash);
    expect(correction.contentHash).to.equal(correctionHash);
    expect(correction.replaces).to.equal(1);
    expect(correction.superseded).to.equal(false);
  });

  it("rejeita correcoes de outro autor e sobre registros ja substituidos", async function () {
    const { grants, records, patient, doctor, otherDoctor } = await deployContracts();
    await grantWrite(grants, patient, doctor);
    const originalHash = hash("registro");
    await records.connect(doctor).addRecord(
      patient.address,
      Category.Diagnosis,
      originalHash,
      "local:registro",
    );

    await expect(
      records.connect(otherDoctor).correctRecord(1, originalHash, "local:outro-autor"),
    ).to.be.revertedWithCustomError(records, "InvalidAuthor");

    await records.connect(doctor).correctRecord(1, hash("correcao"), "local:correcao");
    await expect(
      records.connect(doctor).correctRecord(1, hash("outra-correcao"), "local:outra-correcao"),
    ).to.be.revertedWithCustomError(records, "RecordAlreadySuperseded");
    await expect(
      records.connect(doctor).correctRecord(999, originalHash, "local:inexistente"),
    ).to.be.revertedWithCustomError(records, "RecordNotFound");
  });

  it("rejeita hash e referencia invalidos", async function () {
    const { grants, records, patient, doctor } = await deployContracts();
    await grantWrite(grants, patient, doctor);

    await expect(
      records.connect(doctor).addRecord(patient.address, Category.Diagnosis, ethers.ZeroHash, "local:hash"),
    ).to.be.revertedWithCustomError(records, "InvalidHash");
    await expect(
      records.connect(doctor).addRecord(patient.address, Category.Diagnosis, hash("x"), ""),
    ).to.be.revertedWithCustomError(records, "InvalidStorageRef");
  });
});
