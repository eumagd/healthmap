const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("AuditLog", function () {
  async function deployAuditLog() {
    const [owner, writer, patient, actor, stranger] = await ethers.getSigners();
    const AuditLog = await ethers.getContractFactory("AuditLog");
    const auditLog = await AuditLog.deploy();
    await auditLog.waitForDeployment();
    return { auditLog, owner, writer, patient, actor, stranger };
  }

  it("permite ao dono configurar e remover escritores com o estado no evento", async function () {
    const { auditLog, owner, writer, patient, actor } = await deployAuditLog();

    await expect(auditLog.connect(owner).setWriter(writer.address, true))
      .to.emit(auditLog, "WriterSet")
      .withArgs(writer.address, true);
    expect(await auditLog.isWriter(writer.address)).to.equal(true);

    await expect(auditLog.connect(owner).setWriter(writer.address, false))
      .to.emit(auditLog, "WriterSet")
      .withArgs(writer.address, false);
    expect(await auditLog.isWriter(writer.address)).to.equal(false);
    await expect(
      auditLog.connect(writer).record(patient.address, actor.address, 0, 7),
    ).to.be.revertedWithCustomError(auditLog, "UnauthorizedWriter");
  });

  it("rejeita configuração de escritor por não-dono", async function () {
    const { auditLog, stranger, writer } = await deployAuditLog();

    await expect(
      auditLog.connect(stranger).setWriter(writer.address, true),
    ).to.be.revertedWithCustomError(auditLog, "UnauthorizedOwner");
  });

  it("rejeita gravações de escritores não autorizados", async function () {
    const { auditLog, stranger, patient, actor } = await deployAuditLog();

    await expect(
      auditLog.connect(stranger).record(patient.address, actor.address, 0, 7),
    ).to.be.revertedWithCustomError(auditLog, "UnauthorizedWriter");
  });

  it("permite ao escritor autorizado registrar a ação com os argumentos corretos", async function () {
    const { auditLog, owner, writer, patient, actor } = await deployAuditLog();
    await auditLog.connect(owner).setWriter(writer.address, true);

    await expect(
      auditLog.connect(writer).record(patient.address, actor.address, 1, 42),
    )
      .to.emit(auditLog, "AuditEntry")
      .withArgs(patient.address, actor.address, 1, 42, (timestamp) => timestamp > 0);
  });
});
