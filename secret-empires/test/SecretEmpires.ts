import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { SecretEmpiresHarness, SecretEmpiresHarness__factory } from "../types";

// ---------------------------------------------------------------------------
// Reference model of the rules (Part A, sections 2 and 4.3)
// ---------------------------------------------------------------------------

const PRICE = [0, 120, 260, 180, 220, 140, 300, 200, 160, 240, 130, 190, 150, 110, 170, 280];
const RENT = [0, 40, 80, 50, 70, 40, 90, 60, 50, 70, 40, 60, 50, 30, 50, 80];

class Model {
  owner = Array(16).fill(0);
  vault = Array(16).fill(0);
  bal = Array(4).fill(1000);
  deeds = Array(4).fill(0);
  lastRent = Array(4).fill(0);
  lastIncome = Array(4).fill(0);
  lastBuyOk = Array(4).fill(false);
  pos = Array(4).fill(0);
  turn = 0;

  apply(me: number, steps: number, offset: number) {
    const from = this.pos[me];
    this.lastIncome[me] = 0;
    let cost = 0;
    for (let k = 1; k <= 6; k++) {
      const i = (from + k) % 16;
      if (i === 0) continue;
      if (offset === k && this.owner[i] === 0 && this.bal[me] >= PRICE[i]) {
        this.owner[i] = me + 1;
        this.deeds[me] |= 1 << i;
        cost += PRICE[i];
      }
    }
    this.bal[me] -= cost;
    this.lastBuyOk[me] = cost !== 0;
    const to = (from + steps) % 16;
    if (from + steps >= 16) this.bal[me] += 100;
    this.pos[me] = to;
    let due = 0;
    if (to !== 0) {
      const o = this.owner[to];
      if (o !== 0 && o !== me + 1) {
        due = Math.min(this.bal[me], RENT[to]);
        this.bal[me] -= due;
        this.vault[to] += due;
        this.bal[o - 1] += due;
        this.lastIncome[o - 1] += due;
      }
    }
    this.lastRent[me] = due;
    this.turn++;
  }

  raid(me: number, plot: number, acc: number): boolean {
    this.bal[me] -= Math.min(this.bal[me], 100);
    const hit = this.owner[plot] === acc + 1;
    if (hit) {
      const loot = Math.min(this.vault[plot], this.bal[acc]);
      this.bal[acc] -= loot;
      this.bal[me] += loot;
      this.owner[plot] = me + 1;
      this.vault[plot] = 0;
      this.deeds[me] |= 1 << plot;
      this.deeds[acc] &= ~(1 << plot);
    } else {
      const fine = Math.min(this.bal[me], 150);
      this.bal[me] -= fine;
      this.bal[acc] += fine;
    }
    return hit;
  }

