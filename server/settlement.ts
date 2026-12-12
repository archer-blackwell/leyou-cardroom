export function settle(balances: number[], landlord: number, won: boolean, stake: number, caps: number[]) {
  if (balances.length !== 3 || caps.length !== 3 || ![0,1,2].includes(landlord) ||
      !Number.isSafeInteger(stake) || stake <= 0 || !Number.isSafeInteger(stake * 2) ||
      ![...balances,...caps].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('无效结算快照');
  const theory = balances.map((_, i) => (i === landlord ? 2 : -1) * stake * (won ? 1 : -1));
  const paid = theory.map((v, i) => Math.min(Math.max(0, -v), balances[i]));
  const pool = paid.reduce((a, b) => a + b, 0);
  const winners = theory.map((_, i) => i).filter(i => theory[i] > 0);
  // In Dou Dizhu the two farmers always have equal theoretical shares.
  const received = balances.map(() => 0);
  winners.forEach((i, pos) => {
    const share = Math.floor(pool / winners.length) + Number(pos < pool % winners.length);
    received[i] = Math.min(share, theory[i], caps[i]);
  });
  return { theory, paid, received, unfunded: stake * 2 - pool,
    burned: pool - received.reduce((a, b) => a + b, 0) };
}
