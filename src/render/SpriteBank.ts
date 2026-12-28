import {
  BuildingLevel,
  BuildingType,
  clampBuildingLevel,
  DepositType,
  RaiderClass,
  ResourceType,
  SeasonType,
  SoldierClass,
} from '../core/types';
import { BUILDINGS, RESOURCE_LIST, TUNIC_COLORS } from '../simulation/ResourceDef';
import { BakedSprite } from './sprites/SpritePrimitives';
import { applyBuildingTierEvolution } from './sprites/BuildingTierEvolution';
import {
  bakeBarracks,
  bakeGatehouse,
  bakePalisade,
  bakeRaiderSprite,
  bakeSoldierSprite,
  bakeStoneWall,
  bakeWatchtower,
} from './sprites/MilitarySprites';
import {
  bakeBorderOutpost,
  bakeMountainBeacon,
  bakeRiverDock,
  bakeWindPump,
} from './sprites/TerrainBuildingSprites';
import {
  bakeConstructionSite,
  bakeCottage,
  bakeManorHouse,
  bakeTownhouse,
} from './sprites/HousingSprites';
import {
  bakeApiary,
  bakeClayPit,
  bakeCompostYard,
  bakeDairyFarm,
  bakeFarm,
  bakeFisherman,
  bakeGoldMine,
  bakeHerbGarden,
  bakeHunterLodge,
  bakeIronMine,
  bakePigFarm,
  bakeQuarry,
  bakeSawmill,
  bakeSheepFarm,
  bakeVineyard,
  bakeWoodcutter,
} from './sprites/GatherSprites';
import {
  bakeArmory,
  bakeBakery,
  bakeBasketShop,
  bakeBlacksmith,
  bakeBrewery,
  bakeButcher,
  bakeChandler,
  bakeCharcoalKiln,
  bakeCheeseDairy,
  bakeCobbler,
  bakeFletcher,
  bakeFurnitureShop,
  bakeGoldsmith,
  bakePotteryKiln,
  bakeSmelter,
  bakeSmokehouse,
  bakeSoapWorks,
  bakeTailor,
  bakeTannery,
  bakeWeaver,
  bakeWheelwright,
  bakeWindmill,
  bakeWinery,
} from './sprites/IndustrySprites';
import {
  bakeArena,
  bakeBathhouse,
  bakeCathedral,
  bakeCellar,
  bakeChurch,
  bakeExchequer,
  bakeFestivalPillar,
  bakeFireTower,
  bakeGranary,
  bakeGrandPlaza,
  bakeHerbary,
  bakeInfirmary,
  bakeLaborCamp,
  bakeMarket,
  bakeRepairWorkshop,
  bakeTavern,
  bakeTownHall,
  bakeTradingPost,
  bakeTreasuryVault,
  bakeWarehouse,
  bakeWell,
} from './sprites/CivicSprites';
import {
  bakeCarryBundle,
  bakeDepositVein,
  bakeFireFlame,
  bakeTownie,
  bakeTree,
  bakeWildlife,
} from './sprites/EntitySprites';
import {
  bakeBannerArch,
  bakeFlowerBed,
  bakeHedge,
  bakeStatue,
  bakeStoneFountain,
  bakeStreetLamp,
} from './sprites/DecorSprites';

export type { BakedSprite };

export class SpriteBank {
  private buildings = new Map<string, BakedSprite>();
  private walls = new Map<string, BakedSprite>();
  private trees = new Map<string, BakedSprite>();
  private deposits = new Map<string, BakedSprite>();
  private townies = new Map<string, BakedSprite>();
  private soldiers = new Map<string, BakedSprite>();
  private raiders = new Map<string, BakedSprite>();
  private wildlife = new Map<string, BakedSprite>();
  private bundles = new Map<ResourceType, BakedSprite>();
  private flames: BakedSprite[] = [];
  private initialized = false;

