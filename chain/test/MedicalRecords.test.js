const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("MedicalRecords", function () {
  const RegistryRole = {
    None: 0,
    Patient: 1,
    Doctor: 2,
    Lab: 3,
  };

  const Category = {
    Exam: 0,
    Diagnosis: 1,
    Prescription: 2,
  };

  async function deployContracts() {
    const [owner, patient, doctor, lab, otherDoctor, stranger] =
      await ethers.getSigners();

    const Registry = await ethers.getContractFactory("HealthRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();

    const Records = await ethers.getContractFactory("MedicalRecords");
    const records = await Records.deploy(await registry.getAddress());
    await records.waitForDeployment();

    const patientKey = ethers.zeroPadValue("0x10", 32);
    const doctorKey = ethers.zeroPadValue("0x20", 32);
    const labKey = ethers.zeroPadValue("0x30", 32);

    await registry.connect(patient).register(RegistryRole.Patient, patientKey);
    await registry.connect(doctor).register(RegistryRole.Doctor, doctorKey);
    await registry.connect(lab).register(RegistryRole.Lab, labKey);
    await registry.connect(otherDoctor).register(RegistryRole.Doctor, doctorKey);
    await registry.connect(owner).validate(doctor.address);
    await registry.connect(owner).validate(lab.address);

    return {
      registry,
      records,
      owner,
      patient,
      doctor,
      lab,
      otherDoctor,
      stranger,
    };
  }

  it("registra um exame com hash, autor, paciente e data", async function () {
    const { records, patient, lab } = await deployContracts();
    const contentHash = ethers.keccak256(ethers.toUtf8Bytes("exame-clinico"));
    const storageRef = "ipfs://cid-exame-1";

    await expect(
      records.connect(lab).addRecord(
        patient.address,
        Category.Exam,
        contentHash,
        storageRef,
      ),
    )
      .to.emit(records, "RecordAdded")
      .withArgs(1, patient.address, lab.address, Category.Exam, contentHash, storageRef, (value) => value > 0, 0);

    expect(await records.recordCount()).to.equal(1);

    const record = await records.getRecord(1);
    expect(record.id).to.equal(1);
    expect(record.patient).to.equal(patient.address);
    expect(record.author).to.equal(lab.address);
    expect(record.category).to.equal(Category.Exam);
    expect(record.contentHash).to.equal(contentHash);
    expect(record.storageRef).to.equal(storageRef);
    expect(record.createdAt).to.be.greaterThan(0);
    expect(record.replaces).to.equal(0);
    expect(record.superseded).to.equal(false);

    expect(await records.getPatientRecordIds(patient.address)).to.deep.equal([1n]);
  });

  it("permite medico registrar diagnostico e laboratorio registrar exame", async function () {
    const { records, patient, doctor, lab } = await deployContracts();

    await records.connect(doctor).addRecord(
      patient.address,
      Category.Diagnosis,
      ethers.keccak256(ethers.toUtf8Bytes("diagnostico")),
      "ipfs://diagnostico",
    );
    await records.connect(lab).addRecord(
      patient.address,
      Category.Exam,
      ethers.keccak256(ethers.toUtf8Bytes("exame")),
      "ipfs://exame",
    );

    expect(await records.recordCount()).to.equal(2);
  });

  it("rejeita paciente, autor, hash e referencia invalidos", async function () {
    const { records, doctor, stranger } = await deployContracts();
    const hash = ethers.keccak256(ethers.toUtf8Bytes("registro"));

    await expect(
      records.connect(doctor).addRecord(
        stranger.address,
        Category.Diagnosis,
        hash,
        "ipfs://paciente-invalido",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidPatient");

    await expect(
      records.connect(stranger).addRecord(
        (await ethers.getSigners())[1].address,
        Category.Diagnosis,
        hash,
        "ipfs://autor-invalido",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidAuthor");

    await expect(
      records.connect(doctor).addRecord(
        (await ethers.getSigners())[1].address,
        Category.Diagnosis,
        ethers.ZeroHash,
        "ipfs://hash-invalido",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidHash");

    await expect(
      records.connect(doctor).addRecord(
        (await ethers.getSigners())[1].address,
        Category.Diagnosis,
        hash,
        "",
      ),
    ).to.be.revertedWithCustomError(records, "InvalidStorageRef");
  });

  it("cria correcao rastreavel e marca o registro original como substituido", async function () {
    const { records, patient, doctor } = await deployContracts();
    const originalHash = ethers.keccak256(ethers.toUtf8Bytes("registro-original"));
    const correctionHash = ethers.keccak256(ethers.toUtf8Bytes("registro-corrigido"));

    await records.connect(doctor).addRecord(
      patient.address,
      Category.Prescription,
      originalHash,
      "ipfs://original",
    );

    await expect(
      records.connect(doctor).correctRecord(
        1,
        correctionHash,
        "ipfs://correcao",
      ),
    )
      .to.emit(records, "RecordCorrected")
      .withArgs(1, 2);

    const original = await records.getRecord(1);
    const correction = await records.getRecord(2);

    expect(original.superseded).to.equal(true);
    expect(correction.author).to.equal(doctor.address);
    expect(correction.patient).to.equal(patient.address);
    expect(correction.category).to.equal(Category.Prescription);
    expect(correction.contentHash).to.equal(correctionHash);
    expect(correction.replaces).to.equal(1);

    expect(await records.getPatientRecordIds(patient.address)).to.deep.equal([1n, 2n]);
  });

  it("impede correcoes por outro autor e sobre registros ja substituidos", async function () {
    const { records, patient, doctor, otherDoctor } = await deployContracts();
    const hash = ethers.keccak256(ethers.toUtf8Bytes("registro"));

    await records.connect(doctor).addRecord(
      patient.address,
      Category.Diagnosis,
      hash,
      "ipfs://registro",
    );

    await expect(
      records.connect(otherDoctor).correctRecord(1, hash, "ipfs://correcao"),
    ).to.be.revertedWithCustomError(records, "InvalidAuthor");

    await records.connect(doctor).correctRecord(
      1,
      ethers.keccak256(ethers.toUtf8Bytes("correcao")),
      "ipfs://correcao",
    );

    await expect(
      records.connect(doctor).correctRecord(
        1,
        ethers.keccak256(ethers.toUtf8Bytes("outra-correcao")),
        "ipfs://outra-correcao",
      ),
    ).to.be.revertedWithCustomError(records, "RecordAlreadySuperseded");

    await expect(
      records.connect(doctor).correctRecord(
        999,
        hash,
        "ipfs://inexistente",
      ),
    ).to.be.revertedWithCustomError(records, "RecordNotFound");
  });
});
