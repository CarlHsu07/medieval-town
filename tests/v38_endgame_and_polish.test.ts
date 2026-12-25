import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus';
import { createInitialGameState, createBuildingInstance } from '../src/simulation/GameState';
import {
  ensureDefenseState,
  getRaidTributeCost,
  payRaidTribute,
  spawnRaidWave,
  tickDefense,
} from '../src/simulation/DefenseSystem';
import { getTownieTenureInfo, getCropSiteModifiers } from '../src/simulation/TownieAI';
import { rebalanceWorkers } from '../src/simulation/LogisticsManager';
import {
  chooseSeasonalFestival,
  tickAlmanacDaily,
  triggerSeasonalEvent,
} from '../src/simulation/AlmanacSystem';
import {
  FESTIVAL_CHOICE_SPECS,
  getFestivalCommerceMult,
  getFestivalCropMult,
  getFestivalFoodSpoilMult,
  getFestivalMoraleBonus,
  getFestivalTradeSellMult,
  getFestivalWorkSpeedMult,
} from '../src/data/festivals';
import { computeDetailedMorale, tickEconomy } from '../src/simulation/EconomySystem';
import { exportStateJson, importStateJson } from '../src/storage/SaveManager';
import { formatCloudAuthError } from '../src/storage/CloudAuthErrors';
import { getTile } from '../src/world/WorldMap';

