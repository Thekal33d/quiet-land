import { ethers, fhevm } from "hardhat";
import { expect } from "chai";
import { botStep, type BotContract } from "../tasks/bots";
import { SecretEmpires, SecretEmpires__factory } from "../types";

/** Deterministic randomness so the runner's raid decisions are repeatable. */
function seeded(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

describe("Bot runner (mock FHEVM)", function () {
  beforeEach(function () {
    if (!fhevm.isMock) this.skip();
  });

  it("plays three bot seats through six rounds, raiding sometimes, while a person plays the fourth", async function () {
    const [operator, person] = await ethers.getSigners();
    const f = (await ethers.getContractFactory("SecretEmpires")) as SecretEmpires__factory;
    const c = (await f.deploy(operator.address)) as SecretEmpires;
    const addr = await c.getAddress();
    await (await c.connect(person).createGame()).wait();
    const id = await c.gameCount();

    const bots = c.connect(operator) as unknown as BotContract;
    const opts = { raidChance: 0.5, delayMs: 0, random: seeded(7) };
    expect(await botStep(bots, id, opts), "lobby").to.eq("waiting");
    await (await c.connect(person).fillWithBots(id)).wait();

    let personTurns = 0;
    let botTurns = 0;
    for (let guard = 0; guard < 40; guard++) {
      const r = await botStep(bots, id, opts);
      if (r === "done") break;
      if (r === "moved") {
        botTurns++;
        continue;
      }
      // The person's seat: the runner must leave it alone.
      expect(Number((await c.getGame(id)).turn) % 4).to.eq(0);
      const enc = await fhevm.createEncryptedInput(addr, person.address).add8(personTurns === 0 ? 1 : 0).encrypt();
      await (await c.connect(person).takeTurn(id, 2, enc.handles[0], enc.inputProof)).wait();
      personTurns++;
    }

    const g = await c.getGame(id);
    expect(g.status).to.eq(3n); // Scoring
    expect(g.turn).to.eq(24n);
    expect([personTurns, botTurns]).to.deep.eq([6, 18]);
    const raids = await c.queryFilter(c.filters.Raid(id));
    expect(raids.length, "bots raid now and then").to.be.greaterThan(0);
    expect(raids.every((r) => Number(r.args.raider) !== 0), "only bot seats raid").to.eq(true);
  });

  it("a person cannot be moved by the runner, and a skipped bot turn does not break it", async function () {
    const [operator, person, outsider] = await ethers.getSigners();
    const f = (await ethers.getContractFactory("SecretEmpires")) as SecretEmpires__factory;
    const c = (await f.deploy(operator.address)) as SecretEmpires;
    const addr = await c.getAddress();
    await (await c.connect(person).createGame()).wait();
    const id = await c.gameCount();
    await (await c.connect(person).fillWithBots(id)).wait();
    const bots = c.connect(operator) as unknown as BotContract;
    const opts = { raidChance: 0, delayMs: 0 };

    expect(await botStep(bots, id, opts)).to.eq("waiting");
    const enc = await fhevm.createEncryptedInput(addr, person.address).add8(0).encrypt();
    await (await c.connect(person).takeTurn(id, 1, enc.handles[0], enc.inputProof)).wait();

    // Seat 1 (a bot) times out and someone skips it before the runner gets there.
    await ethers.provider.send("evm_increaseTime", [200]);
    await (await c.connect(outsider).skipTurn(id)).wait();
    expect((await c.getGame(id)).turn).to.eq(2n);
    expect(await botStep(bots, id, opts)).to.eq("moved");
    expect((await c.getGame(id)).turn).to.eq(3n);
  });

  it("skips an idle person only after the deadline plus grace", async function () {
    const [operator, person] = await ethers.getSigners();
    const f = (await ethers.getContractFactory("SecretEmpires")) as SecretEmpires__factory;
    const c = (await f.deploy(operator.address)) as SecretEmpires;
    await (await c.connect(person).createGame()).wait();
    const id = await c.gameCount();
    await (await c.connect(person).fillWithBots(id)).wait();
    const bots = c.connect(operator) as unknown as BotContract;
    const now = async () => Number((await ethers.provider.getBlock("latest"))!.timestamp);
    const opts = { raidChance: 0, delayMs: 0, settleMs: 0, skipGraceSec: 15, now };

    expect(await botStep(bots, id, opts), "person still has time").to.eq("waiting");
    await ethers.provider.send("evm_increaseTime", [125]); // past the 120 s deadline, inside the grace
    await ethers.provider.send("evm_mine", []);
    expect(await botStep(bots, id, opts), "inside the grace").to.eq("waiting");
    await ethers.provider.send("evm_increaseTime", [20]);
    await ethers.provider.send("evm_mine", []);
    expect(await botStep(bots, id, opts), "skipped").to.eq("moved");
    const g = await c.getGame(id);
    expect([g.turn, g.pos[0]]).to.deep.eq([1n, 1n]);
  });

  it("finishes an ended game: scores every seat, reveals, and finalizes with the proof", async function () {
    this.timeout(300_000);
    const [operator, person] = await ethers.getSigners();
    const f = (await ethers.getContractFactory("SecretEmpires")) as SecretEmpires__factory;
    const c = (await f.deploy(operator.address)) as SecretEmpires;
    const addr = await c.getAddress();
    await (await c.connect(person).createGame()).wait();
    const id = await c.gameCount();
    await (await c.connect(person).fillWithBots(id)).wait();
    const bots = c.connect(operator) as unknown as BotContract;
    const opts = {
      raidChance: 0.3,
      delayMs: 0,
      settleMs: 0,
      random: seeded(3),
      publicDecrypt: (h: string[]) => fhevm.publicDecrypt(h),
    };

    const steps: string[] = [];
    for (let guard = 0; guard < 60; guard++) {
      const r = await botStep(bots, id, opts);
      steps.push(r);
      if (r === "done") break;
      if (r === "waiting") {
        const enc = await fhevm.createEncryptedInput(addr, person.address).add8(2).encrypt();
        await (await c.connect(person).takeTurn(id, 3, enc.handles[0], enc.inputProof)).wait();
      }
    }
    expect(steps.at(-1)).to.eq("done");
    const end = await c.getEnd(id);
    expect([end.scored, end.revealed, end.finalized]).to.deep.eq([15n, true, true]);
    expect((await c.getGame(id)).status).to.eq(4n); // Finished
    // 18 bot moves + 4 scores + reveal + finalize
    expect(steps.filter((x) => x === "moved").length).to.eq(24);
  });

  it("ignores a stale read that shows less progress than already seen", async function () {
    const [operator, person] = await ethers.getSigners();
    const f = (await ethers.getContractFactory("SecretEmpires")) as SecretEmpires__factory;
    const c = (await f.deploy(operator.address)) as SecretEmpires;
    await (await c.connect(person).createGame()).wait();
    const id = await c.gameCount();
    await (await c.connect(person).fillWithBots(id)).wait();
    const addr = await c.getAddress();
    const enc = await fhevm.createEncryptedInput(addr, person.address).add8(0).encrypt();
    await (await c.connect(person).takeTurn(id, 1, enc.handles[0], enc.inputProof)).wait();

    // Pretend the runner already saw turn 2: chain says turn 1 (a bot's), which must be treated as stale.
    const bots = c.connect(operator) as unknown as BotContract;
    const seen = new Map([[id, { turn: 2, scored: 0, revealed: false }]]);
    expect(await botStep(bots, id, { raidChance: 0, delayMs: 0, settleMs: 0, seen })).to.eq("waiting");
    expect((await c.getGame(id)).turn).to.eq(1n);
    // With fresh progress the same seat plays.
    expect(await botStep(bots, id, { raidChance: 0, delayMs: 0, settleMs: 0, seen: new Map() })).to.eq("moved");
  });
});
