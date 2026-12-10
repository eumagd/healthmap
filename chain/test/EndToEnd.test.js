const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("HealthMap fluxo ponta a ponta", function () {
  const Role = { Patient: 1, Doctor: 2, Lab: 3 };
  const Category = { Exam: 0, Diagnosis: 1, Prescription: 2 };
  const Permission = { Read: 1, Write: 2 };

  it("lab, paciente, médica, revogação e correção append-only", async function () {
    const [admin, patient, doctor, lab] = await ethers.getSigners();

    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();

    const AuditLog = await ethers.getContractFactory("AuditLog");
    const auditLog = await AuditLog.deploy();
    await auditLog.waitForDeployment();

    const Grants = await ethers.getContractFactory("AccessGrants");
    const grants = await Grants.deploy(
      await registry.getAddress(),
      await auditLog.getAddress(),
    );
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

    await registry.connect(patient).register(
      Role.Patient,
      ethers.zeroPadValue("0x11", 32),
    );
    await registry.connect(doctor).register(
      Role.Doctor,
      ethers.zeroPadValue("0x22", 32),
    );
    await registry.connect(lab).register(
      Role.Lab,
      ethers.zeroPadValue("0x33", 32),
    );
    await registry.connect(admin).validate(doctor.address);
    await registry.connect(admin).validate(lab.address);

    const examHash = ethers.keccak256(ethers.toUtf8Bytes("exame-cifrado"));
    await records.connect(lab).addRecord(
      patient.address,
      Category.Exam,
      examHash,
      "local:joao-exame",
    );
    expect(await records.recordCount()).to.equal(1);

    const expiresAt = BigInt((await time.latest()) + 3600);
    await grants.connect(patient).grantAccess(
      doctor.address,
      1 << Category.Exam |
        1 << Category.Diagnosis |
        1 << Category.Prescription,
      Permission.Read | Permission.Write,
      expiresAt,
      [],
    );
    expect(await grants.checkAccess(
      1,
      doctor.address,
      1,
      Category.Exam,
      Permission.Read,
    )).to.equal(true);

    await records.connect(doctor).addRecord(
      patient.address,
      Category.Diagnosis,
      ethers.keccak256(ethers.toUtf8Bytes("diagnostico-cifrado")),
      "local:ana-diagnostico",
    );
    expect(await records.recordCount()).to.equal(2);

    await records.connect(doctor).correctRecord(
      2,
      ethers.keccak256(ethers.toUtf8Bytes("diagnostico-corrigido")),
      "local:ana-diagnostico-corrigido",
    );
    const original = await records.getRecord(2);
    const correction = await records.getRecord(3);
    expect(original.superseded).to.equal(true);
    expect(correction.replaces).to.equal(2);

    await grants.connect(patient).revokeAccess(1);
    expect(await grants.checkAccess(
      1,
      doctor.address,
      1,
      Category.Exam,
      Permission.Read,
    )).to.equal(false);
    await expect(
      records.connect(doctor).addRecord(
        patient.address,
        Category.Prescription,
        ethers.keccak256(ethers.toUtf8Bytes("apos-revogacao")),
        "local:apos-revogacao",
      ),
    ).to.be.revertedWithCustomError(records, "MissingWritePermission");

    const auditFilter = auditLog.filters.AuditEntry(patient.address, null);
    const auditEntries = await auditLog.queryFilter(auditFilter);
    expect(auditEntries.length).to.be.greaterThanOrEqual(6);
  });
});