describe('v3.8.0 Endgame Defense, Mastery, Festivals & Polish', () => {
  it('spawns raider_sapper from wave 2 onward and deals 2.6x siege damage to walls', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 101, peaceMode: false });
    const bus = new EventBus();
    const def = ensureDefenseState(state, false);

    // Wave 1: no sappers yet
    spawnRaidWave(state, bus, 'north');
    assert.equal(def.raidWaveCount, 1);
    assert.equal(
      def.raiders.some((r) => r.raiderClass === 'raider_sapper'),
      false,
      'Wave 1 should not spawn raider_sapper'
    );

    // Reset raid state & trigger Wave 2 -> sapper must appear
    def.raiders = [];
    def.raidActive = false;
    spawnRaidWave(state, bus, 'south');
    assert.equal(def.raidWaveCount, 2);
    const sapper = def.raiders.find((r) => r.raiderClass === 'raider_sapper');
    assert.ok(sapper, 'Wave 2 should include at least one raider_sapper');
    assert.equal(sapper.maxHp, 115);
    assert.equal(sapper.damage, 18);
    assert.equal(sapper.speed, 1.8);

    // Place a palisade right next to a sapper and verify 2.6x siege damage on hit
    const wallX = 20;
    const wallY = 20;
    const tile = getTile(state, wallX, wallY)!;
    tile.terrain = 'grass';
    tile.buildingId = null;
    const adjTile = getTile(state, wallX + 1, wallY)!;
    adjTile.terrain = 'grass';
    adjTile.buildingId = null;

    const wall = createBuildingInstance(state, 'palisade', wallX, wallY, true);
    wall.wallHp = 200;
    wall.wallMaxHp = 200;
    state.buildings.push(wall);
    tile.buildingId = wall.id;

    def.raiders = [
      {
        ...sapper,
        id: 'test_sapper_1',
        x: wallX + 1,
        y: wallY,
        prevX: wallX + 1,
        prevY: wallY,
        path: [],
        targetBuildingId: wall.id,
        attackCooldown: 0,
        retreating: false,
      },
    ];
    def.raidActive = true;

    tickDefense(state, bus, 0.25);
    // Expected damage: 18 * 2.6 = 46.8 -> wallHp = 153.2
    assert.ok(
      Math.abs((wall.wallHp ?? 0) - (200 - 18 * 2.6)) < 0.01,
      `Expected wallHp ~${200 - 18 * 2.6}, got ${wall.wallHp}`
    );
  });

  it('supports diplomatic raid tribute with escalating cost, 3-day truce, and reset on raid victory', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 202, peaceMode: false });
    const bus = new EventBus();
    const def = ensureDefenseState(state, false);
    state.resources.gold = 1000;
    def.raidWaveCount = 2;

    // Fails without warning
    const noWarn = payRaidTribute(state, bus);
    assert.equal(noWarn.ok, false);

    // Set warning and pay tribute #1
    def.raidWarningDays = 1;
    def.raidWarningDir = 'east';
    def.threatLevel = 92;
    const cost1 = getRaidTributeCost(state);
    // base = max(60, round(1000*0.12 + 2*25)) = 170; escalation = 1.0 -> 170
    assert.equal(cost1, 170);

    const res1 = payRaidTribute(state, bus);
    assert.equal(res1.ok, true);
    assert.equal(res1.cost, 170);
    assert.equal(state.resources.gold, 830);
    assert.equal(def.raidWarningDays, 0);
    assert.equal(def.raidWarningDir, undefined);
    assert.ok(def.threatLevel <= 25);
    assert.ok(def.graceDaysLeft >= 3);
    assert.equal(def.tributeCount, 1);

    // Second consecutive tribute escalates by +25%
    state.resources.gold = 1000;
    const cost2 = getRaidTributeCost(state);
    assert.equal(cost2, Math.round(170 * 1.25));

    // Extreme wealth & tribute count still capped at 450
    state.resources.gold = 50000;
    def.tributeCount = 10;
    assert.equal(getRaidTributeCost(state), 450);

    // Defeating a raid clears tributeCount back to 0
    def.raidActive = true;
    def.raiders = [];
    def.raidPlunderCount = 0;
    tickDefense(state, bus, 0.25);
    assert.equal(def.raidActive, false);
    assert.equal(def.tributeCount, 0);
    assert.equal(def.raidsDefended, 1);
  });

  it('tracks artisan tenureDays, tiers (+8% / +16%), daily growth, and reset on job change', () => {
    assert.deepEqual(getTownieTenureInfo(0), { days: 0, tier: 'novice', mult: 1.0, badge: '', label: '見習' });
    assert.deepEqual(getTownieTenureInfo(3), { days: 3, tier: 'novice', mult: 1.0, badge: '', label: '見習' });
    assert.deepEqual(getTownieTenureInfo(4), { days: 4, tier: 'skilled', mult: 1.08, badge: '⭐熟手', label: '熟手' });
    assert.deepEqual(getTownieTenureInfo(9), { days: 9, tier: 'skilled', mult: 1.08, badge: '⭐熟手', label: '熟手' });
    assert.deepEqual(getTownieTenureInfo(10), { days: 10, tier: 'master', mult: 1.16, badge: '👑匠師', label: '匠師' });

    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 303, peaceMode: true });
    const bus = new EventBus();
    const workshop = createBuildingInstance(state, 'woodcutter', 28, 28, true);
    state.buildings.push(workshop);

    const workerA = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker')!;
    const workerB = state.townies.find((t) => (t.roleType ?? 'worker') === 'worker' && t.id !== workerA.id)!;
    workerA.workBuildingId = workshop.id;
    workerA.tenureDays = 3;
    workshop.assignedWorkerIds = [workerA.id];
    workerB.workBuildingId = null;
    workerB.tenureDays = 0;

    // Advance one full day via tickEconomy
    state.dayProgress = 0.99;
    tickEconomy(state, bus, 2.0);
    assert.equal(workerA.tenureDays, 4, 'Assigned worker gains +1 tenureDay on day rollover');
    assert.equal(workerB.tenureDays ?? 0, 0, 'Unassigned worker does not gain tenureDays');

    // Dropping targetWorkers to 0 unassigns workerA and resets tenureDays to 0
    workshop.targetWorkers = 0;
    rebalanceWorkers(state);
    assert.equal(workerA.workBuildingId, null);
    assert.equal(workerA.tenureDays, 0, 'Changing/leaving workplace resets tenureDays');
  });

  it('activates seasonal festival 3-way choice, applies bonuses, and expires after 3 days', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 404, peaceMode: true });
    const bus = new EventBus();
    assert.equal(FESTIVAL_CHOICE_SPECS.length, 3);

    // Trigger season change -> opens pendingFestivalChoice
    triggerSeasonalEvent(state, bus, 'summer');
    assert.equal(state.almanac?.pendingFestivalChoice, true);

    // Choose harvest_blessing
    const ok = chooseSeasonalFestival(state, bus, 'harvest_blessing');
    assert.equal(ok, true);
    assert.equal(state.almanac?.pendingFestivalChoice, false);
    assert.equal(state.almanac?.activeFestivalChoice?.id, 'harvest_blessing');
    assert.equal(state.almanac?.activeFestivalChoice?.daysLeft, 3);
    assert.equal(getFestivalCropMult(state), 1.2);
    assert.equal(getFestivalFoodSpoilMult(state), 0.75);

    // Crop site modifier incorporates harvest_blessing into speedMult (+20%)
    const farm = createBuildingInstance(state, 'farm', 30, 30, true);
    const withBlessing = getCropSiteModifiers(state, farm);
    state.almanac!.activeFestivalChoice = null;
    const withoutBlessing = getCropSiteModifiers(state, farm);
    assert.ok(withBlessing.speedMult > withoutBlessing.speedMult);

    // Check guild_expo & people_revelry multipliers + morale impact
    state.almanac!.pendingFestivalChoice = true;
    assert.equal(chooseSeasonalFestival(state, bus, 'guild_expo'), true);
    assert.equal(getFestivalTradeSellMult(state), 1.15);
    assert.equal(getFestivalCommerceMult(state), 1.25);

    const moraleBefore = computeDetailedMorale(state).netTarget;
    state.almanac!.pendingFestivalChoice = true;
    assert.equal(chooseSeasonalFestival(state, bus, 'people_revelry'), true);
    assert.equal(getFestivalMoraleBonus(state), 8);
    assert.equal(getFestivalWorkSpeedMult(state), 1.1);
    const moraleAfter = computeDetailedMorale(state).netTarget;
    assert.ok(moraleAfter >= moraleBefore, 'people_revelry increases morale');

    // Expire after 3 daily ticks
    const alm = state.almanac!;
    tickAlmanacDaily(state, bus);
    assert.equal(alm.activeFestivalChoice?.daysLeft, 2);
    tickAlmanacDaily(state, bus);
    assert.equal(alm.activeFestivalChoice?.daysLeft, 1);
    tickAlmanacDaily(state, bus);
    assert.equal(alm.activeFestivalChoice, null);
  });

  it('sanitizes v3.8.0 optional fields on save round-trip without breaking older saves', () => {
    const state = createInitialGameState({ mapSize: 64, terrain: 'plains', seed: 505, peaceMode: false });
    state.townies[0].tenureDays = 12;
    const def = ensureDefenseState(state, false);
    def.tributeCount = 2;
    state.almanac!.pendingFestivalChoice = true;
    state.almanac!.activeFestivalChoice = {
      id: 'guild_expo',
      title: '商會博覽會',
      desc: '商隊售出 +15%、商業收益 +25%',
      daysLeft: 2,
    };

    const raw = exportStateJson(state);
    const loaded = importStateJson(raw);
    assert.ok(loaded, 'Valid export should import cleanly');
    assert.equal(loaded.townies[0].tenureDays, 12);
    assert.equal(loaded.defense?.tributeCount, 2);
    assert.equal(loaded.almanac?.pendingFestivalChoice, true);
    assert.equal(loaded.almanac?.activeFestivalChoice?.id, 'guild_expo');
    assert.equal(loaded.almanac?.activeFestivalChoice?.daysLeft, 2);

    // Corrupt optional fields and verify sanitizer cleans them safely
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const payloadState = (parsed.state ?? parsed) as Record<string, unknown>;
    const townies = payloadState.townies as Array<Record<string, unknown>>;
    townies[0].tenureDays = -99;
    const almanac = payloadState.almanac as Record<string, unknown>;
    almanac.activeFestivalChoice = { id: 'bogus_festival', title: 'x', desc: 'y', daysLeft: 5 };
    const defense = payloadState.defense as Record<string, unknown>;
    defense.tributeCount = -4;

    const sanitized = importStateJson(JSON.stringify(parsed));
    assert.ok(sanitized, 'Corrupted optional fields should still sanitize cleanly');
    assert.equal(sanitized.townies[0].tenureDays, 0);
    assert.equal(sanitized.almanac?.activeFestivalChoice, null);
    assert.equal(sanitized.defense?.tributeCount, 0);
  });

  it('formats common Firebase cloud auth errors into clear Chinese guidance', () => {
    const unauth = formatCloudAuthError({ code: 'auth/unauthorized-domain' });
    assert.ok(unauth.includes('未列入') && unauth.includes('授權網域'), 'Mentions unauthorized domain');
    assert.ok(unauth.includes('medieval-town-one.vercel.app'), 'Mentions production domain');

    const blocked = formatCloudAuthError({ code: 'auth/popup-blocked' });
    assert.ok(blocked.includes('封鎖'));

    const closed = formatCloudAuthError({ code: 'auth/popup-closed-by-user' });
    assert.ok(closed.includes('關閉'));

    const net = formatCloudAuthError({ code: 'auth/network-request-failed' });
    assert.ok(net.includes('網路'));

    const generic = formatCloudAuthError(new Error('unexpected failure'));
    assert.ok(generic.includes('unexpected failure'));
  });
});