  ensureBaked(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.buildings.set('construction_1x1_s1', bakeConstructionSite(1, 1, 1));
    this.buildings.set('construction_2x2_s1', bakeConstructionSite(2, 2, 1));
    this.buildings.set('construction_3x3_s1', bakeConstructionSite(3, 3, 1));
    this.buildings.set('warehouse', bakeWarehouse(1));
    this.buildings.set('granary', bakeGranary());
    this.buildings.set('cellar', bakeCellar());
    this.buildings.set('treasury_vault', bakeTreasuryVault());
    this.buildings.set('exchequer', bakeExchequer());
    this.buildings.set('cottage', bakeCottage(1));
    this.buildings.set('townhouse', bakeTownhouse(1));
    this.buildings.set('manor_house', bakeManorHouse(1));
    this.buildings.set('labor_camp', bakeLaborCamp());
    this.buildings.set('compost_yard', bakeCompostYard());
    this.buildings.set('bathhouse', bakeBathhouse());
    this.buildings.set('woodcutter', bakeWoodcutter(1));
    this.buildings.set('hunter_lodge', bakeHunterLodge(1));
    this.buildings.set('sawmill', bakeSawmill(1));
    this.buildings.set('farm', bakeFarm(1));
    this.buildings.set('herb_garden', bakeHerbGarden());
    this.buildings.set('vineyard', bakeVineyard());
    this.buildings.set('winery', bakeWinery());
    this.buildings.set('apiary', bakeApiary());
    this.buildings.set('chandler', bakeChandler());
    this.buildings.set('soap_works', bakeSoapWorks());
    this.buildings.set('basket_shop', bakeBasketShop());
    this.buildings.set('wheelwright', bakeWheelwright());
    this.buildings.set('dairy_farm', bakeDairyFarm());
    this.buildings.set('cheese_dairy', bakeCheeseDairy());
    this.buildings.set('pig_farm', bakePigFarm());
    this.buildings.set('bakery_idle', bakeBakery(false, 1));
    this.buildings.set('bakery_work', bakeBakery(true, 1));
    this.buildings.set('butcher', bakeButcher());
    this.buildings.set('smokehouse_idle', bakeSmokehouse(false));
    this.buildings.set('smokehouse_work', bakeSmokehouse(true));
    this.buildings.set('well', bakeWell(1));
    this.buildings.set('fire_tower', bakeFireTower());
    this.buildings.set('repair_workshop', bakeRepairWorkshop());
    this.buildings.set('herbary', bakeHerbary());
    this.buildings.set('infirmary', bakeInfirmary());
    this.buildings.set('quarry', bakeQuarry(1));
    this.buildings.set('clay_pit', bakeClayPit());
    this.buildings.set('sheep_farm', bakeSheepFarm());
    this.buildings.set('iron_mine', bakeIronMine());
    this.buildings.set('gold_mine', bakeGoldMine());
    this.buildings.set('fisherman', bakeFisherman(1));
    this.buildings.set('charcoal_kiln_idle', bakeCharcoalKiln(false));
    this.buildings.set('charcoal_kiln_work', bakeCharcoalKiln(true));
    this.buildings.set('smelter_idle', bakeSmelter(false));
    this.buildings.set('smelter_work', bakeSmelter(true));
    this.buildings.set('pottery_kiln_idle', bakePotteryKiln(false));
    this.buildings.set('pottery_kiln_work', bakePotteryKiln(true));
    this.buildings.set('windmill_0', bakeWindmill(0, true, 1));
    this.buildings.set('windmill_1', bakeWindmill(1, true, 1));
    this.buildings.set('windmill_body', bakeWindmill(0, false, 1));
    this.buildings.set('brewery', bakeBrewery());
    this.buildings.set('weaver', bakeWeaver());
    this.buildings.set('tailor', bakeTailor());
    this.buildings.set('tannery', bakeTannery());
    this.buildings.set('cobbler', bakeCobbler());
    this.buildings.set('blacksmith_idle', bakeBlacksmith(false, 1));
    this.buildings.set('blacksmith_work', bakeBlacksmith(true, 1));
    this.buildings.set('furniture_shop', bakeFurnitureShop());
    this.buildings.set('goldsmith_idle', bakeGoldsmith(false));
    this.buildings.set('goldsmith_work', bakeGoldsmith(true));
    this.buildings.set('fletcher', bakeFletcher());
    this.buildings.set('armory_idle', bakeArmory(false));
    this.buildings.set('armory_work', bakeArmory(true));
    this.buildings.set('tavern', bakeTavern(1));
    this.buildings.set('market', bakeMarket(1));
    this.buildings.set('trading_post', bakeTradingPost(1));
    this.buildings.set('river_dock', bakeRiverDock());
    this.buildings.set('wind_pump', bakeWindPump(true));
    this.buildings.set('wind_pump_body', bakeWindPump(false));
    this.buildings.set('church', bakeChurch(1));
    this.buildings.set('festival_pillar', bakeFestivalPillar());
    this.buildings.set('grand_plaza', bakeGrandPlaza());
    this.buildings.set('arena', bakeArena());
    this.buildings.set('cathedral', bakeCathedral());
    this.buildings.set('town_hall', bakeTownHall(1));
    for (let mask = 0; mask < 16; mask++) {
      this.walls.set(`palisade_${mask}`, bakePalisade(mask));
      this.walls.set(`stone_wall_${mask}`, bakeStoneWall(mask, 1));
    }
    this.buildings.set('palisade', this.walls.get('palisade_0')!);
    this.buildings.set('stone_wall', this.walls.get('stone_wall_0')!);
    this.buildings.set('gatehouse', bakeGatehouse(1));
    this.buildings.set('barracks', bakeBarracks(1));
    this.buildings.set('watchtower', bakeWatchtower(1));
    this.buildings.set('mountain_beacon', bakeMountainBeacon(true));
    this.buildings.set('mountain_beacon_body', bakeMountainBeacon(false));
    this.buildings.set('border_outpost', bakeBorderOutpost());
    this.buildings.set('flower_bed', bakeFlowerBed());
    this.buildings.set('hedge', bakeHedge());
    this.buildings.set('street_lamp', bakeStreetLamp());
    this.buildings.set('banner_arch', bakeBannerArch());
    this.buildings.set('stone_fountain_0', bakeStoneFountain(0));
    this.buildings.set('stone_fountain_1', bakeStoneFountain(1));
    this.buildings.set('statue', bakeStatue());

    this.flames = [bakeFireFlame(0), bakeFireFlame(1)];

    // Pre-bake spring trees (starting season); summer/autumn/winter bake lazily on demand
    for (const isPine of [true, false]) {
      for (const tier of [0, 1, 2, 3]) {
        this.trees.set(`${isPine ? 'p' : 'o'}_spring_${tier}`, bakeTree(isPine, tier, 'spring'));
      }
    }

    for (const v of [0, 1]) {
      for (const dep of ['stone', 'clay', 'iron', 'gold'] as DepositType[]) {
        this.deposits.set(`${dep}_${v}`, bakeDepositVein(v, dep));
      }
      this.wildlife.set(`deer_${v}`, bakeWildlife('deer', v));
      this.wildlife.set(`boar_${v}`, bakeWildlife('boar', v));
    }

    for (const col of TUNIC_COLORS) {
      this.townies.set(`${col}_0`, bakeTownie(col, 0));
      this.townies.set(`${col}_1`, bakeTownie(col, 1));
    }

    for (const cls of ['archer', 'swordsman', 'heavy_guard'] as SoldierClass[]) {
      this.soldiers.set(`${cls}_0`, bakeSoldierSprite(cls, 0));
      this.soldiers.set(`${cls}_1`, bakeSoldierSprite(cls, 1));
    }

    for (const cls of ['bandit_scout', 'raider_axe', 'raider_chief', 'raider_sapper'] as RaiderClass[]) {
      this.raiders.set(`${cls}_0`, bakeRaiderSprite(cls, 0));
      this.raiders.set(`${cls}_1`, bakeRaiderSprite(cls, 1));
    }

    for (const res of RESOURCE_LIST) {
      this.bundles.set(res, bakeCarryBundle(res));
    }
  }