  score(seat: number): number {
    let v = this.bal[seat];
    for (let p = 1; p < 16; p++) if (this.owner[p] === seat + 1) v += PRICE[p] + this.vault[p];
    return v;
  }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

describe("SecretEmpires (mock FHEVM)", function () {
  let operator: HardhatEthersSigner;
  let p: HardhatEthersSigner[];
  let outsider: HardhatEthersSigner;
  let c: SecretEmpiresHarness;
  let addr: string;
  let gameId: bigint;
  let m: Model;

  before(async function () {
    const s = await ethers.getSigners();
    operator = s[0];
    p = [s[1], s[2], s[3], s[4]];
    outsider = s[5];
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();
    const f = (await ethers.getContractFactory("SecretEmpiresHarness")) as SecretEmpiresHarness__factory;
    c = (await f.deploy(operator.address)) as SecretEmpiresHarness;
    addr = await c.getAddress();
    m = new Model();
  });

  async function newHumanGame(): Promise<bigint> {
    await (await c.connect(p[0]).createGame()).wait();
    const id = await c.gameCount();
    for (let i = 1; i < 4; i++) await (await c.connect(p[i]).join(id)).wait();
    return id;
  }

  async function play(seat: number, steps: number, offset: number, id: bigint = gameId) {
    const enc = await fhevm.createEncryptedInput(addr, p[seat].address).add8(offset).encrypt();
    const tx = await c.connect(p[seat]).takeTurn(id, steps, enc.handles[0], enc.inputProof);
    const receipt = (await tx.wait())!;
    if (id === gameId) m.apply(seat, steps, offset);
    return receipt;
  }

  async function raid(seat: number, plot: number, accused: number, id: bigint = gameId) {
    const r = (await (await c.connect(p[seat]).raid(id, plot, accused)).wait())!;
    const ev = r.logs.map((l) => c.interface.parseLog(l)).find((e) => e?.name === "Raid")!;
    const hit = await fhevm.publicDecryptEbool(ev.args.hit);
    if (id === gameId) expect(hit, "model raid result").to.eq(m.raid(seat, plot, accused));
    return { hit, receipt: r };
  }

  /** computeScore x4, reveal, public decrypt, finalize. Returns the finalize receipt. */
  async function endGame(id: bigint = gameId) {
    const hcu: number[] = [];
    for (let s = 0; s < 4; s++) {
      const r = (await (await c.connect(outsider).computeScore(id, s)).wait())!;
      hcu.push(fhevm.computeTransactionHCU(r).globalHCU);
    }
    await (await c.connect(outsider).reveal(id)).wait();
    const handles = await c.getRevealHandles(id);
    const res = await fhevm.publicDecrypt([...handles]);
    const r = (await (await c.connect(outsider).finalize(id, res.abiEncodedClearValues, res.decryptionProof)).wait())!;
    return { receipt: r, scoreHcu: hcu };
  }

  async function seatState(seat: number, id: bigint = gameId) {
    const h = await c.getSeatHandles(id, seat);
    const who = p[seat];
    return {
      bal: Number(await fhevm.userDecryptEuint(FhevmType.euint64, h.balance, addr, who)),
      deeds: Number(await fhevm.userDecryptEuint(FhevmType.euint16, h.deeds, addr, who)),
      lastRent: Number(await fhevm.userDecryptEuint(FhevmType.euint64, h.lastRent, addr, who)),
      lastIncome: Number(await fhevm.userDecryptEuint(FhevmType.euint64, h.lastIncome, addr, who)),
      lastBuyOk: await fhevm.userDecryptEbool(h.lastBuyOk, addr, who),
    };
  }

  /** Reads owner and vault with the mock debugger, which ignores the ACL. Only possible in tests. */
  async function plotState(plot: number, id: bigint = gameId) {
    const h = await c.getPlotHandles(id, plot);
    return {
      owner: Number(await fhevm.debugger.decryptEuint(FhevmType.euint8, h.owner)),
      vault: Number(await fhevm.debugger.decryptEuint(FhevmType.euint64, h.vault)),
    };
  }

  async function expectMatchesModel() {
    for (let s = 0; s < 4; s++) {
      const got = await seatState(s);
      expect(got, `seat ${s}`).to.deep.equal({
        bal: m.bal[s],
        deeds: m.deeds[s],
        lastRent: m.lastRent[s],
        lastIncome: m.lastIncome[s],
        lastBuyOk: m.lastBuyOk[s],
      });
    }
    for (let i = 1; i < 16; i++) {
      expect(await plotState(i), `plot ${i}`).to.deep.equal({ owner: m.owner[i], vault: m.vault[i] });
    }
  }

  // -------------------------------------------------------------------------
  // Lobby
  // -------------------------------------------------------------------------

  describe("lobby", function () {
    it("4 humans joining starts the game with 1,000 each", async function () {
      gameId = await newHumanGame();
      const g = await c.getGame(gameId);
      expect(g.status).to.eq(2); // Playing
      expect(g.players).to.deep.eq(p.map((x) => x.address));
      await expectMatchesModel();
    });

    it("fillWithBots seats the operator as bots and starts", async function () {
      await (await c.connect(p[0]).createGame()).wait();
      gameId = await c.gameCount();
      await (await c.connect(p[1]).join(gameId)).wait();
      await expect(c.connect(p[1]).fillWithBots(gameId)).to.be.revertedWithCustomError(c, "NotCreator");
      await (await c.connect(p[0]).fillWithBots(gameId)).wait();
      const g = await c.getGame(gameId);
      expect(g.status).to.eq(2);
      expect(g.isBot).to.deep.eq([false, false, true, true]);
      expect(g.players[2]).to.eq(operator.address);
      expect(g.players[3]).to.eq(operator.address);
      expect((await seatState(1)).bal).to.eq(1000);
    });

    it("joining a full game, or twice, reverts", async function () {
      await (await c.connect(p[0]).createGame()).wait();
      const id = await c.gameCount();
      await expect(c.connect(p[0]).join(id)).to.be.revertedWithCustomError(c, "AlreadyJoined");
      for (let i = 1; i < 4; i++) await (await c.connect(p[i]).join(id)).wait();
      await expect(c.connect(outsider).join(id)).to.be.revertedWithCustomError(c, "GameFull");
      await expect(c.connect(outsider).join(999)).to.be.revertedWithCustomError(c, "BadGame");
    });
  });

  // -------------------------------------------------------------------------
  // Section 8, items 1-6
  // -------------------------------------------------------------------------

  describe("turns", function () {
    beforeEach(async function () {
      gameId = await newHumanGame();
    });

    it("1. buying an empty plot adds the deed and charges the price", async function () {
      await play(0, 3, 2); // buy Docks (plot 2, 260), walk to plot 3
      const s = await seatState(0);
      expect(s.bal).to.eq(740);
      expect(s.deeds).to.eq(1 << 2);
      expect(s.lastBuyOk).to.eq(true);
      expect((await plotState(2)).owner).to.eq(1);
      await expectMatchesModel();
    });

    it("1b. the web client's shuffled 7-choice input buys the chosen plot", async function () {
      // The page encrypts offsets 0..6 in one input, in a random order, and sends only the chosen handle.
      const order = [4, 0, 6, 2, 1, 5, 3];
      const input = fhevm.createEncryptedInput(addr, p[0].address);
      for (const v of order) input.add8(v);
      const enc = await input.encrypt();
      const handle = enc.handles[order.indexOf(2)];
      await (await c.connect(p[0]).takeTurn(gameId, 3, handle, enc.inputProof)).wait();
      m.apply(0, 3, 2);
      const s = await seatState(0);
      expect(s.deeds).to.eq(1 << 2);
      expect(s.bal).to.eq(740);
      await expectMatchesModel();
    });

    it("2. buying an owned plot, buying without cash, and not buying change nothing", async function () {
      await play(0, 3, 1); // seat 0 buys Bakery (plot 1)
      await play(1, 2, 1); // seat 1 tries the Bakery: already owned
      let s = await seatState(1);
      expect([s.bal, s.deeds, s.lastBuyOk]).to.deep.eq([1000, 0, false]);

      await (await c.setBalance(gameId, 2, 50)).wait();
      m.bal[2] = 50;
      await play(2, 2, 2); // seat 2 tries Docks (260) with 50
      s = await seatState(2);
      expect([s.bal, s.deeds, s.lastBuyOk]).to.deep.eq([50, 0, false]);

      await play(3, 2, 0); // seat 3 chooses no buy
      s = await seatState(3);
      expect([s.bal, s.deeds, s.lastBuyOk]).to.deep.eq([1000, 0, false]);
      expect((await plotState(2)).owner).to.eq(0);
      await expectMatchesModel();
    });

    it("2b. every buy outcome produces a turn with the same shape (events, HCU, gas)", async function () {
      // Same history in four fresh games, then seat 1 tries four different hidden actions.
      const cases = [
        { name: "buy empty", offset: 2, balance: 1000 },
        { name: "buy owned", offset: 1, balance: 1000 },
        { name: "no cash", offset: 2, balance: 50 },
        { name: "no buy", offset: 0, balance: 1000 },
      ];
      const shapes = [];
      for (const k of cases) {
        const id = await newHumanGame();
        await play(0, 3, 1, id); // seat 0 owns the Bakery
        await (await c.setBalance(id, 1, k.balance)).wait();
        const r = await play(1, 1, k.offset, id); // seat 1 lands on the Bakery and pays rent
        const hcu = fhevm.computeTransactionHCU(r);
        shapes.push({
          name: k.name,
          gas: Number(r.gasUsed),
          logs: r.logs.map((l) => `${l.address}:${l.topics[0]}`),
          ops: fhevm.parseCoprocessorEvents(r.logs).map((e) => e.eventName),
          hcu: hcu.globalHCU,
          depth: hcu.maxHCUDepth,
        });
      }
      const ref = shapes[0];
      expect(ref.ops.length, "FHE operations recorded").to.be.greaterThan(50);
      for (const sh of shapes.slice(1)) {
        expect(sh.logs, sh.name).to.deep.eq(ref.logs);
        expect(sh.ops, sh.name).to.deep.eq(ref.ops);
        expect(sh.hcu, sh.name).to.eq(ref.hcu);
        expect(sh.depth, sh.name).to.eq(ref.depth);
        // Only calldata bytes (the random input handle) may differ: 16 gas per non-zero byte vs 4 per zero byte.
        expect(Math.abs(sh.gas - ref.gas), sh.name).to.be.lessThan(500);
      }
      console.log("      shapes:", shapes.map((s) => `${s.name}: gas ${s.gas}, HCU ${s.hcu}, depth ${s.depth}`));
    });

    it("3. landing on another player's plot pays the right owner only and fills the vault", async function () {
      await play(0, 3, 1); // seat 0 buys Bakery, rent 40
      await play(1, 1, 0); // seat 1 lands on the Bakery
      const payer = await seatState(1);
      const owner = await seatState(0);
      expect(payer.bal).to.eq(960);
      expect(payer.lastRent).to.eq(40);
      expect(owner.bal).to.eq(1000 - 120 + 40);
      expect(owner.lastIncome).to.eq(40);
      expect((await seatState(2)).lastIncome).to.eq(0);
      expect((await seatState(3)).bal).to.eq(1000);
      expect((await plotState(1)).vault).to.eq(40);
      await expectMatchesModel();
    });

    it("4. landing on your own plot or an empty one charges no rent", async function () {
      await play(0, 3, 3); // buy Market (plot 3) and land on it
      let s = await seatState(0);
      expect([s.bal, s.lastRent]).to.deep.eq([1000 - 180, 0]);
      await play(1, 2, 0); // empty Docks
      s = await seatState(1);
      expect([s.bal, s.lastRent]).to.deep.eq([1000, 0]);
      expect((await plotState(3)).vault).to.eq(0);
      await expectMatchesModel();
    });

    it("5. without enough cash for rent you pay what you have, never below zero", async function () {
      await play(0, 3, 1); // seat 0 buys Bakery, rent 40
      await (await c.setBalance(gameId, 1, 25)).wait();
      m.bal[1] = 25;
      await play(1, 1, 0);
      const s = await seatState(1);
      expect([s.bal, s.lastRent]).to.deep.eq([0, 25]);
      expect((await seatState(0)).bal).to.eq(880 + 25);
      expect((await plotState(1)).vault).to.eq(25);
      await expectMatchesModel();
    });

    it("6. bad steps and moving out of turn revert", async function () {
      const enc = await fhevm.createEncryptedInput(addr, p[0].address).add8(0).encrypt();
      await expect(c.connect(p[0]).takeTurn(gameId, 0, enc.handles[0], enc.inputProof)).to.be.revertedWithCustomError(
        c,
        "BadSteps",
      );
      await expect(c.connect(p[0]).takeTurn(gameId, 4, enc.handles[0], enc.inputProof)).to.be.revertedWithCustomError(
        c,
        "BadSteps",
      );
      const enc1 = await fhevm.createEncryptedInput(addr, p[1].address).add8(0).encrypt();
      await expect(
        c.connect(p[1]).takeTurn(gameId, 1, enc1.handles[0], enc1.inputProof),
      ).to.be.revertedWithCustomError(c, "NotYourTurn");
    });

    it("salary: passing Town Square pays 100", async function () {
      // Walk seat 0 around the ring without buying: 3+3+3+3+3 = 15, then 3 more wraps to 2.
      for (let r = 0; r < 6; r++) {
        for (let s = 0; s < 4; s++) await play(s, s === 0 ? 3 : 1, 0);
      }
      expect(m.pos[0]).to.eq(2);
      expect((await seatState(0)).bal).to.eq(1100);
      await expectMatchesModel();
    });

    it("another wallet cannot decrypt your balance, deeds or receipt", async function () {
      await play(0, 3, 2);
      const h = await c.getSeatHandles(gameId, 0);
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, h.balance, addr, p[1])).to.be.rejected;
      await expect(fhevm.userDecryptEuint(FhevmType.euint16, h.deeds, addr, outsider)).to.be.rejected;
      await expect(fhevm.userDecryptEuint(FhevmType.euint64, h.lastRent, addr, p[2])).to.be.rejected;
      await expect(fhevm.userDecryptEbool(h.lastBuyOk, addr, operator)).to.be.rejected;
      const plot = await c.getPlotHandles(gameId, 2);
      await expect(fhevm.userDecryptEuint(FhevmType.euint8, plot.owner, addr, p[0])).to.be.rejected;
    });
  });

