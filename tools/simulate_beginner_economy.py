"""M2 sensitivity model: two funded opponents, a bankrupt player, seven days of ads."""
from random import Random

SEED = 20261202
TRIALS = 2000
DAYS = 7
ROUNDS = 10
AD_INCOME = 5 * 1


def play(balances, base, landlord, landlord_wins, multiplier):
    farmers = [seat for seat in range(3) if seat != landlord]
    stake = base * multiplier
    if landlord_wins:
        for seat in farmers:
            paid = min(stake, balances[seat])
            balances[seat] -= paid
            balances[landlord] += paid
    else:
        paid = min(2 * stake, balances[landlord])
        balances[landlord] -= paid
        balances[farmers[0]] += (paid + 1) // 2
        balances[farmers[1]] += paid // 2


def simulate(base, multiplier):
    rng = Random(SEED)
    full_days = games = 0
    for _ in range(TRIALS):
        balances = [0, 1000000, 1000000]
        ad_budget = DAYS * AD_INCOME
        opening_total = sum(balances) + ad_budget
        for _ in range(DAYS):
            ad_budget -= AD_INCOME
            balances[0] += AD_INCOME
            count = 0
            for _ in range(ROUNDS):
                # Draw even after bankruptcy so scenarios use identical scheduled deals.
                landlord = rng.randrange(3)
                landlord_wins = rng.randrange(2) == 0
                if min(balances) < base:
                    continue
                play(balances, base, landlord, landlord_wins, multiplier)
                assert sum(balances) + ad_budget == opening_total
                count += 1
            games += count
            full_days += count == ROUNDS
        assert ad_budget == 0 and sum(balances) == opening_total
        assert min(balances) >= 0
    days = TRIALS * DAYS
    return games / days, full_days / days


if __name__ == "__main__":
    print("base multiplier mean_games_per_day full_10_game_days")
    for base in (1, 5, 20):
        for multiplier in (1, 2, 4):
            games, full = simulate(base, multiplier)
            print(f"{base:4} {multiplier:10} {games:18.2f} {full:17.1%}")

