import { TownieInstance } from '../../core/types';
import { RESOURCES } from '../ResourceDef';

export function getTownieStateLabel(townie: TownieInstance): string {
  switch (townie.state) {
    case 'IDLE':
      return (townie.roleType ?? 'worker') === 'homemaker' ? '居家照料家務 🏡' : '待機中';
    case 'WALK_TO_REST':
      return '前往工寮／返家休息';
    case 'RESTING':
      return '休息回復體力 💤';
    case 'WALK_TO_LEISURE':
      return '前往休假放鬆';
    case 'LEISURING':
      return '休假舒壓中 🍻';
    case 'WALK_TO_HEAL':
      return '前往醫館就診 🤒';
    case 'HEALING':
      return '醫館診治中 🩺';
    case 'WALK_TO_HERBARY':
      return '前往草藥鋪買藥草';
    case 'BUYING_HERBS':
      return '購買藥草養生 🌿';
    case 'WALK_TO_PICKUP':
      return '前往領取物資';
    case 'PICKUP_ACTION':
      return '搬運裝載中';
    case 'WALK_TO_DELIVER':
      return townie.carrying
        ? `運送 ${RESOURCES[townie.carrying.resource].name} x${townie.carrying.amount}`
        : '運送物資中';
    case 'DELIVER_ACTION':
      return '卸貨中';
    case 'WALK_TO_WORK':
      return '前往工坊';
    case 'WORKING':
      return '作業中';
    case 'WALK_TO_CHOP':
      return '前往森林伐木';
    case 'CHOPPING':
      return '砍伐原木中';
    case 'WALK_TO_HUNT':
      return '前往森林狩獵';
    case 'HUNTING':
      return townie.job?.usedArrow ? '射獵野味中 🏹' : '陷阱狩獵中';
    case 'WALK_TO_EAT':
      return '前往取糧';
    case 'EATING':
      return '用餐中';
    case 'WALK_TO_BUILD':
      return '前往工地施工';
    case 'BUILDING':
      return '施工建造中';
    case 'WALK_TO_EXTINGUISH':
      return townie.carrying?.resource === 'water' ? '提水急馳滅火' : '前往火場滅火';
    case 'EXTINGUISHING':
      return '撲滅火災中';
    case 'WALK_TO_REPAIR':
      return '前往修繕建築';
    case 'REPAIRING':
      return '修繕維護中';
    case 'WALK_TO_SHELTER':
      return '警報避難中 🔔';
    case 'SHELTERING':
      return '建築內避難 🛡️';
  }
}