  // -------------------------------------------------------------------------
  // Raids
  // -------------------------------------------------------------------------

  describe("raids", function () {
    beforeEach(async function () {
      gameId = await newHumanGame();
      await play(0, 3, 1); // seat 0 buys Bakery (plot 1)
      await play(1, 1, 0); // seat 1 lands on it: vault 40
    });

    it("hit: deed and loot move to the raider, the vault resets, hit decrypts to true", async function () {
      const { hit, receipt } = await raid(2, 1, 0);
      expect(hit).to.eq(true);
      const raider = await seatState(2);
      expect(raider.bal).to.eq(1000 - 100 + 40);
      expect(raider.deeds).to.eq(1 << 1);
      const victim = await seatState(0);
      expect(victim.bal).to.eq(880 + 40 - 40);
      expect(victim.deeds).to.eq(0);
      expect(await plotState(1)).to.deep.eq({ owner: 3, vault: 0 });
      await expectMatchesModel();
      const h = fhevm.computeTransactionHCU(receipt);
      console.log(`      raid: gas ${receipt.gasUsed}, HCU ${h.globalHCU}, depth ${h.maxHCUDepth}`);
      // The raider still moves afterwards, and the raid can't be repeated this turn.
      await expect(c.connect(p[2]).raid(gameId, 1, 1)).to.be.revertedWithCustomError(c, "RaidUsed");
      await play(2, 1, 0);
    });

    it("miss: the raider pays the accused 150 for slander, hit decrypts to false", async function () {
      const { hit } = await raid(2, 1, 1);
      expect(hit).to.eq(false);
      expect((await seatState(2)).bal).to.eq(1000 - 100 - 150);
      expect((await seatState(1)).bal).to.eq(960 + 150);
      expect((await plotState(1)).owner).to.eq(1);
      await expectMatchesModel();
    });

    it("fee and fine are capped at the raider's balance", async function () {
      await (await c.setBalance(gameId, 2, 120)).wait();
      m.bal[2] = 120;
      await raid(2, 1, 3); // miss: fee 100, then fine capped at 20
      expect((await seatState(2)).bal).to.eq(0);
      expect((await seatState(3)).bal).to.eq(1020);
      await expectMatchesModel();
    });

    it("loot is capped at the accused's balance", async function () {
      await (await c.setBalance(gameId, 0, 15)).wait();
      m.bal[0] = 15;
      await raid(2, 1, 0); // vault 40, but seat 0 has only 15
      expect((await seatState(0)).bal).to.eq(0);
      expect((await seatState(2)).bal).to.eq(915);
      await expectMatchesModel();
    });

    it("a second raid in one turn, raiding out of turn, or a bad target reverts", async function () {
      await expect(c.connect(p[3]).raid(gameId, 1, 0)).to.be.revertedWithCustomError(c, "NotYourTurn");
      await expect(c.connect(p[2]).raid(gameId, 0, 0)).to.be.revertedWithCustomError(c, "BadRaid");
      await expect(c.connect(p[2]).raid(gameId, 1, 2)).to.be.revertedWithCustomError(c, "BadRaid");
      await expect(c.connect(p[2]).raid(gameId, 16, 0)).to.be.revertedWithCustomError(c, "BadRaid");
      await raid(2, 5, 0);
      await expect(c.connect(p[2]).raid(gameId, 1, 0)).to.be.revertedWithCustomError(c, "RaidUsed");
    });

    it("hit and miss raids have the same shape", async function () {
      const a = (await raid(2, 1, 0)).receipt;
      await play(2, 1, 0);
      const b = (await raid(3, 1, 0)).receipt; // seat 0 no longer owns it: miss
      const ha = fhevm.computeTransactionHCU(a);
      const hb = fhevm.computeTransactionHCU(b);
      expect(fhevm.parseCoprocessorEvents(a.logs).length).to.be.greaterThan(10);
      expect(hb.globalHCU).to.eq(ha.globalHCU);
      expect(fhevm.parseCoprocessorEvents(b.logs).map((e) => e.eventName)).to.deep.eq(
        fhevm.parseCoprocessorEvents(a.logs).map((e) => e.eventName),
      );
    });
  });

