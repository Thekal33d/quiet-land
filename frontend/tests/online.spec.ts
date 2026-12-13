// A full online game against the real contract on a local Hardhat node (see playwright.chain.config.js).
// The page's wallet is a test shim that forwards requests to the node, which holds unlocked test accounts.
// The test plays the bot operator itself, sending botTurn the way a bot runner would. With EXTERNAL_BOTS=1
// it leaves bot seats to a running `npx hardhat bots --network localhost` instead (and skips the skip step).

import { expect, test, type Page } from '@playwright/test';
import { Interface } from 'ethers';

const RPC = 'http://127.0.0.1:8545';
const EXTERNAL_BOTS = Boolean(process.env.EXTERNAL_BOTS);
const CONTRACT = process.env.LOCAL_CONTRACT ?? '0x5FbDB2315678afecb367f032d93F642f64180aa3';
const game = new Interface([
  'function botTurn(uint256 gameId)',
  'function gameCount() view returns (uint256)',
  'function getGame(uint256) view returns (uint8 status, address creator, address[4] players, bool[4] isBot, uint8 seatsTaken, uint8[4] pos, uint8 turn, uint64 turnDeadline, bool raidUsed)',
]);

let id = 0;
async function rpc(method: string, params: unknown[] = []) {
  const res = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}
async function read(fn: string, args: unknown[] = []) {
  const data = await rpc('eth_call', [{ to: CONTRACT, data: game.encodeFunctionData(fn, args) }, 'latest']);
  return game.decodeFunctionResult(fn, data);
}

/** Test wallet: hardhat account #1 (account #0 is the bot operator). Requests go straight to the node. */
async function installWallet(page: Page, account: string) {
  await page.addInitScript(
    ({ rpc, account }) => {
      let n = 0;
      (window as unknown as { ethereum: unknown }).ethereum = {
        async request({ method, params }: { method: string; params?: unknown[] }) {
          if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account];
          if (method === 'wallet_switchEthereumChain') return null;
          const res = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params: params ?? [] }) });
          const json = await res.json();
          if (json.error) throw Object.assign(new Error(json.error.message), json.error);
          return json.result;
        },
      };
    },
    { rpc: RPC, account },
  );
}

test('an online table plays six rounds with a buy, a raid, a skipped seat and the verified reveal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [operator, player] = (await rpc('eth_accounts')) as string[];
  await installWallet(page, player);

  // Lobby: connect, create a table, seat bots.
  await page.goto('/');
  await page.locator('#toChain').click();
  await page.locator('#connect').click();
  await page.locator('#create').click();
  await expect(page.locator('#bots')).toBeVisible();
  const gameId = (await read('gameCount'))[0] as bigint;
  await expect(page.locator('#panel')).toContainText(`Table #${gameId}`);
  await page.locator('#bots').click();

  let skipped = false;
  for (let turn = 0; turn < 24; turn++) {
    // The runner moves bot seats back to back; the chain then stops at the player's turn.
    if (EXTERNAL_BOTS && turn % 4 !== 0) continue;
    await expect.poll(async () => Number((await read('getGame', [gameId])).turn)).toBe(turn);
    const seat = turn % 4;
    if (seat === 0) {
      await expect(page.locator('[data-st="2"]')).toBeVisible();
      if (turn === 4) {
        // Second turn: raid before moving. Accuse Kemi of owning the first deed in the register.
        await page.locator('#mRaid').click();
        await page.locator('#raid-plot').click();
        await page.locator('#deed-atlas [data-deed]').first().click();
        await page.locator('[data-who="1"]').click();
        await page.locator('#raidGo').click();
        await expect(page.locator('#feed')).toContainText(/Raid (succeeded|failed)/);
        await expect(page.locator('#mRaid')).toBeDisabled();
        await page.locator('#mWalk').click();
      }
      await page.locator('[data-st="2"]').click();
      if (turn === 0) {
        await page.locator('#mBuy').click();
        await page.locator('[data-buy]:not([disabled])').first().click();
      }
      await page.locator('#seal').click();
      if (turn === 0) await expect(page.locator('#receipt-history')).toContainText(/Deed secured|Purchase missed/);
    } else if (turn === 9 && !skipped) {
      // A bot that never moves: once its 120 s are up, the table can skip it.
      skipped = true;
      await rpc('evm_increaseTime', [200]);
      await rpc('evm_mine');
      await page.locator('#skip-seat').click();
      await expect(page.locator('#feed')).toContainText('ran out of time');
    } else {
      await rpc('eth_sendTransaction', [{ from: operator, to: CONTRACT, data: game.encodeFunctionData('botTurn', [gameId]) }]);
    }
  }

  // After round 6: score, reveal and finalize from the page.
  await page.locator('#settle').click();
  await expect(page.locator('.lead > div')).toHaveCount(4, { timeout: 120_000 });
  await expect(page.locator('#panel')).toContainText('checked against Zama’s proof');
  if (EXTERNAL_BOTS) await expect(page.locator('#feed')).not.toContainText('ran out of time');
  expect(errors).toEqual([]);
});