  getConstructionSite(width: number, height: number, stage: 0 | 1 | 2 = 1): BakedSprite {
    this.ensureBaked();
    const dim = width >= 3 || height >= 3 ? 3 : width > 1 || height > 1 ? 2 : 1;
    const key = `construction_${dim}x${dim}_s${stage}`;
    let sprite = this.buildings.get(key);
    if (!sprite) {
      sprite = bakeConstructionSite(dim, dim, stage);
      this.buildings.set(key, sprite);
    }
    return sprite;
  }

  getWall(type: 'palisade' | 'stone_wall', mask: number, level: BuildingLevel = 1): BakedSprite {
    this.ensureBaked();
    const m = mask & 15;
    const lvl = clampBuildingLevel(level);
    if (type === 'stone_wall' && lvl > 1) {
      const key = `stone_wall_${m}_lv${lvl}`;
      let sprite = this.walls.get(key);
      if (!sprite) {
        sprite = bakeStoneWall(m, lvl);
        this.walls.set(key, sprite);
      }
      return sprite;
    }
    return this.walls.get(`${type}_${m}`) ?? this.walls.get(`${type}_0`)!;
  }

  private resolveBuildingBaseKey(type: BuildingType, isWorking: boolean, animFrame: number): string {
    if (
      type === 'bakery' ||
      type === 'smokehouse' ||
      type === 'charcoal_kiln' ||
      type === 'blacksmith' ||
      type === 'smelter' ||
      type === 'pottery_kiln' ||
      type === 'goldsmith' ||
      type === 'armory'
    ) {
      return `${type}_${isWorking ? 'work' : 'idle'}`;
    }
    if (type === 'windmill') {
      return `windmill_${animFrame % 2}`;
    }
    if (type === 'stone_fountain') {
      return `stone_fountain_${animFrame % 2}`;
    }
    return type;
  }