  // -------------------------------------------------------------------------
  // Bots and skipping
  // -------------------------------------------------------------------------

  describe("bots and skip", function () {
    it("skipTurn works only after the deadline and walks 1 step with no buy", async function () {
      gameId = await newHumanGame();
      await expect(c.connect(outsider).skipTurn(gameId)).to.be.revertedWithCustomError(c, "TooEarly");
      await time.increase(121);
      await (await c.connect(outsider).skipTurn(gameId)).wait();
      m.apply(0, 1, 0);
      const g = await c.getGame(gameId);
      expect(g.pos[0]).to.eq(1);
      expect(g.turn).to.eq(1);
      await expectMatchesModel();
      await expect(c.connect(outsider).skipTurn(gameId)).to.be.revertedWithCustomError(c, "TooEarly");
    });

    it("only the operator can play a bot seat; a game vs 3 bots runs to the end and conserves money", async function () {
      this.timeout(600_000);
      await (await c.connect(p[0]).createGame()).wait();
      const id = await c.gameCount();
      await (await c.connect(p[0]).fillWithBots(id)).wait();
      const enc = await fhevm.createEncryptedInput(addr, p[0].address).add8(0).encrypt();
      await (await c.connect(p[0]).takeTurn(id, 2, enc.handles[0], enc.inputProof)).wait();
      await expect(c.connect(p[0]).botTurn(id)).to.be.revertedWithCustomError(c, "NotOperator");
      const enc2 = await fhevm.createEncryptedInput(addr, operator.address).add8(0).encrypt();
      await expect(c.connect(operator).takeTurn(id, 1, enc2.handles[0], enc2.inputProof)).to.be.revertedWithCustomError(
        c,
        "NotYourTurn",
      );
      let botHcu = 0;
      let salaries = 0;
      let lastPos = [2, 0, 0, 0];
      for (let t = 1; t < 24; t++) {
        const seat = t % 4;
        if (seat === 0) {
          const e = await fhevm.createEncryptedInput(addr, p[0].address).add8(0).encrypt();
          await (await c.connect(p[0]).takeTurn(id, 3, e.handles[0], e.inputProof)).wait();
        } else {
          if (t === 6) await (await c.connect(operator).raid(id, 5, 0)).wait(); // a bot raids too
          const r = (await (await c.connect(operator).botTurn(id)).wait())!;
          botHcu = Math.max(botHcu, fhevm.computeTransactionHCU(r).globalHCU);
        }
        const pos = (await c.getGame(id)).pos;
        if (Number(pos[seat]) < lastPos[seat]) salaries++;
        lastPos = pos.map(Number);
      }
      expect((await c.getGame(id)).status).to.eq(3);
      // Bots' balances and owners are hidden from everyone; read them with the mock debugger to check conservation.
      let total = 0;
      let owned = 0;
      for (let s = 0; s < 4; s++) {
        const h = await c.getSeatHandles(id, s);
        total += Number(await fhevm.debugger.decryptEuint(FhevmType.euint64, h.balance));
      }
      for (let i = 1; i < 16; i++) {
        const o = await plotState(i, id);
        if (o.owner !== 0) {
          owned++;
          total += PRICE[i];
        }
      }
      // Rent, loot and fines only move cash between players; salaries add it; the one raid fee (100) burns it.
      expect(total).to.eq(4000 + 100 * salaries - 100);
      expect(owned, "bots bought something").to.be.greaterThan(0);
      console.log(`      botTurn max HCU ${botHcu}; bots own ${owned} plots`);
    });
  });

