import { BuildingType, DepositType, RaiderClass, ResourceType, SeasonType, SoldierClass } from '../core/types';
import { RESOURCE_LIST, TUNIC_COLORS } from '../simulation/ResourceDef';
import { BakedSprite } from './sprites/SpritePrimitives';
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

    this.buildings.set('construction_1x1', bakeConstructionSite(1, 1));
    this.buildings.set('construction_2x2', bakeConstructionSite(2, 2));
    this.buildings.set('construction_3x3', bakeConstructionSite(3, 3));
    this.buildings.set('warehouse', bakeWarehouse());
    this.buildings.set('granary', bakeGranary());
    this.buildings.set('cellar', bakeCellar());
    this.buildings.set('treasury_vault', bakeTreasuryVault());
    this.buildings.set('exchequer', bakeExchequer());
    this.buildings.set('cottage', bakeCottage());
    this.buildings.set('townhouse', bakeTownhouse());
    this.buildings.set('manor_house', bakeManorHouse());
    this.buildings.set('labor_camp', bakeLaborCamp());
    this.buildings.set('compost_yard', bakeCompostYard());
    this.buildings.set('bathhouse', bakeBathhouse());
    this.buildings.set('woodcutter', bakeWoodcutter());
    this.buildings.set('hunter_lodge', bakeHunterLodge());
    this.buildings.set('sawmill', bakeSawmill());
    this.buildings.set('farm', bakeFarm());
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
    this.buildings.set('bakery_idle', bakeBakery(false));
    this.buildings.set('bakery_work', bakeBakery(true));
    this.buildings.set('butcher', bakeButcher());
    this.buildings.set('smokehouse_idle', bakeSmokehouse(false));
    this.buildings.set('smokehouse_work', bakeSmokehouse(true));
    this.buildings.set('well', bakeWell());
    this.buildings.set('fire_tower', bakeFireTower());
    this.buildings.set('repair_workshop', bakeRepairWorkshop());
    this.buildings.set('herbary', bakeHerbary());
    this.buildings.set('infirmary', bakeInfirmary());
    this.buildings.set('quarry', bakeQuarry());
    this.buildings.set('clay_pit', bakeClayPit());
    this.buildings.set('sheep_farm', bakeSheepFarm());
    this.buildings.set('iron_mine', bakeIronMine());
    this.buildings.set('gold_mine', bakeGoldMine());
    this.buildings.set('fisherman', bakeFisherman());
    this.buildings.set('charcoal_kiln_idle', bakeCharcoalKiln(false));
    this.buildings.set('charcoal_kiln_work', bakeCharcoalKiln(true));
    this.buildings.set('smelter_idle', bakeSmelter(false));
    this.buildings.set('smelter_work', bakeSmelter(true));
    this.buildings.set('pottery_kiln_idle', bakePotteryKiln(false));
    this.buildings.set('pottery_kiln_work', bakePotteryKiln(true));
    this.buildings.set('windmill_0', bakeWindmill(0, true));
    this.buildings.set('windmill_1', bakeWindmill(1, true));
    this.buildings.set('windmill_body', bakeWindmill(0, false));
    this.buildings.set('brewery', bakeBrewery());
    this.buildings.set('weaver', bakeWeaver());
    this.buildings.set('tailor', bakeTailor());
    this.buildings.set('tannery', bakeTannery());
    this.buildings.set('cobbler', bakeCobbler());
    this.buildings.set('blacksmith_idle', bakeBlacksmith(false));
    this.buildings.set('blacksmith_work', bakeBlacksmith(true));
    this.buildings.set('furniture_shop', bakeFurnitureShop());
    this.buildings.set('goldsmith_idle', bakeGoldsmith(false));
    this.buildings.set('goldsmith_work', bakeGoldsmith(true));
    this.buildings.set('fletcher', bakeFletcher());
    this.buildings.set('armory_idle', bakeArmory(false));
    this.buildings.set('armory_work', bakeArmory(true));
    this.buildings.set('tavern', bakeTavern());
    this.buildings.set('market', bakeMarket());
    this.buildings.set('trading_post', bakeTradingPost());
    this.buildings.set('river_dock', bakeRiverDock());
    this.buildings.set('wind_pump', bakeWindPump(true));
    this.buildings.set('wind_pump_body', bakeWindPump(false));
    this.buildings.set('church', bakeChurch());
    this.buildings.set('festival_pillar', bakeFestivalPillar());
    this.buildings.set('grand_plaza', bakeGrandPlaza());
    this.buildings.set('arena', bakeArena());
    this.buildings.set('cathedral', bakeCathedral());
    this.buildings.set('town_hall', bakeTownHall());
    for (let mask = 0; mask < 16; mask++) {
      this.walls.set(`palisade_${mask}`, bakePalisade(mask));
      this.walls.set(`stone_wall_${mask}`, bakeStoneWall(mask));
    }
    this.buildings.set('palisade', this.walls.get('palisade_0')!);
    this.buildings.set('stone_wall', this.walls.get('stone_wall_0')!);
    this.buildings.set('gatehouse', bakeGatehouse());
    this.buildings.set('barracks', bakeBarracks());
    this.buildings.set('watchtower', bakeWatchtower());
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

    for (const isPine of [true, false]) {
      for (const tier of [0, 1, 2, 3]) {
        this.trees.set(`${isPine ? 'p' : 'o'}_${tier}`, bakeTree(isPine, tier, false));
        this.trees.set(`${isPine ? 'p' : 'o'}_w_${tier}`, bakeTree(isPine, tier, true));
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

  getConstructionSite(width: number, height: number): BakedSprite {
    this.ensureBaked();
    if (width >= 3 || height >= 3) return this.buildings.get('construction_3x3')!;
    return this.buildings.get(width > 1 || height > 1 ? 'construction_2x2' : 'construction_1x1')!;
  }

  getWall(type: 'palisade' | 'stone_wall', mask: number): BakedSprite {
    this.ensureBaked();
    return this.walls.get(`${type}_${mask & 15}`) ?? this.walls.get(`${type}_0`)!;
  }

  getBuilding(type: BuildingType, isWorking: boolean, animFrame = 0): BakedSprite | null {
    this.ensureBaked();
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
      return this.buildings.get(`${type}_${isWorking ? 'work' : 'idle'}`) ?? null;
    }
    if (type === 'windmill') {
      return this.buildings.get(`windmill_${animFrame % 2}`) ?? null;
    }
    if (type === 'stone_fountain') {
      return this.buildings.get(`stone_fountain_${animFrame % 2}`) ?? null;
    }
    return this.buildings.get(type) ?? null;
  }

  /**
   * Returns the building sprite optimized for live world rendering (omitting static sails/wheel/flame
   * on structures animated continuously at 60 FPS by IsoBuildingAnim).
   */
  getBuildingLive(type: BuildingType, isWorking: boolean, animFrame = 0): BakedSprite | null {
    this.ensureBaked();
    if (type === 'windmill') return this.buildings.get('windmill_body') ?? null;
    if (type === 'wind_pump') return this.buildings.get('wind_pump_body') ?? null;
    if (type === 'mountain_beacon') return this.buildings.get('mountain_beacon_body') ?? null;
    return this.getBuilding(type, isWorking, animFrame);
  }

  getTree(variant: number, health: number, season: SeasonType = 'spring'): BakedSprite {
    this.ensureBaked();
    const isPine = variant % 2 === 0;
    const tier = health <= 15 ? 0 : health < 50 ? 1 : health < 75 ? 2 : 3;
    const prefix = season === 'winter' ? `${isPine ? 'p' : 'o'}_w_` : `${isPine ? 'p' : 'o'}_`;
    return this.trees.get(`${prefix}${tier}`)!;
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