  private bakeDedicatedTier(
    type: BuildingType,
    isWorking: boolean,
    animFrame: number,
    level: BuildingLevel,
  ): BakedSprite | null {
    switch (type) {
      case 'cottage':
        return bakeCottage(level);
      case 'townhouse':
        return bakeTownhouse(level);
      case 'manor_house':
        return bakeManorHouse(level);
      case 'warehouse':
        return bakeWarehouse(level);
      case 'market':
        return bakeMarket(level);
      case 'trading_post':
        return bakeTradingPost(level);
      case 'tavern':
        return bakeTavern(level);
      case 'bakery':
        return bakeBakery(isWorking, level);
      case 'windmill':
        return bakeWindmill(animFrame % 2, true, level);
      case 'blacksmith':
        return bakeBlacksmith(isWorking, level);
      case 'woodcutter':
        return bakeWoodcutter(level);
      case 'sawmill':
        return bakeSawmill(level);
      case 'farm':
        return bakeFarm(level);
      case 'quarry':
        return bakeQuarry(level);
      case 'fisherman':
        return bakeFisherman(level);
      case 'hunter_lodge':
        return bakeHunterLodge(level);
      case 'town_hall':
        return bakeTownHall(level);
      case 'church':
        return bakeChurch(level);
      case 'well':
        return bakeWell(level);
      case 'stone_wall':
        return bakeStoneWall(0, level);
      case 'gatehouse':
        return bakeGatehouse(level);
      case 'barracks':
        return bakeBarracks(level);
      case 'watchtower':
        return bakeWatchtower(level);
      default:
        return null;
    }
  }

  private isNonUpgradeableVisual(type: BuildingType): boolean {
    if (type === 'road' || type === 'cobble_road' || type === 'palisade') return true;
    const def = BUILDINGS[type];
    return Boolean(def?.isDecor);
  }