  // -------------------------------------------------------------------------
  // Ending
  // -------------------------------------------------------------------------

  describe("ending", function () {
    beforeEach(async function () {
      gameId = await newHumanGame();
      for (let t = 0; t < 24; t++) await play(t % 4, 1 + ((t * 7) % 3), t < 8 ? 1 + (t % 6) : 0);
    });

    it("scores, reveal and finalize match the model and pick the winner", async function () {
      await expect(c.reveal(gameId)).to.be.revertedWithCustomError(c, "NotReady");
      const { scoreHcu } = await endGame();
      const end = await c.getEnd(gameId);
      const want = [0, 1, 2, 3].map((s) => m.score(s));
      expect(end.finalScore.map(Number)).to.deep.eq(want);
      expect(end.finalOwner.map(Number)).to.deep.eq(m.owner);
      expect(Number(end.winner)).to.eq(want.indexOf(Math.max(...want)));
      expect(end.finalized).to.eq(true);
      expect((await c.getGame(gameId)).status).to.eq(4);
      console.log(`      computeScore HCU per seat: ${scoreHcu.join(", ")}; scores ${want.join(", ")}`);
    });

    it("computeScore twice reverts", async function () {
      await (await c.computeScore(gameId, 0)).wait();
      await expect(c.computeScore(gameId, 0)).to.be.revertedWithCustomError(c, "AlreadyScored");
    });

    it("finalize rejects a wrong proof, a wrong handle order and a second call", async function () {
      for (let s = 0; s < 4; s++) await (await c.computeScore(gameId, s)).wait();
      await (await c.reveal(gameId)).wait();
      const handles = [...(await c.getRevealHandles(gameId))];
      const good = await fhevm.publicDecrypt(handles);

      // wrong proof: flip one byte of a signature
      const bad = ethers.getBytes(good.decryptionProof);
      bad[bad.length - 5] ^= 0xff;
      await expect(c.finalize(gameId, good.abiEncodedClearValues, bad)).to.be.reverted;

      // wrong order: a valid proof, but for the handles listed in a different order
      const swapped = [handles[1], handles[0], ...handles.slice(2)];
      const other = await fhevm.publicDecrypt(swapped);
      await expect(c.finalize(gameId, other.abiEncodedClearValues, other.decryptionProof)).to.be.reverted;

      // wrong values with a real proof
      const vals = ethers.AbiCoder.defaultAbiCoder().decode(Array(20).fill("uint256"), good.abiEncodedClearValues);
      const forged = [...vals];
      forged[0] = 999999n;
      const forgedEnc = ethers.AbiCoder.defaultAbiCoder().encode(Array(20).fill("uint256"), forged);
      await expect(c.finalize(gameId, forgedEnc, good.decryptionProof)).to.be.reverted;

      await (await c.finalize(gameId, good.abiEncodedClearValues, good.decryptionProof)).wait();
      await expect(
        c.finalize(gameId, good.abiEncodedClearValues, good.decryptionProof),
      ).to.be.revertedWithCustomError(c, "AlreadyFinalized");
    });
  });

  // -------------------------------------------------------------------------
  // Full game
  // -------------------------------------------------------------------------

  it("a 4-seat game plays 24 turns and matches the reference model", async function () {
    this.timeout(600_000);
    gameId = await newHumanGame();
    // mulberry32: a small seeded PRNG with good low bits
    let seed = 12345;
    const rnd = (n: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) % n;
    };
    let buys = 0;
    let raids = 0;
    let rentsPaid = 0;
    let maxHcu = 0;
    let maxDepth = 0;
    let maxGas = 0n;
    for (let t = 0; t < 24; t++) {
      const seat = t % 4;
      if (t >= 4 && rnd(4) === 0) {
        let acc = rnd(3);
        if (acc >= seat) acc++;
        await raid(seat, 1 + rnd(15), acc);
        raids++;
      }
      const r = await play(seat, 1 + rnd(3), rnd(8)); // offsets 0..7: 0 and 7 mean no buy
      if (m.lastBuyOk[seat]) buys++;
      if (m.lastRent[seat] > 0) rentsPaid++;
      const hcu = fhevm.computeTransactionHCU(r);
      maxHcu = Math.max(maxHcu, hcu.globalHCU);
      maxDepth = Math.max(maxDepth, hcu.maxHCUDepth);
      if (r.gasUsed > maxGas) maxGas = r.gasUsed;
      await expectMatchesModel();
    }
    const g = await c.getGame(gameId);
    expect(g.status).to.eq(3); // Scoring
    const enc = await fhevm.createEncryptedInput(addr, p[0].address).add8(0).encrypt();
    await expect(c.connect(p[0]).takeTurn(gameId, 1, enc.handles[0], enc.inputProof)).to.be.revertedWithCustomError(
      c,
      "BadStatus",
    );
    // The game must actually exercise buying and rent, or it proves nothing.
    expect(buys, "buys").to.be.greaterThan(3);
    expect(rentsPaid, "rents paid").to.be.greaterThan(0);
    const traffic = await c.getTraffic(gameId);
    expect(traffic.reduce((a, b) => a + Number(b), 0)).to.eq(24);
    console.log(`      takeTurn max: gas ${maxGas}, HCU ${maxHcu} / 20,000,000, depth ${maxDepth} / 5,000,000`);
    await endGame();
    const end = await c.getEnd(gameId);
    expect(end.finalScore.map(Number)).to.deep.eq([0, 1, 2, 3].map((s) => m.score(s)));
    console.log(`      ${buys} buys, ${rentsPaid} rent payments, ${raids} raids`);
    console.log(`      final balances: ${m.bal.join(", ")}; owners: ${m.owner.join(",")}`);
  });
});