  getBuilding(
    type: BuildingType,
    isWorking: boolean,
    animFrame = 0,
    level: BuildingLevel = 1,
  ): BakedSprite | null {
    this.ensureBaked();
    const baseKey = this.resolveBuildingBaseKey(type, isWorking, animFrame);
    const lv1 = this.buildings.get(baseKey) ?? null;
    const lvl = clampBuildingLevel(level);
    if (!lv1 || lvl === 1 || this.isNonUpgradeableVisual(type)) return lv1;

    const tierKey = `${baseKey}_lv${lvl}`;
    let tiered = this.buildings.get(tierKey);
    if (!tiered) {
      const dedicated = this.bakeDedicatedTier(type, isWorking, animFrame, lvl);
      if (dedicated) {
        tiered = dedicated;
      } else {
        const def = BUILDINGS[type];
        tiered = applyBuildingTierEvolution(lv1, type, def?.width ?? 1, def?.height ?? 1, lvl);
      }
      this.buildings.set(tierKey, tiered);
    }
    return tiered;
  }

  /**
   * Returns the building sprite optimized for live world rendering (omitting static sails/wheel/flame
   * on structures animated continuously at 60 FPS by IsoBuildingAnim).
   */
  getBuildingLive(
    type: BuildingType,
    isWorking: boolean,
    animFrame = 0,
    level: BuildingLevel = 1,
  ): BakedSprite | null {
    this.ensureBaked();
    const lvl = clampBuildingLevel(level);
    if (type === 'windmill') {
      if (lvl === 1) return this.buildings.get('windmill_body') ?? null;
      const key = `windmill_body_lv${lvl}`;
      let s = this.buildings.get(key);
      if (!s) {
        s = bakeWindmill(0, false, lvl);
        this.buildings.set(key, s);
      }
      return s;
    }
    if (type === 'wind_pump' || type === 'mountain_beacon') {
      const baseKey = `${type}_body`;
      const base = this.buildings.get(baseKey) ?? null;
      if (!base || lvl === 1) return base;
      const key = `${baseKey}_lv${lvl}`;
      let s = this.buildings.get(key);
      if (!s) {
        const def = BUILDINGS[type];
        s = applyBuildingTierEvolution(base, type, def?.width ?? 2, def?.height ?? 2, lvl);
        this.buildings.set(key, s);
      }
      return s;
    }
    return this.getBuilding(type, isWorking, animFrame, lvl);
  }

  getTree(variant: number, health: number, season: SeasonType = 'spring'): BakedSprite {
    this.ensureBaked();
    const isPine = variant % 2 === 0;
    const tier = health <= 15 ? 0 : health < 50 ? 1 : health < 75 ? 2 : 3;
    const key = `${isPine ? 'p' : 'o'}_${season}_${tier}`;
    let sprite = this.trees.get(key);
    if (!sprite) {
      sprite = bakeTree(isPine, tier, season);
      this.trees.set(key, sprite);
    }
    return sprite;
  }

  getFireFlame(frame: number): BakedSprite {
    this.ensureBaked();
    return this.flames[frame % this.flames.length];
  }

  getDepositVein(variant: number, deposit: DepositType = 'stone'): BakedSprite {
    this.ensureBaked();
    return this.deposits.get(`${deposit}_${variant % 2}`) ?? this.deposits.get(`stone_${variant % 2}`)!;
  }

  getStoneVein(variant: number): BakedSprite {
    return this.getDepositVein(variant, 'stone');
  }

  getTownie(tunicColor: string, stepFrame: number): BakedSprite {
    this.ensureBaked();
    const key = `${tunicColor}_${stepFrame % 2}`;
    return this.townies.get(key) ?? this.townies.get(`${TUNIC_COLORS[0]}_0`)!;
  }

  getSoldier(cls: SoldierClass, stepFrame: number): BakedSprite {
    this.ensureBaked();
    return this.soldiers.get(`${cls}_${stepFrame % 2}`)!;
  }

  getRaider(cls: RaiderClass, stepFrame: number): BakedSprite {
    this.ensureBaked();
    return this.raiders.get(`${cls}_${stepFrame % 2}`)!;
  }

  getWildlife(species: 'deer' | 'boar', stepFrame: number): BakedSprite {
    this.ensureBaked();
    return this.wildlife.get(`${species}_${stepFrame % 2}`)!;
  }

  getBundle(res: ResourceType): BakedSprite {
    this.ensureBaked();
    return this.bundles.get(res)!;
  }
}
